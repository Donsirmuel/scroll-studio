import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Film,
  Pause,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { formatDurationMs } from '../lib/sequenceMath';
import type { JobStatus, RecordingJobProgress } from '../types/scrollstudio';

interface RecordingOverlayProps {
  job: RecordingJobProgress;
  onPause: () => void;
  onResume: () => void;
  onStopAndSave: () => void;
  onCancel: () => void;
  onRestart: () => void;
  onDismiss: () => void;
  onOpenReview: () => void;
}

const STATUS_LABELS: Record<JobStatus, string> = {
  queued: 'In Queue',
  initializing: 'Starting Browser',
  loading_website: 'Opening Website',
  analyzing_sections: 'Finding Sections',
  preparing_capture: 'Getting Ready',
  recording: 'Recording Video',
  paused: 'Paused',
  encoding: 'Creating MP4 Video',
  completed: 'Video Ready',
  failed: 'Something Went Wrong',
  cancelled: 'Cancelled',
};

const ENCODING_CAPTIONS = [
  'Putting your video frames together…',
  'Making scroll motion extra smooth…',
  'Finishing your downloadable MP4…',
];

const CAPTURE_PREP_CAPTIONS = [
  'Waiting for images and fonts to appear cleanly…',
  'Preparing the page so scroll animations play live…',
  'Setting up your custom scroll speeds and pauses…',
];

