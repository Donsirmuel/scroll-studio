import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  Film,
  Layers,
  Menu,
  Monitor,
  Pause,
  Play,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';

interface LandingPageProps {
  onOpenStudio: () => void;
  hasExistingSession?: boolean;
}

type DemoMode = 'choreographed' | 'rushed';

interface MockPageSection {
  id: string;
  label: string;
  shortName: string;
  yStart: number;
  yEnd: number;
  targetSpeed: number;
  pauseMs: number;
}

const MOCK_SECTIONS: MockPageSection[] = [
  {
    id: 'hero',
    label: '01 · Hero Headline',
    shortName: 'Hero Banner',
    yStart: 0,
    yEnd: 115,
    targetSpeed: 180,
    pauseMs: 950,
  },
  {
    id: 'gallery',
    label: '02 · Product Craft',
    shortName: 'Case Study Grid',
    yStart: 115,
    yEnd: 245,
    targetSpeed: 230,
    pauseMs: 1100,
  },
  {
    id: 'reveal',
    label: '03 · Scroll Reveal',
    shortName: 'Animated Features',
    yStart: 245,
    yEnd: 385,
    targetSpeed: 145,
    pauseMs: 1250,
  },
  {
    id: 'closing',
    label: '04 · Details & CTA',
    shortName: 'Closing Band',
    yStart: 385,
    yEnd: 495,
    targetSpeed: 210,
    pauseMs: 900,
  },
];

const LANDING_FAQS = [
  {
    question: 'Do scroll animations still play during the video?',
    answer:
      'Yes. Unlike basic recorders that scroll the whole page before filming, ScrollStudio keeps the page fresh at the top and triggers animations naturally as it scrolls down—so fade-ins, sliding cards, and motion effects play right on camera.',
  },
  {
    question: 'Can I slow down or pause on specific parts of a webpage?',
    answer:
      "Yes. ScrollStudio automatically splits any website into clear sections like the Hero, Features, or Pricing. You can hide parts you don't need, hold longer on important sections, or click directly on the preview to select any area.",
  },
  {
    question: 'What video and screenshot sizes can I export?',
    answer:
      'You can export crisp MP4 videos in widescreen 16:9, vertical 9:16 for Reels and TikTok, square 1:1, or exact screen sizes—plus optional macOS browser or phone frames. You can also save full-page PNG or JPEG images in one click.',
  },
  {
    question: 'Do I need an account or browser extension?',
    answer:
      'No account or extension is needed. Your projects, pace settings, screenshots, and exported videos stay saved safely in your browser so you can come back, tweak, and re-export anytime.',
  },
];

const MAX_DEMO_SCROLL = 495;

