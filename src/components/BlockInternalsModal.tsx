import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Database,
  Expand,
  Loader2,
  Play,
  Plus,
  Repeat,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { Esp32BoardConfig } from '../engine/esp32s3';
import type {
  Datastore6nfDiskState,
  Datastore6nfValueType,
} from '../engine/datastore_6nf';
import {
  recomputeUpwardChainL7ToL0,
  walkHwaConsChain,
  type HwaConsStore,
} from '../engine/hwa_cons';
import { compileLispToAsm } from '../engine/lisp';
import { assemble, createInitialVMState, runVM } from '../engine/vm';
import type { QtLispHandler } from '../engine/lisp_handlers';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import { requestMc5dAiStream } from '../engine/mc5d_ai_client';
import { invokeLlmWithInterposer } from '../engine/llm_interposer';
import type { SelectedBlockAiContext } from '../engine/uml_spec_doc';
import {
  classifyVoxelBlock,
  normalizeAiAtoms,
  normalizeAiSingleHandler,
  type ExplodedBlockCoord,
} from '../engine/mc5d_block_modal';
import { buildHwaMc5dArray, verifySelfFixedPoint } from '../engine/mc5d_self';
import { QUADBIT_PLANE_NAMES } from '../engine/quadbit_5d';
import {
  applyPhysicalSupport,
  applyTautologySeal,
  emitVoxelWorldHeader,
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
  getVoxel,
  resolveBothPhysicalAndTautological,
  VOXEL_PALETTE,
  type VoxelWorld,
} from '../engine/voxel_world';
import { HOLON_MORPH_SHAPES } from '../engine/holon_toolbox';
import { buildBlockMorphismSpec, type BlockFaceMode } from '../engine/block_morph';
import {
  getHolonAt,
  type HolonMorphShape,
} from '../engine/voxel_world';
import type { IdeMc5dTab } from '../engine/ide_mc5d_map';
import { Datastore6nfPanel } from './Datastore6nfPanel';
import { HolonCrudPanel } from './HolonCrudPanel';
import { paintBlockFrontFace } from './holonBlockVisuals';
import { BlockAsmLoweringPane, BlockVerifyPane } from './modals/BlockInternalsSubPanes';

export interface BlockInternalsModalProps {
  exploded: ExplodedBlockCoord;
  appName: string;
  config: Esp32BoardConfig;
  world: VoxelWorld;
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  hwaStore?: HwaConsStore;
  disk6nf?: Datastore6nfDiskState;
  lispCode: string;
  asmCode: string;
  onClose: () => void;
  onChangeWorld: (next: VoxelWorld) => void;
  onChangeLispCode?: (nextLisp: string) => void;
  onAddWidget: (widget: QtCanvasWidget) => void;
  onUpdateWidget: (widget: QtCanvasWidget) => void;
  onDeleteWidget: (widgetId: string) => void;
  onAddHandler: (handler: QtLispHandler) => void;
  onUpdateHandler: (handler: QtLispHandler) => void;
  onDeleteHandler: (handlerId: string) => void;
  onPutAtom?: (input: {
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType: Datastore6nfValueType;
  }) => void;
  onRetractAtom?: (atomId: number) => void;
  onLoadDataset?: (datasetId: string) => void;
  onCommitHwaHolon?: (input: { tag: string; layer: string; payload: string }) => void;
  onOpenIdeTab?: (tab: IdeMc5dTab) => void;
  onExplodeChildren?: () => void;
  childCount?: number;
  explodeLabel?: string;
  onForceMorph?: (shape?: HolonMorphShape) => void;
  onResetMorph?: () => void;
  onPulseButton?: () => void;
  liveWidget?: QtCanvasWidget;
  atomSummary?: string;
  isNewPlacement?: boolean;
  onUpdateBlockSpec?: (input: { name: string; purpose: string; expr?: string }) => void;
  specDigest?: string;
  selectedBlockContext?: SelectedBlockAiContext;
}

