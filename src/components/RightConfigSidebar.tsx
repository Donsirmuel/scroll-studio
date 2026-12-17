import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Clock,
  Copy,
  GripVertical,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Video,
} from 'lucide-react';
import {
  buildClientPreviewSegments,
  evaluateClientTimelineAtTime,
  findSegmentStartTimeMs,
  getTimelineTotalMs,
} from '../lib/clientEasing';
import {
  CAPTURE_PRESETS,
  DISTANCE_PRESETS,
  PAUSE_PRESETS,
  SPEED_PRESETS,
  estimateSequencePlan,
  formatDurationMs,
} from '../lib/sequenceMath';
import {
  STUDIO_BACKDROPS,
  STUDIO_FRAMING_QUICK_PRESETS,
  normalizeStudioFraming,
} from '../lib/studioFraming';
import { getWorkstationBackdropSrc } from '../lib/workstationAssets';
import type {
  CaptureSequenceItem,
  DetectedSection,
  GlobalScrollConfig,
  OutputConfig,
  ReadinessConfig,
  ScreenshotConfig,
  ScreenshotTargetMode,
  ScrollAnimationCaptureMode,
  ScrollDirection,
  ScrollEasing,
  ScrollMode,
  SectionRecordingBehavior,
  SectionScrollOverride,
  StudioBackdropId,
  StudioCaptureMode,
  StudioDeviceFrame,
  StudioFramingConfig,
  StudioShadowLevel,
} from '../types/scrollstudio';

export type ConfigTabId = 'sequence' | 'scroll' | 'section' | 'output';

interface RightConfigSidebarProps {
  studioCaptureMode?: StudioCaptureMode;
  onChangeCaptureMode?: (mode: StudioCaptureMode) => void;
  screenshotTargetMode?: ScreenshotTargetMode;
  onChangeScreenshotTargetMode?: (mode: ScreenshotTargetMode) => void;
  onCaptureScreenshot?: (mode: ScreenshotTargetMode) => void;
  isCapturingScreenshot?: boolean;
  hasPageLoaded?: boolean;
  hasCustomRegion?: boolean;
  liveFrameSrc?: string | null;
  activeTab: ConfigTabId;
  onChangeTab: (tab: ConfigTabId) => void;
  globalScroll: GlobalScrollConfig;
  onChangeGlobalScroll: (next: GlobalScrollConfig) => void;
  sections: DetectedSection[];
  selectedSectionId: string | null;
  onSelectSection: (sectionId: string) => void;
  onUpdateSectionOverride: (sectionId: string, overrides: SectionScrollOverride) => void;
  onResetSectionOverride: (sectionId: string) => void;
  sequence: CaptureSequenceItem[];
  onChangeSequence: (next: CaptureSequenceItem[]) => void;
  output: OutputConfig;
  onChangeOutput: (next: OutputConfig) => void;
  screenshot: ScreenshotConfig;
  onChangeScreenshot: (next: ScreenshotConfig) => void;
  readiness: ReadinessConfig;
  onChangeReadiness: (next: ReadinessConfig) => void;
  pageScrollHeight: number;
  viewportHeight: number;
  viewportWidth?: number;
  activePresetId?: string;
  onApplyPreset: (presetId: string) => void;
  previewImageUrl?: string | null;
  scrollY: number;
  previewState: 'idle' | 'playing' | 'paused';
  timelineTimeMs: number;
  onScrubTimelineTime: (timeMs: number) => void;
  onToggleTimelinePlay: () => void;
  onResetTimeline: () => void;
  canRecord?: boolean;
  isRecording?: boolean;
  onStartRecording?: () => void;
}

const TIMELINE_SWATCHES = [
  '#C83E22',
  '#161412',
  '#575148',
  '#B45309',
  '#3D3832',
  '#AE3218',
];

function formatModeLabel(mode: ScrollMode): string {
  if (mode === 'section-based') return 'By Section';
  if (mode === 'continuous') return 'Smooth Glide';
  if (mode === 'hero-only') return 'Hero Only';
  return 'Step-by-Step';
}

