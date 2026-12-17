import { useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Camera,
  CheckSquare,
  Crosshair,
  FastForward,
  Globe,
  GripVertical,
  Layers,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
} from 'lucide-react';
import type { EngineStatus } from '../engine/CaptureEngine';
import type { DetectedSection, LoadedPageMetadata } from '../types/scrollstudio';

interface LeftStructureSidebarProps {
  engineStatus: EngineStatus;
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  onLoadUrl: () => void;
  onProceedNow: () => void;
  onReloadPage: () => void;
  isLoadingPage: boolean;
  loadError: string | null;
  pageMeta: LoadedPageMetadata | null;
  sections: DetectedSection[];
  selectedSectionId: string | null;
  onSelectSection: (sectionId: string) => void;
  onToggleSectionIncluded: (sectionId: string) => void;
  onSelectAllSections: () => void;
  onDeselectAllSections: () => void;
  onRenameSection: (sectionId: string, name: string) => void;
  onMoveSection: (sectionId: string, direction: 'up' | 'down') => void;
  onReorderSection: (fromIndex: number, toIndex: number) => void;
  onRemoveSection: (sectionId: string) => void;
  onRefreshDetection: () => void;
  isRefreshingSections: boolean;
  onAddManualBounds: (name: string, startY: number, endY: number) => void;
  onJumpToSectionY: (startY: number) => void;
  onQuickSectionScreenshot: (section: DetectedSection) => void;
  isPickingElement: boolean;
  onTogglePickElement: () => void;
  onOpenBatchModal: () => void;
  batchSummaryLabel?: string | null;
  onContinueToStyle?: () => void;
}

