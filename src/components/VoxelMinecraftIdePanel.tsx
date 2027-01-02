import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Pause,
  Pickaxe,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Code2,
  GitBranch,
  PlayCircle,
  Repeat,
  RotateCcw,
  ArrowUpRight,
  Compass,
  Loader2,
  Maximize2,
  Terminal,
} from 'lucide-react';
import {
  computeEpochCounts,
  createVoxelWorld,
  emitVoxelWorldHeader,
  evaluateFlowLayout,
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
  exportEpochToQuadbitLattice,
  getHolonAt,
  getVoxel,
  holonCoordKey,
  resolveBothPhysicalAndTautological,
  applyPhysicalSupport,
  applyTautologySeal,
  setVoxel,
  setVoxelWithHolon,
  updateHolonMeta,
  VOXEL_PALETTE,
  type HolonMorphShape,
  type VoxelBlockId,
  type VoxelWorld,
  type VoxelWorldPresetId,
} from '../engine/voxel_world';
import {
  buildHolonOnChangeHandler,
  createHolonBlockMeta,
  evaluateHolonOnChange,
  type HolonToolboxItem,
} from '../engine/holon_toolbox';
import type { Esp32BoardConfig } from '../engine/esp32s3';
import type { HwaConsStore } from '../engine/hwa_cons';
import type { QuadbitLattice5D } from '../engine/quadbit_5d';
import {
  computeSpecialistMessages,
  evaluateEpocQuorum,
  getSpecialistColor,
  projectPlanetToVoxelCells,
  updateEpocSpecialist,
  type EpocPlanet,
} from '../engine/epoc_planet';
import {
  getPortalsByEpoch,
  IDE_MC5D_EQUATIONS,
  projectIdeStateToWorld,
  type IdeMc5dTab,
  type LiveIdeSnapshot,
} from '../engine/ide_mc5d_map';
import {
  buildHwaMc5dArray,
  emitMc5dSelfHeader,
  MC5D_CANONICAL_DEFS,
  parseMc5dSelfToWorld,
  verifySelfFixedPoint,
} from '../engine/mc5d_self';
import {
  buildRecursiveHwaFlow,
  resolveFlowPath,
} from '../engine/hwa_recursive_flow';
import type { QtLispHandler } from '../engine/lisp_handlers';
import type { Datastore6nfDiskState, Datastore6nfValueType } from '../engine/datastore_6nf';
import { requestMc5dAiStream } from '../engine/mc5d_ai_client';
import { invokeLlmWithInterposer } from '../engine/llm_interposer';
import {
  classifyVoxelBlock,
  normalizeAiAppBundle,
  normalizeAiAtoms,
  normalizeAiSingleHandler,
  type ExplodedBlockCoord,
  type NormalizedAiAppBundle,
} from '../engine/mc5d_block_modal';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import { BlockInternalsModal } from './BlockInternalsModal';
import { HolonCrudPanel } from './HolonCrudPanel';
import { HolonToolboxDrawer } from './HolonToolboxDrawer';
import { VoxelMinecraftStage, type VoxelViewMode } from './VoxelMinecraftStage';

export interface VoxelMinecraftIdePanelProps {
  config: Esp32BoardConfig;
  world: VoxelWorld;
  quadbitLattice: QuadbitLattice5D;
  epocPlanet?: EpocPlanet;
  hwaStore?: HwaConsStore;
  ideSnapshot?: LiveIdeSnapshot;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  handlers?: ReadonlyArray<QtLispHandler>;
  disk6nf?: Datastore6nfDiskState;
  lispCode?: string;
  asmCode?: string;
  theme: 'light' | 'dark';
  onChangeWorld: (next: VoxelWorld) => void;
  onChangePlanet?: (next: EpocPlanet) => void;
  onSyncToQuadbit: (nextLattice: QuadbitLattice5D) => void;
  onCommitHwaHolon?: (input: { tag: string; layer: string; payload: string }) => void;
  onOpenIdeTab?: (tab: IdeMc5dTab) => void;
  onAddWidget?: (widget: QtCanvasWidget) => void;
  onUpdateWidget?: (widget: QtCanvasWidget) => void;
  onDeleteWidget?: (widgetId: string) => void;
  onAddHandler?: (handler: QtLispHandler) => void;
  onUpdateHandler?: (handler: QtLispHandler) => void;
  onDeleteHandler?: (handlerId: string) => void;
  onChangeLispCode?: (nextLisp: string) => void;
  onPutAtom?: (input: {
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType: Datastore6nfValueType;
  }) => void;
  onRetractAtom?: (atomId: number) => void;
  onLoadDataset?: (datasetId: string) => void;
  onApplyAiApp?: (bundle: NormalizedAiAppBundle) => void;
}