export function LandingPage({ onOpenStudio, hasExistingSession = false }: LandingPageProps) {
  const [demoMode, setDemoMode] = useState<DemoMode>('choreographed');
  const [isDemoPlaying, setIsDemoPlaying] = useState(true);
  const [demoScrollY, setDemoScrollY] = useState(0);
  const [demoPausedLabel, setDemoPausedLabel] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!isDemoPlaying) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDemoScrollY(210);
      setDemoPausedLabel(demoMode === 'choreographed' ? 'Pausing · 1.2s' : null);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let y = 0;
    let holdRemainingMs = demoMode === 'choreographed' ? 650 : 0;
    let lastHoldIdx = -1;

    setDemoScrollY(0);
    setDemoPausedLabel(demoMode === 'choreographed' ? 'Pausing · 0.7s' : null);

    const tick = (now: number) => {
      const dt = Math.min(50, Math.max(0, now - lastTs));
      lastTs = now;

      if (demoMode === 'rushed') {
        y += (450 * dt) / 1000;
        if (y >= MAX_DEMO_SCROLL) {
          y = 0;
        }
        setDemoPausedLabel(null);
        setDemoScrollY(Math.round(y));
      } else {
        if (holdRemainingMs > 0) {
          holdRemainingMs -= dt;
          if (holdRemainingMs <= 0) {
            setDemoPausedLabel(null);
          }
        } else {
          const secIdx = MOCK_SECTIONS.findIndex((s) => y >= s.yStart && y < s.yEnd);
          const activeSec = MOCK_SECTIONS[Math.max(0, secIdx)];

          if (secIdx > lastHoldIdx && y - activeSec.yStart >= 8) {
            lastHoldIdx = secIdx;
            holdRemainingMs = activeSec.pauseMs;
            setDemoPausedLabel(`Pausing · ${(activeSec.pauseMs / 1000).toFixed(1)}s`);
          } else {
            y += (activeSec.targetSpeed * dt) / 1000;
            if (y >= MAX_DEMO_SCROLL) {
              y = 0;
              lastHoldIdx = -1;
              holdRemainingMs = 700;
              setDemoPausedLabel('Pausing · 0.7s');
            }
            setDemoScrollY(Math.round(y));
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [demoMode, isDemoPlaying]);

  const currentSection = useMemo(() => {
    return (
      MOCK_SECTIONS.find((s) => demoScrollY >= s.yStart && demoScrollY <= s.yEnd) ||
      MOCK_SECTIONS[0]
    );
  }, [demoScrollY]);

  const liveSpeedPx =
    demoMode === 'rushed' ? 450 : demoPausedLabel ? 0 : currentSection.targetSpeed;

  const revealVisible = demoScrollY >= 165;

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#161412] flex flex-col overflow-x-hidden">
      {/* Warm Editorial Studio Header & Hero Aura */}
      <div
        className="relative"
        style={{
          background:
            'radial-gradient(ellipse 92% 56% at 50% -4%, rgba(245, 199, 186, 0.45) 0%, rgba(244, 241, 234, 0.9) 52%, #F4F1EA 100%)',
        }}
      >
        {/* Top Navigation Bar */}
        <header className="sticky top-0 md:static z-30 pt-0 md:pt-5 px-0 md:px-6">
          <div className="md:max-w-[780px] mx-auto h-14 md:h-[52px] px-3 sm:px-4 md:pl-4 md:pr-2 bg-[#FFFDF9]/95 backdrop-blur-md border-b md:border border-[#E6E0D4] md:rounded-full md:shadow-[0_8px_24px_-12px_rgba(22,20,18,0.12)] flex items-center justify-between gap-2 sm:gap-4 md:gap-8">
            <a
              href="#top"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[44px] md:min-h-0 rounded focus-visible:outline-2 focus-visible:outline-[#C83E22]"
            >
              <BrandMark className="w-7 h-7" />
              <span className="font-display text-[15px] sm:text-[16px] font-semibold tracking-tight text-[#161412]">
                ScrollStudio
              </span>
            </a>

            <nav
              aria-label="Landing sections"
              className="hidden md:flex items-center gap-6 text-[13px] font-medium text-[#575148]"
            >
              <a
                href="#story"
                className="hover:text-[#161412] transition-colors whitespace-nowrap shrink-0 py-1"
              >
                Showcase
              </a>
              <a
                href="#craft"
                className="hover:text-[#161412] transition-colors whitespace-nowrap shrink-0 py-1"
              >
                Pacing
              </a>
              <a
                href="#workflow"
                className="hover:text-[#161412] transition-colors whitespace-nowrap shrink-0 py-1"
              >
                How It Works
              </a>
              <a
                href="#faq"
                className="hover:text-[#161412] transition-colors whitespace-nowrap shrink-0 py-1"
              >
                FAQ
              </a>
            </nav>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenStudio();
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] md:min-h-[36px] px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-md md:rounded-full bg-[#C83E22] text-white hover:bg-[#AE3218] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Studio</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                aria-expanded={mobileMenuOpen}
                aria-controls="landing-mobile-nav"
                aria-label={mobileMenuOpen ? 'Close section menu' : 'Open section menu'}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="md:hidden min-w-[44px] min-h-[44px] -mr-1 inline-flex items-center justify-center rounded-md text-[#161412] hover:bg-[#F7F4EC] transition-colors cursor-pointer"
              >
                {mobileMenuOpen ? (
                  <X className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Menu className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <nav
              id="landing-mobile-nav"
              aria-label="Mobile section navigation"
              className="md:hidden bg-[#FFFDF9] border-b border-[#E6E0D4] shadow-lg px-3 py-2 flex flex-col divide-y divide-[#EFECE3]"
            >
              {[
                { href: '#story', label: 'Showcase' },
                { href: '#craft', label: 'Pacing' },
                { href: '#workflow', label: 'How It Works' },
                { href: '#faq', label: 'Common Questions' },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[44px] px-2 flex items-center justify-between text-sm font-medium text-[#161412] hover:text-[#C83E22] transition-colors"
                >
                  <span>{link.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#787066]" aria-hidden="true" />
                </a>
              ))}
            </nav>
          )}
        </header>

        {/* Centered Editorial Hero + Floating Capture Motifs */}
        <section
          id="top"
          aria-labelledby="hero-heading"
          className="relative max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-7 sm:pt-9 pb-10 sm:pb-14"
        >
          {/* Floating Left Die-Cut Studio Motifs (Desktop XL+) */}
          <div
            aria-hidden="true"
            className="hidden xl:block pointer-events-none select-none"
          >
            <div className="absolute left-8 top-8 -rotate-10 bg-[#FFFDF9] border-2 border-[#FFFDF9] ring-1 ring-[#E6E0D4] rounded-2xl px-3.5 py-2.5 shadow-[0_12px_28px_-10px_rgba(22,20,18,0.16)] flex items-center gap-2 text-xs font-mono text-[#161412]">
              <Monitor className="w-3.5 h-3.5 text-[#C83E22]" />
              <span>1440×900</span>
            </div>
            <div className="absolute left-20 top-32 rotate-6 bg-[#FFFDF9] border-2 border-[#FFFDF9] ring-1 ring-[#E6E0D4] rounded-2xl px-3.5 py-2.5 shadow-[0_12px_28px_-10px_rgba(22,20,18,0.16)] flex items-center gap-2 text-xs font-mono text-[#575148]">
              <svg width="20" height="14" viewBox="0 0 20 14" fill="none">
                <path
                  d="M2 12C7 12 8 2 18 2"
                  stroke="#C83E22"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
              <span>Pause · 1.2s</span>
            </div>
            <div className="absolute left-6 top-56 -rotate-6 bg-[#FFFDF9] border-2 border-[#FFFDF9] ring-1 ring-[#E6E0D4] rounded-2xl px-3.5 py-2.5 shadow-[0_12px_28px_-10px_rgba(22,20,18,0.16)] flex items-center gap-2 text-xs font-mono text-[#161412]">
              <Smartphone className="w-3.5 h-3.5 text-[#575148]" />
              <span>390×844</span>
            </div>
          </div>

          {/* Floating Right Die-Cut Studio Motifs (Desktop XL+) */}
          <div
            aria-hidden="true"
            className="hidden xl:block pointer-events-none select-none"
          >
            <div className="absolute right-8 top-8 rotate-10 bg-[#FFFDF9] border-2 border-[#FFFDF9] ring-1 ring-[#E6E0D4] rounded-2xl px-3.5 py-2.5 shadow-[0_12px_28px_-10px_rgba(22,20,18,0.16)] flex items-center gap-2 text-xs font-mono text-[#161412]">
              <Sparkles className="w-3.5 h-3.5 text-[#C83E22]" />
              <span>Live Animations</span>
            </div>
            <div className="absolute right-20 top-32 -rotate-6 bg-[#FFFDF9] border-2 border-[#FFFDF9] ring-1 ring-[#E6E0D4] rounded-2xl px-3.5 py-2.5 shadow-[0_12px_28px_-10px_rgba(22,20,18,0.16)] flex items-center gap-2 text-xs font-mono text-[#575148]">
              <Camera className="w-3.5 h-3.5 text-[#161412]" />
              <span>Full-Page PNG</span>
            </div>
            <div className="absolute right-6 top-56 rotate-6 bg-[#FFFDF9] border-2 border-[#FFFDF9] ring-1 ring-[#E6E0D4] rounded-2xl px-3.5 py-2.5 shadow-[0_12px_28px_-10px_rgba(22,20,18,0.16)] flex items-center gap-2 text-xs font-mono text-[#161412]">
              <Film className="w-3.5 h-3.5 text-[#C83E22]" />
              <span>Smooth 60 fps MP4</span>
            </div>
          </div>

          {/* Centered Focal Headline + Single CTA */}
          <div className="max-w-[740px] mx-auto text-center space-y-5">
            <div className="mx-auto flex justify-center">
              <BrandMark className="w-14 h-14" elevated />
            </div>

            <h1
              id="hero-heading"
              className="font-display font-bold tracking-[-0.03em] text-[#161412] text-[clamp(2.2rem,4.7vw,3.65rem)] leading-[1.04] text-balance"
            >
              Website walkthroughs{' '}
              <span className="text-[#C83E22]">without the awkward mouse.</span>
            </h1>

            <p className="text-[16px] sm:text-[17px] leading-[1.6] text-[#575148] max-w-[54ch] mx-auto">
              Paste any website link, choose which sections to feature, set smooth pauses and
              scroll speeds, and download a framed MP4 video or full-page screenshot in minutes.
            </p>

            <div className="pt-0.5 flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenStudio}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 py-3 text-sm font-semibold rounded-lg bg-[#C83E22] text-white hover:bg-[#AE3218] shadow-[0_12px_28px_-8px_rgba(200,62,34,0.42)] transition-all whitespace-nowrap cursor-pointer"
              >
                <span>Open Studio</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <p className="text-xs text-[#575148]">
                {hasExistingSession
                  ? 'Your workspace & saved videos are ready · Downloads as MP4 & PNG'
                  : 'No account needed · Keeps scroll animations live · Instant MP4 download'}
              </p>
            </div>
          </div>

          {/* Oversized Tactile Studio Centerpiece + Overlapping Maker's Note */}
          <div id="story" className="relative max-w-[1040px] mx-auto mt-8 sm:mt-11 lg:pb-24">
            {/* Warm Walnut Studio Frame Wrapper */}
            <div
              className="rounded-2xl sm:rounded-3xl p-3 sm:p-6 lg:p-8 shadow-[0_28px_70px_-22px_rgba(22,20,18,0.28)] border border-[#D6CFC1]"
              style={{
                background:
                  'linear-gradient(135deg, #24201C 0%, #4A3F37 48%, #787066 100%)',
              }}
            >
              {/* True-to-life Studio Application Window */}
              <div className="bg-[#FFFDF9] rounded-xl sm:rounded-2xl border border-black/10 shadow-[0_24px_60px_-15px_rgba(22,20,18,0.45)] overflow-hidden">
                {/* Window Chrome + Interactive Mode Toggle */}
                <div className="px-3.5 sm:px-5 py-3 bg-[#F7F4EC] border-b border-[#E6E0D4] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC1]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC1]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#D6CFC1]" />
                    </div>
                    <div className="px-2.5 py-1 rounded bg-[#FFFDF9] border border-[#E6E0D4] text-[11px] font-mono text-[#575148] truncate max-w-[200px] sm:max-w-[280px]">
                      https://studio-portfolio.example
                    </div>
                  </div>

                  {/* Interactive Pacing Toggle inside Showcase */}
                  <div className="flex items-center gap-2 ml-auto">
                    <div
                      role="group"
                      aria-label="Compare scrolling behavior"
                      className="grid grid-cols-2 gap-0.5 bg-[#EFECE3] p-0.5 rounded-md"
                    >
                      <button
                        type="button"
                        aria-pressed={demoMode === 'choreographed'}
                        onClick={() => {
                          setDemoMode('choreographed');
                          setIsDemoPlaying(true);
                        }}
                        className={`min-h-[34px] px-2.5 sm:px-3 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
                          demoMode === 'choreographed'
                            ? 'bg-[#FFFDF9] text-[#161412] shadow-xs'
                            : 'text-[#575148] hover:text-[#161412]'
                        }`}
                      >
                        ScrollStudio Pacing
                      </button>
                      <button
                        type="button"
                        aria-pressed={demoMode === 'rushed'}
                        onClick={() => {
                          setDemoMode('rushed');
                          setIsDemoPlaying(true);
                        }}
                        className={`min-h-[34px] px-2.5 sm:px-3 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
                          demoMode === 'rushed'
                            ? 'bg-[#FFFDF9] text-[#161412] shadow-xs'
                            : 'text-[#575148] hover:text-[#161412]'
                        }`}
                      >
                        Rushed Auto-Scroll
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-label={isDemoPlaying ? 'Pause showcase playback' : 'Play showcase playback'}
                      onClick={() => setIsDemoPlaying((p) => !p)}
                      className="min-w-[34px] min-h-[34px] px-2 inline-flex items-center justify-center text-[#575148] hover:text-[#161412] bg-[#FFFDF9] border border-[#E6E0D4] rounded-md cursor-pointer"
                    >
                      {isDemoPlaying ? (
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Inside the 3-Pane Studio Canvas */}
                <div className="grid grid-cols-1 md:grid-cols-12 bg-[#F4F1EA]">
                  {/* Left Mini Structure Column */}
                  <div className="hidden md:flex md:col-span-3 flex-col bg-[#FFFDF9] border-r border-[#E6E0D4] p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#161412] pb-1.5 border-b border-[#E6E0D4]">
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[#575148]" aria-hidden="true" />
                        <span>Sections</span>
                      </span>
                      <span className="font-mono text-[#787066]">4 active</span>
                    </div>
                    {MOCK_SECTIONS.map((sec) => {
                      const active = currentSection.id === sec.id;
                      return (
                        <div
                          key={sec.id}
                          className={`rounded-md px-2.5 py-2 border text-left transition-colors ${
                            active
                              ? 'bg-[#FEF2EE] border-[#C83E22]/45'
                              : 'bg-[#FFFDF9] border-[#E6E0D4]'
                          }`}
                        >
                          <div className="text-[11px] font-medium text-[#161412] truncate">
                            {sec.shortName}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-[#575148] mt-0.5">
                            {demoMode === 'choreographed'
                              ? `${sec.targetSpeed} px/s · ${(sec.pauseMs / 1000).toFixed(1)}s pause`
                              : '450 px/s · no pause'}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Center Live Scrolling Preview Stage */}
                  <div className="md:col-span-9 p-3 sm:p-5 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#575148]">
                      <span className="text-[#161412] font-medium truncate">
                        {currentSection.label}
                      </span>
                      <span>
                        {demoPausedLabel ? (
                          <span className="text-[#C83E22] font-semibold">{demoPausedLabel}</span>
                        ) : (
                          <span>{liveSpeedPx} px/s · y={demoScrollY}px</span>
                        )}
                      </span>
                    </div>

                    <div className="relative h-[240px] sm:h-[295px] rounded-lg border border-[#E6E0D4] bg-[#FFFDF9] overflow-hidden select-none">
                      <div
                        className="p-4 sm:p-6 space-y-5 will-change-transform"
                        style={{ transform: `translate3d(0, -${demoScrollY}px, 0)` }}
                      >
                        {/* Preview Section 1 */}
                        <div className="p-4 sm:p-5 rounded-lg bg-[#F7F4EC] border border-[#E6E0D4] space-y-2.5">
                          <div className="text-[10px] font-mono text-[#787066]">Hero Banner</div>
                          <div className="h-4 sm:h-5 w-3/4 rounded bg-[#161412]" />
                          <div className="h-2.5 w-full rounded bg-[#D6CFC1]" />
                          <div className="h-2.5 w-2/3 rounded bg-[#D6CFC1]" />
                          <div className="pt-1 flex gap-2">
                            <div className="h-7 w-24 rounded-md bg-[#C83E22]" />
                            <div className="h-7 w-20 rounded-md border border-[#D6CFC1] bg-[#FFFDF9]" />
                          </div>
                        </div>

                        {/* Preview Section 2 */}
                        <div className="p-4 sm:p-5 rounded-lg bg-[#FFFDF9] border border-[#E6E0D4] space-y-3">
                          <div className="text-[10px] font-mono text-[#787066]">Case Study Grid</div>
                          <div className="grid grid-cols-3 gap-2.5">
                            <div className="h-20 sm:h-24 rounded-md bg-[#EFECE3] border border-[#E6E0D4]" />
                            <div className="h-20 sm:h-24 rounded-md bg-[#EFECE3] border border-[#E6E0D4]" />
                            <div className="h-20 sm:h-24 rounded-md bg-[#EFECE3] border border-[#E6E0D4]" />
                          </div>
                        </div>

                        {/* Preview Section 3 — Scroll Reveal */}
                        <div className="p-4 sm:p-5 rounded-lg bg-[#FEF2EE]/80 border border-[#F5C7BA] space-y-3">
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className="text-[#161412] font-medium">Scroll-Triggered Cards</span>
                            <span
                              className={
                                demoMode === 'choreographed' ? 'text-[#C83E22] font-semibold' : 'text-[#575148]'
                              }
                            >
                              {demoMode === 'choreographed'
                                ? revealVisible
                                  ? 'Animated in view'
                                  : 'Waiting at top'
                                : 'Flashed past'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div
                              className={`h-24 rounded-lg border p-3 transition-all duration-500 ${
                                demoMode === 'choreographed' && revealVisible
                                  ? 'opacity-100 translate-y-0 bg-[#FFFDF9] border-[#C83E22]/50'
                                  : 'opacity-40 translate-y-1.5 bg-[#FFFDF9]/60 border-[#E6E0D4]'
                              }`}
                            >
                              <div className="h-2.5 w-1/2 rounded bg-[#161412] mb-2" />
                              <div className="h-2 w-4/5 rounded bg-[#D6CFC1]" />
                            </div>
                            <div
                              className={`h-24 rounded-lg border p-3 transition-all duration-500 delay-75 ${
                                demoMode === 'choreographed' && revealVisible
                                  ? 'opacity-100 translate-y-0 bg-[#FFFDF9] border-[#C83E22]/50'
                                  : 'opacity-40 translate-y-1.5 bg-[#FFFDF9]/60 border-[#E6E0D4]'
                              }`}
                            >
                              <div className="h-2.5 w-2/3 rounded bg-[#161412] mb-2" />
                              <div className="h-2 w-3/4 rounded bg-[#D6CFC1]" />
                            </div>
                          </div>
                        </div>

                        {/* Preview Section 4 */}
                        <div className="p-4 sm:p-5 rounded-lg bg-[#161412] text-white space-y-2">
                          <div className="text-[10px] font-mono text-white/60">Closing Band</div>
                          <div className="h-3.5 w-1/2 rounded bg-[#FFFDF9]" />
                          <div className="h-2.5 w-3/4 rounded bg-white/30" />
                        </div>
                      </div>

                      {/* Scrubber Rail */}
                      <div className="absolute right-2 top-3 bottom-3 w-1 rounded-full bg-[#EFECE3]">
                        <div
                          className="w-full rounded-full bg-[#C83E22]"
                          style={{
                            height: '28%',
                            transform: `translateY(${(demoScrollY / MAX_DEMO_SCROLL) * 255}%)`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Tilted Human Maker's Note */}
            <aside
              aria-label="Why we built ScrollStudio"
              className="mt-6 mx-auto max-w-[440px] lg:mt-0 lg:mx-0 lg:max-w-[360px] lg:absolute lg:-bottom-4 lg:right-6 lg:rotate-[1.75deg] bg-[#FFFDF9] border border-[#E6E0D4] rounded-2xl p-5 sm:p-6 shadow-[0_22px_50px_-14px_rgba(22,20,18,0.22)] z-10"
            >
              <h2 className="font-display text-sm font-semibold text-[#161412] mb-2.5">
                Why we made ScrollStudio
              </h2>
              <div className="space-y-2.5 text-[13px] leading-relaxed text-[#575148]">
                <p>
                  Every time we finished building a site and tried to record a quick walkthrough,
                  ordinary screen recorders rushed past the parts people wanted to read.
                </p>
                <p>
                  Worse, scrolling around beforehand triggered one-time animations before the
                  recording even began.
                </p>
                <p className="text-[#161412] font-medium">
                  ScrollStudio films a website the way a real visitor explores it—slowing down,
                  pausing, and catching every animation smoothly.
                </p>
              </div>
            </aside>

            {/* Curved Terracotta Annotation pointing into the Maker's Note / Preview */}
            <div
              aria-hidden="true"
              className="hidden lg:flex items-center gap-2.5 absolute bottom-3 right-[392px] text-[#C83E22] text-xs font-medium max-w-[230px]"
            >
              <span className="text-right leading-snug">
                Try switching Rushed vs. ScrollStudio Pacing right above
              </span>
              <svg width="40" height="24" viewBox="0 0 40 24" fill="none" className="shrink-0">
                <path
                  d="M2 18C14 19 24 14 35 4M35 4L27 4M35 4L35 12"
                  stroke="#C83E22"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>
        </section>
      </div>

      {/* Feature Craft Pair — Warm Sandstone Contrast Style */}
      <section id="craft" className="py-16 sm:py-24 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#161412] text-balance">
              Always at the right pace.
            </h2>
            <p className="text-[15px] sm:text-base leading-relaxed text-[#575148]">
              Give hero headlines and pricing tables breathing room, glide past filler, or skip
              parts completely. No complicated video timeline to edit afterwards.
            </p>
            <ul className="space-y-2 pt-1 text-sm text-[#161412]">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[#C83E22] shrink-0" aria-hidden="true" />
                <span>Custom scroll speed, feel, and pauses per section</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[#C83E22] shrink-0" aria-hidden="true" />
                <span>Reorder, repeat, or skip any part of the page</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[#C83E22] shrink-0" aria-hidden="true" />
                <span>Click directly on the preview or wrap in a sleek browser frame</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-7">
            <div
              className="rounded-2xl p-5 sm:p-8 border border-[#EED4C6]"
              style={{
                background:
                  'linear-gradient(145deg, #FBF0EA 0%, #F5DFD5 100%)',
              }}
            >
              <div className="bg-[#FFFDF9] rounded-xl border border-[#E6E0D4] shadow-[0_20px_45px_-16px_rgba(22,20,18,0.18)] p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[#161412] pb-2 border-b border-[#E6E0D4]">
                  <span>Video Timeline</span>
                  <span className="font-mono text-[#575148]">Est. 11.4s · 3 steps</span>
                </div>

                {[
                  { step: '01', name: 'Hero & Headline', meta: '180 px/s · 1.2s pause', active: true },
                  { step: '02', name: 'Feature Showcase', meta: '140 px/s · 1.5s pause · Live motion', active: false },
                  { step: '03', name: 'Pricing & Details', meta: '220 px/s · 1.0s pause', active: false },
                ].map((item) => (
                  <div
                    key={item.step}
                    className={`flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 border ${
                      item.active
                        ? 'bg-[#FEF2EE] border-[#C83E22]/35'
                        : 'bg-[#F7F4EC] border-[#E6E0D4]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#161412] truncate">
                        {item.step}. {item.name}
                      </div>
                      <div className="text-[11px] font-mono text-[#575148] mt-0.5 truncate">
                        {item.meta}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[#C83E22] shrink-0">
                      Included
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Espresso Charcoal Contrast Band — 3-Step Workflow */}
      <section
        id="workflow"
        className="bg-[#161412] text-white py-16 sm:py-24 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #FFFDF9 1px, transparent 1px), linear-gradient(to bottom, #FFFDF9 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-7 space-y-3">
              <p className="text-xs font-mono text-[#B0A79B]">How ScrollStudio works</p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.06] text-balance">
                From any website link{' '}
                <span className="text-[#F47C5D]">to a polished video.</span>
              </h2>
            </div>
            <p className="lg:col-span-5 text-sm sm:text-base leading-relaxed text-[#D8D1C6]">
              Skip browser extensions and shaky screen cropping. Just paste a link, pick your
              style, and download ready-to-post MP4 clips or full-page images.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 pt-2">
            {[
              {
                idx: '01.',
                title: 'Paste a website link',
                body: 'Open any public page in Desktop, Laptop, Tablet, or Phone view while ScrollStudio automatically spots every section.',
              },
              {
                idx: '02.',
                title: 'Pick pace & frame',
                body: 'Choose a quick pacing style, hold longer on key sections, and wrap your video in a clean browser or phone frame.',
              },
              {
                idx: '03.',
                title: 'Download MP4 or images',
                body: 'Save smooth MP4 videos for social posts and demos—or full-page PNG images—kept organized right on your device.',
              },
            ].map((beat) => (
              <div
                key={beat.idx}
                className="border-t border-white/15 pt-5 space-y-2.5"
              >
                <div className="font-mono text-xs text-[#F47C5D]">{beat.idx}</div>
                <h3 className="font-display text-lg font-semibold text-white">
                  {beat.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#D8D1C6]">{beat.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Direct Answer-Engine & Visitor FAQ Section (1:1 synced with FAQPage JSON-LD) */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="bg-[#FFFDF9] py-16 sm:py-24 border-t border-[#E6E0D4]"
      >
        <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2.5 mb-10 sm:mb-12">
            <h2
              id="faq-heading"
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#161412] text-balance"
            >
              Common questions about ScrollStudio
            </h2>
            <p className="text-sm sm:text-base text-[#575148]">
              Simple answers on scroll animations, section pacing, export formats, and privacy.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8">
            {LANDING_FAQS.map((item) => (
              <article key={item.question} className="border-t border-[#E6E0D4] pt-5 space-y-2">
                <h3 className="font-display text-base font-semibold text-[#161412] leading-snug">
                  {item.question}
                </h3>
                <p className="text-sm leading-relaxed text-[#575148]">{item.answer}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Quiet Warm Closing Stage with Single CTA */}
      <section className="bg-[#F4F1EA] border-t border-[#E6E0D4] py-16 sm:py-20">
        <div className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#161412] text-balance">
            Your site took care to build. Record it with the same care.
          </h2>
          <p className="text-sm sm:text-base text-[#575148] max-w-[52ch] mx-auto">
            Open the studio to preview any public website, test smooth pacing, and save clean
            showcase videos in minutes.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenStudio}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 py-3 text-sm font-semibold rounded-lg bg-[#C83E22] text-white hover:bg-[#AE3218] shadow-[0_12px_28px_-8px_rgba(200,62,34,0.4)] transition-all whitespace-nowrap cursor-pointer"
            >
              <span>Open Studio</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Minimal Quiet Footer */}
      <footer className="bg-[#FFFDF9] border-t border-[#E6E0D4] py-7">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#575148]">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-[#161412]">ScrollStudio</span>
            <span aria-hidden="true">·</span>
            <span>Website scroll video &amp; screenshot studio</span>
          </div>
          <a
            href="#top"
            className="text-[#575148] hover:text-[#161412] transition-colors py-1"
          >
            Back to top
          </a>
        </div>
      </footer>
    </div>
  );
}
