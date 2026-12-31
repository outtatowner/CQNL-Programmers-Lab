import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  CopyPlus,
  Expand,
  ExternalLink,
  Layers,
  Maximize2,
  MousePointer2,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { HOLON_MORPH_SHAPES } from '../engine/holon_toolbox';
import { classifyVoxelBlock, type ExplodedBlockCoord } from '../engine/mc5d_block_modal';
import { formatCoordTag } from '../engine/mc5d_block_space';
import {
  VOXEL_PALETTE,
  type HolonBlockMeta,
  type HolonMorphShape,
  type VoxelBlockId,
} from '../engine/voxel_world';

export interface BlockContextMenuProps {
  coord: ExplodedBlockCoord;
  clientX: number;
  clientY: number;
  holonMeta?: HolonBlockMeta;
  subBlockCount: number;
  canDuplicateAbove: boolean;
  onClose: () => void;
  onSelect: () => void;
  onEnterFloor?: () => void;
  onOpenModal: () => void;
  onOpenFullRoom?: () => void;
  onForceMorph: (shape?: HolonMorphShape) => void;
  onResetMorph: () => void;
  onTriggerLogic: () => void;
  onApplyGroundSupport: () => void;
  onApplyTautSeal: () => void;
  onDuplicateAbove: () => void;
  onConvertType: (nextId: VoxelBlockId) => void;
  onCopyInfo: () => void;
  onDelete: () => void;
}

/**
 * Right-click context menu for blocks inside Studio 5D TOOL.
 * Uses a solid high-contrast surface (no backdrop-filter over WebGL).
 */
