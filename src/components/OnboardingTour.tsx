import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Compass, X } from 'lucide-react';

export const TOUR_STORAGE_KEY = 'scrollstudio_tour_v1_completed';

export interface TourStep {
  id: string;
  title: string;
  description: string;
  primaryTarget: string;
  mobileFallbackTarget?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'load-url',
    title: '1. Paste Any Website Link',
    description:
      'Enter any public web address here (or try a sample site) to open a live preview of the page.',
    primaryTarget: 'url-entry',
    mobileFallbackTarget: 'mobile-structure-tab',
  },
  {
    id: 'curate-sections',
    title: '2. Choose Which Parts to Show',
    description:
      'Pick which sections appear in your video, drag to reorder them, or use Click on Page to select a custom spot.',
    primaryTarget: 'sections-panel',
    mobileFallbackTarget: 'mobile-structure-tab',
  },
  {
    id: 'pace-sequence',
    title: '3. Set Pace & Device Frame',
    description:
      'Pick a scroll style, adjust pause length, and wrap your website inside a clean browser or phone frame.',
    primaryTarget: 'config-panel',
    mobileFallbackTarget: 'mobile-configure-tab',
  },
  {
    id: 'preview-stage',
    title: '4. Preview or Snap a Screenshot',
    description:
      'Switch between Desktop, Laptop, Tablet, or Phone sizes, test your scroll speed live, or save a full-page image.',
    primaryTarget: 'preview-stage',
  },
  {
    id: 'record-export',
    title: '5. Create & Download Your MP4',
    description:
      'Click Create Video whenever you are ready. Scroll animations play live on camera, and everything saves on your device.',
    primaryTarget: 'record-cta',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OnboardingTourProps {
  open: boolean;
  onClose: (completed: boolean) => void;
}

function findVisibleTargetRect(step: TourStep): TargetRect | null {
  const candidates = [step.primaryTarget, step.mobileFallbackTarget].filter(
    (s): s is string => Boolean(s)
  );

  for (const attr of candidates) {
    const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${attr}"]`);
    for (const el of nodes) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        };
      }
    }
  }
  return null;
}

export function OnboardingTour({ open, onClose }: OnboardingTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  const currentStep = TOUR_STEPS[stepIdx];
  const isLastStep = stepIdx === TOUR_STEPS.length - 1;

  const measure = useCallback(() => {
    if (!open || !currentStep) return;
    setViewportSize({
      width: window.innerWidth,
      height: window.innerHeight,
    });
    setTargetRect(findVisibleTargetRect(currentStep));
  }, [open, currentStep]);

  useEffect(() => {
    if (!open) {
      setStepIdx(0);
      return;
    }
    measure();
    const timer = window.setTimeout(measure, 120);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, stepIdx, measure]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLastStep) onClose(true);
        else setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isLastStep, onClose]);

  if (!open || !currentStep) return null;

  const isMobile = viewportSize.width < 768;

  let cardStyle: React.CSSProperties = {};
  if (!isMobile && targetRect) {
    const cardW = 340;
    const cardH = 220;
    const pad = 16;

    let top = targetRect.top + 12;
    let left = targetRect.left + targetRect.width + 14;

    if (left + cardW > viewportSize.width - pad) {
      left = targetRect.left - cardW - 14;
    }
    if (left < pad) {
      left = Math.max(pad, Math.min(viewportSize.width - cardW - pad, targetRect.left));
      top =
        targetRect.top + targetRect.height + 14 + cardH <= viewportSize.height - pad
          ? targetRect.top + targetRect.height + 14
          : Math.max(pad, targetRect.top - cardH - 14);
    }
    if (top + cardH > viewportSize.height - pad) {
      top = Math.max(pad, viewportSize.height - cardH - pad);
    }
    if (top < 64) {
      top = 64;
    }

    cardStyle = { top, left, width: cardW };
  }

  return (
    <>
      {targetRect && (
        <div
          aria-hidden="true"
          style={{
            top: Math.max(2, targetRect.top - 4),
            left: Math.max(2, targetRect.left - 4),
            width: Math.min(viewportSize.width - 4, targetRect.width + 8),
            height: Math.min(viewportSize.height - 4, targetRect.height + 8),
          }}
          className="pointer-events-none fixed z-[54] rounded-lg border-2 border-[#C83E22] shadow-[0_0_0_4px_rgba(200,62,34,0.2)] transition-all duration-200"
        />
      )}

      <aside
        role="dialog"
        aria-label="ScrollStudio interactive walkthrough"
        aria-live="polite"
        style={isMobile ? undefined : cardStyle}
        className={`fixed z-[55] bg-[#FFFDF9] border border-[#D6CFC1] rounded-lg shadow-xl p-4 space-y-3 ${
          isMobile
            ? 'inset-x-3 bottom-[68px] max-w-md mx-auto'
            : !targetRect
              ? 'bottom-5 right-5 w-[340px]'
              : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-md bg-[#FEF2EE] text-[#C83E22] flex items-center justify-center shrink-0">
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-mono tabular-nums font-medium text-[#575148]">
              Step {stepIdx + 1} of {TOUR_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onClose(false)}
            aria-label="Close walkthrough tour"
            className="min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] -mr-1.5 flex items-center justify-center rounded text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-1">
          <h2 className="font-display text-sm font-semibold text-[#161412]">
            {currentStep.title}
          </h2>
          <p className="text-xs text-[#575148] leading-relaxed">
            {currentStep.description}
          </p>
        </div>

        <div className="flex items-center gap-1" aria-hidden="true">
          {TOUR_STEPS.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1 flex-1 rounded-full transition-colors ${
                idx <= stepIdx ? 'bg-[#C83E22]' : 'bg-[#E6E0D4]'
              }`}
            />
          ))}
        </div>

        <div className="pt-1 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onClose(false)}
            className="min-h-[40px] sm:min-h-[34px] px-2 text-xs font-medium text-[#575148] hover:text-[#161412] cursor-pointer"
          >
            Skip guide
          </button>

          <div className="flex items-center gap-1.5">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-[34px] px-3 py-1.5 text-xs font-medium text-[#161412] bg-[#FFFDF9] border border-[#D6CFC1] rounded-md hover:bg-[#F7F4EC] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLastStep) onClose(true);
                else setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
              }}
              className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-[34px] px-3.5 py-1.5 text-xs font-semibold bg-[#C83E22] text-white rounded-md hover:bg-[#AE3218] cursor-pointer"
            >
              {isLastStep ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Got It</span>
                </>
              ) : (
                <>
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
