import crypto from 'node:crypto';
import type { Browser, BrowserContext, CDPSession, Page } from 'playwright-core';
import type {
  DetectedSection,
  LoadedPageMetadata,
  ReadinessConfig,
  ScreenshotConfig,
  ViewportConfig,
} from '../src/types/scrollstudio';
import { launchStudioBrowser } from './chromiumPath';
import {
  detectPageSections,
  hoverDomElementAtPoint,
  inspectDomElementAtPoint,
} from './sectionDetector';
import { isUrlSafeForNavigation, validatePublicHttpUrl } from './urlGuard';

export interface ActiveBrowserSession {
  id: string;
  url: string;
  finalUrl: string;
  title: string;
  browser: Browser;
  context: BrowserContext;
  cdp?: CDPSession;
  page: Page;
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  scrollWidth: number;
  scrollHeight: number;
  readinessTimedOut: boolean;
  readinessNotes: string[];
  sections: DetectedSection[];
  hasPreScrolled: boolean;
  lastAccessedAt: number;
  busy: boolean;
}

const sessions = new Map<string, ActiveBrowserSession>();
const SESSION_TTL_MS = 20 * 60 * 1000;

// Clean up idle sessions periodically
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (!session.busy && now - session.lastAccessedAt > SESSION_TTL_MS) {
      closeSession(id).catch(() => {});
    }
  }
}, 60 * 1000).unref();

export async function closeSession(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) return;
  sessions.delete(sessionId);
  try {
    await session.context.close();
  } catch {
    // ignore
  }
  try {
    await session.browser.close();
  } catch {
    // ignore
  }
}

export function getSession(sessionId: string): ActiveBrowserSession | undefined {
  const s = sessions.get(sessionId);
  if (s) {
    s.lastAccessedAt = Date.now();
  }
  return s;
}

export async function waitForPageReadiness(
  page: Page,
  readiness: ReadinessConfig
): Promise<{ timedOut: boolean; notes: string[] }> {
  const notes: string[] = [];
  let timedOut = false;
  const deadline = Date.now() + Math.max(3000, readiness.maxTimeoutMs);

  const remainingMs = () => Math.max(500, deadline - Date.now());

  try {
    await page.waitForLoadState('domcontentloaded', { timeout: remainingMs() });
    notes.push('DOM content loaded');
  } catch {
    timedOut = true;
    notes.push('DOM content load reached timeout ceiling');
  }

  try {
    await page.waitForLoadState('load', { timeout: Math.min(8000, remainingMs()) });
    notes.push('Window load event fired');
  } catch {
    notes.push('Window load event still pending; proceeding');
  }

  if (readiness.waitForNetworkIdle && remainingMs() > 800) {
    try {
      // Do not rely solely on networkidle indefinitely since many sites hold persistent sockets
      await page.waitForLoadState('networkidle', {
        timeout: Math.min(4500, remainingMs()),
      });
      notes.push('Network activity settled');
    } catch {
      notes.push('Persistent background network activity detected; continuing');
    }
  }

  if (readiness.waitForFonts && remainingMs() > 500) {
    try {
      await Promise.race([
        page.evaluate(() => document.fonts.ready),
        new Promise((resolve) => setTimeout(resolve, Math.min(3500, remainingMs()))),
      ]);
      notes.push('Web fonts ready');
    } catch {
      notes.push('Font check skipped');
    }
  }

  if (readiness.waitForImages && remainingMs() > 500) {
    try {
      await Promise.race([
        page.evaluate(async () => {
          const imgs = Array.from(document.images).filter((img) => {
            const rect = img.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight * 2;
          });
          await Promise.all(
            imgs.map(
              (img) =>
                img.complete ||
                new Promise<void>((res) => {
                  img.addEventListener('load', () => res(), { once: true });
                  img.addEventListener('error', () => res(), { once: true });
                  setTimeout(res, 2500);
                })
            )
          );
        }),
        new Promise((resolve) => setTimeout(resolve, Math.min(4000, remainingMs()))),
      ]);
      notes.push('Visible images decoded');
    } catch {
      notes.push('Some lazy images deferred');
    }
  }

  if (readiness.extraSettleMs > 0) {
    await page.waitForTimeout(Math.min(4000, readiness.extraSettleMs));
    notes.push(`Settled CSS transitions (${readiness.extraSettleMs}ms)`);
  }

  return { timedOut, notes };
}