export function BlockInternalsModal({
  exploded,
  appName,
  config,
  world,
  widgets,
  handlers,
  hwaStore,
  disk6nf,
  lispCode,
  asmCode,
  onClose,
  onChangeWorld,
  onChangeLispCode,
  onAddWidget,
  onUpdateWidget,
  onDeleteWidget,
  onAddHandler,
  onUpdateHandler,
  onDeleteHandler,
  onPutAtom,
  onRetractAtom,
  onLoadDataset,
  onCommitHwaHolon,
  onOpenIdeTab,
  onExplodeChildren,
  childCount,
  explodeLabel,
  onForceMorph,
  onResetMorph,
  onPulseButton,
  liveWidget,
  atomSummary,
  isNewPlacement = false,
  onUpdateBlockSpec,
  specDigest,
  selectedBlockContext,
}: BlockInternalsModalProps) {
  const cls = classifyVoxelBlock(exploded.blockId);
  const meta = VOXEL_PALETTE[exploded.blockId] ?? VOXEL_PALETTE[1];
  const holonMeta = getHolonAt(world, exploded.t, exploded.x, exploded.y, exploded.z);
  const previewWidget =
    liveWidget ??
    widgets.find(
      (w) =>
        (holonMeta?.linkedWidgetId && w.id === holonMeta.linkedWidgetId) ||
        (holonMeta?.linkedPartId && w.partId === holonMeta.linkedPartId) ||
        (holonMeta?.linkedQtClass && w.qtClass === holonMeta.linkedQtClass)
    ) ??
    (exploded.blockId === 2 ? widgets[0] : undefined);
  const isButtonWidget = Boolean(
    previewWidget &&
      (previewWidget.qtClass === 'QPushButton' ||
        previewWidget.qtClass === 'QToolButton' ||
        previewWidget.qtClass === 'QHardwareButton')
  );

  const [lispDraft, setLispDraft] = useState(lispCode || '(emit (+ 20 22))');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [vmRunResult, setVmRunResult] = useState<string | null>(null);
  const [expandedSlotIdx, setExpandedSlotIdx] = useState<number | null>(exploded.t);
  const [codeTab, setCodeTab] = useState<'lisp' | 'asm' | 'layers'>('lisp');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newTag, setNewTag] = useState(`NODE_t${exploded.t}`);
  const [newLayer, setNewLayer] = useState(`L${exploded.t}`);
  const [newPayload, setNewPayload] = useState(`(${exploded.t},${exploded.x},${exploded.y},${exploded.z}) anchor`);
  const [faceMode, setFaceMode] = useState<BlockFaceMode>('auto');
  const [buttonPressed, setButtonPressed] = useState(false);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const [specName, setSpecName] = useState(holonMeta?.holonName || meta.name);
  const [specPurpose, setSpecPurpose] = useState(holonMeta?.purpose || '');
  const [specExpr, setSpecExpr] = useState(holonMeta?.onChangeExpr || '');
  const [specSaved, setSpecSaved] = useState(false);

  useEffect(() => {
    setLispDraft(lispCode || '(emit (+ 20 22))');
    setAiMsg(null);
    setVmRunResult(null);
    setFaceMode('auto');
    setButtonPressed(false);
    setSpecName(holonMeta?.holonName || meta.name);
    setSpecPurpose(holonMeta?.purpose || '');
    setSpecExpr(holonMeta?.onChangeExpr || '');
    setSpecSaved(false);
  }, [
    exploded.blockId,
    exploded.t,
    exploded.x,
    exploded.y,
    exploded.z,
    lispCode,
    holonMeta?.holonName,
    holonMeta?.purpose,
    holonMeta?.onChangeExpr,
    meta.name,
  ]);

  useEffect(() => {
    if (!previewCanvas) return;
    paintBlockFrontFace(previewCanvas, {
      blockId: exploded.blockId,
      holon: holonMeta,
      linkedWidget: previewWidget,
      faceMode,
      epochT: exploded.t,
      coordTag: `${exploded.t}:${exploded.x}:${exploded.y}:${exploded.z}`,
      lispSnippet: lispDraft.split('\n').find((l) => l.trim().length > 0) || '()',
      asmSnippet: asmCode.split('\n').find((l) => l.trim().length > 0) || 'LOADN',
      atomSummary,
      appName,
      buttonPressed,
    });
  }, [
    previewCanvas,
    exploded.blockId,
    exploded.t,
    exploded.x,
    exploded.y,
    exploded.z,
    holonMeta,
    previewWidget,
    faceMode,
    lispDraft,
    asmCode,
    atomSummary,
    appName,
    buttonPressed,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const phys = useMemo(() => evaluatePhysicalResolution(world, config), [world, config]);
  const taut = useMemo(() => evaluateTautologicalResolution(world), [world]);
  const selfVerify = useMemo(() => verifySelfFixedPoint(world, config), [world, config]);
  const hwaSlots = useMemo(() => buildHwaMc5dArray(world, config, hwaStore), [world, config, hwaStore]);
  const consChain = useMemo(() => (hwaStore ? walkHwaConsChain(hwaStore) : []), [hwaStore]);
  const upwardChain = useMemo(() => (hwaStore ? recomputeUpwardChainL7ToL0(hwaStore) : null), [hwaStore]);
  const lispCompiled = useMemo(() => compileLispToAsm(lispDraft), [lispDraft]);
  const headerPreview = useMemo(() => emitVoxelWorldHeader(world, config), [world, config]);

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1400);
    } catch {
      /* ignore clipboard denied */
    }
  };

  const getEpochVoxels = (epochT: 0 | 1 | 2 | 3) => {
    const out: Array<{ x: number; y: number; z: number; bid: number; short: string; name: string; quadbit: string }> = [];
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const bid = getVoxel(world, epochT, x, y, z);
          if (bid === 0) continue;
          const pm = VOXEL_PALETTE[bid];
          out.push({
            x,
            y,
            z,
            bid,
            short: pm.short,
            name: pm.name,
            quadbit: pm.quadbit.toString(2).padStart(2, '0'),
          });
        }
      }
    }
    return out;
  };

  const handleRunVm = () => {
    const compiled = compileLispToAsm(lispDraft);
    if (compiled.errors.length > 0) {
      setVmRunResult(`Compile error: ${compiled.errors[0]}`);
      return;
    }
    const program = assemble(compiled.asm, compiled.lineMap);
    if (program.errors.length > 0) {
      setVmRunResult(`ASM error: ${program.errors[0].message}`);
      return;
    }
    const res = runVM(createInitialVMState(), program, 6000);
    const out = res.output.length > 0 ? res.output.join(', ') : '(no emit)';
    setVmRunResult(
      res.error
        ? `VM error: ${res.error.message}`
        : `OK · output: ${out} · ${res.cycles} cycles · heap ${res.heap.length}`
    );
  };

  const handleAiLispLoop = async () => {
    const q = aiPrompt.trim() || 'Build a compact sensor threshold control loop for ESP32';
    setAiBusy(true);
    setAiMsg(null);
    try {
      const wrapped = await invokeLlmWithInterposer({
        capability: 'lisp_loop',
        prompt: q,
        appName,
        chip: config.chip,
        profile: config.profile,
        context: {
          appName,
          chip: config.chip,
          profile: config.profile,
          widgets,
          activeBlock: meta.short,
          selectedBlock: selectedBlockContext,
          specDigest,
          currentLisp: lispDraft,
          atomCount: disk6nf?.atoms.length ?? 0,
        },
        execute: async ({ ticket, member, signal, onStreamEvent }) => {
          if (!ticket.llmPresent) {
            return {
              lispCode: lispDraft.trim() && lispDraft.trim() !== '()' ? lispDraft : `(define v 0)\n(emit v)`,
              explanation: `Offline deterministic Lisp loop (no LLM present).`,
            };
          }
          const resp = await requestMc5dAiStream(
            'lisp_loop',
            ticket.effectivePrompt,
            {
              appName,
              chip: config.chip,
              profile: config.profile,
              widgets,
              activeBlock: meta.short,
              selectedBlock: selectedBlockContext,
              specDigest,
              currentLisp: lispDraft,
              atomCount: disk6nf?.atoms.length ?? 0,
              stepNotes: member.notes,
            },
            {
              signal,
              modelOverride: member.effectiveModel,
              enableThinking: member.enableThinking,
              enableWebSearch: member.enableWebSearch,
              memberDatasetBlock: member.datasetPrompt,
              onEvent: onStreamEvent,
            }
          );
          return (resp.data ?? {}) as { lispCode?: string; explanation?: string };
        },
        onSummary: (d) => d?.explanation || 'Generated runnable CQNL Lisp loop.',
      });
      if (wrapped.cancelled) {
        setAiMsg({ ok: false, text: 'Cancelled at quorum gate.' });
        return;
      }
      if (wrapped.error) {
        setAiMsg({ ok: false, text: wrapped.error });
        return;
      }
      const data = wrapped.value;
      if (data?.lispCode) {
        setLispDraft(data.lispCode);
        onChangeLispCode?.(data.lispCode);
      }
      setAiMsg({ ok: true, text: data?.explanation || 'Generated runnable CQNL Lisp loop.' });
    } catch (err) {
      setAiMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiHandler = async () => {
    const q = aiPrompt.trim() || 'Create a reactive handler that updates output when triggered';
    setAiBusy(true);
    setAiMsg(null);
    try {
      const wrapped = await invokeLlmWithInterposer({
        capability: 'handler',
        prompt: q,
        appName,
        chip: config.chip,
        profile: config.profile,
        context: {
          appName,
          chip: config.chip,
          profile: config.profile,
          widgets,
          activeBlock: meta.short,
          selectedBlock: selectedBlockContext,
          specDigest,
          currentLisp: lispDraft,
        },
        execute: async ({ ticket, member, signal, onStreamEvent }) => {
          if (!ticket.llmPresent) {
            return {
              label: q.split(/\s+/).slice(0, 3).join(' ') || 'Action',
              event: 'onClick',
              fromState: 'IDLE',
              targetState: 'ACTIVE',
              rawExpr: '(emit 1)',
              explanation: 'Offline deterministic handler (no LLM present).',
            };
          }
          const resp = await requestMc5dAiStream(
            'handler',
            ticket.effectivePrompt,
            {
              appName,
              chip: config.chip,
              profile: config.profile,
              widgets,
              activeBlock: meta.short,
              selectedBlock: selectedBlockContext,
              specDigest,
              currentLisp: lispDraft,
              stepNotes: member.notes,
            },
            {
              signal,
              modelOverride: member.effectiveModel,
              enableThinking: member.enableThinking,
              enableWebSearch: member.enableWebSearch,
              memberDatasetBlock: member.datasetPrompt,
              onEvent: onStreamEvent,
            }
          );
          return (resp.data ?? {}) as Record<string, unknown>;
        },
      });
      if (wrapped.cancelled) {
        setAiMsg({ ok: false, text: 'Cancelled at quorum gate.' });
        return;
      }
      if (wrapped.error) {
        setAiMsg({ ok: false, text: wrapped.error });
        return;
      }
      const handler = normalizeAiSingleHandler(wrapped.value, widgets);
      onAddHandler(handler);
      const data = wrapped.value as { explanation?: string } | undefined;
      setAiMsg({
        ok: true,
        text: `Added handler "${handler.label}" (${handler.widgetId}.${handler.event}). ${data?.explanation ?? ''}`.trim(),
      });
    } catch (err) {
      setAiMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAiBusy(false);
    }
  };

  const handleAi6nfAtoms = async () => {
    if (!onPutAtom) return;
    const q = aiPrompt.trim() || `Normalized telemetry and config atoms for ${appName}`;
    setAiBusy(true);
    setAiMsg(null);
    try {
      const wrapped = await invokeLlmWithInterposer({
        capability: '6nf',
        prompt: q,
        appName,
        chip: config.chip,
        profile: config.profile,
        context: {
          appName,
          chip: config.chip,
          profile: config.profile,
          widgets,
          activeBlock: meta.short,
          selectedBlock: selectedBlockContext,
          specDigest,
          atomCount: disk6nf?.atoms.length ?? 0,
        },
        execute: async ({ ticket, member, signal, onStreamEvent }) => {
          if (!ticket.llmPresent) {
            return {
              atoms: [
                { entityType: 'boot_state', entityId: 'virgin', attr: 'setup_location', value: 'nvs:/cqnl/virgin_boot', valueType: 'text' },
                { entityType: 'boot_state', entityId: 'virgin', attr: 'initialized', value: 'false', valueType: 'bool' },
              ],
              explanation: 'Offline deterministic 6NF boot atoms (no LLM present).',
            };
          }
          const resp = await requestMc5dAiStream(
            '6nf',
            ticket.effectivePrompt,
            {
              appName,
              chip: config.chip,
              profile: config.profile,
              widgets,
              activeBlock: meta.short,
              selectedBlock: selectedBlockContext,
              specDigest,
              atomCount: disk6nf?.atoms.length ?? 0,
              stepNotes: member.notes,
            },
            {
              signal,
              modelOverride: member.effectiveModel,
              enableThinking: member.enableThinking,
              enableWebSearch: member.enableWebSearch,
              memberDatasetBlock: member.datasetPrompt,
              onEvent: onStreamEvent,
            }
          );
          return (resp.data ?? {}) as { atoms?: unknown; explanation?: string };
        },
      });
      if (wrapped.cancelled) {
        setAiMsg({ ok: false, text: 'Cancelled at quorum gate.' });
        return;
      }
      if (wrapped.error) {
        setAiMsg({ ok: false, text: wrapped.error });
        return;
      }
      const data = wrapped.value;
      const atoms = normalizeAiAtoms(data?.atoms);
      atoms.forEach((a) => onPutAtom(a));
      setAiMsg({
        ok: true,
        text: `Committed ${atoms.length} atomic 6NF rows. ${data?.explanation ?? ''}`.trim(),
      });
    } catch (err) {
      setAiMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={cls.modalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-1.5 backdrop-blur-xs sm:p-2"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[96vh] max-h-[96vh] w-[98vw] max-w-none flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0B0F17]">
        {/* Exploded Block Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-black/20 font-mono text-xs font-bold text-slate-950 shadow-inner"
              style={{ backgroundColor: cls.accentHex }}
            >
              {meta.short}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  {cls.modalTitle}
                </h2>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    cls.kind === '()'
                      ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
                      : 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200'
                  }`}
                >
                  {cls.equation}
                </span>
              </div>
              <p className="truncate font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                t={exploded.t} {QUADBIT_PLANE_NAMES[exploded.t]} · voxel ({exploded.x},{exploded.y},{exploded.z}) · quadbit {meta.quadbit.toString(2).padStart(2, '0')} · {cls.modalSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onExplodeChildren && (childCount ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  onExplodeChildren();
                  onClose();
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-emerald-400 bg-emerald-50 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
              >
                <Expand className="h-3 w-3" />
                <span>{explodeLabel || `Explode Children (${childCount})`}</span>
              </button>
            )}
            {onOpenIdeTab && cls.linkedIdeTab !== 'voxel' && (
              <button
                type="button"
                onClick={() => {
                  onOpenIdeTab(cls.linkedIdeTab);
                  onClose();
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span>Open Full Room</span>
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close block internals modal"
              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Modal Body — Spec Strip + Live Front-Face Preview + Type-Specific Working Internals */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {onUpdateBlockSpec && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateBlockSpec({
                  name: specName.trim() || meta.name,
                  purpose: specPurpose.trim(),
                  expr: specExpr.trim() || undefined,
                });
                setSpecSaved(true);
                window.setTimeout(() => setSpecSaved(false), 1600);
              }}
              className={`mb-3 rounded-lg border p-2.5 ${
                isNewPlacement
                  ? 'border-emerald-500/80 bg-emerald-50/70 ring-2 ring-emerald-400/40 dark:border-emerald-500/70 dark:bg-emerald-950/25 dark:ring-emerald-500/30'
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-900 dark:text-slate-100">
                    Spec This Block
                  </span>
                  {isNewPlacement && (
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                      New
                    </span>
                  )}
                </div>
                <span className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                  ({exploded.t},{exploded.x},{exploded.y},{exploded.z}) · {meta.name}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                <input
                  type="text"
                  aria-label="Block name or label"
                  placeholder="Name / Label (e.g. TempDial)"
                  value={specName}
                  onChange={(e) => setSpecName(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none sm:col-span-3 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <input
                  type="text"
                  aria-label="Block purpose or spec"
                  placeholder="Purpose / behavior spec..."
                  value={specPurpose}
                  onChange={(e) => setSpecPurpose(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none sm:col-span-5 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <input
                  type="text"
                  aria-label="Block Lisp expression"
                  placeholder="Optional () expr"
                  value={specExpr}
                  onChange={(e) => setSpecExpr(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none sm:col-span-2 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 rounded bg-sky-600 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-sky-700 sm:col-span-2"
                >
                  {specSaved ? <Check className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                  <span>{specSaved ? 'Saved' : 'Save Spec'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Larger Live Front-Face Preview & Force Morph 3D Controls */}
          <section className="mb-3 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="relative mx-auto shrink-0 sm:mx-0">
              <canvas
                ref={setPreviewCanvas}
                width={512}
                height={512}
                aria-label={`Front face preview for ${holonMeta?.holonName || meta.name}`}
                onClick={() => {
                  if (isButtonWidget || faceMode === 'widget_live') {
                    setButtonPressed(true);
                    window.setTimeout(() => setButtonPressed(false), 180);
                    onPulseButton?.();
                  }
                }}
                className={`h-[196px] w-[196px] rounded-md border border-slate-300 bg-slate-950 shadow-md sm:h-[212px] sm:w-[212px] dark:border-slate-700 ${
                  isButtonWidget || faceMode === 'widget_live' ? 'cursor-pointer active:scale-[0.98]' : ''
                }`}
              />
              {isButtonWidget && (
                <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-950/90 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-sky-300">
                  Click preview to press
                </span>
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                    3D Front-Face Preview
                  </h3>
                  <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {holonMeta
                      ? `Active morph: ${holonMeta.morphShape} · ${holonMeta.group}`
                      : `Plain ${meta.name} cube — force morph to project live face in 3D`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {onForceMorph && (
                    <button
                      type="button"
                      onClick={() => onForceMorph()}
                      className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{holonMeta ? 'Re-Morph 3D' : 'Force Morph 3D'}</span>
                    </button>
                  )}
                  {onResetMorph && holonMeta && (
                    <button
                      type="button"
                      onClick={onResetMorph}
                      className="rounded border border-amber-400/60 bg-amber-50 px-2 py-1 font-mono text-[10.5px] font-semibold text-amber-900 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-200"
                    >
                      Reset to Cube
                    </button>
                  )}
                </div>
              </div>

              {/* Face Mode Switcher */}
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                  Face
                </span>
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'code_sexpr', label: 'Code ()' },
                    { id: 'widget_live', label: 'Qt<T>' },
                    { id: 'sensor_live', label: 'Sensor' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setFaceMode(m.id)}
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      faceMode === m.id
                        ? 'border-sky-500 bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Deterministic 3D Morphism Spec Summary */}
              {(() => {
                const spec = buildBlockMorphismSpec(exploded.blockId, {
                  holon: holonMeta,
                  linkedWidget: previewWidget,
                  lispCode: holonMeta?.onChangeExpr || lispCode,
                  asmCode,
                });
                return (
                  <div className="flex flex-wrap items-center gap-1.5 rounded border border-cyan-500/30 bg-cyan-500/5 px-2 py-1 font-mono text-[9.5px] text-slate-700 dark:text-slate-300">
                    <span className="font-bold text-cyan-700 dark:text-cyan-300">
                      {spec.silhouette}
                    </span>
                    <span>·</span>
                    <span>Qt&lt;{spec.primitiveT}&gt;</span>
                    <span>·</span>
                    <span>qb:{spec.quadbitStyle.bits}</span>
                    <span>·</span>
                    <span>{spec.lisp.orbitalRingCount} ring</span>
                    <span>·</span>
                    <span>{spec.asm.collarCount} BAN3</span>
                    <span>·</span>
                    <span>{spec.portSockets.length} ports</span>
                    <span className="ml-auto text-[8.5px] text-slate-400">{spec.signature}</span>
                  </div>
                );
              })()}

              {/* 9-Shape Morph Picker */}
              {onForceMorph && (
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                    3D Geometry Shape
                  </span>
                  <div className="grid grid-cols-3 gap-1 sm:grid-cols-5 lg:grid-cols-9">
                    {HOLON_MORPH_SHAPES.map((sh) => {
                      const active = holonMeta?.morphShape === sh.id;
                      return (
                        <button
                          key={sh.id}
                          type="button"
                          onClick={() => onForceMorph(sh.id)}
                          title={sh.description}
                          className={`rounded border px-1.5 py-1 font-mono text-[9.5px] font-semibold transition-colors ${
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
                </div>
              )}
            </div>
          </section>

          {/* 1. ORIGIN () / HWA[] — Actionable Programmer Inspector */}
          {cls.modalKind === 'origin' && (
            <div className="flex flex-col gap-3">
              {/* Top Row: Round-Trip Fixed-Point Verification + Live Inspectable Code */}
              <div className="grid gap-2.5 lg:grid-cols-2">
                <section className="flex flex-col gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <Box className="h-3.5 w-3.5 text-emerald-500" />
                      <span>*→self→* Round-Trip Proof</span>
                    </div>
                    <span
                      className={`text-[10.5px] font-bold tabular-nums ${
                        selfVerify.fixedPointOk
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {selfVerify.fixedPointOk ? 'VERIFIED' : 'DRIFT'} · {selfVerify.matchingCells}/{selfVerify.totalCells} cells
                    </span>
                  </div>

                  {/* Stage-by-stage verification breakdown */}
                  <div className="grid gap-1 text-[10.5px]">
                    {selfVerify.stages.map((st) => (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={st.ok ? 'text-emerald-500' : 'text-rose-500'}>
                            {st.ok ? '●' : '✕'}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-100">{st.label}</span>
                          <span className="truncate text-slate-500 dark:text-slate-400">{st.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Merkle diff + copy */}
                  <div className="grid gap-1 rounded border border-slate-200 bg-white p-2 text-[10px] dark:border-slate-800 dark:bg-[#0B0F17]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">source Merkle64</span>
                      <button
                        type="button"
                        onClick={() => handleCopyText('srcM', selfVerify.sourceMerkle)}
                        className="inline-flex items-center gap-1 text-slate-800 hover:text-sky-600 dark:text-slate-200"
                      >
                        <span>{selfVerify.sourceMerkle}</span>
                        {copiedKey === 'srcM' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">rebuilt Merkle64</span>
                      <span
                        className={
                          selfVerify.sourceMerkle === selfVerify.rebuiltMerkle
                            ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                            : 'font-semibold text-rose-600 dark:text-rose-400'
                        }
                      >
                        {selfVerify.rebuiltMerkle}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Right: Toggleable live Lisp / ASM / Upward L7->L0 digest */}
                <section className="flex flex-col gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'lisp', label: '(. lisp ())' },
                          { id: 'asm', label: '(. asm)' },
                          { id: 'layers', label: 'L7→L0 Digest' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setCodeTab(t.id)}
                          className={`rounded px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                            codeTab === t.id
                              ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                              : 'text-slate-600 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const txt =
                          codeTab === 'lisp'
                            ? selfVerify.lispExpr
                            : codeTab === 'asm'
                              ? selfVerify.asm.lines.join('\n')
                              : upwardChain
                                ? upwardChain.layers
                                    .map((l) => `${l.layer} ${l.craftId} (${l.opcodeHex}) ${l.digestHex}`)
                                    .join('\n')
                                : '';
                        handleCopyText('code', txt);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
                    >
                      {copiedKey === 'code' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedKey === 'code' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  {codeTab === 'lisp' && (
                    <pre className="h-48 overflow-auto rounded border border-slate-200 bg-slate-950 p-2.5 text-[10.5px] leading-relaxed text-sky-200">
                      {selfVerify.lispExpr}
                    </pre>
                  )}
                  {codeTab === 'asm' && (
                    <pre className="h-48 overflow-auto rounded border border-slate-200 bg-slate-950 p-2.5 text-[10.5px] leading-relaxed text-emerald-200">
                      {selfVerify.asm.lines.join('\n')}
                    </pre>
                  )}
                  {codeTab === 'layers' && (
                    <div className="h-48 overflow-auto rounded border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B0F17]">
                      {upwardChain ? (
                        <table className="w-full text-left text-[10px]">
                          <thead className="sticky top-0 bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                            <tr>
                              <th className="px-2 py-1">Layer</th>
                              <th className="px-2 py-1">Craft</th>
                              <th className="px-2 py-1">Op</th>
                              <th className="px-2 py-1">Cells</th>
                              <th className="px-2 py-1">Digest64</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {upwardChain.layers.map((l) => (
                              <tr key={l.layer}>
                                <td className="px-2 py-1 font-bold text-slate-800 dark:text-slate-200">{l.layer}</td>
                                <td className="px-2 py-1 text-slate-700 dark:text-slate-300">{l.craftId}</td>
                                <td className="px-2 py-1 text-amber-700 dark:text-amber-300">{l.opcodeHex}</td>
                                <td className="px-2 py-1 tabular-nums text-slate-500">{l.cellCount}</td>
                                <td className="px-2 py-1 tabular-nums text-sky-700 dark:text-sky-300">{l.digestHex.slice(0, 12)}…</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="p-3 text-[11px] text-slate-500">No HWA[] store attached.</p>
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* Middle: Expandable Epoch Slot Coordinates (replaces useless raw counts!) */}
              <section className="rounded-md border border-slate-200 bg-slate-50 p-3 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Epoch Slots HWA[0..3] · Expand to Inspect Cell Coordinates
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Click any slot to reveal real (x,y,z) voxels &amp; Merkle64
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {hwaSlots.map((slot) => {
                    const isOpen = expandedSlotIdx === slot.index;
                    const voxels = slot.epochT !== null ? getEpochVoxels(slot.epochT) : [];
                    return (
                      <div
                        key={slot.slot}
                        className="overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B0F17]"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedSlotIdx(isOpen ? null : slot.index)}
                          className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] hover:bg-slate-50 dark:hover:bg-slate-900"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            )}
                            <span className="font-bold text-slate-900 dark:text-slate-100">{slot.slot}</span>
                            <span className="truncate text-slate-600 dark:text-slate-300">{slot.label}</span>
                            <span className="hidden truncate text-[10px] text-slate-400 sm:inline">
                              {slot.holonExpr}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                            {slot.groundedPct}% grounded · {slot.merkle64.slice(0, 10)}
                          </span>
                        </button>

                        {isOpen && (
                          <div className="border-t border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                            {voxels.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5 text-[10px]">
                                {voxels.map((vx) => (
                                  <span
                                    key={`${vx.x}-${vx.y}-${vx.z}`}
                                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-800 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
                                  >
                                    ({vx.x},{vx.y},{vx.z}) <span className="font-bold text-sky-600 dark:text-sky-400">{vx.short}</span> · q{vx.quadbit}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                {slot.linkedCellTag
                                  ? `Linked cons cell: ${slot.linkedCellTag} · ${slot.holonExpr}`
                                  : 'Empty () epoch — place blocks in Studio 5D to populate coordinates.'}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Bottom: Live HWA[] Cons-Chain Cells + Inline Append */}
              <section className="rounded-md border border-slate-200 bg-slate-50 p-3 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    HWA[] Cons-Chain Cells ({consChain.length})
                  </span>
                  {upwardChain && (
                    <span className="text-[10px] text-emerald-700 tabular-nums dark:text-emerald-400">
                      L7→L0 root {upwardChain.rootMerkle64.slice(0, 14)}…
                    </span>
                  )}
                </div>

                {onCommitHwaHolon && (
                  <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
                    <input
                      type="text"
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value)}
                      placeholder="Tag"
                      aria-label="New cons cell tag"
                      className="w-28 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={newLayer}
                      onChange={(e) => setNewLayer(e.target.value)}
                      placeholder="L0..L7"
                      aria-label="New cons cell layer"
                      className="w-16 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={newPayload}
                      onChange={(e) => setNewPayload(e.target.value)}
                      placeholder="Payload expression..."
                      aria-label="New cons cell payload"
                      className="min-w-[160px] flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newTag.trim()) return;
                        onCommitHwaHolon({
                          tag: newTag.trim(),
                          layer: newLayer.trim() || `L${exploded.t}`,
                          payload: newPayload.trim() || `() at (${exploded.t},${exploded.x},${exploded.y},${exploded.z})`,
                        });
                      }}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-slate-900 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Prepend Cell</span>
                    </button>
                  </div>
                )}

                <div className="max-h-48 overflow-auto rounded border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B0F17]">
                  {consChain.length > 0 ? (
                    <table className="w-full text-left text-[10.5px]">
                      <thead className="sticky top-0 bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                        <tr>
                          <th className="px-2 py-1">car→cdr</th>
                          <th className="px-2 py-1">Layer</th>
                          <th className="px-2 py-1">Tag</th>
                          <th className="px-2 py-1">Seal32</th>
                          <th className="px-2 py-1">Payload</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {consChain.map((cell) => (
                          <tr key={cell.idx} className="hover:bg-slate-50 dark:hover:bg-slate-900/60">
                            <td className="px-2 py-1 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-400">
                              [{cell.idx}]→{cell.tailIdx === -1 ? '()' : `[${cell.tailIdx}]`}
                            </td>
                            <td className="px-2 py-1 whitespace-nowrap font-bold text-amber-700 dark:text-amber-300">
                              {cell.layer} · 0x{cell.craftOpcode.toString(16).toUpperCase()}
                            </td>
                            <td className="px-2 py-1 whitespace-nowrap font-semibold text-slate-900 dark:text-slate-100">
                              {cell.tag}
                            </td>
                            <td className="px-2 py-1 whitespace-nowrap tabular-nums text-sky-700 dark:text-sky-300">
                              0x{(cell.seal32 >>> 0).toString(16).toUpperCase().padStart(8, '0')}
                            </td>
                            <td className="max-w-[260px] truncate px-2 py-1 text-slate-600 dark:text-slate-300" title={cell.payload}>
                              {cell.payload}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="p-3 text-[11px] text-slate-500">No cons cells recorded yet. Use Prepend Cell above to anchor state.</p>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* 2. Qt<T> Surface & Sensors */}
          {cls.modalKind === 'qt' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50/70 p-2.5 dark:border-sky-900/50 dark:bg-sky-950/30">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ask AI to create a reactive handler for your Qt<T> widget or sensor..."
                  className="min-w-[200px] flex-1 rounded border border-sky-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-sky-800 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAiHandler}
                  disabled={aiBusy}
                  className="inline-flex items-center gap-1 rounded bg-sky-600 px-3 py-1 font-mono text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  {aiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  <span>AI Add Handler</span>
                </button>
              </div>
              {aiMsg && (
                <div
                  className={`rounded border px-2.5 py-1.5 font-mono text-[11px] ${
                    aiMsg.ok
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  {aiMsg.text}
                </div>
              )}
              <HolonCrudPanel
                widgets={widgets}
                handlers={handlers}
                onAddWidget={onAddWidget}
                onUpdateWidget={onUpdateWidget}
                onDeleteWidget={onDeleteWidget}
                onAddHandler={onAddHandler}
                onUpdateHandler={onUpdateHandler}
                onDeleteHandler={onDeleteHandler}
              />
            </div>
          )}

          {/* 3. LISP Logic Loop & AI Handler Designer */}
          {cls.modalKind === 'lisp' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/30">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Describe a Lisp logic loop or handler (e.g., hysteresis fan control above 26C)..."
                  className="min-w-[200px] flex-1 rounded border border-amber-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900 focus:border-amber-500 focus:outline-none dark:border-amber-800 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAiLispLoop}
                  disabled={aiBusy}
                  className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 font-mono text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {aiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  <span>AI Lisp Loop</span>
                </button>
                <button
                  type="button"
                  onClick={handleAiHandler}
                  disabled={aiBusy}
                  className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 dark:bg-[#0B0F17] dark:text-amber-200"
                >
                  <span>AI Handler</span>
                </button>
              </div>
              {aiMsg && (
                <div
                  className={`rounded border px-2.5 py-1.5 font-mono text-[11px] ${
                    aiMsg.ok
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  {aiMsg.text}
                </div>
              )}

              <div className="grid gap-2 md:grid-cols-2">
                <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
                  <div className="flex items-center justify-between font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    <span>(. lisp ()) Source</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleRunVm}
                        className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <Play className="h-3 w-3" />
                        <span>Run VM</span>
                      </button>
                      {onChangeLispCode && (
                        <button
                          type="button"
                          onClick={() => {
                            onChangeLispCode(lispDraft);
                            setAiMsg({ ok: true, text: 'Saved Lisp loop to IDE.' });
                          }}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                        >
                          Save
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    value={lispDraft}
                    onChange={(e) => setLispDraft(e.target.value)}
                    spellCheck={false}
                    rows={10}
                    className="w-full rounded border border-slate-200 bg-white p-2 font-mono text-[11.5px] leading-relaxed text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                  {vmRunResult && (
                    <div className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-emerald-300">
                      {vmRunResult}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
                  <div className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    Compiled (. asm) Preview
                  </div>
                  <pre className="h-[228px] overflow-auto rounded border border-slate-200 bg-white p-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-indigo-200">
                    {lispCompiled.errors.length > 0
                      ? `; Compile error:\n; ${lispCompiled.errors.join('\n; ')}`
                      : lispCompiled.asm || '; (empty)'}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* 4. ASM Target Lowering */}
          {cls.modalKind === 'asm' && (
            <BlockAsmLoweringPane
              config={config}
              phys={phys}
              asmCode={asmCode}
              headerPreview={headerPreview}
            />
          )}

          {/* 5. 6NF Temporal Atomic Datastore */}
          {cls.modalKind === 'datastore' && (
            <div className="flex flex-col gap-2">
              {onPutAtom && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50/70 p-2.5 dark:border-rose-900/50 dark:bg-rose-950/30">
                  <Database className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Ask AI to generate normalized 6NF atoms (e.g., greenhouse readings & fan states)..."
                    className="min-w-[200px] flex-1 rounded border border-rose-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900 focus:border-rose-500 focus:outline-none dark:border-rose-800 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAi6nfAtoms}
                    disabled={aiBusy}
                    className="inline-flex items-center gap-1 rounded bg-rose-600 px-3 py-1 font-mono text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {aiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                    <span>AI Generate 6NF</span>
                  </button>
                </div>
              )}
              {aiMsg && (
                <div
                  className={`rounded border px-2.5 py-1.5 font-mono text-[11px] ${
                    aiMsg.ok
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  {aiMsg.text}
                </div>
              )}
              {disk6nf && onPutAtom && onRetractAtom && onLoadDataset ? (
                <Datastore6nfPanel
                  disk={disk6nf}
                  appName={appName}
                  onLoadDataset={onLoadDataset}
                  onPutAtom={onPutAtom}
                  onRetractAtom={onRetractAtom}
                />
              ) : (
                <div className="rounded border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0F141F] dark:text-slate-300">
                  6NF Datastore is ready when connected from the IDE workspace.
                </div>
              )}
            </div>
          )}

          {/* 6. T* Physical & Tautological Verifier */}
          {cls.modalKind === 'verify' && (
            <BlockVerifyPane
              world={world}
              config={config}
              phys={phys}
              taut={taut}
              onChangeWorld={onChangeWorld}
            />
          )}
        </div>
      </div>
    </div>
  );
}
