import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  FileArchive,
  FilePlus2,
  Folder,
  FolderOpen,
  Printer,
  Save,
} from 'lucide-react';

interface HeaderFileMenuProps {
  onNewProject?: () => void;
  onOpenExamples?: () => void;
  onDownloadZip: () => void;
  onDownloadPrintableSpec: () => void;
  onSaveProjectToDisk: () => void;
  onOpenProjectFromDisk: (file: File) => void;
}

/**
 * Compact header `File` dropdown menu replacing the standalone ZIP button.
 * Provides deployment ZIP export, printable UML specification download, and
 * deterministic CQNL save/open project actions.
 */
export function HeaderFileMenu({
  onNewProject,
  onOpenExamples,
  onDownloadZip,
  onDownloadPrintableSpec,
  onSaveProjectToDisk,
  onOpenProjectFromDisk,
}: HeaderFileMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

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

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="File menu"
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

      {open && (
        <div
          role="menu"
          aria-label="File actions"
          className="absolute right-0 z-[120] mt-1.5 w-80 overflow-hidden rounded-md border border-slate-200 bg-white/98 py-1 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-[#0D121C]/98"
        >
          {(onNewProject || onOpenExamples) && (
            <>
              {onNewProject && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(onNewProject)}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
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
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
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
              <div className="my-1 border-t border-slate-200/80 dark:border-slate-700/80" />
            </>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onDownloadZip)}
            className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
          >
            <FileArchive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <span className="min-w-0">
              <span className="block font-semibold">Download full deployment package</span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Current firmware, headers, and assets (.zip)
              </span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onDownloadPrintableSpec)}
            className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
          >
            <Printer className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="min-w-0">
              <span className="block font-semibold">Download specification document</span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Printable HTML with UML class &amp; state diagrams
              </span>
            </span>
          </button>

          <div className="my-1 border-t border-slate-200/80 dark:border-slate-700/80" />

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onSaveProjectToDisk)}
            className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
          >
            <Save className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="min-w-0">
              <span className="block font-semibold">Save Project to disk</span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Full working set + deployment package (.cqnl sealed)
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
            className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-[11px] text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80"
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
      )}
    </div>
  );
}
