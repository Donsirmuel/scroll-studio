import { DEFAULT_STUDIO_FRAMING } from './studioFraming';
import type {
  CaptureSequenceItem,
  DetectedSection,
  GlobalScrollConfig,
  OutputConfig,
  ReadinessConfig,
  ScreenshotConfig,
  StudioDefaults,
  ViewportConfig,
} from '../types/scrollstudio';

export const VIEWPORT_PRESETS: Record<
  ViewportConfig['preset'],
  { label: string; width: number; height: number }
> = {
  desktop: { label: 'Desktop', width: 1440, height: 900 },
  laptop: { label: 'Laptop', width: 1280, height: 800 },
  tablet: { label: 'Tablet', width: 768, height: 1024 },
  mobile: { label: 'Mobile', width: 390, height: 844 },
  custom: { label: 'Custom', width: 1440, height: 900 },
};

export const SPEED_PRESETS = [
  { id: 'very-slow', label: 'Very slow', speed: 120 },
  { id: 'slow', label: 'Slow', speed: 260 },
  { id: 'normal', label: 'Normal', speed: 480 },
  { id: 'fast', label: 'Fast', speed: 820 },
  { id: 'very-fast', label: 'Very fast', speed: 1350 },
] as const;

export const DISTANCE_PRESETS = [
  { id: 'small', label: 'Small', px: 220 },
  { id: 'medium', label: 'Medium', px: 480 },
  { id: 'large', label: 'Large', px: 820 },
] as const;

export const PAUSE_PRESETS = [
  { label: 'No pause', ms: 0 },
  { label: '1s', ms: 1000 },
  { label: '2s', ms: 2000 },
  { label: '3s', ms: 3000 },
  { label: '5s', ms: 5000 },
  { label: '10s', ms: 10000 },
] as const;

export const CAPTURE_PRESETS = [
  {
    id: 'editorial-showcase',
    name: 'Showcase Pause',
    description: 'Smooth glide that pauses 2s at each section so viewers can read',
    globalScroll: {
      mode: 'section-based' as const,
      speedPxPerSec: 360,
      stepDistancePx: 480,
      easing: 'smooth-bezier' as const,
      direction: 'down' as const,
      pauseDurationMs: 2000,
      topPaddingPauseMs: 800,
      bottomPaddingPauseMs: 1200,
    },
  },
  {
    id: 'portfolio-deep-dive',
    name: 'Slow Gallery',
    description: 'Gentle unhurried pace with 3s pauses for portfolios & case studies',
    globalScroll: {
      mode: 'section-based' as const,
      speedPxPerSec: 200,
      stepDistancePx: 360,
      easing: 'ease-in-out' as const,
      direction: 'down' as const,
      pauseDurationMs: 3000,
      topPaddingPauseMs: 1000,
      bottomPaddingPauseMs: 1500,
    },
  },
  {
    id: 'smooth-continuous',
    name: 'Steady Glide',
    description: 'Clean non-stop scroll from top to bottom with zero pauses',
    globalScroll: {
      mode: 'continuous' as const,
      speedPxPerSec: 440,
      stepDistancePx: 480,
      easing: 'linear' as const,
      direction: 'down' as const,
      pauseDurationMs: 0,
      topPaddingPauseMs: 600,
      bottomPaddingPauseMs: 800,
    },
  },
  {
    id: 'stepped-cadence',
    name: 'Step-by-Step',
    description: 'Jumps cleanly down screen by screen with 1.5s pauses',
    globalScroll: {
      mode: 'stepped' as const,
      speedPxPerSec: 650,
      stepDistancePx: 520,
      easing: 'ease-out' as const,
      direction: 'down' as const,
      pauseDurationMs: 1500,
      topPaddingPauseMs: 500,
      bottomPaddingPauseMs: 800,
    },
  },
  {
    id: 'hero-spotlight',
    name: 'Hero Spotlight (No Scroll)',
    description: 'Holds steady at the top for 5s so hero load animations, WebGL, or video loops shine',
    globalScroll: {
      mode: 'hero-only' as const,
      speedPxPerSec: 420,
      stepDistancePx: 480,
      easing: 'smooth-bezier' as const,
      direction: 'down' as const,
      pauseDurationMs: 1500,
      heroHoldMs: 5000,
      topPaddingPauseMs: 0,
      bottomPaddingPauseMs: 0,
    },
  },
];

