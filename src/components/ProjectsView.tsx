import { useState } from 'react';
import { Copy, Download, FolderOpen, Layers, Plus, Search, Trash2 } from 'lucide-react';
import { toPortableCaptureConfig } from '../lib/projectMigration';
import type { ScrollProject } from '../types/scrollstudio';

interface ProjectsViewProps {
  projects: ScrollProject[];
  activeProjectId: string;
  onOpenProject: (project: ScrollProject) => void;
  onCreateProject: (name: string, url: string) => void;
  onDuplicateProject: (project: ScrollProject) => void;
  onDeleteProject: (projectId: string) => void;
  onRenameProject: (projectId: string, newName: string) => void;
  onOpenBatchModal: () => void;
  batchSummaryLabel?: string | null;
}

export function ProjectsView({
  projects,
  activeProjectId,
  onOpenProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
  onRenameProject,
  onOpenBatchModal,
  batchSummaryLabel,
}: ProjectsViewProps) {
  const [query, setQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const filtered = projects.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.url.toLowerCase().includes(q)
    );
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateProject(newName.trim() || 'Untitled Video', newUrl.trim());
    setNewName('');
    setNewUrl('');
    setShowCreate(false);
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#F4F1EA] p-4 sm:p-6 lg:p-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-semibold text-[#161412] tracking-tight">
              Saved Videos
            </h1>
            <p className="text-xs text-[#575148] mt-0.5">
              Saved privately on this device. Reopen any project anytime to adjust pacing, change frames, or export again.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenBatchModal}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-medium bg-[#FFFDF9] border border-[#D6CFC1] text-[#161412] rounded-md hover:bg-[#EFECE3] transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#C83E22]" aria-hidden="true" />
              <span>{batchSummaryLabel || 'Queue Links'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Video</span>
            </button>
          </div>
        </div>

        {showCreate && (
          <form
            onSubmit={handleCreate}
            className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#575148] mb-1">
                Project Title
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Portfolio Reel"
                className="w-full px-3 py-2 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#575148] mb-1">
                Website Link (Optional)
              </label>
              <input
                type="text"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3 py-2 text-xs bg-[#F7F4EC] border border-[#D6CFC1] rounded-md text-[#161412] focus:border-[#C83E22] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3 py-2 text-xs text-[#575148] hover:text-[#161412] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#C83E22] text-white rounded-md hover:bg-[#AE3218] cursor-pointer"
              >
                Create & Open
              </button>
            </div>
          </form>
        )}

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#787066] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved videos by title or link…"
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDF9] border border-[#E6E0D4] rounded-md text-[#161412] placeholder:text-[#787066] focus:border-[#C83E22] focus:outline-none"
          />
        </div>

        {/* Project List Table */}
        <div className="bg-[#FFFDF9] border border-[#E6E0D4] rounded-lg overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#787066]">
              No matching saved videos found.
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE3]">
              {filtered.map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F7F4EC]/75 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {editingId === proj.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onBlur={() => {
                              if (editingName.trim()) {
                                onRenameProject(proj.id, editingName.trim());
                              }
                              setEditingId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                if (editingName.trim()) {
                                  onRenameProject(proj.id, editingName.trim());
                                }
                                setEditingId(null);
                              }
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="px-2 py-0.5 text-sm font-semibold border border-[#C83E22] rounded bg-[#FFFDF9] outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onDoubleClick={() => {
                              setEditingId(proj.id);
                              setEditingName(proj.name);
                            }}
                            title="Double-click to rename"
                            className="text-sm font-semibold text-[#161412] truncate text-left cursor-pointer"
                          >
                            {proj.name}
                          </button>
                        )}
                        {isActive && (
                          <span className="text-[11px] font-medium text-[#C83E22]">
                            Current
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#787066]">
                        <span className="truncate max-w-xs">
                          {proj.url || 'No website added yet'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {proj.viewport.width}×{proj.viewport.height}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {proj.sections.length} sections
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Updated {new Date(proj.updatedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj)}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[34px] px-3.5 py-1.5 text-xs font-semibold bg-[#161412] text-white rounded-md hover:bg-[#2E2924] cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const portable = toPortableCaptureConfig(proj);
                          const blob = new Blob([JSON.stringify(portable, null, 2)], {
                            type: 'application/json',
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${proj.name.replace(/[^a-z0-9.-]/gi, '_').toLowerCase() || 'scrollstudio'}_settings.json`;
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(url), 1000);
                        }}
                        title="Save settings backup (.json)"
                        aria-label={`Save settings backup for ${proj.name}`}
                        className="min-w-[42px] min-h-[42px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center text-[#575148] hover:text-[#161412] border border-[#E6E0D4] rounded-md bg-[#FFFDF9] hover:bg-[#F7F4EC] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(proj)}
                        title="Make a copy"
                        aria-label={`Duplicate ${proj.name}`}
                        className="min-w-[42px] min-h-[42px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center text-[#575148] hover:text-[#161412] border border-[#E6E0D4] rounded-md bg-[#FFFDF9] hover:bg-[#F7F4EC] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={projects.length <= 1}
                        onClick={() => onDeleteProject(proj.id)}
                        title="Delete project"
                        aria-label={`Delete ${proj.name}`}
                        className="min-w-[42px] min-h-[42px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center text-[#575148] hover:text-[#B91C1C] border border-[#E6E0D4] rounded-md bg-[#FFFDF9] hover:bg-[#FEF2F2] disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
