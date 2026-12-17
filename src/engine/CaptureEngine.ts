import type { HoveredElementRect } from '../lib/apiClient';
import type {
  DetectedSection,
  GeneratedScreenshotOutput,
  GeneratedVideoOutput,
  LoadedPageMetadata,
  PortableCaptureConfig,
  ReadinessConfig,
  RecordingJobProgress,
  ScreenshotConfig,
  ViewportConfig,
} from '../types/scrollstudio';

export type EngineAdapterKind = 'android-native' | 'browser-server' | 'browser-restricted';

export type EngineConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'ready'
  | 'unavailable'
  | 'error';

export type CaptureEngineErrorCode =
  | 'BRIDGE_UNAVAILABLE'
  | 'SERVER_UNAVAILABLE'
  | 'UNSUPPORTED_OPERATION'
  | 'INVALID_URL'
  | 'PAGE_LOAD_FAILED'
  | 'SESSION_EXPIRED'
  | 'PROJECTION_PERMISSION_DENIED'
  | 'PROJECTION_CANCELLED'
  | 'RECORDING_FAILED'
  | 'ENCODING_FAILED'
  | 'SCREENSHOT_FAILED'
  | 'TIMEOUT'
  | 'UNKNOWN_ERROR';

export class CaptureEngineError extends Error {
  readonly code: CaptureEngineErrorCode;
  readonly recoverable: boolean;

  constructor(
    code: CaptureEngineErrorCode,
    message: string,
    recoverable = true
  ) {
    super(message);
    this.name = 'CaptureEngineError';
    this.code = code;
    this.recoverable = recoverable;
  }
}

export interface EngineCapabilities {
  canLoadRemoteWebsite: boolean;
  canInspectCrossOriginDom: boolean;
  canDetectSections: boolean;
  canControlScroll: boolean;
  canPreviewLiveWebView: boolean;
  canCaptureScreenshot: boolean;
  canRecordVideo: boolean;
  canExportMp4Locally: boolean;
  supportsPauseResume: boolean;
  supportsServerCleanup: boolean;
}

export interface EngineStatus {
  adapter: EngineAdapterKind;
  label: string;
  connectionState: EngineConnectionState;
  available: boolean;
  unavailableReason: string | null;
  capabilities: EngineCapabilities;
  hasActiveSession: boolean;
  activeJobStatus: RecordingJobProgress['status'] | null;
}

export interface LoadWebsiteOptions {
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  previousSessionId?: string;
}

export interface LoadWebsiteResult {
  metadata: LoadedPageMetadata;
  sections: DetectedSection[];
}

export interface ScrollToOptions {
  behavior?: 'instant' | 'smooth';
}

export interface InspectWebsiteOptions {
  action: 'pick-element' | 'hover-element' | 'refresh';
  x?: number;
  y?: number;
  scrollY?: number;
}

export interface InspectWebsiteResult {
  pickedSection?: DetectedSection | null;
  hoveredRect?: HoveredElementRect | null;
  sections?: DetectedSection[];
}

export interface ScreenshotCaptureRequest {
  mode: 'viewport' | 'full-page' | 'section' | 'custom';
  config: ScreenshotConfig;
  scrollY?: number;
  section?: { startY: number; endY: number; name: string };
  customRegion?: { x: number; y: number; width: number; height: number };
}

export type CaptureEngineEvent =
  | { type: 'statusChanged'; status: EngineStatus }
  | { type: 'scrollPositionChanged'; scrollY: number }
  | { type: 'recordingProgress'; progress: RecordingJobProgress }
  | { type: 'exportReady'; output: GeneratedVideoOutput }
  | { type: 'error'; error: CaptureEngineError };

export interface CaptureEngine {
  readonly kind: EngineAdapterKind;

  connect(): Promise<EngineStatus>;
  disconnect(): Promise<void>;
  getStatus(): EngineStatus;

  loadWebsite(
    url: string,
    options: LoadWebsiteOptions,
    signal?: AbortSignal
  ): Promise<LoadWebsiteResult>;
  reloadWebsite(readiness?: ReadinessConfig): Promise<LoadWebsiteResult>;
  updateViewport(viewport: ViewportConfig): Promise<LoadWebsiteResult>;

  inspectWebsite(options: InspectWebsiteOptions): Promise<InspectWebsiteResult>;
  detectSections(): Promise<DetectedSection[]>;
  getPageMetadata(): LoadedPageMetadata | null;
  getPreviewImageUrl(cacheKey: number): string | null;
  getLiveFrameUrl(scrollY: number, revision?: number): string | null;
  rewindPreview(forceFreshReload?: boolean): Promise<{ reloaded: boolean; scrollY: number }>;

  getScrollPosition(): Promise<number>;
  scrollTo(position: number, options?: ScrollToOptions): Promise<number>;
  previewSequence(configuration: PortableCaptureConfig): Promise<void>;

  startRecording(configuration: PortableCaptureConfig): Promise<RecordingJobProgress>;
  pauseRecording(): Promise<RecordingJobProgress | null>;
  resumeRecording(): Promise<RecordingJobProgress | null>;
  stopRecording(): Promise<RecordingJobProgress | null>;
  cancelRecording(): Promise<RecordingJobProgress | null>;

  captureScreenshot(
    configuration: ScreenshotCaptureRequest
  ): Promise<GeneratedScreenshotOutput>;

  getRecordingProgress(): Promise<RecordingJobProgress | null>;
  getExportResult(): Promise<GeneratedVideoOutput | null>;
  cleanupTemporaryOutputs(): Promise<{ removed: number }>;

  subscribe(listener: (event: CaptureEngineEvent) => void): () => void;
}