export const DEFAULT_VIEWPORT: ViewportConfig = {
  preset: 'desktop',
  width: 1440,
  height: 900,
  deviceScaleFactor: 1,
};

export const DEFAULT_READINESS: ReadinessConfig = {
  maxTimeoutMs: 18000,
  waitForNetworkIdle: true,
  waitForImages: true,
  waitForFonts: true,
  extraSettleMs: 700,
  scrollAnimationMode: 'live-reveal',
};

export const DEFAULT_GLOBAL_SCROLL: GlobalScrollConfig = {
  mode: 'section-based',
  speedPxPerSec: 420,
  stepDistancePx: 480,
  easing: 'smooth-bezier',
  direction: 'down',
  pauseDurationMs: 1500,
  heroHoldMs: 5000,
  startY: null,
  endY: null,
  topPaddingPauseMs: 700,
  bottomPaddingPauseMs: 1000,
};

export const DEFAULT_OUTPUT: OutputConfig = {
  format: 'mp4',
  codec: 'h264',
  fps: 30,
  resolution: 'match-viewport',
  includeAudio: false,
  framing: { ...DEFAULT_STUDIO_FRAMING },
};

export const DEFAULT_SCREENSHOT: ScreenshotConfig = {
  format: 'png',
  jpegQuality: 90,
  preScrollForLazyLoad: true,
};

export const DEFAULT_STUDIO_SETTINGS: StudioDefaults = {
  viewport: DEFAULT_VIEWPORT,
  readiness: DEFAULT_READINESS,
  globalScroll: DEFAULT_GLOBAL_SCROLL,
  output: DEFAULT_OUTPUT,
  screenshot: DEFAULT_SCREENSHOT,
};

export interface SequenceStepEstimate {
  itemId: string;
  sectionId: string;
  name: string;
  scrollDistancePx: number;
  speedPxPerSec: number;
  pauseBeforeMs: number;
  scrollDurationMs: number;
  pauseAfterMs: number;
  totalDurationMs: number;
  startY: number;
  endY: number;
}

export interface SequencePlanSummary {
  steps: SequenceStepEstimate[];
  totalScrollDistancePx: number;
  totalScrollDurationMs: number;
  totalPauseDurationMs: number;
  overheadMs: number;
  estimatedTotalMs: number;
}

export function clampScrollRange(
  startY: number,
  endY: number,
  maxScrollY: number
): { startY: number; endY: number } {
  const safeMax = Math.max(0, maxScrollY);
  const clampedStart = Math.max(0, Math.min(safeMax, startY));
  const clampedEnd = Math.max(0, Math.min(safeMax, endY));
  return { startY: clampedStart, endY: clampedEnd };
}

export function buildSequenceFromSections(sections: DetectedSection[]): CaptureSequenceItem[] {
  return sections.map((section) => ({
    id: `seq_${section.id}_${Math.random().toString(36).slice(2, 6)}`,
    sectionId: section.id,
    name: section.name,
    startY: section.startY,
    endY: section.endY,
    included: section.included,
    overrides: { ...section.overrides },
    hasCustomOverrides: section.hasCustomOverrides,
  }));
}

