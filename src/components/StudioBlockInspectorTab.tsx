import {
  ArrowUp,
  Box,
  Expand,
  Layers,
  Lock,
  Maximize2,
  MousePointer2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { HOLON_MORPH_SHAPES } from '../engine/holon_toolbox';
import type { HwaFlowNode } from '../engine/hwa_recursive_flow';
import { classifyVoxelBlock } from '../engine/mc5d_block_modal';
import { formatCoordTag, type SelectedBlockCoord } from '../engine/mc5d_block_space';
import type { QtLispHandler } from '../engine/lisp_handlers';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import {
  computeEpochCounts,
  getHolonAt,
  VOXEL_PALETTE,
  type HolonMorphShape,
  type PhysicalResolutionReport,
  type TautologicalResolutionReport,
  type VoxelWorld,
} from '../engine/voxel_world';

export interface StudioBlockInspectorTabProps {
  world: VoxelWorld;
  rootWorld: VoxelWorld;
  activeT: 0 | 1 | 2 | 3;
  isInternalView: boolean;
  activeFlowNode: HwaFlowNode;
  selectedBlock: SelectedBlockCoord | null;
  matchedNode: HwaFlowNode | null;
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  physicalReport: PhysicalResolutionReport;
  tautReport: TautologicalResolutionReport;
  onSelectEpoch: (t: 0 | 1 | 2 | 3) => void;
  onEnterBlock: (coord: SelectedBlockCoord) => void;
  onOpenModal: (coord: SelectedBlockCoord) => void;
  onDeleteBlock: (coord: SelectedBlockCoord) => void;
  onTriggerHolonOnChange: (
    coord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number },
    newValue: string,
    opts?: { morphShape?: HolonMorphShape; onChangeExpr?: string }
  ) => void;
  onApplySupport: () => void;
  onApplySeal: () => void;
  onAscendFloor: () => void;
  onSwitchToSelectMode: () => void;
  onForceMorph?: (coord: SelectedBlockCoord, shape?: HolonMorphShape) => void;
  onResetMorph?: (coord: SelectedBlockCoord) => void;
}

