import {
  apiCaptureScreenshot,
  apiCleanupServerOutputs,
  apiControlJob,
  apiHoverElement,
  apiLoadWebsite,
  apiPickElement,
  apiRefreshSections,
  apiReloadWebsite,
  apiRewindSession,
  apiStartRecordingJob,
  apiUpdateViewport,
  subscribeToJobProgress,
} from '../lib/apiClient';
import type {
  DetectedSection,
  GeneratedScreenshotOutput,
  GeneratedVideoOutput,
  LoadedPageMetadata,
  PortableCaptureConfig,
  ReadinessConfig,
  RecordingJobProgress,
  ViewportConfig,
} from '../types/scrollstudio';
import {
  CaptureEngineError,
  type CaptureEngine,
  type CaptureEngineEvent,
  type EngineAdapterKind,
  type EngineCapabilities,
  type EngineStatus,
  type InspectWebsiteOptions,
  type InspectWebsiteResult,
  type LoadWebsiteOptions,
  type LoadWebsiteResult,
  type ScreenshotCaptureRequest,
  type ScrollToOptions,
} from './CaptureEngine';

const SERVER_CAPABILITIES: EngineCapabilities = {
  canLoadRemoteWebsite: true,
  canInspectCrossOriginDom: true,
  canDetectSections: true,
  canControlScroll: true,
  canPreviewLiveWebView: false,
  canCaptureScreenshot: true,
  canRecordVideo: true,
  canExportMp4Locally: true,
  supportsPauseResume: true,
  supportsServerCleanup: true,
};

const RESTRICTED_CAPABILITIES: EngineCapabilities = {
  canLoadRemoteWebsite: false,
  canInspectCrossOriginDom: false,
  canDetectSections: false,
  canControlScroll: false,
  canPreviewLiveWebView: false,
  canCaptureScreenshot: false,
  canRecordVideo: false,
  canExportMp4Locally: false,
  supportsPauseResume: false,
  supportsServerCleanup: false,
};

const RESTRICTED_MESSAGE =
  'Cross-origin website capture and MP4 recording are restricted in standalone browsers. Use the ScrollStudio Android app (native WebView + MediaProjection) or connect to the local ScrollStudio Node + Playwright server.';

export class BrowserCaptureAdapter implements CaptureEngine {
  private serverAvailable = false;
  private connectionState: EngineStatus['connectionState'] = 'disconnected';
  private unavailableReason: string | null = null;
  private pageMeta: LoadedPageMetadata | null = null;
  private sections: DetectedSection[] = [];
  private scrollY = 0;
  private activeJob: RecordingJobProgress | null = null;
  private lastExport: GeneratedVideoOutput | null = null;
  private sseUnsub: (() => void) | null = null;
  private listeners = new Set<(event: CaptureEngineEvent) => void>();

  get kind(): EngineAdapterKind {
    return this.serverAvailable ? 'browser-server' : 'browser-restricted';
  }

  private emit(event: CaptureEngineEvent) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  private emitStatus() {
    this.emit({ type: 'statusChanged', status: this.getStatus() });
  }

  getStatus(): EngineStatus {
    return {
      adapter: this.kind,
      label: this.serverAvailable
        ? 'Local Studio Server (Chromium + FFmpeg)'
        : 'Browser Mode (Capture Restricted)',
      connectionState: this.connectionState,
      available: this.serverAvailable,
      unavailableReason: this.unavailableReason,
      capabilities: this.serverAvailable ? SERVER_CAPABILITIES : RESTRICTED_CAPABILITIES,
      hasActiveSession: Boolean(this.pageMeta),
      activeJobStatus: this.activeJob?.status ?? null,
    };
  }

