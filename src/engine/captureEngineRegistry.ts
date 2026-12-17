import { AndroidCaptureAdapter } from './AndroidCaptureAdapter';
import { BrowserCaptureAdapter } from './BrowserCaptureAdapter';
import type { CaptureEngine } from './CaptureEngine';

export type RuntimePlatform = 'android-native' | 'web';

export function detectRuntimePlatform(): RuntimePlatform {
  return AndroidCaptureAdapter.isAvailable() ? 'android-native' : 'web';
}

/**
 * Selects the appropriate CaptureEngine adapter via runtime feature detection:
 * - AndroidCaptureAdapter when running inside the ScrollStudio Android WebView shell
 * - BrowserCaptureAdapter otherwise (auto-probing local Playwright server vs restricted web mode)
 */
export function createPlatformCaptureEngine(): CaptureEngine {
  if (AndroidCaptureAdapter.isAvailable()) {
    return new AndroidCaptureAdapter();
  }
  return new BrowserCaptureAdapter();
}
