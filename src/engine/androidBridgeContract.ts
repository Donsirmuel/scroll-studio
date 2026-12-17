import type { CaptureEngineErrorCode, EngineCapabilities } from './CaptureEngine';

export const SCROLLSTUDIO_ANDROID_BRIDGE_VERSION = 1;

export type AndroidBridgeMethod =
  | 'engine.connect'
  | 'engine.disconnect'
  | 'engine.getCapabilities'
  | 'site.load'
  | 'site.reload'
  | 'site.updateViewport'
  | 'site.inspect'
  | 'site.detectSections'
  | 'site.getMetadata'
  | 'site.getScrollPosition'
  | 'site.scrollTo'
  | 'sequence.preview'
  | 'recording.start'
  | 'recording.pause'
  | 'recording.resume'
  | 'recording.stop'
  | 'recording.cancel'
  | 'recording.getProgress'
  | 'recording.getExportResult'
  | 'screenshot.capture'
  | 'storage.cleanup';

export type AndroidBridgeEventName =
  | 'readinessChanged'
  | 'scrollPositionChanged'
  | 'previewFrameUpdated'
  | 'recordingProgress'
  | 'recordingCompleted'
  | 'engineError';

export interface AndroidBridgeRequestEnvelope<TParams = unknown> {
  type: 'request';
  bridgeVersion: number;
  requestId: string;
  method: AndroidBridgeMethod;
  params: TParams;
}

export interface AndroidBridgeErrorPayload {
  code: CaptureEngineErrorCode;
  message: string;
  recoverable?: boolean;
}

export interface AndroidBridgeResponseEnvelope<TData = unknown> {
  type: 'response';
  bridgeVersion: number;
  requestId: string;
  ok: boolean;
  data?: TData;
  error?: AndroidBridgeErrorPayload;
}

export interface AndroidBridgeEventEnvelope<TPayload = unknown> {
  type: 'event';
  bridgeVersion: number;
  event: AndroidBridgeEventName;
  payload: TPayload;
}

export type AndroidInboundMessage =
  | AndroidBridgeResponseEnvelope
  | AndroidBridgeEventEnvelope;

export interface AndroidNativeTransport {
  /**
   * Sends a serialized request envelope from the trusted ScrollStudio UI WebView
   * to the Android Kotlin host.
   */
  postMessage: (serializedJson: string) => void;
  /** Optional capability metadata exposed synchronously at injection time */
  bridgeVersion?: number;
  capabilities?: Partial<EngineCapabilities>;
}

declare global {
  interface Window {
    /**
     * Native transport exposed ONLY on the trusted ScrollStudio UI WebView
     * (via WebViewCompat.addWebMessageListener or origin-gated @JavascriptInterface).
     * Never exposed to the separate Target Capture WebView.
     */
    ScrollStudioAndroidBridge?: AndroidNativeTransport;
    /**
     * Global receiver invoked by Android Kotlin (`evaluateJavascript` or WebMessage reply)
     * to deliver async responses and push events to AndroidCaptureAdapter.
     */
    __scrollStudioNativeReceive?: (message: string | AndroidInboundMessage) => void;
  }
}

/**
 * Runtime feature detection for the native Android WebView bridge.
 * Returns null in standard web browsers so unsupported operations stay explicit.
 */
export function detectAndroidNativeBridge(): AndroidNativeTransport | null {
  if (typeof window === 'undefined') return null;
  const candidate = window.ScrollStudioAndroidBridge;
  if (!candidate || typeof candidate.postMessage !== 'function') {
    return null;
  }
  return candidate;
}
