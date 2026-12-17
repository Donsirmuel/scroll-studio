export type ViewportPresetId = 'desktop' | 'laptop' | 'tablet' | 'mobile' | 'custom';

export interface ViewportConfig {
  preset: ViewportPresetId;
  width: number;
  height: number;
  deviceScaleFactor?: number;
}

export type ScrollAnimationCaptureMode = 'live-reveal' | 'pre-scroll-assets';

export interface ReadinessConfig {
  maxTimeoutMs: number;
  waitForNetworkIdle: boolean;
  waitForImages: boolean;
  waitForFonts: boolean;
  extraSettleMs: number;
  scrollAnimationMode?: ScrollAnimationCaptureMode;
}

export type ScrollMode = 'section-based' | 'continuous' | 'stepped' | 'hero-only';
export type ScrollEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'smooth-bezier';
export type ScrollDirection = 'down' | 'up' | 'down-then-up' | 'custom';

export interface GlobalScrollConfig {
  mode: ScrollMode;
  speedPxPerSec: number; // e.g., 120, 250, 450, 800, 1300
  stepDistancePx: number;
  easing: ScrollEasing;
  direction: ScrollDirection;
  pauseDurationMs: number;
  heroHoldMs?: number;
  startY: number | null;
  endY: number | null;
  topPaddingPauseMs: number;
  bottomPaddingPauseMs: number;
}

export type SectionRecordingBehavior = 'scroll-through' | 'pause-only' | 'jump-and-pause';

export interface SectionScrollOverride {
  speedPxPerSec?: number;
  stepDistancePx?: number;
  durationMs?: number | null;
  pauseBeforeMs?: number;
  pauseAfterMs?: number;
  captureStartY?: number;
  captureEndY?: number;
  easing?: ScrollEasing;
  direction?: 'down' | 'up';
  reverseScroll?: boolean;
  behavior?: SectionRecordingBehavior;
}

export interface DetectedSection {
  id: string;
  name: string;
  selector: string;
  startY: number;
  endY: number;
  height: number;
  heading: string | null;
  confidence: number; // 0 to 1
  inViewport: boolean;
  tagName: string;
  bgColor: string | null;
  source: 'auto' | 'manual-element' | 'manual-bounds';
  included: boolean;
  thumbnailDataUrl?: string | null;
  overrides: SectionScrollOverride;
  hasCustomOverrides?: boolean;
}

export interface CaptureSequenceItem {
  id: string; // unique sequence item id (allows duplicates)
  sectionId: string;
  name: string;
  startY: number;
  endY: number;
  included: boolean;
  overrides: SectionScrollOverride;
  hasCustomOverrides?: boolean;
}

export type VideoResolutionPreset =
  | 'match-viewport'
  | '1920x1080'
  | '1440x900'
  | '1280x720'
  | '1080x1920'
  | '1080x1080'
  | '1080x1350';

export type StudioDeviceFrame =
  | 'none'
  | 'minimal'
  | 'browser-light'
  | 'browser-dark'
  | 'phone-dark'
  | 'phone-light'
  | 'workstation-laptop'
  | 'workstation-monitor'
  | 'workstation-minimal'
  | 'workstation-phone';

export type StudioBackdropId =
  | 'cobalt-slate'
  | 'midnight-obsidian'
  | 'warm-paper'
  | 'sky-mist'
  | 'sunset-amber'
  | 'emerald-sage'
  | 'pure-white'
  | 'pure-black'
  | 'desk-warm-oak'
  | 'desk-dark-studio'
  | 'desk-slate-daylight';

export type StudioShadowLevel = 'none' | 'soft' | 'elevated';

export interface StudioFramingConfig {
  deviceFrame: StudioDeviceFrame;
  backdrop: StudioBackdropId;
  paddingPct: number;
  borderRadiusPx: number;
  shadowIntensity: StudioShadowLevel;
  showAddressBarUrl: boolean;
}

