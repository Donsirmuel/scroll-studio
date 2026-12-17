import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  Film,
  Layers,
  ListPlus,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { parseBatchUrlInput } from '../lib/batchQueue';
import type {
  BatchQueueItem,
  BatchScrollStrategy,
  ScrollProject,
} from '../types/scrollstudio';

interface BatchImportModalProps {
  open: boolean;
  onClose: () => void;
  queue: BatchQueueItem[];
  isRunning: boolean;
  stopAfterCurrent: boolean;
  strategy: BatchScrollStrategy;
  onChangeStrategy: (strategy: BatchScrollStrategy) => void;
  onAddUrls: (items: Array<{ url: string; hostname: string }>) => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (id: string, dir: 'up' | 'down') => void;
  onRetryItem: (id: string) => void;
  onClearFinished: () => void;
  onStartQueue: () => void;
  onStopAfterCurrent: () => void;
  onCancelCurrentAndStop: () => void;
  onOpenProjectById: (projectId: string) => void;
  canRecord: boolean;
  activeDefaultsSummary: string;
  projects: ScrollProject[];
}

export function BatchImportModal({
  open,
  onClose,
  queue,
  isRunning,
  stopAfterCurrent,
  strategy,
  onChangeStrategy,
  onAddUrls,
  onRemoveItem,
  onMoveItem,
  onRetryItem,
  onClearFinished,
  onStartQueue,
  onStopAfterCurrent,
  onCancelCurrentAndStop,
  onOpenProjectById,
  canRecord,
  activeDefaultsSummary,
  projects,
}: BatchImportModalProps) {
  const [rawInput, setRawInput] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const parsedPreview = useMemo(
    () =>
      parseBatchUrlInput(
        rawInput,
        queue.map((q) => q.url)
      ),
    [rawInput, queue]
  );

  const pendingCount = queue.filter((q) => q.status === 'pending').length;
  const completedCount = queue.filter((q) => q.status === 'completed').length;
  const failedCount = queue.filter((q) => q.status === 'failed' || q.status === 'cancelled').length;

  if (!open) return null;

  const handleAddFromTextarea = () => {
    if (parsedPreview.validUrls.length === 0) {
      if (parsedPreview.invalidEntries.length > 0) {
        setImportFeedback(
          `Skipped ${parsedPreview.invalidEntries.length} invalid ${
            parsedPreview.invalidEntries.length === 1 ? 'link' : 'links'
          }. Paste public https:// links.`
        );
      }
      return;
    }
    onAddUrls(parsedPreview.validUrls);
    setRawInput('');
    setImportFeedback(
      parsedPreview.invalidEntries.length > 0
        ? `Added ${parsedPreview.validUrls.length} link(s); skipped ${parsedPreview.invalidEntries.length} invalid.`
        : `Added ${parsedPreview.validUrls.length} link(s) to your queue.`
    );
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseBatchUrlInput(
      text,
      queue.map((q) => q.url)
    );
    if (res.validUrls.length > 0) {
      onAddUrls(res.validUrls);
      setImportFeedback(
        `Added ${res.validUrls.length} link(s) from ${file.name}${
          res.invalidEntries.length > 0 ? ` (${res.invalidEntries.length} skipped)` : ''
        }.`
      );
    } else {
      setImportFeedback(`No valid website links found in ${file.name}.`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-modal-title"
      className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E6E0D4] flex items-center justify-between gap-3 shrink-0 bg-[#F7F4EC]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#C83E22] shrink-0" aria-hidden="true" />
              <h2
                id="batch-modal-title"
                className="font-display text-sm sm:text-base font-semibold text-[#161412] truncate"
              >
                Record Multiple Websites in a Row
              </h2>
            </div>
            <p className="text-[11px] text-[#575148] mt-0.5 truncate">
              Uses your current setup: <span className="font-mono">{activeDefaultsSummary}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close multiple links dialog"
            className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Import Box */}
          <div className="p-3.5 sm:p-4 rounded-lg border border-[#E6E0D4] bg-[#F7F4EC] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="batch-url-textarea"
                className="text-xs font-semibold text-[#161412]"
              >
                Paste Website Links (one per line or comma-separated)
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.csv,text/plain,text/csv"
                  onChange={handleFileImport}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 text-[11px] font-medium bg-[#FFFDF9] border border-[#D6CFC1] rounded-md text-[#161412] hover:bg-[#EFECE3] cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5 text-[#575148]" aria-hidden="true" />
                  <span>Upload .txt / .csv</span>
                </button>
              </div>
            </div>

            <textarea
              id="batch-url-textarea"
              rows={3}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                if (importFeedback) setImportFeedback(null);
              }}
              placeholder={'https://example.com\nhttps://stripe.com\nhttps://linear.app'}
              className="w-full px-3 py-2.5 text-xs font-mono bg-[#FFFDF9] border border-[#D6CFC1] rounded-md text-[#161412] placeholder:text-[#787066] focus:border-[#C83E22] focus:outline-none resize-y min-h-[84px]"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="batch-strategy-select"
                  className="text-[11px] font-medium text-[#575148]"
                >
                  How to Scroll Each Site:
                </label>
                <select
                  id="batch-strategy-select"
                  value={strategy}
                  disabled={isRunning}
                  onChange={(e) => onChangeStrategy(e.target.value as BatchScrollStrategy)}
                  className="min-h-[36px] px-2.5 py-1 text-xs bg-[#FFFDF9] border border-[#D6CFC1] rounded-md text-[#161412] disabled:opacity-60 cursor-pointer"
                >
                  <option value="section-based">By Section (pause at each block)</option>
                  <option value="continuous">Smooth Glide (top to bottom)</option>
                  <option value="hero-only">Hero Only (top spotlight, no scroll)</option>
                  <option value="inherit">Same as Current Workspace</option>
                </select>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {rawInput.trim() && (
                  <span className="text-[11px] font-mono tabular-nums text-[#575148]">
                    {parsedPreview.validUrls.length} ready
                    {parsedPreview.invalidEntries.length > 0
                      ? ` · ${parsedPreview.invalidEntries.length} skipped`
                      : ''}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleAddFromTextarea}
                  disabled={!rawInput.trim()}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Links</span>
                </button>
              </div>
            </div>

            {importFeedback && (
              <p role="status" className="text-[11px] text-[#C83E22] font-medium">
                {importFeedback}
              </p>
            )}
          </div>

          {/* Queue Header & Empty State */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <h3 className="font-semibold text-[#161412]">
                  Recording Queue ({queue.length})
                </h3>
                {queue.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-[#575148]">
                    {completedCount} ready · {pendingCount} waiting
                    {failedCount > 0 ? ` · ${failedCount} attention` : ''}
                  </span>
                )}
              </div>

              {(completedCount > 0 || failedCount > 0) && (
                <button
                  type="button"
                  onClick={onClearFinished}
                  className="text-[11px] font-medium text-[#575148] hover:text-[#161412] px-2 py-1 rounded hover:bg-[#EFECE3] cursor-pointer"
                >
                  Clear finished
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div className="border border-dashed border-[#D6CFC1] rounded-lg p-6 text-center space-y-2 bg-[#FFFDF9]">
                <Film className="w-5 h-5 text-[#787066] mx-auto" aria-hidden="true" />
                <p className="text-xs font-medium text-[#161412]">
                  Your queue is empty
                </p>
                <p className="text-[11px] text-[#787066] max-w-md mx-auto">
                  Paste multiple website links above or upload a .txt / .csv file to record each one into its own downloadable MP4 video automatically.
                </p>
              </div>
            ) : (
              <div className="border border-[#E6E0D4] rounded-lg divide-y divide-[#EFECE3] bg-[#FFFDF9]">
                {queue.map((item, idx) => {
                  const isActiveItem =
                    item.status === 'initializing' ||
                    item.status === 'loading_website' ||
                    item.status === 'analyzing_sections' ||
                    item.status === 'preparing_capture' ||
                    item.status === 'recording' ||
                    item.status === 'paused' ||
                    item.status === 'encoding';
                  const hasProject =
                    item.projectId && projects.some((p) => p.id === item.projectId);

                  return (
                    <div
                      key={item.id}
                      className={`p-3 sm:px-4 space-y-2 ${
                        isActiveItem ? 'bg-[#FEF2EE]/70' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="w-6 h-6 rounded bg-[#F7F4EC] text-[11px] font-mono tabular-nums font-semibold text-[#575148] flex items-center justify-center shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-semibold text-[#161412] truncate">
                                {item.hostname}
                              </span>
                              {item.status === 'completed' && (
                                <CheckCircle2
                                  className="w-3.5 h-3.5 text-[#15803D] shrink-0"
                                  aria-label="Completed"
                                />
                              )}
                              {(item.status === 'failed' || item.status === 'cancelled') && (
                                <AlertTriangle
                                  className="w-3.5 h-3.5 text-[#B91C1C] shrink-0"
                                  aria-label={item.status}
                                />
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-[#787066] truncate">
                              {item.url}
                            </div>
                          </div>
                        </div>

                        {/* Item Actions */}
                        <div className="flex items-center gap-1 shrink-0">
                          {item.status === 'completed' && item.downloadUrl && (
                            <a
                              href={item.downloadUrl}
                              download={item.output?.filename || `${item.hostname}_scrollstudio.mp4`}
                              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-[11px] font-semibold bg-[#C83E22] text-white rounded hover:bg-[#AE3218]"
                            >
                              <Download className="w-3 h-3" aria-hidden="true" />
                              <span>MP4</span>
                            </a>
                          )}

                          {hasProject && item.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenProjectById(item.projectId!);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-[11px] font-medium bg-[#FFFDF9] border border-[#D6CFC1] text-[#161412] rounded hover:bg-[#F7F4EC] cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              <span>Open</span>
                            </button>
                          )}

                          {(item.status === 'failed' || item.status === 'cancelled') && (
                            <button
                              type="button"
                              onClick={() => onRetryItem(item.id)}
                              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-[11px] font-medium bg-[#FFFDF9] border border-[#D6CFC1] text-[#161412] rounded hover:bg-[#F7F4EC] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              <span>Try Again</span>
                            </button>
                          )}

                          {item.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0 || isRunning}
                                onClick={() => onMoveItem(item.id, 'up')}
                                aria-label={`Move ${item.hostname} up`}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#575148] hover:text-[#161412] rounded hover:bg-[#EFECE3] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === queue.length - 1 || isRunning}
                                onClick={() => onMoveItem(item.id, 'down')}
                                aria-label={`Move ${item.hostname} down`}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#575148] hover:text-[#161412] rounded hover:bg-[#EFECE3] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}

                          {!isActiveItem && (
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.id)}
                              aria-label={`Remove ${item.hostname} from queue`}
                              className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#575148] hover:text-[#B91C1C] rounded hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Status & Progress */}
                      <div className="space-y-1 pl-8">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={
                              item.status === 'failed' || item.status === 'cancelled'
                                ? 'text-[#B91C1C]'
                                : isActiveItem
                                  ? 'text-[#C83E22] font-medium'
                                  : 'text-[#575148]'
                            }
                          >
                            {item.error ? item.error : item.message}
                          </span>
                          <span className="font-mono tabular-nums text-[#575148]">
                            {item.durationSec !== undefined && item.status === 'completed'
                              ? `${item.durationSec}s`
                              : `${item.progress}%`}
                          </span>
                        </div>
                        {(isActiveItem || item.status === 'completed') && (
                          <div className="h-1.5 w-full bg-[#EFECE3] rounded-full overflow-hidden">
                            <div
                              style={{ width: `${Math.max(2, Math.min(100, item.progress))}%` }}
                              className={`h-full transition-[width] duration-200 ${
                                item.status === 'completed'
                                  ? 'bg-[#15803D]'
                                  : 'bg-[#C83E22]'
                              }`}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E6E0D4] bg-[#F7F4EC] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-[#575148]">
            {!canRecord
              ? 'Recording requires a connected desktop recording engine.'
              : isRunning
                ? stopAfterCurrent
                  ? 'Stopping once the current website finishes…'
                  : 'Recording each website in order—one after another.'
                : 'Finished videos save directly into your Saved Videos library.'}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {isRunning ? (
              <>
                <button
                  type="button"
                  disabled={stopAfterCurrent}
                  onClick={onStopAfterCurrent}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-medium bg-[#FFFDF9] border border-[#D6CFC1] text-[#161412] rounded-md hover:bg-[#EFECE3] disabled:opacity-50 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{stopAfterCurrent ? 'Stopping Soon…' : 'Pause After Current'}</span>
                </button>
                <button
                  type="button"
                  onClick={onCancelCurrentAndStop}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-semibold bg-[#B91C1C] text-white rounded-md hover:bg-[#991B1B] cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stop Queue</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#575148] hover:text-[#161412] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!canRecord || pendingCount === 0}
                  onClick={onStartQueue}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-4 py-1.5 text-xs font-semibold bg-[#C83E22] text-white rounded-md hover:bg-[#AE3218] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Start Recording Queue ({pendingCount})
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
