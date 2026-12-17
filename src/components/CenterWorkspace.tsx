import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpToLine,
  Camera,
  ChevronDown,
  Crop,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FastForward,
  FolderArchive,
  Globe,
  HelpCircle,
  Layers,
  Laptop,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Square,
  Tablet,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { EngineStatus } from '../engine/CaptureEngine';
import type { HoveredElementRect } from '../lib/apiClient';
import { VIEWPORT_PRESETS, formatBytes } from '../lib/sequenceMath';
import {
  STUDIO_BACKDROPS,
  computeFramingLayout,
  isWorkstationFrame,
  normalizeStudioFraming,
  resolveOutputCanvasSize,
} from '../lib/studioFraming';
import { getWorkstationBackdropSrc } from '../lib/workstationAssets';
import type {
  CaptureSequenceItem,
  DetectedSection,
  GeneratedScreenshotOutput,
  GeneratedVideoOutput,
  GlobalScrollConfig,
  LoadedPageMetadata,
  OutputConfig,
  ScreenshotTargetMode,
  StudioCaptureMode,
  ViewportConfig,
} from '../types/scrollstudio';

export interface ProjectSavedAssetItem {
  id: string;
  kind: 'video' | 'screenshot';
  filename: string;
  objectUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  durationSec?: number;
  createdAt: string;
}

interface CenterWorkspaceProps {
  studioCaptureMode: StudioCaptureMode;
  onChangeStudioCaptureMode: (mode: StudioCaptureMode) => void;
  engineStatus: EngineStatus;
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  onLoadUrl: () => void;
  pageMeta: LoadedPageMetadata | null;
  previewImageUrl: string | null;
  getLiveFrameUrl: (scrollY: number, revision?: number) => string | null;
  onRewindLivePreview: (fresh?: boolean) => Promise<void>;
  isRewindingPreview: boolean;
  onLiveFrameSrcChange?: (src: string | null) => void;
  previewCacheKey: number;
  isLoadingPage: boolean;
  onProceedNow: () => void;
  viewport: ViewportConfig;
  onChangeViewport: (vp: ViewportConfig) => void;
  output: OutputConfig;
  sections: DetectedSection[];
  selectedSectionId: string | null;
  onSelectSection: (id: string) => void;
  scrollY: number;
  onScrollYChange: (y: number) => void;
  globalScroll: GlobalScrollConfig;
  sequence: CaptureSequenceItem[];
  isPickingElement: boolean;
  onTogglePickElement: () => void;
  onHoverElement: (viewportX: number, viewportY: number, scrollY: number) => Promise<HoveredElementRect | null>;
  onPickElementAtPoint: (viewportX: number, viewportY: number) => Promise<void>;
  onAddCustomRegionSection: (startY: number, endY: number) => void;
  onCustomRegionChange?: (region: { x: number; y: number; width: number; height: number } | null) => void;
  screenshotTargetMode: ScreenshotTargetMode;
  onChangeScreenshotTargetMode: (mode: ScreenshotTargetMode) => void;
  onCaptureScreenshot: (
    mode: 'viewport' | 'full-page' | 'section' | 'custom',
    customRegion?: { x: number; y: number; width: number; height: number }
  ) => Promise<void>;
  isCapturingScreenshot: boolean;
  lastScreenshot: GeneratedScreenshotOutput | null;
  onClearLastScreenshot: () => void;
  showingVideoReview: boolean;
  lastVideo: GeneratedVideoOutput | null;
  onCloseVideoReview: () => void;
  onRegenerateVideo: () => void;
  onQuickLoadSample: (url: string) => void;
  savedAssets: ProjectSavedAssetItem[];
  onSelectSavedAsset: (asset: ProjectSavedAssetItem) => void;
  onDeleteSavedAsset: (assetId: string) => void;
  onStartTour: () => void;
  onOpenBatchModal: () => void;
  batchSummaryLabel?: string | null;
  previewState: 'idle' | 'playing' | 'paused';
  previewSpeed: number;
  previewSectionName: string | null;
  previewProgressPct: number;
  onStartOrResumePreview: () => void;
  onPausePreview: () => void;
  onStopPreview: () => void;
  onRestartPreview: () => void;
}