export function LeftStructureSidebar({
  engineStatus,
  urlInput,
  onUrlInputChange,
  onLoadUrl,
  onProceedNow,
  onReloadPage,
  isLoadingPage,
  loadError,
  pageMeta,
  sections,
  selectedSectionId,
  onSelectSection,
  onToggleSectionIncluded,
  onSelectAllSections,
  onDeselectAllSections,
  onRenameSection,
  onMoveSection,
  onReorderSection,
  onRemoveSection,
  onRefreshDetection,
  isRefreshingSections,
  onAddManualBounds,
  onJumpToSectionY,
  onQuickSectionScreenshot,
  isPickingElement,
  onTogglePickElement,
  onOpenBatchModal,
  batchSummaryLabel,
  onContinueToStyle,
}: LeftStructureSidebarProps) {
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('Custom Area');
  const [manualStartY, setManualStartY] = useState('0');
  const [manualEndY, setManualEndY] = useState('800');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const includedCount = sections.filter((s) => s.included).length;

  const visibleSections = sectionFilter.trim()
    ? sections.filter((s) => {
        const q = sectionFilter.trim().toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.tagName.toLowerCase().includes(q) ||
          (s.heading || '').toLowerCase().includes(q)
        );
      })
    : sections;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sY = Math.max(0, parseInt(manualStartY, 10) || 0);
    const eY = Math.max(sY + 60, parseInt(manualEndY, 10) || sY + 400);
    onAddManualBounds(manualName.trim() || 'Custom Area', sY, eY);
    setShowManualForm(false);
  };

  const commitRename = (sectionId: string) => {
    const trimmed = editingText.trim();
    if (trimmed) {
      onRenameSection(sectionId, trimmed);
    }
    setEditingId(null);
  };

  return (
    <aside
      aria-label="Website link and page sections"
      data-tour="sections-panel"
      className="w-full lg:w-[275px] xl:w-[310px] 2xl:w-[330px] shrink-0 bg-[#FFFDF9] lg:border-r border-[#E6E0D4] flex flex-col h-full overflow-hidden"
    >
      {/* 1. Website Link Input */}
      <div className="p-3.5 border-b border-[#E6E0D4] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#161412] tracking-tight">
            1. Website Link
          </span>
          <div className="flex items-center gap-2 min-w-0">
            {pageMeta && (
              <span className="text-[11px] font-mono tabular-nums text-[#575148] truncate">
                {pageMeta.scrollWidth}×{pageMeta.scrollHeight}px
              </span>
            )}
            <button
              type="button"
              onClick={onOpenBatchModal}
              title="Add several website links to record one after another"
              className="inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 text-[11px] font-medium rounded border border-[#D6CFC1] bg-[#F7F4EC] text-[#161412] hover:bg-[#EFECE3] whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3 h-3 text-[#C83E22]" aria-hidden="true" />
              <span>{batchSummaryLabel || 'Queue Links'}</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onLoadUrl();
          }}
          className="flex items-center gap-1.5"
        >
          <div className="relative flex-1 min-w-0">
            <Globe className="w-3.5 h-3.5 text-[#575148] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="url"
              inputMode="url"
              value={urlInput}
              onChange={(e) => onUrlInputChange(e.target.value)}
              placeholder="Paste website link…"
              aria-label="Website link"
              className="w-full min-h-[42px] lg:min-h-[38px] pl-8 pr-2.5 py-2 text-sm lg:text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] placeholder:text-[#787066] focus:bg-[#FFFDF9] focus:border-[#C83E22] transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={isLoadingPage || !engineStatus.capabilities.canLoadRemoteWebsite}
            title={
              engineStatus.capabilities.canLoadRemoteWebsite
                ? 'Open website in studio'
                : 'Live capture requires the desktop/server engine or Android app'
            }
            className="min-h-[42px] lg:min-h-[38px] px-3.5 py-2 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLoadingPage ? 'Opening…' : pageMeta ? 'Reload' : 'Open'}
          </button>
          {pageMeta && (
            <button
              type="button"
              disabled={isLoadingPage}
              onClick={onReloadPage}
              title="Refresh website"
              aria-label="Refresh current website"
              className="min-w-[42px] min-h-[42px] lg:min-w-[38px] lg:min-h-[38px] flex items-center justify-center border border-[#D6CFC1] rounded-md text-[#575148] hover:text-[#161412] hover:bg-[#F7F4EC] disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isLoadingPage ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          )}
        </form>

        {!engineStatus.available && engineStatus.connectionState !== 'connecting' && (
          <div role="status" className="p-2.5 rounded-md bg-[#FEF3C7] border border-[#FCD34D] text-[#92400E] text-[11px] leading-snug">
            <strong>Preview engine offline:</strong>{' '}
            {engineStatus.adapter === 'android-native'
              ? 'Android recording service is not connected.'
              : 'Live website recording requires the ScrollStudio server or Android app.'}
          </div>
        )}

        {isLoadingPage && (
          <div role="status" className="p-2.5 rounded-md bg-[#F7F4EC] border border-[#E6E0D4] flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#575148]">Opening website…</span>
            <button
              type="button"
              onClick={onProceedNow}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-[#FFFDF9] border border-[#D6CFC1] text-[#161412] rounded hover:bg-[#EFECE3] whitespace-nowrap cursor-pointer"
            >
              <FastForward className="w-3 h-3" aria-hidden="true" />
              <span>Skip Wait</span>
            </button>
          </div>
        )}

        {/* Quick sample URLs if nothing loaded yet */}
        {!pageMeta && !isLoadingPage && (
          <div className="flex items-center gap-2 text-[11px] text-[#575148] flex-wrap">
            <span>Examples:</span>
            {['https://stripe.com', 'https://linear.app', 'https://example.com'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => onUrlInputChange(sample)}
                className="underline decoration-[#D6CFC1] hover:text-[#C83E22] hover:decoration-[#C83E22] cursor-pointer py-0.5"
              >
                {sample.replace('https://', '')}
              </button>
            ))}
          </div>
        )}

        {loadError && (
          <div role="alert" className="p-2.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-snug">{loadError}</span>
          </div>
        )}

        {pageMeta?.readinessTimedOut && (
          <div role="status" className="p-2 rounded-md bg-[#FEF3C7] border border-[#FCD34D] text-[#92400E] text-[11px] leading-snug">
            The page finished loading slowly in the background, so you can start customizing right away.
          </div>
        )}
      </div>

      {/* 2. Page Sections Header & Quick Tools */}
      <div className="px-3.5 py-2 border-b border-[#E6E0D4] bg-[#F7F4EC]/75 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers className="w-3.5 h-3.5 text-[#575148] shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-semibold text-[#161412] truncate">Page Sections</h2>
          <span className="text-[11px] font-mono tabular-nums text-[#575148]">
            {includedCount}/{sections.length}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onSelectAllSections}
            disabled={sections.length === 0}
            title="Select all sections"
            aria-label="Select all sections"
            className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] rounded disabled:opacity-40 cursor-pointer"
          >
            <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDeselectAllSections}
            disabled={sections.length === 0}
            title="Uncheck all sections"
            aria-label="Uncheck all sections"
            className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] rounded disabled:opacity-40 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRefreshDetection}
            disabled={!pageMeta || isRefreshingSections}
            title="Find sections again"
            aria-label="Find page sections again"
            className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#575148] hover:text-[#161412] hover:bg-[#EFECE3] rounded disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingSections ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 3. Click-to-Add & Search Filter */}
      {(pageMeta || sections.length > 4) && (
        <div className="px-3.5 py-2 border-b border-[#E6E0D4] space-y-2 bg-[#FFFDF9]">
          {pageMeta && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={isPickingElement}
                onClick={onTogglePickElement}
                className={`flex-1 min-h-[40px] lg:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  isPickingElement
                    ? 'bg-[#C83E22] text-white border-[#C83E22]'
                    : 'bg-[#F7F4EC] text-[#161412] border-[#D6CFC1] hover:bg-[#EFECE3]'
                }`}
              >
                <Crosshair className="w-3 h-3" aria-hidden="true" />
                <span>{isPickingElement ? 'Click Page Block…' : 'Click on Page'}</span>
              </button>
              <button
                type="button"
                aria-expanded={showManualForm}
                onClick={() => setShowManualForm((v) => !v)}
                className="min-h-[40px] lg:min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded border bg-[#F7F4EC] text-[#161412] border-[#D6CFC1] hover:bg-[#EFECE3] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Custom Area</span>
              </button>
            </div>
          )}

          {sections.length > 4 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#575148] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                placeholder="Search sections…"
                aria-label="Search detected sections"
                className="w-full min-h-[32px] pl-8 pr-2.5 py-1 text-xs bg-[#F7F4EC] border border-[#E6E0D4] rounded text-[#161412] placeholder:text-[#787066] focus:bg-[#FFFDF9] focus:border-[#C83E22]"
              />
            </div>
          )}
        </div>
      )}

      {showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="p-3 border-b border-[#E6E0D4] bg-[#F7F4EC]/75 space-y-2"
        >
          <input
            type="text"
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            placeholder="Name for this section"
            aria-label="Custom section name"
            className="w-full px-2.5 py-1.5 text-xs bg-[#FFFDF9] border border-[#D6CFC1] rounded focus:border-[#C83E22]"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="manual-start-y" className="block text-[11px] text-[#575148] mb-0.5">
                From Top (px)
              </label>
              <input
                id="manual-start-y"
                type="number"
                min={0}
                value={manualStartY}
                onChange={(e) => setManualStartY(e.target.value)}
                className="w-full px-2 py-1 text-xs font-mono bg-[#FFFDF9] border border-[#D6CFC1] rounded focus:border-[#C83E22]"
              />
            </div>
            <div>
              <label htmlFor="manual-end-y" className="block text-[11px] text-[#575148] mb-0.5">
                To Bottom (px)
              </label>
              <input
                id="manual-end-y"
                type="number"
                min={50}
                value={manualEndY}
                onChange={(e) => setManualEndY(e.target.value)}
                className="w-full px-2 py-1 text-xs font-mono bg-[#FFFDF9] border border-[#D6CFC1] rounded focus:border-[#C83E22]"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="px-2.5 py-1.5 text-xs text-[#575148] hover:text-[#161412] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold bg-[#161412] text-white rounded hover:bg-[#2E2924] cursor-pointer"
            >
              Add Area
            </button>
          </div>
        </form>
      )}

      {/* 4. Page Section List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#EFECE3]">
        {sections.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs font-medium text-[#161412]">No sections loaded yet</p>
            <p className="text-xs text-[#575148] leading-relaxed">
              Paste a website link above to automatically list all parts of the page, then check the sections you want in your video.
            </p>
          </div>
        ) : visibleSections.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#575148]">
            No sections match "{sectionFilter}".
          </div>
        ) : (
          visibleSections.map((section) => {
            const actualIdx = sections.findIndex((s) => s.id === section.id);
            const isSelected = section.id === selectedSectionId;
            return (
              <div
                key={section.id}
                draggable={!sectionFilter.trim()}
                onDragStart={() => setDragIdx(actualIdx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== actualIdx) {
                    onReorderSection(dragIdx, actualIdx);
                  }
                  setDragIdx(null);
                }}
                onDragEnd={() => setDragIdx(null)}
                onClick={() => {
                  onSelectSection(section.id);
                  onJumpToSectionY(section.startY);
                }}
                className={`group px-3 py-2.5 transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#FEF2EE]' : 'hover:bg-[#F7F4EC]/75'
                } ${!section.included ? 'opacity-65' : ''}`}
              >
                <div className="flex items-start gap-2">
                  {!sectionFilter.trim() && (
                    <span
                      className="mt-1 text-[#787066] hover:text-[#161412] cursor-grab shrink-0 hidden sm:inline"
                      title="Drag to reorder"
                      aria-hidden="true"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <input
                    type="checkbox"
                    checked={section.included}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleSectionIncluded(section.id)}
                    aria-label={`Include ${section.name} in video`}
                    className="mt-1 w-4 h-4 accent-[#C83E22] rounded cursor-pointer shrink-0"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      {editingId === section.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingText}
                          aria-label={`Rename section ${section.name}`}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setEditingText(e.target.value)}
                          onBlur={() => commitRename(section.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(section.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="w-full px-1.5 py-0.5 text-xs font-medium bg-[#FFFDF9] border border-[#C83E22] rounded"
                        />
                      ) : (
                        <button
                          type="button"
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingId(section.id);
                            setEditingText(section.name);
                          }}
                          title="Click to jump here · Double-click to rename"
                          className="text-left text-xs font-medium text-[#161412] truncate cursor-pointer py-0.5"
                        >
                          {section.name}
                        </button>
                      )}

                      {section.hasCustomOverrides && (
                        <span
                          title="Custom speed or pause set"
                          aria-label="Custom pace applied"
                          className="shrink-0"
                        >
                          <SlidersHorizontal className="w-3 h-3 text-[#C83E22]" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    {/* Clean unboxed tabular metadata */}
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#575148]">
                      <span>{section.height}px tall</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans text-[#787066]">
                        {section.source === 'auto' ? 'Auto' : 'Custom'}
                      </span>
                    </div>

                    {section.thumbnailDataUrl && (
                      <div className="mt-2 h-11 w-full rounded border border-[#E6E0D4] overflow-hidden bg-[#EFECE3]">
                        <img
                          src={section.thumbnailDataUrl}
                          alt={`${section.name} preview thumbnail`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                    )}
                  </div>

                  {/* Always-visible accessible row actions */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="grid grid-cols-2 lg:flex lg:flex-col items-center gap-0.5 opacity-85 lg:opacity-75 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity shrink-0"
                  >
                    {pageMeta && (
                      <button
                        type="button"
                        onClick={() => onQuickSectionScreenshot(section)}
                        title={`Save image of ${section.name}`}
                        aria-label={`Save image of ${section.name}`}
                        className="min-w-[30px] min-h-[30px] lg:min-w-[24px] lg:min-h-[24px] flex items-center justify-center rounded text-[#575148] hover:text-[#C83E22] hover:bg-[#FFFDF9] cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 lg:w-3 lg:h-3" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={actualIdx === 0}
                      onClick={() => onMoveSection(section.id, 'up')}
                      title={`Move ${section.name} earlier`}
                      aria-label={`Move ${section.name} up`}
                      className="min-w-[30px] min-h-[30px] lg:min-w-[24px] lg:min-h-[24px] flex items-center justify-center rounded text-[#575148] hover:text-[#161412] hover:bg-[#FFFDF9] disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5 lg:w-3 lg:h-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={actualIdx === sections.length - 1}
                      onClick={() => onMoveSection(section.id, 'down')}
                      title={`Move ${section.name} later`}
                      aria-label={`Move ${section.name} down`}
                      className="min-w-[30px] min-h-[30px] lg:min-w-[24px] lg:min-h-[24px] flex items-center justify-center rounded text-[#575148] hover:text-[#161412] hover:bg-[#FFFDF9] disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5 lg:w-3 lg:h-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSection(section.id)}
                      title={`Remove ${section.name}`}
                      aria-label={`Remove ${section.name}`}
                      className="min-w-[30px] min-h-[30px] lg:min-w-[24px] lg:min-h-[24px] flex items-center justify-center rounded text-[#575148] hover:text-[#B91C1C] hover:bg-[#FFFDF9] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 lg:w-3 lg:h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Next-Step Footer Action */}
      {pageMeta && sections.length > 0 && onContinueToStyle && (
        <div className="p-3 border-t border-[#E6E0D4] bg-[#F7F4EC]/75 shrink-0">
          <button
            type="button"
            onClick={onContinueToStyle}
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] transition-colors cursor-pointer"
          >
            <span>Next: Pace &amp; Frame</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </aside>
  );
}
