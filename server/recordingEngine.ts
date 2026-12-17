import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CDPSession, Page } from 'playwright-core';
import type {
  CaptureSequenceItem,
  GeneratedVideoOutput,
  GlobalScrollConfig,
  OutputConfig,
  ReadinessConfig,
  RecordingJobProgress,
  ViewportConfig,
} from '../src/types/scrollstudio';
import {
  normalizeStudioFraming,
  resolveOutputCanvasSize,
  type ComputedFramingLayout,
} from '../src/lib/studioFraming';
import { launchStudioBrowser } from './chromiumPath';
import { compileScrollTimeline, evaluateEasing } from './scrollExecutor';
import { detectPageSections } from './sectionDetector';
import { attachSafetyRouting, waitForPageReadiness } from './sessionManager';
import { generateStudioFramePlatePng } from './studioFramePlate';
import { isUrlSafeForNavigation, validatePublicHttpUrl } from './urlGuard';

export interface StartRecordingPayload {
  url: string;
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  globalScroll: GlobalScrollConfig;
  sequence: CaptureSequenceItem[];
  output: OutputConfig;
}

interface InternalJob {
  id: string;
  payload: StartRecordingPayload;
  state: RecordingJobProgress;
  emitter: EventEmitter;
  paused: boolean;
  stopRequested: boolean;
  cancelRequested: boolean;
  outputFilePath?: string;
}

const OUTPUT_ROOT = path.resolve(os.tmpdir(), 'scrollstudio-outputs');
fs.mkdirSync(OUTPUT_ROOT, { recursive: true });

const jobs = new Map<string, InternalJob>();
const jobQueue: string[] = [];
let activeWorkers = 0;
const MAX_CONCURRENT_JOBS = 2;

function resolveTargetResolution(
  viewport: ViewportConfig,
  preset: OutputConfig['resolution']
): { width: number; height: number } {
  return resolveOutputCanvasSize(viewport, preset);
}

function emitProgress(job: InternalJob, patch: Partial<RecordingJobProgress>) {
  job.state = { ...job.state, ...patch };
  job.emitter.emit('progress', job.state);
}

export function getJob(jobId: string): InternalJob | undefined {
  return jobs.get(jobId);
}

