import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, ChevronRight, FolderOpen, Layers, Monitor, Settings, SlidersHorizontal, Video, X } from 'lucide-react';
import { BatchImportModal } from './components/BatchImportModal';
import { CenterWorkspace, type ProjectSavedAssetItem } from './components/CenterWorkspace';
import { LandingPage } from './components/LandingPage';
import { LeftStructureSidebar } from './components/LeftStructureSidebar';
import { OnboardingTour, TOUR_STORAGE_KEY } from './components/OnboardingTour';
import { ProjectsView } from './components/ProjectsView';
import { RecordingOverlay } from './components/RecordingOverlay';
import { RightConfigSidebar, type ConfigTabId } from './components/RightConfigSidebar';
import { SettingsView } from './components/SettingsView';
import { TopBar, type NavSection } from './components/TopBar';
import type { CaptureEngine, EngineStatus } from './engine/CaptureEngine';
import { createPlatformCaptureEngine } from './engine/captureEngineRegistry';
import {
  buildClientPreviewSegments,
  evaluateClientTimelineAtTime,
  getTimelineTotalMs,
  type ClientScrollSegment,
} from './lib/clientEasing';
import { toPortableCaptureConfig } from './lib/projectMigration';
import {
  createNewProject,
  deleteMediaAsset,
  deleteProject,
  duplicateProject,
  getLastOpenedProjectId,
  getMediaAssetsForProject,
  listProjects,
  loadStudioDefaults,
  saveMediaAsset,
  saveProject,
  saveStudioDefaults,
  setLastOpenedProjectId,
} from './lib/projectStorage';
import {
  CAPTURE_PRESETS,
  buildSequenceFromSections,
  estimateSequencePlan,
  formatDurationMs,
} from './lib/sequenceMath';
import type {
  BatchQueueItem,
  BatchScrollStrategy,
  CaptureSequenceItem,
  DetectedSection,
  GeneratedScreenshotOutput,
  GeneratedVideoOutput,
  GlobalScrollConfig,
  LoadedPageMetadata,
  OutputConfig,
  ReadinessConfig,
  RecordingJobProgress,
  ScreenshotConfig,
  ScreenshotTargetMode,
  ScrollProject,
  SectionScrollOverride,
  StudioCaptureMode,
  StudioDefaults,
  ViewportConfig,
} from './types/scrollstudio';

function hasAnyCustomOverride(ov: SectionScrollOverride): boolean {
  return Boolean(
    ov.speedPxPerSec !== undefined ||
      ov.stepDistancePx !== undefined ||
      (ov.durationMs !== undefined && ov.durationMs !== null) ||
      ov.pauseBeforeMs !== undefined ||
      ov.pauseAfterMs !== undefined ||
      ov.captureStartY !== undefined ||
      ov.captureEndY !== undefined ||
      ov.easing !== undefined ||
      ov.direction === 'up' ||
      ov.reverseScroll ||
      (ov.behavior && ov.behavior !== 'scroll-through')
  );
}

