# ScrollStudio Android WebView JavaScript Bridge Contract (`v1`)

This document defines the native JavaScript bridge contract between the **ScrollStudio React UI** (`src/engine/AndroidCaptureAdapter.ts`) and the **Android Kotlin Capture Host**.

---

## 1. Security & Two-WebView Isolation Model

1. **Strict Origin & WebView Separation**
   - **WebView A (Trusted Studio UI WebView)**: Loads the bundled ScrollStudio React SPA via AndroidX `WebViewAssetLoader` (e.g., `https://appassets.androidplatform.net/index.html`). **Only WebView A** receives `window.ScrollStudioAndroidBridge`.
   - **WebView B (Target Capture WebView)**: Loads arbitrary external websites entered by the user. **Never attach `ScrollStudioAndroidBridge`, `addJavascriptInterface`, or `addWebMessageListener` to WebView B.**
2. **Origin-Locked Transport**
   - Prefer `WebViewCompat.addWebMessageListener` restricted solely to `https://appassets.androidplatform.net` (forwarding JSON strings to `window.ScrollStudioAndroidBridge.postMessage`), or an injected wrapper in WebView A whose `shouldInterceptRequest` enforces local asset serving only.
3. **Target URL Validation**
   - Validate all URLs before `WebViewB.loadUrl(...)` and inside `shouldOverrideUrlLoading(...)`:
     - Allow `http:` and `https:` schemes only (block `file://`, `content://`, `javascript:`, `intent://`).
     - Resolve hostnames and block loopback, RFC1918 private, and link-local metadata ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`).
4. **MediaProjection & Explicit User Consent**
   - Android requires `MediaProjectionManager.createScreenCaptureIntent()` confirmation from the user before recording.
   - If the user declines permission, immediately fail `recording.start` with `code: "PROJECTION_PERMISSION_DENIED"` and `recoverable: true`.
5. **Local File Exposure**
   - Do not expose raw `file://` URIs to the React layer. Serve exported `.mp4` files from the app's private cache/output directory through `WebViewAssetLoader` (e.g., `https://appassets.androidplatform.net/exports/<jobId>.mp4`) or Android `MediaStore` content streams with Range support.

---

## 2. Wire Format (Async Request IDs & Events)

### Frontend -> Native Request (`window.ScrollStudioAndroidBridge.postMessage(json)`)

```json
{
  "type": "request",
  "bridgeVersion": 1,
  "requestId": "req_m4k2a_8x1f2q",
  "method": "site.load",
  "params": {
    "url": "https://example.com",
    "viewport": { "preset": "mobile", "width": 390, "height": 844, "deviceScaleFactor": 2 },
    "readiness": { "maxTimeoutMs": 18000, "waitForNetworkIdle": true, "waitForImages": true, "waitForFonts": true, "extraSettleMs": 700 }
  }
}
```

### Native -> Frontend Response (`window.__scrollStudioNativeReceive(json)`)

Success:
```json
{
  "type": "response",
  "bridgeVersion": 1,
  "requestId": "req_m4k2a_8x1f2q",
  "ok": true,
  "data": { ... }
}
```

Failure:
```json
{
  "type": "response",
  "bridgeVersion": 1,
  "requestId": "req_m4k2a_8x1f2q",
  "ok": false,
  "error": {
    "code": "PROJECTION_PERMISSION_DENIED",
    "message": "Screen capture permission was denied by the user.",
    "recoverable": true
  }
}
```

### Native -> Frontend Push Event (`window.__scrollStudioNativeReceive(json)`)

```json
{
  "type": "event",
  "bridgeVersion": 1,
  "event": "recordingProgress",
  "payload": {
    "jobId": "job_android_01",
    "status": "recording",
    "progress": 42,
    "elapsedMs": 4200,
    "estimatedRemainingMs": 5800,
    "estimatedTotalMs": 10000,
    "currentSectionId": "sec_2_640",
    "currentSectionName": "Features",
    "currentScrollY": 980,
    "totalScrollHeight": 4200,
    "currentSpeedPxPerSec": 420,
    "message": "Recording Features…"
  }
}
```

---

## 3. Methods Reference