export interface OutputConfig {
  format: 'mp4';
  codec: 'h264';
  fps: 24 | 30 | 60;
  resolution: VideoResolutionPreset;
  includeAudio: false;
  framing?: StudioFramingConfig;
}

export type StudioCaptureMode = 'record' | 'screenshot';
export type ScreenshotTargetMode = 'viewport' | 'full-page' | 'section' | 'custom';

export interface ScreenshotConfig {
  format: 'png' | 'jpeg';
  jpegQuality: number;
  preScrollForLazyLoad: boolean;
}

export type JobStatus =
  | 'queued'
  | 'initializing'
  | 'loading_website'
  | 'analyzing_sections'
  | 'preparing_capture'
  | 'recording'
  | 'paused'
  | 'encoding'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface RecordingJobProgress {
  jobId: string;
  status: JobStatus;
  progress: number; // 0 - 100
  elapsedMs: number;
  estimatedRemainingMs: number;
  estimatedTotalMs: number;
  currentSectionId: string | null;
  currentSectionName: string | null;
  currentScrollY: number;
  totalScrollHeight: number;
  currentSpeedPxPerSec: number;
  message: string;
  error?: string;
  output?: GeneratedVideoOutput;
}

export interface GeneratedVideoOutput {
  id: string;
  jobId: string;
  url: string;
  downloadUrl: string;
  filename: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  sizeBytes: number;
  createdAt: string;
}

export interface GeneratedScreenshotOutput {
  id: string;
  mode: 'viewport' | 'full-page' | 'section' | 'custom';
  format: 'png' | 'jpeg';
  width: number;
  height: number;
  sizeBytes: number;
  dataUrl: string;
  filename: string;
  createdAt: string;
}

export interface LoadedPageMetadata {
  sessionId: string;
  url: string;
  finalUrl: string;
  title: string;
  scrollWidth: number;
  scrollHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  readinessTimedOut: boolean;
  readinessNotes: string[];
  loadedAt: string;
}

export const CURRENT_PROJECT_SCHEMA_VERSION = 1;

export interface PortableSectionConfig {
  id: string;
  name: string;
  selector: string;
  startY: number;
  endY: number;
  included: boolean;
  source: 'auto' | 'manual-element' | 'manual-bounds';
  order: number;
  overrides: SectionScrollOverride;
}

export interface PortableCaptureConfig {
  schemaVersion: number;
  projectId: string;
  projectName: string;
  url: string;
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  sections: PortableSectionConfig[];
  sequence: CaptureSequenceItem[];
  globalScroll: GlobalScrollConfig;
  output: OutputConfig;
  screenshot: ScreenshotConfig;
  exportedAt: string;
}

export interface ScrollProject {
  schemaVersion?: number;
  id: string;
  name: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  globalScroll: GlobalScrollConfig;
  sections: DetectedSection[];
  sequence: CaptureSequenceItem[];
  output: OutputConfig;
  screenshot: ScreenshotConfig;
  activePresetId?: string;
  lastVideoMeta?: GeneratedVideoOutput | null;
}

export interface StudioDefaults {
  viewport: ViewportConfig;
  readiness: ReadinessConfig;
  globalScroll: GlobalScrollConfig;
  output: OutputConfig;
  screenshot: ScreenshotConfig;
}

export type BatchScrollStrategy = 'inherit' | 'continuous' | 'section-based' | 'hero-only';

export type BatchItemStatus =
  | 'pending'
  | 'queued'
  | 'initializing'
  | 'loading_website'
  | 'analyzing_sections'
  | 'preparing_capture'
  | 'recording'
  | 'paused'
  | 'encoding'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'skipped';

export interface BatchQueueItem {
  id: string;
  url: string;
  hostname: string;
  status: BatchItemStatus;
  progress: number;
  message: string;
  error?: string;
  jobId?: string;
  projectId?: string;
  output?: GeneratedVideoOutput;
  downloadUrl?: string;
  durationSec?: number;
}

