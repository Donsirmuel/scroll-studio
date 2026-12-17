import { Camera, Video } from 'lucide-react';
import type { StudioCaptureMode } from '../types/scrollstudio';
import { BrandMark } from './BrandMark';

export type NavSection = 'capture' | 'projects' | 'settings';

interface TopBarProps {
  activeNav: NavSection;
  onNavigate: (nav: NavSection) => void;
  onOpenLanding: () => void;
  projectName: string;
  onRenameProject: (name: string) => void;
  studioCaptureMode?: StudioCaptureMode;
  canRecord: boolean;
  isRecording: boolean;
  canTakeScreenshot?: boolean;
  isCapturingScreenshot?: boolean;
  hasLastVideo: boolean;
  showingVideoReview: boolean;
  onToggleVideoReview: () => void;
  onStartRecording: () => void;
  onTakeScreenshot?: () => void;
}

export function TopBar({
  activeNav,
  onNavigate,
  onOpenLanding,
  projectName,
  onRenameProject,
  studioCaptureMode = 'record',
  canRecord,
  isRecording,
  canTakeScreenshot = false,
  isCapturingScreenshot = false,
  hasLastVideo,
  showingVideoReview,
  onToggleVideoReview,
  onStartRecording,
  onTakeScreenshot,
}: TopBarProps) {
  const isScreenshotMode = studioCaptureMode === 'screenshot' && activeNav === 'capture';

  return (
    <header className="h-12 sm:h-14 shrink-0 bg-[#FFFDF9] border-b border-[#E6E0D4] px-2.5 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8 w-full overflow-hidden">
      {/* Zone 1: Brand wordmark */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onOpenLanding}
          title="Back to home page"
          aria-label="Back to ScrollStudio home page"
          className="flex items-center justify-center sm:justify-start gap-2 text-left whitespace-nowrap shrink-0 rounded cursor-pointer min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 py-1 hover:opacity-85 transition-opacity"
        >
          <BrandMark className="w-7 h-7" />
          <span className="hidden min-[500px]:inline font-display text-[15px] sm:text-[17px] font-semibold tracking-tight text-[#161412]">
            ScrollStudio
          </span>
        </button>

        {activeNav === 'capture' && (
          <div className="hidden lg:flex items-center gap-2 pl-3 border-l border-[#E6E0D4] min-w-0">
            <input
              type="text"
              value={projectName}
              onChange={(e) => onRenameProject(e.target.value)}
              aria-label="Current project name"
              className="text-sm font-medium text-[#161412] bg-transparent border border-transparent hover:border-[#E6E0D4] focus:border-[#C83E22] focus:bg-[#FFFDF9] rounded px-2 py-1 outline-none transition-colors w-32 xl:w-44 2xl:w-48 truncate"
            />
          </div>
        )}
      </div>

      {/* Zone 2: Clean single-line navigation */}
      <nav aria-label="Primary navigation" className="flex items-center gap-2.5 sm:gap-5 lg:gap-6 text-xs sm:text-sm font-medium min-w-0">
        {(
          [
            { id: 'capture', label: 'Studio', shortLabel: 'Studio' },
            { id: 'projects', label: 'Saved Videos', shortLabel: 'Saved' },
            { id: 'settings', label: 'Preferences', shortLabel: 'Prefs' },
          ] as const
        ).map((item) => {
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[40px] px-1 inline-flex items-center border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#C83E22] text-[#161412] font-semibold'
                  : 'border-transparent text-[#575148] hover:text-[#161412]'
              }`}
            >
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Primary action */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {activeNav === 'capture' && hasLastVideo && (
          <button
            type="button"
            onClick={onToggleVideoReview}
            title={showingVideoReview ? 'Back to Editor' : 'Watch Video'}
            aria-label={showingVideoReview ? 'Back to Editor' : 'Watch Created Video'}
            className={`inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-[36px] px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showingVideoReview
                ? 'bg-[#161412] text-white border-[#161412]'
                : 'bg-[#FFFDF9] text-[#161412] border-[#D6CFC1] hover:bg-[#F7F4EC]'
            }`}
          >
            <Video className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">
              {showingVideoReview ? 'Back to Editor' : 'Watch Video'}
            </span>
          </button>
        )}

        {isScreenshotMode ? (
          <button
            type="button"
            data-tour="record-cta"
            disabled={!canTakeScreenshot || isCapturingScreenshot}
            onClick={() => onTakeScreenshot?.()}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[38px] sm:min-h-[36px] px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-md bg-[#161412] text-white hover:bg-[#2E2924] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">{isCapturingScreenshot ? 'Snapping…' : 'Snap'}</span>
            <span className="hidden sm:inline">
              {isCapturingScreenshot ? 'Saving Image…' : 'Save Screenshot'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-tour="record-cta"
            disabled={!canRecord || isRecording}
            onClick={onStartRecording}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[38px] sm:min-h-[36px] px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-md bg-[#C83E22] text-white hover:bg-[#AE3218] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-white/90 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">{isRecording ? 'Recording…' : 'Record'}</span>
            <span className="hidden sm:inline">
              {isRecording ? 'Recording Video…' : 'Record Video'}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
