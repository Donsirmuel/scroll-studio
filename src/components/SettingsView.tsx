import { useEffect, useState } from 'react';
import { Check, HelpCircle, Trash2 } from 'lucide-react';
import type { EngineStatus } from '../engine/CaptureEngine';
import { clearAllStoredMedia, getAllStoredMediaStats } from '../lib/projectStorage';
import { DEFAULT_STUDIO_SETTINGS, VIEWPORT_PRESETS, formatBytes } from '../lib/sequenceMath';
import type {
  OutputConfig,
  ScrollAnimationCaptureMode,
  ScrollMode,
  StudioDefaults,
  ViewportConfig,
} from '../types/scrollstudio';

interface SettingsViewProps {
  defaults: StudioDefaults;
  engineStatus: EngineStatus;
  onCleanupTemporaryOutputs: () => Promise<{ removed: number }>;
  onSaveDefaults: (next: StudioDefaults) => void;
  onStartTour: () => void;
}

export function SettingsView({
  defaults,
  engineStatus,
  onCleanupTemporaryOutputs,
  onSaveDefaults,
  onStartTour,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<StudioDefaults>(defaults);
  const [savedNotice, setSavedNotice] = useState(false);
  const [storageStats, setStorageStats] = useState({ count: 0, totalBytes: 0 });
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(defaults);
  }, [defaults]);

  useEffect(() => {
    getAllStoredMediaStats()
      .then(setStorageStats)
      .catch(() => {});
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveDefaults(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleClearCaches = async () => {
    await clearAllStoredMedia();
    const res = await onCleanupTemporaryOutputs().catch(() => ({ removed: 0 }));
    setStorageStats({ count: 0, totalBytes: 0 });
    setCleanupMsg(
      engineStatus.capabilities.supportsServerCleanup
        ? `Cleared saved clips and ${res.removed} temporary file(s).`
        : 'Cleared saved videos and screenshots from this browser.'
    );
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#F4F1EA] p-4 sm:p-6 lg:p-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#161412] tracking-tight">
            Preferences
          </h1>
          <p className="text-xs text-[#575148] mt-0.5">
            Choose starting settings for new videos and manage files saved on this device.
          </p>
        </div>

        <form onSubmit={handleSave} className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg divide-y divide-[#EFECE3]">
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#161412] mb-1">
                Default Screen Size
              </label>
              <select
                value={draft.viewport.preset}
                onChange={(e) => {
                  const preset = e.target.value as ViewportConfig['preset'];
                  const p = VIEWPORT_PRESETS[preset];
                  setDraft({
                    ...draft,
                    viewport: { ...draft.viewport, preset, width: p.width, height: p.height },
                  });
                }}
                className="w-full px-3 py-2 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              >
                <option value="desktop">Desktop (1440×900)</option>
                <option value="laptop">Laptop (1280×800)</option>
                <option value="tablet">Tablet (768×1024)</option>
                <option value="mobile">Phone (390×844)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#161412] mb-1">
                Default Scroll Style
              </label>
              <select
                value={draft.globalScroll.mode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    globalScroll: { ...draft.globalScroll, mode: e.target.value as ScrollMode },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              >
                <option value="section-based">By Section (pause at each block)</option>
                <option value="continuous">Smooth Glide (non-stop)</option>
                <option value="stepped">Step-by-Step</option>
                <option value="hero-only">Hero Only (no scroll showcase)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#161412] mb-1">
                Default Scroll Speed (px/s)
              </label>
              <input
                type="number"
                min={40}
                max={3000}
                value={draft.globalScroll.speedPxPerSec}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    globalScroll: {
                      ...draft.globalScroll,
                      speedPxPerSec: Math.max(40, Number(e.target.value) || 400),
                    },
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#161412] mb-1">
                Default Section Pause (ms)
              </label>
              <input
                type="number"
                min={0}
                step={250}
                value={draft.globalScroll.pauseDurationMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    globalScroll: {
                      ...draft.globalScroll,
                      pauseDurationMs: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#161412] mb-1">
                Default Smoothness (FPS)
              </label>
              <select
                value={draft.output.fps}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    output: { ...draft.output, fps: Number(e.target.value) as 24 | 30 | 60 },
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              >
                <option value={24}>24 fps (Film look)</option>
                <option value={30}>30 fps (Standard)</option>
                <option value={60}>60 fps (Extra smooth)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#161412] mb-1">
                Default Video Size
              </label>
              <select
                value={draft.output.resolution}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    output: {
                      ...draft.output,
                      resolution: e.target.value as OutputConfig['resolution'],
                    },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              >
                <option value="match-viewport">Same as Screen Size</option>
                <option value="1920x1080">1920 × 1080 (Widescreen 16:9)</option>
                <option value="1080x1920">1080 × 1920 (Vertical 9:16)</option>
                <option value="1080x1080">1080 × 1080 (Square 1:1)</option>
                <option value="1080x1350">1080 × 1350 (Portrait 4:5)</option>
                <option value="1440x900">1440 × 900</option>
                <option value="1280x720">1280 × 720 (720p)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#161412] mb-1">
                Scroll Animations
              </label>
              <select
                value={draft.readiness.scrollAnimationMode || 'live-reveal'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    readiness: {
                      ...draft.readiness,
                      scrollAnimationMode: e.target.value as ScrollAnimationCaptureMode,
                    },
                  })
                }
                className="w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              >
                <option value="live-reveal">Play Animations Live (Recommended)</option>
                <option value="pre-scroll-assets">Load Whole Page First (Static sites)</option>
              </select>
            </div>
          </div>

          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-[#F7F4EC]">
            <button
              type="button"
              onClick={() => setDraft(structuredClone(DEFAULT_STUDIO_SETTINGS))}
              className="min-h-[40px] sm:min-h-0 text-xs font-medium text-[#575148] hover:text-[#161412] cursor-pointer"
            >
              Reset to Recommended
            </button>
            <div className="flex items-center gap-3">
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Saved
                </span>
              )}
              <button
                type="submit"
                className="min-h-[40px] sm:min-h-0 px-4 py-2 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] cursor-pointer"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </form>

        {/* Active Recording Engine */}
        <div className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#161412]">Video Engine</h2>
            <span className="text-[11px] font-mono text-[#787066]">
              {engineStatus.label}
            </span>
          </div>
          <p className="text-xs text-[#575148] leading-relaxed">
            {engineStatus.available
              ? 'Ready to open websites, map sections automatically, snap full-page images, and create smooth MP4 videos.'
              : engineStatus.unavailableReason ||
                'Video recording needs a connected desktop recording engine.'}
          </p>
        </div>

        {/* Guided Walkthrough */}
        <div className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-semibold text-[#161412]">Quick 1-Minute Guide</h2>
            <p className="text-xs text-[#575148] mt-0.5">
              See how to paste a link, pick sections, adjust pace, and download your video.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartTour}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-2 text-xs font-medium text-[#161412] border border-[#D6CFC1] bg-[#FFFDF9] rounded-md hover:bg-[#F7F4EC] cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#C83E22]" aria-hidden="true" />
            <span>Replay 1-Minute Guide</span>
          </button>
        </div>

        {/* Storage & Cache Card */}
        <div className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-semibold text-[#161412]">Device Storage</h2>
            <p className="text-xs text-[#575148] mt-0.5 font-mono tabular-nums">
              {storageStats.count} saved file(s) · {formatBytes(storageStats.totalBytes)} on this device
            </p>
            {cleanupMsg && <p className="text-xs text-[#15803D] mt-1">{cleanupMsg}</p>}
          </div>
          <button
            type="button"
            onClick={handleClearCaches}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-2 text-xs font-medium text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] rounded-md hover:bg-[#FEE2E2] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear Saved Files</span>
          </button>
        </div>
      </div>
    </main>
  );
}
