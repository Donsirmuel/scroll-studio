import type {
  CaptureSequenceItem,
  GlobalScrollConfig,
  ScrollEasing,
} from '../src/types/scrollstudio';

export interface ScrollKeyframeSegment {
  type: 'scroll' | 'pause';
  startY: number;
  endY: number;
  durationMs: number;
  easing: ScrollEasing;
  sectionId: string | null;
  sectionName: string | null;
  speedPxPerSec: number;
}

export function evaluateEasing(t: number, easing: ScrollEasing): number {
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
      // Smooth cubic-bezier approximation (0.22, 1, 0.36, 1) / quintic ease-in-out hybrid
      return x < 0.5
        ? 16 * x * x * x * x * x
        : 1 - Math.pow(-2 * x + 2, 5) / 2;
  }
}

export function compileScrollTimeline(
  sequence: CaptureSequenceItem[],
  globalScroll: GlobalScrollConfig,
  pageScrollHeight: number,
  viewportHeight: number
): ScrollKeyframeSegment[] {
  const maxScrollY = Math.max(0, pageScrollHeight - viewportHeight);
  const segments: ScrollKeyframeSegment[] = [];

  const clampY = (y: number) => Math.max(0, Math.min(maxScrollY, Math.round(y)));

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

    if (globalScroll.direction === 'up') {
      if (globalScroll.topPaddingPauseMs > 0) {
        segments.push({
          type: 'pause',
          startY: end,
          endY: end,
          durationMs: globalScroll.topPaddingPauseMs,
          easing: 'linear',
          sectionId: 'continuous',
          sectionName: 'Bottom Start',
          speedPxPerSec: 0,
        });
      }
      const dist = Math.abs(end - start);
      if (dist > 0) {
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
      }
    } else {
      if (globalScroll.topPaddingPauseMs > 0) {
        segments.push({
          type: 'pause',
          startY: start,
          endY: start,
          durationMs: globalScroll.topPaddingPauseMs,
          easing: 'linear',
          sectionId: 'continuous',
          sectionName: 'Top Opening',
          speedPxPerSec: 0,
        });
      }
      const dist = Math.abs(end - start);
      if (dist > 0) {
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
      }
      if (globalScroll.direction === 'down-then-up' && dist > 0) {
        if (globalScroll.bottomPaddingPauseMs > 0) {
          segments.push({
            type: 'pause',
            startY: end,
            endY: end,
            durationMs: globalScroll.bottomPaddingPauseMs,
            easing: 'linear',
            sectionId: 'continuous',
            sectionName: 'Bottom Hold',
            speedPxPerSec: 0,
          });
        }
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

    const buildSteppedPass = (fromY: number, toY: number, labelPrefix: string) => {
      let cur = fromY;
      const goingDown = toY >= fromY;
      let stepIdx = 1;
      while ((goingDown && cur < toY) || (!goingDown && cur > toY)) {
        const next = goingDown
          ? Math.min(toY, cur + stepPx)
          : Math.max(toY, cur - stepPx);
        const dist = Math.abs(next - cur);
        segments.push({
          type: 'scroll',
          startY: cur,
          endY: next,
          durationMs: Math.max(120, (dist / speed) * 1000),
          easing: globalScroll.easing,
          sectionId: 'stepped',
          sectionName: `${labelPrefix} Step ${stepIdx}`,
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
            sectionName: `${labelPrefix} Pause ${stepIdx}`,
            speedPxPerSec: 0,
          });
        }
        cur = next;
        stepIdx++;
      }
    };

    if (globalScroll.topPaddingPauseMs > 0) {
      const initialY = globalScroll.direction === 'up' ? end : start;
      segments.push({
        type: 'pause',
        startY: initialY,
        endY: initialY,
        durationMs: globalScroll.topPaddingPauseMs,
        easing: 'linear',
        sectionId: 'stepped',
        sectionName: 'Opening Hold',
        speedPxPerSec: 0,
      });
    }

    if (globalScroll.direction === 'up') {
      buildSteppedPass(end, start, 'Up');
    } else if (globalScroll.direction === 'down-then-up') {
      buildSteppedPass(start, end, 'Down');
      buildSteppedPass(end, start, 'Up');
    } else {
      buildSteppedPass(start, end, 'Step');
    }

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

  // Default: Section-based scrolling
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
    const targetEnd = clampY(
      Math.max(targetStart, rawEnd - Math.round(viewportHeight * 0.45))
    );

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

    // Move to section entry point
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
