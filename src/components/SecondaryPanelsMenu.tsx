import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Bug,
  ChevronDown,
  Cpu,
  FolderArchive,
  Globe,
  GraduationCap,
  Layers,
  PenTool,
  Radio,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  SECONDARY_IDE_GROUPS,
  getSecondaryItemLabel,
  type SecondaryIdeTabId,
} from '../engine/scope_crosswire';

interface SecondaryPanelsMenuProps {
  activeTab: string;
  onSelect: (tab: SecondaryIdeTabId) => void;
}

const SEC_ICONS: Record<SecondaryIdeTabId, typeof Box> = {
  voxel: Box,
  tensor: Box,
  sketch: PenTool,
  idea: Sparkles,
  debug: Bug,
  trace: Cpu,
  http: Globe,
  cqnlnet: Radio,
  kit: Wrench,
  library: Layers,
  package: FolderArchive,
  guide: GraduationCap,
};

export function SecondaryPanelsMenu({ activeTab, onSelect }: SecondaryPanelsMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeSecLabel = getSecondaryItemLabel(activeTab);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
          activeSecLabel
            ? 'border-sky-500 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <span>{activeSecLabel ? `More · ${activeSecLabel}` : 'More'}</span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="More teaching panels"
          className="absolute left-0 top-[calc(100%+4px)] z-50 w-72 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#0F141F]"
        >
          <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[10px] font-bold text-slate-500 uppercase dark:border-slate-800 dark:bg-[#060A12] dark:text-slate-400">
            More Teachings &amp; Lab Views
          </div>
          <div className="max-h-[70vh] overflow-y-auto p-1.5">
            {SECONDARY_IDE_GROUPS.map((group) => (
              <div key={group.id} className="mb-1.5 last:mb-0">
                <div className="px-2 py-1 font-mono text-[9.5px] font-bold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                  {group.label}
                </div>
                <div className="flex flex-col gap-0.5">
                  {group.items.map((item) => {
                    const Icon = SEC_ICONS[item.id];
                    const selected = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSelect(item.id);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                          selected
                            ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                            : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono text-[11px] font-semibold leading-tight">
                            {item.label}
                          </div>
                          <div
                            className={`truncate text-[10px] ${
                              selected
                                ? 'text-white/80 dark:text-slate-900/75'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