export async function attachSafetyRouting(page: Page): Promise<void> {
  await page.addInitScript('globalThis.__name = globalThis.__name || function(t) { return t; };');
  await page.route('**/*', async (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl.startsWith('about:')) {
      await route.continue();
      return;
    }
    if (!isUrlSafeForNavigation(reqUrl)) {
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });
}

async function ensureInstantScrollHelper(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (!document.querySelector('style[data-ss-instant-scroll]')) {
      const st = document.createElement('style');
      st.setAttribute('data-ss-instant-scroll', 'true');
      st.textContent = 'html, body, * { scroll-behavior: auto !important; }';
      document.head?.appendChild(st);
    }
    if (!(window as unknown as { __ssScrollPage?: unknown }).__ssScrollPage) {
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
    }
  });
}

async function restoreFreshTopStateFromCache(
  page: Page,
  cdp: CDPSession | undefined,
  readiness: ReadinessConfig,
  fastReplay = false
): Promise<void> {
  if (fastReplay) {
    await page
      .evaluate(() => {
        try {
          sessionStorage.clear();
          localStorage.clear();
        } catch {
          // ignore
        }
      })
      .catch(() => {});
  }
  await page.reload({
    waitUntil: fastReplay ? 'commit' : 'domcontentloaded',
    timeout: Math.max(8000, readiness.maxTimeoutMs),
  });
  if (!fastReplay) {
    await page.waitForLoadState('load', { timeout: 2500 }).catch(() => {});
  }
  await page.evaluate(async (isFast) => {
    const deadline = performance.now() + (isFast ? 2400 : 1200);
    if (!isFast) {
      await Promise.race([
        document.fonts?.ready,
        new Promise<void>((resolve) => setTimeout(resolve, 750)),
      ]);
    }
    while (performance.now() < deadline) {
      const body = document.body;
      const hasBody = !!body && body.children.length > 0;
      const sheetsReady =
        document.readyState === 'complete' ||
        Array.from(
          document.querySelectorAll(
            'link[rel="stylesheet"]:not([media="print"]):not([disabled])'
          )
        ).every((l) => Boolean((l as HTMLLinkElement).sheet));
      const hasText = (body?.innerText?.trim().length || 0) > 0;
      const hasVisual = Array.from(
        document.querySelectorAll('img, svg, canvas, video, h1, h2, [class*="hero"], [class*="loader"]')
      ).some((el) => {
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width >= 16 && r.height >= 16;
      });
      if (hasBody && sheetsReady && (hasText || hasVisual)) {
        break;
      }
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
    }
  }, fastReplay).catch(() => {});
  await page.bringToFront().catch(() => {});
  await cdp?.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await ensureInstantScrollHelper(page);
  if (!fastReplay) {
    await page.waitForTimeout(220);
  }
}

async function measurePageDimensions(page: Page): Promise<{ scrollWidth: number; scrollHeight: number; title: string }> {
  return page.evaluate(() => {
    let maxH = Math.max(
      document.documentElement.scrollHeight,
      document.body?.scrollHeight || 0
    );
    const vpH = window.innerHeight;
    if (maxH <= vpH + 16) {
      const candidates = Array.from(document.querySelectorAll('main, #__next, #root, #app, body > div'));
      for (const el of candidates) {
        const st = window.getComputedStyle(el);
        if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > maxH) {
          maxH = Math.max(maxH, el.scrollHeight);
        }
      }
    }
    return {
      scrollWidth: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0),
      scrollHeight: maxH,
      title: document.title || location.hostname,
    };
  });
}

