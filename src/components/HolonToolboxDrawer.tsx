import { useMemo, useState } from 'react';
import {
  Box,
  Cpu,
  GripVertical,
  LayoutTemplate,
  Play,
  Search,
  Shapes,
  Sparkles,
  X,
} from 'lucide-react';
import {
  filterHolonToolbox,
  HOLON_DRAG_MIME,
  HOLON_MORPH_SHAPES,
  type HolonToolboxItem,
} from '../engine/holon_toolbox';
import type {
  HolonBlockMeta,
  HolonGroup,
  HolonMorphShape,
} from '../engine/voxel_world';

interface HolonToolboxDrawerProps {
  open: boolean;
  onClose: () => void;
  activeBrush: HolonToolboxItem | null;
  onSelectBrush: (item: HolonToolboxItem | null) => void;
  selectedCoord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number } | null;
  selectedHolon: HolonBlockMeta | null;
  onTriggerOnChange: (
    coord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number },
    newValue: string,
    opts?: { morphShape?: HolonMorphShape; onChangeExpr?: string }
  ) => void;
  onQuickPlace?: (item: HolonToolboxItem) => void;
}

const GROUP_TABS: ReadonlyArray<{
  id: HolonGroup | 'all';
  label: string;
  icon: typeof Box;
}> = [
  { id: 'all', label: 'All', icon: Box },
  { id: 'sensor', label: 'Sensors', icon: Cpu },
  { id: 'ui', label: 'Qt<T>', icon: LayoutTemplate },
  { id: 'lisp', label: 'Lisp', icon: Sparkles },
];

const STATUS_STYLE: Record<HolonBlockMeta['selfState']['status'], string> = {
  NOMINAL: 'text-emerald-600 dark:text-emerald-400',
  CHANGED: 'text-sky-600 dark:text-sky-400',
  CLAMPED: 'text-amber-600 dark:text-amber-400',
  ALERT: 'text-rose-600 dark:text-rose-400',
};