export default function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'studio'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#studio' ? 'studio' : 'landing'
  );
  const [nav, setNav] = useState<NavSection>('capture');
  const [studioDefaults, setStudioDefaults] = useState<StudioDefaults>(() => loadStudioDefaults());
  const [projects, setProjects] = useState<ScrollProject[]>([]);
  const [activeProject, setActiveProject] = useState<ScrollProject>(() =>
    createNewProject('Untitled Capture', '', loadStudioDefaults())
  );
  const [hydrated, setHydrated] = useState(false);

  // Live Playwright session state
  const [urlInput, setUrlInput] = useState('');
  const [pageMeta, setPageMeta] = useState<LoadedPageMetadata | null>(null);
  const [previewCacheKey, setPreviewCacheKey] = useState(1);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [isRefreshingSections, setIsRefreshingSections] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Workspace UI state
  const [studioCaptureMode, setStudioCaptureMode] = useState<StudioCaptureMode>('record');
  const [screenshotTargetMode, setScreenshotTargetMode] = useState<ScreenshotTargetMode>('full-page');
  const [customDrawnRegion, setCustomDrawnRegion] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [isRewindingPreview, setIsRewindingPreview] = useState(false);
  const [activeLiveFrameSrc, setActiveLiveFrameSrc] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<ConfigTabId>('sequence');
  const [scrollY, setScrollY] = useState(0);
  const [isPickingElement, setIsPickingElement] = useState(false);
  const [isCapturingScreenshot, setIsCapturingScreenshot] = useState(false);
  const [lastScreenshot, setLastScreenshot] = useState<GeneratedScreenshotOutput | null>(null);

  // Responsive drawer state for mobile/tablet
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  // Recording & Review state
  const [activeJob, setActiveJob] = useState<RecordingJobProgress | null>(null);
  const [showJobModal, setShowJobModal] = useState(false);
  const [lastVideo, setLastVideo] = useState<GeneratedVideoOutput | null>(null);
  const [showingVideoReview, setShowingVideoReview] = useState(false);
  const [savedAssets, setSavedAssets] = useState<ProjectSavedAssetItem[]>([]);

  // Shared Timeline Scrubber & Smooth Preview Playback state
  const [previewState, setPreviewState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [timelineTimeMs, setTimelineTimeMs] = useState(0);
  const [previewSpeed, setPreviewSpeed] = useState(0);
  const [previewSectionName, setPreviewSectionName] = useState<string | null>(null);

  // Batch URL Import & Sequential Queue state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStopAfterCurrent, setBatchStopAfterCurrent] = useState(false);
  const [batchStrategy, setBatchStrategy] = useState<BatchScrollStrategy>('section-based');

  const engineRef = useRef<CaptureEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = createPlatformCaptureEngine();
  }
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(() =>
    engineRef.current!.getStatus()
  );

  const saveTimerRef = useRef<number | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const objectUrlsRef = useRef<Map<string, string>>(new Map());
  const activeProjectIdRef = useRef<string>(activeProject.id);
  const recordingProjectIdRef = useRef<string>(activeProject.id);

  // Timeline animation refs
  const scrollYRef = useRef(0);
  const previewRafRef = useRef<number | null>(null);
  const scrubRafRef = useRef<number | null>(null);
  const scrubTargetYRef = useRef(0);
  const previewPlayCursorRef = useRef<{ timeMs: number; lastTs: number | null }>({
    timeMs: 0,
    lastTs: null,
  });
  const timelineSegmentsRef = useRef<ClientScrollSegment[]>([]);
  const timelineTotalMsRef = useRef(0);

  // Batch runner refs
  const batchQueueRef = useRef<BatchQueueItem[]>([]);
  const batchRunningRef = useRef(false);
  const batchStopAfterCurrentRef = useRef(false);
  const batchCancelRequestedRef = useRef(false);
  const batchJobWaiterRef = useRef<{
    itemId: string;
    jobId: string | null;
    projectId: string;
    resolve: (finalProgress: RecordingJobProgress) => void;
  } | null>(null);

  useEffect(() => {
    activeProjectIdRef.current = activeProject.id;
  }, [activeProject.id]);

  useEffect(() => {
    scrollYRef.current = scrollY;
  }, [scrollY]);

  useEffect(() => {
    batchQueueRef.current = batchQueue;
  }, [batchQueue]);

  const revokeAllObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current.clear();
  }, []);

  const refreshSavedAssets = useCallback(
    async (projectId: string, restoreVideoIfPresent = false) => {
      try {
        const rawAssets = await getMediaAssetsForProject(projectId);
        if (activeProjectIdRef.current !== projectId) return;

        // Clean up any stale object URLs no longer present
        const nextIds = new Set(rawAssets.map((a) => a.id));
        for (const [id, url] of objectUrlsRef.current.entries()) {
          if (!nextIds.has(id)) {
            URL.revokeObjectURL(url);
            objectUrlsRef.current.delete(id);
          }
        }

        const mapped: ProjectSavedAssetItem[] = rawAssets.map((a) => {
          let objectUrl = objectUrlsRef.current.get(a.id);
          if (!objectUrl) {
            objectUrl = URL.createObjectURL(a.blob);
            objectUrlsRef.current.set(a.id, objectUrl);
          }
          return {
            id: a.id,
            kind: a.kind,
            filename: a.filename,
            objectUrl,
            sizeBytes: a.blob.size,
            width: a.width,
            height: a.height,
            durationSec: a.durationSec,
            createdAt: a.createdAt,
          };
        });

        setSavedAssets(mapped);

        if (restoreVideoIfPresent) {
          const latestVideoAsset = mapped.find((a) => a.kind === 'video');
          if (latestVideoAsset) {
            setLastVideo((prev) => ({
              id: latestVideoAsset.id,
              jobId: prev?.jobId || latestVideoAsset.id,
              url: latestVideoAsset.objectUrl,
              downloadUrl: latestVideoAsset.objectUrl,
              filename: latestVideoAsset.filename,
              durationSec: latestVideoAsset.durationSec ?? prev?.durationSec ?? 0,
              width: latestVideoAsset.width,
              height: latestVideoAsset.height,
              fps: prev?.fps ?? 30,
              sizeBytes: latestVideoAsset.sizeBytes,
              createdAt: latestVideoAsset.createdAt,
            }));
          }
        }
      } catch {
        // ignore IndexedDB read issue
      }
    },
    []
  );

  // Connect CaptureEngine & subscribe to engine lifecycle events
  useEffect(() => {
    const engine = engineRef.current!;
    const unsub = engine.subscribe((evt) => {
      switch (evt.type) {
        case 'statusChanged':
          setEngineStatus(evt.status);
          break;
        case 'recordingProgress': {
          const progress = evt.progress;
          const waiter = batchJobWaiterRef.current;
          if (waiter && (!waiter.jobId || waiter.jobId === progress.jobId)) {
            waiter.jobId = progress.jobId;
            setBatchQueue((prev) =>
              prev.map((item) =>
                item.id === waiter.itemId
                  ? {
                      ...item,
                      jobId: progress.jobId,
                      status: progress.status as BatchQueueItem['status'],
                      progress: progress.progress,
                      message: progress.message,
                      error: progress.error,
                      output: progress.output ?? item.output,
                      downloadUrl: progress.output?.downloadUrl ?? item.downloadUrl,
                      durationSec: progress.output?.durationSec ?? item.durationSec,
                    }
                  : item
              )
            );
            if (
              progress.status === 'completed' ||
              progress.status === 'failed' ||
              progress.status === 'cancelled'
            ) {
              batchJobWaiterRef.current = null;
              waiter.resolve(progress);
            }
          } else {
            setActiveJob(progress);
          }
          break;
        }
        case 'scrollPositionChanged':
          setScrollY(evt.scrollY);
          break;
        case 'exportReady': {
          const outputMeta = evt.output;
          const targetProjectId = recordingProjectIdRef.current || activeProjectIdRef.current;
          setLastVideo(outputMeta);
          setActiveProject((prev) =>
            prev.id === targetProjectId ? { ...prev, lastVideoMeta: outputMeta } : prev
          );
          setProjects((prev) =>
            prev.map((p) =>
              p.id === targetProjectId ? { ...p, lastVideoMeta: outputMeta } : p
            )
          );

          fetch(outputMeta.url)
            .then((r) => (r.ok ? r.blob() : null))
            .then(async (blob) => {
              if (!blob) return;
              await saveMediaAsset({
                id: outputMeta.id,
                projectId: targetProjectId,
                kind: 'video',
                filename: outputMeta.filename,
                mimeType: 'video/mp4',
                blob,
                width: outputMeta.width,
                height: outputMeta.height,
                durationSec: outputMeta.durationSec,
                createdAt: outputMeta.createdAt,
              });
              // Update batch queue item download URL if it belongs to a batch project
              const persistentUrl = URL.createObjectURL(blob);
              objectUrlsRef.current.set(`batch_${outputMeta.id}`, persistentUrl);
              setBatchQueue((prev) =>
                prev.map((item) =>
                  item.projectId === targetProjectId
                    ? {
                        ...item,
                        output: outputMeta,
                        downloadUrl: persistentUrl,
                        durationSec: outputMeta.durationSec,
                      }
                    : item
                )
              );
              await refreshSavedAssets(targetProjectId);
            })
            .catch(() => {});
          break;
        }
        case 'error':
          setLoadError(evt.error.message);
          break;
      }
    });

    engine
      .connect()
      .then((status) => setEngineStatus(status))
      .catch(() => {});

    return () => {
      unsub();
      engine.disconnect().catch(() => {});
    };
  }, [refreshSavedAssets]);

  // Hydrate projects from IndexedDB on boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const stored = await listProjects();
        if (!mounted) return;
        if (stored.length === 0) {
          const starter = createNewProject('First Showcase', '', loadStudioDefaults());
          await saveProject(starter);
          activeProjectIdRef.current = starter.id;
          setProjects([starter]);
          setActiveProject(starter);
          setLastOpenedProjectId(starter.id);
          await refreshSavedAssets(starter.id, true);
        } else {
          const lastId = getLastOpenedProjectId();
          const chosen = stored.find((p) => p.id === lastId) || stored[0];
          activeProjectIdRef.current = chosen.id;
          setProjects(stored);
          setActiveProject(chosen);
          setUrlInput(chosen.url);
          if (chosen.sections.length > 0) {
            setSelectedSectionId(chosen.sections[0].id);
          }
          if (chosen.lastVideoMeta) {
            setLastVideo(chosen.lastVideoMeta);
          }
          await refreshSavedAssets(chosen.id, true);
        }
      } catch {
        // fallback cleanly to in-memory default project
      } finally {
        if (mounted) setHydrated(true);
      }
    })();

    return () => {
      mounted = false;
      loadAbortRef.current?.abort();
      revokeAllObjectUrls();
    };
  }, [refreshSavedAssets, revokeAllObjectUrls]);

  // Sync landing/studio navigation with URL hash and browser history
  useEffect(() => {
    const syncFromHash = () => {
      setViewMode(window.location.hash === '#studio' ? 'studio' : 'landing');
    };
    window.addEventListener('popstate', syncFromHash);
    window.addEventListener('hashchange', syncFromHash);
    return () => {
      window.removeEventListener('popstate', syncFromHash);
      window.removeEventListener('hashchange', syncFromHash);
    };
  }, []);

  // Sync dynamic canonical URL, Open Graph metadata, and page title
  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    const ogImageUrl = `${window.location.origin}/og-card.png`;

    if (viewMode === 'landing') {
      document.title = 'ScrollStudio — Website Scroll Video & Screenshot Tool';
    } else if (nav === 'projects') {
      document.title = 'Saved Videos — ScrollStudio';
    } else if (nav === 'settings') {
      document.title = 'Preferences — ScrollStudio';
    } else {
      document.title = 'Studio — ScrollStudio';
    }

    let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.rel = 'canonical';
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.href = canonicalUrl;

    const ogUrlEl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrlEl) ogUrlEl.content = canonicalUrl;

    const ogImgEl = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
    if (ogImgEl) ogImgEl.content = ogImageUrl;

    const twImgEl = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
    if (twImgEl) twImgEl.content = ogImageUrl;
  }, [viewMode, nav]);

  // First-time user guided tour auto-start once entering the studio
  useEffect(() => {
    if (!hydrated || viewMode !== 'studio') return;
    try {
      const done = window.localStorage.getItem(TOUR_STORAGE_KEY);
      if (done !== 'true') {
        setTourOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [hydrated, viewMode]);

  // Close mobile drawers with Escape
  useEffect(() => {
    if (!leftDrawerOpen && !rightDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLeftDrawerOpen(false);
        setRightDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [leftDrawerOpen, rightDrawerOpen]);

  const handleOpenStudio = useCallback(() => {
    setViewMode('studio');
    if (typeof window !== 'undefined' && window.location.hash !== '#studio') {
      window.history.pushState({ viewMode: 'studio' }, '', '#studio');
    }
  }, []);

  const handleOpenLanding = useCallback(() => {
    setLeftDrawerOpen(false);
    setRightDrawerOpen(false);
    setViewMode('landing');
    if (typeof window !== 'undefined' && window.location.hash === '#studio') {
      window.history.pushState(
        { viewMode: 'landing' },
        '',
        window.location.pathname + window.location.search
      );
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleStartTour = useCallback(() => {
    setViewMode('studio');
    setNav('capture');
    setLeftDrawerOpen(false);
    setRightDrawerOpen(false);
    setTourOpen(true);
  }, []);

  const handleCloseTour = useCallback((_completed: boolean) => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, 'true');
    } catch {
      // ignore storage errors
    }
  }, []);

  // Debounced auto-save of activeProject to IndexedDB
  useEffect(() => {
    if (!hydrated) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveProject(activeProject)
        .then((saved) => {
          setProjects((prev) => {
            const exists = prev.some((p) => p.id === saved.id);
            const next = exists
              ? prev.map((p) => (p.id === saved.id ? saved : p))
              : [saved, ...prev];
            return next.sort(
              (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            );
          });
        })
        .catch(() => {});
    }, 350);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [activeProject, hydrated]);

  const updateActiveProject = useCallback(
    (updater: (prev: ScrollProject) => ScrollProject) => {
      setActiveProject((prev) => updater(prev));
    },
    []
  );

  // Load Website via active CaptureEngine (Android WebView or Local Studio Server)
  const handleLoadUrl = async (overrideUrl?: string, readinessOverride?: ReadinessConfig) => {
    const targetUrl = (overrideUrl ?? urlInput).trim();
    if (!targetUrl) {
      setLoadError('Please paste a public website link.');
      return;
    }

    const engine = engineRef.current!;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    setUrlInput(targetUrl);
    setLoadError(null);
    setIsLoadingPage(true);
    setShowingVideoReview(false);
    setIsPickingElement(false);

    try {
      const res = await engine.loadWebsite(
        targetUrl,
        {
          viewport: activeProject.viewport,
          readiness: readinessOverride ?? activeProject.readiness,
          previousSessionId: pageMeta?.sessionId,
        },
        controller.signal
      );

      setPageMeta(res.metadata);
      setPreviewCacheKey((k) => k + 1);
      setScrollY(0);

      const newSequence = buildSequenceFromSections(res.sections);
      setSelectedSectionId(res.sections[0]?.id || null);

      updateActiveProject((prev) => ({
        ...prev,
        url: res.metadata.finalUrl,
        name:
          prev.name === 'Untitled Capture' || prev.name === 'First Showcase'
            ? new URL(res.metadata.finalUrl).hostname.replace(/^www\./, '')
            : prev.name,
        sections: res.sections,
        sequence: newSequence,
      }));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setLoadError(err instanceof Error ? err.message : 'Unable to load website.');
    } finally {
      if (loadAbortRef.current === controller) {
        setIsLoadingPage(false);
      }
    }
  };

  const handleProceedNow = () => {
    const targetUrl = urlInput.trim() || activeProject.url;
    if (!targetUrl) return;
    handleLoadUrl(targetUrl, {
      ...activeProject.readiness,
      maxTimeoutMs: 5500,
      waitForNetworkIdle: false,
      waitForImages: false,
      waitForFonts: false,
      extraSettleMs: 120,
    });
  };

  const handleReloadPage = async () => {
    if (!pageMeta) return;
    setLoadError(null);
    setIsLoadingPage(true);
    try {
      const res = await engineRef.current!.reloadWebsite(activeProject.readiness);
      setPageMeta(res.metadata);
      setPreviewCacheKey((k) => k + 1);
      setScrollY(0);
      const newSequence = buildSequenceFromSections(res.sections);
      setSelectedSectionId(res.sections[0]?.id || null);
      updateActiveProject((prev) => ({
        ...prev,
        sections: res.sections,
        sequence: newSequence,
      }));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Reload failed.');
    } finally {
      setIsLoadingPage(false);
    }
  };

  const handleChangeViewport = async (nextVp: ViewportConfig) => {
    updateActiveProject((prev) => ({ ...prev, viewport: nextVp }));
    if (!pageMeta) return;
    setIsLoadingPage(true);
    setLoadError(null);
    try {
      const res = await engineRef.current!.updateViewport(nextVp);
      setPageMeta(res.metadata);
      setPreviewCacheKey((k) => k + 1);
      setScrollY(0);
      const newSequence = buildSequenceFromSections(res.sections);
      setSelectedSectionId(res.sections[0]?.id || null);
      updateActiveProject((prev) => ({
        ...prev,
        viewport: nextVp,
        sections: res.sections,
        sequence: newSequence,
      }));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Viewport update failed.');
    } finally {
      setIsLoadingPage(false);
    }
  };

  const handleRefreshDetection = async () => {
    if (!pageMeta) return;
    setIsRefreshingSections(true);
    try {
      const sections = await engineRef.current!.detectSections();
      const newSequence = buildSequenceFromSections(sections);
      setSelectedSectionId(sections[0]?.id || null);
      updateActiveProject((prev) => ({
        ...prev,
        sections,
        sequence: newSequence,
      }));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Section refresh failed.');
    } finally {
      setIsRefreshingSections(false);
    }
  };

  // Section list actions
  const handleToggleSectionIncluded = (sectionId: string) => {
    updateActiveProject((prev) => {
      const nextSections = prev.sections.map((s) =>
        s.id === sectionId ? { ...s, included: !s.included } : s
      );
      const targetIncluded = nextSections.find((s) => s.id === sectionId)?.included ?? true;
      const nextSeq = prev.sequence.map((item) =>
        item.sectionId === sectionId ? { ...item, included: targetIncluded } : item
      );
      return { ...prev, sections: nextSections, sequence: nextSeq };
    });
  };

  const handleSelectAllSections = () => {
    updateActiveProject((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => ({ ...s, included: true })),
      sequence: prev.sequence.map((item) => ({ ...item, included: true })),
    }));
  };

  const handleDeselectAllSections = () => {
    updateActiveProject((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => ({ ...s, included: false })),
      sequence: prev.sequence.map((item) => ({ ...item, included: false })),
    }));
  };

  const handleRenameSection = (sectionId: string, name: string) => {
    updateActiveProject((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === sectionId ? { ...s, name } : s)),
      sequence: prev.sequence.map((item) =>
        item.sectionId === sectionId ? { ...item, name } : item
      ),
    }));
  };

  const handleMoveSection = (sectionId: string, direction: 'up' | 'down') => {
    updateActiveProject((prev) => {
      const idx = prev.sections.findIndex((s) => s.id === sectionId);
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (idx === -1 || target < 0 || target >= prev.sections.length) return prev;

      const copy = [...prev.sections];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);

      // Reorder matching first occurrence in sequence cleanly while preserving custom items
      const seqCopy = [...prev.sequence];
      const seqIdx = seqCopy.findIndex((i) => i.sectionId === sectionId);
      const neighborId = copy[direction === 'up' ? target + 1 : target - 1]?.id;
      const neighborSeqIdx = seqCopy.findIndex((i) => i.sectionId === neighborId);
      if (seqIdx !== -1 && neighborSeqIdx !== -1) {
        const [seqMoved] = seqCopy.splice(seqIdx, 1);
        seqCopy.splice(neighborSeqIdx, 0, seqMoved);
      }

      return { ...prev, sections: copy, sequence: seqCopy };
    });
  };

  const handleReorderSection = (fromIndex: number, toIndex: number) => {
    updateActiveProject((prev) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.sections.length ||
        toIndex >= prev.sections.length
      ) {
        return prev;
      }
      const copy = [...prev.sections];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);

      // Reorder matching steps cleanly in sequence
      const sectionOrderMap = new Map(copy.map((s, idx) => [s.id, idx]));
      const seqCopy = [...prev.sequence].sort((a, b) => {
        const ia = sectionOrderMap.get(a.sectionId) ?? Number.MAX_SAFE_INTEGER;
        const ib = sectionOrderMap.get(b.sectionId) ?? Number.MAX_SAFE_INTEGER;
        return ia - ib;
      });

      return { ...prev, sections: copy, sequence: seqCopy };
    });
  };

  const handleRemoveSection = (sectionId: string) => {
    updateActiveProject((prev) => ({
      ...prev,
      sections: prev.sections.filter((s) => s.id !== sectionId),
      sequence: prev.sequence.filter((item) => item.sectionId !== sectionId),
    }));
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(null);
    }
  };

  const addManualSection = (sec: DetectedSection) => {
    updateActiveProject((prev) => ({
      ...prev,
      sections: [...prev.sections, sec],
      sequence: [
        ...prev.sequence,
        {
          id: `seq_${sec.id}_${Date.now().toString(36)}`,
          sectionId: sec.id,
          name: sec.name,
          startY: sec.startY,
          endY: sec.endY,
          included: true,
          overrides: {},
          hasCustomOverrides: false,
        },
      ],
    }));
    setSelectedSectionId(sec.id);
    setRightTab('section');
  };

  const handleAddManualBounds = (name: string, startY: number, endY: number) => {
    const newSec: DetectedSection = {
      id: `manual_${Date.now().toString(36)}`,
      name,
      selector: 'custom-bounds',
      startY,
      endY,
      height: endY - startY,
      heading: null,
      confidence: 1,
      inViewport: true,
      tagName: 'region',
      bgColor: null,
      source: 'manual-bounds',
      included: true,
      thumbnailDataUrl: null,
      overrides: {},
      hasCustomOverrides: false,
    };
    addManualSection(newSec);
  };

  const handlePickElementAtPoint = async (viewportX: number, viewportY: number) => {
    if (!pageMeta) return;
    setIsPickingElement(false);
    try {
      const res = await engineRef.current!.inspectWebsite({
        action: 'pick-element',
        x: viewportX,
        y: viewportY,
        scrollY,
      });
      if (res.pickedSection) {
        addManualSection(res.pickedSection);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Element inspection failed.');
    }
  };

  const handleUpdateSectionOverride = (sectionId: string, overrides: SectionScrollOverride) => {
    const customFlag = hasAnyCustomOverride(overrides);
    updateActiveProject((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId ? { ...s, overrides, hasCustomOverrides: customFlag } : s
      ),
      sequence: prev.sequence.map((item) =>
        item.sectionId === sectionId
          ? { ...item, overrides, hasCustomOverrides: customFlag }
          : item
      ),
    }));
  };

  const handleResetSectionOverride = (sectionId: string) => {
    handleUpdateSectionOverride(sectionId, {});
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = CAPTURE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    updateActiveProject((prev) => ({
      ...prev,
      activePresetId: presetId,
      globalScroll: {
        ...prev.globalScroll,
        ...preset.globalScroll,
      },
    }));
  };

  // Screenshots
  const persistScreenshotAsset = async (projectId: string, shot: GeneratedScreenshotOutput) => {
    try {
      const resp = await fetch(shot.dataUrl);
      const blob = await resp.blob();
      await saveMediaAsset({
        id: shot.id,
        projectId,
        kind: 'screenshot',
        filename: shot.filename,
        mimeType: shot.format === 'jpeg' ? 'image/jpeg' : 'image/png',
        blob,
        width: shot.width,
        height: shot.height,
        createdAt: shot.createdAt,
      });
      await refreshSavedAssets(projectId);
    } catch {
      // non-fatal persistence failure
    }
  };

  const handleCaptureScreenshot = async (
    mode: 'viewport' | 'full-page' | 'section' | 'custom',
    customRegion?: { x: number; y: number; width: number; height: number }
  ) => {
    if (!pageMeta) return;
    setIsCapturingScreenshot(true);
    setLoadError(null);
    try {
      const selectedSec = activeProject.sections.find((s) => s.id === selectedSectionId);
      const shot = await engineRef.current!.captureScreenshot({
        mode,
        config: activeProject.screenshot,
        scrollY,
        section: selectedSec
          ? { startY: selectedSec.startY, endY: selectedSec.endY, name: selectedSec.name }
          : undefined,
        customRegion,
      });
      setLastScreenshot(shot);
      await persistScreenshotAsset(activeProject.id, shot);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Screenshot capture failed.');
    } finally {
      setIsCapturingScreenshot(false);
    }
  };

  const handleQuickSectionScreenshot = async (section: DetectedSection) => {
    if (!pageMeta) return;
    setIsCapturingScreenshot(true);
    setLoadError(null);
    try {
      const shot = await engineRef.current!.captureScreenshot({
        mode: 'section',
        config: activeProject.screenshot,
        scrollY,
        section: { startY: section.startY, endY: section.endY, name: section.name },
      });
      setLastScreenshot(shot);
      await persistScreenshotAsset(activeProject.id, shot);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Section screenshot capture failed.');
    } finally {
      setIsCapturingScreenshot(false);
    }
  };

  const handleSelectSavedAsset = (asset: ProjectSavedAssetItem) => {
    if (asset.kind === 'video') {
      setLastVideo((prev) => ({
        id: asset.id,
        jobId: prev?.jobId || asset.id,
        url: asset.objectUrl,
        downloadUrl: asset.objectUrl,
        filename: asset.filename,
        durationSec: asset.durationSec ?? prev?.durationSec ?? 0,
        width: asset.width,
        height: asset.height,
        fps: prev?.fps ?? activeProject.output.fps,
        sizeBytes: asset.sizeBytes,
        createdAt: asset.createdAt,
      }));
      setShowingVideoReview(true);
    } else {
      const isJpeg =
        asset.filename.toLowerCase().endsWith('.jpg') ||
        asset.filename.toLowerCase().endsWith('.jpeg');
      setLastScreenshot({
        id: asset.id,
        mode: 'full-page',
        format: isJpeg ? 'jpeg' : 'png',
        width: asset.width,
        height: asset.height,
        sizeBytes: asset.sizeBytes,
        dataUrl: asset.objectUrl,
        filename: asset.filename,
        createdAt: asset.createdAt,
      });
    }
  };

  const handleDeleteSavedAsset = async (assetId: string) => {
    try {
      await deleteMediaAsset(assetId);
      const url = objectUrlsRef.current.get(assetId);
      if (url) {
        URL.revokeObjectURL(url);
        objectUrlsRef.current.delete(assetId);
      }
      setSavedAssets((prev) => prev.filter((a) => a.id !== assetId));
    } catch {
      // ignore delete failure
    }
  };

  // Video Recording Pipeline via CaptureEngine (PortableConfig -> Android or Studio Server)
  const handleStartRecording = async () => {
    const targetUrl = pageMeta?.finalUrl || activeProject.url || urlInput.trim();
    if (!targetUrl) {
      setLoadError('Open a website link before creating a video.');
      return;
    }

    recordingProjectIdRef.current = activeProject.id;
    setShowJobModal(true);
    setShowingVideoReview(false);

    try {
      const portableConfig = toPortableCaptureConfig({
        ...activeProject,
        url: targetUrl,
      });
      const initialJob = await engineRef.current!.startRecording(portableConfig);
      setActiveJob(initialJob);
    } catch (err) {
      setActiveJob({
        jobId: 'error',
        status: 'failed',
        progress: 0,
        elapsedMs: 0,
        estimatedRemainingMs: 0,
        estimatedTotalMs: 0,
        currentSectionId: null,
        currentSectionName: null,
        currentScrollY: 0,
        totalScrollHeight: 0,
        currentSpeedPxPerSec: 0,
        message: 'Could not start capture job.',
        error: err instanceof Error ? err.message : 'Failed to start job.',
      });
    }
  };

  const handleJobControl = async (action: 'pause' | 'resume' | 'stop' | 'cancel') => {
    if (!activeJob || activeJob.jobId === 'error') return;
    const engine = engineRef.current!;
    try {
      let updated: RecordingJobProgress | null = null;
      if (action === 'pause') updated = await engine.pauseRecording();
      else if (action === 'resume') updated = await engine.resumeRecording();
      else if (action === 'stop') updated = await engine.stopRecording();
      else if (action === 'cancel') updated = await engine.cancelRecording();
      if (updated) {
        setActiveJob(updated);
      }
    } catch {
      // ignore transient control errors
    }
  };

  const handleRestartRecording = async () => {
    if (
      activeJob &&
      activeJob.jobId !== 'error' &&
      !['completed', 'failed', 'cancelled'].includes(activeJob.status)
    ) {
      await handleJobControl('cancel');
    }
    await handleStartRecording();
  };

  // Project Management Handlers
  const handleOpenProject = (proj: ScrollProject) => {
    revokeAllObjectUrls();
    activeProjectIdRef.current = proj.id;
    setActiveProject(proj);
    setLastOpenedProjectId(proj.id);
    setUrlInput(proj.url);
    setPageMeta(null);
    setScrollY(0);
    setLoadError(null);
    setSelectedSectionId(proj.sections[0]?.id || null);
    setLastVideo(proj.lastVideoMeta || null);
    setSavedAssets([]);
    setShowingVideoReview(false);
    setNav('capture');
    refreshSavedAssets(proj.id, true);
    if (proj.url && engineRef.current!.getStatus().capabilities.canLoadRemoteWebsite) {
      // Auto-load project URL into fresh session when opening on capable engine
      setTimeout(() => {
        handleLoadUrl(proj.url);
      }, 40);
    }
  };

  const handleCreateProject = async (name: string, url: string) => {
    const fresh = createNewProject(name, url, studioDefaults);
    await saveProject(fresh);
    setProjects((prev) => [fresh, ...prev]);
    handleOpenProject(fresh);
  };

  const handleDuplicateProject = async (proj: ScrollProject) => {
    const copy = await duplicateProject(proj);
    setProjects((prev) => [copy, ...prev]);
  };

  const handleDeleteProject = async (projectId: string) => {
    await deleteProject(projectId);
    const remaining = projects.filter((p) => p.id !== projectId);
    setProjects(remaining);
    if (activeProject.id === projectId && remaining.length > 0) {
      handleOpenProject(remaining[0]);
    }
  };

  const handleRenameProjectById = async (projectId: string, newName: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const saved = await saveProject({ ...target, name: newName });
    setProjects((prev) => prev.map((p) => (p.id === projectId ? saved : p)));
    if (activeProject.id === projectId) {
      setActiveProject(saved);
    }
  };

  // Unified Timeline Segments + Smooth Interpolation & Playback Engine
  const effectiveScrollHeight = pageMeta?.scrollHeight || activeProject.viewport.height * 3;
  const timelineSegments = useMemo(
    () =>
      buildClientPreviewSegments(
        activeProject.sequence,
        activeProject.globalScroll,
        effectiveScrollHeight,
        activeProject.viewport.height
      ),
    [
      activeProject.sequence,
      activeProject.globalScroll,
      effectiveScrollHeight,
      activeProject.viewport.height,
    ]
  );

  const timelineTotalMs = useMemo(
    () => getTimelineTotalMs(timelineSegments),
    [timelineSegments]
  );

  useEffect(() => {
    timelineSegmentsRef.current = timelineSegments;
    timelineTotalMsRef.current = timelineTotalMs;
  }, [timelineSegments, timelineTotalMs]);

  useEffect(() => {
    return () => {
      if (previewRafRef.current !== null) cancelAnimationFrame(previewRafRef.current);
      if (scrubRafRef.current !== null) cancelAnimationFrame(scrubRafRef.current);
    };
  }, []);

  const applyScrollPosition = useCallback(
    (nextY: number) => {
      scrollYRef.current = nextY;
      setScrollY(nextY);
      if (engineStatus.capabilities.canPreviewLiveWebView) {
        engineRef.current!.scrollTo(nextY, { behavior: 'instant' }).catch(() => {});
      }
    },
    [engineStatus.capabilities.canPreviewLiveWebView]
  );

  const stopScrubInterpolation = useCallback(() => {
    if (scrubRafRef.current !== null) {
      cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = null;
    }
  }, []);

  const stopPlaybackLoop = useCallback(() => {
    if (previewRafRef.current !== null) {
      cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
  }, []);

  const handleStopPreview = useCallback(
    (returnToTop = true) => {
      stopPlaybackLoop();
      stopScrubInterpolation();
      previewPlayCursorRef.current = { timeMs: 0, lastTs: null };
      setPreviewState('idle');
      setTimelineTimeMs(0);
      setPreviewSpeed(0);
      setPreviewSectionName(null);
      if (returnToTop) {
        applyScrollPosition(0);
      }
    },
    [applyScrollPosition, stopPlaybackLoop, stopScrubInterpolation]
  );

  const stepUnifiedPlayback = useCallback(
    (timestamp: number) => {
      const cursor = previewPlayCursorRef.current;
      if (cursor.lastTs === null) {
        cursor.lastTs = timestamp;
      }
      const delta = Math.min(64, Math.max(0, timestamp - cursor.lastTs));
      cursor.lastTs = timestamp;
      cursor.timeMs += delta;

      const total = timelineTotalMsRef.current;
      if (total <= 0 || cursor.timeMs >= total) {
        handleStopPreview(true);
        return;
      }

      const ev = evaluateClientTimelineAtTime(timelineSegmentsRef.current, cursor.timeMs);
      setTimelineTimeMs(ev.clampedTimeMs);
      setPreviewSpeed(ev.speedPxPerSec);
      setPreviewSectionName(ev.segment?.sectionName ?? null);
      if (
        ev.segment?.sectionId &&
        ev.segment.sectionId !== 'continuous' &&
        ev.segment.sectionId !== 'stepped' &&
        ev.segment.sectionId !== 'hero-only'
      ) {
        setSelectedSectionId(ev.segment.sectionId);
      }
      applyScrollPosition(ev.scrollY);
      previewRafRef.current = requestAnimationFrame(stepUnifiedPlayback);
    },
    [applyScrollPosition, handleStopPreview]
  );

  const startPlaybackFromTop = useCallback(
    async (replayFreshLoad: boolean) => {
      const segments = timelineSegmentsRef.current;
      if (segments.length === 0) return;

      stopScrubInterpolation();
      const total = timelineTotalMsRef.current;
      const startingFresh =
        previewState === 'idle' || previewPlayCursorRef.current.timeMs >= total;

      if (startingFresh) {
        const initialEval = evaluateClientTimelineAtTime(segments, 0);
        if (
          replayFreshLoad &&
          pageMeta &&
          (activeProject.readiness.scrollAnimationMode || 'live-reveal') === 'live-reveal' &&
          initialEval.scrollY <= 120
        ) {
          setIsRewindingPreview(true);
          try {
            await engineRef.current!.rewindPreview(true);
            setPreviewCacheKey((k) => k + 1);
          } catch {
            // proceed even if fast reload failed
          } finally {
            setIsRewindingPreview(false);
          }
        }
        previewPlayCursorRef.current = { timeMs: 0, lastTs: null };
        setTimelineTimeMs(0);
        applyScrollPosition(initialEval.scrollY);
      } else {
        previewPlayCursorRef.current.lastTs = null;
      }

      setPreviewState('playing');
      stopPlaybackLoop();
      previewRafRef.current = requestAnimationFrame(stepUnifiedPlayback);
    },
    [
      activeProject.readiness.scrollAnimationMode,
      applyScrollPosition,
      pageMeta,
      previewState,
      stepUnifiedPlayback,
      stopPlaybackLoop,
      stopScrubInterpolation,
    ]
  );

  const handleStartOrResumePreview = useCallback(() => {
    void startPlaybackFromTop(true);
  }, [startPlaybackFromTop]);

  const handlePausePreview = useCallback(() => {
    stopPlaybackLoop();
    setPreviewState('paused');
    setPreviewSpeed(0);
  }, [stopPlaybackLoop]);

  const handleToggleTimelinePlay = useCallback(() => {
    if (previewState === 'playing') {
      handlePausePreview();
    } else {
      handleStartOrResumePreview();
    }
  }, [handlePausePreview, handleStartOrResumePreview, previewState]);

  const handleRewindLivePreview = useCallback(
    async (fresh = false) => {
      handleStopPreview(false);
      if (!pageMeta) {
        setScrollY(0);
        return;
      }
      setIsRewindingPreview(true);
      try {
        await engineRef.current!.rewindPreview(fresh);
        setScrollY(0);
        setPreviewCacheKey((k) => k + 1);
      } catch {
        setScrollY(0);
      } finally {
        setIsRewindingPreview(false);
      }
    },
    [handleStopPreview, pageMeta]
  );

  const handleChangeStudioCaptureMode = useCallback(
    (nextMode: StudioCaptureMode) => {
      if (nextMode === studioCaptureMode) return;
      if (previewState === 'playing') {
        handleStopPreview(false);
      }
      setStudioCaptureMode(nextMode);
      if (nextMode === 'record' && pageMeta) {
        handleRewindLivePreview(false);
      }
    },
    [handleRewindLivePreview, handleStopPreview, pageMeta, previewState, studioCaptureMode]
  );

  const handleRestartPreview = useCallback(async () => {
    await handleRewindLivePreview(true);
    window.setTimeout(() => {
      void startPlaybackFromTop(false);
    }, 40);
  }, [handleRewindLivePreview, startPlaybackFromTop]);

  // Smooth rAF exponential damping when scrubbing timeline slider/track
  const handleScrubTimelineTime = useCallback(
    (targetTimeMs: number) => {
      if (previewState === 'playing') {
        stopPlaybackLoop();
        setPreviewState('paused');
      }

      const ev = evaluateClientTimelineAtTime(timelineSegmentsRef.current, targetTimeMs);
      previewPlayCursorRef.current = { timeMs: ev.clampedTimeMs, lastTs: null };
      setTimelineTimeMs(ev.clampedTimeMs);
      setPreviewSpeed(ev.speedPxPerSec);
      setPreviewSectionName(ev.segment?.sectionName ?? null);
      if (ev.clampedTimeMs > 0 && previewState === 'idle') {
        setPreviewState('paused');
      }
      if (
        ev.segment?.sectionId &&
        ev.segment.sectionId !== 'continuous' &&
        ev.segment.sectionId !== 'stepped' &&
        ev.segment.sectionId !== 'hero-only'
      ) {
        setSelectedSectionId(ev.segment.sectionId);
      }

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        stopScrubInterpolation();
        applyScrollPosition(ev.scrollY);
        return;
      }

      scrubTargetYRef.current = ev.scrollY;
      if (scrubRafRef.current !== null) return;

      let lastTs: number | null = null;
      const tickSmoothScrub = (now: number) => {
        if (lastTs === null) lastTs = now;
        const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
        lastTs = now;

        const current = scrollYRef.current;
        const target = scrubTargetYRef.current;
        const diff = target - current;

        if (Math.abs(diff) <= 0.75) {
          applyScrollPosition(Math.round(target));
          scrubRafRef.current = null;
          return;
        }

        const alpha = 1 - Math.exp(-18 * dt);
        const stepY = Math.round(current + diff * alpha);
        applyScrollPosition(stepY === current ? current + Math.sign(diff) : stepY);
        scrubRafRef.current = requestAnimationFrame(tickSmoothScrub);
      };

      scrubRafRef.current = requestAnimationFrame(tickSmoothScrub);
    },
    [applyScrollPosition, previewState, stopPlaybackLoop, stopScrubInterpolation]
  );

  // Batch URL Queue Handlers
  const handleAddBatchUrls = useCallback((items: Array<{ url: string; hostname: string }>) => {
    setBatchQueue((prev) => {
      const existing = new Set(prev.map((p) => p.url));
      const additions: BatchQueueItem[] = items
        .filter((it) => !existing.has(it.url))
        .map((it) => ({
          id: `batch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          url: it.url,
          hostname: it.hostname,
          status: 'pending',
          progress: 0,
          message: 'Ready in queue',
        }));
      return [...prev, ...additions];
    });
  }, []);

  const handleRemoveBatchItem = useCallback((id: string) => {
    setBatchQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleMoveBatchItem = useCallback((id: string, dir: 'up' | 'down') => {
    setBatchQueue((prev) => {
      const idx = prev.findIndex((it) => it.id === id);
      const target = dir === 'up' ? idx - 1 : idx + 1;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }, []);

  const handleRetryBatchItem = useCallback((id: string) => {
    setBatchQueue((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              status: 'pending',
              progress: 0,
              error: undefined,
              message: 'Requeued for capture',
            }
          : it
      )
    );
  }, []);

  const handleClearFinishedBatchItems = useCallback(() => {
    setBatchQueue((prev) =>
      prev.filter((it) => it.status === 'pending' || it.status === 'recording' || it.status === 'encoding')
    );
  }, []);

  const handleStartBatchQueue = useCallback(async () => {
    if (batchRunningRef.current) return;
    if (!engineRef.current!.getStatus().capabilities.canRecordVideo) return;

    batchRunningRef.current = true;
    batchStopAfterCurrentRef.current = false;
    batchCancelRequestedRef.current = false;
    setBatchRunning(true);
    setBatchStopAfterCurrent(false);

    try {
      while (!batchStopAfterCurrentRef.current && !batchCancelRequestedRef.current) {
        const nextItem = batchQueueRef.current.find((it) => it.status === 'pending');
        if (!nextItem) break;

        const targetGlobalScroll: GlobalScrollConfig =
          batchStrategy === 'continuous'
            ? { ...activeProject.globalScroll, mode: 'continuous' }
            : batchStrategy === 'section-based'
              ? { ...activeProject.globalScroll, mode: 'section-based' }
              : batchStrategy === 'hero-only'
                ? {
                    ...activeProject.globalScroll,
                    mode: 'hero-only',
                    heroHoldMs: activeProject.globalScroll.heroHoldMs ?? 5000,
                  }
                : { ...activeProject.globalScroll };

        const batchProject = createNewProject(nextItem.hostname, nextItem.url, {
          viewport: { ...activeProject.viewport },
          readiness: { ...activeProject.readiness },
          globalScroll: targetGlobalScroll,
          output: { ...activeProject.output },
          screenshot: { ...activeProject.screenshot },
        });
        await saveProject(batchProject);
        setProjects((prev) => [batchProject, ...prev]);
        recordingProjectIdRef.current = batchProject.id;

        setBatchQueue((prev) =>
          prev.map((it) =>
            it.id === nextItem.id
              ? {
                  ...it,
                  projectId: batchProject.id,
                  status: 'initializing',
                  progress: 2,
                  error: undefined,
                  message: 'Starting sequential browser worker…',
                }
              : it
          )
        );

        try {
          await new Promise<RecordingJobProgress>((resolve) => {
            batchJobWaiterRef.current = {
              itemId: nextItem.id,
              jobId: null,
              projectId: batchProject.id,
              resolve,
            };

            engineRef.current!
              .startRecording(toPortableCaptureConfig(batchProject))
              .then((initialJob) => {
                if (batchJobWaiterRef.current?.itemId === nextItem.id) {
                  batchJobWaiterRef.current.jobId = initialJob.jobId;
                }
                setBatchQueue((prev) =>
                  prev.map((it) =>
                    it.id === nextItem.id
                      ? {
                          ...it,
                          jobId: initialJob.jobId,
                          status: initialJob.status,
                          progress: initialJob.progress,
                          message: initialJob.message,
                        }
                      : it
                  )
                );
              })
              .catch((err) => {
                const failedState: RecordingJobProgress = {
                  jobId: 'error',
                  status: 'failed',
                  progress: 0,
                  elapsedMs: 0,
                  estimatedRemainingMs: 0,
                  estimatedTotalMs: 0,
                  currentSectionId: null,
                  currentSectionName: null,
                  currentScrollY: 0,
                  totalScrollHeight: 0,
                  currentSpeedPxPerSec: 0,
                  message: 'Could not start capture job.',
                  error: err instanceof Error ? err.message : 'Failed to start capture.',
                };
                setBatchQueue((prev) =>
                  prev.map((it) =>
                    it.id === nextItem.id
                      ? {
                          ...it,
                          status: 'failed',
                          progress: 0,
                          message: 'Capture failed to launch',
                          error: failedState.error,
                        }
                      : it
                  )
                );
                batchJobWaiterRef.current = null;
                resolve(failedState);
              });
          });
        } catch {
          // continue sequential loop cleanly
        }
      }
    } finally {
      batchJobWaiterRef.current = null;
      batchRunningRef.current = false;
      batchStopAfterCurrentRef.current = false;
      setBatchRunning(false);
      setBatchStopAfterCurrent(false);
    }
  }, [
    activeProject.globalScroll,
    activeProject.output,
    activeProject.readiness,
    activeProject.screenshot,
    activeProject.viewport,
    batchStrategy,
  ]);

  const handleStopBatchAfterCurrent = useCallback(() => {
    batchStopAfterCurrentRef.current = true;
    setBatchStopAfterCurrent(true);
  }, []);

  const handleCancelBatchAndStop = useCallback(async () => {
    batchCancelRequestedRef.current = true;
    batchStopAfterCurrentRef.current = true;
    setBatchStopAfterCurrent(true);
    try {
      await engineRef.current!.cancelRecording();
    } catch {
      // ignore cancel hiccup
    }
  }, []);

  const isJobRunning = Boolean(
    activeJob &&
      ['queued', 'initializing', 'loading_website', 'analyzing_sections', 'preparing_capture', 'recording', 'paused', 'encoding'].includes(
        activeJob.status
      )
  );

  const batchSummaryLabel = useMemo(() => {
    if (batchRunning) {
      const done = batchQueue.filter((it) => it.status === 'completed').length;
      const activeIdx = Math.min(batchQueue.length, done + 1);
      return `Batch ${activeIdx}/${batchQueue.length}`;
    }
    const pending = batchQueue.filter((it) => it.status === 'pending').length;
    if (pending > 0) return `Batch (${pending})`;
    return null;
  }, [batchQueue, batchRunning]);

  const previewProgressPct =
    timelineTotalMs > 0
      ? Math.max(0, Math.min(100, (timelineTimeMs / timelineTotalMs) * 100))
      : 0;

  const hasExistingSession = Boolean(
    pageMeta || activeProject.url || projects.length > 1 || savedAssets.length > 0
  );
  const hasWebsiteLoaded = Boolean(pageMeta);
  const canStartRecording =
    engineStatus.capabilities.canRecordVideo &&
    Boolean(pageMeta || activeProject.url || urlInput.trim());

  const estimatedPlan = useMemo(
    () =>
      estimateSequencePlan(
        activeProject.sequence,
        activeProject.globalScroll,
        effectiveScrollHeight,
        activeProject.viewport.height
      ),
    [
      activeProject.globalScroll,
      activeProject.sequence,
      activeProject.viewport.height,
      effectiveScrollHeight,
    ]
  );

  const workflowStyleSummary = useMemo(() => {
    const paceName =
      activeProject.globalScroll.mode === 'section-based'
        ? 'By Section'
        : activeProject.globalScroll.mode === 'continuous'
          ? 'Smooth Glide'
          : activeProject.globalScroll.mode === 'hero-only'
            ? 'Hero Only'
            : 'Step-by-Step';
    const frameId = activeProject.output.framing?.deviceFrame || 'none';
    const frameName =
      frameId === 'browser-light'
        ? 'Light Browser'
        : frameId === 'browser-dark'
          ? 'Dark Browser'
          : frameId === 'phone-dark' || frameId === 'phone-light'
            ? 'Phone Frame'
            : frameId === 'workstation-laptop'
              ? 'Laptop · Desk'
              : frameId === 'workstation-monitor'
                ? 'Display · Desk'
                : frameId === 'workstation-minimal'
                  ? 'Silver Laptop'
                  : frameId === 'workstation-phone'
                    ? 'Phone · Dock'
                    : 'Full Screen';
    return `${paceName} · ${frameName}`;
  }, [activeProject.globalScroll.mode, activeProject.output.framing?.deviceFrame]);

  const handleWorkflowStepOne = () => {
    setRightDrawerOpen(false);
    setLeftDrawerOpen(true);
    window.setTimeout(() => {
      const inputs = document.querySelectorAll<HTMLInputElement>(
        '[data-tour="url-entry"] input'
      );
      for (const el of inputs) {
        if (el.offsetParent !== null) {
          el.focus();
          break;
        }
      }
    }, 40);
  };

  const handleWorkflowStepTwo = () => {
    setLeftDrawerOpen(false);
    setRightTab('scroll');
    setRightDrawerOpen(true);
  };

  useEffect(() => {
    if (nav !== 'capture') {
      setLeftDrawerOpen(false);
      setRightDrawerOpen(false);
    }
  }, [nav]);

  useEffect(() => {
    if (!leftDrawerOpen && !rightDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLeftDrawerOpen(false);
        setRightDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [leftDrawerOpen, rightDrawerOpen]);

  if (viewMode === 'landing') {
    return (
      <LandingPage
        onOpenStudio={handleOpenStudio}
        hasExistingSession={hasExistingSession}
      />
    );
  }

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-[#F4F1EA] text-[#161412]">
      <TopBar
        activeNav={nav}
        onNavigate={(nextNav) => {
          setLeftDrawerOpen(false);
          setRightDrawerOpen(false);
          setNav(nextNav);
        }}
        onOpenLanding={handleOpenLanding}
        projectName={activeProject.name}
        onRenameProject={(name) => updateActiveProject((prev) => ({ ...prev, name }))}
        studioCaptureMode={studioCaptureMode}
        canRecord={canStartRecording}
        isRecording={isJobRunning}
        canTakeScreenshot={Boolean(pageMeta)}
        isCapturingScreenshot={isCapturingScreenshot}
        hasLastVideo={Boolean(lastVideo)}
        showingVideoReview={showingVideoReview}
        onToggleVideoReview={() => setShowingVideoReview((v) => !v)}
        onStartRecording={handleStartRecording}
        onTakeScreenshot={() => {
          if (screenshotTargetMode === 'custom' && customDrawnRegion) {
            handleCaptureScreenshot('custom', customDrawnRegion);
          } else {
            handleCaptureScreenshot(screenshotTargetMode);
          }
        }}
      />

      {/* Mode Switcher + Slim Guided Workflow Rail (Tablet & Desktop md+) */}
      {nav === 'capture' && (
        <div
          aria-label="Capture mode and workflow"
          className="hidden md:flex h-10 shrink-0 bg-[#F7F4EC] border-b border-[#E6E0D4] px-4 lg:px-5 items-center justify-between gap-2 overflow-x-auto no-scrollbar"
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Explicit Screen Record vs Screenshot Segmented Mode Switcher */}
            <div
              role="group"
              aria-label="Capture output mode"
              className="flex items-center gap-0.5 bg-[#EFECE3] p-0.5 rounded-md border border-[#D6CFC1]/70 shrink-0"
            >
              <button
                type="button"
                aria-pressed={studioCaptureMode === 'record'}
                onClick={() => handleChangeStudioCaptureMode('record')}
                className={`inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  studioCaptureMode === 'record'
                    ? 'bg-[#C83E22] text-white shadow-xs'
                    : 'text-[#575148] hover:text-[#161412]'
                }`}
              >
                <Video className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Screen Record</span>
              </button>
              <button
                type="button"
                aria-pressed={studioCaptureMode === 'screenshot'}
                onClick={() => handleChangeStudioCaptureMode('screenshot')}
                className={`inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  studioCaptureMode === 'screenshot'
                    ? 'bg-[#161412] text-[#FFFDF9] shadow-xs'
                    : 'text-[#575148] hover:text-[#161412]'
                }`}
              >
                <Camera className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Screenshot</span>
              </button>
            </div>

            <div className="hidden sm:block h-4 w-px bg-[#D6CFC1] shrink-0" aria-hidden="true" />

            <div className="flex items-center gap-1 sm:gap-2 min-w-0">
              <button
                type="button"
                onClick={handleWorkflowStepOne}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  hasWebsiteLoaded
                    ? 'text-[#15803D] hover:bg-[#EFECE3]'
                    : 'text-[#C83E22] bg-[#FEF2EE] border border-[#F5C7BA]'
                }`}
              >
                {hasWebsiteLoaded ? (
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : (
                  <span className="w-4 h-4 rounded-full bg-[#C83E22] text-white text-[10px] font-mono inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                )}
                <span className="sm:hidden">Site</span>
                <span className="hidden sm:inline">Add Website</span>
              </button>

              <ChevronRight className="w-3.5 h-3.5 text-[#B0A79B] shrink-0" aria-hidden="true" />

              {studioCaptureMode === 'record' ? (
                <>
                  <button
                    type="button"
                    onClick={handleWorkflowStepTwo}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium text-[#161412] hover:bg-[#EFECE3] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#EFECE3] text-[#575148] text-[10px] font-mono inline-flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span className="sm:hidden">Style</span>
                    <span className="hidden sm:inline">Pace &amp; Frame</span>
                    <span className="hidden lg:inline text-[#787066] font-normal">
                      · {workflowStyleSummary}
                    </span>
                  </button>

                  <ChevronRight className="w-3.5 h-3.5 text-[#B0A79B] shrink-0" aria-hidden="true" />

                  <button
                    type="button"
                    disabled={isJobRunning}
                    onClick={() => {
                      if (!canStartRecording) {
                        handleWorkflowStepOne();
                      } else {
                        handleStartRecording();
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      canStartRecording
                        ? 'text-[#C83E22] hover:bg-[#FEF2EE]'
                        : 'text-[#787066] hover:bg-[#EFECE3]'
                    }`}
                  >
                    <Video className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">Record</span>
                    <span className="hidden sm:inline">3. Record Video</span>
                    {hasWebsiteLoaded && (
                      <span className="hidden lg:inline font-mono text-[10px] text-[#787066] font-normal">
                        · Est. {formatDurationMs(estimatedPlan.estimatedTotalMs)}
                      </span>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setLeftDrawerOpen(false);
                      setRightDrawerOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium text-[#161412] hover:bg-[#EFECE3] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#EFECE3] text-[#575148] text-[10px] font-mono inline-flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span className="sm:hidden">Format</span>
                    <span className="hidden sm:inline">Area &amp; Format</span>
                    <span className="hidden lg:inline text-[#787066] font-normal">
                      · {activeProject.screenshot.format.toUpperCase()}
                    </span>
                  </button>

                  <ChevronRight className="w-3.5 h-3.5 text-[#B0A79B] shrink-0" aria-hidden="true" />

                  <button
                    type="button"
                    disabled={!pageMeta || isCapturingScreenshot}
                    onClick={() => {
                      if (!pageMeta) {
                        handleWorkflowStepOne();
                      } else if (screenshotTargetMode === 'custom' && customDrawnRegion) {
                        handleCaptureScreenshot('custom', customDrawnRegion);
                      } else {
                        handleCaptureScreenshot(screenshotTargetMode);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      pageMeta
                        ? 'text-[#161412] hover:bg-[#EFECE3]'
                        : 'text-[#787066] hover:bg-[#EFECE3]'
                    }`}
                  >
                    <Camera className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">Snap</span>
                    <span className="hidden sm:inline">3. Save Image</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <span className="hidden xl:inline text-[11px] text-[#787066] whitespace-nowrap shrink-0">
            {studioCaptureMode === 'record'
              ? hasWebsiteLoaded
                ? 'Live browser session · Scroll animations play naturally'
                : 'Open a link to record smooth scroll video'
              : hasWebsiteLoaded
                ? 'Static full-page snapshot mode · PNG or JPEG'
                : 'Open a link to capture high-res screenshots'}
          </span>
        </div>
      )}

      {nav === 'capture' && (
        <div className="flex-1 min-h-0 flex relative overflow-hidden">
          {/* Desktop Left Sidebar */}
          <div className="hidden lg:flex h-full">
            <LeftStructureSidebar
              engineStatus={engineStatus}
              urlInput={urlInput}
              onUrlInputChange={setUrlInput}
              onLoadUrl={() => handleLoadUrl()}
              onProceedNow={handleProceedNow}
              onReloadPage={handleReloadPage}
              isLoadingPage={isLoadingPage}
              loadError={loadError}
              pageMeta={pageMeta}
              sections={activeProject.sections}
              selectedSectionId={selectedSectionId}
              onSelectSection={(id) => {
                setSelectedSectionId(id);
              }}
              onToggleSectionIncluded={handleToggleSectionIncluded}
              onSelectAllSections={handleSelectAllSections}
              onDeselectAllSections={handleDeselectAllSections}
              onRenameSection={handleRenameSection}
              onMoveSection={handleMoveSection}
              onReorderSection={handleReorderSection}
              onRemoveSection={handleRemoveSection}
              onRefreshDetection={handleRefreshDetection}
              isRefreshingSections={isRefreshingSections}
              onAddManualBounds={handleAddManualBounds}
              onJumpToSectionY={(y) => {
                const maxY = pageMeta
                  ? Math.max(0, pageMeta.scrollHeight - activeProject.viewport.height)
                  : y;
                setScrollY(Math.max(0, Math.min(maxY, y)));
              }}
              onQuickSectionScreenshot={handleQuickSectionScreenshot}
              isPickingElement={isPickingElement}
              onTogglePickElement={() => setIsPickingElement((v) => !v)}
              onOpenBatchModal={() => setBatchModalOpen(true)}
              batchSummaryLabel={batchSummaryLabel}
              onContinueToStyle={() => setRightTab('scroll')}
            />
          </div>

          {/* Mobile/Tablet Left Drawer */}
          {leftDrawerOpen && (
            <div
              className="lg:hidden fixed inset-x-0 top-0 bottom-14 z-40 flex"
              role="dialog"
              aria-modal="true"
              aria-label="Website & Sections Drawer"
            >
              <div className="w-full sm:w-[360px] h-full bg-[#FFFDF9] shadow-xl flex flex-col overflow-hidden">
                <div className="h-12 shrink-0 px-4 border-b border-[#E6E0D4] flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#161412] whitespace-nowrap">Website &amp; Sections</span>
                  <input
                    type="text"
                    value={activeProject.name}
                    onChange={(e) => updateActiveProject((prev) => ({ ...prev, name: e.target.value }))}
                    aria-label="Project title"
                    className="flex-1 min-w-0 max-w-[160px] px-2 py-1 text-xs font-medium text-[#161412] bg-[#F7F4EC] border border-[#E6E0D4] rounded focus:bg-[#FFFDF9] focus:border-[#C83E22] focus:outline-none truncate"
                  />
                  <button
                    type="button"
                    aria-label="Close Website & Sections drawer"
                    onClick={() => setLeftDrawerOpen(false)}
                    className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[#575148] hover:text-[#161412] rounded-md cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <LeftStructureSidebar
                    engineStatus={engineStatus}
                    urlInput={urlInput}
                    onUrlInputChange={setUrlInput}
                    onLoadUrl={() => {
                      handleLoadUrl();
                    }}
                    onProceedNow={handleProceedNow}
                    onReloadPage={handleReloadPage}
                    isLoadingPage={isLoadingPage}
                    loadError={loadError}
                    pageMeta={pageMeta}
                    sections={activeProject.sections}
                    selectedSectionId={selectedSectionId}
                    onSelectSection={(id) => {
                      setSelectedSectionId(id);
                      setLeftDrawerOpen(false);
                    }}
                    onToggleSectionIncluded={handleToggleSectionIncluded}
                    onSelectAllSections={handleSelectAllSections}
                    onDeselectAllSections={handleDeselectAllSections}
                    onRenameSection={handleRenameSection}
                    onMoveSection={handleMoveSection}
                    onReorderSection={handleReorderSection}
                    onRemoveSection={handleRemoveSection}
                    onRefreshDetection={handleRefreshDetection}
                    isRefreshingSections={isRefreshingSections}
                    onAddManualBounds={handleAddManualBounds}
                    onJumpToSectionY={(y) => {
                      const maxY = pageMeta
                        ? Math.max(0, pageMeta.scrollHeight - activeProject.viewport.height)
                        : y;
                      setScrollY(Math.max(0, Math.min(maxY, y)));
                    }}
                    onQuickSectionScreenshot={handleQuickSectionScreenshot}
                    isPickingElement={isPickingElement}
                    onTogglePickElement={() => {
                      setIsPickingElement((v) => !v);
                      setLeftDrawerOpen(false);
                    }}
                    onOpenBatchModal={() => {
                      setLeftDrawerOpen(false);
                      setBatchModalOpen(true);
                    }}
                    batchSummaryLabel={batchSummaryLabel}
                    onContinueToStyle={() => {
                      setLeftDrawerOpen(false);
                      setRightTab('scroll');
                      setRightDrawerOpen(true);
                    }}
                  />
                </div>
              </div>
              <div
                className="flex-1 bg-black/30"
                onClick={() => setLeftDrawerOpen(false)}
              />
            </div>
          )}

          {/* Center Website Preview / Video Review */}
          <CenterWorkspace
            studioCaptureMode={studioCaptureMode}
            onChangeStudioCaptureMode={handleChangeStudioCaptureMode}
            engineStatus={engineStatus}
            urlInput={urlInput}
            onUrlInputChange={setUrlInput}
            onLoadUrl={() => handleLoadUrl()}
            pageMeta={pageMeta}
            previewImageUrl={
              studioCaptureMode === 'screenshot' || engineStatus.adapter === 'android-native'
                ? engineRef.current!.getPreviewImageUrl(previewCacheKey)
                : null
            }
            getLiveFrameUrl={(y, rev) => engineRef.current!.getLiveFrameUrl(y, rev)}
            onRewindLivePreview={handleRewindLivePreview}
            isRewindingPreview={isRewindingPreview}
            onLiveFrameSrcChange={setActiveLiveFrameSrc}
            previewCacheKey={previewCacheKey}
            isLoadingPage={isLoadingPage}
            onProceedNow={handleProceedNow}
            viewport={activeProject.viewport}
            onChangeViewport={handleChangeViewport}
            output={activeProject.output}
            sections={activeProject.sections}
            selectedSectionId={selectedSectionId}
            onSelectSection={(id) => setSelectedSectionId(id)}
            scrollY={scrollY}
            onScrollYChange={(y) => {
              setScrollY(y);
              if (engineStatus.capabilities.canPreviewLiveWebView) {
                engineRef.current!.scrollTo(y, { behavior: 'instant' }).catch(() => {});
              }
            }}
            globalScroll={activeProject.globalScroll}
            sequence={activeProject.sequence}
            isPickingElement={isPickingElement}
            onTogglePickElement={() => setIsPickingElement((v) => !v)}
            onHoverElement={async (vpX, vpY, y) => {
              const res = await engineRef.current!.inspectWebsite({
                action: 'hover-element',
                x: vpX,
                y: vpY,
                scrollY: y,
              });
              return res.hoveredRect ?? null;
            }}
            onPickElementAtPoint={handlePickElementAtPoint}
            onAddCustomRegionSection={(startY, endY) =>
              handleAddManualBounds(`Region (${startY}–${endY}px)`, startY, endY)
            }
            onCustomRegionChange={setCustomDrawnRegion}
            screenshotTargetMode={screenshotTargetMode}
            onChangeScreenshotTargetMode={setScreenshotTargetMode}
            onCaptureScreenshot={handleCaptureScreenshot}
            isCapturingScreenshot={isCapturingScreenshot}
            lastScreenshot={lastScreenshot}
            onClearLastScreenshot={() => setLastScreenshot(null)}
            showingVideoReview={showingVideoReview}
            lastVideo={lastVideo}
            onCloseVideoReview={() => setShowingVideoReview(false)}
            onRegenerateVideo={handleStartRecording}
            onQuickLoadSample={(sampleUrl) => handleLoadUrl(sampleUrl)}
            savedAssets={savedAssets}
            onSelectSavedAsset={handleSelectSavedAsset}
            onDeleteSavedAsset={handleDeleteSavedAsset}
            onStartTour={handleStartTour}
            onOpenBatchModal={() => setBatchModalOpen(true)}
            batchSummaryLabel={batchSummaryLabel}
            previewState={previewState}
            previewSpeed={previewSpeed}
            previewSectionName={previewSectionName}
            previewProgressPct={previewProgressPct}
            onStartOrResumePreview={handleStartOrResumePreview}
            onPausePreview={handlePausePreview}
            onStopPreview={() => handleStopPreview(true)}
            onRestartPreview={handleRestartPreview}
          />

          {/* Desktop Right Sidebar */}
          <div className="hidden lg:flex h-full">
            <RightConfigSidebar
              studioCaptureMode={studioCaptureMode}
              onChangeCaptureMode={handleChangeStudioCaptureMode}
              screenshotTargetMode={screenshotTargetMode}
              onChangeScreenshotTargetMode={setScreenshotTargetMode}
              onCaptureScreenshot={(mode) => {
                if (mode === 'custom' && customDrawnRegion) {
                  handleCaptureScreenshot('custom', customDrawnRegion);
                } else {
                  handleCaptureScreenshot(mode);
                }
              }}
              isCapturingScreenshot={isCapturingScreenshot}
              hasPageLoaded={Boolean(pageMeta)}
              hasCustomRegion={Boolean(customDrawnRegion)}
              liveFrameSrc={activeLiveFrameSrc}
              activeTab={rightTab}
              onChangeTab={setRightTab}
              globalScroll={activeProject.globalScroll}
              onChangeGlobalScroll={(next: GlobalScrollConfig) =>
                updateActiveProject((prev) => ({
                  ...prev,
                  activePresetId: undefined,
                  globalScroll: next,
                }))
              }
              sections={activeProject.sections}
              selectedSectionId={selectedSectionId}
              onSelectSection={(id) => {
                setSelectedSectionId(id);
                const sec = activeProject.sections.find((s) => s.id === id);
                if (sec && pageMeta) {
                  const maxY = Math.max(
                    0,
                    pageMeta.scrollHeight - activeProject.viewport.height
                  );
                  setScrollY(Math.max(0, Math.min(maxY, sec.startY)));
                }
              }}
              onUpdateSectionOverride={handleUpdateSectionOverride}
              onResetSectionOverride={handleResetSectionOverride}
              sequence={activeProject.sequence}
              onChangeSequence={(next: CaptureSequenceItem[]) =>
                updateActiveProject((prev) => ({ ...prev, sequence: next }))
              }
              output={activeProject.output}
              onChangeOutput={(next: OutputConfig) =>
                updateActiveProject((prev) => ({ ...prev, output: next }))
              }
              screenshot={activeProject.screenshot}
              onChangeScreenshot={(next: ScreenshotConfig) =>
                updateActiveProject((prev) => ({ ...prev, screenshot: next }))
              }
              readiness={activeProject.readiness}
              onChangeReadiness={(next: ReadinessConfig) =>
                updateActiveProject((prev) => ({ ...prev, readiness: next }))
              }
              pageScrollHeight={effectiveScrollHeight}
              viewportHeight={activeProject.viewport.height}
              viewportWidth={activeProject.viewport.width}
              activePresetId={activeProject.activePresetId}
              onApplyPreset={handleApplyPreset}
              previewImageUrl={
                studioCaptureMode === 'screenshot'
                  ? engineRef.current!.getPreviewImageUrl(previewCacheKey)
                  : null
              }
              scrollY={scrollY}
              previewState={previewState}
              timelineTimeMs={timelineTimeMs}
              onScrubTimelineTime={handleScrubTimelineTime}
              onToggleTimelinePlay={handleToggleTimelinePlay}
              onResetTimeline={() => handleStopPreview(true)}
              canRecord={canStartRecording}
              isRecording={isJobRunning}
              onStartRecording={handleStartRecording}
            />
          </div>

          {/* Mobile/Tablet Right Drawer */}
          {rightDrawerOpen && (
            <div
              className="lg:hidden fixed inset-x-0 top-0 bottom-14 z-40 flex justify-end"
              role="dialog"
              aria-modal="true"
              aria-label={studioCaptureMode === 'screenshot' ? 'Screenshot Format Drawer' : 'Pace, Frame & Export Drawer'}
            >
              <div
                className="hidden sm:block flex-1 bg-black/30"
                onClick={() => setRightDrawerOpen(false)}
              />
              <div className="w-full sm:w-[360px] h-full bg-[#FFFDF9] shadow-xl flex flex-col overflow-hidden">
                <div className="h-12 shrink-0 px-4 border-b border-[#E6E0D4] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#161412]">
                    {studioCaptureMode === 'screenshot' ? 'Screenshot Options' : 'Pace & Video Frame'}
                  </span>
                  <button
                    type="button"
                    aria-label={studioCaptureMode === 'screenshot' ? 'Close Screenshot Options drawer' : 'Close Pace & Video Frame drawer'}
                    onClick={() => setRightDrawerOpen(false)}
                    className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[#575148] hover:text-[#161412] rounded-md cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <RightConfigSidebar
                    studioCaptureMode={studioCaptureMode}
                    onChangeCaptureMode={handleChangeStudioCaptureMode}
                    screenshotTargetMode={screenshotTargetMode}
                    onChangeScreenshotTargetMode={setScreenshotTargetMode}
                    onCaptureScreenshot={(mode) => {
                      setRightDrawerOpen(false);
                      if (mode === 'custom' && customDrawnRegion) {
                        handleCaptureScreenshot('custom', customDrawnRegion);
                      } else {
                        handleCaptureScreenshot(mode);
                      }
                    }}
                    isCapturingScreenshot={isCapturingScreenshot}
                    hasPageLoaded={Boolean(pageMeta)}
                    hasCustomRegion={Boolean(customDrawnRegion)}
                    liveFrameSrc={activeLiveFrameSrc}
                    activeTab={rightTab}
                    onChangeTab={setRightTab}
                    globalScroll={activeProject.globalScroll}
                    onChangeGlobalScroll={(next: GlobalScrollConfig) =>
                      updateActiveProject((prev) => ({
                        ...prev,
                        activePresetId: undefined,
                        globalScroll: next,
                      }))
                    }
                    sections={activeProject.sections}
                    selectedSectionId={selectedSectionId}
                    onSelectSection={(id) => setSelectedSectionId(id)}
                    onUpdateSectionOverride={handleUpdateSectionOverride}
                    onResetSectionOverride={handleResetSectionOverride}
                    sequence={activeProject.sequence}
                    onChangeSequence={(next: CaptureSequenceItem[]) =>
                      updateActiveProject((prev) => ({ ...prev, sequence: next }))
                    }
                    output={activeProject.output}
                    onChangeOutput={(next: OutputConfig) =>
                      updateActiveProject((prev) => ({ ...prev, output: next }))
                    }
                    screenshot={activeProject.screenshot}
                    onChangeScreenshot={(next: ScreenshotConfig) =>
                      updateActiveProject((prev) => ({ ...prev, screenshot: next }))
                    }
                    readiness={activeProject.readiness}
                    onChangeReadiness={(next: ReadinessConfig) =>
                      updateActiveProject((prev) => ({ ...prev, readiness: next }))
                    }
                    pageScrollHeight={effectiveScrollHeight}
                    viewportHeight={activeProject.viewport.height}
                    viewportWidth={activeProject.viewport.width}
                    activePresetId={activeProject.activePresetId}
                    onApplyPreset={handleApplyPreset}
                    previewImageUrl={
                      studioCaptureMode === 'screenshot'
                        ? engineRef.current!.getPreviewImageUrl(previewCacheKey)
                        : null
                    }
                    scrollY={scrollY}
                    previewState={previewState}
                    timelineTimeMs={timelineTimeMs}
                    onScrubTimelineTime={handleScrubTimelineTime}
                    onToggleTimelinePlay={handleToggleTimelinePlay}
                    onResetTimeline={() => handleStopPreview(true)}
                    canRecord={canStartRecording}
                    isRecording={isJobRunning}
                    onStartRecording={() => {
                      setRightDrawerOpen(false);
                      handleStartRecording();
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {nav === 'projects' && (
        <ProjectsView
          projects={projects}
          activeProjectId={activeProject.id}
          onOpenProject={handleOpenProject}
          onCreateProject={handleCreateProject}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onRenameProject={handleRenameProjectById}
          onOpenBatchModal={() => setBatchModalOpen(true)}
          batchSummaryLabel={batchSummaryLabel}
        />
      )}

      {nav === 'settings' && (
        <SettingsView
          defaults={studioDefaults}
          engineStatus={engineStatus}
          onCleanupTemporaryOutputs={() => engineRef.current!.cleanupTemporaryOutputs()}
          onSaveDefaults={(next) => {
            setStudioDefaults(next);
            saveStudioDefaults(next);
          }}
          onStartTour={handleStartTour}
        />
      )}

      {/* Tablet & Mobile Bottom Thumb Navigation (< lg) */}
      {nav === 'capture' ? (
        <nav
          aria-label="Workspace panels"
          className="lg:hidden relative z-50 h-14 shrink-0 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E6E0D4] px-2 pb-[env(safe-area-inset-bottom)] grid grid-cols-3 gap-1.5 items-center"
        >
          <button
            type="button"
            data-tour="mobile-structure-tab"
            aria-pressed={leftDrawerOpen}
            onClick={() => {
              setRightDrawerOpen(false);
              setLeftDrawerOpen((open) => !open);
            }}
            className={`min-h-[44px] px-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              leftDrawerOpen
                ? 'bg-[#161412] text-white font-semibold'
                : 'text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] font-medium'
            }`}
          >
            <Layers className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span className="text-[11px] sm:text-xs leading-none">
              Website
              {pageMeta && activeProject.sections.length > 0 && (
                <span className="ml-1 font-mono text-[10px] opacity-80 tabular-nums">
                  ({activeProject.sections.filter((s) => s.included).length})
                </span>
              )}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={!leftDrawerOpen && !rightDrawerOpen}
            onClick={() => {
              setLeftDrawerOpen(false);
              setRightDrawerOpen(false);
            }}
            className={`min-h-[44px] px-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              !leftDrawerOpen && !rightDrawerOpen
                ? 'bg-[#161412] text-white font-semibold'
                : 'text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] font-medium'
            }`}
          >
            <Monitor className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span className="text-[11px] sm:text-xs leading-none">Preview</span>
          </button>

          <button
            type="button"
            data-tour="mobile-configure-tab"
            aria-pressed={rightDrawerOpen}
            onClick={() => {
              setLeftDrawerOpen(false);
              setRightDrawerOpen((open) => !open);
            }}
            className={`min-h-[44px] px-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              rightDrawerOpen
                ? 'bg-[#161412] text-white font-semibold'
                : 'text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] font-medium'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden text-[11px] leading-none">
              {studioCaptureMode === 'screenshot' ? 'Shot Style' : 'Pace & Frame'}
            </span>
            <span className="hidden sm:inline text-xs leading-none">
              {studioCaptureMode === 'screenshot' ? 'Shot & Format' : 'Style & Record'}
            </span>
          </button>
        </nav>
      ) : (
        <nav
          aria-label="Studio destinations"
          className="lg:hidden relative z-50 h-14 shrink-0 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E6E0D4] px-2 pb-[env(safe-area-inset-bottom)] grid grid-cols-3 gap-1.5 items-center"
        >
          <button
            type="button"
            onClick={() => setNav('capture')}
            className="min-h-[44px] px-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-md text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] font-medium whitespace-nowrap cursor-pointer"
          >
            <Monitor className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span className="text-[11px] sm:text-xs leading-none">Studio</span>
          </button>
          <button
            type="button"
            aria-current={nav === 'projects' ? 'page' : undefined}
            onClick={() => setNav('projects')}
            className={`min-h-[44px] px-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              nav === 'projects'
                ? 'bg-[#161412] text-white font-semibold'
                : 'text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] font-medium'
            }`}
          >
            <FolderOpen className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span className="text-[11px] sm:text-xs leading-none">Saved Videos</span>
          </button>
          <button
            type="button"
            aria-current={nav === 'settings' ? 'page' : undefined}
            onClick={() => setNav('settings')}
            className={`min-h-[44px] px-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              nav === 'settings'
                ? 'bg-[#161412] text-white font-semibold'
                : 'text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] font-medium'
            }`}
          >
            <Settings className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span className="text-[11px] sm:text-xs leading-none">Preferences</span>
          </button>
        </nav>
      )}

      {showJobModal && activeJob && (
        <RecordingOverlay
          job={activeJob}
          onPause={() => handleJobControl('pause')}
          onResume={() => handleJobControl('resume')}
          onStopAndSave={() => handleJobControl('stop')}
          onCancel={() => handleJobControl('cancel')}
          onRestart={handleRestartRecording}
          onDismiss={() => setShowJobModal(false)}
          onOpenReview={() => {
            setShowJobModal(false);
            setShowingVideoReview(true);
          }}
        />
      )}

      <BatchImportModal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        queue={batchQueue}
        isRunning={batchRunning}
        stopAfterCurrent={batchStopAfterCurrent}
        strategy={batchStrategy}
        onChangeStrategy={setBatchStrategy}
        onAddUrls={handleAddBatchUrls}
        onRemoveItem={handleRemoveBatchItem}
        onMoveItem={handleMoveBatchItem}
        onRetryItem={handleRetryBatchItem}
        onClearFinished={handleClearFinishedBatchItems}
        onStartQueue={handleStartBatchQueue}
        onStopAfterCurrent={handleStopBatchAfterCurrent}
        onCancelCurrentAndStop={handleCancelBatchAndStop}
        onOpenProjectById={(projectId) => {
          const found = projects.find((p) => p.id === projectId);
          if (found) handleOpenProject(found);
        }}
        canRecord={engineStatus.capabilities.canRecordVideo}
        activeDefaultsSummary={`${activeProject.viewport.width}×${activeProject.viewport.height} · ${activeProject.globalScroll.speedPxPerSec}px/s · ${activeProject.output.fps}fps`}
        projects={projects}
      />

      <OnboardingTour
        open={tourOpen && viewMode === 'studio' && nav === 'capture' && !showJobModal && !lastScreenshot && !batchModalOpen}
        onClose={handleCloseTour}
      />
    </div>
  );
}