| Method | Params | Return `data` | Notes |
|---|---|---|---|
| `engine.connect` | `{ bridgeVersion: number }` | `{ capabilities?: Partial<EngineCapabilities> }` | Handshake confirming host capabilities & Android SDK readiness. |
| `engine.disconnect` | `{}` | `{ ok: true }` | Releases Target WebView session & temporary state. |
| `engine.getCapabilities` | `{}` | `EngineCapabilities` | Returns supported feature flags. |
| `site.load` | `{ url: string, viewport: ViewportConfig, readiness: ReadinessConfig }` | `{ metadata: LoadedPageMetadata, sections: DetectedSection[], previewImageUrl?: string }` | Loads `url` into Target WebView, runs readiness wait + DOM section extraction + preview strip snapshot. |
| `site.reload` | `{ readiness?: ReadinessConfig }` | `{ metadata: LoadedPageMetadata, sections: DetectedSection[], previewImageUrl?: string }` | Reloads current Target WebView URL. |
| `site.updateViewport` | `{ viewport: ViewportConfig }` | `{ metadata: LoadedPageMetadata, sections: DetectedSection[], previewImageUrl?: string }` | Resizes Target WebView layout bounds and re-detects sections. |
| `site.inspect` | `{ action: "pick-element" \| "hover-element" \| "refresh", x?: number, y?: number, scrollY?: number }` | `{ pickedSection?: DetectedSection \| null, hoveredRect?: HoveredElementRect \| null, sections?: DetectedSection[] }` | Executes isolated DOM inspection inside Target WebView. |
| `site.detectSections` | `{}` | `{ sections: DetectedSection[] }` | Re-runs semantic DOM section detection. |
| `site.getMetadata` | `{}` | `LoadedPageMetadata \| null` | Current loaded site dimensions & title. |
| `site.getScrollPosition` | `{}` | `{ scrollY: number }` | Reads `window.scrollY` from Target WebView. |
| `site.scrollTo` | `{ position: number, behavior?: "instant" \| "smooth" }` | `{ scrollY: number }` | Scrolls Target WebView and returns clamped `scrollY`. |
| `sequence.preview` | `{ configuration: PortableCaptureConfig }` | `{ ok: true }` | Optional native Target WebView choreography preview without recording. |
| `recording.start` | `{ configuration: PortableCaptureConfig }` | `RecordingJobProgress` | Requests `MediaProjection` if needed, configures `MediaCodec` (`video/avc`) + `MediaMuxer` MP4, runs scroll sequence, streams `recordingProgress` events. |
| `recording.pause` | `{}` | `RecordingJobProgress \| null` | Pauses scroll advancement & media frame capture. |
| `recording.resume` | `{}` | `RecordingJobProgress \| null` | Resumes scroll advancement & frame capture. |
| `recording.stop` | `{}` | `RecordingJobProgress \| null` | Gracefully stops capture early and finalizes valid MP4 via `MediaMuxer.stop()`. |
| `recording.cancel` | `{}` | `RecordingJobProgress \| null` | Aborts capture and deletes incomplete temp MP4 file. |
| `recording.getProgress` | `{}` | `RecordingJobProgress \| null` | Polls current recording job status. |
| `recording.getExportResult` | `{}` | `GeneratedVideoOutput \| null` | Returns completed MP4 metadata (`url`, `downloadUrl`, `filename`, `durationSec`, `width`, `height`, `fps`, `sizeBytes`). |
| `screenshot.capture` | `{ mode: "viewport" \| "full-page" \| "section" \| "custom", config: ScreenshotConfig, scrollY?: number, section?: { startY: number, endY: number, name: string }, customRegion?: { x: number, y: number, width: number, height: number } }` | `GeneratedScreenshotOutput` | Captures PNG/JPEG from Target WebView (`Picture`/offscreen Canvas or PixelCopy/MediaProjection) and returns `dataUrl` + dimensions. |
| `storage.cleanup` | `{}` | `{ removed: number }` | Purges temporary cached exports on Android app storage. |

---

## 4. Push Events Reference

| Event | Payload | Purpose |
|---|---|---|
| `readinessChanged` | `{ readinessTimedOut: boolean, notes: string[] }` | Updates UI when page stabilizes or hits timeout ceiling. |
| `scrollPositionChanged` | `{ scrollY: number }` | Synchronizes live native Target WebView scroll position with UI scrub rail. |
| `previewFrameUpdated` | `{ imageUrl: string }` | Delivers updated preview image URI / data URL after viewport or lazy-load change. |
| `recordingProgress` | `RecordingJobProgress` | Live progress updates driving `RecordingOverlay`. |
| `recordingCompleted` | `GeneratedVideoOutput` | Fires when `MediaMuxer` finishes writing MP4; React immediately stores MP4 in IndexedDB/Review. |
| `engineError` | `{ code: CaptureEngineErrorCode, message: string, recoverable?: boolean }` | Asynchronous capture/projection/codec error notification. |

---

## 5. Standard Error Codes

| Code | Recoverable | Meaning |
|---|---|---|
| `BRIDGE_UNAVAILABLE` | `true` | `window.ScrollStudioAndroidBridge` missing or disconnected. |
| `UNSUPPORTED_OPERATION` | `true` | Requested operation is unavailable in the active runtime adapter. |
| `INVALID_URL` | `true` | URL failed scheme or private/loopback IP validation. |
| `PAGE_LOAD_FAILED` | `true` | Network error, DNS failure, or Target WebView load failure. |
| `SESSION_EXPIRED` | `true` | No website currently loaded in Target WebView. |
| `PROJECTION_PERMISSION_DENIED` | `true` | User declined Android `MediaProjection` permission prompt. |
| `PROJECTION_CANCELLED` | `true` | System or user revoked screen projection mid-recording. |
| `RECORDING_FAILED` | `true` | Target scroll/frame capture loop failed. |
| `ENCODING_FAILED` | `true` | `MediaCodec` or `MediaMuxer` failed to initialize or finalize MP4. |
| `SCREENSHOT_FAILED` | `true` | Bitmap capture or PNG/JPEG compression failed. |
| `TIMEOUT` | `true` | Native bridge did not respond within deadline. |
| `UNKNOWN_ERROR` | `true` | Unexpected native runtime error. |

---

## 6. Kotlin Host Implementation Checklist

1. Host React `dist/` inside `WebViewAssetLoader` on `https://appassets.androidplatform.net/`.
2. Register `WebViewCompat.addWebMessageListener(studioWebView, "scrollStudioBridgePort", setOf("https://appassets.androidplatform.net"), listener)` and inject a tiny adapter script on WebView A assigning `window.ScrollStudioAndroidBridge = { postMessage: (s) => window.scrollStudioBridgePort.postMessage(s) }` and `window.scrollStudioBridgePort.onmessage = (e) => window.__scrollStudioNativeReceive?.(e.data)`.
3. Keep Target WebView (`captureWebView`) headless/layered off-screen or inside a dedicated capture surface sized to `viewport.width × viewport.height`, using the same easing functions defined in `src/lib/clientEasing.ts` / `server/scrollExecutor.ts` driven by `Choreographer` / `ValueAnimator` synchronized with `MediaCodec.createInputSurface()`.