export function CenterWorkspace({
  studioCaptureMode,
  onChangeStudioCaptureMode,
  engineStatus,
  urlInput,
  onUrlInputChange,
  onLoadUrl,
  pageMeta,
  previewImageUrl,
  getLiveFrameUrl,
  onRewindLivePreview,
  isRewindingPreview,
  onLiveFrameSrcChange,
  previewCacheKey,
  isLoadingPage,
  onProceedNow,
  viewport,
  onChangeViewport,
  output,
  sections,
  selectedSectionId,
  onSelectSection,
  scrollY,
  onScrollYChange,
  globalScroll,
  sequence,
  isPickingElement,
  onTogglePickElement,
  onHoverElement,
  onPickElementAtPoint,
  onAddCustomRegionSection,
  onCustomRegionChange,
  screenshotTargetMode,
  onChangeScreenshotTargetMode,
  onCaptureScreenshot,
  isCapturingScreenshot,
  lastScreenshot,
  onClearLastScreenshot,
  showingVideoReview,
  lastVideo,
  onCloseVideoReview,
  onRegenerateVideo,
  onQuickLoadSample,
  savedAssets,
  onSelectSavedAsset,
  onDeleteSavedAsset,
  onStartTour,
  onOpenBatchModal,
  batchSummaryLabel,
  previewState,
  previewSpeed,
  previewSectionName,
  previewProgressPct,
  onStartOrResumePreview,
  onPausePreview,
  onStopPreview,
  onRestartPreview,
}: CenterWorkspaceProps) {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [stageBounds, setStageBounds] = useState({ width: 880, height: 600 });
  const [zoomMode, setZoomMode] = useState<'fit' | 0.5 | 0.75 | 1>('fit');
  const [showOverlays, setShowOverlays] = useState(true);
  const [showCustomVp, setShowCustomVp] = useState(false);
  const [customW, setCustomW] = useState(String(viewport.width));
  const [customH, setCustomH] = useState(String(viewport.height));
  const [showShotMenu, setShowShotMenu] = useState(false);
  const [showAssetsDrawer, setShowAssetsDrawer] = useState(false);
  const [showMobileTools, setShowMobileTools] = useState(false);

  // Video review controls
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1 | 1.5 | 2>(1);
  const [loopVideo, setLoopVideo] = useState(false);

  // Static preview strip state (used only in Screenshot mode)
  const [stripLoaded, setStripLoaded] = useState(false);
  const [stripError, setStripError] = useState(false);

  // Double-buffered live Chromium frame state (used in Screen Record mode)
  const [committedLiveSrc, setCommittedLiveSrc] = useState<string | null>(null);
  const [liveFrameLoaded, setLiveFrameLoaded] = useState(false);
  const [liveFrameError, setLiveFrameError] = useState(false);
  const desiredScrollYRef = useRef(scrollY);
  const inFlightLiveFetchRef = useRef(false);
  const liveRevRef = useRef(1);
  const activeSessionRef = useRef<string | null>(pageMeta?.sessionId ?? null);
  const isPlayingRef = useRef(previewState === 'playing');
  const captureModeRef = useRef(studioCaptureMode);
  const replayBurstUntilRef = useRef<number>(0);

  // Live hover element inspector state
  const [hoveredElement, setHoveredElement] = useState<HoveredElementRect | null>(null);
  const lastHoverFetchRef = useRef<number>(0);

  // Region drawing mode
  const [isDrawingRegion, setIsDrawingRegion] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [drawCurrent, setDrawCurrent] = useState<{ x: number; y: number } | null>(null);
  const [pendingCustomRegion, setPendingCustomRegion] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const touchLastYRef = useRef<number | null>(null);

  useEffect(() => {
    setCustomW(String(viewport.width));
    setCustomH(String(viewport.height));
  }, [viewport.width, viewport.height]);

  useEffect(() => {
    setStripLoaded(false);
    setStripError(false);
  }, [pageMeta?.sessionId, previewCacheKey, previewImageUrl]);

  useEffect(() => {
    onCustomRegionChange?.(pendingCustomRegion);
  }, [pendingCustomRegion, onCustomRegionChange]);

  useEffect(() => {
    desiredScrollYRef.current = scrollY;
  }, [scrollY]);

  useEffect(() => {
    isPlayingRef.current = previewState === 'playing';
  }, [previewState]);

  useEffect(() => {
    captureModeRef.current = studioCaptureMode;
  }, [studioCaptureMode]);

  useEffect(() => {
    activeSessionRef.current = pageMeta?.sessionId ?? null;
    inFlightLiveFetchRef.current = false;
    setCommittedLiveSrc(null);
    setLiveFrameLoaded(false);
    setLiveFrameError(false);
    onLiveFrameSrcChange?.(null);
  }, [pageMeta?.sessionId, onLiveFrameSrcChange]);

  useEffect(() => {
    if (studioCaptureMode === 'record' && pageMeta?.sessionId && scrollY <= 5) {
      replayBurstUntilRef.current = Date.now() + 5000;
    } else if (scrollY > 5) {
      replayBurstUntilRef.current = 0;
    }
  }, [pageMeta?.sessionId, previewCacheKey, studioCaptureMode, scrollY, previewState]);

  const pumpLiveFrameQueue = useCallback(() => {
    if (captureModeRef.current !== 'record') return;
    const sessionId = activeSessionRef.current;
    if (!sessionId || inFlightLiveFetchRef.current) return;

    const targetY = Math.round(desiredScrollYRef.current);
    liveRevRef.current += 1;
    const nextUrl = getLiveFrameUrl(targetY, liveRevRef.current);
    if (!nextUrl) return;

    inFlightLiveFetchRef.current = true;
    const loader = new Image();
    loader.referrerPolicy = 'no-referrer';
    loader.onload = () => {
      if (activeSessionRef.current !== sessionId) {
        inFlightLiveFetchRef.current = false;
        return;
      }
      setCommittedLiveSrc(nextUrl);
      setLiveFrameLoaded(true);
      setLiveFrameError(false);
      onLiveFrameSrcChange?.(nextUrl);
      inFlightLiveFetchRef.current = false;

      const inReplayBurst = Date.now() < replayBurstUntilRef.current && targetY <= 5;
      if (
        captureModeRef.current === 'record' &&
        (Math.abs(Math.round(desiredScrollYRef.current) - targetY) >= 1 ||
          isPlayingRef.current ||
          inReplayBurst)
      ) {
        window.requestAnimationFrame(() => pumpLiveFrameQueue());
      }
    };
    loader.onerror = () => {
      inFlightLiveFetchRef.current = false;
      if (activeSessionRef.current === sessionId) {
        setLiveFrameError(true);
      }
    };
    loader.src = nextUrl;
  }, [getLiveFrameUrl, onLiveFrameSrcChange]);

  useEffect(() => {
    if (studioCaptureMode !== 'record' || !pageMeta || engineStatus.adapter === 'android-native') {
      return;
    }
    pumpLiveFrameQueue();
  }, [studioCaptureMode, pageMeta, scrollY, previewCacheKey, previewState, engineStatus.adapter, pumpLiveFrameQueue]);

  useEffect(() => {
    if (!isPickingElement) {
      setHoveredElement(null);
    }
  }, [isPickingElement]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, lastVideo?.url, showingVideoReview]);

  useEffect(() => {
    if (!showShotMenu && !lastScreenshot && !showAssetsDrawer && !showMobileTools) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lastScreenshot) onClearLastScreenshot();
        else if (showShotMenu) setShowShotMenu(false);
        else if (showAssetsDrawer) setShowAssetsDrawer(false);
        else if (showMobileTools) setShowMobileTools(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showShotMenu, lastScreenshot, showAssetsDrawer, showMobileTools, onClearLastScreenshot]);

  // Measure center stage area for clean proportional scaling on any viewport
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const isNarrow = entry.contentRect.width < 640;
        setStageBounds({
          width: Math.max(160, entry.contentRect.width - (isNarrow ? 34 : 68)),
          height: Math.max(160, entry.contentRect.height - (isNarrow ? 38 : 60)),
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const framing = useMemo(() => normalizeStudioFraming(output.framing), [output.framing]);
  const outputCanvas = useMemo(
    () => resolveOutputCanvasSize(viewport, output.resolution),
    [viewport, output.resolution]
  );
  const framingLayout = useMemo(
    () =>
      computeFramingLayout(
        outputCanvas.width,
        outputCanvas.height,
        viewport.width,
        viewport.height,
        framing
      ),
    [outputCanvas.width, outputCanvas.height, viewport.width, viewport.height, framing]
  );
  const backdropMeta = useMemo(
    () => STUDIO_BACKDROPS.find((b) => b.id === framing.backdrop) ?? STUDIO_BACKDROPS[0],
    [framing.backdrop]
  );

  const fitScale = useMemo(() => {
    const targetW = framingLayout.enabled ? framingLayout.canvasWidth : viewport.width;
    const targetH = framingLayout.enabled ? framingLayout.canvasHeight : viewport.height;
    const sx = stageBounds.width / targetW;
    const sy = stageBounds.height / targetH;
    return Math.min(1, sx, sy);
  }, [
    stageBounds,
    framingLayout.enabled,
    framingLayout.canvasWidth,
    framingLayout.canvasHeight,
    viewport.width,
    viewport.height,
  ]);

  const scale = zoomMode === 'fit' ? fitScale : zoomMode;
  const contentScale = framingLayout.enabled
    ? (framingLayout.screenWidth * scale) / Math.max(1, viewport.width)
    : scale;
  const maxScrollY = pageMeta ? Math.max(0, pageMeta.scrollHeight - viewport.height) : 0;

  const startOrResumePreview = onStartOrResumePreview;
  const pausePreview = onPausePreview;
  const stopPreview = () => onStopPreview();
  const restartPreview = onRestartPreview;

  const handleStageWheel = (e: React.WheelEvent) => {
    if (!pageMeta || previewState === 'playing') return;
    if (zoomMode !== 'fit') return; // allow native container scroll when zoomed in
    e.preventDefault();
    const next = Math.max(0, Math.min(maxScrollY, Math.round(scrollY + e.deltaY)));
    onScrollYChange(next);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!pageMeta || previewState === 'playing' || isPickingElement || isDrawingRegion) return;
    if (e.touches.length === 1) {
      touchLastYRef.current = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchLastYRef.current === null || !pageMeta || previewState === 'playing') return;
    const dy = touchLastYRef.current - e.touches[0].clientY;
    touchLastYRef.current = e.touches[0].clientY;
    const next = Math.max(0, Math.min(maxScrollY, Math.round(scrollY + dy * 1.5)));
    onScrollYChange(next);
  };

  const handleTouchEnd = () => {
    touchLastYRef.current = null;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pageMeta) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const vpX = Math.max(
      0,
      Math.min(viewport.width, Math.round((e.clientX - rect.left) / contentScale))
    );
    const vpY = Math.max(
      0,
      Math.min(viewport.height, Math.round((e.clientY - rect.top) / contentScale))
    );

    if (isPickingElement) {
      setHoveredElement(null);
      onPickElementAtPoint(vpX, vpY);
      return;
    }

    if (isDrawingRegion) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDrawStart({ x: vpX, y: vpY });
      setDrawCurrent({ x: vpX, y: vpY });
      setPendingCustomRegion(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pageMeta) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const vpX = Math.max(
      0,
      Math.min(viewport.width, Math.round((e.clientX - rect.left) / contentScale))
    );
    const vpY = Math.max(
      0,
      Math.min(viewport.height, Math.round((e.clientY - rect.top) / contentScale))
    );

    if (isPickingElement && engineStatus.capabilities.canInspectCrossOriginDom) {
      const now = Date.now();
      if (now - lastHoverFetchRef.current > 110) {
        lastHoverFetchRef.current = now;
        onHoverElement(vpX, vpY, scrollY)
          .then((res) => {
            if (isPickingElement) setHoveredElement(res);
          })
          .catch(() => {});
      }
      return;
    }

    if (isDrawingRegion && drawStart) {
      setDrawCurrent({ x: vpX, y: vpY });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingRegion || !drawStart || !drawCurrent) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const x = Math.min(drawStart.x, drawCurrent.x);
    const y = Math.min(drawStart.y, drawCurrent.y) + scrollY;
    const width = Math.abs(drawCurrent.x - drawStart.x);
    const height = Math.abs(drawCurrent.y - drawStart.y);

    setDrawStart(null);
    setDrawCurrent(null);

    if (width >= 24 && height >= 24) {
      setPendingCustomRegion({ x, y, width, height });
    }
  };

  const previewStripUrl = previewImageUrl || '';

  const activeSection = useMemo(() => {
    if (selectedSectionId) {
      return sections.find((s) => s.id === selectedSectionId) || null;
    }
    return null;
  }, [sections, selectedSectionId]);

  const currentSectionUnderScroll = useMemo(() => {
    const mid = scrollY + viewport.height * 0.35;
    return sections.find((s) => mid >= s.startY && mid <= s.endY) || null;
  }, [sections, scrollY, viewport.height]);

  const videoAssets = useMemo(
    () => savedAssets.filter((a) => a.kind === 'video'),
    [savedAssets]
  );

  // Dedicated Video Output & Review Screen
  if (showingVideoReview && lastVideo) {
    return (
      <main className="flex-1 min-w-0 bg-[#F4F1EA] flex flex-col h-full overflow-hidden">
        <div className="min-h-12 shrink-0 bg-[#FFFDF9] border-b border-[#E6E0D4] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Video className="w-4 h-4 text-[#C83E22] shrink-0" />
            <span className="text-xs font-semibold text-[#161412] truncate max-w-[200px] sm:max-w-xs">
              Ready to Download — {lastVideo.filename}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onCloseVideoReview}
              className="min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#161412] bg-[#FFFDF9] border border-[#D6CFC1] rounded-md hover:bg-[#F7F4EC] transition-colors whitespace-nowrap cursor-pointer"
            >
              Edit Settings
            </button>
            <button
              type="button"
              onClick={onRegenerateVideo}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#161412] bg-[#FFFDF9] border border-[#D6CFC1] rounded-md hover:bg-[#F7F4EC] transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Again</span>
            </button>
            <a
              href={lastVideo.downloadUrl}
              download={lastVideo.filename}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white bg-[#C83E22] rounded-md hover:bg-[#AE3218] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download MP4</span>
            </a>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 sm:p-6 flex flex-col items-center gap-5">
          <div className="w-full max-w-4xl bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg overflow-hidden">
            <div className="bg-[#161412] flex items-center justify-center max-h-[58vh]">
              <video
                ref={videoRef}
                key={lastVideo.url}
                src={lastVideo.url}
                controls
                autoPlay
                loop={loopVideo}
                playsInline
                className="max-h-[58vh] w-auto max-w-full outline-none"
              />
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[#E6E0D4] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-[#575148] font-mono tabular-nums">
                <span>
                  Length <strong className="text-[#161412]">{lastVideo.durationSec}s</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Size{' '}
                  <strong className="text-[#161412]">
                    {lastVideo.width}×{lastVideo.height}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-[#161412]">{lastVideo.fps} fps</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  File <strong className="text-[#161412]">{formatBytes(lastVideo.sizeBytes)}</strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5 bg-[#EFECE3] p-0.5 rounded">
                  {([0.5, 1, 1.5, 2] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className={`px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                        playbackRate === rate
                          ? 'bg-[#FFFDF9] text-[#161412] font-semibold shadow-xs'
                          : 'text-[#575148] hover:text-[#161412]'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setLoopVideo((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                    loopVideo
                      ? 'bg-[#FEF2EE] border-[#C83E22] text-[#C83E22]'
                      : 'bg-[#FFFDF9] border-[#E6E0D4] text-[#575148] hover:text-[#161412]'
                  }`}
                >
                  <Repeat className="w-3 h-3" />
                  <span>Loop</span>
                </button>
              </div>
            </div>
          </div>

          {/* Saved Video Takes for This Site */}
          {videoAssets.length > 0 && (
            <div className="w-full max-w-4xl bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#161412]">
                  Saved Video Takes ({videoAssets.length})
                </h3>
                <span className="text-[11px] text-[#575148]">Saved privately on this device</span>
              </div>
              <div className="divide-y divide-[#EFECE3]">
                {videoAssets.map((item) => (
                  <div
                    key={item.id}
                    className="py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSavedAsset(item)}
                      className="text-left min-w-0 flex-1 hover:text-[#C83E22] cursor-pointer"
                    >
                      <div className="font-medium text-[#161412] truncate">{item.filename}</div>
                      <div className="text-[11px] font-mono tabular-nums text-[#575148]">
                        {item.width}×{item.height} · {item.durationSec ?? '—'}s ·{' '}
                        {formatBytes(item.sizeBytes)} ·{' '}
                        {new Date(item.createdAt).toLocaleTimeString()}
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={item.objectUrl}
                        download={item.filename}
                        className="p-1.5 text-[#575148] hover:text-[#161412] border border-[#E6E0D4] rounded"
                        title="Download MP4"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedAsset(item.id)}
                        className="p-1.5 text-[#575148] hover:text-[#B91C1C] border border-[#E6E0D4] rounded cursor-pointer"
                        title="Delete take"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 min-w-0 bg-[#F4F1EA] flex flex-col h-full overflow-hidden relative">
      {/* Top Preview Toolbar */}
      <div
        role="toolbar"
        aria-label="Screen size and preview tools"
        className="min-h-12 shrink-0 bg-[#FFFDF9] border-b border-[#E6E0D4] px-2.5 sm:px-3.5 py-1.5"
      >
        {/* Mobile Compact Single-Row Toolbar (< md) */}
        <div className="flex md:hidden items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {/* Compact Video vs Screenshot switcher on mobile */}
            <div
              role="group"
              aria-label="Capture mode"
              className="flex items-center gap-0.5 bg-[#EFECE3] p-0.5 rounded-md border border-[#D6CFC1]/70 shrink-0"
            >
              <button
                type="button"
                aria-pressed={studioCaptureMode === 'record'}
                aria-label="Screen Record mode"
                onClick={() => onChangeStudioCaptureMode('record')}
                className={`inline-flex items-center gap-1 min-h-[34px] px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  studioCaptureMode === 'record'
                    ? 'bg-[#C83E22] text-white shadow-xs'
                    : 'text-[#575148]'
                }`}
              >
                <Video className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Video</span>
              </button>
              <button
                type="button"
                aria-pressed={studioCaptureMode === 'screenshot'}
                aria-label="Screenshot mode"
                onClick={() => onChangeStudioCaptureMode('screenshot')}
                className={`inline-flex items-center gap-1 min-h-[34px] px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  studioCaptureMode === 'screenshot'
                    ? 'bg-[#161412] text-[#FFFDF9] shadow-xs'
                    : 'text-[#575148]'
                }`}
              >
                <Camera className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Shot</span>
              </button>
            </div>

            <select
              aria-label="Screen size"
              value={viewport.preset}
              onChange={(e) => {
                const val = e.target.value as ViewportConfig['preset'];
                if (val === 'custom') {
                  setShowCustomVp(true);
                } else {
                  setShowCustomVp(false);
                  const p = VIEWPORT_PRESETS[val];
                  onChangeViewport({ ...viewport, preset: val, width: p.width, height: p.height });
                }
              }}
              className="min-h-[38px] min-w-0 flex-1 max-w-[144px] px-2 py-1.5 text-xs font-medium bg-[#F7F4EC] border border-[#E6E0D4] rounded-md text-[#161412] truncate"
            >
              <option value="desktop">Desktop</option>
              <option value="laptop">Laptop</option>
              <option value="tablet">Tablet</option>
              <option value="mobile">Phone</option>
              <option value="custom">Custom ({viewport.width})</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-expanded={showMobileTools}
              aria-label="Preview tools"
              onClick={() => {
                setShowShotMenu(false);
                setShowMobileTools((v) => !v);
              }}
              className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                showMobileTools || isPickingElement || isDrawingRegion
                  ? 'bg-[#161412] text-[#FFFDF9] border-[#161412]'
                  : 'bg-[#FFFDF9] text-[#161412] border-[#E6E0D4]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tools</span>
            </button>

            <button
              type="button"
              onClick={onStartTour}
              aria-label="Quick 1-minute guide"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#575148] hover:text-[#161412] bg-[#FFFDF9] border border-[#E6E0D4] rounded-md cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Desktop Full Toolbar (md+) */}
        <div className="hidden md:flex flex-wrap items-center justify-between gap-2">
          {/* Group 1: Screen Size */}
          <div
            role="group"
            aria-label="Screen size presets"
            className="flex items-center gap-0.5 sm:gap-1 bg-[#EFECE3] p-0.5 rounded-md max-w-full overflow-x-auto"
          >
            {(
              [
                { id: 'desktop', label: 'Desktop', Icon: Monitor },
                { id: 'laptop', label: 'Laptop', Icon: Laptop },
                { id: 'tablet', label: 'Tablet', Icon: Tablet },
                { id: 'mobile', label: 'Phone', Icon: Smartphone },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = viewport.preset === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${label} screen size`}
                  onClick={() => {
                    setShowCustomVp(false);
                    const p = VIEWPORT_PRESETS[id];
                    onChangeViewport({ ...viewport, preset: id, width: p.width, height: p.height });
                  }}
                  className={`inline-flex items-center gap-1.5 min-h-[32px] px-2 sm:px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#FFFDF9] text-[#161412] shadow-xs'
                      : 'text-[#575148] hover:text-[#161412]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              aria-expanded={showCustomVp}
              aria-label={`Custom screen size ${viewport.width} by ${viewport.height}`}
              onClick={() => setShowCustomVp((v) => !v)}
              className={`min-h-[32px] px-2 sm:px-2.5 py-1 text-[11px] font-mono tabular-nums rounded transition-colors whitespace-nowrap cursor-pointer ${
                viewport.preset === 'custom' || showCustomVp
                  ? 'bg-[#FFFDF9] text-[#161412] shadow-xs'
                  : 'text-[#575148] hover:text-[#161412]'
              }`}
            >
              {viewport.width}×{viewport.height}
            </button>
          </div>

          {/* Group 2: Pick, Snapshot & Guide */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {savedAssets.length > 0 && (
              <button
                type="button"
                aria-expanded={showAssetsDrawer}
                onClick={() => setShowAssetsDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-[#E6E0D4] bg-[#FFFDF9] text-[#161412] hover:bg-[#F7F4EC] whitespace-nowrap cursor-pointer"
              >
                <FolderArchive className="w-3.5 h-3.5 text-[#575148]" aria-hidden="true" />
                <span>Saved ({savedAssets.length})</span>
              </button>
            )}

            {pageMeta && (
              <>
                <select
                  aria-label="Preview zoom"
                  value={String(zoomMode)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setZoomMode(v === 'fit' ? 'fit' : (Number(v) as 0.5 | 0.75 | 1));
                  }}
                  className="min-h-[34px] px-2 py-1.5 text-[11px] font-mono bg-[#FFFDF9] border border-[#E6E0D4] rounded-md text-[#161412] cursor-pointer"
                >
                  <option value="fit">Fit ({Math.round(fitScale * 100)}%)</option>
                  <option value="0.5">50%</option>
                  <option value="0.75">75%</option>
                  <option value="1">100%</option>
                </select>

                <button
                  type="button"
                  aria-pressed={showOverlays}
                  aria-label={showOverlays ? 'Hide section outlines' : 'Show section outlines'}
                  onClick={() => setShowOverlays((v) => !v)}
                  title={showOverlays ? 'Hide section outlines' : 'Show section outlines'}
                  className="min-w-[34px] min-h-[34px] flex items-center justify-center text-[#575148] hover:text-[#161412] bg-[#FFFDF9] border border-[#E6E0D4] rounded-md hover:bg-[#F7F4EC] cursor-pointer"
                >
                  {showOverlays ? (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onScrollYChange(0)}
                  title="Jump back to top"
                  aria-label={`Jump to top (currently ${scrollY} of ${maxScrollY} pixels)`}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2 sm:px-2.5 py-1.5 text-[11px] font-mono tabular-nums text-[#575148] hover:text-[#161412] bg-[#FFFDF9] border border-[#E6E0D4] rounded-md hover:bg-[#F7F4EC] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ArrowUpToLine className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{scrollY}px</span>
                  <span className="hidden sm:inline text-[#787066]">/ {maxScrollY}px</span>
                </button>

                <div className="hidden sm:block h-5 w-px bg-[#E6E0D4] mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  aria-pressed={isPickingElement}
                  onClick={() => {
                    setIsDrawingRegion(false);
                    setPendingCustomRegion(null);
                    onTogglePickElement();
                  }}
                  title="Click any part of the page to highlight it"
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    isPickingElement
                      ? 'bg-[#C83E22] text-white border-[#C83E22]'
                      : 'bg-[#FFFDF9] text-[#161412] border-[#E6E0D4] hover:bg-[#F7F4EC]'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden lg:inline">Pick Part</span>
                </button>

                <button
                  type="button"
                  aria-pressed={isDrawingRegion}
                  onClick={() => {
                    if (isPickingElement) onTogglePickElement();
                    setIsDrawingRegion((v) => !v);
                    setPendingCustomRegion(null);
                  }}
                  title="Drag a custom box on the preview"
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    isDrawingRegion
                      ? 'bg-[#161412] text-[#FFFDF9] border-[#161412]'
                      : 'bg-[#FFFDF9] text-[#161412] border-[#E6E0D4] hover:bg-[#F7F4EC]'
                  }`}
                >
                  <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden lg:inline">Draw Area</span>
                </button>

                {studioCaptureMode === 'record' && (
                  <button
                    type="button"
                    disabled={isRewindingPreview || previewState === 'playing'}
                    onClick={() => {
                      onRewindLivePreview(true);
                    }}
                    title="Reset page to 0px and replay scroll reveal animations freshly"
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-[#E6E0D4] bg-[#FFFDF9] text-[#161412] hover:bg-[#F7F4EC] disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${isRewindingPreview ? 'animate-spin' : ''}`} aria-hidden="true" />
                    <span className="hidden lg:inline">Replay Top</span>
                  </button>
                )}

                {studioCaptureMode === 'screenshot' && (
                  <div className="relative">
                    <button
                      type="button"
                      disabled={isCapturingScreenshot}
                      aria-expanded={showShotMenu}
                      aria-haspopup="menu"
                      onClick={() => setShowShotMenu((v) => !v)}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-[#161412] bg-[#161412] text-[#FFFDF9] hover:bg-[#2E2924] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isCapturingScreenshot ? 'Snapping…' : 'Screenshot'}</span>
                      <ChevronDown className="w-3 h-3 text-[#D6CFC1]" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onStartTour}
              title="1-minute quick guide"
              aria-label="Start 1-minute quick guide"
              className="inline-flex items-center gap-1 min-h-[34px] px-2 py-1.5 text-[11px] font-medium text-[#575148] hover:text-[#161412] bg-[#FFFDF9] border border-[#E6E0D4] rounded-md hover:bg-[#F7F4EC] whitespace-nowrap cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Guide</span>
            </button>
          </div>
        </div>
      </div>

      {/* Shared Screenshot Dropdown Menu */}
      {showShotMenu && pageMeta && (
        <div
          role="menu"
          aria-label="Screenshot options"
          className="absolute right-3 top-12 w-56 bg-[#FFFDF9] border border-[#E6E0D4] rounded-md shadow-lg py-1 z-30"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setShowShotMenu(false);
              onCaptureScreenshot('viewport');
            }}
            className="w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-left text-xs text-[#161412] hover:bg-[#F7F4EC] cursor-pointer"
          >
            What&apos;s on Screen
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setShowShotMenu(false);
              onCaptureScreenshot('full-page');
            }}
            className="w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-left text-xs text-[#161412] hover:bg-[#F7F4EC] cursor-pointer"
          >
            Entire Page (Full Length)
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!activeSection}
            onClick={() => {
              setShowShotMenu(false);
              onCaptureScreenshot('section');
            }}
            className="w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-left text-xs text-[#161412] hover:bg-[#F7F4EC] disabled:opacity-40 cursor-pointer"
          >
            Highlighted Section
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!pendingCustomRegion}
            onClick={() => {
              setShowShotMenu(false);
              if (pendingCustomRegion) {
                onCaptureScreenshot('custom', pendingCustomRegion);
              }
            }}
            className="w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-left text-xs text-[#161412] hover:bg-[#F7F4EC] disabled:opacity-40 cursor-pointer"
          >
            Drawn Area
          </button>
        </div>
      )}

      {/* Mobile Tools Tray (< md) */}
      {showMobileTools && (
        <div className="md:hidden bg-[#FFFDF9] border-b border-[#E6E0D4] px-3 py-2.5 flex flex-wrap items-center gap-2 z-20">
          {savedAssets.length > 0 && (
            <button
              type="button"
              aria-expanded={showAssetsDrawer}
              onClick={() => {
                setShowAssetsDrawer((v) => !v);
                setShowMobileTools(false);
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border border-[#E6E0D4] bg-[#F7F4EC] text-[#161412] cursor-pointer"
            >
              <FolderArchive className="w-3.5 h-3.5 text-[#575148]" aria-hidden="true" />
              <span>Saved ({savedAssets.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowCustomVp((v) => !v);
              setShowMobileTools(false);
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border border-[#E6E0D4] bg-[#F7F4EC] text-[#161412] cursor-pointer"
          >
            <span>Custom Size</span>
          </button>
          {pageMeta && (
            <>
              <select
                aria-label="Preview zoom"
                value={String(zoomMode)}
                onChange={(e) => {
                  const v = e.target.value;
                  setZoomMode(v === 'fit' ? 'fit' : (Number(v) as 0.5 | 0.75 | 1));
                }}
                className="min-h-[40px] px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#E6E0D4] rounded-md text-[#161412]"
              >
                <option value="fit">Fit ({Math.round(fitScale * 100)}%)</option>
                <option value="0.5">50%</option>
                <option value="0.75">75%</option>
                <option value="1">100%</option>
              </select>
              <button
                type="button"
                aria-pressed={showOverlays}
                onClick={() => setShowOverlays((v) => !v)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                  showOverlays
                    ? 'bg-[#FEF2EE] border-[#C83E22] text-[#C83E22]'
                    : 'bg-[#F7F4EC] border-[#E6E0D4] text-[#161412]'
                }`}
              >
                {showOverlays ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>Outlines</span>
              </button>
              <button
                type="button"
                onClick={() => onScrollYChange(0)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-mono tabular-nums rounded-md border border-[#E6E0D4] bg-[#F7F4EC] text-[#161412] cursor-pointer"
              >
                <ArrowUpToLine className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Top ({scrollY}px)</span>
              </button>
              <button
                type="button"
                aria-pressed={isPickingElement}
                onClick={() => {
                  setIsDrawingRegion(false);
                  setPendingCustomRegion(null);
                  onTogglePickElement();
                  setShowMobileTools(false);
                }}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                  isPickingElement
                    ? 'bg-[#C83E22] text-white border-[#C83E22]'
                    : 'bg-[#F7F4EC] text-[#161412] border-[#E6E0D4]'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pick Part</span>
              </button>
              <button
                type="button"
                aria-pressed={isDrawingRegion}
                onClick={() => {
                  if (isPickingElement) onTogglePickElement();
                  setIsDrawingRegion((v) => !v);
                  setPendingCustomRegion(null);
                  setShowMobileTools(false);
                }}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                  isDrawingRegion
                    ? 'bg-[#161412] text-[#FFFDF9] border-[#161412]'
                    : 'bg-[#F7F4EC] text-[#161412] border-[#E6E0D4]'
                }`}
              >
                <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Draw Area</span>
              </button>
              {studioCaptureMode === 'record' && (
                <button
                  type="button"
                  disabled={isRewindingPreview || previewState === 'playing'}
                  onClick={() => {
                    onRewindLivePreview(true);
                    setShowMobileTools(false);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md border border-[#E6E0D4] bg-[#F7F4EC] text-[#161412] disabled:opacity-45 cursor-pointer"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isRewindingPreview ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Replay Top</span>
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Custom Screen Size Strip */}
      {showCustomVp && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const w = Math.max(320, Math.min(2560, parseInt(customW, 10) || 1440));
            const h = Math.max(320, Math.min(2560, parseInt(customH, 10) || 900));
            onChangeViewport({ ...viewport, preset: 'custom', width: w, height: h });
            setShowCustomVp(false);
          }}
          className="bg-[#FFFDF9] border-b border-[#E6E0D4] px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2.5 sm:gap-3 text-xs"
        >
          <span className="font-medium text-[#161412]">Custom Screen Size:</span>
          <label className="flex items-center gap-1.5 text-[#575148]">
            W
            <input
              type="number"
              min={320}
              max={2560}
              value={customW}
              onChange={(e) => setCustomW(e.target.value)}
              className="w-16 sm:w-20 px-2 py-1 font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[#575148]">
            H
            <input
              type="number"
              min={320}
              max={2560}
              value={customH}
              onChange={(e) => setCustomH(e.target.value)}
              className="w-16 sm:w-20 px-2 py-1 font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
            />
          </label>
          <button
            type="submit"
            className="px-3 py-1 font-semibold bg-[#161412] text-[#FFFDF9] rounded hover:bg-[#2E2924] cursor-pointer"
          >
            Apply
          </button>
        </form>
      )}

      {/* Custom drawn region action strip */}
      {pendingCustomRegion && (
        <div className="bg-[#FEF2EE] border-b border-[#F5C7BA] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs">
          <span className="font-mono tabular-nums text-[#9A2D16]">
            Selected Area: {pendingCustomRegion.width}×{pendingCustomRegion.height}px
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {studioCaptureMode === 'record' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onAddCustomRegionSection(
                      pendingCustomRegion.y,
                      pendingCustomRegion.y + pendingCustomRegion.height
                    );
                    setPendingCustomRegion(null);
                    setIsDrawingRegion(false);
                  }}
                  className="px-2.5 py-1 font-semibold bg-[#C83E22] text-white rounded hover:bg-[#AE3218] cursor-pointer"
                >
                  Add Area to Video Timeline
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeScreenshotTargetMode('custom');
                    onChangeStudioCaptureMode('screenshot');
                  }}
                  className="px-2.5 py-1 font-medium bg-[#FFFDF9] border border-[#F5C7BA] text-[#C83E22] rounded hover:bg-[#FCE5DD] cursor-pointer"
                >
                  Switch to Screenshot Mode
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onCaptureScreenshot('custom', pendingCustomRegion);
                  setIsDrawingRegion(false);
                }}
                className="px-2.5 py-1 font-semibold bg-[#161412] text-white rounded hover:bg-[#2E2924] cursor-pointer"
              >
                Save Image of Area
              </button>
            )}
            <button
              type="button"
              onClick={() => setPendingCustomRegion(null)}
              aria-label="Clear drawn area"
              className="min-w-[28px] min-h-[28px] flex items-center justify-center text-[#9A2D16] hover:text-[#161412] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Project Saved Captures Gallery Strip */}
      {showAssetsDrawer && savedAssets.length > 0 && (
        <div className="bg-[#FFFDF9] border-b border-[#E6E0D4] px-4 py-3 max-h-52 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#161412]">
              Saved Videos &amp; Images ({savedAssets.length})
            </span>
            <button
              type="button"
              onClick={() => setShowAssetsDrawer(false)}
              aria-label="Close saved items"
              className="min-w-[28px] min-h-[28px] flex items-center justify-center text-[#575148] hover:text-[#161412] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {savedAssets.map((item) => (
              <div
                key={item.id}
                className="p-2 border border-[#E6E0D4] rounded flex items-center justify-between gap-2 hover:bg-[#F7F4EC]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectSavedAsset(item);
                    setShowAssetsDrawer(false);
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="text-xs font-medium text-[#161412] truncate">
                    {item.kind === 'video' ? 'MP4 · ' : 'IMG · '}
                    {item.filename}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-[#575148]">
                    {item.width}×{item.height} · {formatBytes(item.sizeBytes)}
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={item.objectUrl}
                    download={item.filename}
                    aria-label={`Download ${item.filename}`}
                    className="p-1.5 text-[#575148] hover:text-[#161412]"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedAsset(item.id)}
                    aria-label={`Delete ${item.filename}`}
                    className="p-1.5 text-[#575148] hover:text-[#B91C1C] cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Website Preview Canvas */}
      <div
        ref={stageContainerRef}
        data-tour="preview-stage"
        onWheel={handleStageWheel}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`flex-1 flex justify-center p-3 sm:p-4 relative select-none ${
          !pageMeta && !isLoadingPage
            ? 'items-start sm:items-center overflow-y-auto'
            : zoomMode === 'fit'
              ? 'items-center overflow-hidden touch-none'
              : 'items-center overflow-auto'
        }`}
      >
        {!pageMeta && !isLoadingPage ? (
          <div className="max-w-lg w-full my-auto bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg p-5 sm:p-7 text-center space-y-4">
            <div className="w-10 h-10 rounded-lg bg-[#FEF2EE] border border-[#F5C7BA] flex items-center justify-center mx-auto text-[#C83E22]">
              <Monitor className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-base font-semibold text-[#161412]">
                Turn any website into a smooth showcase video
              </h1>
              <p className="text-xs text-[#575148] leading-relaxed">
                {engineStatus.adapter === 'android-native'
                  ? 'Paste any public link below to detect sections, customize scroll pace, and export an MP4 video right on your device.'
                  : engineStatus.available
                    ? 'Paste a website link below. ScrollStudio maps the page sections automatically so you can set scroll pace, pick a frame, and download an MP4 video or full-page screenshot.'
                    : engineStatus.unavailableReason ||
                      'Live website capture is unavailable in standalone browser mode.'}
              </p>
            </div>

            <form
              data-tour="url-entry"
              onSubmit={(e) => {
                e.preventDefault();
                onLoadUrl();
              }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-left"
            >
              <div className="relative flex-1 min-w-0">
                <Globe className="w-4 h-4 text-[#575148] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="url"
                  inputMode="url"
                  value={urlInput}
                  onChange={(e) => onUrlInputChange(e.target.value)}
                  placeholder="https://example.com"
                  aria-label="Website link to open"
                  className="w-full min-h-[44px] sm:min-h-[42px] pl-9 pr-3 py-2 text-sm sm:text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] placeholder:text-[#787066] focus:bg-[#FFFDF9] focus:border-[#C83E22]"
                />
              </div>
              <button
                type="submit"
                disabled={!engineStatus.capabilities.canLoadRemoteWebsite}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#C83E22] text-white rounded-md hover:bg-[#AE3218] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Website
              </button>
            </form>

            {!engineStatus.available && engineStatus.connectionState !== 'connecting' && (
              <div role="status" className="p-3 rounded-md bg-[#FFFBEB] border border-[#FDE68A] text-left text-[11px] text-[#92400E] leading-relaxed">
                <strong className="font-semibold">Recorder offline:</strong>{' '}
                Live website recording needs either the ScrollStudio mobile app or the connected studio server. You can still organize saved videos and pacing presets here.
              </div>
            )}

            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              {[
                { label: 'stripe.com', url: 'https://stripe.com' },
                { label: 'linear.app', url: 'https://linear.app' },
                { label: 'example.com', url: 'https://example.com' },
              ].map((s) => (
                <button
                  key={s.url}
                  type="button"
                  disabled={!engineStatus.capabilities.canLoadRemoteWebsite}
                  onClick={() => onQuickLoadSample(s.url)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3 py-1.5 text-xs font-medium text-[#161412] bg-[#F7F4EC] border border-[#D6CFC1] rounded-md hover:bg-[#EFECE3] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <span>Try {s.label}</span>
                  <ExternalLink className="w-3 h-3 text-[#575148]" aria-hidden="true" />
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-[#EFECE3] flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={onOpenBatchModal}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#161412] hover:text-[#C83E22] py-1 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-[#C83E22]" aria-hidden="true" />
                <span>{batchSummaryLabel || 'Upload multiple links at once'}</span>
              </button>
              <span aria-hidden="true" className="text-[#D6CFC1]">·</span>
              <button
                type="button"
                onClick={onStartTour}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C83E22] hover:text-[#AE3218] py-1 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Quick 1-minute guide</span>
              </button>
            </div>
          </div>
        ) : isLoadingPage ? (
          <div className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg px-6 sm:px-8 py-6 text-center space-y-3 max-w-sm w-full">
            <div className="w-6 h-6 border-2 border-[#E6E0D4] border-t-[#C83E22] rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-[#161412]">
              Opening website &amp; mapping page sections…
            </p>
            <p className="text-[11px] text-[#575148]">
              Waiting for fonts, photos, and page layout to settle cleanly.
            </p>
            <button
              type="button"
              onClick={onProceedNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F7F4EC] border border-[#D6CFC1] text-[#161412] rounded-md hover:bg-[#EFECE3] cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Skip Wait</span>
            </button>
          </div>
        ) : pageMeta ? (
          <div className="flex items-center gap-2.5">
            {(() => {
              const isBrowserFrame =
                framing.deviceFrame === 'browser-light' ||
                framing.deviceFrame === 'browser-dark';
              const isBrowserDark = framing.deviceFrame === 'browser-dark';
              const isPhoneFrame =
                framing.deviceFrame === 'phone-dark' ||
                framing.deviceFrame === 'phone-light' ||
                framing.deviceFrame === 'workstation-phone';
              const isPhoneDark =
                framing.deviceFrame === 'phone-dark' ||
                framing.deviceFrame === 'workstation-phone';
              const isWorkstation = isWorkstationFrame(framing.deviceFrame);
              const deskBackdropSrc = getWorkstationBackdropSrc(framing.backdrop);

              const screenDom = (
                <div
                  style={{
                    width: framingLayout.enabled
                      ? Math.round(framingLayout.screenWidth * scale)
                      : Math.round(viewport.width * scale),
                    height: framingLayout.enabled
                      ? Math.round(framingLayout.screenHeight * scale)
                      : Math.round(viewport.height * scale),
                    borderRadius: framingLayout.enabled
                      ? isBrowserFrame
                        ? `0 0 ${Math.round(framingLayout.innerRadius * scale)}px ${Math.round(
                            framingLayout.innerRadius * scale
                          )}px`
                        : `${Math.round(framingLayout.innerRadius * scale)}px`
                      : undefined,
                  }}
                  className={`relative bg-white overflow-hidden ${
                    isPickingElement
                      ? 'ring-2 ring-inset ring-[#C83E22] cursor-crosshair'
                      : isDrawingRegion
                        ? 'ring-2 ring-inset ring-[#161412] cursor-crosshair'
                        : ''
                  }`}
                >
                  {/* Inner 1:1 coordinate container scaled cleanly */}
                  <div
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerLeave={() => setHoveredElement(null)}
                    onPointerUp={handleCanvasPointerUp}
                    onPointerCancel={handleCanvasPointerUp}
                    style={{
                      width: viewport.width,
                      height: viewport.height,
                      transform: `scale(${contentScale})`,
                      transformOrigin: 'top left',
                    }}
                    className={`relative overflow-hidden bg-white ${
                      isPickingElement || isDrawingRegion ? 'touch-none' : ''
                    }`}
                  >
                    {/* Mode-aware rendering: Live Chromium viewport frames for Screen Record vs Static Full-Page Canvas for Screenshot */}
                    {studioCaptureMode === 'record' && engineStatus.adapter !== 'android-native' ? (
                      <>
                        {committedLiveSrc && !liveFrameError ? (
                          <img
                            src={committedLiveSrc}
                            alt={`${pageMeta.title} live browser view`}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            style={{
                              width: viewport.width,
                              height: viewport.height,
                            }}
                            className="block max-w-none object-cover object-top select-none pointer-events-none"
                          />
                        ) : liveFrameError ? (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFDF9] text-xs text-[#575148] gap-2 px-6 text-center">
                            <Monitor className="w-5 h-5 text-[#787066]" />
                            <span>Live browser frame temporarily unavailable.</span>
                          </div>
                        ) : null}

                        {!liveFrameLoaded && !liveFrameError && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFDF9] text-xs text-[#575148] gap-2">
                            <div className="w-5 h-5 border-2 border-[#E6E0D4] border-t-[#C83E22] rounded-full animate-spin" />
                            <span>Connecting live browser view…</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {previewStripUrl && !stripError ? (
                          <img
                            src={previewStripUrl}
                            alt={pageMeta.title}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            onLoad={() => setStripLoaded(true)}
                            onError={() => setStripError(true)}
                            style={{
                              transform: `translate3d(0, -${scrollY}px, 0)`,
                              width: viewport.width,
                            }}
                            className="block max-w-none select-none pointer-events-none will-change-transform"
                          />
                        ) : (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFDF9] text-xs text-[#575148] gap-2 px-6 text-center">
                            <Monitor className="w-5 h-5 text-[#787066]" />
                            <span>
                              {engineStatus.adapter === 'android-native'
                                ? 'Live website shown on device.'
                                : 'Static full-page canvas unavailable.'}
                            </span>
                          </div>
                        )}

                        {previewStripUrl && !stripLoaded && !stripError && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFDF9] text-xs text-[#575148] gap-2">
                            <div className="w-5 h-5 border-2 border-[#E6E0D4] border-t-[#C83E22] rounded-full animate-spin" />
                            <span>Preparing static full-page canvas for screenshot…</span>
                          </div>
                        )}
                      </>
                    )}

                    {/* Visual Section Boundary Overlays */}
                    {showOverlays &&
                      sections.map((sec) => {
                        const topInVp = sec.startY - scrollY;
                        const bottomInVp = sec.endY - scrollY;
                        if (bottomInVp < 0 || topInVp > viewport.height) return null;
                        const isSel = sec.id === selectedSectionId;
                        if (!isSel && previewState === 'playing') return null;

                        return (
                          <div
                            key={sec.id}
                            onClick={(e) => {
                              if (isPickingElement || isDrawingRegion) return;
                              e.stopPropagation();
                              onSelectSection(sec.id);
                            }}
                            style={{
                              top: sec.startY - scrollY,
                              height: sec.height,
                              left: 0,
                              right: 0,
                            }}
                            className={`absolute pointer-events-none transition-colors ${
                              isSel
                                ? 'border-2 border-[#C83E22] bg-[#C83E22]/[0.05]'
                                : 'border-t border-dashed border-[#B8AF9F]/60'
                            }`}
                          >
                            {isSel && (
                              <span className="inline-block bg-[#C83E22] text-white text-[11px] font-medium px-2 py-0.5 rounded-br">
                                {sec.name} · {sec.startY}–{sec.endY}px
                              </span>
                            )}
                          </div>
                        );
                      })}

                    {/* Live Hover Highlight when Pick Part is active */}
                    {isPickingElement && hoveredElement && (
                      <div
                        style={{
                          left: hoveredElement.x,
                          top: hoveredElement.y - scrollY,
                          width: hoveredElement.width,
                          height: hoveredElement.height,
                        }}
                        className="absolute border-2 border-[#C83E22] bg-[#C83E22]/15 pointer-events-none"
                      >
                        <span className="inline-block bg-[#161412] text-[#FFFDF9] text-[11px] font-mono px-2 py-0.5 rounded-br whitespace-nowrap">
                          {hoveredElement.label}
                        </span>
                      </div>
                    )}

                    {/* Active drawing rectangle */}
                    {drawStart && drawCurrent && (
                      <div
                        style={{
                          left: Math.min(drawStart.x, drawCurrent.x),
                          top: Math.min(drawStart.y, drawCurrent.y),
                          width: Math.abs(drawCurrent.x - drawStart.x),
                          height: Math.abs(drawCurrent.y - drawStart.y),
                        }}
                        className="absolute border-2 border-[#C83E22] bg-[#C83E22]/10 pointer-events-none"
                      />
                    )}

                    {/* Pending custom region highlight */}
                    {pendingCustomRegion && (
                      <div
                        style={{
                          left: pendingCustomRegion.x,
                          top: pendingCustomRegion.y - scrollY,
                          width: pendingCustomRegion.width,
                          height: pendingCustomRegion.height,
                        }}
                        className="absolute border-2 border-[#C83E22] bg-[#C83E22]/10 pointer-events-none"
                      />
                    )}
                  </div>

                  {/* Dynamic Island overlay when Phone frame is active */}
                  {framingLayout.enabled && isPhoneFrame && (
                    <div
                      aria-hidden="true"
                      style={{
                        top: Math.max(4, Math.round(framingLayout.bezelPad * scale * 0.72)),
                        width: `${Math.max(24, Math.round(framingLayout.screenWidth * scale * 0.27))}px`,
                        height: `${Math.max(6, Math.round(framingLayout.screenWidth * scale * 0.066))}px`,
                      }}
                      className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-[#090A0D] flex items-center justify-end pr-1.5"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2E2924]" />
                    </div>
                  )}
                </div>
              );

              if (!framingLayout.enabled) {
                return (
                  <div className="flex flex-col shadow-sm rounded-md overflow-hidden border border-[#D6CFC1] bg-[#FFFDF9]">
                    <div
                      style={{ width: Math.round(viewport.width * scale) }}
                      className="h-7 px-2.5 bg-[#F7F4EC] border-b border-[#E6E0D4] flex items-center justify-between gap-2 text-[11px] text-[#575148]"
                    >
                      <span className="font-medium text-[#161412] truncate">{pageMeta.title}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {studioCaptureMode === 'record' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C83E22] whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#C83E22] animate-pulse" aria-hidden="true" />
                            <span>Live Browser</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#161412] whitespace-nowrap">
                            <Camera className="w-3 h-3 text-[#575148]" aria-hidden="true" />
                            <span>Still Canvas</span>
                          </span>
                        )}
                        <span className="hidden sm:inline font-mono text-[10px] truncate max-w-[180px] text-[#787066]">
                          {pageMeta.finalUrl}
                        </span>
                      </div>
                    </div>
                    {screenDom}
                  </div>
                );
              }

              const outerW = Math.round(framingLayout.canvasWidth * scale);
              const outerH = Math.round(framingLayout.canvasHeight * scale);
              const cardW = Math.round(framingLayout.cardWidth * scale);
              const cardH = Math.round(framingLayout.cardHeight * scale);
              const cardX = Math.round(framingLayout.cardX * scale);
              const cardY = Math.round(framingLayout.cardY * scale);
              const outerRad = Math.round(framingLayout.outerRadius * scale);
              const headerH = Math.round(framingLayout.headerHeight * scale);

              let hostText = pageMeta.finalUrl;
              try {
                const u = new URL(pageMeta.finalUrl);
                hostText =
                  u.hostname.replace(/^www\./, '') + (u.pathname !== '/' ? u.pathname : '');
              } catch {
                // fallback raw
              }

              const cardShadowCss =
                framing.shadowIntensity === 'none'
                  ? 'none'
                  : framing.shadowIntensity === 'soft'
                    ? '0 12px 28px rgba(22, 20, 18, 0.22), 0 4px 10px rgba(22, 20, 18, 0.14)'
                    : '0 24px 52px rgba(15, 13, 12, 0.38), 0 8px 18px rgba(15, 13, 12, 0.22)';

              const workstationSvgOverlay = (() => {
                if (!isWorkstation) return null;
                const cw = framingLayout.canvasWidth;
                const ch = framingLayout.canvasHeight;
                const extH = framingLayout.hardwareExtensionHeight;
                const baseBottomY = framingLayout.cardY + framingLayout.cardHeight + extH;
                const cx = framingLayout.cardX + framingLayout.cardWidth / 2;
                const shadowOpacity =
                  framing.shadowIntensity === 'none'
                    ? 0
                    : framing.shadowIntensity === 'soft'
                      ? 0.28
                      : 0.44;
                const bezelInset = Math.max(3, Math.round(framingLayout.bezelPad * 0.24));
                const camY =
                  framingLayout.cardY +
                  Math.round((framingLayout.bezelPad + framingLayout.headerHeight) / 2);
                const camR = Math.max(2.5, Math.round(framingLayout.bezelPad * 0.23));

                return (
                  <svg
                    viewBox={`0 0 ${cw} ${ch}`}
                    width={outerW}
                    height={outerH}
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none select-none"
                  >
                    <defs>
                      <filter id="pv-desk-blur" x="-25%" y="-80%" width="150%" height="260%">
                        <feGaussianBlur stdDeviation="10" />
                      </filter>
                      <linearGradient id="pv-alu-silver" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#BDC3CC" />
                        <stop offset="22%" stopColor="#ECEFF4" />
                        <stop offset="50%" stopColor="#F7F8FA" />
                        <stop offset="82%" stopColor="#CFD5DE" />
                        <stop offset="100%" stopColor="#AEB5C0" />
                      </linearGradient>
                      <linearGradient id="pv-alu-silver-v" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#EDEFF3" />
                        <stop offset="55%" stopColor="#D4D9E2" />
                        <stop offset="100%" stopColor="#9CA3AF" />
                      </linearGradient>
                      <linearGradient id="pv-alu-dark-v" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#2E323C" />
                        <stop offset="45%" stopColor="#1E2128" />
                        <stop offset="100%" stopColor="#111318" />
                      </linearGradient>
                      <linearGradient id="pv-alu-dark-h" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#1B1E24" />
                        <stop offset="50%" stopColor="#3C4250" />
                        <stop offset="100%" stopColor="#17191E" />
                      </linearGradient>
                    </defs>

                    {(framing.deviceFrame === 'workstation-laptop' ||
                      framing.deviceFrame === 'workstation-minimal') &&
                      (() => {
                        const isSilver = framing.deviceFrame === 'workstation-minimal';
                        const lidFill = isSilver ? 'url(#pv-alu-silver)' : '#1C1F26';
                        const lidStroke = isSilver ? '#FFFFFF' : '#3E4452';
                        const deckGrad = isSilver ? 'url(#pv-alu-silver-v)' : 'url(#pv-alu-dark-v)';
                        const deckFrontEdge = isSilver ? '#8B929E' : '#0B0C10';
                        const hingeFill = isSilver ? '#242730' : '#0D0E12';

                        const flareX = Math.max(14, Math.round(framingLayout.cardWidth * 0.044));
                        const hingeW = Math.round(framingLayout.cardWidth * 0.72);
                        const hingeX = Math.round(cx - hingeW / 2);
                        const hingeH = Math.max(5, Math.round(extH * 0.14));
                        const deckTopY = framingLayout.cardY + framingLayout.cardHeight - 2;
                        const deckFrontLipH = Math.max(6, Math.round(extH * 0.18));
                        const deckLipY = baseBottomY - deckFrontLipH;
                        const scoopW = Math.round(framingLayout.cardWidth * 0.14);
                        const scoopH = Math.max(3, Math.round(deckFrontLipH * 0.45));
                        const kbInset = Math.round(framingLayout.cardWidth * 0.08);

                        return (
                          <g>
                            {shadowOpacity > 0 && (
                              <ellipse
                                cx={cx}
                                cy={baseBottomY + 4}
                                rx={Math.round((framingLayout.cardWidth + flareX * 2) * 0.54)}
                                ry={Math.max(10, Math.round(extH * 0.2))}
                                fill="#050608"
                                fillOpacity={shadowOpacity}
                                filter="url(#pv-desk-blur)"
                              />
                            )}
                            <rect
                              x={framingLayout.cardX}
                              y={framingLayout.cardY}
                              width={framingLayout.cardWidth}
                              height={framingLayout.cardHeight}
                              rx={framingLayout.outerRadius}
                              ry={framingLayout.outerRadius}
                              fill={lidFill}
                              stroke={lidStroke}
                              strokeWidth="1.5"
                            />
                            <rect
                              x={framingLayout.cardX + bezelInset}
                              y={framingLayout.cardY + bezelInset}
                              width={framingLayout.cardWidth - bezelInset * 2}
                              height={framingLayout.cardHeight - bezelInset * 2}
                              rx={Math.max(4, framingLayout.outerRadius - bezelInset)}
                              ry={Math.max(4, framingLayout.outerRadius - bezelInset)}
                              fill="#0F1115"
                            />
                            <circle cx={cx} cy={camY} r={camR} fill="#1E232E" />
                            <circle
                              cx={cx}
                              cy={camY}
                              r={Math.max(1, camR * 0.42)}
                              fill="#4E6B94"
                              fillOpacity="0.7"
                            />
                            <polygon
                              points={`${framingLayout.cardX},${deckTopY} ${
                                framingLayout.cardX + framingLayout.cardWidth
                              },${deckTopY} ${
                                framingLayout.cardX + framingLayout.cardWidth + flareX
                              },${deckLipY} ${framingLayout.cardX - flareX},${deckLipY}`}
                              fill={deckGrad}
                            />
                            <polygon
                              points={`${framingLayout.cardX + kbInset},${
                                deckTopY + Math.round(extH * 0.18)
                              } ${
                                framingLayout.cardX + framingLayout.cardWidth - kbInset
                              },${deckTopY + Math.round(extH * 0.18)} ${
                                framingLayout.cardX +
                                framingLayout.cardWidth -
                                kbInset +
                                Math.round(flareX * 0.45)
                              },${deckTopY + Math.round(extH * 0.54)} ${
                                framingLayout.cardX + kbInset - Math.round(flareX * 0.45)
                              },${deckTopY + Math.round(extH * 0.54)}`}
                              fill={isSilver ? 'rgba(18,22,28,0.12)' : 'rgba(5,6,8,0.45)'}
                            />
                            <rect
                              x={framingLayout.cardX - flareX}
                              y={deckLipY}
                              width={framingLayout.cardWidth + flareX * 2}
                              height={deckFrontLipH}
                              rx="3"
                              fill={deckGrad}
                              stroke={deckFrontEdge}
                              strokeWidth="1"
                            />
                            <rect
                              x={Math.round(cx - scoopW / 2)}
                              y={deckLipY}
                              width={scoopW}
                              height={scoopH}
                              rx={Math.round(scoopH / 2)}
                              fill={isSilver ? '#7A818D' : '#090A0D'}
                            />
                            <rect
                              x={hingeX}
                              y={deckTopY - Math.round(hingeH * 0.4)}
                              width={hingeW}
                              height={hingeH}
                              rx="2"
                              fill={hingeFill}
                            />
                          </g>
                        );
                      })()}

                    {framing.deviceFrame === 'workstation-monitor' &&
                      (() => {
                        const neckW = Math.max(54, Math.round(framingLayout.cardWidth * 0.148));
                        const neckX = Math.round(cx - neckW / 2);
                        const footW = Math.max(140, Math.round(framingLayout.cardWidth * 0.34));
                        const footX = Math.round(cx - footW / 2);
                        const footH = Math.max(9, Math.round(extH * 0.11));
                        const footY = baseBottomY - footH;
                        const neckTopY = framingLayout.cardY + framingLayout.cardHeight - 2;
                        const neckH = footY - neckTopY + 2;

                        return (
                          <g>
                            {shadowOpacity > 0 && (
                              <ellipse
                                cx={cx}
                                cy={baseBottomY + 4}
                                rx={Math.round(footW * 0.62)}
                                ry={Math.max(8, Math.round(footH * 0.9))}
                                fill="#050608"
                                fillOpacity={shadowOpacity}
                                filter="url(#pv-desk-blur)"
                              />
                            )}
                            <rect
                              x={neckX}
                              y={neckTopY}
                              width={neckW}
                              height={neckH}
                              fill="url(#pv-alu-silver)"
                            />
                            <rect
                              x={neckX}
                              y={neckTopY}
                              width={neckW}
                              height={Math.max(10, Math.round(neckH * 0.18))}
                              fill="#1E2128"
                              fillOpacity="0.28"
                            />
                            <rect
                              x={footX}
                              y={footY}
                              width={footW}
                              height={footH}
                              rx="3"
                              fill="url(#pv-alu-silver-v)"
                              stroke="#9CA3AF"
                              strokeWidth="1"
                            />
                            <rect
                              x={framingLayout.cardX}
                              y={framingLayout.cardY}
                              width={framingLayout.cardWidth}
                              height={framingLayout.cardHeight}
                              rx={framingLayout.outerRadius}
                              ry={framingLayout.outerRadius}
                              fill="url(#pv-alu-silver)"
                              stroke="#FFFFFF"
                              strokeWidth="1.5"
                            />
                            <rect
                              x={framingLayout.cardX + bezelInset}
                              y={framingLayout.cardY + bezelInset}
                              width={framingLayout.cardWidth - bezelInset * 2}
                              height={framingLayout.cardHeight - bezelInset * 2}
                              rx={Math.max(3, framingLayout.outerRadius - bezelInset)}
                              ry={Math.max(3, framingLayout.outerRadius - bezelInset)}
                              fill="#0D0F13"
                            />
                            <circle cx={cx} cy={camY} r={camR} fill="#1F242D" />
                            <circle
                              cx={cx}
                              cy={camY}
                              r={Math.max(1, camR * 0.42)}
                              fill="#4E6B94"
                              fillOpacity="0.7"
                            />
                          </g>
                        );
                      })()}

                    {framing.deviceFrame === 'workstation-phone' &&
                      (() => {
                        const stemW = Math.max(38, Math.round(framingLayout.cardWidth * 0.22));
                        const stemX = Math.round(cx - stemW / 2);
                        const dockBaseW = Math.round(framingLayout.cardWidth * 0.72);
                        const dockBaseX = Math.round(cx - dockBaseW / 2);
                        const dockBaseH = Math.max(14, Math.round(extH * 0.24));
                        const dockBaseY = baseBottomY - dockBaseH;
                        const stemTopY = framingLayout.cardY + framingLayout.cardHeight - 4;
                        const stemH = dockBaseY - stemTopY + 3;

                        return (
                          <g>
                            {shadowOpacity > 0 && (
                              <ellipse
                                cx={cx}
                                cy={baseBottomY + 4}
                                rx={Math.round(dockBaseW * 0.58)}
                                ry={Math.max(8, Math.round(dockBaseH * 0.6))}
                                fill="#050608"
                                fillOpacity={shadowOpacity}
                                filter="url(#pv-desk-blur)"
                              />
                            )}
                            <rect
                              x={stemX}
                              y={stemTopY}
                              width={stemW}
                              height={stemH}
                              fill="url(#pv-alu-dark-h)"
                            />
                            <rect
                              x={dockBaseX}
                              y={dockBaseY}
                              width={dockBaseW}
                              height={dockBaseH}
                              rx={Math.round(dockBaseH * 0.45)}
                              fill="url(#pv-alu-dark-v)"
                              stroke="#4B5263"
                              strokeWidth="1.2"
                            />
                            <rect
                              x={framingLayout.cardX}
                              y={framingLayout.cardY}
                              width={framingLayout.cardWidth}
                              height={framingLayout.cardHeight}
                              rx={framingLayout.outerRadius}
                              ry={framingLayout.outerRadius}
                              fill="#16181D"
                              stroke="#484E5C"
                              strokeWidth="2"
                            />
                          </g>
                        );
                      })()}
                  </svg>
                );
              })();

              return (
                <div
                  data-framed="true"
                  data-device-frame={framing.deviceFrame}
                  style={{
                    width: outerW,
                    height: outerH,
                    background: backdropMeta.cssGradient,
                  }}
                  className="relative rounded-md overflow-hidden border border-[#D6CFC1]/70 shadow-sm shrink-0"
                >
                  {deskBackdropSrc && (
                    <img
                      src={deskBackdropSrc}
                      alt={backdropMeta.label}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
                    />
                  )}

                  {isWorkstation ? (
                    workstationSvgOverlay
                  ) : (
                    <div
                      style={{
                        left: cardX,
                        top: cardY,
                        width: cardW,
                        height: cardH,
                        borderRadius: `${outerRad}px`,
                        boxShadow: cardShadowCss,
                      }}
                      className={`absolute overflow-hidden ${
                        isBrowserFrame
                          ? isBrowserDark
                            ? 'bg-[#181B20] ring-1 ring-inset ring-white/15'
                            : 'bg-[#F4F5F7] ring-1 ring-inset ring-stone-900/12'
                          : isPhoneFrame
                            ? isPhoneDark
                              ? 'bg-[#14171C] ring-2 ring-inset ring-[#3B4250]'
                              : 'bg-[#E6E9EF] ring-2 ring-inset ring-white'
                            : backdropMeta.darkTextHint
                              ? 'ring-1 ring-inset ring-stone-900/12'
                              : 'ring-1 ring-inset ring-white/20'
                      }`}
                    >
                      {isBrowserFrame && (
                        <div
                          style={{ height: headerH }}
                          className={`relative px-2.5 flex items-center border-b ${
                            isBrowserDark
                              ? 'border-white/10 text-stone-300'
                              : 'border-stone-900/10 text-stone-600'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              style={{
                                width: Math.max(6, Math.round(headerH * 0.32)),
                                height: Math.max(6, Math.round(headerH * 0.32)),
                              }}
                              className="rounded-full bg-[#FF5F56]"
                            />
                            <span
                              style={{
                                width: Math.max(6, Math.round(headerH * 0.32)),
                                height: Math.max(6, Math.round(headerH * 0.32)),
                              }}
                              className="rounded-full bg-[#FFBD2E]"
                            />
                            <span
                              style={{
                                width: Math.max(6, Math.round(headerH * 0.32)),
                                height: Math.max(6, Math.round(headerH * 0.32)),
                              }}
                              className="rounded-full bg-[#27C93F]"
                            />
                          </div>
                          {framing.showAddressBarUrl && (
                            <div
                              style={{
                                height: Math.max(11, Math.round(headerH * 0.64)),
                                fontSize: `${Math.max(7, Math.round(headerH * 0.36))}px`,
                              }}
                              className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 max-w-[44%] px-2.5 rounded-full flex items-center justify-center leading-none truncate font-medium ${
                                isBrowserDark ? 'bg-[#252932]' : 'bg-[#E6E8ED]'
                              }`}
                            >
                              <span className="truncate">{hostText}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div
                    style={{
                      left: Math.round(framingLayout.screenX * scale),
                      top: Math.round(framingLayout.screenY * scale),
                    }}
                    className="absolute"
                  >
                    {screenDom}
                  </div>
                </div>
              );
            })()}

            {/* Proportional Section Minimap + Scroll Scrub Rail */}
            {maxScrollY > 0 && (
              <div
                style={{
                  height: framingLayout.enabled
                    ? Math.round(framingLayout.canvasHeight * scale)
                    : Math.round(viewport.height * scale) + 28,
                }}
                className="flex items-center gap-1.5 shrink-0"
              >
                {/* Section Minimap */}
                <div
                  onClick={(e) => {
                    if (previewState === 'playing') return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                    onScrollYChange(Math.round(ratio * maxScrollY));
                  }}
                  title="Page Map — Click anywhere to jump"
                  className="hidden sm:block relative w-6 h-full bg-[#FFFDF9] border border-[#E6E0D4] rounded overflow-hidden cursor-pointer"
                >
                  {sections.map((sec) => {
                    const topPct = (sec.startY / pageMeta.scrollHeight) * 100;
                    const heightPct = Math.max(2, (sec.height / pageMeta.scrollHeight) * 100);
                    const isSel = sec.id === selectedSectionId;
                    return (
                      <div
                        key={sec.id}
                        style={{ top: `${topPct}%`, height: `${heightPct}%` }}
                        className={`absolute inset-x-0.5 rounded-[1px] ${
                          isSel
                            ? 'bg-[#C83E22]/35 border border-[#C83E22]'
                            : sec.included
                              ? 'bg-[#D6CFC1]/75'
                              : 'bg-[#EFECE3]'
                        }`}
                      />
                    );
                  })}
                  {/* Viewport indicator */}
                  <div
                    style={{
                      top: `${(scrollY / pageMeta.scrollHeight) * 100}%`,
                      height: `${Math.min(100, (viewport.height / pageMeta.scrollHeight) * 100)}%`,
                    }}
                    className="absolute inset-x-0 border-y-2 border-[#161412] bg-[#161412]/10 pointer-events-none"
                  />
                </div>

                {/* Vertical Range Scrub */}
                <input
                  type="range"
                  min={0}
                  max={maxScrollY}
                  value={scrollY}
                  disabled={previewState === 'playing'}
                  onChange={(e) => onScrollYChange(Number(e.target.value))}
                  aria-label="Scroll position"
                  style={{
                    writingMode: 'vertical-lr',
                    height: '100%',
                  }}
                  className="w-6 sm:w-4 cursor-pointer"
                />
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* Bottom Mode-Specific Action Bar */}
      {pageMeta && studioCaptureMode === 'screenshot' && (
        <div className="min-h-12 shrink-0 bg-[#FFFDF9] border-t border-[#E6E0D4] px-2.5 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'full-page', label: 'Entire Page', disabled: false },
                { id: 'viewport', label: 'Screen View', disabled: false },
                { id: 'section', label: 'Section', disabled: !activeSection },
                { id: 'custom', label: 'Drawn Box', disabled: !pendingCustomRegion },
              ] as const
            ).map((opt) => {
              const selected = screenshotTargetMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => onChangeScreenshotTargetMode(opt.id)}
                  className={`min-h-[32px] px-2.5 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    selected
                      ? 'bg-[#FEF2EE] border-[#C83E22] text-[#C83E22] font-semibold'
                      : 'bg-[#F7F4EC] border-[#E6E0D4] text-[#161412] hover:bg-[#EFECE3]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-[11px] text-[#575148] font-mono tabular-nums">
              {pageMeta.scrollWidth}×{pageMeta.scrollHeight}px full page
            </span>
            <button
              type="button"
              disabled={isCapturingScreenshot}
              onClick={() => {
                if (screenshotTargetMode === 'custom' && pendingCustomRegion) {
                  onCaptureScreenshot('custom', pendingCustomRegion);
                } else {
                  onCaptureScreenshot(screenshotTargetMode);
                }
              }}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-semibold bg-[#161412] text-[#FFFDF9] rounded-md hover:bg-[#2E2924] disabled:opacity-45 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isCapturingScreenshot ? 'Saving…' : 'Take Screenshot'}</span>
            </button>
          </div>
        </div>
      )}

      {pageMeta && studioCaptureMode === 'record' && (
        <div className="min-h-12 shrink-0 bg-[#FFFDF9] border-t border-[#E6E0D4] px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {previewState === 'playing' ? (
              <button
                type="button"
                onClick={pausePreview}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold bg-[#161412] text-[#FFFDF9] rounded-md hover:bg-[#2E2924] transition-colors cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startOrResumePreview}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold bg-[#161412] text-[#FFFDF9] rounded-md hover:bg-[#2E2924] transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="sm:hidden">{previewState === 'paused' ? 'Resume' : 'Preview'}</span>
                <span className="hidden sm:inline">{previewState === 'paused' ? 'Resume Motion' : 'Preview Motion'}</span>
              </button>
            )}

            {previewState !== 'idle' && (
              <>
                <button
                  type="button"
                  onClick={() => stopPreview()}
                  title="Stop preview and return to top"
                  aria-label="Stop preview and jump to top"
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center border border-[#D6CFC1] rounded-md text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={restartPreview}
                  title="Restart preview and replay scroll animations"
                  aria-label="Restart preview"
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center border border-[#D6CFC1] rounded-md text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {/* Live readout & progress track */}
          <div className="flex-1 min-w-0 flex items-center gap-3">
            <div className="flex-1 h-1.5 bg-[#EFECE3] rounded-full overflow-hidden">
              <div
                style={{
                  width: `${
                    previewState !== 'idle'
                      ? previewProgressPct
                      : maxScrollY > 0
                        ? (scrollY / maxScrollY) * 100
                        : 0
                  }%`,
                }}
                className="h-full bg-[#C83E22] transition-[width] duration-75"
              />
            </div>

            <span className="sm:hidden text-[11px] font-mono tabular-nums text-[#575148] whitespace-nowrap shrink-0">
              {globalScroll.mode === 'hero-only'
                ? `${((globalScroll.heroHoldMs ?? 5000) / 1000).toFixed(
                    (globalScroll.heroHoldMs ?? 5000) % 1000 === 0 ? 0 : 1
                  )}s hold`
                : previewState === 'playing'
                  ? `${previewSpeed} px/s`
                  : `${globalScroll.speedPxPerSec} px/s`}
            </span>

            <div className="hidden sm:flex items-center gap-2 text-xs font-mono tabular-nums text-[#575148] shrink-0">
              <span className="font-sans text-[#161412] font-medium max-w-[160px] truncate">
                {previewState !== 'idle'
                  ? previewSectionName || 'Scrolling'
                  : globalScroll.mode === 'hero-only'
                    ? 'Hero Spotlight'
                    : currentSectionUnderScroll?.name || pageMeta.title}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {globalScroll.mode === 'hero-only'
                  ? `${((globalScroll.heroHoldMs ?? 5000) / 1000).toFixed(
                      (globalScroll.heroHoldMs ?? 5000) % 1000 === 0 ? 0 : 1
                    )}s hold · 0 px/s`
                  : previewState === 'playing'
                    ? `${previewSpeed} px/s`
                    : `${globalScroll.speedPxPerSec} px/s`}
              </span>
            </div>
            <span className="hidden xl:inline text-[11px] text-[#787066] whitespace-nowrap">
              Live browser view · Video records fresh from 0px
            </span>
          </div>
        </div>
      )}

      {/* Screenshot Preview Modal */}
      {lastScreenshot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="screenshot-modal-title"
          className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-[#E6E0D4] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs min-w-0">
                <Camera className="w-4 h-4 text-[#C83E22] shrink-0" aria-hidden="true" />
                <span id="screenshot-modal-title" className="font-semibold text-[#161412] truncate max-w-[180px] sm:max-w-xs">
                  {lastScreenshot.filename}
                </span>
                <span className="text-[#575148] font-mono tabular-nums whitespace-nowrap">
                  {lastScreenshot.width}×{lastScreenshot.height}px · {formatBytes(lastScreenshot.sizeBytes)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={lastScreenshot.dataUrl}
                  download={lastScreenshot.filename}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-semibold bg-[#C83E22] text-white rounded-md hover:bg-[#AE3218]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download {lastScreenshot.format.toUpperCase()}</span>
                </a>
                <button
                  type="button"
                  onClick={onClearLastScreenshot}
                  aria-label="Close image preview"
                  className="min-w-[34px] min-h-[34px] flex items-center justify-center text-[#575148] hover:text-[#161412] rounded cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6 bg-[#EFECE3] flex items-start justify-center">
              <img
                src={lastScreenshot.dataUrl}
                alt={`Captured image ${lastScreenshot.filename}`}
                className="max-w-full h-auto border border-[#D6CFC1] bg-white shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