export function getJobOutputFile(jobId: string): { filePath: string; filename: string } | null {
  const job = jobs.get(jobId);
  if (!job || !job.outputFilePath || !job.state.output) return null;
  const resolved = path.resolve(job.outputFilePath);
  if (!resolved.startsWith(OUTPUT_ROOT + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return { filePath: resolved, filename: job.state.output.filename };
}

export function createRecordingJob(payload: StartRecordingPayload): RecordingJobProgress {
  const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;
  const initialState: RecordingJobProgress = {
    jobId,
    status: 'queued',
    progress: 0,
    elapsedMs: 0,
    estimatedRemainingMs: 0,
    estimatedTotalMs: 0,
    currentSectionId: null,
    currentSectionName: null,
    currentScrollY: 0,
    totalScrollHeight: 0,
    currentSpeedPxPerSec: 0,
    message: 'Queued for browser worker…',
  };

  const job: InternalJob = {
    id: jobId,
    payload,
    state: initialState,
    emitter: new EventEmitter(),
    paused: false,
    stopRequested: false,
    cancelRequested: false,
  };

  jobs.set(jobId, job);
  jobQueue.push(jobId);
  processQueue();
  return initialState;
}

export function controlRecordingJob(
  jobId: string,
  action: 'pause' | 'resume' | 'stop' | 'cancel'
): RecordingJobProgress | null {
  const job = jobs.get(jobId);
  if (!job) return null;

  switch (action) {
    case 'pause':
      if (job.state.status === 'recording') {
        job.paused = true;
        emitProgress(job, { status: 'paused', message: 'Recording paused' });
      }
      break;
    case 'resume':
      if (job.state.status === 'paused') {
        job.paused = false;
        emitProgress(job, { status: 'recording', message: 'Resuming scroll capture…' });
      }
      break;
    case 'stop':
      job.paused = false;
      job.stopRequested = true;
      emitProgress(job, { message: 'Stopping and finalizing MP4…' });
      break;
    case 'cancel':
      job.paused = false;
      job.cancelRequested = true;
      emitProgress(job, { status: 'cancelled', message: 'Recording cancelled' });
      break;
  }
  return job.state;
}

function processQueue() {
  while (activeWorkers < MAX_CONCURRENT_JOBS && jobQueue.length > 0) {
    const nextId = jobQueue.shift()!;
    const job = jobs.get(nextId);
    if (!job || job.cancelRequested) continue;
    activeWorkers++;
    runRecordingWorker(job)
      .catch((err) => {
        if (!job.cancelRequested) {
          emitProgress(job, {
            status: 'failed',
            message: 'Capture failed',
            error: err instanceof Error ? err.message : 'Unexpected capture error',
          });
        }
      })
      .finally(() => {
        activeWorkers--;
        processQueue();
      });
  }
}

async function runRecordingWorker(job: InternalJob) {
  const { payload } = job;
  const startWallMs = Date.now();

  const urlCheck = await validatePublicHttpUrl(payload.url);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    throw new Error(urlCheck.error || 'Invalid URL');
  }

  emitProgress(job, {
    status: 'initializing',
    progress: 3,
    message: 'Opening studio browser…',
  });

  const browser = await launchStudioBrowser();
  const vpWidth = Math.max(320, Math.min(2560, Math.round(payload.viewport.width)));
  const vpHeight = Math.max(320, Math.min(2560, Math.round(payload.viewport.height)));

  const context = await browser.newContext({
    viewport: { width: vpWidth, height: vpHeight },
    deviceScaleFactor: payload.viewport.deviceScaleFactor || 1,
    reducedMotion: 'no-preference',
    ignoreHTTPSErrors: true,
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });

  const page = await context.newPage();
  await attachSafetyRouting(page);

  const cdp = await context.newCDPSession(page);
  let activePage: Page = page;
  let activeCdp: CDPSession = cdp;

  let ffmpegProc: ReturnType<typeof spawn> | null = null;
  const outputFilename = `scrollstudio_${job.id}.mp4`;
  const outputFilePath = path.join(OUTPUT_ROOT, outputFilename);
  const framePlatePath = path.join(OUTPUT_ROOT, `frame_plate_${job.id}.png`);

  const fps = payload.output.fps || 30;
  const targetRes = resolveTargetResolution(payload.viewport, payload.output.resolution);
  const framing = normalizeStudioFraming(payload.output.framing);
  let plateLayout: ComputedFramingLayout | null = null;

  try {
    if (job.cancelRequested) return;

    if (framing.deviceFrame !== 'none') {
      plateLayout = await generateStudioFramePlatePng({
        browser,
        outPath: framePlatePath,
        canvasWidth: targetRes.width,
        canvasHeight: targetRes.height,
        viewportWidth: vpWidth,
        viewportHeight: vpHeight,
        framing,
        displayUrl: urlCheck.normalizedUrl,
      });
    }

    await page.bringToFront().catch(() => {});
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});

    emitProgress(job, {
      status: 'loading_website',
      progress: 8,
      elapsedMs: Date.now() - startWallMs,
      message: `Opening ${urlCheck.normalizedUrl}…`,
    });

    await page.goto(urlCheck.normalizedUrl, {
      waitUntil: 'domcontentloaded',
      timeout: Math.max(8000, payload.readiness.maxTimeoutMs),
    });

    if (!isUrlSafeForNavigation(page.url())) {
      throw new Error('Redirected website address is not allowed.');
    }

    await waitForPageReadiness(page, payload.readiness);
    if (job.cancelRequested) return;

    emitProgress(job, {
      status: 'analyzing_sections',
      progress: 14,
      elapsedMs: Date.now() - startWallMs,
      message: 'Checking page height and loading visible photos…',
    });

    const animationMode = payload.readiness.scrollAnimationMode || 'live-reveal';

    if (payload.readiness.waitForImages) {
      if (animationMode === 'pre-scroll-assets') {
        const initialDims = await page.evaluate(() => ({
          scrollHeight: Math.max(
            document.documentElement.scrollHeight,
            document.body?.scrollHeight || 0
          ),
        }));
        const maxPreY = Math.max(0, initialDims.scrollHeight - vpHeight);
        const step = Math.max(500, vpHeight);
        for (let y = 0; y <= maxPreY; y += step) {
          if (job.cancelRequested) return;
          await page.evaluate((pos) => window.scrollTo(0, pos), y);
          await page.waitForTimeout(80);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(250);
      } else {
        // Live Reveal mode: promote lazy images in-place without moving scrollY so scroll reveals fire live on camera
        await page.evaluate(async () => {
          const imgs = Array.from(document.querySelectorAll('img'));
          for (const img of imgs) {
            if (img.loading === 'lazy') {
              img.loading = 'eager';
            }
            const dataSrc =
              img.getAttribute('data-src') ||
              img.getAttribute('data-lazy-src') ||
              img.getAttribute('data-original');
            if (dataSrc && !img.getAttribute('src')) {
              img.setAttribute('src', dataSrc);
            }
            const dataSrcset = img.getAttribute('data-srcset');
            if (dataSrcset && !img.getAttribute('srcset')) {
              img.setAttribute('srcset', dataSrcset);
            }
          }
          const visiblePending = imgs.filter((img) => {
            const rect = img.getBoundingClientRect();
            return rect.top < window.innerHeight * 1.5 && !img.complete;
          });
          await Promise.race([
            Promise.all(
              visiblePending.map(
                (img) =>
                  new Promise<void>((res) => {
                    img.addEventListener('load', () => res(), { once: true });
                    img.addEventListener('error', () => res(), { once: true });
                    setTimeout(res, 1500);
                  })
              )
            ),
            new Promise<void>((res) => setTimeout(res, 1500)),
          ]);
        });
      }
    }

    // Measure true scroll dimensions (supporting both document scroll and custom full-height containers)
    const finalDims = await page.evaluate(() => {
      const vpH = window.innerHeight;
      let maxH = Math.max(
        document.documentElement.scrollHeight,
        document.body?.scrollHeight || 0
      );
      if (maxH <= vpH + 16) {
        const candidates = Array.from(document.querySelectorAll('main, #__next, #root, #app, body > div'));
        for (const el of candidates) {
          const st = window.getComputedStyle(el);
          if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > maxH) {
            maxH = Math.max(maxH, el.scrollHeight);
          }
        }
      }
      return { scrollHeight: maxH };
    });

    let effectiveSequence = payload.sequence;
    if (
      payload.globalScroll.mode === 'section-based' &&
      effectiveSequence.filter((item) => item.included).length === 0
    ) {
      emitProgress(job, {
        status: 'analyzing_sections',
        progress: 16,
        elapsedMs: Date.now() - startWallMs,
        message: 'Finding page sections automatically…',
      });
      const detected = await detectPageSections(page);
      effectiveSequence = detected.map((sec) => ({
        id: `seq_${sec.id}`,
        sectionId: sec.id,
        name: sec.name,
        startY: sec.startY,
        endY: sec.endY,
        included: true,
        overrides: {},
        hasCustomOverrides: false,
      }));
    }

    emitProgress(job, {
      status: 'preparing_capture',
      progress: 18,
      totalScrollHeight: finalDims.scrollHeight,
      elapsedMs: Date.now() - startWallMs,
      message: 'Preparing your video timeline…',
    });

    const segments = compileScrollTimeline(
      effectiveSequence,
      payload.globalScroll,
      finalDims.scrollHeight,
      vpHeight
    );

    if (segments.length === 0) {
      throw new Error('Nothing selected to record. Pick at least one section or switch to Smooth Glide mode.');
    }

    const totalTimelineMs = segments.reduce((acc, s) => acc + s.durationMs, 0);
    const useFraming = Boolean(plateLayout?.enabled && fs.existsSync(framePlatePath));
    await page.bringToFront().catch(() => {});
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});

    const ffmpegArgs = [
      '-y',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-framerate',
      String(fps),
      '-i',
      '-',
    ];

    if (useFraming && plateLayout) {
      const filterComplex = `[0:v]scale=${plateLayout.screenWidth}:${plateLayout.screenHeight}:force_original_aspect_ratio=decrease,pad=${plateLayout.screenWidth}:${plateLayout.screenHeight}:(ow-iw)/2:(oh-ih)/2:color=#ffffff,pad=${targetRes.width}:${targetRes.height}:${plateLayout.screenX}:${plateLayout.screenY}:color=#111315[stage];[stage][1:v]overlay=0:0:format=auto,setsar=1,format=yuv420p`;
      ffmpegArgs.push('-i', framePlatePath, '-filter_complex', filterComplex);
    } else {
      const vfFilter = `scale=${targetRes.width}:${targetRes.height}:force_original_aspect_ratio=decrease,pad=${targetRes.width}:${targetRes.height}:(ow-iw)/2:(oh-ih)/2:color=#ffffff,setsar=1,format=yuv420p`;
      ffmpegArgs.push('-vf', vfFilter);
    }

    ffmpegArgs.push(
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-r',
      String(fps),
      '-movflags',
      '+faststart',
      '-an',
      outputFilePath
    );

    ffmpegProc = spawn('ffmpeg', ffmpegArgs);

    let ffmpegStderr = '';
    ffmpegProc.stderr?.on('data', (chunk) => {
      ffmpegStderr += chunk.toString();
      if (ffmpegStderr.length > 4000) {
        ffmpegStderr = ffmpegStderr.slice(-4000);
      }
    });

    const writeFrame = (buf: Buffer): Promise<void> => {
      if (!ffmpegProc || !ffmpegProc.stdin || ffmpegProc.stdin.destroyed) {
        return Promise.resolve();
      }
      const ok = ffmpegProc.stdin.write(buf);
      if (ok) return Promise.resolve();
      return new Promise((resolve) => {
        ffmpegProc!.stdin!.once('drain', () => resolve());
      });
    };

    let scrollHelperPage: Page | null = null;
    const injectInstantScrollAndHelper = async () => {
      if (scrollHelperPage === activePage) return;
      await activePage.evaluate(() => {
        if (!document.querySelector('style[data-ss-instant-scroll]')) {
          const st = document.createElement('style');
          st.setAttribute('data-ss-instant-scroll', 'true');
          st.textContent = 'html, body, * { scroll-behavior: auto !important; }';
          document.head?.appendChild(st);
        }
        (window as unknown as { __ssScrollPage?: (pos: number, notify: boolean) => void }).__ssScrollPage = (
          pos: number,
          notify: boolean
        ) => {
          const docEl = document.scrollingElement || document.documentElement;
          const canDocScroll = docEl.scrollHeight > window.innerHeight + 16;
          if (canDocScroll) {
            window.scrollTo({ top: pos, left: 0, behavior: 'instant' as ScrollBehavior });
            if (Math.abs(docEl.scrollTop - pos) > 2) {
              docEl.scrollTop = pos;
            }
            if (notify) {
              document.dispatchEvent(new Event('scroll', { bubbles: true }));
              window.dispatchEvent(new Event('scroll'));
            }
            return;
          }
          // Fallback for full-height app shells scrolling inside an overflow-y container
          const candidates = [
            document.body,
            document.querySelector('main'),
            document.querySelector('#__next'),
            document.querySelector('#root'),
            document.querySelector('#app'),
            ...Array.from(document.querySelectorAll('body > div')),
          ].filter(Boolean) as HTMLElement[];

          let best: HTMLElement | null = null;
          let bestHeight = window.innerHeight + 16;
          for (const el of candidates) {
            const style = window.getComputedStyle(el);
            if (
              (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
              el.scrollHeight > bestHeight
            ) {
              bestHeight = el.scrollHeight;
              best = el;
            }
          }
          if (best) {
            best.scrollTop = pos;
            if (notify) {
              best.dispatchEvent(new Event('scroll', { bubbles: true }));
              document.dispatchEvent(new Event('scroll', { bubbles: true }));
              window.dispatchEvent(new Event('scroll'));
            }
          } else {
            window.scrollTo({ top: pos, left: 0, behavior: 'instant' as ScrollBehavior });
            if (notify) {
              document.dispatchEvent(new Event('scroll', { bubbles: true }));
              window.dispatchEvent(new Event('scroll'));
            }
          }
        };
      });
      scrollHelperPage = activePage;
    };

    const scrollAndSettleDoubleRaf = async (y: number, notifyScroll: boolean) => {
      await activePage.evaluate(
        ({ pos, notify }) =>
          new Promise<void>((resolve) => {
            const fn = (window as unknown as { __ssScrollPage?: (p: number, n: boolean) => void }).__ssScrollPage;
            if (fn) fn(pos, notify);
            else window.scrollTo({ top: pos, left: 0, behavior: 'instant' as ScrollBehavior });
            // Double rAF guarantees IntersectionObserver + CSS transitions + paint commit execute before frame grab
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
        { pos: y, notify: notifyScroll }
      );
    };

    // Real-time CDP screencast pipeline for pause/hero showcase segments so animations play at 1:1 speed from 0ms
    let screencastActive = false;
    let screencastArmed = false;
    let latestScreencastBuf: Buffer | null = null;
    let attachedCdp: CDPSession | null = null;

    const ensureScreencastListener = (targetCdp: CDPSession) => {
      if (attachedCdp === targetCdp) return;
      attachedCdp = targetCdp;
      targetCdp.on('Page.screencastFrame', async (ev: { data: string; sessionId: number }) => {
        if (screencastArmed) {
          latestScreencastBuf = Buffer.from(ev.data, 'base64');
        }
        await targetCdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
      });
    };

    const startPauseScreencast = async () => {
      if (screencastActive) return;
      ensureScreencastListener(activeCdp);
      screencastArmed = true;
      screencastActive = true;
      await activeCdp
        .send('Page.startScreencast', {
          format: 'jpeg',
          quality: 92,
          maxWidth: vpWidth,
          maxHeight: vpHeight,
          everyNthFrame: 1,
        })
        .catch(() => {
          screencastActive = false;
        });
    };

    const stopPauseScreencast = async () => {
      if (!screencastActive) return;
      screencastActive = false;
      await activeCdp.send('Page.stopScreencast').catch(() => {});
    };

    // Start a fresh page inside the same HTTP-cache-warmed BrowserContext when starting near the hero in live-reveal mode
    // so first-visit intros (including sessionStorage-gated preloaders & load animations) replay cleanly from Frame 0.
    const shouldReplayHeroLoad = animationMode === 'live-reveal' && segments[0].startY <= 120;
    if (shouldReplayHeroLoad) {
      emitProgress(job, {
        status: 'preparing_capture',
        progress: 19,
        elapsedMs: Date.now() - startWallMs,
        message: 'Starting fresh live capture from page launch…',
      });

      await page
        .evaluate(() => {
          try {
            sessionStorage.clear();
            localStorage.clear();
          } catch {
            // ignore storage errors on opaque origins
          }
        })
        .catch(() => {});

      const capturePage = await context.newPage();
      await attachSafetyRouting(capturePage);
      const captureCdp = await context.newCDPSession(capturePage);
      await page.close().catch(() => {});

      activePage = capturePage;
      activeCdp = captureCdp;
      await activePage.bringToFront().catch(() => {});
      await activeCdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});

      latestScreencastBuf = null;
      screencastArmed = false;
      ensureScreencastListener(activeCdp);
      screencastActive = true;
      await activeCdp
        .send('Page.startScreencast', {
          format: 'jpeg',
          quality: 92,
          maxWidth: vpWidth,
          maxHeight: vpHeight,
          everyNthFrame: 1,
        })
        .catch(() => {
          screencastActive = false;
        });

      await activePage.goto(urlCheck.normalizedUrl, {
        waitUntil: 'commit',
        timeout: Math.max(8000, payload.readiness.maxTimeoutMs),
      });
      if (!isUrlSafeForNavigation(activePage.url())) {
        throw new Error('Redirected website address is not allowed.');
      }

      // Wait until real styled content mounts (text or visible media/preloader) so blank white pre-hydration frames are never recorded
      const paintDeadline = performance.now() + 4500;
      while (performance.now() < paintDeadline && !job.cancelRequested) {
        const ready = await activePage
          .evaluate(() => {
            const body = document.body;
            if (!body || body.children.length === 0) return false;
            const sheetsReady =
              document.readyState === 'complete' ||
              Array.from(
                document.querySelectorAll(
                  'link[rel="stylesheet"]:not([media="print"]):not([disabled])'
                )
              ).every((l) => Boolean((l as HTMLLinkElement).sheet));
            if (!sheetsReady) return false;

            const textLen = body.innerText?.trim().length || 0;
            if (textLen > 0) return true;

            const visuals = Array.from(
              document.querySelectorAll(
                'canvas, svg, img, video, h1, h2, [class*="hero"], [class*="loader"], [class*="preloader"], [class*="curtain"]'
              )
            );
            return visuals.some((el) => {
              const st = window.getComputedStyle(el);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const r = el.getBoundingClientRect();
              return r.width >= 16 && r.height >= 16;
            });
          })
          .catch(() => false);
        if (ready) break;
        await new Promise((r) => setTimeout(r, 12));
      }

      // If an intro animation/loader/canvas is already running, capture from 0ms; otherwise give cached fonts/hero photos <=150ms to finish decoding
      await activePage
        .evaluate(async () => {
          const hasActiveIntro =
            (document.getAnimations?.().some((a) => a.playState === 'running') ?? false) ||
            document.querySelector('canvas, video, [class*="loader"], [class*="preloader"], [class*="curtain"]') !== null;
          if (!hasActiveIntro) {
            const waitTimeout = new Promise<void>((res) => setTimeout(res, 150));
            const fontsTask = document.fonts?.ready?.catch(() => {}) || Promise.resolve();
            const heroImgs = Array.from(document.images).filter((img) => {
              const r = img.getBoundingClientRect();
              return !img.complete && r.width >= 24 && r.height >= 24 && r.top < window.innerHeight;
            });
            const imgsTask = Promise.all(
              heroImgs.map(
                (img) =>
                  new Promise<void>((res) => {
                    img.addEventListener('load', () => res(), { once: true });
                    img.addEventListener('error', () => res(), { once: true });
                    setTimeout(res, 150);
                  })
              )
            );
            await Promise.race([Promise.all([fontsTask, imgsTask]), waitTimeout]);
          }
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
        })
        .catch(() => {});

      latestScreencastBuf = null;
      screencastArmed = true;

      if (segments[0].startY > 0) {
        await injectInstantScrollAndHelper();
        await scrollAndSettleDoubleRaf(segments[0].startY, true);
      } else {
        await activePage
          .evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())))
          .catch(() => {});
        const firstFrameWait = performance.now() + 45;
        while (!latestScreencastBuf && performance.now() < firstFrameWait) {
          await new Promise((r) => setTimeout(r, 10));
        }
        if (!latestScreencastBuf) {
          const shot = await activeCdp
            .send('Page.captureScreenshot', {
              format: 'jpeg',
              quality: 92,
              optimizeForSpeed: true,
            })
            .catch(() => null);
          if (shot?.data) {
            latestScreencastBuf = Buffer.from(shot.data, 'base64');
          }
        }
      }
    } else {
      await injectInstantScrollAndHelper();
      // Position at starting Y cleanly before frame 0
      await scrollAndSettleDoubleRaf(segments[0].startY, segments[0].startY > 0);
      await activePage.waitForTimeout(140);
    }

    emitProgress(job, {
      status: 'recording',
      progress: 20,
      estimatedTotalMs: totalTimelineMs,
      estimatedRemainingMs: totalTimelineMs,
      currentScrollY: segments[0].startY,
      currentSectionId: segments[0].sectionId,
      currentSectionName: segments[0].sectionName,
      message: 'Recording your website live…',
    });

    let timelineElapsedMs = 0;
    const frameIntervalMs = 1000 / fps;
    let totalFramesWritten = 0;
    let lastScrolledY = segments[0].startY;

    for (const seg of segments) {
      if (job.cancelRequested || job.stopRequested) break;

      if (seg.type === 'pause') {
        const moved = Math.abs(seg.startY - lastScrolledY) >= 1;
        if (moved) {
          await stopPauseScreencast();
          latestScreencastBuf = null;
          await injectInstantScrollAndHelper();
          await scrollAndSettleDoubleRaf(seg.startY, true);
          lastScrolledY = seg.startY;
        }
        await startPauseScreencast();

        if (!latestScreencastBuf) {
          const waitUntilMs = performance.now() + 80;
          while (!latestScreencastBuf && performance.now() < waitUntilMs) {
            await new Promise((r) => setTimeout(r, 10));
          }
          if (!latestScreencastBuf) {
            const shot = await activeCdp.send('Page.captureScreenshot', {
              format: 'jpeg',
              quality: 92,
              optimizeForSpeed: true,
            });
            latestScreencastBuf = Buffer.from(shot.data, 'base64');
          }
        }

        const totalFrames = Math.max(1, Math.round((seg.durationMs / 1000) * fps));
        let pauseWallStart = performance.now();

        for (let f = 0; f < totalFrames; f++) {
          if (job.paused) {
            const pausedAt = performance.now();
            while (job.paused && !job.cancelRequested && !job.stopRequested) {
              await new Promise((r) => setTimeout(r, 120));
            }
            pauseWallStart += performance.now() - pausedAt;
          }
          if (job.cancelRequested || job.stopRequested) break;

          const targetRelMs = f * frameIntervalMs;
          const remainMs = targetRelMs - (performance.now() - pauseWallStart);
          if (remainMs > 2) {
            await new Promise((r) => setTimeout(r, remainMs));
          }

          await writeFrame(latestScreencastBuf);
          totalFramesWritten++;
          timelineElapsedMs += frameIntervalMs;

          if (f % Math.max(2, Math.round(fps / 3)) === 0 || f === totalFrames - 1) {
            const seqRatio = Math.min(1, timelineElapsedMs / Math.max(1, totalTimelineMs));
            emitProgress(job, {
              progress: Math.round(20 + seqRatio * 68),
              elapsedMs: Date.now() - startWallMs,
              estimatedRemainingMs: Math.max(0, Math.round(totalTimelineMs - timelineElapsedMs)),
              currentSectionId: seg.sectionId,
              currentSectionName: seg.sectionName,
              currentScrollY: seg.startY,
              currentSpeedPxPerSec: 0,
              message: `Showing ${seg.sectionName || 'section'}…`,
            });
          }
        }
      } else {
        // Active smooth eased scroll segment paced deterministically for live scroll-triggered animations
        await stopPauseScreencast();
        latestScreencastBuf = null;
        await injectInstantScrollAndHelper();

        const totalFrames = Math.max(2, Math.round((seg.durationMs / 1000) * fps));
        for (let f = 0; f < totalFrames; f++) {
          while (job.paused && !job.cancelRequested && !job.stopRequested) {
            await new Promise((r) => setTimeout(r, 120));
          }
          if (job.cancelRequested || job.stopRequested) break;

          const frameStart = performance.now();
          const t = totalFrames <= 1 ? 1 : f / (totalFrames - 1);
          const eased = evaluateEasing(t, seg.easing);
          const y = Math.round(seg.startY + (seg.endY - seg.startY) * eased);

          const moved = Math.abs(y - lastScrolledY) >= 1;
          await scrollAndSettleDoubleRaf(y, moved);
          lastScrolledY = y;

          const shot = await activeCdp.send('Page.captureScreenshot', {
            format: 'jpeg',
            quality: 92,
          });
          await writeFrame(Buffer.from(shot.data, 'base64'));
          totalFramesWritten++;
          timelineElapsedMs += frameIntervalMs;

          const frameElapsed = performance.now() - frameStart;
          const waitMs = frameIntervalMs - frameElapsed;
          if (waitMs > 2) {
            await new Promise((r) => setTimeout(r, waitMs));
          }

          if (f % Math.max(2, Math.round(fps / 4)) === 0 || f === totalFrames - 1) {
            const seqRatio = Math.min(1, timelineElapsedMs / Math.max(1, totalTimelineMs));
            emitProgress(job, {
              progress: Math.round(20 + seqRatio * 68),
              elapsedMs: Date.now() - startWallMs,
              estimatedRemainingMs: Math.max(0, Math.round(totalTimelineMs - timelineElapsedMs)),
              currentSectionId: seg.sectionId,
              currentSectionName: seg.sectionName,
              currentScrollY: y,
              currentSpeedPxPerSec: seg.speedPxPerSec,
              message: `Scrolling ${seg.sectionName || 'page'}…`,
            });
          }
        }
      }
    }

    await stopPauseScreencast();

    if (job.cancelRequested) {
      ffmpegProc.kill('SIGKILL');
      if (fs.existsSync(outputFilePath)) fs.unlinkSync(outputFilePath);
      return;
    }

    emitProgress(job, {
      status: 'encoding',
      progress: 92,
      elapsedMs: Date.now() - startWallMs,
      estimatedRemainingMs: 1200,
      message: useFraming
        ? 'Adding your device frame & saving MP4 video…'
        : 'Putting your MP4 video together…',
    });

    await new Promise<void>((resolve, reject) => {
      if (!ffmpegProc) return resolve();
      ffmpegProc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Video encoder stopped unexpectedly (code ${code}): ${ffmpegStderr.slice(-300)}`));
      });
      ffmpegProc.on('error', reject);
      ffmpegProc.stdin?.end();
    });

    const stat = fs.statSync(outputFilePath);
    const durationSec = Number((totalFramesWritten / fps).toFixed(2));
    const slug = new URL(urlCheck.normalizedUrl).hostname.replace(/[^a-z0-9.-]/gi, '_');
    const downloadName = `${slug}_scrollstudio_${targetRes.width}x${targetRes.height}.mp4`;

    const outputMeta: GeneratedVideoOutput = {
      id: `vid_${job.id}`,
      jobId: job.id,
      url: `/api/jobs/${job.id}/video`,
      downloadUrl: `/api/jobs/${job.id}/video?download=1`,
      filename: downloadName,
      durationSec,
      width: targetRes.width,
      height: targetRes.height,
      fps,
      sizeBytes: stat.size,
      createdAt: new Date().toISOString(),
    };

    job.outputFilePath = outputFilePath;

    emitProgress(job, {
      status: 'completed',
      progress: 100,
      elapsedMs: Date.now() - startWallMs,
      estimatedRemainingMs: 0,
      message: 'Video ready for review and export',
      output: outputMeta,
    });
  } finally {
    try {
      if (ffmpegProc && ffmpegProc.exitCode === null && !ffmpegProc.killed) {
        ffmpegProc.kill('SIGKILL');
      }
    } catch {
      // ignore
    }
    try {
      if (fs.existsSync(framePlatePath)) {
        fs.unlinkSync(framePlatePath);
      }
    } catch {
      // ignore
    }
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

export function clearGeneratedOutputs(): number {
  let removed = 0;
  if (!fs.existsSync(OUTPUT_ROOT)) return 0;
  for (const file of fs.readdirSync(OUTPUT_ROOT)) {
    const full = path.join(OUTPUT_ROOT, file);
    if (full.startsWith(OUTPUT_ROOT + path.sep)) {
      try {
        fs.unlinkSync(full);
        removed++;
      } catch {
        // ignore
      }
    }
  }
  return removed;
}