export function BlockContextMenu({
  coord,
  clientX,
  clientY,
  holonMeta,
  subBlockCount,
  canDuplicateAbove,
  onClose,
  onSelect,
  onEnterFloor,
  onOpenModal,
  onOpenFullRoom,
  onForceMorph,
  onResetMorph,
  onTriggerLogic,
  onApplyGroundSupport,
  onApplyTautSeal,
  onDuplicateAbove,
  onConvertType,
  onCopyInfo,
  onDelete,
}: BlockContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: clientX, top: clientY });
  const [showShapes, setShowShapes] = useState(Boolean(holonMeta));
  const [copied, setCopied] = useState(false);

  const cls = classifyVoxelBlock(coord.blockId);
  const meta = VOXEL_PALETTE[coord.blockId] ?? VOXEL_PALETTE[1];
  const isSealedOrFinal = coord.blockId === 1 || coord.blockId === 6 || subBlockCount === 0;

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const maxL = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxT = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.min(maxL, Math.max(pad, clientX)),
      top: Math.min(maxT, Math.max(pad, clientY)),
    });
  }, [clientX, clientY, showShapes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [onClose]);

  const act = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Block actions for ${holonMeta?.holonName || meta.name}`}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[70] flex w-[262px] max-h-[82vh] flex-col overflow-y-auto rounded-lg border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0F141F]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-3.5 w-3.5 shrink-0 rounded border border-black/20 dark:border-white/20"
            style={{ backgroundColor: holonMeta?.accentHex || cls.accentHex }}
          />
          <div className="min-w-0">
            <div className="truncate font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
              {holonMeta?.holonName || meta.name}
            </div>
            <div className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
              {formatCoordTag(coord)} · {meta.short} · {isSealedOrFinal ? 'SEALED' : `${subBlockCount} sub`}
            </div>
          </div>
        </div>
        {holonMeta && (
          <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-sky-800 dark:bg-sky-500/20 dark:text-sky-200">
            3D
          </span>
        )}
      </div>

      {/* Inspect & Navigate */}
      <div className="flex flex-col gap-0.5 p-1.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => act(onSelect)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <MousePointer2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          <span>Select & Inspect</span>
        </button>

        {!isSealedOrFinal && onEnterFloor && (
          <button
            type="button"
            role="menuitem"
            onClick={() => act(onEnterFloor)}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
          >
            <Expand className="h-3.5 w-3.5" />
            <span>Enter 5D Floor ({subBlockCount} sub)</span>
          </button>
        )}

        <button
          type="button"
          role="menuitem"
          onClick={() => act(onOpenModal)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Maximize2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Open Details & Front Preview</span>
        </button>

        {onOpenFullRoom && cls.linkedIdeTab !== 'voxel' && (
          <button
            type="button"
            role="menuitem"
            onClick={() => act(onOpenFullRoom)}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
            <span>Open Full Room ({cls.linkedIdeTab})</span>
          </button>
        )}
      </div>

      {/* 3D Force Morph */}
      <div className="border-t border-slate-200 p-1.5 dark:border-slate-800">
        <div className="flex items-center gap-1">
          <button
            type="button"
            role="menuitem"
            onClick={() => act(() => onForceMorph())}
            className="flex flex-1 items-center gap-2 rounded bg-sky-600 px-2 py-1.5 text-left font-mono text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{holonMeta ? 'Re-Morph 3D Face' : 'Force Morph 3D'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowShapes((s) => !s)}
            aria-label="Toggle morph shapes"
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {showShapes ? 'Hide' : 'Shapes'}
          </button>
        </div>

        {showShapes && (
          <div className="mt-1.5 grid grid-cols-3 gap-1">
            {HOLON_MORPH_SHAPES.map((sh) => {
              const active = holonMeta?.morphShape === sh.id;
              return (
                <button
                  key={sh.id}
                  type="button"
                  role="menuitem"
                  onClick={() => act(() => onForceMorph(sh.id))}
                  title={sh.description}
                  className={`rounded border px-1 py-1 font-mono text-[9.5px] font-semibold transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300'
                  }`}
                >
                  {sh.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {holonMeta && (
          <button
            type="button"
            role="menuitem"
            onClick={() => act(onResetMorph)}
            className="mt-1 flex w-full items-center gap-2 rounded px-2 py-1 text-left font-mono text-[10.5px] text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/15"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset to Plain Cube</span>
          </button>
        )}
      </div>

      {/* Live Logic & Structural Actions */}
      <div className="flex flex-col gap-0.5 border-t border-slate-200 p-1.5 dark:border-slate-800">
        <button
          type="button"
          role="menuitem"
          onClick={() => act(onTriggerLogic)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Play className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          <span>Run / Pulse onChange</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => act(onApplyGroundSupport)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Layers className="h-3.5 w-3.5 text-slate-500" />
          <span>Ground Support (y=0)</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => act(onApplyTautSeal)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Apply T* Seal</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onCopyInfo();
            setCopied(true);
            window.setTimeout(onClose, 300);
          }}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 text-slate-500" />}
          <span>{copied ? 'Copied!' : 'Copy Coord & ()'}</span>
        </button>
      </div>

      {/* Convert Type */}
      <div className="border-t border-slate-200 p-1.5 dark:border-slate-800">
        <div className="mb-1 px-1 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
          Convert Block Type
        </div>
        <div className="grid grid-cols-6 gap-1">
          {VOXEL_PALETTE.filter((p) => p.id > 0).map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitem"
              title={`Convert to ${p.name}`}
              onClick={() => act(() => onConvertType(p.id))}
              className={`flex flex-col items-center rounded border py-1 font-mono text-[9px] font-bold transition-colors ${
                coord.blockId === p.id
                  ? 'border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300'
              }`}
            >
              <span className="mb-0.5 h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: p.colorHex }} />
              <span>{p.short}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Duplicate & Delete */}
      <div className="flex flex-col gap-0.5 border-t border-slate-200 p-1.5 dark:border-slate-800">
        <button
          type="button"
          role="menuitem"
          disabled={!canDuplicateAbove}
          onClick={() => act(onDuplicateAbove)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <CopyPlus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          <span>Duplicate Above (y+1)</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => act(onDelete)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete Block</span>
        </button>
      </div>
    </div>
  );
}
