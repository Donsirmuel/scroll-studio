import type {
  CaptureSequenceItem,
  GlobalScrollConfig,
  ScrollEasing,
} from '../types/scrollstudio';

export interface ClientScrollSegment {
  type: 'scroll' | 'pause';
  startY: number;
  endY: number;
  durationMs: number;
  easing: ScrollEasing;
  sectionId: string | null;
  sectionName: string | null;
  speedPxPerSec: number;
}

export function evalClientEasing(t: number, easing: ScrollEasing): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return x;
    case 'ease-in':
      return x * x * x;
    case 'ease-out':
      return 1 - Math.pow(1 - x, 3);
    case 'ease-in-out':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'smooth-bezier':
    default:
      return x < 0.5
        ? 16 * x * x * x * x * x
        : 1 - Math.pow(-2 * x + 2, 5) / 2;
  }
}

export function buildClientPreviewSegments(
  sequence: CaptureSequenceItem[],
  globalScroll: GlobalScrollConfig,
  pageScrollHeight: number,
  viewportHeight: number
): ClientScrollSegment[] {
  const maxScrollY = Math.max(0, pageScrollHeight - viewportHeight);
  const clampY = (y: number) => Math.max(0, Math.min(maxScrollY, Math.round(y)));
  const segments: ClientScrollSegment[] = [];

  if (globalScroll.mode === 'hero-only') {
    const heroY = clampY(globalScroll.startY ?? 0);
    const holdMs = Math.max(1000, Math.min(20000, globalScroll.heroHoldMs ?? 5000));
    const secLabel = `${(holdMs / 1000).toFixed(holdMs % 1000 === 0 ? 0 : 1)}s`;
    return [
      {
        type: 'pause',
        startY: heroY,
        endY: heroY,
        durationMs: holdMs,
        easing: 'linear',
        sectionId: 'hero-only',
        sectionName: `Hero Spotlight (${secLabel})`,
        speedPxPerSec: 0,
      },
    ];
  }

  if (globalScroll.mode === 'continuous') {
    const start = clampY(globalScroll.startY ?? 0);
    const end = clampY(globalScroll.endY ?? maxScrollY);
    const speed = Math.max(40, globalScroll.speedPxPerSec);

    if (globalScroll.topPaddingPauseMs > 0) {
      segments.push({
        type: 'pause',
        startY: globalScroll.direction === 'up' ? end : start,
        endY: globalScroll.direction === 'up' ? end : start,
        durationMs: globalScroll.topPaddingPauseMs,
        easing: 'linear',
        sectionId: 'continuous',
        sectionName: 'Opening Hold',
        speedPxPerSec: 0,
      });
    }

    const dist = Math.abs(end - start);
    if (dist > 0) {
      if (globalScroll.direction === 'up') {
        segments.push({
          type: 'scroll',
          startY: end,
          endY: start,
          durationMs: (dist / speed) * 1000,
          easing: globalScroll.easing,
          sectionId: 'continuous',
          sectionName: 'Continuous Upward Glide',
          speedPxPerSec: speed,
        });
      } else {
        segments.push({
          type: 'scroll',
          startY: start,
          endY: end,
          durationMs: (dist / speed) * 1000,
          easing: globalScroll.easing,
          sectionId: 'continuous',
          sectionName: 'Continuous Glide',
          speedPxPerSec: speed,
        });
        if (globalScroll.direction === 'down-then-up') {
          segments.push({
            type: 'scroll',
            startY: end,
            endY: start,
            durationMs: (dist / speed) * 1000,
            easing: globalScroll.easing,
            sectionId: 'continuous',
            sectionName: 'Return to Top',
            speedPxPerSec: speed,
          });
        }
      }
    }

    if (globalScroll.bottomPaddingPauseMs > 0) {
      const lastY = segments[segments.length - 1]?.endY ?? start;
      segments.push({
        type: 'pause',
        startY: lastY,
        endY: lastY,
        durationMs: globalScroll.bottomPaddingPauseMs,
        easing: 'linear',
        sectionId: 'continuous',
        sectionName: 'Ending Hold',
        speedPxPerSec: 0,
      });
    }
    return segments;
  }

  if (globalScroll.mode === 'stepped') {
    const start = clampY(globalScroll.startY ?? 0);
    const end = clampY(globalScroll.endY ?? maxScrollY);
    const stepPx = Math.max(60, globalScroll.stepDistancePx);
    const speed = Math.max(40, globalScroll.speedPxPerSec);
    const pauseMs = Math.max(0, globalScroll.pauseDurationMs);

    const buildPass = (fromY: number, toY: number, label: string) => {
      let cur = fromY;
      const down = toY >= fromY;
      let idx = 1;
      while ((down && cur < toY) || (!down && cur > toY)) {
        const next = down ? Math.min(toY, cur + stepPx) : Math.max(toY, cur - stepPx);
        const dist = Math.abs(next - cur);
        segments.push({
          type: 'scroll',
          startY: cur,
          endY: next,
          durationMs: Math.max(120, (dist / speed) * 1000),
          easing: globalScroll.easing,
          sectionId: 'stepped',
          sectionName: `${label} Step ${idx}`,
          speedPxPerSec: speed,
        });
        if (pauseMs > 0) {
          segments.push({
            type: 'pause',
            startY: next,
            endY: next,
            durationMs: pauseMs,
            easing: 'linear',
            sectionId: 'stepped',
            sectionName: `${label} Pause ${idx}`,
            speedPxPerSec: 0,
          });
        }
        cur = next;
        idx++;
      }
    };

    if (globalScroll.topPaddingPauseMs > 0) {
      const y0 = globalScroll.direction === 'up' ? end : start;
      segments.push({
        type: 'pause',
        startY: y0,
        endY: y0,
        durationMs: globalScroll.topPaddingPauseMs,
        easing: 'linear',
        sectionId: 'stepped',
        sectionName: 'Opening Hold',
        speedPxPerSec: 0,
      });
    }

    if (globalScroll.direction === 'up') buildPass(end, start, 'Up');
    else if (globalScroll.direction === 'down-then-up') {
      buildPass(start, end, 'Down');
      buildPass(end, start, 'Up');
    } else buildPass(start, end, 'Step');

    if (globalScroll.bottomPaddingPauseMs > 0) {
      const lastY = segments[segments.length - 1]?.endY ?? start;
      segments.push({
        type: 'pause',
        startY: lastY,
        endY: lastY,
        durationMs: globalScroll.bottomPaddingPauseMs,
        easing: 'linear',
        sectionId: 'stepped',
        sectionName: 'Ending Hold',
        speedPxPerSec: 0,
      });
    }
    return segments;
  }

  const included = sequence.filter((item) => item.included);
  const ordered =
    globalScroll.direction === 'up'
      ? [...included].reverse()
      : globalScroll.direction === 'down-then-up'
        ? [...included, ...[...included].reverse().slice(1)]
        : included;

  let cursorY = clampY(globalScroll.startY ?? (ordered[0]?.startY ?? 0));

  if (globalScroll.topPaddingPauseMs > 0) {
    segments.push({
      type: 'pause',
      startY: cursorY,
      endY: cursorY,
      durationMs: globalScroll.topPaddingPauseMs,
      easing: 'linear',
      sectionId: ordered[0]?.sectionId ?? null,
      sectionName: ordered[0]?.name ?? 'Top Opening',
      speedPxPerSec: 0,
    });
  }

  for (const item of ordered) {
    const ov = item.overrides || {};
    const targetStart = clampY(ov.captureStartY ?? item.startY);
    const rawEnd = ov.captureEndY ?? item.endY;
    const targetEnd = clampY(Math.max(targetStart, rawEnd - Math.round(viewportHeight * 0.45)));
    const speed = Math.max(40, ov.speedPxPerSec ?? globalScroll.speedPxPerSec);
    const easing = ov.easing ?? globalScroll.easing;
    const pauseBeforeMs = ov.pauseBeforeMs ?? 0;
    const pauseAfterMs = ov.pauseAfterMs ?? globalScroll.pauseDurationMs;
    const stepForwardStart = ov.direction === 'up' ? targetEnd : targetStart;
    const stepForwardEnd = ov.direction === 'up' ? targetStart : targetEnd;

    if (pauseBeforeMs > 0) {
      segments.push({
        type: 'pause',
        startY: cursorY,
        endY: cursorY,
        durationMs: pauseBeforeMs,
        easing: 'linear',
        sectionId: item.sectionId,
        sectionName: item.name,
        speedPxPerSec: 0,
      });
    }

    if (ov.behavior === 'jump-and-pause') {
      segments.push({
        type: 'scroll',
        startY: cursorY,
        endY: stepForwardStart,
        durationMs: 120,
        easing: 'ease-out',
        sectionId: item.sectionId,
        sectionName: item.name,
        speedPxPerSec: speed,
      });
      cursorY = stepForwardStart;
    } else {
      const travelDist = Math.abs(stepForwardStart - cursorY);
      if (travelDist > 2) {
        segments.push({
          type: 'scroll',
          startY: cursorY,
          endY: stepForwardStart,
          durationMs: Math.max(150, (travelDist / speed) * 1000),
          easing,
          sectionId: item.sectionId,
          sectionName: item.name,
          speedPxPerSec: speed,
        });
        cursorY = stepForwardStart;
      }

      if (ov.behavior !== 'pause-only') {
        const throughDist = Math.abs(stepForwardEnd - cursorY);
        if (throughDist > 2) {
          const durationMs =
            ov.durationMs && ov.durationMs > 0
              ? ov.durationMs
              : Math.max(180, (throughDist / speed) * 1000);
          segments.push({
            type: 'scroll',
            startY: cursorY,
            endY: stepForwardEnd,
            durationMs,
            easing,
            sectionId: item.sectionId,
            sectionName: item.name,
            speedPxPerSec: Math.round((throughDist / durationMs) * 1000),
          });
          cursorY = stepForwardEnd;
        }
      }

      if (ov.reverseScroll && Math.abs(cursorY - stepForwardStart) > 2) {
        const revDist = Math.abs(cursorY - stepForwardStart);
        segments.push({
          type: 'scroll',
          startY: cursorY,
          endY: stepForwardStart,
          durationMs: Math.max(180, (revDist / speed) * 1000),
          easing,
          sectionId: item.sectionId,
          sectionName: `${item.name} (Reverse)`,
          speedPxPerSec: speed,
        });
        cursorY = stepForwardStart;
      }
    }

    if (pauseAfterMs > 0) {
      segments.push({
        type: 'pause',
        startY: cursorY,
        endY: cursorY,
        durationMs: pauseAfterMs,
        easing: 'linear',
        sectionId: item.sectionId,
        sectionName: item.name,
        speedPxPerSec: 0,
      });
    }
  }

  if (globalScroll.bottomPaddingPauseMs > 0) {
    segments.push({
      type: 'pause',
      startY: cursorY,
      endY: cursorY,
      durationMs: globalScroll.bottomPaddingPauseMs,
      easing: 'linear',
      sectionId: ordered[ordered.length - 1]?.sectionId ?? null,
      sectionName: 'Ending Hold',
      speedPxPerSec: 0,
    });
  }

  return segments;
}