function StudioAssemblyStage({ job }: { job: RecordingJobProgress }) {
  const [captionIdx, setCaptionIdx] = useState(0);

  useEffect(() => {
    if (
      job.status !== 'encoding' &&
      job.status !== 'loading_website' &&
      job.status !== 'analyzing_sections' &&
      job.status !== 'preparing_capture'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setCaptionIdx((prev) => prev + 1);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [job.status]);

  const isPreparing =
    job.status === 'queued' ||
    job.status === 'initializing' ||
    job.status === 'loading_website' ||
    job.status === 'analyzing_sections' ||
    job.status === 'preparing_capture';
  const isRecording = job.status === 'recording';
  const isPaused = job.status === 'paused';
  const isEncoding = job.status === 'encoding';
  const isCompleted = job.status === 'completed';
  const isFailed = job.status === 'failed' || job.status === 'cancelled';

  const rotatingNote = isEncoding
    ? ENCODING_CAPTIONS[captionIdx % ENCODING_CAPTIONS.length]
    : isPreparing
      ? CAPTURE_PREP_CAPTIONS[captionIdx % CAPTURE_PREP_CAPTIONS.length]
      : null;

  return (
    <div
      aria-hidden="true"
      className="relative rounded-lg border border-[#3D3832] bg-[#161412] text-white overflow-hidden p-3.5 space-y-2.5"
    >
      {/* Subtle architectural grid backdrop */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,253,249,0.22) 1px, transparent 1px)',
          backgroundSize: '14px 14px',
        }}
      />

      {/* Visual assembly pipeline row */}
      <div className="relative flex items-center justify-between gap-3 h-20">
        {/* Left: Stylized Browser Frame */}
        <div className="w-[104px] h-full rounded-md border border-white/15 bg-[#24201C] overflow-hidden flex flex-col shrink-0">
          <div className="h-3.5 px-1.5 bg-white/5 border-b border-white/10 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-white/25" />
            <span className="w-1.5 h-1.5 rounded-full bg-white/25" />
            <span className="w-1.5 h-1.5 rounded-full bg-white/25" />
          </div>
          <div className="relative flex-1 overflow-hidden p-1.5">
            <div
              className={`space-y-1.5 ${
                isRecording ? 'ss-page-glide' : ''
              }`}
            >
              <div className="h-3 rounded-xs bg-[#C83E22]/55 border border-[#F47C5D]/70" />
              <div className="grid grid-cols-2 gap-1">
                <div className="h-4 rounded-xs bg-white/15" />
                <div className="h-4 rounded-xs bg-white/10" />
              </div>
              <div className="h-3.5 rounded-xs bg-white/20" />
              <div className="h-5 rounded-xs bg-white/10" />
              <div className="h-3 rounded-xs bg-white/15" />
            </div>

            {/* Laser scan sweep while preparing the site */}
            {isPreparing && (
              <div className="ss-scan-sweep absolute inset-x-0 top-0 h-0.5 bg-[#F47C5D] shadow-[0_0_8px_#F47C5D]" />
            )}
          </div>
        </div>

        {/* Center: Frame Conveyor Track */}
        <div className="relative flex-1 h-12 flex items-center justify-center overflow-hidden">
          <div className="w-full h-px bg-white/15" />

          {!isFailed && !isPaused && !isCompleted && (
            <>
              <div
                className="ss-frame-conveyor absolute left-2 w-7 h-5 rounded-xs border border-[#F47C5D]/75 bg-[#C83E22]/35 flex items-center justify-center"
                style={{ animationDelay: '0ms' }}
              >
                <div className="w-3.5 h-2 rounded-[1px] bg-white/65" />
              </div>
              <div
                className="ss-frame-conveyor absolute left-2 w-7 h-5 rounded-xs border border-white/30 bg-white/10 flex items-center justify-center"
                style={{ animationDelay: '600ms' }}
              >
                <div className="w-3.5 h-2 rounded-[1px] bg-white/45" />
              </div>
              <div
                className="ss-frame-conveyor absolute left-2 w-7 h-5 rounded-xs border border-[#F47C5D]/55 bg-[#C83E22]/25 flex items-center justify-center"
                style={{ animationDelay: '1200ms' }}
              >
                <div className="w-3.5 h-2 rounded-[1px] bg-white/55" />
              </div>
            </>
          )}

          {isCompleted && (
            <div className="relative z-10 px-2.5 py-1 rounded bg-[#15803D]/25 border border-[#4ADE80]/50 text-[10px] font-mono text-[#86EFAC]">
              MP4 Ready
            </div>
          )}

          {isPaused && (
            <div className="relative z-10 px-2.5 py-1 rounded bg-[#B45309]/25 border border-[#FCD34D]/50 text-[10px] font-mono text-[#FCD34D]">
              Paused
            </div>
          )}
        </div>

        {/* Right: Video Reel / Rhythm Equalizer */}
        <div className="w-[88px] h-full rounded-md border border-white/15 bg-[#24201C] p-2 flex flex-col items-center justify-between shrink-0">
          <div className="relative w-8 h-8 flex items-center justify-center">
            <svg
              viewBox="0 0 36 36"
              className={`w-8 h-8 ${
                isRecording || isEncoding || isPreparing ? 'ss-reel-spin' : ''
              }`}
            >
              <circle
                cx="18"
                cy="18"
                r="14"
                fill="none"
                stroke="rgba(255,253,249,0.16)"
                strokeWidth="2.5"
              />
              <circle
                cx="18"
                cy="18"
                r="14"
                fill="none"
                stroke={isCompleted ? '#4ADE80' : isFailed ? '#F87171' : '#F47C5D'}
                strokeWidth="2.5"
                strokeDasharray="28 60"
                strokeLinecap="round"
              />
              <circle cx="18" cy="18" r="3.5" fill="rgba(255,253,249,0.85)" />
            </svg>
          </div>

          <div className="flex items-end gap-1 h-4">
            {[0, 140, 280, 420, 210].map((delay, i) => (
              <span
                key={i}
                style={{
                  animationDelay: `${delay}ms`,
                }}
                className={`w-1.5 h-3.5 rounded-[1px] ${
                  isCompleted
                    ? 'bg-[#4ADE80]'
                    : isFailed
                      ? 'bg-[#F87171]/60'
                      : isPaused
                        ? 'bg-[#FBBF24]/75'
                        : 'ss-cadence-bar bg-[#F47C5D]'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Stage caption strip */}
      <div className="relative flex items-center justify-between gap-2 text-[11px] text-white/80 border-t border-white/10 pt-2">
        <span className="truncate">
          {rotatingNote ||
            (isRecording
              ? `Filming ${job.currentSectionName || 'website scroll'}…`
              : isCompleted
                ? 'Your MP4 video is ready to watch and download.'
                : isPaused
                  ? 'Recording paused right here.'
                  : 'Recording stopped.')}
        </span>
        <span className="font-mono text-[10px] text-white/60 shrink-0">
          {isEncoding ? 'MP4' : isRecording ? `${job.currentSpeedPxPerSec} px/s` : `${job.progress}%`}
        </span>
      </div>
    </div>
  );
}

export function RecordingOverlay({
  job,
  onPause,
  onResume,
  onStopAndSave,
  onCancel,
  onRestart,
  onDismiss,
  onOpenReview,
}: RecordingOverlayProps) {
  const isActive =
    job.status === 'queued' ||
    job.status === 'initializing' ||
    job.status === 'loading_website' ||
    job.status === 'analyzing_sections' ||
    job.status === 'preparing_capture' ||
    job.status === 'recording' ||
    job.status === 'paused' ||
    job.status === 'encoding';

  const canPauseResume = job.status === 'recording' || job.status === 'paused';

  useEffect(() => {
    if (isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, onDismiss]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recording-dialog-title"
      className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg shadow-xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E6E0D4] flex items-center justify-between">
          <div className="flex items-center gap-2">
            {job.status === 'completed' ? (
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
            ) : job.status === 'failed' ? (
              <AlertTriangle className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
            ) : job.status === 'encoding' ? (
              <Clapperboard className="w-4 h-4 text-[#C83E22]" aria-hidden="true" />
            ) : (
              <Film className="w-4 h-4 text-[#C83E22]" aria-hidden="true" />
            )}
            <h2 id="recording-dialog-title" className="font-display text-sm font-semibold text-[#161412]">
              {STATUS_LABELS[job.status]}
            </h2>
          </div>

          {!isActive && (
            <button
              type="button"
              onClick={onDismiss}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#575148] hover:text-[#161412] rounded cursor-pointer"
              aria-label="Close recording dialog"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <StudioAssemblyStage job={job} />

          <p aria-live="polite" className="text-xs text-[#575148]">
            {job.message}
          </p>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="h-2 w-full bg-[#EFECE3] rounded-full overflow-hidden">
              <div
                style={{ width: `${Math.max(2, Math.min(100, job.progress))}%` }}
                className={`h-full transition-[width] duration-200 ${
                  job.status === 'failed'
                    ? 'bg-[#B91C1C]'
                    : job.status === 'completed'
                      ? 'bg-[#15803D]'
                      : 'bg-[#C83E22]'
                }`}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#787066]">
              <span>{job.progress}%</span>
              <span>
                Elapsed {formatDurationMs(job.elapsedMs)}
                {job.estimatedRemainingMs > 0 && isActive
                  ? ` · About ${formatDurationMs(job.estimatedRemainingMs)} left`
                  : ''}
              </span>
            </div>
          </div>

          {/* Live Capture Metrics */}
          {(job.status === 'recording' || job.status === 'paused') && (
            <div className="p-3 bg-[#F7F4EC] border border-[#E6E0D4] rounded-md grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[11px] text-[#787066]">Current Section</div>
                <div className="font-medium text-[#161412] truncate">
                  {job.currentSectionName || 'Scrolling Page'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#787066]">Position & Speed</div>
                <div className="font-mono tabular-nums text-[#161412]">
                  {job.currentScrollY}px · {job.currentSpeedPxPerSec} px/s
                </div>
              </div>
            </div>
          )}

          {job.error && (
            <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
              {job.error}
            </div>
          )}

          {/* Controls */}
          <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
            {canPauseResume && (
              <>
                {job.status === 'paused' ? (
                  <button
                    type="button"
                    onClick={onResume}
                    className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold bg-[#C83E22] text-white rounded-md hover:bg-[#AE3218] cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPause}
                    className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium bg-[#FFFDF9] border border-[#D6CFC1] text-[#161412] rounded-md hover:bg-[#F7F4EC] cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopAndSave}
                  className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Finish & Save</span>
                </button>
              </>
            )}

            {isActive && job.status !== 'encoding' && (
              <>
                <button
                  type="button"
                  onClick={onRestart}
                  className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium bg-[#FFFDF9] border border-[#D6CFC1] text-[#161412] rounded-md hover:bg-[#F7F4EC] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Start Over</span>
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
              </>
            )}

            {job.status === 'completed' && (
              <>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#575148] hover:text-[#161412] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={onOpenReview}
                  className="min-h-[42px] sm:min-h-0 px-4 py-2 sm:py-1.5 text-xs font-semibold bg-[#C83E22] text-white rounded-md hover:bg-[#AE3218] cursor-pointer"
                >
                  Watch & Download MP4
                </button>
              </>
            )}

            {(job.status === 'failed' || job.status === 'cancelled') && (
              <>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#575148] hover:text-[#161412] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Try Again</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