export function RightConfigSidebar({
  studioCaptureMode = 'record',
  onChangeCaptureMode,
  screenshotTargetMode = 'full-page',
  onChangeScreenshotTargetMode,
  onCaptureScreenshot,
  isCapturingScreenshot = false,
  hasPageLoaded = false,
  hasCustomRegion = false,
  liveFrameSrc = null,
  activeTab,
  onChangeTab,
  globalScroll,
  onChangeGlobalScroll,
  sections,
  selectedSectionId,
  onSelectSection,
  onUpdateSectionOverride,
  onResetSectionOverride,
  sequence,
  onChangeSequence,
  output,
  onChangeOutput,
  screenshot,
  onChangeScreenshot,
  readiness,
  onChangeReadiness,
  pageScrollHeight,
  viewportHeight,
  viewportWidth = 1440,
  activePresetId,
  onApplyPreset,
  previewImageUrl,
  scrollY,
  previewState,
  timelineTimeMs,
  onScrubTimelineTime,
  onToggleTimelinePlay,
  onResetTimeline,
  canRecord = false,
  isRecording = false,
  onStartRecording,
}: RightConfigSidebarProps) {
  const instanceId = useId();
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [dragSeqIdx, setDragSeqIdx] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const scrubberTrackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addMenuOpen]);

  const selectedSection = useMemo(
    () => sections.find((s) => s.id === selectedSectionId) || null,
    [sections, selectedSectionId]
  );

  const plan = useMemo(
    () => estimateSequencePlan(sequence, globalScroll, pageScrollHeight, viewportHeight),
    [sequence, globalScroll, pageScrollHeight, viewportHeight]
  );

  const clientSegments = useMemo(
    () => buildClientPreviewSegments(sequence, globalScroll, pageScrollHeight, viewportHeight),
    [sequence, globalScroll, pageScrollHeight, viewportHeight]
  );

  const totalTimelineMs = useMemo(
    () => Math.max(1, getTimelineTotalMs(clientSegments)),
    [clientSegments]
  );

  const currentEval = useMemo(
    () => evaluateClientTimelineAtTime(clientSegments, timelineTimeMs),
    [clientSegments, timelineTimeMs]
  );

  const scrubProgressPct =
    clientSegments.length > 0
      ? Math.max(0, Math.min(100, (currentEval.clampedTimeMs / totalTimelineMs) * 100))
      : 0;

  const scrubFromPointerX = (clientX: number) => {
    const track = scrubberTrackRef.current;
    if (!track || clientSegments.length === 0) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onScrubTimelineTime(Math.round(ratio * totalTimelineMs));
  };

  const maxScrollY = Math.max(0, pageScrollHeight - viewportHeight);

  const moveSeqItem = (idx: number, dir: 'up' | 'down') => {
    const target = dir === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= sequence.length) return;
    const copy = [...sequence];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    onChangeSequence(copy);
  };

  const reorderSeqItem = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    const copy = [...sequence];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onChangeSequence(copy);
  };

  const duplicateSeqItem = (idx: number) => {
    const item = sequence[idx];
    if (!item) return;
    const copy = [...sequence];
    copy.splice(idx + 1, 0, {
      ...structuredClone(item),
      id: `seq_${item.sectionId}_${Date.now().toString(36)}`,
      name: `${item.name} (Repeat)`,
    });
    onChangeSequence(copy);
  };

  const removeSeqItem = (idx: number) => {
    const copy = [...sequence];
    copy.splice(idx, 1);
    onChangeSequence(copy);
  };

  const resetSeqItemToGlobal = (idx: number) => {
    const copy = [...sequence];
    copy[idx] = {
      ...copy[idx],
      overrides: {},
      hasCustomOverrides: false,
    };
    onChangeSequence(copy);
  };

  const updateSeqItemInlineOverride = (idx: number, patch: Partial<SectionScrollOverride>) => {
    const copy = [...sequence];
    const item = copy[idx];
    if (!item) return;
    const nextOverrides = { ...(item.overrides || {}), ...patch };
    copy[idx] = {
      ...item,
      overrides: nextOverrides,
      hasCustomOverrides: true,
    };
    onChangeSequence(copy);
  };

  const addSectionToSequence = (sec: DetectedSection) => {
    onChangeSequence([
      ...sequence,
      {
        id: `seq_${sec.id}_${Date.now().toString(36)}`,
        sectionId: sec.id,
        name: sec.name,
        startY: sec.startY,
        endY: sec.endY,
        included: true,
        overrides: { ...sec.overrides },
        hasCustomOverrides: sec.hasCustomOverrides,
      },
    ]);
    setAddMenuOpen(false);
  };

  const currentOverride: SectionScrollOverride = selectedSection?.overrides || {};

  // Dedicated Screenshot Inspector Panel (Clean separation from Video Timeline & Pacing)
  if (studioCaptureMode === 'screenshot') {
    return (
      <aside
        aria-label="Screenshot settings"
        data-tour="config-panel"
        className="w-full lg:w-[295px] xl:w-[340px] 2xl:w-[360px] shrink-0 bg-[#FFFDF9] lg:border-l border-[#E6E0D4] flex flex-col h-full overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#E6E0D4] bg-[#F7F4EC] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#C83E22]" aria-hidden="true" />
            <div>
              <h2 className="text-xs font-semibold text-[#161412]">Screenshot Options</h2>
              <p className="text-[11px] text-[#575148]">Static high-resolution image</p>
            </div>
          </div>
          {onChangeCaptureMode && (
            <button
              type="button"
              onClick={() => onChangeCaptureMode('record')}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#575148] hover:text-[#161412] bg-[#FFFDF9] border border-[#D6CFC1] rounded cursor-pointer"
            >
              <Video className="w-3 h-3" aria-hidden="true" />
              <span>Video</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Capture Area Choice */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#161412]">What to Capture</h3>
            <div className="space-y-1.5">
              {(
                [
                  {
                    id: 'full-page',
                    title: 'Entire Page (Full Length)',
                    desc: 'Saves top to bottom in one long image.',
                    disabled: false,
                  },
                  {
                    id: 'viewport',
                    title: "What's on Screen Right Now",
                    desc: `Captures exactly the ${viewportWidth}×${viewportHeight}px view.`,
                    disabled: false,
                  },
                  {
                    id: 'section',
                    title: 'Highlighted Section',
                    desc: selectedSection
                      ? `Captures “${selectedSection.name}” (${selectedSection.height}px)`
                      : 'Click any section on the left or preview first.',
                    disabled: !selectedSection,
                  },
                  {
                    id: 'custom',
                    title: 'Drawn Area',
                    desc: hasCustomRegion
                      ? 'Captures the box you drew on the preview.'
                      : 'Use Draw Area in the toolbar to pick a box.',
                    disabled: !hasCustomRegion,
                  },
                ] as const
              ).map((opt) => {
                const active = screenshotTargetMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => onChangeScreenshotTargetMode?.(opt.id)}
                    aria-pressed={active}
                    className={`w-full p-2.5 text-left rounded-md border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-[#FEF2EE] border-[#C83E22]'
                        : 'bg-[#FFFDF9] border-[#E6E0D4] hover:border-[#D6CFC1]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#161412]">{opt.title}</div>
                    <div className="text-[11px] text-[#575148] mt-0.5 leading-snug">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Image File Type & Compression */}
          <div className="pt-4 border-t border-[#E6E0D4] space-y-3">
            <h3 className="text-xs font-semibold text-[#161412]">Image Format</h3>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'png', title: 'PNG', desc: 'Crispest text' },
                  { id: 'jpeg', title: 'JPEG', desc: 'Smaller file' },
                ] as const
              ).map((fmt) => {
                const active = screenshot.format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeScreenshot({ ...screenshot, format: fmt.id })}
                    className={`p-2.5 text-left rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#161412] border-[#161412] text-[#FFFDF9]'
                        : 'bg-[#F7F4EC] border-[#D6CFC1] text-[#161412] hover:bg-[#EFECE3]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{fmt.title}</div>
                    <div className={`text-[10px] ${active ? 'text-[#D6CFC1]' : 'text-[#575148]'}`}>
                      {fmt.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {screenshot.format === 'jpeg' && (
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-medium text-[#575148]">Quality</span>
                  <span className="font-mono tabular-nums text-[#161412]">
                    {screenshot.jpegQuality}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={screenshot.jpegQuality}
                  onChange={(e) =>
                    onChangeScreenshot({
                      ...screenshot,
                      jpegQuality: Number(e.target.value),
                    })
                  }
                  aria-label="JPEG image quality"
                  className="w-full"
                />
              </div>
            )}
          </div>

          {/* Pre-Scroll Lazy Load Option */}
          <div className="pt-4 border-t border-[#E6E0D4] space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={screenshot.preScrollForLazyLoad}
                onChange={(e) =>
                  onChangeScreenshot({
                    ...screenshot,
                    preScrollForLazyLoad: e.target.checked,
                  })
                }
                className="mt-0.5 w-4 h-4 accent-[#C83E22] shrink-0"
              />
              <div>
                <div className="text-xs font-medium text-[#161412]">
                  Load all photos down page first
                </div>
                <div className="text-[11px] text-[#575148] leading-snug mt-0.5">
                  Briefly scrolls full-page captures so lazy-loaded graphics render cleanly.
                </div>
              </div>
            </label>

            <div className="p-3 rounded-md bg-[#F7F4EC] border border-[#E6E0D4] text-[11px] text-[#575148] leading-relaxed">
              Want scroll animations to move in motion? Switch back to{' '}
              <strong className="text-[#161412]">Screen Record</strong> mode—it launches a fresh live
              browser session instead of a still snapshot.
            </div>
          </div>
        </div>

        {onCaptureScreenshot && (
          <div className="px-4 py-3 border-t border-[#E6E0D4] bg-[#F7F4EC] shrink-0">
            <button
              type="button"
              disabled={!hasPageLoaded || isCapturingScreenshot}
              onClick={() => onCaptureScreenshot(screenshotTargetMode)}
              className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#161412] text-white hover:bg-[#2E2924] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isCapturingScreenshot ? 'Saving Image…' : 'Save Screenshot'}</span>
            </button>
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside
      aria-label="Screen recording timeline and settings"
      data-tour="config-panel"
      className="w-full lg:w-[295px] xl:w-[340px] 2xl:w-[360px] shrink-0 bg-[#FFFDF9] lg:border-l border-[#E6E0D4] flex flex-col h-full overflow-hidden"
    >
      {/* Segmented Navigation Tabs */}
      <div className="p-2.5 border-b border-[#E6E0D4] bg-[#F7F4EC]">
        <div
          role="tablist"
          aria-label="Video customization steps"
          className="grid grid-cols-4 gap-1 bg-[#EFECE3] p-0.5 rounded-md"
        >
          {(
            [
              { id: 'sequence', label: 'Timeline' },
              { id: 'scroll', label: 'Pace' },
              { id: 'section', label: 'Section' },
              { id: 'output', label: 'Frame' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`${instanceId}-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`${instanceId}-panel-${tab.id}`}
                onClick={() => onChangeTab(tab.id)}
                className={`min-h-[40px] lg:min-h-[34px] py-1.5 text-[11px] font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#FFFDF9] text-[#161412] shadow-xs border border-[#E6E0D4]/60'
                    : 'text-[#575148] hover:text-[#161412]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Video Length Summary Strip */}
      <div className="px-4 py-2.5 border-b border-[#E6E0D4] flex items-center justify-between text-xs bg-[#FFFDF9]">
        <span className="inline-flex items-center gap-1.5 text-[#575148]">
          <Clock className="w-3.5 h-3.5 text-[#C83E22]" aria-hidden="true" />
          <span>Video Length</span>
        </span>
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <strong className="text-[#161412]">{formatDurationMs(plan.estimatedTotalMs)}</strong>
          <span className="text-[#787066]" aria-hidden="true">·</span>
          <span className="text-[#575148]">{plan.totalScrollDistancePx}px</span>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* TAB 1: CAPTURE SEQUENCE EDITOR */}
        {activeTab === 'sequence' && (
          <div
            role="tabpanel"
            id={`${instanceId}-panel-sequence`}
            aria-labelledby={`${instanceId}-tab-sequence`}
            className="space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xs font-semibold text-[#161412]">Video Timeline</h2>
                <p className="text-[11px] text-[#575148]">
                  Style: <span className="font-medium text-[#161412]">{formatModeLabel(globalScroll.mode)}</span>
                  {globalScroll.direction === 'custom' && ' · Custom directions'}
                </p>
              </div>
              {sections.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={addMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => setAddMenuOpen((v) => !v)}
                    className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#F7F4EC] border border-[#D6CFC1] rounded hover:bg-[#EFECE3] text-[#161412] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Add Step</span>
                  </button>
                  {addMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Add section to video timeline"
                      className="absolute right-0 mt-1 w-52 max-h-56 overflow-y-auto bg-[#FFFDF9] border border-[#E6E0D4] rounded-md shadow-lg py-1 z-20"
                    >
                      {sections.map((sec) => (
                        <button
                          key={sec.id}
                          type="button"
                          role="menuitem"
                          onClick={() => addSectionToSequence(sec)}
                          className="w-full px-3 py-2 text-left text-xs text-[#161412] hover:bg-[#F7F4EC] truncate cursor-pointer"
                        >
                          {sec.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Interactive Smooth Timeline Scrubber & Visual Preview Card */}
            {plan.steps.length > 0 && (
              <div className="p-2.5 rounded-lg border border-[#E6E0D4] bg-[#F7F4EC] space-y-2.5">
                {/* Transport Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleTimelinePlay}
                      aria-label={previewState === 'playing' ? 'Pause timeline preview' : 'Play timeline preview'}
                      className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 text-[11px] font-semibold bg-[#161412] text-[#FFFDF9] rounded hover:bg-[#2E2924] transition-colors cursor-pointer"
                    >
                      {previewState === 'playing' ? (
                        <Pause className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <Play className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{previewState === 'playing' ? 'Pause' : 'Play'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onResetTimeline}
                      title="Back to start (0.0s)"
                      aria-label="Reset timeline preview to 0.0s"
                      className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded border border-[#D6CFC1] bg-[#FFFDF9] text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="text-[11px] font-mono tabular-nums text-[#575148]">
                    <span className="font-semibold text-[#161412]">
                      {formatDurationMs(currentEval.clampedTimeMs)}
                    </span>{' '}
                    / {formatDurationMs(totalTimelineMs)}
                  </div>
                </div>

                {/* Scrubbable Proportional Segment Track */}
                <div className="space-y-1">
                  <div
                    ref={scrubberTrackRef}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      setIsScrubbing(true);
                      scrubFromPointerX(e.clientX);
                    }}
                    onPointerMove={(e) => {
                      if (!isScrubbing) return;
                      scrubFromPointerX(e.clientX);
                    }}
                    onPointerUp={(e) => {
                      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                      setIsScrubbing(false);
                    }}
                    onPointerCancel={() => setIsScrubbing(false)}
                    className="relative h-6 w-full rounded bg-[#EFECE3] overflow-visible cursor-ew-resize touch-none select-none flex items-center p-0.5"
                    title="Drag or click anywhere to scrub preview"
                  >
                    <div className="w-full h-full rounded-[3px] overflow-hidden flex gap-px">
                      {clientSegments.map((seg, i) => {
                        const pct = Math.max(
                          1.5,
                          (seg.durationMs / Math.max(1, totalTimelineMs)) * 100
                        );
                        const isActiveSeg = i === currentEval.segmentIndex;
                        const isPauseSeg = seg.type === 'pause';
                        return (
                          <div
                            key={`${seg.sectionId || 'seg'}_${i}`}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: isActiveSeg
                                ? '#C83E22'
                                : isPauseSeg
                                  ? '#D6CFC1'
                                  : TIMELINE_SWATCHES[i % TIMELINE_SWATCHES.length],
                              opacity: isPauseSeg && !isActiveSeg ? 0.68 : isActiveSeg ? 1 : 0.78,
                            }}
                            title={`${seg.sectionName || 'Step'} · ${formatDurationMs(seg.durationMs)}${
                              isPauseSeg ? ' (Pause)' : ` (${seg.speedPxPerSec} px/s)`
                            }`}
                            className="h-full transition-opacity"
                          />
                        );
                      })}
                    </div>

                    {/* Scrubber Playhead Needle */}
                    <div
                      aria-hidden="true"
                      style={{
                        left: `${scrubProgressPct}%`,
                      }}
                      className="absolute top-0 bottom-0 -translate-x-1/2 pointer-events-none flex flex-col items-center z-10"
                    >
                      <div className="w-2.5 h-2.5 rounded-full bg-[#161412] border-2 border-[#FFFDF9] shadow-sm -mt-1" />
                      <div className="w-0.5 flex-1 bg-[#161412]" />
                    </div>
                  </div>

                  {/* Keyboard Accessible Timeline Range Slider */}
                  <input
                    type="range"
                    min={0}
                    max={Math.round(totalTimelineMs)}
                    step={50}
                    value={Math.round(currentEval.clampedTimeMs)}
                    onChange={(e) => onScrubTimelineTime(Number(e.target.value))}
                    aria-label="Timeline scrubber"
                    className="w-full h-3 cursor-pointer"
                  />

                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-[#575148]">
                    <span className="truncate font-sans font-medium text-[#161412]">
                      {currentEval.segment?.sectionName || 'Ready to preview'}
                    </span>
                    <span className="shrink-0">
                      {scrollY}px · {currentEval.speedPxPerSec} px/s
                    </span>
                  </div>
                </div>

                {/* Inline Live Visual Preview Window */}
                {(() => {
                  const previewFrameWidth = 264;
                  const aspectRatio = Math.max(0.45, Math.min(1.6, viewportHeight / Math.max(320, viewportWidth)));
                  const frameHeight = Math.round(Math.min(132, Math.max(78, previewFrameWidth * aspectRatio * 0.62)));
                  const thumbScale = previewFrameWidth / Math.max(320, viewportWidth);
                  const clampedMaxY = Math.max(1, pageScrollHeight - viewportHeight);
                  const scrollRatio = Math.max(0, Math.min(1, scrollY / clampedMaxY));

                  return (
                    <div className="rounded border border-[#E6E0D4] bg-[#FFFDF9] overflow-hidden">
                      <div className="px-2 py-1 bg-[#F7F4EC] border-b border-[#E6E0D4] flex items-center justify-between text-[10px] text-[#575148]">
                        <span>Live Motion Window</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(scrollRatio * 100)}% down page
                        </span>
                      </div>
                      <div
                        style={{ height: frameHeight }}
                        className="relative w-full overflow-hidden bg-[#FFFDF9]"
                      >
                        {liveFrameSrc ? (
                          <img
                            src={liveFrameSrc}
                            alt="Live browser frame at current timeline spot"
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top select-none pointer-events-none"
                          />
                        ) : previewImageUrl ? (
                          <img
                            src={previewImageUrl}
                            alt="Live scrubbed timeline frame preview"
                            draggable={false}
                            referrerPolicy="no-referrer"
                            style={{
                              width: '100%',
                              transform: `translate3d(0, -${Math.round(scrollY * thumbScale)}px, 0)`,
                            }}
                            className="block max-w-none select-none pointer-events-none will-change-transform"
                          />
                        ) : (
                          <div className="relative h-full w-full p-2.5 bg-[#F7F4EC] overflow-hidden">
                            <div
                              style={{
                                transform: `translate3d(0, -${Math.round(scrollRatio * 96)}px, 0)`,
                              }}
                              className="space-y-1.5 will-change-transform"
                            >
                              {sequence.length > 0 ? (
                                sequence.map((step, idx) => (
                                  <div
                                    key={step.id}
                                    className={`px-2 py-1 rounded border text-[10px] truncate ${
                                      step.sectionId === currentEval.segment?.sectionId
                                        ? 'border-[#C83E22] bg-[#FEF2EE] text-[#C83E22] font-medium'
                                        : 'border-[#E6E0D4] bg-[#FFFDF9] text-[#575148]'
                                    }`}
                                  >
                                    {idx + 1}. {step.name}
                                  </div>
                                ))
                              ) : (
                                <>
                                  <div className="h-4 rounded bg-[#C83E22]/15 border border-[#C83E22]/30" />
                                  <div className="h-6 rounded bg-[#FFFDF9] border border-[#E6E0D4]" />
                                  <div className="h-5 rounded bg-[#FFFDF9] border border-[#E6E0D4]" />
                                  <div className="h-7 rounded bg-[#FFFDF9] border border-[#E6E0D4]" />
                                  <div className="h-5 rounded bg-[#FFFDF9] border border-[#E6E0D4]" />
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {globalScroll.mode !== 'section-based' ? (
              <div className="p-3.5 rounded-md border border-[#E6E0D4] bg-[#F7F4EC] space-y-2">
                <p className="text-xs font-medium text-[#161412]">
                  {globalScroll.mode === 'hero-only'
                    ? 'Hero Spotlight Active (No Scroll)'
                    : globalScroll.mode === 'continuous'
                      ? 'Smooth Continuous Glide Active'
                      : 'Step-by-Step Scroll Active'}
                </p>
                <p className="text-[11px] text-[#575148] leading-relaxed">
                  {globalScroll.mode === 'hero-only'
                    ? `Holds steady at ${globalScroll.startY ?? 0}px for ${((globalScroll.heroHoldMs ?? 5000) / 1000).toFixed(1)}s so load animations, background videos, or 3D canvases play smoothly. Adjust length in the Pace tab.`
                    : `${plan.steps[0]?.name} · Est. ${formatDurationMs(plan.estimatedTotalMs)}. Want custom speed for each section? Switch to “By Section” in the Pace tab.`}
                </p>
              </div>
            ) : sequence.length === 0 ? (
              <p className="text-xs text-[#575148] py-4 text-center">
                Open a website first to see timeline steps.
              </p>
            ) : (
              <div className="space-y-2">
                {sequence.map((item, idx) => {
                  const stepEst = plan.steps.find((s) => s.itemId === item.id);
                  const effSpeed = item.overrides?.speedPxPerSec ?? globalScroll.speedPxPerSec;
                  const effPause = item.overrides?.pauseAfterMs ?? globalScroll.pauseDurationMs;
                  const stepDir = item.overrides?.direction ?? 'down';

                  return (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragSeqIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragSeqIdx !== null && dragSeqIdx !== idx) {
                          reorderSeqItem(dragSeqIdx, idx);
                        }
                        setDragSeqIdx(null);
                      }}
                      onDragEnd={() => setDragSeqIdx(null)}
                      onClick={() => {
                        onSelectSection(item.sectionId);
                        const segMs = findSegmentStartTimeMs(clientSegments, item.sectionId);
                        if (segMs !== null) {
                          onScrubTimelineTime(segMs);
                        }
                      }}
                      className={`p-2.5 rounded-md border transition-colors cursor-pointer ${
                        item.sectionId === selectedSectionId
                          ? 'border-[#C83E22] bg-[#FEF2EE]'
                          : 'border-[#E6E0D4] bg-[#FFFDF9] hover:border-[#D6CFC1]'
                      } ${!item.included ? 'opacity-55' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex items-start gap-1.5 min-w-0">
                          <span
                            className="mt-0.5 text-[#787066] hover:text-[#161412] cursor-grab shrink-0 hidden sm:inline"
                            title="Drag to reorder"
                            aria-hidden="true"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <input
                            type="checkbox"
                            checked={item.included}
                            aria-label={`Include ${item.name}`}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => {
                              const copy = [...sequence];
                              copy[idx] = { ...item, included: !item.included };
                              onChangeSequence(copy);
                            }}
                            className="mt-0.5 w-4 h-4 accent-[#C83E22] cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#161412] truncate">
                              {idx + 1}. {item.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#575148]">
                              <span>{stepEst ? formatDurationMs(stepEst.totalDurationMs) : 'Skipped'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{stepEst?.scrollDistancePx ?? 0}px</span>
                            </div>
                          </div>
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-0.5 shrink-0"
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSeqItem(idx, 'up')}
                            title={`Move ${item.name} up`}
                            aria-label={`Move ${item.name} up`}
                            className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === sequence.length - 1}
                            onClick={() => moveSeqItem(idx, 'down')}
                            title={`Move ${item.name} down`}
                            aria-label={`Move ${item.name} down`}
                            className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateSeqItem(idx)}
                            title={`Duplicate ${item.name}`}
                            aria-label={`Duplicate ${item.name}`}
                            className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" aria-hidden="true" />
                          </button>
                          {item.hasCustomOverrides && (
                            <button
                              type="button"
                              onClick={() => resetSeqItemToGlobal(idx)}
                              title="Use main pace settings"
                              aria-label={`Reset ${item.name} to main pace`}
                              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-[#C83E22] hover:text-[#AE3218] hover:bg-[#FEF2EE] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removeSeqItem(idx)}
                            title={`Remove ${item.name}`}
                            aria-label={`Remove ${item.name}`}
                            className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-[#575148] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* Inline Quick Controls for Speed, Pause, Direction */}
                      {item.included && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-2 pt-2 border-t border-[#EFECE3] flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <label className="flex items-center gap-1 text-[#575148]">
                            <span>Speed</span>
                            <input
                              type="number"
                              min={40}
                              max={3000}
                              step={20}
                              value={effSpeed}
                              aria-label={`${item.name} scroll speed`}
                              onChange={(e) =>
                                updateSeqItemInlineOverride(idx, {
                                  speedPxPerSec: Math.max(40, Number(e.target.value) || 40),
                                })
                              }
                              className="w-16 min-h-[34px] lg:min-h-0 px-1.5 py-1 text-right font-mono bg-[#F7F4EC] border border-[#E6E0D4] rounded text-[#161412]"
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[#575148]">
                            <span>Pause</span>
                            <input
                              type="number"
                              min={0}
                              max={30000}
                              step={250}
                              value={effPause}
                              aria-label={`${item.name} pause duration`}
                              onChange={(e) =>
                                updateSeqItemInlineOverride(idx, {
                                  pauseAfterMs: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-16 min-h-[34px] lg:min-h-0 px-1.5 py-1 text-right font-mono bg-[#F7F4EC] border border-[#E6E0D4] rounded text-[#161412]"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              updateSeqItemInlineOverride(idx, {
                                direction: stepDir === 'down' ? 'up' : 'down',
                              })
                            }
                            title="Switch scroll direction"
                            aria-label={`Scroll direction for ${item.name}: ${stepDir}`}
                            className="min-h-[34px] lg:min-h-[28px] px-2.5 py-0.5 font-mono bg-[#F7F4EC] border border-[#E6E0D4] rounded text-[#161412] hover:bg-[#EFECE3] cursor-pointer"
                          >
                            {stepDir === 'up' ? '↑ Up' : '↓ Dn'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Breakdown footer */}
            <div className="pt-3 border-t border-[#E6E0D4] grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums text-[#575148]">
              <div>
                <div className="font-sans text-[#787066]">Scrolling</div>
                <div className="text-[#161412] font-medium">
                  {formatDurationMs(plan.totalScrollDurationMs)}
                </div>
              </div>
              <div>
                <div className="font-sans text-[#787066]">Pauses</div>
                <div className="text-[#161412] font-medium">
                  {formatDurationMs(plan.totalPauseDurationMs)}
                </div>
              </div>
              <div>
                <div className="font-sans text-[#787066]">Total</div>
                <div className="text-[#161412] font-semibold">
                  {formatDurationMs(plan.estimatedTotalMs)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PACE & SCROLL SETTINGS */}
        {activeTab === 'scroll' && (
          <div
            role="tabpanel"
            id={`${instanceId}-panel-scroll`}
            aria-labelledby={`${instanceId}-tab-scroll`}
            className="space-y-5"
          >
            {/* Quick Pace Styles */}
            <div className="space-y-2 pb-4 border-b border-[#E6E0D4]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#161412]">Quick Pace Styles</span>
                <span className="text-[11px] text-[#575148]">One-click feel</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {CAPTURE_PRESETS.map((preset) => {
                  const active = activePresetId === preset.id;
                  const spanFull = preset.id === 'hero-spotlight';
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onApplyPreset(preset.id)}
                      title={preset.description}
                      className={`min-h-[40px] lg:min-h-[34px] px-2.5 py-1.5 text-left rounded-md border text-[11px] font-medium transition-colors truncate cursor-pointer ${
                        spanFull ? 'col-span-2' : ''
                      } ${
                        active
                          ? 'bg-[#FEF2EE] border-[#C83E22] text-[#C83E22]'
                          : 'bg-[#FFFDF9] border-[#E6E0D4] text-[#161412] hover:border-[#D6CFC1]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* How It Scrolls */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#161412]">How It Scrolls</label>
              <div role="group" aria-label="How it scrolls" className="grid grid-cols-2 gap-1 bg-[#EFECE3] p-1 rounded-md">
                {(
                  [
                    { id: 'section-based', label: 'By Section' },
                    { id: 'continuous', label: 'Smooth Glide' },
                    { id: 'stepped', label: 'Step-by-Step' },
                    { id: 'hero-only', label: 'Hero Only' },
                  ] as { id: ScrollMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={globalScroll.mode === m.id}
                    onClick={() => onChangeGlobalScroll({ ...globalScroll, mode: m.id })}
                    className={`min-h-[38px] lg:min-h-[32px] py-1.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      globalScroll.mode === m.id
                        ? 'bg-[#FFFDF9] text-[#161412] shadow-xs'
                        : 'text-[#575148] hover:text-[#161412]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {globalScroll.mode === 'hero-only' ? (
              <div className="space-y-4">
                <div className="p-3 rounded-md bg-[#FEF2EE] border border-[#F5C7BA] text-[11px] text-[#7A2312] leading-relaxed">
                  Films from fresh page launch (0ms) in real time without scrolling—captures CSS load entrances, WebGL/3D scenes, and hero videos cleanly.
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#161412]">
                      Hero Hold Length
                    </label>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#161412]">
                      {((globalScroll.heroHoldMs ?? 5000) / 1000).toFixed(
                        (globalScroll.heroHoldMs ?? 5000) % 1000 === 0 ? 0 : 1
                      )}s
                    </span>
                  </div>

                  <input
                    type="range"
                    min={1000}
                    max={20000}
                    step={500}
                    value={globalScroll.heroHoldMs ?? 5000}
                    onChange={(e) =>
                      onChangeGlobalScroll({
                        ...globalScroll,
                        heroHoldMs: Number(e.target.value),
                      })
                    }
                    aria-label="Hero showcase duration slider"
                    className="w-full"
                  />

                  <div className="grid grid-cols-4 gap-1.5">
                    {[3000, 5000, 8000, 12000].map((ms) => {
                      const active = (globalScroll.heroHoldMs ?? 5000) === ms;
                      return (
                        <button
                          key={ms}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onChangeGlobalScroll({ ...globalScroll, heroHoldMs: ms })
                          }
                          className={`min-h-[32px] py-1 text-[11px] font-medium font-mono tabular-nums rounded border transition-colors cursor-pointer ${
                            active
                              ? 'border-[#C83E22] bg-[#FEF2EE] text-[#C83E22]'
                              : 'border-[#E6E0D4] text-[#575148] hover:text-[#161412]'
                          }`}
                        >
                          {ms / 1000}s
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E6E0D4] space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor={`${instanceId}-hero-start-y`} className="font-medium text-[#575148]">
                      Camera Start Offset (px)
                    </label>
                    <span className="font-mono tabular-nums text-[#787066]">
                      0px recommended
                    </span>
                  </div>
                  <input
                    id={`${instanceId}-hero-start-y`}
                    type="number"
                    min={0}
                    max={maxScrollY}
                    placeholder="0"
                    value={globalScroll.startY ?? ''}
                    onChange={(e) =>
                      onChangeGlobalScroll({
                        ...globalScroll,
                        startY: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                  />
                </div>
              </div>
            ) : (
              <>
                {/* Scroll Speed */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#161412]">Scrolling Speed</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={40}
                        max={3000}
                        step={10}
                        value={globalScroll.speedPxPerSec}
                        onChange={(e) =>
                          onChangeGlobalScroll({
                            ...globalScroll,
                            speedPxPerSec: Math.max(40, Math.min(3000, Number(e.target.value) || 40)),
                          })
                        }
                        className="w-16 px-1.5 py-0.5 text-right text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                      />
                      <span className="text-[11px] font-mono text-[#575148]">px/s</span>
                    </div>
                  </div>

                  <input
                    type="range"
                    min={60}
                    max={1600}
                    step={20}
                    value={Math.min(1600, globalScroll.speedPxPerSec)}
                    onChange={(e) =>
                      onChangeGlobalScroll({ ...globalScroll, speedPxPerSec: Number(e.target.value) })
                    }
                    aria-label="Scrolling speed slider"
                    className="w-full"
                  />

                  <div className="grid grid-cols-5 gap-1">
                    {SPEED_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          onChangeGlobalScroll({ ...globalScroll, speedPxPerSec: p.speed })
                        }
                        className={`py-1 text-[10px] font-medium rounded border transition-colors cursor-pointer ${
                          Math.abs(globalScroll.speedPxPerSec - p.speed) < 35
                            ? 'border-[#C83E22] bg-[#FEF2EE] text-[#C83E22]'
                            : 'border-[#E6E0D4] text-[#575148] hover:text-[#161412]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Step Distance */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#161412]">Distance Per Step</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={60}
                        max={3000}
                        step={20}
                        value={globalScroll.stepDistancePx}
                        onChange={(e) =>
                          onChangeGlobalScroll({
                            ...globalScroll,
                            stepDistancePx: Math.max(60, Number(e.target.value) || 200),
                          })
                        }
                        className="w-16 px-1.5 py-0.5 text-right text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                      />
                      <span className="text-[11px] font-mono text-[#575148]">px</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DISTANCE_PRESETS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          onChangeGlobalScroll({ ...globalScroll, stepDistancePx: d.px })
                        }
                        className={`py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                          globalScroll.stepDistancePx === d.px
                            ? 'border-[#C83E22] bg-[#FEF2EE] text-[#C83E22]'
                            : 'border-[#E6E0D4] text-[#575148] hover:text-[#161412]'
                        }`}
                      >
                        {d.label} ({d.px}px)
                      </button>
                    ))}
                  </div>
                </div>

                {/* Motion Feel & Direction */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#161412]">Motion Feel</label>
                    <select
                      value={globalScroll.easing}
                      onChange={(e) =>
                        onChangeGlobalScroll({
                          ...globalScroll,
                          easing: e.target.value as ScrollEasing,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412]"
                    >
                      <option value="smooth-bezier">Smooth &amp; Natural</option>
                      <option value="ease-in-out">Gentle Start &amp; Stop</option>
                      <option value="ease-out">Soft Landing</option>
                      <option value="ease-in">Gradual Start</option>
                      <option value="linear">Steady Even Speed</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#161412]">Direction</label>
                    <select
                      value={globalScroll.direction}
                      onChange={(e) => {
                        const dir = e.target.value as ScrollDirection;
                        onChangeGlobalScroll({ ...globalScroll, direction: dir });
                        if (dir === 'custom') {
                          onChangeTab('sequence');
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412]"
                    >
                      <option value="down">Top to Bottom</option>
                      <option value="up">Bottom to Top</option>
                      <option value="down-then-up">Down &amp; Back Up</option>
                      <option value="custom">Set Per Section</option>
                    </select>
                  </div>
                </div>

                {/* Pause Duration */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#161412]">Pause Per Section</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={30000}
                        step={250}
                        value={globalScroll.pauseDurationMs}
                        onChange={(e) =>
                          onChangeGlobalScroll({
                            ...globalScroll,
                            pauseDurationMs: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-16 px-1.5 py-0.5 text-right text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                      />
                      <span className="text-[11px] font-mono text-[#575148]">ms</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PAUSE_PRESETS.map((p) => (
                      <button
                        key={p.ms}
                        type="button"
                        onClick={() =>
                          onChangeGlobalScroll({ ...globalScroll, pauseDurationMs: p.ms })
                        }
                        className={`py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                          globalScroll.pauseDurationMs === p.ms
                            ? 'border-[#C83E22] bg-[#FEF2EE] text-[#C83E22]'
                            : 'border-[#E6E0D4] text-[#575148] hover:text-[#161412]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Start / End Positions & Top / Bottom Padding */}
                <div className="pt-2 border-t border-[#E6E0D4] space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#575148]">Where to Start &amp; Stop</span>
                      <span className="font-mono tabular-nums text-[#787066]">Max {maxScrollY}px</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-[#575148] mb-1">From Top (px)</label>
                        <input
                          type="number"
                          min={0}
                          max={maxScrollY}
                          placeholder="0"
                          value={globalScroll.startY ?? ''}
                          onChange={(e) =>
                            onChangeGlobalScroll({
                              ...globalScroll,
                              startY: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#575148] mb-1">To Bottom (px)</label>
                        <input
                          type="number"
                          min={0}
                          max={maxScrollY}
                          placeholder={String(maxScrollY)}
                          value={globalScroll.endY ?? ''}
                          onChange={(e) =>
                            onChangeGlobalScroll({
                              ...globalScroll,
                              endY: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                        />
                      </div>
                    </div>
                    {maxScrollY > 0 && (
                      <input
                        type="range"
                        min={0}
                        max={maxScrollY}
                        value={globalScroll.endY ?? maxScrollY}
                        onChange={(e) =>
                          onChangeGlobalScroll({
                            ...globalScroll,
                            endY: Number(e.target.value),
                          })
                        }
                        aria-label="Stop position slider"
                        className="w-full"
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-[#575148] mb-1">
                        Wait at Very Top (ms)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={globalScroll.topPaddingPauseMs}
                        onChange={(e) =>
                          onChangeGlobalScroll({
                            ...globalScroll,
                            topPaddingPauseMs: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#575148] mb-1">
                        Wait at Very Bottom (ms)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={globalScroll.bottomPaddingPauseMs}
                        onChange={(e) =>
                          onChangeGlobalScroll({
                            ...globalScroll,
                            bottomPaddingPauseMs: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: PER-SECTION SETTINGS */}
        {activeTab === 'section' && (
          <div
            role="tabpanel"
            id={`${instanceId}-panel-section`}
            aria-labelledby={`${instanceId}-tab-section`}
            className="space-y-4"
          >
            {!selectedSection ? (
              <div className="p-5 text-center border border-dashed border-[#D6CFC1] rounded-md space-y-1.5">
                <p className="text-xs font-semibold text-[#161412]">Pick a Section to Customize</p>
                <p className="text-[11px] text-[#575148]">
                  Click any section on the left panel or preview to give it a custom speed, longer pause, or direction.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E6E0D4]">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-[#161412] truncate">
                      {selectedSection.name}
                    </h3>
                    <p className="text-[11px] font-mono tabular-nums text-[#575148]">
                      {selectedSection.startY}–{selectedSection.endY}px ({selectedSection.height}px)
                    </p>
                  </div>
                  {selectedSection.hasCustomOverrides && (
                    <button
                      type="button"
                      onClick={() => onResetSectionOverride(selectedSection.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#C83E22] hover:bg-[#FEF2EE] rounded cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                {/* Section Speed */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[#161412]">Section Speed (px/s)</label>
                    <span className="text-[11px] text-[#575148]">
                      Default: {globalScroll.speedPxPerSec}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={40}
                    max={3000}
                    placeholder={`Use default (${globalScroll.speedPxPerSec})`}
                    value={currentOverride.speedPxPerSec ?? ''}
                    onChange={(e) =>
                      onUpdateSectionOverride(selectedSection.id, {
                        ...currentOverride,
                        speedPxPerSec:
                          e.target.value === '' ? undefined : Math.max(40, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                  />
                </div>

                {/* Explicit Duration */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#161412]">
                    Fixed Time on Section (ms)
                  </label>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    placeholder="Calculated from speed"
                    value={currentOverride.durationMs ?? ''}
                    onChange={(e) =>
                      onUpdateSectionOverride(selectedSection.id, {
                        ...currentOverride,
                        durationMs:
                          e.target.value === '' ? null : Math.max(100, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                  />
                </div>

                {/* Pauses Before & After */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#161412] mb-1">
                      Pause Before (ms)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={250}
                      placeholder="0"
                      value={currentOverride.pauseBeforeMs ?? ''}
                      onChange={(e) =>
                        onUpdateSectionOverride(selectedSection.id, {
                          ...currentOverride,
                          pauseBeforeMs:
                            e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#161412] mb-1">
                      Pause After (ms)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={250}
                      placeholder={`Default (${globalScroll.pauseDurationMs})`}
                      value={currentOverride.pauseAfterMs ?? ''}
                      onChange={(e) =>
                        onUpdateSectionOverride(selectedSection.id, {
                          ...currentOverride,
                          pauseAfterMs:
                            e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                    />
                  </div>
                </div>

                {/* Capture Start & End Y */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#161412] mb-1">
                      Section Top (px)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(selectedSection.startY)}
                      value={currentOverride.captureStartY ?? ''}
                      onChange={(e) =>
                        onUpdateSectionOverride(selectedSection.id, {
                          ...currentOverride,
                          captureStartY:
                            e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#161412] mb-1">
                      Section Bottom (px)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(selectedSection.endY)}
                      value={currentOverride.captureEndY ?? ''}
                      onChange={(e) =>
                        onUpdateSectionOverride(selectedSection.id, {
                          ...currentOverride,
                          captureEndY:
                            e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                    />
                  </div>
                </div>

                {/* Easing, Direction & Behavior */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-[#161412] mb-1">
                        Motion Feel
                      </label>
                      <select
                        value={currentOverride.easing ?? ''}
                        onChange={(e) =>
                          onUpdateSectionOverride(selectedSection.id, {
                            ...currentOverride,
                            easing:
                              e.target.value === ''
                                ? undefined
                                : (e.target.value as ScrollEasing),
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                      >
                        <option value="">Same as Main</option>
                        <option value="smooth-bezier">Smooth &amp; Natural</option>
                        <option value="ease-in-out">Gentle Start &amp; Stop</option>
                        <option value="ease-out">Soft Landing</option>
                        <option value="ease-in">Gradual Start</option>
                        <option value="linear">Steady Speed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#161412] mb-1">
                        Direction
                      </label>
                      <select
                        value={currentOverride.direction ?? 'down'}
                        onChange={(e) =>
                          onUpdateSectionOverride(selectedSection.id, {
                            ...currentOverride,
                            direction: e.target.value as 'down' | 'up',
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                      >
                        <option value="down">Down (Top → Bottom)</option>
                        <option value="up">Up (Bottom → Top)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#161412] mb-1">
                      How to Show This Section
                    </label>
                    <select
                      value={currentOverride.behavior ?? 'scroll-through'}
                      onChange={(e) =>
                        onUpdateSectionOverride(selectedSection.id, {
                          ...currentOverride,
                          behavior: e.target.value as SectionRecordingBehavior,
                        })
                      }
                      className="w-full min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                    >
                      <option value="scroll-through">Scroll smoothly through section</option>
                      <option value="pause-only">Jump &amp; hold steady on view</option>
                      <option value="jump-and-pause">Quick glide &amp; pause</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-1 min-h-[32px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(currentOverride.reverseScroll)}
                    onChange={(e) =>
                      onUpdateSectionOverride(selectedSection.id, {
                        ...currentOverride,
                        reverseScroll: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#C83E22]"
                  />
                  <span className="text-xs text-[#161412]">
                    Scroll back up once at the end of this section
                  </span>
                </label>
              </>
            )}
          </div>
        )}

        {/* TAB 4: FRAME & EXPORT SETTINGS */}
        {activeTab === 'output' && (
          <div
            role="tabpanel"
            id={`${instanceId}-panel-output`}
            aria-labelledby={`${instanceId}-tab-output`}
            className="space-y-5"
          >
            {/* Video Encoding */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-[#161412]">Video File (MP4)</h2>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#575148] mb-1">
                    Smoothness (FPS)
                  </label>
                  <select
                    value={output.fps}
                    onChange={(e) =>
                      onChangeOutput({ ...output, fps: Number(e.target.value) as 24 | 30 | 60 })
                    }
                    className="w-full min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                  >
                    <option value={24}>24 fps (Film)</option>
                    <option value={30}>30 fps (Standard)</option>
                    <option value={60}>60 fps (Ultra Smooth)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#575148] mb-1">
                    Video Size
                  </label>
                  <select
                    value={output.resolution}
                    onChange={(e) =>
                      onChangeOutput({
                        ...output,
                        resolution: e.target.value as OutputConfig['resolution'],
                      })
                    }
                    className="w-full min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                  >
                    <option value="match-viewport">Match Screen Size</option>
                    <option value="1920x1080">1920 × 1080 (YouTube / 16:9)</option>
                    <option value="1080x1920">1080 × 1920 (Reels / TikTok 9:16)</option>
                    <option value="1080x1080">1080 × 1080 (Square 1:1)</option>
                    <option value="1080x1350">1080 × 1350 (Portrait 4:5)</option>
                    <option value="1440x900">1440 × 900 (Laptop)</option>
                    <option value="1280x720">1280 × 720 (HD 720p)</option>
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-[#575148]">
                Fits neatly inside your chosen dimensions without cutting off page edges.
              </p>
            </div>

            {/* Device Frame & Backdrop */}
            {(() => {
              const framing = normalizeStudioFraming(output.framing);
              const updateFraming = (patch: Partial<StudioFramingConfig>) =>
                onChangeOutput({
                  ...output,
                  framing: { ...framing, ...patch },
                });

              const deskScenes = STUDIO_BACKDROPS.filter((b) => b.isDeskScene);
              const gradientBackdrops = STUDIO_BACKDROPS.filter((b) => !b.isDeskScene);
              const workstationPresets = STUDIO_FRAMING_QUICK_PRESETS.filter(
                (p) => p.recommendedResolution === '1080x1920'
              );
              const standardPresets = STUDIO_FRAMING_QUICK_PRESETS.filter(
                (p) => !p.recommendedResolution
              );

              return (
                <div className="pt-4 border-t border-[#E6E0D4] space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#161412]">
                      Device Frame &amp; Backdrop
                    </h3>
                    <span className="text-[10px] font-mono text-[#575148]">
                      {framing.deviceFrame === 'none' ? 'Off' : 'On'}
                    </span>
                  </div>

                  {/* 9:16 Developer Desk Looks */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#161412]">
                        9:16 Developer Workstations
                      </span>
                      <span className="text-[10px] font-mono text-[#787066]">Sets 1080×1920</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {workstationPresets.map((preset) => {
                        const isActive =
                          preset.framing.deviceFrame === framing.deviceFrame &&
                          preset.framing.backdrop === framing.backdrop;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              onChangeOutput({
                                ...output,
                                resolution: preset.recommendedResolution ?? output.resolution,
                                framing: { ...preset.framing },
                              })
                            }
                            aria-pressed={isActive}
                            title={preset.description}
                            className={`min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded border text-left transition-colors truncate cursor-pointer ${
                              isActive
                                ? 'bg-[#161412] text-[#FFFDF9] border-[#161412]'
                                : 'bg-[#F7F4EC] text-[#161412] border-[#E6E0D4] hover:bg-[#EFECE3]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Clean UI Framing Looks */}
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-[#575148]">
                      Clean Screen &amp; Browser Looks
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {standardPresets.map((preset) => {
                        const isActive =
                          preset.framing.deviceFrame === framing.deviceFrame &&
                          (preset.framing.deviceFrame === 'none' ||
                            preset.framing.backdrop === framing.backdrop);
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              onChangeOutput({
                                ...output,
                                framing: { ...preset.framing },
                              })
                            }
                            aria-pressed={isActive}
                            title={preset.description}
                            className={`min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded border text-left transition-colors truncate cursor-pointer ${
                              isActive
                                ? 'bg-[#161412] text-[#FFFDF9] border-[#161412]'
                                : 'bg-[#F7F4EC] text-[#161412] border-[#E6E0D4] hover:bg-[#EFECE3]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Frame Style Selector */}
                  <div>
                    <label
                      htmlFor={`${instanceId}-device-frame`}
                      className="block text-[11px] font-medium text-[#575148] mb-1"
                    >
                      Frame Style
                    </label>
                    <select
                      id={`${instanceId}-device-frame`}
                      value={framing.deviceFrame}
                      onChange={(e) =>
                        updateFraming({
                          deviceFrame: e.target.value as StudioDeviceFrame,
                        })
                      }
                      className="w-full min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                    >
                      <option value="none">None (Full Screen Page)</option>
                      <optgroup label="Developer Workstations (Straight-On)">
                        <option value="workstation-laptop">MacBook Pro (Space Black)</option>
                        <option value="workstation-monitor">Studio Display (Silver Monitor)</option>
                        <option value="workstation-minimal">Silver Aluminum Laptop</option>
                        <option value="workstation-phone">Phone on Desk Dock</option>
                      </optgroup>
                      <optgroup label="Clean Browser &amp; Mobile">
                        <option value="minimal">Clean Rounded Card</option>
                        <option value="browser-light">Light Browser Window</option>
                        <option value="browser-dark">Dark Browser Window</option>
                        <option value="phone-dark">Dark Phone Mockup</option>
                        <option value="phone-light">Silver Phone Mockup</option>
                      </optgroup>
                    </select>
                  </div>

                  {framing.deviceFrame !== 'none' && (
                    <>
                      {/* Developer Desk Scene Swatches */}
                      <div>
                        <span className="block text-[11px] font-medium text-[#575148] mb-1.5">
                          Developer Desk Scenes
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {deskScenes.map((b) => {
                            const selected = framing.backdrop === b.id;
                            const thumbSrc = getWorkstationBackdropSrc(b.id);
                            return (
                              <button
                                key={b.id}
                                type="button"
                                aria-label={b.label}
                                title={b.label}
                                aria-pressed={selected}
                                onClick={() =>
                                  updateFraming({ backdrop: b.id as StudioBackdropId })
                                }
                                style={{ background: b.cssGradient }}
                                className={`relative h-14 rounded overflow-hidden border transition-transform cursor-pointer text-left ${
                                  selected
                                    ? 'border-[#C83E22] ring-2 ring-[#C83E22] ring-offset-1 scale-[1.02]'
                                    : 'border-[#D6CFC1] hover:scale-[1.02]'
                                }`}
                              >
                                {thumbSrc && (
                                  <img
                                    src={thumbSrc}
                                    alt={b.label}
                                    draggable={false}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                )}
                                <span className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 text-[9px] font-medium text-white bg-black/55 truncate">
                                  {b.label.replace(' Desk', '')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Gradient Backdrop Palette Swatches */}
                      <div>
                        <span className="block text-[11px] font-medium text-[#575148] mb-1.5">
                          Studio Color Backdrops
                        </span>
                        <div className="grid grid-cols-4 gap-2">
                          {gradientBackdrops.map((b) => {
                            const selected = framing.backdrop === b.id;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                aria-label={b.label}
                                title={b.label}
                                aria-pressed={selected}
                                onClick={() =>
                                  updateFraming({ backdrop: b.id as StudioBackdropId })
                                }
                                style={{ background: b.cssGradient }}
                                className={`h-8 rounded border transition-transform cursor-pointer ${
                                  selected
                                    ? 'border-[#C83E22] ring-2 ring-[#C83E22] ring-offset-1 scale-[1.03]'
                                    : 'border-[#D6CFC1] hover:scale-[1.02]'
                                }`}
                              />
                            );
                          })}
                        </div>
                      </div>

                      {/* Padding & Corner Radius Sliders */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="font-medium text-[#575148]">Space</span>
                            <span className="font-mono tabular-nums text-[#161412]">
                              {framing.paddingPct}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={3}
                            max={22}
                            step={1}
                            value={framing.paddingPct}
                            onChange={(e) =>
                              updateFraming({ paddingPct: Number(e.target.value) })
                            }
                            aria-label="Space around frame percentage"
                            className="w-full"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="font-medium text-[#575148]">Corners</span>
                            <span className="font-mono tabular-nums text-[#161412]">
                              {framing.borderRadiusPx}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={40}
                            step={2}
                            value={framing.borderRadiusPx}
                            onChange={(e) =>
                              updateFraming({ borderRadiusPx: Number(e.target.value) })
                            }
                            aria-label="Frame corner roundness"
                            className="w-full"
                          />
                        </div>
                      </div>

                      {/* Drop Shadow Level */}
                      <div>
                        <span className="block text-[11px] font-medium text-[#575148] mb-1">
                          Shadow Depth
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'none', label: 'None' },
                              { id: 'soft', label: 'Soft' },
                              { id: 'elevated', label: 'Deep' },
                            ] as Array<{ id: StudioShadowLevel; label: string }>
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={framing.shadowIntensity === opt.id}
                              onClick={() => updateFraming({ shadowIntensity: opt.id })}
                              className={`min-h-[32px] py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                                framing.shadowIntensity === opt.id
                                  ? 'bg-[#161412] text-[#FFFDF9] border-[#161412]'
                                  : 'bg-[#F7F4EC] text-[#575148] border-[#E6E0D4] hover:text-[#161412]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(framing.deviceFrame === 'browser-light' ||
                        framing.deviceFrame === 'browser-dark') && (
                        <label className="flex items-center gap-2 min-h-[32px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={framing.showAddressBarUrl}
                            onChange={(e) =>
                              updateFraming({ showAddressBarUrl: e.target.checked })
                            }
                            className="w-4 h-4 accent-[#C83E22]"
                          />
                          <span className="text-xs text-[#161412]">
                            Show website address in top bar
                          </span>
                        </label>
                      )}
                    </>
                  )}
                </div>
              );
            })()}

            {/* Live Browser Animation Mode */}
            <div className="pt-4 border-t border-[#E6E0D4] space-y-3">
              <h3 className="text-xs font-semibold text-[#161412]">Page Loading &amp; Animations</h3>
              <div className="p-2.5 rounded-md bg-[#FEF2EE] border border-[#F5C7BA] text-[11px] text-[#7A2312] leading-relaxed">
                Video recording always launches a fresh live Chromium session at <strong className="font-mono">0px</strong>—it never turns a screenshot into a video.
              </div>
              <div>
                <label
                  htmlFor={`${instanceId}-scroll-animation-mode`}
                  className="block text-[11px] font-medium text-[#575148] mb-1"
                >
                  Scroll Animations
                </label>
                <select
                  id={`${instanceId}-scroll-animation-mode`}
                  value={readiness.scrollAnimationMode || 'live-reveal'}
                  onChange={(e) =>
                    onChangeReadiness({
                      ...readiness,
                      scrollAnimationMode: e.target.value as ScrollAnimationCaptureMode,
                    })
                  }
                  className="w-full min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                >
                  <option value="live-reveal">Play Animations Live (Recommended)</option>
                  <option value="pre-scroll-assets">Load Whole Page First</option>
                </select>
                <p className="text-[11px] text-[#575148] mt-1 leading-relaxed">
                  {(readiness.scrollAnimationMode || 'live-reveal') === 'live-reveal'
                    ? 'Triggers entrance reveals naturally on camera as the video glides down the page.'
                    : 'Scrolls down once before recording so heavy image galleries finish loading ahead of time.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#575148] mb-1">
                    Max Page Wait (ms)
                  </label>
                  <input
                    type="number"
                    min={5000}
                    max={45000}
                    step={1000}
                    value={readiness.maxTimeoutMs}
                    onChange={(e) =>
                      onChangeReadiness({
                        ...readiness,
                        maxTimeoutMs: Math.max(5000, Number(e.target.value) || 15000),
                      })
                    }
                    className="w-full min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#575148] mb-1">
                    Settle Wait (ms)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={4000}
                    step={100}
                    value={readiness.extraSettleMs}
                    onChange={(e) =>
                      onChangeReadiness({
                        ...readiness,
                        extraSettleMs: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-xs font-mono bg-[#F7F4EC] border border-[#D6CFC1] rounded text-[#161412]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 min-h-[32px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={readiness.waitForImages}
                    onChange={(e) =>
                      onChangeReadiness({ ...readiness, waitForImages: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#C83E22]"
                  />
                  <span className="text-xs text-[#161412]">Make sure photos load cleanly</span>
                </label>
                <label className="flex items-center gap-2 min-h-[32px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={readiness.waitForFonts}
                    onChange={(e) =>
                      onChangeReadiness({ ...readiness, waitForFonts: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#C83E22]"
                  />
                  <span className="text-xs text-[#161412]">Wait for custom page fonts</span>
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Guided Next-Step & Create Video Footer */}
      {onStartRecording && (
        <div className="px-4 py-3 border-t border-[#E6E0D4] bg-[#F7F4EC] flex items-center gap-2 shrink-0">
          {activeTab === 'sequence' && (
            <button
              type="button"
              onClick={() => onChangeTab('scroll')}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#161412] bg-[#FFFDF9] border border-[#D6CFC1] rounded-md hover:bg-[#EFECE3] transition-colors whitespace-nowrap cursor-pointer"
            >
              Next: Pace →
            </button>
          )}
          {(activeTab === 'scroll' || activeTab === 'section') && (
            <button
              type="button"
              onClick={() => onChangeTab('output')}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#161412] bg-[#FFFDF9] border border-[#D6CFC1] rounded-md hover:bg-[#EFECE3] transition-colors whitespace-nowrap cursor-pointer"
            >
              Next: Frame →
            </button>
          )}
          <button
            type="button"
            disabled={!canRecord || isRecording}
            onClick={onStartRecording}
            className="flex-1 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#C83E22] text-white hover:bg-[#AE3218] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            {isRecording ? 'Recording…' : 'Record Video'}
          </button>
        </div>
      )}
    </aside>
  );
}
