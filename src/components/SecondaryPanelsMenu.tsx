import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Box,
  Bug,
  ChevronDown,
  Compass,
  Cpu,
  FolderArchive,
  Globe,
  Globe2,
  GraduationCap,
  Grid3X3,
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

export type VisualizerTabId = 'oscilloscope' | 'epoc' | 'quadbit5d' | 'narrative';

const VISUALIZER_ITEMS: ReadonlyArray<{
  id: VisualizerTabId;
  label: string;
  desc: string;
  icon: typeof Activity;
}> = [
  { id: 'oscilloscope', label: 'Scope 5D→()', desc: '6-channel narrative debugger & HWA trace', icon: Activity },
  { id: 'epoc', label: 'EPOC', desc: '44:16:4 bus quorum & planet topology', icon: Globe2 },
  { id: 'quadbit5d', label: '5D→1D', desc: '64×2b Morton quadbit bijection IDE', icon: Grid3X3 },
  { id: 'narrative', label: '3D+t', desc: 'Spatial narrative loop t=0..6', icon: Compass },
];

interface SecondaryPanelsMenuProps {
  activeTab: string;
  onSelect: (tab: SecondaryIdeTabId) => void;
  onSelectVisualizer?: (tab: VisualizerTabId) => void;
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

const MENU_WIDTH = 304;
const VIEWPORT_PAD = 8;

export function SecondaryPanelsMenu({
  activeTab,
  onSelect,
  onSelectVisualizer,
}: SecondaryPanelsMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 0,
    left: 0,
    maxHeight: 540,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeSecLabel =
    getSecondaryItemLabel(activeTab) ??
    VISUALIZER_ITEMS.find((v) => v.id === activeTab)?.label ??
    null;

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(VIEWPORT_PAD, Math.min(rect.left, vw - MENU_WIDTH - VIEWPORT_PAD));
    const top = rect.bottom + 4;
    const maxHeight = Math.max(220, Math.min(vh * 0.84, vh - top - VIEWPORT_PAD));
    setPos({ top, left, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onRelayout = () => updatePosition();
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onRelayout);
    window.addEventListener('scroll', onRelayout, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onRelayout);
      window.removeEventListener('scroll', onRelayout, true);
    };
  }, [open, updatePosition]);

  return (
    <div className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title="More — Visualizers, AI Helpers, Libraries & Hardware Debug Panels"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
          activeSecLabel
            ? 'border-sky-500 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <span>{activeSecLabel ? `More · ${activeSecLabel}` : 'More'}</span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="More teaching and lab panels"
            style={{ top: pos.top, left: pos.left, width: MENU_WIDTH }}
            className="fixed z-[90] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0F141F]"
          >
            <div className="border-b border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[9.5px] font-bold text-slate-500 uppercase dark:border-slate-800 dark:bg-[#060A12] dark:text-slate-400">
              Visualizers, AI Helpers &amp; Debug Panels
            </div>
            <div
              className="overflow-y-auto p-1"
              style={{ maxHeight: Math.max(160, pos.maxHeight - 28) }}
            >
              {onSelectVisualizer && (
                <div className="mb-1 border-b border-slate-100 pb-1 dark:border-slate-800/80">
                  <div className="px-2 py-0.5 font-mono text-[9px] font-bold tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
                    1 · Visualizers &amp; Lenses
                  </div>
                  <div className="grid grid-cols-2 gap-0.5">
                    {VISUALIZER_ITEMS.map((item) => {
                      const Icon = item.icon;
                      const selected = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          title={item.desc}
                          onClick={() => {
                            onSelectVisualizer(item.id);
                            setOpen(false);
                          }}
                          className={`flex items-center gap-1.5 rounded px-2 py-1 text-left transition-colors ${
                            selected
                              ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                              : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <Icon className="h-3 w-3 shrink-0 opacity-85" />
                          <span className="truncate font-mono text-[10.5px] font-semibold">
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {SECONDARY_IDE_GROUPS.map((group) => (
                <div key={group.id} className="mb-1 last:mb-0">
                  <div className="px-2 py-0.5 font-mono text-[9px] font-bold tracking-wide text-slate-400 uppercase dark:text-slate-500">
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
                          title={`${item.label} — ${item.desc}`}
                          onClick={() => {
                            onSelect(item.id);
                            setOpen(false);
                          }}
                          className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left transition-colors ${
                            selected
                              ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                              : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <Icon className="h-3 w-3 shrink-0 opacity-80" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-mono text-[10.5px] font-semibold leading-tight">
                              {item.label}
                            </div>
                            <div
                              className={`truncate text-[9.5px] leading-tight ${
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
          </div>,
          document.body
        )}
    </div>
  );
}