export function estimateSequencePlan(
  sequence: CaptureSequenceItem[],
  globalScroll: GlobalScrollConfig,
  pageScrollHeight: number,
  viewportHeight: number
): SequencePlanSummary {
  const maxScrollY = Math.max(0, pageScrollHeight - viewportHeight);
  const overheadMs = 450; // recording start/end framing buffer

  if (globalScroll.mode === 'hero-only') {
    const heroY = Math.max(0, Math.min(maxScrollY, globalScroll.startY ?? 0));
    const holdMs = Math.max(1000, Math.min(20000, globalScroll.heroHoldMs ?? 5000));
    const secLabel = `${(holdMs / 1000).toFixed(holdMs % 1000 === 0 ? 0 : 1)}s`;
    return {
      steps: [
        {
          itemId: 'hero-only-pass',
          sectionId: 'hero-only',
          name: `Hero Spotlight (${secLabel} hold)`,
          scrollDistancePx: 0,
          speedPxPerSec: 0,
          pauseBeforeMs: 0,
          scrollDurationMs: 0,
          pauseAfterMs: holdMs,
          totalDurationMs: holdMs,
          startY: heroY,
          endY: heroY,
        },
      ],
      totalScrollDistancePx: 0,
      totalScrollDurationMs: 0,
      totalPauseDurationMs: holdMs,
      overheadMs: 250,
      estimatedTotalMs: holdMs + 250,
    };
  }

  if (globalScroll.mode === 'continuous') {
    const start = Math.max(0, Math.min(maxScrollY, globalScroll.startY ?? 0));
    const end = Math.max(0, Math.min(maxScrollY, globalScroll.endY ?? maxScrollY));
    const singlePassDist = Math.abs(end - start);
    const totalDist = globalScroll.direction === 'down-then-up' ? singlePassDist * 2 : singlePassDist;
    const speed = Math.max(40, globalScroll.speedPxPerSec);
    const scrollMs = (totalDist / speed) * 1000;
    const pauseMs = globalScroll.topPaddingPauseMs + globalScroll.bottomPaddingPauseMs;

    return {
      steps: [
        {
          itemId: 'continuous-pass',
          sectionId: 'continuous',
          name:
            globalScroll.direction === 'down-then-up'
              ? 'Continuous Down & Return'
              : globalScroll.direction === 'up'
                ? 'Continuous Upward Glide'
                : 'Continuous Page Glide',
          scrollDistancePx: totalDist,
          speedPxPerSec: speed,
          pauseBeforeMs: globalScroll.topPaddingPauseMs,
          scrollDurationMs: scrollMs,
          pauseAfterMs: globalScroll.bottomPaddingPauseMs,
          totalDurationMs: scrollMs + pauseMs,
          startY: start,
          endY: end,
        },
      ],
      totalScrollDistancePx: totalDist,
      totalScrollDurationMs: scrollMs,
      totalPauseDurationMs: pauseMs,
      overheadMs,
      estimatedTotalMs: scrollMs + pauseMs + overheadMs,
    };
  }

  if (globalScroll.mode === 'stepped') {
    const start = Math.max(0, Math.min(maxScrollY, globalScroll.startY ?? 0));
    const end = Math.max(0, Math.min(maxScrollY, globalScroll.endY ?? maxScrollY));
    const totalDist = Math.abs(end - start);
    const stepPx = Math.max(60, globalScroll.stepDistancePx);
    const numSteps = Math.max(1, Math.ceil(totalDist / stepPx));
    const speed = Math.max(40, globalScroll.speedPxPerSec);
    const scrollMs = (totalDist / speed) * 1000;
    const stepPauses = numSteps * globalScroll.pauseDurationMs;
    const paddingPauses = globalScroll.topPaddingPauseMs + globalScroll.bottomPaddingPauseMs;
    const totalPauseMs = stepPauses + paddingPauses;
    const factor = globalScroll.direction === 'down-then-up' ? 2 : 1;

    return {
      steps: [
        {
          itemId: 'stepped-pass',
          sectionId: 'stepped',
          name: `Stepped Scroll (${numSteps} steps of ${stepPx}px)`,
          scrollDistancePx: totalDist * factor,
          speedPxPerSec: speed,
          pauseBeforeMs: globalScroll.topPaddingPauseMs,
          scrollDurationMs: scrollMs * factor,
          pauseAfterMs: stepPauses * factor + globalScroll.bottomPaddingPauseMs,
          totalDurationMs: (scrollMs + stepPauses) * factor + paddingPauses,
          startY: start,
          endY: end,
        },
      ],
      totalScrollDistancePx: totalDist * factor,
      totalScrollDurationMs: scrollMs * factor,
      totalPauseDurationMs: totalPauseMs,
      overheadMs,
      estimatedTotalMs: (scrollMs + stepPauses) * factor + paddingPauses + overheadMs,
    };
  }

  // Section-based mode (default)
  const activeItems = sequence.filter((item) => item.included);
  const orderedItems =
    globalScroll.direction === 'up'
      ? [...activeItems].reverse()
      : globalScroll.direction === 'down-then-up'
        ? [...activeItems, ...[...activeItems].reverse().slice(1)]
        : activeItems;

  const steps: SequenceStepEstimate[] = [];
  let cursorY = Math.max(0, Math.min(maxScrollY, globalScroll.startY ?? 0));
  let totalScrollDistancePx = 0;
  let totalScrollDurationMs = 0;
  let totalPauseDurationMs = globalScroll.topPaddingPauseMs + globalScroll.bottomPaddingPauseMs;

  for (const item of orderedItems) {
    const ov = item.overrides || {};
    const effectiveStart = Math.max(
      0,
      Math.min(maxScrollY, ov.captureStartY ?? item.startY)
    );
    const rawEnd = ov.captureEndY ?? item.endY;
    const effectiveEnd = Math.max(
      effectiveStart,
      Math.min(maxScrollY, Math.max(effectiveStart, rawEnd - viewportHeight * 0.45))
    );

    const speed = Math.max(40, ov.speedPxPerSec ?? globalScroll.speedPxPerSec);
    const pauseBeforeMs = ov.pauseBeforeMs ?? 0;
    const pauseAfterMs = ov.pauseAfterMs ?? globalScroll.pauseDurationMs;

    const stepForwardStart = ov.direction === 'up' ? effectiveEnd : effectiveStart;
    const stepForwardEnd = ov.direction === 'up' ? effectiveStart : effectiveEnd;

    const travelToStart = Math.abs(stepForwardStart - cursorY);
    const throughSection =
      ov.behavior === 'pause-only' || ov.behavior === 'jump-and-pause'
        ? 0
        : Math.abs(stepForwardEnd - stepForwardStart);

    const reverseExtra = ov.reverseScroll ? throughSection : 0;
    const dist =
      ov.behavior === 'jump-and-pause'
        ? 0
        : travelToStart + throughSection + reverseExtra;

    let scrollMs =
      ov.durationMs && ov.durationMs > 0
        ? ov.durationMs
        : (dist / speed) * 1000;

    if (ov.behavior === 'jump-and-pause') {
      scrollMs = 150;
    }

    cursorY = ov.reverseScroll ? stepForwardStart : stepForwardEnd;

    totalScrollDistancePx += dist;
    totalScrollDurationMs += scrollMs;
    totalPauseDurationMs += pauseBeforeMs + pauseAfterMs;

    steps.push({
      itemId: item.id,
      sectionId: item.sectionId,
      name: item.name,
      scrollDistancePx: Math.round(dist),
      speedPxPerSec: speed,
      pauseBeforeMs,
      scrollDurationMs: Math.round(scrollMs),
      pauseAfterMs,
      totalDurationMs: Math.round(pauseBeforeMs + scrollMs + pauseAfterMs),
      startY: Math.round(effectiveStart),
      endY: Math.round(effectiveEnd),
    });
  }

  return {
    steps,
    totalScrollDistancePx: Math.round(totalScrollDistancePx),
    totalScrollDurationMs: Math.round(totalScrollDurationMs),
    totalPauseDurationMs: Math.round(totalPauseDurationMs),
    overheadMs,
    estimatedTotalMs: Math.round(totalScrollDurationMs + totalPauseDurationMs + overheadMs),
  };
}

export function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 100) / 10);
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = Math.round(totalSec % 60);
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