export function VoxelMinecraftIdePanel({
  config,
  world,
  quadbitLattice,
  epocPlanet,
  hwaStore,
  ideSnapshot,
  widgets,
  handlers,
  disk6nf,
  lispCode,
  asmCode,
  theme,
  onChangeWorld,
  onChangePlanet,
  onSyncToQuadbit,
  onCommitHwaHolon,
  onOpenIdeTab,
  onAddWidget,
  onUpdateWidget,
  onDeleteWidget,
  onAddHandler,
  onUpdateHandler,
  onDeleteHandler,
  onChangeLispCode,
  onPutAtom,
  onRetractAtom,
  onLoadDataset,
  onApplyAiApp,
}: VoxelMinecraftIdePanelProps) {
  const [activeT, setActiveT] = useState<0 | 1 | 2 | 3>(0);
  const [viewMode, setViewMode] = useState<VoxelViewMode>('strata4d');
  const [selectedTool, setSelectedTool] = useState<VoxelBlockId>(6);
  const [showGhosts, setShowGhosts] = useState(true);
  const [showOverlays, setShowOverlays] = useState(true);
  const [showTubes, setShowTubes] = useState(true);
  const [showAllLabels, setShowAllLabels] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [copiedCpp, setCopiedCpp] = useState(false);
  const [copiedSelfCpp, setCopiedSelfCpp] = useState(false);
  const [syncedMsg, setSyncedMsg] = useState(false);
  const [selfTab, setSelfTab] = useState<'lisp' | 'asm' | 'hpp'>('lisp');
  const [lispDraft, setLispDraft] = useState<string>('');
  const [lispDirty, setLispDirty] = useState(false);
  const [parseFeedback, setParseFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [selfCycles, setSelfCycles] = useState(0);
  const [committedHwaMsg, setCommittedHwaMsg] = useState(false);
  const [flowPath, setFlowPath] = useState<string[]>([]);
  const [explodedBlock, setExplodedBlock] = useState<ExplodedBlockCoord | null>(null);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [activeHolonBrush, setActiveHolonBrush] = useState<HolonToolboxItem | null>(null);
  const [selectedHolonCoord, setSelectedHolonCoord] = useState<{
    t: 0 | 1 | 2 | 3;
    x: number;
    y: number;
    z: number;
  } | null>(null);
  const [ideaInput, setIdeaInput] = useState('');
  const [aiBusyMode, setAiBusyMode] = useState<'idea' | 'handler' | 'lisp_loop' | '6nf' | null>(null);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const phys = useMemo(() => evaluatePhysicalResolution(world, config), [world, config]);
  const taut = useMemo(() => evaluateTautologicalResolution(world), [world]);
  const flowLayout = useMemo(() => evaluateFlowLayout(world), [world]);
  const epocQuorum = useMemo(
    () => (epocPlanet ? evaluateEpocQuorum(epocPlanet) : null),
    [epocPlanet]
  );
  const epocMsgEdges = useMemo(
    () => (epocPlanet ? computeSpecialistMessages(epocPlanet) : []),
    [epocPlanet]
  );
  const epochCounts = useMemo(() => computeEpochCounts(world), [world]);
  const selfVerify = useMemo(() => verifySelfFixedPoint(world, config), [world, config]);
  const hwaSlots = useMemo(() => buildHwaMc5dArray(world, config, hwaStore), [world, config, hwaStore]);
  const selfCppHeader = useMemo(
    () => emitMc5dSelfHeader(world, config, hwaStore),
    [world, config, hwaStore]
  );
  const portalGroups = useMemo(() => getPortalsByEpoch(false), []);

  const flowRoot = useMemo(
    () =>
      buildRecursiveHwaFlow({
        appName: ideSnapshot?.appName ?? world.name,
        world,
        config,
        widgets: widgets ?? [],
        handlers: handlers ?? [],
        hwaStore,
      }),
    [ideSnapshot?.appName, world, config, widgets, handlers, hwaStore]
  );

  const { trail: flowTrail, active: activeFlowNode } = useMemo(
    () => resolveFlowPath(flowRoot, flowPath),
    [flowRoot, flowPath]
  );

  const handleDrillFlowNode = (nodeId: string) => {
    const child = activeFlowNode.children.find((c) => c.id === nodeId);
    if (child && child.epochT !== undefined) {
      setActiveT(child.epochT);
    }
    setFlowPath((prev) => {
      // Keep trail canonical relative to resolved active trail
      const validIds = flowTrail.slice(1).map((n) => n.id);
      if (validIds[validIds.length - 1] === nodeId) return prev;
      return [...validIds, nodeId];
    });
  };

  const handleStepUpFlow = () => {
    setFlowPath(() => {
      const validIds = flowTrail.slice(1).map((n) => n.id);
      return validIds.slice(0, -1);
    });
  };

  const handleJumpTrailIndex = (trailIdx: number) => {
    if (trailIdx <= 0) {
      setFlowPath([]);
      return;
    }
    const target = flowTrail[trailIdx];
    if (target?.epochT !== undefined) {
      setActiveT(target.epochT);
    }
    setFlowPath(flowTrail.slice(1, trailIdx + 1).map((n) => n.id));
  };

  const handleInspectInFloor = (targetId: string) => {
    let nextPath: string[] = [];
    if (targetId.startsWith('HWA::qt_group::')) {
      nextPath = ['HWA::qt_group', targetId];
      setActiveT(1);
    } else if (targetId.startsWith('HWA::sensor_group::')) {
      nextPath = ['HWA::sensor_group', targetId];
      setActiveT(3);
    } else if (targetId.startsWith('HWA::handler_group::')) {
      nextPath = ['HWA::handler_group', targetId];
      setActiveT(2);
    } else {
      nextPath = [targetId];
    }
    setFlowPath(nextPath);
    const el = document.getElementById('mc5d-flow-floor-bar');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const hasCrud =
    Boolean(onAddWidget) &&
    Boolean(onUpdateWidget) &&
    Boolean(onDeleteWidget) &&
    Boolean(onAddHandler) &&
    Boolean(onUpdateHandler) &&
    Boolean(onDeleteHandler);

  const selectedHolonKey = selectedHolonCoord
    ? holonCoordKey(selectedHolonCoord.t, selectedHolonCoord.x, selectedHolonCoord.y, selectedHolonCoord.z)
    : null;
  const selectedHolon = selectedHolonCoord
    ? getHolonAt(world, selectedHolonCoord.t, selectedHolonCoord.x, selectedHolonCoord.y, selectedHolonCoord.z) ?? null
    : null;

  const handleDropHolon = (
    t: 0 | 1 | 2 | 3,
    x: number,
    y: number,
    z: number,
    item: HolonToolboxItem
  ) => {
    const coordTag = `${t}:${x}:${y}:${z}`;
    const linkedWidget = item.linkedQtClass
      ? (widgets ?? []).find((w) => w.qtClass === item.linkedQtClass)?.id
      : undefined;
    const meta = createHolonBlockMeta(item, coordTag, { linkedWidgetId: linkedWidget });
    const handler = buildHolonOnChangeHandler(meta, coordTag, linkedWidget);
    meta.linkedHandlerId = handler.id;
    onChangeWorld(setVoxelWithHolon(world, t, x, y, z, item.voxelBlockId, meta));
    const existing = (handlers ?? []).find((h) => h.id === handler.id);
    if (existing) onUpdateHandler?.(handler);
    else onAddHandler?.(handler);
    setSelectedHolonCoord({ t, x, y, z });
    setToolboxOpen(true);
  };

  const handleTriggerHolonOnChange = (
    coord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number },
    newValue: string,
    opts?: { morphShape?: HolonMorphShape; onChangeExpr?: string }
  ) => {
    const existingMeta = getHolonAt(world, coord.t, coord.x, coord.y, coord.z);
    if (!existingMeta) return;
    const coordTag = `${coord.t}:${coord.x}:${coord.y}:${coord.z}`;
    const nextMeta = evaluateHolonOnChange(existingMeta, newValue, { ...opts, coordTag });
    onChangeWorld(updateHolonMeta(world, coord.t, coord.x, coord.y, coord.z, nextMeta));
    const updatedHandler = buildHolonOnChangeHandler(nextMeta, coordTag, nextMeta.linkedWidgetId);
    const found = (handlers ?? []).find((h) => h.id === updatedHandler.id);
    if (found) onUpdateHandler?.(updatedHandler);
    else onAddHandler?.(updatedHandler);
  };

  const handleQuickPlaceHolon = (item: HolonToolboxItem) => {
    for (let x = 0; x < 4; x += 1) {
      for (let z = 0; z < 4; z += 1) {
        if (getVoxel(world, activeT, x, 0, z) === 0) {
          handleDropHolon(activeT, x, 0, z, item);
          return;
        }
      }
    }
    handleDropHolon(activeT, 1, 1, 1, item);
  };

  // Keep draft synchronized with compiled (. asm (. lisp ()))) unless user is actively editing
  useEffect(() => {
    if (!lispDirty) {
      setLispDraft(selfVerify.lispExpr);
    }
  }, [selfVerify.lispExpr, lispDirty]);

  // Keyboard hotkeys 1..7 for instant Minecraft hotbar switching
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const match = VOXEL_PALETTE.find((p) => p.hotkey === e.key);
      if (match) setSelectedTool(match.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Epoch clock playback across t=0..3
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setActiveT((prev) => (((prev + 1) & 3) as 0 | 1 | 2 | 3));
    }, 1150);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const handlePreset = (presetId: VoxelWorldPresetId | 'live_ide') => {
    setIsPlaying(false);
    if (presetId === 'live_ide' && ideSnapshot) {
      setLispDirty(false);
      onChangeWorld(projectIdeStateToWorld(ideSnapshot, config));
      return;
    }
    if (presetId === 'live_ide') return;
    setLispDirty(false);
    onChangeWorld(
      presetId === 'sync_quadbit'
        ? createVoxelWorld('sync_quadbit', quadbitLattice)
        : createVoxelWorld(presetId)
    );
  };

  const handleCopyHeader = async () => {
    try {
      await navigator.clipboard.writeText(emitVoxelWorldHeader(world, config));
      setCopiedCpp(true);
      window.setTimeout(() => setCopiedCpp(false), 1200);
    } catch {
      // Clipboard may be restricted in iframe
    }
  };

  const handleSyncQuadbit = () => {
    onSyncToQuadbit(exportEpochToQuadbitLattice(world, activeT));
    setSyncedMsg(true);
    window.setTimeout(() => setSyncedMsg(false), 1400);
  };

  const handleRebuildFromDraft = () => {
    const src = selfTab === 'asm' ? selfVerify.asm.lines.join('\n') : lispDraft;
    const parsed = parseMc5dSelfToWorld(src, world.name, world.revision + 1);
    if (parsed.error) {
      setParseFeedback({ ok: false, msg: parsed.error });
      return;
    }
    setLispDirty(false);
    setParseFeedback({ ok: true, msg: `Rebuilt ${parsed.parsedCells} voxels from (. asm (. lisp ())))` });
    onChangeWorld(parsed.world);
    window.setTimeout(() => setParseFeedback(null), 2200);
  };

  const handleRunSelfLoop = () => {
    const res = verifySelfFixedPoint(world, config);
    setSelfCycles((c) => c + 1);
    setLispDirty(false);
    setLispDraft(res.lispExpr);
    onChangeWorld({ ...res.rebuiltWorld, revision: world.revision + 1 });
    setParseFeedback({
      ok: res.fixedPointOk,
      msg: res.fixedPointOk
        ? `*->self->* closed (${res.matchingCells}/256 · ${res.sourceMerkle})`
        : `Diff detected (${res.matchingCells}/256)`,
    });
    window.setTimeout(() => setParseFeedback(null), 2400);
  };

  const handleCopySelfHeader = async () => {
    try {
      await navigator.clipboard.writeText(selfCppHeader);
      setCopiedSelfCpp(true);
      window.setTimeout(() => setCopiedSelfCpp(false), 1200);
    } catch {
      // Clipboard may be restricted in iframe
    }
  };

  const handleCommitHwa = () => {
    if (!onCommitHwaHolon) return;
    onCommitHwaHolon({
      tag: `MC5D_t${activeT}`,
      layer: `L${activeT}`,
      payload: `(. HWA (. Voxel 5D HWA[${activeT}])) merkle=${selfVerify.sourceMerkle} ${selfVerify.matchingCells}/256`,
    });
    setCommittedHwaMsg(true);
    window.setTimeout(() => setCommittedHwaMsg(false), 1500);
  };

  const runQuickAi = async (mode: 'idea' | 'handler' | 'lisp_loop' | '6nf') => {
    const prompt = ideaInput.trim();
    if (!prompt) {
      setAiStatus({ ok: false, msg: 'Type an ESP32 app idea or task prompt first.' });
      return;
    }
    setAiBusyMode(mode);
    setAiStatus(null);
    try {
      const wrapped = await invokeLlmWithInterposer({
        capability: mode,
        prompt,
        appName: ideSnapshot?.appName ?? world.name,
        chip: config.chip,
        profile: config.profile,
        context: {
          appName: ideSnapshot?.appName ?? world.name,
          chip: config.chip,
          profile: config.profile,
          widgets: widgets ?? [],
          activeBlock: VOXEL_PALETTE[selectedTool]?.short ?? 'HWA',
          currentLisp: lispCode ?? '',
          atomCount: disk6nf?.atoms.length ?? 0,
        },
        execute: async ({ ticket, member, signal, onStreamEvent }) => {
          if (!ticket.llmPresent) {
            throw new Error('No local LLM detected. Configure Ollama in the header to run Quick AI.');
          }
          return requestMc5dAiStream(
            mode,
            ticket.effectivePrompt,
            {
              appName: ideSnapshot?.appName ?? world.name,
              chip: config.chip,
              profile: config.profile,
              widgets: widgets ?? [],
              activeBlock: VOXEL_PALETTE[selectedTool]?.short ?? 'HWA',
              currentLisp: lispCode ?? '',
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
        },
      });
      if (wrapped.cancelled) {
        setAiStatus({ ok: false, msg: 'Cancelled at LLM quorum gate.' });
        return;
      }
      if (wrapped.error || !wrapped.value) {
        setAiStatus({ ok: false, msg: wrapped.error || 'AI step failed.' });
        return;
      }
      const resp = wrapped.value;

      if (mode === 'idea') {
        const bundle = normalizeAiAppBundle(resp.data);
        onApplyAiApp?.(bundle);
        setAiStatus({
          ok: true,
          msg: `Built "${bundle.appName}": ${bundle.widgets.length} Qt<T>/sensors, ${bundle.handlers.length} handlers, ${bundle.atoms6nf.length} 6NF atoms.`,
        });
      } else if (mode === 'handler' && onAddHandler) {
        const handler = normalizeAiSingleHandler(resp.data, widgets ?? []);
        onAddHandler(handler);
        setAiStatus({
          ok: true,
          msg: `Added AI handler "${handler.label}" (${handler.widgetId}.${handler.event}).`,
        });
      } else if (mode === 'lisp_loop') {
        const d = resp.data as { lispCode?: string; explanation?: string };
        if (d?.lispCode) {
          onChangeLispCode?.(d.lispCode);
        }
        setExplodedBlock({ t: activeT, x: 1, y: 1, z: 1, blockId: 3 });
        setAiStatus({
          ok: true,
          msg: d?.explanation || 'Generated CQNL Lisp loop and opened Lisp block internals.',
        });
      } else if (mode === '6nf' && onPutAtom) {
        const d = resp.data as { atoms?: unknown; explanation?: string };
        const atoms = normalizeAiAtoms(d?.atoms);
        atoms.forEach((a) => onPutAtom(a));
        setAiStatus({
          ok: true,
          msg: `Added ${atoms.length} normalized 6NF atoms to disk store.`,
        });
      }
    } catch (err) {
      setAiStatus({ ok: false, msg: (err as Error).message });
    } finally {
      setAiBusyMode(null);
    }
  };

  const bothClean = phys.status === 'PASS' && taut.status === 'TAUT';

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Compact Top Bar */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex items-center gap-1.5">
            <Box className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <h1 className="font-mono text-xs font-semibold text-slate-900 sm:text-[13px] dark:text-slate-100">
              Voxel 5D · IDE
            </h1>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {IDE_MC5D_EQUATIONS.forward} · {world.name} · {phys.totalBlocks}/256
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Voxel world preset"
            defaultValue="sanctuary"
            onChange={(e) => handlePreset(e.target.value as VoxelWorldPresetId | 'live_ide')}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            <option value="sanctuary">() Sanctuary (Resolved)</option>
            <option value="app_flow">App Flow (Tubes)</option>
            <option value="live_ide">Live IDE Projection</option>
            <option value="floating_bug">Broken Island (Fix Me)</option>
            <option value="flat_world">Empty () Bedrock</option>
            <option value="sync_quadbit">From 5D→1D Lattice</option>
          </select>

          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                { id: 'edit3dt', label: '3D+t Edit' },
                { id: 'strata4d', label: '4D Strata' },
                { id: 'fold5d', label: '5D Fold' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`whitespace-nowrap rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  viewMode === m.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onChangeWorld(resolveBothPhysicalAndTautological(world, config))}
            disabled={bothClean}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              bothClean
                ? 'border border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200'
                : 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950'
            }`}
          >
            {bothClean ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>{bothClean ? 'Both Resolved' : 'Resolve Both ()'}</span>
          </button>
        </div>
      </section>

      {/* One-Page AI Studio Command Bar + Block = HWA or () Quick-Explode Strip */}
      <section
        aria-label="Voxel 5D AI app builder"
        className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <input
            type="text"
            aria-label="ESP32 app idea prompt"
            value={ideaInput}
            onChange={(e) => setIdeaInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runQuickAi('idea');
            }}
            placeholder="Type an ESP32 app idea (e.g., greenhouse thermostat with NTC sensor, fan relay & 6NF log)..."
            className="min-w-[220px] flex-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
          />
          <button
            type="button"
            disabled={aiBusyMode !== null}
            onClick={() => void runQuickAi('idea')}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2.5 py-1 font-mono text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950"
          >
            {aiBusyMode === 'idea' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
            <span>AI Build App</span>
          </button>
          <button
            type="button"
            disabled={aiBusyMode !== null}
            onClick={() => void runQuickAi('handler')}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-amber-500/40 bg-amber-50 px-2 py-1 font-mono text-[10.5px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 dark:bg-amber-500/10 dark:text-amber-200"
          >
            {aiBusyMode === 'handler' ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            <span>AI Handler</span>
          </button>
          <button
            type="button"
            disabled={aiBusyMode !== null}
            onClick={() => void runQuickAi('lisp_loop')}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-500/40 bg-sky-50 px-2 py-1 font-mono text-[10.5px] font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-60 dark:bg-sky-500/10 dark:text-sky-200"
          >
            {aiBusyMode === 'lisp_loop' ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            <span>AI Lisp</span>
          </button>
          <button
            type="button"
            disabled={aiBusyMode !== null}
            onClick={() => void runQuickAi('6nf')}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-rose-500/40 bg-rose-50 px-2 py-1 font-mono text-[10.5px] font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-60 dark:bg-rose-500/10 dark:text-rose-200"
          >
            {aiBusyMode === '6nf' ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            <span>AI 6NF</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              Block = HWA or () · Explode:
            </span>
            {([1, 2, 3, 4, 5, 6] as const).map((bid) => {
              const cls = classifyVoxelBlock(bid);
              const meta = VOXEL_PALETTE[bid];
              return (
                <button
                  key={bid}
                  type="button"
                  onClick={() => setExplodedBlock({ t: activeT, x: 1, y: 1, z: 1, blockId: bid })}
                  title={`Explode ${meta.name} (${cls.equation})`}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-800 hover:border-sky-500 hover:bg-sky-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100 dark:hover:border-sky-400 dark:hover:bg-sky-500/10"
                >
                  <span
                    className="h-2 w-2 rounded-[2px] border border-black/20"
                    style={{ backgroundColor: cls.accentHex }}
                  />
                  <span>{meta.short}</span>
                  {meta.short !== cls.kind && (
                    <span className="text-[9px] font-normal text-slate-400">{cls.kind}</span>
                  )}
                  <Maximize2 className="h-2.5 w-2.5 opacity-60" />
                </button>
              );
            })}
          </div>
          {aiStatus && (
            <span
              className={`font-mono text-[10.5px] font-medium ${
                aiStatus.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {aiStatus.msg}
            </span>
          )}
        </div>
      </section>

      {/* Planet Boundary Specialist Chains Strip (independent chains + 44:16:4 inter-specialist messaging) */}
      {epocPlanet && epocQuorum && (
        <section
          aria-label="EPOC Planet boundary specialist chains"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0F141F]"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              Planet: {epocPlanet.name}
            </span>
            <span className="text-slate-400">
              (bind4 {epocQuorum.bindMaskBin} · {epocQuorum.status})
            </span>
            {epocPlanet.specialists.map((sp) => {
              const color = sp.enabled
                ? sp.status === 'FAULT'
                  ? '#FB7185'
                  : getSpecialistColor(sp.threadSlot)
                : '#64748B';
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    if (!onChangePlanet) return;
                    const nextPlanet = updateEpocSpecialist(
                      epocPlanet,
                      sp.id,
                      { enabled: !sp.enabled },
                      config
                    );
                    onChangePlanet(nextPlanet);
                  }}
                  title={`Toggle ${sp.name} (slot ${sp.threadSlot}, core ${sp.core}) in planet space`}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    sp.enabled
                      ? 'border-slate-300 bg-slate-50 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100'
                      : 'border-dashed border-slate-300 bg-transparent text-slate-400 line-through dark:border-slate-700'
                  }`}
                >
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span>
                    s{sp.threadSlot}:{sp.name}
                  </span>
                  <span className="text-[9px] opacity-75">c{sp.core}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              {flowLayout.tubeCount} internal · {epocMsgEdges.length} bus tubes
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeWorld({
                  name: `${epocPlanet.name} (${epocQuorum.enabledCount}S)`,
                  revision: world.revision + 1,
                  cells: projectPlanetToVoxelCells(epocPlanet) as VoxelBlockId[],
                })
              }
              className="rounded border border-emerald-500/40 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              Project Chains to 5D
            </button>
          </div>
        </section>
      )}

      {/* Main Split: Interactive Voxel Canvas + Dual Physical/Tautological Inspector */}
      <div className="grid min-w-0 gap-1.5 lg:grid-cols-[minmax(0,1fr)_316px]">
        {/* Left: Three.js Minecraft Voxel Viewport + Floating Hotbar */}
        <section className="relative flex h-[400px] min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-[#DCE9F6] sm:h-[460px] lg:h-[528px] dark:border-slate-800 dark:bg-[#0B1220]">
          <VoxelMinecraftStage
            world={world}
            activeT={activeT}
            viewMode={viewMode}
            selectedTool={selectedTool}
            showGhosts={showGhosts}
            showOverlays={showOverlays}
            showTubes={showTubes}
            showAllLabels={showAllLabels}
            liveUiLabel={(widgets ?? [])[0]?.label || ideSnapshot?.appName || 'App UI'}
            liveUiValue={(widgets ?? [])[0]?.value || `${phys.totalBlocks}blk`}
            liveLispSnippet={(lispCode && lispCode.trim()) || activeFlowNode.lispLines.join('\n')}
            liveAsmSnippet={(asmCode && asmCode.trim()) || activeFlowNode.asmLines.join('\n')}
            liveSensorValue={
              (widgets ?? []).find((w) => Boolean(w.partId))?.value ||
              String(disk6nf?.atoms.length ?? 0).padStart(4, '0')
            }
            theme={theme}
            physicalReport={phys}
            tautReport={taut}
            epocPlanet={epocPlanet}
            activeFlowNode={activeFlowNode}
            flowTrail={flowTrail}
            selectedHolonKey={selectedHolonKey}
            activeHolonBrush={activeHolonBrush}
            onDrillFlowNode={handleDrillFlowNode}
            onExplodeBlock={(coord) => setExplodedBlock(coord)}
            onPlaceVoxel={(t, x, y, z, blockId) => onChangeWorld(setVoxel(world, t, x, y, z, blockId))}
            onBreakVoxel={(t, x, y, z) => onChangeWorld(setVoxel(world, t, x, y, z, 0))}
            onSelectEpoch={setActiveT}
            onDropHolon={handleDropHolon}
            onSelectHolon={(coord) => {
              setSelectedHolonCoord(coord);
              if (coord) setToolboxOpen(true);
            }}
          />

          <HolonToolboxDrawer
            open={toolboxOpen}
            onClose={() => setToolboxOpen(false)}
            activeBrush={activeHolonBrush}
            onSelectBrush={setActiveHolonBrush}
            selectedCoord={selectedHolonCoord}
            selectedHolon={selectedHolon}
            onTriggerOnChange={handleTriggerHolonOnChange}
            onQuickPlace={handleQuickPlaceHolon}
          />

          {/* Top-left subtle controls hint */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-2 rounded-md border border-slate-200/80 bg-white/95 px-2.5 py-1 font-mono text-[10.5px] text-slate-800 dark:border-slate-700/80 dark:bg-[#0B0F17]/95 dark:text-slate-100">
            <span className="font-semibold">t={activeT} · {epochCounts[activeT].name}</span>
            <span className="hidden text-slate-500 sm:inline dark:text-slate-400">
              · Click to place · Shift/Right break · Double-click block to explode
            </span>
          </div>

          {/* Top-right overlay toggle */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
            {viewMode === 'edit3dt' && (
              <button
                type="button"
                onClick={() => setShowGhosts((g) => !g)}
                className="inline-flex items-center gap-1 rounded border border-slate-200/80 bg-white/95 px-2 py-1 font-mono text-[10px] font-medium text-slate-700 hover:bg-white dark:border-slate-700/80 dark:bg-[#0B0F17]/95 dark:text-slate-200"
              >
                {showGhosts ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                <span>Ghosts</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowTubes((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-medium ${
                showTubes
                  ? 'border-sky-500/60 bg-sky-50 text-sky-900 dark:border-sky-400/60 dark:bg-sky-950/90 dark:text-sky-200'
                  : 'border-slate-200/80 bg-white/95 text-slate-600 dark:border-slate-700/80 dark:bg-[#0B0F17]/95 dark:text-slate-400'
              }`}
            >
              <GitBranch className="h-3 w-3" />
              <span>Tubes ({flowLayout.tubeCount + epocMsgEdges.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAllLabels((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-medium ${
                showAllLabels
                  ? 'border-violet-500/60 bg-violet-50 text-violet-900 dark:border-violet-400/60 dark:bg-violet-950/90 dark:text-violet-200'
                  : 'border-slate-200/80 bg-white/95 text-slate-600 dark:border-slate-700/80 dark:bg-[#0B0F17]/95 dark:text-slate-400'
              }`}
              title="Toggle hover-only floating tooltips (clean default) vs all-on labels"
            >
              <span>{showAllLabels ? 'Labels: All' : 'Labels: Hover'}</span>
            </button>
            <button
              type="button"
              onClick={() => setToolboxOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-medium ${
                toolboxOpen
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-emerald-500/50 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/80 dark:text-emerald-200'
              }`}
              title="Open drag-and-drop sensor, Qt<T> & Lisp holon toolbox"
            >
              <span>Toolbox</span>
            </button>
            <button
              type="button"
              onClick={() => setShowOverlays((o) => !o)}
              className="inline-flex items-center gap-1 rounded border border-slate-200/80 bg-white/95 px-2 py-1 font-mono text-[10px] font-medium text-slate-700 hover:bg-white dark:border-slate-700/80 dark:bg-[#0B0F17]/95 dark:text-slate-200"
            >
              <AlertTriangle className="h-3 w-3" />
              <span>{showOverlays ? 'Proofs On' : 'Proofs Off'}</span>
            </button>
          </div>

          {/* Minecraft-style Floating Block Hotbar (keys 1-7) */}
          <div className="pointer-events-auto absolute bottom-2.5 left-1/2 flex max-w-[96%] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg border border-slate-300/80 bg-white/90 p-1 shadow-md backdrop-blur-md dark:border-slate-700 dark:bg-[#0E1525]/92">
            {VOXEL_PALETTE.map((item) => {
              const active = selectedTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedTool(item.id)}
                  title={`${item.hotkey}: ${item.name} — ${item.role}`}
                  className={`flex shrink-0 flex-col items-center rounded-md border px-2 py-1 transition-all ${
                    active
                      ? 'border-sky-500 bg-sky-50 shadow-xs dark:border-sky-400 dark:bg-sky-500/20'
                      : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-[9px] text-slate-400">{item.hotkey}</span>
                    {item.id === 0 ? (
                      <Pickaxe className="h-3.5 w-3.5 text-rose-500" />
                    ) : (
                      <span
                        className="inline-block h-3.5 w-3.5 rounded-[3px] border border-black/15 shadow-inner dark:border-white/20"
                        style={{ backgroundColor: item.colorHex }}
                      />
                    )}
                  </div>
                  <span className="mt-0.5 font-mono text-[9.5px] font-semibold text-slate-800 dark:text-slate-100">
                    {item.short}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Dual Physical & Tautological Resolution Inspector + 5D Slice Matrix */}
        <aside className="flex min-w-0 flex-col gap-1.5">
          {/* 1. Physical Resolution Card */}
          <section className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Physical Resolution
                </h2>
              </div>
              <span
                className={`font-mono text-[10.5px] font-bold ${
                  phys.status === 'PASS'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : phys.status === 'WARN'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {phys.status}
              </span>
            </div>
            <p className="mt-1 text-[11.5px] leading-snug text-slate-600 dark:text-slate-300">
              {phys.summary}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[10px]">
              <div className="rounded border border-slate-100 bg-slate-50 px-1.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="text-slate-400">Ground</div>
                <div className="font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                  {phys.groundedCount}/{phys.totalBlocks}
                </div>
              </div>
              <div className="rounded border border-slate-100 bg-slate-50 px-1.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="text-slate-400">SRAM</div>
                <div className="font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                  {(phys.estimatedSramBytes / 1024).toFixed(1)}K
                </div>
              </div>
              <div className="rounded border border-slate-100 bg-slate-50 px-1.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="text-slate-400">GPIO</div>
                <div className="font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                  {phys.estimatedGpioCount}/{phys.maxGpio}
                </div>
              </div>
            </div>
            {phys.floatingCoords.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeWorld(applyPhysicalSupport(world, config))}
                className="mt-2 w-full rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
              >
                Drop () Support Pillars ({phys.floatingCoords.length})
              </button>
            )}
          </section>

          {/* 2. Tautological Resolution Card */}
          <section className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Tautological Resolution
                </h2>
              </div>
              <span
                className={`font-mono text-[10.5px] font-bold ${
                  taut.status === 'TAUT'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : taut.status === 'CONTINGENT'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {taut.status}
              </span>
            </div>
            <p className="mt-1 text-[11.5px] leading-snug text-slate-600 dark:text-slate-300">
              {taut.summary}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[10px]">
              <div className="rounded border border-slate-100 bg-slate-50 px-1.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="text-slate-400">5D↔1D</div>
                <div className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {taut.bijectionPassed ? '256/256' : 'FAIL'}
                </div>
              </div>
              <div className="rounded border border-slate-100 bg-slate-50 px-1.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="text-slate-400">T* Seals</div>
                <div className="font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                  {taut.beaconCount}
                </div>
              </div>
              <div className="rounded border border-slate-100 bg-slate-50 px-1.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="text-slate-400">Conflicts</div>
                <div className="font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                  {taut.conflictPairs.length}
                </div>
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
              <span className="truncate text-slate-400">Merkle64 · {taut.merkle64}</span>
              <span
                title={flowLayout.issues.join(' · ') || 'Left-to-right flow aligned'}
                className={`shrink-0 font-semibold ${
                  flowLayout.status === 'FLOW_OK'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                Flow {flowLayout.score}% · {flowLayout.tubeCount}t
              </span>
            </div>
            {taut.status !== 'TAUT' && (
              <button
                type="button"
                onClick={() => onChangeWorld(applyTautologySeal(world))}
                className="mt-2 w-full rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                Seal with T* Beacons
              </button>
            )}
          </section>

          {/* 3. Compact 5D Epoch View & Controls */}
          <section className="flex flex-1 flex-col rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  5D View · 4D Epochs (t)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                <span>{isPlaying ? 'Pause' : 'Step t'}</span>
              </button>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {epochCounts.map((ec) => {
                const active = activeT === ec.t;
                const gPct = phys.perEpochGroundedPct[ec.t];
                return (
                  <button
                    key={ec.t}
                    type="button"
                    onClick={() => setActiveT(ec.t)}
                    className={`rounded border p-2 text-left font-mono transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-50 dark:border-sky-400 dark:bg-sky-500/15'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10.5px] font-semibold text-slate-900 dark:text-slate-100">
                      <span>t={ec.t} · {ec.name}</span>
                      <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                        {ec.beacons}T*
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
                      <span>{ec.blocks} blk ({ec.densityPct}%)</span>
                      <span>g:{gPct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-auto flex flex-col gap-1.5 pt-2.5">
              <button
                type="button"
                onClick={handleSyncQuadbit}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-sky-600/30 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-200"
              >
                {syncedMsg ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>{syncedMsg ? 'Synced t=' + activeT + ' to 5D→1D' : `Sync t=${activeT} to 5D→1D Lattice`}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyHeader}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedCpp ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCpp ? 'Copied C++17 Header' : 'Copy esp32_cqnl_voxel4d.hpp'}</span>
              </button>
            </div>
          </section>
        </aside>
      </div>

      {/* Recursive HWA ASM/Lisp Floor Flow Bar (synced 1:1 with the 3D ground floor) */}
      <section
        id="mc5d-flow-floor-bar"
        aria-label="Recursive HWA ASM/Lisp flow floor"
        className={`rounded-md border p-3 transition-colors ${
          activeFlowNode.isTerminalOrigin
            ? 'border-emerald-500/60 bg-emerald-50/70 dark:border-emerald-400/60 dark:bg-emerald-950/30'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1 font-mono text-[11px]">
            <Terminal
              className={`h-3.5 w-3.5 shrink-0 ${
                activeFlowNode.isTerminalOrigin
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-sky-600 dark:text-sky-400'
              }`}
            />
            <span className="mr-1 font-semibold text-slate-500 dark:text-slate-400">
              Floor:
            </span>
            {flowTrail.map((crumb, idx) => {
              const isLast = idx === flowTrail.length - 1;
              return (
                <div key={crumb.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleJumpTrailIndex(idx)}
                    className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
                      isLast
                        ? crumb.isTerminalOrigin
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                          : 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {crumb.shortLabel}
                  </button>
                  {!isLast && <ChevronRight className="h-3 w-3 text-slate-400" />}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {flowTrail.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handleStepUpFlow}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ArrowUp className="h-3 w-3" />
                  <span>Step Up</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleJumpTrailIndex(0)}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Root HWA</span>
                </button>
              </>
            )}
            <span className="hidden rounded border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-500 sm:inline dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
              {activeFlowNode.badge} · depth {flowTrail.length - 1}
            </span>
          </div>
        </div>

        <p className="mt-1 font-mono text-[10.5px] text-slate-600 dark:text-slate-300">
          {activeFlowNode.title}
        </p>

        {/* Side-by-side Lisp & ASM for the active HWA floor node */}
        <div className="mt-2 grid gap-1.5 md:grid-cols-2">
          <div className="min-w-0 rounded border border-sky-200/80 bg-sky-50/40 p-2 dark:border-sky-900/60 dark:bg-[#0B1220]">
            <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
              <span>(. lisp {activeFlowNode.isTerminalOrigin ? '()' : '...'})</span>
              <span>S-Expr</span>
            </div>
            <pre className="max-h-[120px] overflow-auto font-mono text-[10.5px] leading-snug text-slate-800 dark:text-sky-100">
              {activeFlowNode.lispLines.join('\n')}
            </pre>
          </div>
          <div className="min-w-0 rounded border border-indigo-200/80 bg-indigo-50/40 p-2 dark:border-indigo-900/60 dark:bg-[#0D1020]">
            <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              <span>(. asm {activeFlowNode.isTerminalOrigin ? 'HALT' : '...'})</span>
              <span>Lowering</span>
            </div>
            <pre className="max-h-[120px] overflow-auto font-mono text-[10.5px] leading-snug text-slate-800 dark:text-indigo-100">
              {activeFlowNode.asmLines.join('\n')}
            </pre>
          </div>
        </div>

        {/* Clickable included HWA children — recursive drill-in until terminal () */}
        {activeFlowNode.isTerminalOrigin ? (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/50 bg-emerald-100/70 px-3 py-2 font-mono text-xs text-emerald-950 dark:bg-emerald-500/15 dark:text-emerald-100">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="font-semibold">
                () Terminal Origin Reached — Fixed-Point HALT
              </span>
            </div>
            <button
              type="button"
              onClick={handleStepUpFlow}
              className="rounded bg-emerald-700 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-500 dark:text-slate-950"
            >
              Return Up One Level
            </button>
          </div>
        ) : (
          <div className="mt-2">
            <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>Included HWA ({activeFlowNode.children.length}) — click to drill in until ()</span>
              <span className="hidden sm:inline">Also clickable directly on the 3D floor</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeFlowNode.children.map((child) => {
                const isOrigin = child.isTerminalOrigin;
                return (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => handleDrillFlowNode(child.id)}
                    title={child.title}
                    className={`group inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-left font-mono text-[10.5px] transition-all ${
                      isOrigin
                        ? 'border-emerald-500/50 bg-emerald-50 font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-sky-500/60 hover:bg-sky-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100 dark:hover:border-sky-400/60 dark:hover:bg-sky-500/10'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-black/15 dark:border-white/20"
                      style={{ backgroundColor: child.accentHex }}
                    />
                    <span className="font-semibold">{child.shortLabel}</span>
                    <span className="text-[9px] text-slate-400 dark:text-slate-400">
                      {child.badge}
                    </span>
                    <ArrowRight className="h-3 w-3 opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Live Qt<T>, Sensor & Handler CRUD Panel */}
      {hasCrud &&
        onAddWidget &&
        onUpdateWidget &&
        onDeleteWidget &&
        onAddHandler &&
        onUpdateHandler &&
        onDeleteHandler && (
          <HolonCrudPanel
            widgets={widgets ?? []}
            handlers={handlers ?? []}
            onAddWidget={onAddWidget}
            onUpdateWidget={onUpdateWidget}
            onDeleteWidget={onDeleteWidget}
            onAddHandler={onAddHandler}
            onUpdateHandler={onUpdateHandler}
            onDeleteHandler={onDeleteHandler}
            onInspectInFloor={handleInspectInFloor}
          />
        )}

      {/* Spatial Portal Dock: IDE := Voxel 5D (all 17 tool rooms mapped across t=0..3) */}
      {onOpenIdeTab && (
        <section
          aria-label="IDE := Voxel 5D spatial portals"
          className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {IDE_MC5D_EQUATIONS.inverse}
              </h2>
              <span className="hidden font-mono text-[10.5px] text-slate-500 sm:inline dark:text-slate-400">
                · Step inside any voxel coordinate to open its IDE room
              </span>
            </div>
            {ideSnapshot && (
              <button
                type="button"
                onClick={() => handlePreset('live_ide')}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-600/30 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-200"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Project IDE → World</span>
              </button>
            )}
          </div>

          <div className="mt-2 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
            {portalGroups.map((group) => {
              const isEpochActive = activeT === group.t;
              return (
                <div
                  key={group.t}
                  className={`rounded border p-2 transition-colors ${
                    isEpochActive
                      ? 'border-sky-500/50 bg-sky-50/40 dark:border-sky-400/40 dark:bg-sky-500/5'
                      : 'border-slate-200/80 bg-slate-50/60 dark:border-slate-800 dark:bg-[#0B0F17]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveT(group.t)}
                    className="flex w-full items-center justify-between font-mono text-[10.5px] font-semibold text-slate-900 dark:text-slate-100"
                  >
                    <span>t={group.t} · {group.name}</span>
                    <span className="text-[9.5px] font-normal text-slate-400">
                      {group.portals.length} rooms
                    </span>
                  </button>
                  <div className="mt-1.5 grid gap-1">
                    {group.portals.map((portal) => (
                      <button
                        key={portal.tab}
                        type="button"
                        onClick={() => {
                          setActiveT(portal.epochT);
                          onOpenIdeTab(portal.tab);
                        }}
                        title={`${portal.label}: ${portal.role} at (${portal.epochT},${portal.x},${portal.y},${portal.z})`}
                        className="group flex items-center justify-between gap-2 rounded border border-slate-200/80 bg-white px-2 py-1 text-left transition-colors hover:border-sky-500/60 hover:bg-sky-50/60 dark:border-slate-800 dark:bg-[#0F141F] dark:hover:border-sky-400/60 dark:hover:bg-sky-500/10"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-black/15 dark:border-white/20"
                            style={{ backgroundColor: portal.colorHex }}
                          />
                          <span className="truncate font-mono text-[10.5px] font-semibold text-slate-900 dark:text-slate-100">
                            {portal.label}
                          </span>
                          <span className="hidden truncate text-[9.5px] text-slate-400 2xl:inline">
                            {portal.role}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1 font-mono text-[9.5px] text-slate-400 tabular-nums">
                          <span>({portal.x},{portal.y},{portal.z})</span>
                          <ArrowUpRight className="h-3 w-3 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-sky-500 group-hover:opacity-100" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Homoiconic Self-Closure Deck: Minecraft 5d, HWA[], and *->self->* */}
      <div className="grid min-w-0 gap-1.5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Left: Live (. asm (. lisp ()))) Editor & Target Lowering */}
        <section className="flex min-w-0 flex-col rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <Code2 className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <h2 className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {MC5D_CANONICAL_DEFS.minecraft5d}
              </h2>
            </div>

            <div className="flex items-center gap-1">
              <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-slate-800">
                {(
                  [
                    { id: 'lisp', label: '(. lisp ())' },
                    { id: 'asm', label: '(. asm)' },
                    { id: 'hpp', label: 'C++17' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelfTab(t.id)}
                    className={`whitespace-nowrap rounded px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                      selfTab === t.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-2">
            {selfTab === 'lisp' ? (
              <textarea
                aria-label="Voxel 5D homoiconic Lisp source"
                value={lispDraft}
                onChange={(e) => {
                  setLispDraft(e.target.value);
                  setLispDirty(true);
                }}
                spellCheck={false}
                rows={7}
                className="h-[154px] w-full resize-y rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10.5px] leading-relaxed text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200"
              />
            ) : (
              <pre className="h-[154px] overflow-auto rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10.5px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
                {selfTab === 'asm' ? selfVerify.asm.lines.join('\n') : selfCppHeader}
              </pre>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              <span>{selfVerify.asm.targetMacro}</span>
              <span>{selfVerify.asm.opCount} ops · {selfVerify.asm.byteSize}B</span>
              {parseFeedback && (
                <span className={parseFeedback.ok ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'font-semibold text-rose-600 dark:text-rose-400'}>
                  {parseFeedback.msg}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {selfTab === 'lisp' && (
                <button
                  type="button"
                  onClick={handleRebuildFromDraft}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:text-slate-950"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Rebuild Voxels</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopySelfHeader}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedSelfCpp ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                <span>{copiedSelfCpp ? 'Copied Header' : 'esp32_cqnl_mc5d_self.hpp'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right: *->self->* Fixed-Point Proof & Recursive HWA[] Array */}
        <div className="flex min-w-0 flex-col gap-1.5">
          {/* *->self->* := (. asm (. lisp ()))) */}
          <section className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Repeat className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <h2 className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {MC5D_CANONICAL_DEFS.selfLoop}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleRunSelfLoop}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <PlayCircle className="h-3 w-3" />
                <span>Run *→self→*</span>
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1 pb-0.5 sm:flex-nowrap">
              {selfVerify.stages.map((st, idx) => (
                <div key={st.id} className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                  <div
                    className={`rounded border px-1.5 py-1 text-center font-mono sm:px-2 ${
                      st.ok
                        ? 'border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-500/12 dark:text-emerald-200'
                        : 'border-rose-500/40 bg-rose-50 text-rose-900 dark:bg-rose-500/12 dark:text-rose-200'
                    }`}
                  >
                    <div className="text-[9.5px] font-bold sm:text-[10px]">{st.label}</div>
                    <div className="text-[8.5px] tabular-nums opacity-80 sm:text-[9px]">{st.detail}</div>
                  </div>
                  {idx < selfVerify.stages.length - 1 && (
                    <ArrowRight className="h-2.5 w-2.5 shrink-0 text-slate-400 sm:h-3 sm:w-3" />
                  )}
                </div>
              ))}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              <span>
                {selfVerify.fixedPointOk ? 'FIXED-POINT EQ' : 'DIFF'} · {selfVerify.sourceMerkle}
              </span>
              <span>cycles: {selfCycles}</span>
            </div>
          </section>

          {/* HWA := (. HWA (. Minecraft 5d HWA[])) */}
          <section className="flex flex-1 flex-col rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                <h2 className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {MC5D_CANONICAL_DEFS.hwa}
                </h2>
              </div>
              {onCommitHwaHolon && (
                <button
                  type="button"
                  onClick={handleCommitHwa}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-600/30 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-200"
                >
                  {committedHwaMsg ? <Check className="h-3 w-3 text-emerald-500" /> : <GitBranch className="h-3 w-3" />}
                  <span>{committedHwaMsg ? 'Committed' : `Commit HWA[${activeT}]`}</span>
                </button>
              )}
            </div>

            <div className="mt-2 grid gap-1 font-mono text-[10px]">
              {hwaSlots.map((slot) => {
                const isSelected = slot.epochT !== null && slot.epochT === activeT;
                const isSelf = slot.epochT === null;
                return (
                  <button
                    key={slot.slot}
                    type="button"
                    onClick={() => {
                      if (slot.epochT !== null) setActiveT(slot.epochT);
                    }}
                    className={`flex items-center justify-between gap-2 rounded border px-2 py-1 text-left transition-colors ${
                      isSelf
                        ? 'border-emerald-500/30 bg-emerald-50/70 text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-200'
                        : isSelected
                          ? 'border-sky-500 bg-sky-50 text-sky-950 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                          : 'border-slate-200/80 bg-slate-50/70 text-slate-800 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200'
                    }`}
                  >
                    <span className="truncate font-semibold">
                      {slot.slot} · {slot.label}
                      {slot.linkedCellTag && (
                        <span className="ml-1.5 font-normal text-slate-400">
                          [{slot.linkedCellTag}]
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                      {slot.blocks}v · {slot.beacons}T* · g:{slot.groundedPct}%
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Exploded Block Internals Modal (double-click any block or tap Quick-Explode chip) */}
      {explodedBlock &&
        onAddWidget &&
        onUpdateWidget &&
        onDeleteWidget &&
        onAddHandler &&
        onUpdateHandler &&
        onDeleteHandler && (
          <BlockInternalsModal
            exploded={explodedBlock}
            appName={ideSnapshot?.appName ?? world.name}
            config={config}
            world={world}
            widgets={widgets ?? []}
            handlers={handlers ?? []}
            hwaStore={hwaStore}
            disk6nf={disk6nf}
            lispCode={lispCode ?? ''}
            asmCode={asmCode ?? ''}
            onClose={() => setExplodedBlock(null)}
            onChangeWorld={onChangeWorld}
            onChangeLispCode={onChangeLispCode}
            onAddWidget={onAddWidget}
            onUpdateWidget={onUpdateWidget}
            onDeleteWidget={onDeleteWidget}
            onAddHandler={onAddHandler}
            onUpdateHandler={onUpdateHandler}
            onDeleteHandler={onDeleteHandler}
            onPutAtom={onPutAtom}
            onRetractAtom={onRetractAtom}
            onLoadDataset={onLoadDataset}
            onCommitHwaHolon={onCommitHwaHolon}
            onOpenIdeTab={onOpenIdeTab}
          />
        )}
    </div>
  );
}
