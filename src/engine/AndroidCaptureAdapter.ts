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
import {
  SCROLLSTUDIO_ANDROID_BRIDGE_VERSION,
  detectAndroidNativeBridge,
  type AndroidBridgeMethod,
  type AndroidBridgeRequestEnvelope,
  type AndroidInboundMessage,
  type AndroidNativeTransport,
} from './androidBridgeContract';

const DEFAULT_ANDROID_CAPABILITIES: EngineCapabilities = {
  canLoadRemoteWebsite: true,
  canInspectCrossOriginDom: true,
  canDetectSections: true,
  canControlScroll: true,
  canPreviewLiveWebView: true,
  canCaptureScreenshot: true,
  canRecordVideo: true,
  canExportMp4Locally: true,
  supportsPauseResume: true,
  supportsServerCleanup: false,
};

const UNAVAILABLE_CAPABILITIES: EngineCapabilities = {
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

const BRIDGE_MISSING_MESSAGE =
  'Native Android capture bridge is unavailable in this environment. Open ScrollStudio inside the Android application shell to enable native WebView rendering and MediaProjection recording.';

interface PendingRequest {
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class AndroidCaptureAdapter implements CaptureEngine {
  readonly kind: EngineAdapterKind = 'android-native';

  private transport: AndroidNativeTransport | null = null;
  private connectionState: EngineStatus['connectionState'] = 'disconnected';
  private capabilities: EngineCapabilities = UNAVAILABLE_CAPABILITIES;
  private unavailableReason: string | null = BRIDGE_MISSING_MESSAGE;
  private pageMeta: LoadedPageMetadata | null = null;
  private previewImageDataUrl: string | null = null;
  private scrollY = 0;
  private activeJob: RecordingJobProgress | null = null;
  private lastExport: GeneratedVideoOutput | null = null;
  private pending = new Map<string, PendingRequest>();
  private listeners = new Set<(event: CaptureEngineEvent) => void>();

  static isAvailable(): boolean {
    return detectAndroidNativeBridge() !== null;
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
    const available =
      this.transport !== null && this.connectionState === 'ready';
    return {
      adapter: this.kind,
      label: available
        ? 'Android Native Engine (WebView + MediaProjection)'
        : 'Android Bridge Unavailable',
      connectionState: this.connectionState,
      available,
      unavailableReason: this.unavailableReason,
      capabilities: available ? this.capabilities : UNAVAILABLE_CAPABILITIES,
      hasActiveSession: Boolean(this.pageMeta),
      activeJobStatus: this.activeJob?.status ?? null,
    };
  }

  private handleInboundMessage = (raw: string | AndroidInboundMessage) => {
    let parsed: AndroidInboundMessage;
    try {
      parsed =
        typeof raw === 'string' ? (JSON.parse(raw) as AndroidInboundMessage) : raw;
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;

    if (parsed.type === 'response') {
      const pending = this.pending.get(parsed.requestId);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(parsed.requestId);

      if (parsed.ok) {
        pending.resolve(parsed.data);
      } else {
        const code = parsed.error?.code || 'UNKNOWN_ERROR';
        const msg = parsed.error?.message || 'Android bridge operation failed.';
        const recoverable = parsed.error?.recoverable ?? true;
        pending.reject(new CaptureEngineError(code, msg, recoverable));
      }
      return;
    }

    if (parsed.type === 'event') {
      switch (parsed.event) {
        case 'scrollPositionChanged': {
          const payload = parsed.payload as { scrollY?: number } | null;
          if (payload && typeof payload.scrollY === 'number') {
            this.scrollY = payload.scrollY;
            this.emit({ type: 'scrollPositionChanged', scrollY: payload.scrollY });
          }
          break;
        }
        case 'previewFrameUpdated': {
          const payload = parsed.payload as { imageUrl?: string } | null;
          if (payload?.imageUrl) {
            this.previewImageDataUrl = payload.imageUrl;
            this.emitStatus();
          }
          break;
        }
        case 'recordingProgress': {
          const progress = parsed.payload as RecordingJobProgress;
          this.activeJob = progress;
          this.emit({ type: 'recordingProgress', progress });
          this.emitStatus();
          break;
        }
        case 'recordingCompleted': {
          const output = parsed.payload as GeneratedVideoOutput;
          this.lastExport = output;
          this.emit({ type: 'exportReady', output });
          this.emitStatus();
          break;
        }
        case 'engineError': {
          const errPayload = parsed.payload as {
            code?: CaptureEngineError['code'];
            message?: string;
            recoverable?: boolean;
          } | null;
          const error = new CaptureEngineError(
            errPayload?.code || 'UNKNOWN_ERROR',
            errPayload?.message || 'Native Android capture error.',
            errPayload?.recoverable ?? true
          );
          this.emit({ type: 'error', error });
          break;
        }
      }
    }
  };

  private invoke<TData>(
    method: AndroidBridgeMethod,
    params: unknown,
    timeoutMs = 20000,
    signal?: AbortSignal
  ): Promise<TData> {
    const transport = this.transport;
    if (!transport) {
      return Promise.reject(
        new CaptureEngineError('BRIDGE_UNAVAILABLE', BRIDGE_MISSING_MESSAGE, true)
      );
    }

    if (signal?.aborted) {
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }

    const requestId = `req_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const envelope: AndroidBridgeRequestEnvelope = {
      type: 'request',
      bridgeVersion: SCROLLSTUDIO_ANDROID_BRIDGE_VERSION,
      requestId,
      method,
      params,
    };

    return new Promise<TData>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(
          new CaptureEngineError(
            'TIMEOUT',
            `Android native call "${method}" timed out after ${timeoutMs}ms.`,
            true
          )
        );
      }, timeoutMs);

      const onAbort = () => {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(new DOMException('Aborted', 'AbortError'));
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      this.pending.set(requestId, {
        resolve: (data) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(data as TData);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
        timer,
      });

      try {
        transport.postMessage(JSON.stringify(envelope));
      } catch (err) {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.pending.delete(requestId);
        reject(
          new CaptureEngineError(
            'BRIDGE_UNAVAILABLE',
            err instanceof Error
              ? err.message
              : 'Failed to post message to Android bridge.',
            true
          )
        );
      }
    });
  }

  async connect(): Promise<EngineStatus> {
    this.connectionState = 'connecting';
    this.emitStatus();

    const detected = detectAndroidNativeBridge();
    if (!detected) {
      this.transport = null;
      this.connectionState = 'unavailable';
      this.unavailableReason = BRIDGE_MISSING_MESSAGE;
      this.capabilities = UNAVAILABLE_CAPABILITIES;
      this.emitStatus();
      return this.getStatus();
    }

    this.transport = detected;
    window.__scrollStudioNativeReceive = this.handleInboundMessage;

    try {
      const handshake = await this.invoke<{
        capabilities?: Partial<EngineCapabilities>;
      }>('engine.connect', {
        bridgeVersion: SCROLLSTUDIO_ANDROID_BRIDGE_VERSION,
      }, 6000);

      this.capabilities = {
        ...DEFAULT_ANDROID_CAPABILITIES,
        ...(detected.capabilities || {}),
        ...(handshake?.capabilities || {}),
      };
      this.connectionState = 'ready';
      this.unavailableReason = null;
    } catch (err) {
      this.connectionState = 'error';
      this.unavailableReason =
        err instanceof Error ? err.message : 'Android bridge handshake failed.';
      this.capabilities = UNAVAILABLE_CAPABILITIES;
    }

    this.emitStatus();
    return this.getStatus();
  }

  async disconnect(): Promise<void> {
    for (const [id, req] of this.pending.entries()) {
      clearTimeout(req.timer);
      req.reject(
        new CaptureEngineError('BRIDGE_UNAVAILABLE', 'Engine disconnected.', true)
      );
      this.pending.delete(id);
    }

    if (this.transport) {
      try {
        await this.invoke('engine.disconnect', {}, 3000);
      } catch {
        // ignore disconnect error
      }
    }

    if (window.__scrollStudioNativeReceive === this.handleInboundMessage) {
      delete window.__scrollStudioNativeReceive;
    }

    this.transport = null;
    this.pageMeta = null;
    this.previewImageDataUrl = null;
    this.scrollY = 0;
    this.connectionState = 'disconnected';
    this.emitStatus();
  }

  async loadWebsite(
    url: string,
    options: LoadWebsiteOptions,
    signal?: AbortSignal
  ): Promise<LoadWebsiteResult> {
    const res = await this.invoke<
      LoadWebsiteResult & { previewImageUrl?: string | null }
    >(
      'site.load',
      {
        url,
        viewport: options.viewport,
        readiness: options.readiness,
      },
      Math.max(30000, options.readiness.maxTimeoutMs + 10000),
      signal
    );
    this.pageMeta = res.metadata;
    this.previewImageDataUrl = res.previewImageUrl ?? null;
    this.scrollY = 0;
    this.emitStatus();
    return { metadata: res.metadata, sections: res.sections };
  }

  async reloadWebsite(readiness?: ReadinessConfig): Promise<LoadWebsiteResult> {
    const res = await this.invoke<
      LoadWebsiteResult & { previewImageUrl?: string | null }
    >('site.reload', { readiness }, 30000);
    this.pageMeta = res.metadata;
    if (res.previewImageUrl !== undefined) {
      this.previewImageDataUrl = res.previewImageUrl;
    }
    this.scrollY = 0;
    this.emitStatus();
    return { metadata: res.metadata, sections: res.sections };
  }

  async updateViewport(viewport: ViewportConfig): Promise<LoadWebsiteResult> {
    const res = await this.invoke<
      LoadWebsiteResult & { previewImageUrl?: string | null }
    >('site.updateViewport', { viewport }, 20000);
    this.pageMeta = res.metadata;
    if (res.previewImageUrl !== undefined) {
      this.previewImageDataUrl = res.previewImageUrl;
    }
    this.scrollY = 0;
    this.emitStatus();
    return { metadata: res.metadata, sections: res.sections };
  }

  async inspectWebsite(options: InspectWebsiteOptions): Promise<InspectWebsiteResult> {
    return this.invoke<InspectWebsiteResult>(
      'site.inspect',
      {
        ...options,
        scrollY: options.scrollY ?? this.scrollY,
      },
      10000
    );
  }

  async detectSections(): Promise<DetectedSection[]> {
    const res = await this.invoke<{ sections: DetectedSection[] }>(
      'site.detectSections',
      {},
      15000
    );
    return res.sections || [];
  }

  getPageMetadata(): LoadedPageMetadata | null {
    return this.pageMeta;
  }

  getPreviewImageUrl(_cacheKey: number): string | null {
    return this.previewImageDataUrl;
  }

  getLiveFrameUrl(_scrollY: number, _revision?: number): string | null {
    return null;
  }

  async rewindPreview(): Promise<{ reloaded: boolean; scrollY: number }> {
    await this.scrollTo(0, { behavior: 'instant' });
    return { reloaded: false, scrollY: 0 };
  }

  async getScrollPosition(): Promise<number> {
    const res = await this.invoke<{ scrollY: number }>('site.getScrollPosition', {}, 5000);
    this.scrollY = res.scrollY ?? this.scrollY;
    return this.scrollY;
  }

  async scrollTo(position: number, options?: ScrollToOptions): Promise<number> {
    const res = await this.invoke<{ scrollY: number }>(
      'site.scrollTo',
      {
        position,
        behavior: options?.behavior ?? 'instant',
      },
      5000
    );
    this.scrollY = res.scrollY ?? position;
    this.emit({ type: 'scrollPositionChanged', scrollY: this.scrollY });
    return this.scrollY;
  }

  async previewSequence(configuration: PortableCaptureConfig): Promise<void> {
    await this.invoke<void>('sequence.preview', { configuration }, 15000);
  }

  async startRecording(
    configuration: PortableCaptureConfig
  ): Promise<RecordingJobProgress> {
    const initial = await this.invoke<RecordingJobProgress>(
      'recording.start',
      { configuration },
      25000
    );
    this.activeJob = initial;
    this.emit({ type: 'recordingProgress', progress: initial });
    this.emitStatus();
    return initial;
  }

  async pauseRecording(): Promise<RecordingJobProgress | null> {
    const res = await this.invoke<RecordingJobProgress | null>('recording.pause', {}, 5000);
    if (res) {
      this.activeJob = res;
      this.emit({ type: 'recordingProgress', progress: res });
      this.emitStatus();
    }
    return res;
  }

  async resumeRecording(): Promise<RecordingJobProgress | null> {
    const res = await this.invoke<RecordingJobProgress | null>('recording.resume', {}, 5000);
    if (res) {
      this.activeJob = res;
      this.emit({ type: 'recordingProgress', progress: res });
      this.emitStatus();
    }
    return res;
  }

  async stopRecording(): Promise<RecordingJobProgress | null> {
    const res = await this.invoke<RecordingJobProgress | null>('recording.stop', {}, 20000);
    if (res) {
      this.activeJob = res;
      this.emit({ type: 'recordingProgress', progress: res });
      this.emitStatus();
    }
    return res;
  }

  async cancelRecording(): Promise<RecordingJobProgress | null> {
    const res = await this.invoke<RecordingJobProgress | null>('recording.cancel', {}, 10000);
    if (res) {
      this.activeJob = res;
      this.emit({ type: 'recordingProgress', progress: res });
      this.emitStatus();
    }
    return res;
  }

  async captureScreenshot(
    configuration: ScreenshotCaptureRequest
  ): Promise<GeneratedScreenshotOutput> {
    return this.invoke<GeneratedScreenshotOutput>(
      'screenshot.capture',
      {
        ...configuration,
        scrollY: configuration.scrollY ?? this.scrollY,
      },
      25000
    );
  }

  async getRecordingProgress(): Promise<RecordingJobProgress | null> {
    const res = await this.invoke<RecordingJobProgress | null>(
      'recording.getProgress',
      {},
      5000
    );
    this.activeJob = res;
    return res;
  }

  async getExportResult(): Promise<GeneratedVideoOutput | null> {
    const res = await this.invoke<GeneratedVideoOutput | null>(
      'recording.getExportResult',
      {},
      5000
    );
    if (res) {
      this.lastExport = res;
    }
    return this.lastExport;
  }

  async cleanupTemporaryOutputs(): Promise<{ removed: number }> {
    if (!this.transport) return { removed: 0 };
    return this.invoke<{ removed: number }>('storage.cleanup', {}, 8000);
  }

  subscribe(listener: (event: CaptureEngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