export interface TimelineEvaluation {
  clampedTimeMs: number;
  totalMs: number;
  scrollY: number;
  segmentIndex: number;
  segment: ClientScrollSegment | null;
  speedPxPerSec: number;
}

export function getTimelineTotalMs(segments: ClientScrollSegment[]): number {
  return segments.reduce((acc, seg) => acc + Math.max(0, seg.durationMs), 0);
}

export function evaluateClientTimelineAtTime(
  segments: ClientScrollSegment[],
  timeMs: number
): TimelineEvaluation {
  const totalMs = getTimelineTotalMs(segments);
  if (segments.length === 0 || totalMs <= 0) {
    return {
      clampedTimeMs: 0,
      totalMs: 0,
      scrollY: 0,
      segmentIndex: -1,
      segment: null,
      speedPxPerSec: 0,
    };
  }

  const clampedTimeMs = Math.max(0, Math.min(totalMs, timeMs));
  let cursor = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const segDur = Math.max(0, seg.durationMs);
    const segEnd = cursor + segDur;

    if (clampedTimeMs <= segEnd || i === segments.length - 1) {
      const localMs = Math.max(0, clampedTimeMs - cursor);
      const t = segDur > 0 ? Math.min(1, localMs / segDur) : 1;
      const eased = seg.type === 'pause' ? 0 : evalClientEasing(t, seg.easing);
      const scrollY = Math.round(seg.startY + (seg.endY - seg.startY) * eased);
      return {
        clampedTimeMs,
        totalMs,
        scrollY,
        segmentIndex: i,
        segment: seg,
        speedPxPerSec: seg.type === 'pause' ? 0 : seg.speedPxPerSec,
      };
    }

    cursor = segEnd;
  }

  const last = segments[segments.length - 1];
  return {
    clampedTimeMs: totalMs,
    totalMs,
    scrollY: last.endY,
    segmentIndex: segments.length - 1,
    segment: last,
    speedPxPerSec: 0,
  };
}

export function findSegmentStartTimeMs(
  segments: ClientScrollSegment[],
  sectionId: string
): number | null {
  let cursor = 0;
  for (const seg of segments) {
    if (seg.sectionId === sectionId) {
      return cursor;
    }
    cursor += Math.max(0, seg.durationMs);
  }
  return null;
}

