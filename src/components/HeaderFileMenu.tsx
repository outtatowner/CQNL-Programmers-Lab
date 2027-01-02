import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronDown,
  Cpu,
  FileArchive,
  FilePlus2,
  Folder,
  FolderKanban,
  FolderOpen,
  Printer,
  Save,
  Terminal,
  Usb,
} from 'lucide-react';

export interface HeaderFileMenuProps {
  onNewProject?: () => void;
  onOpenExamples?: () => void;
  onOpenProjectsModal?: () => void;
  onOpenSerialModal?: () => void;
  onOpenOllamaModal?: () => void;
  onOpenFlashPanel?: () => void;
  onDownloadZip: () => void;
  onDownloadPrintableSpec: () => void;
  onSaveProjectToDisk: () => void;
  onOpenProjectFromDisk: (file: File) => void;
}

const MENU_WIDTH = 316;
const VIEWPORT_PAD = 8;

/**
 * Header `File` dropdown rendered via React portal (`document.body`, `fixed z-[220]`)
 * so it ALWAYS sits cleanly above active panels, toolbars, and WebGL canvases.
 * Organized into logical groupings: Workspace, Project Persistence, Export & Spec,
 * and Hardware & AI Tools.
 */
export function HeaderFileMenu({
  onNewProject,
  onOpenExamples,
  onOpenProjectsModal,
  onOpenSerialModal,
  onOpenOllamaModal,
  onOpenFlashPanel,
  onDownloadZip,
  onDownloadPrintableSpec,
  onSaveProjectToDisk,
  onOpenProjectFromDisk,
}: HeaderFileMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 48,
    left: 16,
    maxHeight: 560,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(VIEWPORT_PAD, Math.min(rect.right - MENU_WIDTH, vw - MENU_WIDTH - VIEWPORT_PAD));
    const top = rect.bottom + 6;
    const maxHeight = Math.max(220, Math.min(vh * 0.86, vh - top - VIEWPORT_PAD));
    setPos({ top, left, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleRelayout = () => updatePosition();
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleRelayout);
    window.addEventListener('scroll', handleRelayout, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleRelayout);
      window.removeEventListener('scroll', handleRelayout, true);
    };
  }, [open, updatePosition]);

  const runAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      onOpenProjectFromDisk(file);
    }
  };

  const hasWorkspaceGroup = Boolean(onNewProject || onOpenExamples || onOpenProjectsModal);
  const hasToolsGroup = Boolean(onOpenFlashPanel || onOpenSerialModal || onOpenOllamaModal);

  return (
    <div className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="File menu"
        title="File — Workspace, .cqnl Save/Open, Exports, Hardware & AI"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
      >
        <Folder className="h-3 w-3" />
        <span>File</span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept=".cqnl,.json,.txt"
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="File actions"
            style={{ top: pos.top, left: pos.left, width: MENU_WIDTH }}
            className="fixed z-[220] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0D121C]"
          >
            <div
              className="overflow-y-auto py-1"
              style={{ maxHeight: pos.maxHeight }}
            >
              {/* Group 1: Workspace */}
              {hasWorkspaceGroup && (
                <div className="pb-1">
                  <div className="px-3 pb-0.5 pt-1 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Workspace
                  </div>
                  {onNewProject && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAction(onNewProject)}
                      className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                    >
                      <FilePlus2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400" />
                      <span className="min-w-0">
                        <span className="block font-semibold">New () Project</span>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                          Start from a clean () workspace
                        </span>
                      </span>
                    </button>
                  )}
                  {onOpenExamples && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAction(onOpenExamples)}
                      className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                    >
                      <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                      <span className="min-w-0">
                        <span className="block font-semibold">Examples &amp; Starter Templates…</span>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                          Browse curated ESP32 &amp; CQNL kits
                        </span>
                      </span>
                    </button>
                  )}
                  {onOpenProjectsModal && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAction(onOpenProjectsModal)}
                      className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                    >
                      <FolderKanban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                      <span className="min-w-0">
                        <span className="block font-semibold">Saved Browser Projects…</span>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                          Manage local workspace snapshots
                        </span>
                      </span>
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-200/80 dark:border-slate-700/80" />
                </div>
              )}

              {/* Group 2: Project Persistence (.cqnl) */}
              <div className="pb-1">
                <div className="px-3 pb-0.5 pt-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Project Persistence (.cqnl)
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(onSaveProjectToDisk)}
                  className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                >
                  <Save className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Save Project to disk</span>
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Full working set, UML &amp; walked 5D stories (.cqnl)
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                >
                  <FolderOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Open Project from disk</span>
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Restore &amp; verify zero-drift CQNL seal (.cqnl)
                    </span>
                  </span>
                </button>
              </div>

              <div className="my-1 border-t border-slate-200/80 dark:border-slate-700/80" />

              {/* Group 3: Export & Specification */}
              <div className="pb-1">
                <div className="px-3 pb-0.5 pt-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Export &amp; Specification
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(onDownloadZip)}
                  className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                >
                  <FileArchive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Download full deployment package</span>
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Firmware, headers, and PlatformIO project (.zip)
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(onDownloadPrintableSpec)}
                  className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                >
                  <Printer className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Download specification document</span>
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Printable HTML with UML class &amp; state diagrams
                    </span>
                  </span>
                </button>
              </div>

              {/* Group 4: Hardware & AI Tools */}
              {hasToolsGroup && (
                <>
                  <div className="my-1 border-t border-slate-200/80 dark:border-slate-700/80" />
                  <div className="pb-0.5">
                    <div className="px-3 pb-0.5 pt-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Hardware &amp; AI Tools
                    </div>
                    {onOpenFlashPanel && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAction(onOpenFlashPanel)}
                        className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                      >
                        <Usb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="min-w-0">
                          <span className="block font-semibold">Build, Flash &amp; Deploy (ZIP)</span>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                            LOCAL_HOST_HARDWARE compile &amp; USB flash
                          </span>
                        </span>
                      </button>
                    )}
                    {onOpenSerialModal && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAction(onOpenSerialModal)}
                        className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                      >
                        <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-slate-300" />
                        <span className="min-w-0">
                          <span className="block font-semibold">USB Serial Monitor…</span>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                            Stream live ESP32/ESP32-P4 UART logs
                          </span>
                        </span>
                      </button>
                    )}
                    {onOpenOllamaModal && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAction(onOpenOllamaModal)}
                        className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
                      >
                        <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400" />
                        <span className="min-w-0">
                          <span className="block font-semibold">Ollama LLM Configuration…</span>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                            Configure models, thinking buffers &amp; teams
                          </span>
                        </span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