export function HolonToolboxDrawer({
  open,
  onClose,
  activeBrush,
  onSelectBrush,
  selectedCoord,
  selectedHolon,
  onTriggerOnChange,
  onQuickPlace,
}: HolonToolboxDrawerProps) {
  const [group, setGroup] = useState<HolonGroup | 'all'>('all');
  const [query, setQuery] = useState('');
  const [draftVal, setDraftVal] = useState<string>('');
  const [draftExpr, setDraftExpr] = useState<string>('');
  const [editingKey, setEditingKey] = useState<string>('');

  const items = useMemo(() => filterHolonToolbox(group, query), [group, query]);

  // Sync drafts cleanly when selected holon changes
  const curKey = selectedCoord
    ? `${selectedCoord.t}:${selectedCoord.x}:${selectedCoord.y}:${selectedCoord.z}:${selectedHolon?.selfState.onChangeCount ?? 0}`
    : '';
  if (selectedHolon && curKey !== editingKey) {
    setEditingKey(curKey);
    setDraftVal(selectedHolon.selfState.value);
    setDraftExpr(selectedHolon.onChangeExpr);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Holon Toolbox Drawer"
      className="absolute inset-y-2 left-2 z-40 flex w-[280px] max-w-[86%] flex-col overflow-hidden rounded-lg border border-slate-300 bg-white/95 shadow-2xl dark:border-slate-700 dark:bg-[#0B1220]/95"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-2.5 py-2 dark:border-slate-800">
        <div className="min-w-0">
          <div className="truncate font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
            Holon Toolbox
          </div>
          <div className="truncate text-[9.5px] text-slate-500 dark:text-slate-400">
            Drag onto 3D stage · click to arm brush
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close toolbox drawer"
          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="grid shrink-0 grid-cols-4 gap-1 border-b border-slate-200 p-1.5 dark:border-slate-800">
        {GROUP_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = group === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGroup(tab.id)}
              className={`inline-flex items-center justify-center gap-1 rounded px-1.5 py-1 font-mono text-[9.5px] font-bold transition-colors ${
                active
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="relative shrink-0 border-b border-slate-200 p-1.5 dark:border-slate-800">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          aria-label="Filter holon toolbox"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search sensors, Qt<T>, lisp..."
          className="w-full rounded border border-slate-200 bg-white py-1 pl-7 pr-2 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D1627] dark:text-slate-100"
        />
      </div>

      {/* Selected Holon self.state & Morph Inspector */}
      {selectedCoord && selectedHolon && (
        <section className="shrink-0 space-y-1.5 border-b border-slate-200 bg-slate-50/90 p-2 dark:border-slate-800 dark:bg-[#0F172A]/90">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-xs"
                style={{ backgroundColor: selectedHolon.selfState.accentHex }}
              />
              <span className="truncate font-mono text-[10.5px] font-bold text-slate-900 dark:text-slate-100">
                {selectedHolon.selfState.holonName}
              </span>
            </div>
            <span className={`font-mono text-[9px] font-bold ${STATUS_STYLE[selectedHolon.selfState.status]}`}>
              {selectedHolon.selfState.status} · {selectedHolon.selfState.signature}
            </span>
          </div>
          <div className="truncate text-[9.5px] text-slate-500 dark:text-slate-400">
            {selectedHolon.selfState.purpose}
          </div>
          <div className="flex items-center justify-between rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[9.5px] dark:border-slate-700 dark:bg-[#0B1220]">
            <span className="text-slate-500 dark:text-slate-400">
              self.state #{selectedHolon.selfState.onChangeCount}
            </span>
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {selectedHolon.selfState.lastOutput}
            </span>
          </div>

          {/* onChange value & expression */}
          <div className="flex items-center gap-1">
            <input
              type="text"
              aria-label="Holon value for onChange"
              value={draftVal}
              onChange={(e) => setDraftVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onTriggerOnChange(selectedCoord, draftVal, { onChangeExpr: draftExpr });
                }
              }}
              className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-100"
              placeholder="val..."
            />
            <button
              type="button"
              onClick={() => onTriggerOnChange(selectedCoord, draftVal, { onChangeExpr: draftExpr })}
              className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white hover:bg-emerald-500"
            >
              <Play className="h-2.5 w-2.5" />
              onChange
            </button>
          </div>
          <input
            type="text"
            aria-label="Holon onChange Lisp expression"
            value={draftExpr}
            onChange={(e) => setDraftExpr(e.target.value)}
            onBlur={() => {
              if (draftExpr !== selectedHolon.onChangeExpr) {
                onTriggerOnChange(selectedCoord, draftVal, { onChangeExpr: draftExpr });
              }
            }}
            className="w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-amber-800 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B1220] dark:text-amber-300"
          />

          {/* Bounded Morph Shape selector */}
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono text-[9px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-bold uppercase">
                <Shapes className="h-2.5 w-2.5" />
                Morph (≤ 0.94³)
              </span>
              <span>{selectedHolon.morphShape.replace('_', ' ')}</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {HOLON_MORPH_SHAPES.map((s) => {
                const active = selectedHolon.morphShape === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    title={s.description}
                    onClick={() =>
                      onTriggerOnChange(selectedCoord, draftVal, {
                        morphShape: s.id,
                        onChangeExpr: draftExpr,
                      })
                    }
                    className={`rounded border px-1 py-0.5 font-mono text-[9px] font-semibold transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-300'
                    }`}
                  >
                    {s.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Draggable Holon Catalog List */}
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-1.5">
        {activeBrush && (
          <div className="flex items-center justify-between rounded border border-emerald-500/40 bg-emerald-50 px-2 py-1 font-mono text-[9.5px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
            <span className="truncate">Brush: {activeBrush.holonName}</span>
            <button
              type="button"
              onClick={() => onSelectBrush(null)}
              className="ml-1 font-bold underline"
            >
              Clear
            </button>
          </div>
        )}
        {items.length === 0 ? (
          <div className="py-6 text-center text-[10.5px] text-slate-400">
            No matching holons.
          </div>
        ) : (
          items.map((item) => {
            const armed = activeBrush?.id === item.id;
            return (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(HOLON_DRAG_MIME, item.id);
                  e.dataTransfer.setData('text/plain', item.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onSelectBrush(armed ? null : item)}
                onDoubleClick={() => onQuickPlace?.(item)}
                title={`${item.purpose} — Drag onto 3D stage or click to arm brush`}
                className={`group flex cursor-grab items-start gap-1.5 rounded border px-1.5 py-1.5 transition-colors active:cursor-grabbing ${
                  armed
                    ? 'border-emerald-500 bg-emerald-50/90 dark:bg-emerald-500/15'
                    : 'border-slate-200/80 bg-white hover:border-sky-400 dark:border-slate-800 dark:bg-[#0D1627] dark:hover:border-sky-500/70'
                }`}
              >
                <GripVertical className="mt-0.5 h-3 w-3 shrink-0 text-slate-300 group-hover:text-slate-500 dark:text-slate-600" />
                <div
                  className="mt-0.5 flex h-5 w-8 shrink-0 items-center justify-center rounded font-mono text-[8.5px] font-extrabold text-slate-950"
                  style={{ backgroundColor: item.accentHex }}
                >
                  {item.glyph}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100">
                      {item.holonName}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1 py-px font-mono text-[8px] font-semibold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {item.morphShape.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="truncate text-[9px] text-slate-500 dark:text-slate-400">
                    {item.purpose}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