export function StudioBlockInspectorTab({
  world,
  rootWorld,
  activeT,
  isInternalView,
  activeFlowNode,
  selectedBlock,
  matchedNode,
  widgets,
  handlers,
  physicalReport,
  tautReport,
  onSelectEpoch,
  onEnterBlock,
  onOpenModal,
  onDeleteBlock,
  onTriggerHolonOnChange,
  onApplySupport,
  onApplySeal,
  onAscendFloor,
  onSwitchToSelectMode,
  onForceMorph,
  onResetMorph,
}: StudioBlockInspectorTabProps) {
  const epochCounts = computeEpochCounts(world);
  const holonMeta = selectedBlock
    ? getHolonAt(isInternalView ? world : rootWorld, selectedBlock.t, selectedBlock.x, selectedBlock.y, selectedBlock.z)
    : undefined;
  const cls = selectedBlock && selectedBlock.blockId > 0 ? classifyVoxelBlock(selectedBlock.blockId) : null;
  const meta = selectedBlock ? VOXEL_PALETTE[selectedBlock.blockId] : null;
  const subBlocks = matchedNode ? matchedNode.children.filter((c) => !c.isTerminalOrigin) : [];
  const isSealedOrFinal = Boolean(
    selectedBlock && (selectedBlock.blockId === 1 || selectedBlock.blockId === 6 || subBlocks.length === 0)
  );
  const linkedWidget = holonMeta?.linkedWidgetId
    ? widgets.find((w) => w.id === holonMeta.linkedWidgetId)
    : selectedBlock?.blockId === 2
      ? widgets[0]
      : undefined;
  const linkedHandler = holonMeta?.linkedHandlerId
    ? handlers.find((h) => h.id === holonMeta.linkedHandlerId)
    : selectedBlock?.blockId === 3
      ? handlers[0]
      : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto">
      {/* Floor Context Banner when inside a drilled block */}
      {isInternalView && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/40 bg-emerald-50/75 px-2.5 py-1.5 font-mono text-[10px] dark:border-emerald-400/40 dark:bg-emerald-500/10">
          <div className="min-w-0 truncate text-emerald-950 dark:text-emerald-100">
            <span className="font-bold">Inside:</span> {activeFlowNode.shortLabel}
          </div>
          <button
            type="button"
            onClick={onAscendFloor}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/40 bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:bg-[#0B0F17] dark:text-emerald-200"
          >
            <ArrowUp className="h-3 w-3" />
            <span>Exit</span>
          </button>
        </div>
      )}

      {/* Selected Block Card */}
      {!selectedBlock || !cls || !meta ? (
        <section className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-6 text-center dark:border-slate-700 dark:bg-[#0B0F17]/60">
          <MousePointer2 className="h-5 w-5 text-sky-600 dark:text-sky-400" />
          <div className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
            No block selected
          </div>
          <p className="max-w-[240px] text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            Use Select mode to click any voxel without creating blocks. Double-click a container to enter its 5D floor, or a sealed block to open its modal.
          </p>
          <button
            type="button"
            onClick={onSwitchToSelectMode}
            className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
          >
            <MousePointer2 className="h-3 w-3" />
            <span>Activate Select Mode</span>
          </button>
        </section>
      ) : (
        <section className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white/90 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]/90">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-4 w-4 shrink-0 rounded border border-black/20 dark:border-white/20"
                style={{ backgroundColor: cls.accentHex }}
              />
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                  {holonMeta?.holonName || meta.name}
                </div>
                <div className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                  {formatCoordTag(selectedBlock)} · {cls.equation}
                </div>
              </div>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                isSealedOrFinal
                  ? 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200'
                  : 'border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200'
              }`}
            >
              {isSealedOrFinal ? <Lock className="h-2.5 w-2.5" /> : <Box className="h-2.5 w-2.5" />}
              <span>{isSealedOrFinal ? 'SEALED' : `${subBlocks.length} SUB`}</span>
            </span>
          </div>

          <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
            {holonMeta?.selfState.summary || cls.modalSubtitle}
          </p>

          {/* Primary Block Actions */}
          <div className="grid grid-cols-2 gap-1.5">
            {!isSealedOrFinal ? (
              <button
                type="button"
                onClick={() => onEnterBlock(selectedBlock)}
                className="inline-flex items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Expand className="h-3 w-3" />
                <span>Enter 5D Floor</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenModal(selectedBlock)}
                className="inline-flex items-center justify-center gap-1 rounded bg-sky-600 px-2 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
              >
                <Maximize2 className="h-3 w-3" />
                <span>Full Details</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenModal(selectedBlock)}
              className="inline-flex items-center justify-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Preview</span>
            </button>
          </div>

          {/* 3D Force Morph Controls (available for ANY block 1..6) */}
          {!isInternalView && onForceMorph && (
            <div className="flex flex-col gap-1.5 rounded border border-sky-500/30 bg-sky-50/40 p-2 font-mono text-[10px] dark:bg-sky-500/10">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onForceMorph(selectedBlock)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-sky-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{holonMeta ? 'Re-Morph 3D' : 'Force Morph 3D'}</span>
                </button>
                {holonMeta && onResetMorph && (
                  <button
                    type="button"
                    onClick={() => onResetMorph(selectedBlock)}
                    title="Reset to plain cube"
                    aria-label="Reset block to plain cube"
                    className="inline-flex items-center justify-center rounded border border-amber-400/60 bg-amber-50 px-1.5 py-1 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {HOLON_MORPH_SHAPES.map((sh) => {
                  const active = holonMeta?.morphShape === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => onForceMorph(selectedBlock, sh.id)}
                      title={sh.description}
                      className={`rounded border px-1 py-0.5 text-[9px] font-semibold transition-colors ${
                        active
                          ? 'border-sky-500 bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300'
                      }`}
                    >
                      {sh.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Linked Qt<T> / Sensor / Handler Metadata */}
          {holonMeta && (
            <div className="rounded border border-sky-500/30 bg-sky-50/50 p-2 font-mono text-[10px] dark:bg-sky-500/10">
              <div className="mb-1 flex items-center justify-between font-bold text-sky-900 dark:text-sky-200">
                <span>Holon · {holonMeta.group}</span>
                <span>{holonMeta.morphShape}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="Selected holon value"
                  defaultValue={holonMeta.selfState.value}
                  key={`${selectedBlock.t}:${selectedBlock.x}:${selectedBlock.y}:${selectedBlock.z}:${holonMeta.selfState.value}`}
                  onBlur={(e) => {
                    if (e.target.value !== holonMeta.selfState.value) {
                      onTriggerHolonOnChange(selectedBlock, e.target.value);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onTriggerHolonOnChange(selectedBlock, e.currentTarget.value);
                    }
                  }}
                  className="min-w-0 flex-1 rounded border border-sky-300 bg-white px-1.5 py-0.5 text-[10.5px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-sky-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <span className="shrink-0 text-[9px] text-sky-700 dark:text-sky-300">onChange</span>
              </div>
            </div>
          )}

          {linkedWidget && (
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2 font-mono text-[10px] dark:border-slate-800 dark:bg-[#0D121C]">
              <div className="text-[9px] font-bold uppercase text-slate-400">Linked Qt&lt;T&gt; / IO</div>
              <div className="mt-0.5 flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                <span className="truncate">{linkedWidget.qtClass} · {linkedWidget.label}</span>
                <span className="text-sky-700 dark:text-sky-300">{linkedWidget.value || '—'}</span>
              </div>
            </div>
          )}

          {linkedHandler && (
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2 font-mono text-[10px] dark:border-slate-800 dark:bg-[#0D121C]">
              <div className="text-[9px] font-bold uppercase text-slate-400">Linked Handler</div>
              <div className="mt-0.5 truncate font-semibold text-amber-800 dark:text-amber-300">
                {linkedHandler.widgetId}.{linkedHandler.event} · {linkedHandler.label}
              </div>
            </div>
          )}

          {/* Sub-blocks list */}
          {subBlocks.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-slate-200 pt-2 dark:border-slate-800">
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                Sub-blocks ({subBlocks.length})
              </div>
              <div className="flex max-h-36 flex-col gap-1 overflow-y-auto pr-0.5">
                {subBlocks.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => onEnterBlock(selectedBlock)}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-left font-mono text-[10px] hover:border-emerald-500 hover:bg-emerald-50/60 dark:border-slate-800 dark:bg-[#0D121C] dark:hover:border-emerald-400"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: child.accentHex }}
                      />
                      <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                        {child.shortLabel}
                      </span>
                    </span>
                    <span className="shrink-0 text-[9px] text-slate-400">{child.badge}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Delete block (only in root editable world) */}
          {!isInternalView && (
            <button
              type="button"
              onClick={() => onDeleteBlock(selectedBlock)}
              className="mt-0.5 inline-flex items-center justify-center gap-1 rounded border border-rose-500/30 bg-rose-50/80 px-2 py-1 font-mono text-[10px] font-semibold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
            >
              <Trash2 className="h-3 w-3" />
              <span>Remove Block</span>
            </button>
          )}
        </section>
      )}

      {/* Physical + Tautological Mini Proof Cards */}
      <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
        <section className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white/90 p-2 dark:border-slate-800 dark:bg-[#0B0F17]/90">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
              <Wrench className="h-3 w-3 text-sky-500" />
              Phys
            </span>
            <span
              className={
                physicalReport.status === 'PASS'
                  ? 'font-bold text-emerald-600 dark:text-emerald-400'
                  : 'font-bold text-amber-600 dark:text-amber-400'
              }
            >
              {physicalReport.status}
            </span>
          </div>
          <div className="text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
            {physicalReport.groundedCount}/{physicalReport.totalBlocks} gnd · {(physicalReport.estimatedSramBytes / 1024).toFixed(1)}K
          </div>
          {!isInternalView && physicalReport.floatingCoords.length > 0 && (
            <button
              type="button"
              onClick={onApplySupport}
              className="mt-0.5 rounded bg-sky-600 px-1.5 py-0.5 text-[9.5px] font-semibold text-white hover:bg-sky-700"
            >
              Ground ({physicalReport.floatingCoords.length})
            </button>
          )}
        </section>

        <section className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white/90 p-2 dark:border-slate-800 dark:bg-[#0B0F17]/90">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
              <ShieldCheck className="h-3 w-3 text-emerald-500" />
              Taut
            </span>
            <span
              className={
                tautReport.status === 'TAUT'
                  ? 'font-bold text-emerald-600 dark:text-emerald-400'
                  : 'font-bold text-amber-600 dark:text-amber-400'
              }
            >
              {tautReport.status}
            </span>
          </div>
          <div className="text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
            {tautReport.beaconCount}T* · {tautReport.conflictPairs.length} conf
          </div>
          {!isInternalView && tautReport.status !== 'TAUT' && (
            <button
              type="button"
              onClick={onApplySeal}
              className="mt-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[9.5px] font-semibold text-white hover:bg-emerald-700"
            >
              Seal T*
            </button>
          )}
        </section>
      </div>

      {/* 4D Epochs Selector (t=0..3) */}
      <section className="mt-auto rounded-lg border border-slate-200 bg-white/90 p-2 dark:border-slate-800 dark:bg-[#0B0F17]/90">
        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Layers className="h-3 w-3 text-indigo-500" />
          <span>Epochs (t=0..3)</span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {epochCounts.map((ec) => {
            const active = activeT === ec.t;
            return (
              <button
                key={ec.t}
                type="button"
                onClick={() => onSelectEpoch(ec.t)}
                className={`rounded border px-2 py-1 text-left font-mono text-[10px] transition-colors ${
                  active
                    ? 'border-sky-500 bg-sky-50 font-semibold text-sky-900 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-200'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D121C] dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>t={ec.t} {ec.name}</span>
                  <span className="text-emerald-600 dark:text-emerald-400">{ec.beacons}T*</span>
                </div>
                <div className="text-[9px] text-slate-400 tabular-nums">
                  {ec.blocks}blk · {ec.densityPct}%
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