  async connect(): Promise<EngineStatus> {
    this.connectionState = 'connecting';
    this.emitStatus();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          service?: string;
        } | null;
        if (data?.ok && data.service === 'ScrollStudio') {
          this.serverAvailable = true;
          this.connectionState = 'ready';
          this.unavailableReason = null;
          this.emitStatus();
          return this.getStatus();
        }
      }
      this.serverAvailable = false;
      this.connectionState = 'unavailable';
      this.unavailableReason = RESTRICTED_MESSAGE;
    } catch {
      this.serverAvailable = false;
      this.connectionState = 'unavailable';
      this.unavailableReason = RESTRICTED_MESSAGE;
    } finally {
      clearTimeout(timer);
    }

    this.emitStatus();
    return this.getStatus();
  }

  async disconnect(): Promise<void> {
    this.sseUnsub?.();
    this.sseUnsub = null;
    if (this.pageMeta?.sessionId && this.serverAvailable) {
      fetch(`/api/sessions/${encodeURIComponent(this.pageMeta.sessionId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
    this.pageMeta = null;
    this.sections = [];
    this.scrollY = 0;
    this.connectionState = 'disconnected';
    this.emitStatus();
  }

  private assertServerAvailable(operationLabel: string) {
    if (!this.serverAvailable) {
      throw new CaptureEngineError(
        'UNSUPPORTED_OPERATION',
        `${operationLabel} is not available in a standalone browser. ${RESTRICTED_MESSAGE}`,
        true
      );
    }
  }

  async loadWebsite(
    url: string,
    options: LoadWebsiteOptions,
    signal?: AbortSignal
  ): Promise<LoadWebsiteResult> {
    this.assertServerAvailable('Loading and inspecting remote websites');
    const result = await apiLoadWebsite(
      {
        url,
        viewport: options.viewport,
        readiness: options.readiness,
        previousSessionId: options.previousSessionId ?? this.pageMeta?.sessionId,
      },
      signal
    );
    this.pageMeta = result.metadata;
    this.sections = result.sections;
    this.scrollY = 0;
    this.emitStatus();
    return result;
  }

  async reloadWebsite(readiness?: ReadinessConfig): Promise<LoadWebsiteResult> {
    this.assertServerAvailable('Reloading remote websites');
    if (!this.pageMeta) {
      throw new CaptureEngineError('SESSION_EXPIRED', 'No active website session to reload.');
    }
    const result = await apiReloadWebsite(this.pageMeta.sessionId, readiness);
    this.pageMeta = result.metadata;
    this.sections = result.sections;
    this.scrollY = 0;
    this.emitStatus();
    return result;
  }

  async updateViewport(viewport: ViewportConfig): Promise<LoadWebsiteResult> {
    this.assertServerAvailable('Updating browser viewport');
    if (!this.pageMeta) {
      throw new CaptureEngineError('SESSION_EXPIRED', 'Load a website before changing viewport.');
    }
    const result = await apiUpdateViewport(this.pageMeta.sessionId, viewport);
    this.pageMeta = result.metadata;
    this.sections = result.sections;
    this.scrollY = 0;
    this.emitStatus();
    return result;
  }

  async inspectWebsite(options: InspectWebsiteOptions): Promise<InspectWebsiteResult> {
    this.assertServerAvailable('DOM inspection');
    if (!this.pageMeta) {
      throw new CaptureEngineError('SESSION_EXPIRED', 'Load a website before inspecting elements.');
    }

    if (options.action === 'refresh') {
      const res = await apiRefreshSections(this.pageMeta.sessionId);
      this.sections = res.sections;
      return { sections: res.sections };
    }

    if (options.action === 'hover-element') {
      const rect = await apiHoverElement(
        this.pageMeta.sessionId,
        options.x ?? 0,
        options.y ?? 0,
        options.scrollY ?? this.scrollY
      );
      return { hoveredRect: rect };
    }

    const res = await apiPickElement(
      this.pageMeta.sessionId,
      options.x ?? 0,
      options.y ?? 0,
      options.scrollY ?? this.scrollY
    );
    return { pickedSection: res.section };
  }

  async detectSections(): Promise<DetectedSection[]> {
    this.assertServerAvailable('Section detection');
    if (!this.pageMeta) {
      throw new CaptureEngineError('SESSION_EXPIRED', 'Load a website before detecting sections.');
    }
    const res = await apiRefreshSections(this.pageMeta.sessionId);
    this.sections = res.sections;
    return res.sections;
  }

  getPageMetadata(): LoadedPageMetadata | null {
    return this.pageMeta;
  }

  getPreviewImageUrl(cacheKey: number): string | null {
    if (!this.serverAvailable || !this.pageMeta) return null;
    return `/api/sessions/${encodeURIComponent(this.pageMeta.sessionId)}/preview-strip?k=${cacheKey}`;
  }

  getLiveFrameUrl(scrollY: number, revision = 1): string | null {
    if (!this.serverAvailable || !this.pageMeta) return null;
    const clampedY = Math.max(0, Math.round(scrollY));
    return `/api/sessions/${encodeURIComponent(this.pageMeta.sessionId)}/frame?scrollY=${clampedY}&v=${revision}`;
  }

  async rewindPreview(forceFreshReload = false): Promise<{ reloaded: boolean; scrollY: number }> {
    if (!this.serverAvailable || !this.pageMeta) {
      return { reloaded: false, scrollY: 0 };
    }
    const res = await apiRewindSession(this.pageMeta.sessionId, forceFreshReload);
    this.scrollY = res.scrollY;
    return res;
  }

  async getScrollPosition(): Promise<number> {
    return this.scrollY;
  }

  async scrollTo(position: number, _options?: ScrollToOptions): Promise<number> {
    const maxY = this.pageMeta
      ? Math.max(0, this.pageMeta.scrollHeight - this.pageMeta.viewportHeight)
      : position;
    const clamped = Math.max(0, Math.min(maxY, Math.round(position)));
    this.scrollY = clamped;
    this.emit({ type: 'scrollPositionChanged', scrollY: clamped });
    return clamped;
  }

  async previewSequence(_configuration: PortableCaptureConfig): Promise<void> {
    // Client-side preview stage plays locally via requestAnimationFrame in CenterWorkspace
    return Promise.resolve();
  }

  async startRecording(configuration: PortableCaptureConfig): Promise<RecordingJobProgress> {
    this.assertServerAvailable('Video recording');
    if (!configuration.url.trim()) {
      throw new CaptureEngineError('INVALID_URL', 'Load a website URL before recording.');
    }

    this.sseUnsub?.();
    const initialJob = await apiStartRecordingJob({
      url: configuration.url,
      viewport: configuration.viewport,
      readiness: configuration.readiness,
      globalScroll: configuration.globalScroll,
      sequence: configuration.sequence,
      output: configuration.output,
    });

    this.activeJob = initialJob;
    this.emitStatus();
    this.emit({ type: 'recordingProgress', progress: initialJob });

    this.sseUnsub = subscribeToJobProgress(
      initialJob.jobId,
      (updated) => {
        this.activeJob = updated;
        this.emit({ type: 'recordingProgress', progress: updated });
        if (updated.status === 'completed' && updated.output) {
          this.lastExport = updated.output;
          this.emit({ type: 'exportReady', output: updated.output });
          this.emitStatus();
        } else if (
          updated.status === 'failed' ||
          updated.status === 'cancelled'
        ) {
          this.emitStatus();
        }
      },
      (errMsg) => {
        this.emit({
          type: 'error',
          error: new CaptureEngineError('RECORDING_FAILED', errMsg, true),
        });
      }
    );

    return initialJob;
  }

  async pauseRecording(): Promise<RecordingJobProgress | null> {
    if (!this.activeJob || !this.serverAvailable) return null;
    const updated = await apiControlJob(this.activeJob.jobId, 'pause');
    this.activeJob = updated;
    this.emit({ type: 'recordingProgress', progress: updated });
    this.emitStatus();
    return updated;
  }

  async resumeRecording(): Promise<RecordingJobProgress | null> {
    if (!this.activeJob || !this.serverAvailable) return null;
    const updated = await apiControlJob(this.activeJob.jobId, 'resume');
    this.activeJob = updated;
    this.emit({ type: 'recordingProgress', progress: updated });
    this.emitStatus();
    return updated;
  }

  async stopRecording(): Promise<RecordingJobProgress | null> {
    if (!this.activeJob || !this.serverAvailable) return null;
    const updated = await apiControlJob(this.activeJob.jobId, 'stop');
    this.activeJob = updated;
    this.emit({ type: 'recordingProgress', progress: updated });
    this.emitStatus();
    return updated;
  }

  async cancelRecording(): Promise<RecordingJobProgress | null> {
    if (!this.activeJob || !this.serverAvailable) return null;
    const updated = await apiControlJob(this.activeJob.jobId, 'cancel');
    this.activeJob = updated;
    this.emit({ type: 'recordingProgress', progress: updated });
    this.emitStatus();
    return updated;
  }

  async captureScreenshot(
    configuration: ScreenshotCaptureRequest
  ): Promise<GeneratedScreenshotOutput> {
    this.assertServerAvailable('Screenshot capture');
    if (!this.pageMeta) {
      throw new CaptureEngineError('SESSION_EXPIRED', 'Load a website before taking a screenshot.');
    }
    return apiCaptureScreenshot({
      sessionId: this.pageMeta.sessionId,
      mode: configuration.mode,
      config: configuration.config,
      scrollY: configuration.scrollY ?? this.scrollY,
      section: configuration.section,
      customRegion: configuration.customRegion,
    });
  }

  async getRecordingProgress(): Promise<RecordingJobProgress | null> {
    if (!this.activeJob) return null;
    if (!this.serverAvailable) return this.activeJob;
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(this.activeJob.jobId)}`);
      if (res.ok) {
        const latest = (await res.json()) as RecordingJobProgress;
        this.activeJob = latest;
        return latest;
      }
    } catch {
      // fall back to cached job state
    }
    return this.activeJob;
  }

  async getExportResult(): Promise<GeneratedVideoOutput | null> {
    return this.lastExport;
  }

  async cleanupTemporaryOutputs(): Promise<{ removed: number }> {
    if (!this.serverAvailable) return { removed: 0 };
    return apiCleanupServerOutputs();
  }

  subscribe(listener: (event: CaptureEngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