async function generateSectionThumbnails(
  page: Page,
  sections: DetectedSection[],
  viewportWidth: number,
  maxScrollHeight: number
): Promise<DetectedSection[]> {
  const updated: DetectedSection[] = [];
  // Capture compact preview thumbnails for top 14 sections so sidebar loads fast
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    if (i >= 14) {
      updated.push(sec);
      continue;
    }
    try {
      const clipY = Math.max(0, Math.min(maxScrollHeight - 60, sec.startY));
      const clipH = Math.max(60, Math.min(420, sec.height, maxScrollHeight - clipY));
      const buf = await page.screenshot({
        type: 'jpeg',
        quality: 55,
        clip: {
          x: 0,
          y: clipY,
          width: Math.max(100, viewportWidth),
          height: clipH,
        },
        animations: 'allow',
      });
      updated.push({
        ...sec,
        thumbnailDataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`,
      });
    } catch {
      updated.push(sec);
    }
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  return updated;
}

export async function loadWebsiteSession(params: {
  rawUrl: string;
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  previousSessionId?: string;
}): Promise<{
  metadata: LoadedPageMetadata;
  sections: DetectedSection[];
}> {
  const urlCheck = await validatePublicHttpUrl(params.rawUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    throw new Error(urlCheck.error || 'Invalid website URL.');
  }

  if (params.previousSessionId) {
    await closeSession(params.previousSessionId);
  }

  const browser = await launchStudioBrowser();
  const context = await browser.newContext({
    viewport: {
      width: Math.max(320, Math.min(2560, Math.round(params.viewport.width))),
      height: Math.max(320, Math.min(2560, Math.round(params.viewport.height))),
    },
    deviceScaleFactor: params.viewport.deviceScaleFactor || 1,
    reducedMotion: 'no-preference',
    ignoreHTTPSErrors: true,
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });

  const page = await context.newPage();
  await attachSafetyRouting(page);
  const cdp = await context.newCDPSession(page).catch(() => undefined);
  await page.bringToFront().catch(() => {});
  await cdp?.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});

  try {
    await page.goto(urlCheck.normalizedUrl, {
      waitUntil: 'domcontentloaded',
      timeout: Math.max(8000, params.readiness.maxTimeoutMs),
    });
  } catch (err) {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    const message = err instanceof Error ? err.message : 'Failed to load website';
    if (message.includes('ERR_NAME_NOT_RESOLVED')) {
      throw new Error('Could not resolve this domain name. Please check the URL and try again.');
    }
    if (message.includes('Timeout')) {
      throw new Error(
        'The website took too long to respond. Try increasing the loading timeout or check if the URL is accessible.'
      );
    }
    throw new Error(`Could not load website: ${message}`);
  }

  // Re-validate final URL after any redirects
  const finalUrl = page.url();
  if (!isUrlSafeForNavigation(finalUrl)) {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    throw new Error('Redirect target is not permitted.');
  }

  const readinessResult = await waitForPageReadiness(page, params.readiness);
  const dims = await measurePageDimensions(page);
  const rawSections = await detectPageSections(page);
  const sections = await generateSectionThumbnails(
    page,
    rawSections,
    params.viewport.width,
    dims.scrollHeight
  );

  // Restore clean un-scrolled y=0 state from cache if thumbnails scrolled below the fold
  if (rawSections.slice(0, 14).some((s) => s.startY > Math.round(params.viewport.height * 0.7))) {
    await restoreFreshTopStateFromCache(page, cdp, params.readiness).catch(() => {});
  } else {
    await ensureInstantScrollHelper(page);
  }

  const sessionId = `sess_${crypto.randomUUID().slice(0, 12)}`;
  const session: ActiveBrowserSession = {
    id: sessionId,
    url: urlCheck.normalizedUrl,
    finalUrl,
    title: dims.title,
    browser,
    context,
    cdp,
    page,
    viewport: params.viewport,
    readiness: params.readiness,
    scrollWidth: dims.scrollWidth,
    scrollHeight: dims.scrollHeight,
    readinessTimedOut: readinessResult.timedOut,
    readinessNotes: readinessResult.notes,
    sections,
    hasPreScrolled: false,
    lastAccessedAt: Date.now(),
    busy: false,
  };

  sessions.set(sessionId, session);

  return {
    metadata: {
      sessionId,
      url: urlCheck.normalizedUrl,
      finalUrl,
      title: dims.title,
      scrollWidth: dims.scrollWidth,
      scrollHeight: dims.scrollHeight,
      viewportWidth: params.viewport.width,
      viewportHeight: params.viewport.height,
      readinessTimedOut: readinessResult.timedOut,
      readinessNotes: readinessResult.notes,
      loadedAt: new Date().toISOString(),
    },
    sections,
  };
}

export async function reloadSession(
  sessionId: string,
  readinessOverride?: ReadinessConfig
): Promise<{ metadata: LoadedPageMetadata; sections: DetectedSection[] }> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  session.busy = true;
  try {
    const readiness = readinessOverride || session.readiness;
    session.readiness = readiness;
    await session.page.reload({
      waitUntil: 'domcontentloaded',
      timeout: Math.max(8000, readiness.maxTimeoutMs),
    });
    const readinessResult = await waitForPageReadiness(session.page, readiness);
    const dims = await measurePageDimensions(session.page);
    const rawSections = await detectPageSections(session.page);
    const sections = await generateSectionThumbnails(
      session.page,
      rawSections,
      session.viewport.width,
      dims.scrollHeight
    );

    if (rawSections.slice(0, 14).some((s) => s.startY > Math.round(session.viewport.height * 0.7))) {
      await restoreFreshTopStateFromCache(session.page, session.cdp, readiness).catch(() => {});
    } else {
      await ensureInstantScrollHelper(session.page);
    }

    session.title = dims.title;
    session.scrollWidth = dims.scrollWidth;
    session.scrollHeight = dims.scrollHeight;
    session.readinessTimedOut = readinessResult.timedOut;
    session.readinessNotes = readinessResult.notes;
    session.sections = sections;
    session.hasPreScrolled = false;

    return {
      metadata: {
        sessionId: session.id,
        url: session.url,
        finalUrl: session.page.url(),
        title: dims.title,
        scrollWidth: dims.scrollWidth,
        scrollHeight: dims.scrollHeight,
        viewportWidth: session.viewport.width,
        viewportHeight: session.viewport.height,
        readinessTimedOut: readinessResult.timedOut,
        readinessNotes: readinessResult.notes,
        loadedAt: new Date().toISOString(),
      },
      sections,
    };
  } finally {
    session.busy = false;
  }
}

export async function updateSessionViewport(
  sessionId: string,
  viewport: ViewportConfig
): Promise<{ metadata: LoadedPageMetadata; sections: DetectedSection[] }> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  session.busy = true;
  try {
    const safeWidth = Math.max(320, Math.min(2560, Math.round(viewport.width)));
    const safeHeight = Math.max(320, Math.min(2560, Math.round(viewport.height)));
    await session.page.setViewportSize({ width: safeWidth, height: safeHeight });
    await session.page.waitForTimeout(350);
    await session.page.evaluate(() => window.scrollTo(0, 0));

    const dims = await measurePageDimensions(session.page);
    const rawSections = await detectPageSections(session.page);
    const sections = await generateSectionThumbnails(
      session.page,
      rawSections,
      safeWidth,
      dims.scrollHeight
    );

    if (rawSections.slice(0, 14).some((s) => s.startY > Math.round(safeHeight * 0.7))) {
      await restoreFreshTopStateFromCache(session.page, session.cdp, session.readiness).catch(() => {});
    } else {
      await ensureInstantScrollHelper(session.page);
    }

    session.viewport = { ...viewport, width: safeWidth, height: safeHeight };
    session.scrollWidth = dims.scrollWidth;
    session.scrollHeight = dims.scrollHeight;
    session.sections = sections;
    session.hasPreScrolled = false;

    return {
      metadata: {
        sessionId: session.id,
        url: session.url,
        finalUrl: session.finalUrl,
        title: dims.title,
        scrollWidth: dims.scrollWidth,
        scrollHeight: dims.scrollHeight,
        viewportWidth: safeWidth,
        viewportHeight: safeHeight,
        readinessTimedOut: session.readinessTimedOut,
        readinessNotes: session.readinessNotes,
        loadedAt: new Date().toISOString(),
      },
      sections,
    };
  } finally {
    session.busy = false;
  }
}

export async function refreshSessionSections(sessionId: string): Promise<DetectedSection[]> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  session.busy = true;
  try {
    const dims = await measurePageDimensions(session.page);
    const rawSections = await detectPageSections(session.page);
    const sections = await generateSectionThumbnails(
      session.page,
      rawSections,
      session.viewport.width,
      dims.scrollHeight
    );
    session.scrollHeight = dims.scrollHeight;
    session.sections = sections;
    return sections;
  } finally {
    session.busy = false;
  }
}

export async function rewindSessionToTop(
  sessionId: string,
  forceFreshReload = false
): Promise<{ reloaded: boolean; scrollY: number }> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  session.busy = true;
  try {
    if (forceFreshReload || session.hasPreScrolled) {
      await restoreFreshTopStateFromCache(session.page, session.cdp, session.readiness, true);
      session.hasPreScrolled = false;
      return { reloaded: true, scrollY: 0 };
    }
    await ensureInstantScrollHelper(session.page);
    await session.page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const fn = (window as unknown as { __ssScrollPage?: (p: number, n: boolean) => void }).__ssScrollPage;
          if (fn) fn(0, true);
          else window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        })
    );
    return { reloaded: false, scrollY: 0 };
  } finally {
    session.busy = false;
  }
}

export async function renderSessionViewportFrame(
  sessionId: string,
  scrollY: number
): Promise<Buffer> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  // Wait briefly if session is reloading/rewinding
  const waitStart = Date.now();
  while (session.busy && Date.now() - waitStart < 3500) {
    await new Promise((r) => setTimeout(r, 40));
  }

  const clampedY = Math.max(
    0,
    Math.min(Math.max(0, session.scrollHeight - session.viewport.height), Math.round(scrollY))
  );
  if (clampedY > 120) {
    session.hasPreScrolled = true;
  }

  await ensureInstantScrollHelper(session.page);
  await session.page.evaluate(
    (y) =>
      new Promise<void>((resolve) => {
        const fn = (window as unknown as { __ssScrollPage?: (p: number, n: boolean) => void }).__ssScrollPage;
        if (fn) fn(y, true);
        else {
          window.scrollTo({ top: y, left: 0, behavior: 'instant' as ScrollBehavior });
          document.dispatchEvent(new Event('scroll', { bubbles: true }));
          window.dispatchEvent(new Event('scroll'));
        }
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
    clampedY
  );
  await session.page.waitForTimeout(clampedY === 0 ? 12 : 35);

  if (session.cdp) {
    try {
      const shot = await session.cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 82,
      });
      return Buffer.from(shot.data, 'base64');
    } catch {
      // fall through to Playwright screenshot
    }
  }
  return session.page.screenshot({ type: 'jpeg', quality: 82 });
}

export async function renderSessionFullPagePreview(sessionId: string): Promise<Buffer> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  session.busy = true;
  try {
    session.hasPreScrolled = true;
    // Trigger lazy-loaded images briefly for static full-page Screenshot mode canvas
    const maxY = Math.max(0, session.scrollHeight - session.viewport.height);
    const step = Math.max(400, session.viewport.height);
    for (let y = 0; y <= maxY; y += step) {
      await session.page.evaluate((pos) => window.scrollTo(0, pos), y);
      await session.page.waitForTimeout(90);
    }
    await session.page.evaluate(() => window.scrollTo(0, 0));
    await session.page.waitForTimeout(180);

    // Cap extreme height at 14000px for preview strip performance
    if (session.scrollHeight <= 14000) {
      return await session.page.screenshot({
        fullPage: true,
        type: 'jpeg',
        quality: 82,
      });
    }
    return await session.page.screenshot({
      type: 'jpeg',
      quality: 82,
      clip: {
        x: 0,
        y: 0,
        width: session.viewport.width,
        height: 14000,
      },
    });
  } finally {
    session.busy = false;
  }
}

export async function pickElementFromSession(
  sessionId: string,
  viewportX: number,
  viewportY: number,
  scrollY: number
): Promise<DetectedSection | null> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  session.busy = true;
  try {
    await session.page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior }), scrollY);
    await session.page.waitForTimeout(50);
    const picked = await inspectDomElementAtPoint(session.page, viewportX, viewportY);
    if (!picked) return null;

    try {
      const clipY = Math.max(0, Math.min(session.scrollHeight - 40, picked.startY));
      const clipH = Math.max(40, Math.min(360, picked.height, session.scrollHeight - clipY));
      const thumb = await session.page.screenshot({
        type: 'jpeg',
        quality: 55,
        clip: {
          x: 0,
          y: clipY,
          width: session.viewport.width,
          height: clipH,
        },
      });
      picked.thumbnailDataUrl = `data:image/jpeg;base64,${thumb.toString('base64')}`;
    } catch {
      // ignore thumbnail error
    }
    return picked;
  } finally {
    session.busy = false;
  }
}

export async function hoverElementInSession(
  sessionId: string,
  viewportX: number,
  viewportY: number,
  scrollY: number
) {
  const session = getSession(sessionId);
  if (!session || session.busy) return null;
  try {
    return await hoverDomElementAtPoint(session.page, viewportX, viewportY, scrollY);
  } catch {
    return null;
  }
}

export async function captureSessionScreenshot(params: {
  sessionId: string;
  mode: 'viewport' | 'full-page' | 'section' | 'custom';
  config: ScreenshotConfig;
  scrollY?: number;
  section?: { startY: number; endY: number; name: string };
  customRegion?: { x: number; y: number; width: number; height: number };
}): Promise<{ buffer: Buffer; width: number; height: number; filename: string }> {
  const session = getSession(params.sessionId);
  if (!session) throw new Error('Browser session expired. Please reload the URL.');

  session.busy = true;
  try {
    const ext = params.config.format === 'jpeg' ? 'jpg' : 'png';
    const type = params.config.format === 'jpeg' ? 'jpeg' : 'png';
    const quality = type === 'jpeg' ? Math.max(10, Math.min(100, params.config.jpegQuality)) : undefined;
    const slug = new URL(session.finalUrl).hostname.replace(/[^a-z0-9.-]/gi, '_');
    const stamp = Date.now();

    if (params.mode === 'full-page') {
      if (params.config.preScrollForLazyLoad) {
        session.hasPreScrolled = true;
        const maxY = Math.max(0, session.scrollHeight - session.viewport.height);
        const step = Math.max(350, Math.round(session.viewport.height * 0.8));
        for (let y = 0; y <= maxY; y += step) {
          await session.page.evaluate((pos) => window.scrollTo(0, pos), y);
          await session.page.waitForTimeout(160);
        }
        await session.page.evaluate(async () => {
          const imgs = Array.from(document.images);
          await Promise.all(
            imgs.map(
              (img) =>
                img.complete ||
                new Promise<void>((res) => {
                  img.addEventListener('load', () => res(), { once: true });
                  img.addEventListener('error', () => res(), { once: true });
                  setTimeout(res, 1500);
                })
            )
          );
          window.scrollTo(0, 0);
        });
        await session.page.waitForTimeout(250);
      }

      const dims = await measurePageDimensions(session.page);
      session.scrollHeight = dims.scrollHeight;
      const buffer = await session.page.screenshot({
        fullPage: true,
        type,
        quality,
      });
      return {
        buffer,
        width: session.viewport.width,
        height: dims.scrollHeight,
        filename: `${slug}_fullpage_${stamp}.${ext}`,
      };
    }

    if (params.mode === 'section' && params.section) {
      const startY = Math.max(0, Math.min(session.scrollHeight - 20, Math.round(params.section.startY)));
      const height = Math.max(20, Math.min(session.scrollHeight - startY, Math.round(params.section.endY - startY)));
      await session.page.evaluate((y) => window.scrollTo(0, y), startY);
      await session.page.waitForTimeout(200);
      const buffer = await session.page.screenshot({
        type,
        quality,
        clip: {
          x: 0,
          y: startY,
          width: session.viewport.width,
          height,
        },
      });
      return {
        buffer,
        width: session.viewport.width,
        height,
        filename: `${slug}_section_${stamp}.${ext}`,
      };
    }

    if (params.mode === 'custom' && params.customRegion) {
      const rx = Math.max(0, Math.min(session.viewport.width - 10, Math.round(params.customRegion.x)));
      const ry = Math.max(0, Math.min(session.scrollHeight - 10, Math.round(params.customRegion.y)));
      const rw = Math.max(10, Math.min(session.viewport.width - rx, Math.round(params.customRegion.width)));
      const rh = Math.max(10, Math.min(session.scrollHeight - ry, Math.round(params.customRegion.height)));
      await session.page.evaluate((y) => window.scrollTo(0, y), ry);
      await session.page.waitForTimeout(160);
      const buffer = await session.page.screenshot({
        type,
        quality,
        clip: { x: rx, y: ry, width: rw, height: rh },
      });
      return {
        buffer,
        width: rw,
        height: rh,
        filename: `${slug}_region_${stamp}.${ext}`,
      };
    }

    // Default: visible viewport
    const sy = Math.max(0, Math.round(params.scrollY || 0));
    await session.page.evaluate((y) => window.scrollTo(0, y), sy);
    await session.page.waitForTimeout(140);
    const buffer = await session.page.screenshot({ type, quality });
    return {
      buffer,
      width: session.viewport.width,
      height: session.viewport.height,
      filename: `${slug}_viewport_${stamp}.${ext}`,
    };
  } finally {
    session.busy = false;
  }
}
