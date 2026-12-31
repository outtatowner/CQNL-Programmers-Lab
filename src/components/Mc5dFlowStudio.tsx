import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUp,
  BookOpen,
  Box,
  Bug,
  Code2,
  Compass,
  Cpu,
  Database,
  Download,
  Expand,
  ExternalLink,
  FolderArchive,
  FolderOpen,
  GitBranch,
  Globe,
  Globe2,
  GraduationCap,
  Grid3X3,
  HardDrive,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Loader2,
  Maximize2,
  Monitor,
  Moon,
  MousePointer2,
  PenTool,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  StepForward,
  Sun,
  Terminal,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import {
  ESP32_CHIP_VARIANTS,
  ESP32_PROFILES,
  type Esp32BoardConfig,
  type Esp32ChipVariantId,
  type Esp32DisplayProfile,
} from '../engine/esp32s3';
import { getNativeBindingForPart } from '../engine/cqnl_native';
import type { Datastore6nfDiskState, Datastore6nfValueType } from '../engine/datastore_6nf';
import type { HwaConsStore } from '../engine/hwa_cons';
import type { Fb0FrameData, LiveLogicSummary } from '../engine/esp32_ide';
import type { Fb1FrameData, FbBindTarget } from '../engine/qt_fb1';
import {
  buildRecursiveHwaFlow,
  resolveFlowNodeForVoxel,
  resolveFlowPath,
} from '../engine/hwa_recursive_flow';
import type { IdeMc5dTab } from '../engine/ide_mc5d_map';
import { NerdyAppHeaderExpr } from './NerdyAppHeaderExpr';
import { StudioScopeNavBar } from './StudioScopeNavBar';
import { compileLispToAsm, formatValue } from '../engine/lisp';
import type { QtLispHandler, HandlerEventType } from '../engine/lisp_handlers';
import { requestMc5dAiAssist } from '../engine/mc5d_ai_client';
import {
  classifyVoxelBlock,
  normalizeAiAppBundle,
  normalizeAiAtoms,
  normalizeAiSingleHandler,
  type ExplodedBlockCoord,
  type NormalizedAiAppBundle,
} from '../engine/mc5d_block_modal';
import {
  CLEAN_STUDIO_LISP,
  FLOW_STAGES,
  computeFlowStageStatuses,
  type StudioDockTab,
  type StudioMode,
} from '../engine/mc5d_flow_studio';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import type { VirtualInteractionVerb } from '../engine/sensor_handlers';
import type { CalcOp } from '../engine/ui_hwa';
import { assemble, createInitialVMState, runVM, stepVM } from '../engine/vm';
import type { VMState } from '../engine/types';
import {
  applyPhysicalSupport,
  applyTautologySeal,
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
  getHolonAt,
  getVoxel,
  holonCoordKey,
  setVoxel,
  setVoxelWithHolon,
  updateHolonMeta,
  VOXEL_PALETTE,
  type HolonMorphShape,
  type VoxelBlockId,
  type VoxelWorld,
} from '../engine/voxel_world';
import type { QuadbitLattice5D } from '../engine/quadbit_5d';
import {
  buildInternal5dWorldForNode,
  clampInspectorWidth,
  findInternalChildAtCoord,
  INSPECTOR_DEFAULT_WIDTH,
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  resolveBlockDoubleClick,
  type SelectedBlockCoord,
  type StudioInteractionMode,
} from '../engine/mc5d_block_space';
import {
  buildHolonOnChangeHandler,
  createHolonBlockMeta,
  evaluateHolonOnChange,
  type HolonToolboxItem,
} from '../engine/holon_toolbox';
import {
  getSpecialistColor,
  updateEpocSpecialist,
  type EpocPlanet,
} from '../engine/epoc_planet';
import type { ActiveTab } from './TopBar';
import {
  buildBlockSexprLines,
  clearBlockMorph,
  createForcedMorphMeta,
} from '../engine/block_morph';
import { BlockContextMenu } from './BlockContextMenu';
import { BlockInternalsModal } from './BlockInternalsModal';
import { HolonToolboxDrawer } from './HolonToolboxDrawer';
import { StudentSelfBadge } from './StudentSelfBadge';
import { CqnlCornerstonePanel } from './CqnlCornerstonePanel';
import {
  buildCornerstoneImage,
  createCornerstoneState,
  formatVmImageAsCpp,
  type Studio5dCornerstoneState,
} from '../engine/cqnl_vm_cornerstone';
import {
  getStudentSelf,
  initStudentSelfFromStorage,
  onStudentAcceptStar,
  onStudentRejectStar,
  onCarrierProposal,
  subscribeStudentSelf,
} from '../engine/student_self_app';
import type { StudentSelfState } from '../engine/student_self';
import { ManifoldBackdrop5d } from './ManifoldBackdrop5d';
import { QtAppSurface } from './QtAppSurface';
import { DevFbPreviewModal } from './DevFbPreviewModal';
import { StudioBlockInspectorTab } from './StudioBlockInspectorTab';
import { StudioMc5dCodeDeck, type StudioCodeSubTab } from './StudioMc5dCodeDeck';
import { VoxelMinecraftStage, type VoxelViewMode } from './VoxelMinecraftStage';

export interface Mc5dFlowStudioProps {
  theme: 'light' | 'dark';
  config: Esp32BoardConfig;
  appName: string;
  world: VoxelWorld;
  epocPlanet?: EpocPlanet;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  disk6nf: Datastore6nfDiskState;
  hwaStore: HwaConsStore;
  lispCode: string;
  asmCode: string;
  fsmStateId: string;
  displayValue: string;
  lastTrace: string;
  fireLog: string[];
  flashFileCount: number;
  checksumHex: string;
  onToggleTheme: () => void;
  onChangeAppName: (next: string) => void;
  onChangeChip: (chip: Esp32ChipVariantId) => void;
  onChangeProfile: (profile: Esp32DisplayProfile) => void;
  onChangeWorld: (next: VoxelWorld) => void;
  onChangePlanet?: (next: EpocPlanet) => void;
  onChangeLispCode: (next: string) => void;
  onAddWidget: (widget: QtCanvasWidget) => void;
  onUpdateWidget: (widget: QtCanvasWidget) => void;
  onDeleteWidget: (widgetId: string) => void;
  onUpdateWidgetValue: (widgetId: string, value: string) => void;
  onAddHandler: (handler: QtLispHandler) => void;
  onUpdateHandler: (handler: QtLispHandler) => void;
  onDeleteHandler: (handlerId: string) => void;
  onTriggerWidgetEvent: (widgetId: string, event: HandlerEventType) => boolean;
  onSimulateVirtualStep: (widgetId: string, verb?: VirtualInteractionVerb) => string | null;
  onPutAtom: (input: {
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType: Datastore6nfValueType;
  }) => void;
  onRetractAtom: (atomId: number) => void;
  onLoadDataset: (datasetId: string) => void;
  onCommitHwaHolon: (input: { tag: string; layer: string; payload: string }) => void;
  onApplyAiApp: (bundle: NormalizedAiAppBundle) => void;
  onResetCleanProject: () => void;
  onResetFsm: () => void;
  onCalcDigit: (digit: string) => void;
  onCalcOp: (op: CalcOp) => void;
  onCalcClear: () => void;
  onCalcNeg: () => void;
  onCalcEquals: () => void;
  onCustomLispEval: (expr: string, output: string[], error: string | null) => void;
  onDownloadZip: () => void;
  onOpenIdeTab: (tab: IdeMc5dTab | 'epoc' | 'uml' | 'cqnlnet' | 'oscilloscope') => void;
  onNavigateSuite: (tab: Exclude<ActiveTab, 'esp32ide'>) => void;
  onOpenProjectsModal: () => void;
  onOpenSerialModal: () => void;
  fb0Frame?: Fb0FrameData;
  fb1Frame?: Fb1FrameData;
  fbBindTarget?: FbBindTarget;
  onChangeBindTarget?: (next: FbBindTarget) => void;
  liveSummary?: LiveLogicSummary;
  onStepEpoch?: () => void;
  quadbitLattice?: QuadbitLattice5D;
  onSyncToQuadbit?: (nextLattice: QuadbitLattice5D) => void;
  onReverseEngineerCpp?: (
    filePath: string,
    source: string
  ) => import('../engine/cpp_reverse_engineer').ReverseEngineeredResult;
  cppIntellisenseSymbols?: string[];
}

type StudioPanelTarget = IdeMc5dTab | 'epoc' | 'uml' | 'cqnlnet' | 'oscilloscope';

interface StudioPanelGroup {
  id: string;
  title: string;
  subtitle: string;
  items: ReadonlyArray<{
    id: StudioPanelTarget;
    label: string;
    icon: typeof Box;
  }>;
}

const IDE_PANEL_GROUPS: ReadonlyArray<StudioPanelGroup> = [
  {
    id: 'modeling',
    title: 'Analysis & Modeling',
    subtitle: 'Specification, sketching & spatial architecture',
    items: [
      { id: 'uml', label: 'UML→Scheme', icon: GitBranch },
      { id: 'sketch', label: 'Napkin', icon: PenTool },
      { id: 'idea', label: 'Idea', icon: Sparkles },
      { id: 'tensor', label: '5D 3D', icon: Box },
    ],
  },
  {
    id: 'ui_io',
    title: 'Interface & Peripherals',
    subtitle: 'UI synthesis, board kits & framebuffer HTTP',
    items: [
      { id: 'wysiwyg', label: 'Qt<T>', icon: LayoutTemplate },
      { id: 'library', label: 'QT<T> Lib', icon: Layers },
      { id: 'kit', label: 'Lab Kit', icon: Wrench },
      { id: 'http', label: 'HTTP / fb1', icon: Globe },
    ],
  },
  {
    id: 'language',
    title: 'Language & Runtime',
    subtitle: 'Source code, FSM rules, HWA & execution worlds',
    items: [
      { id: 'logic', label: 'Code', icon: Code2 },
      { id: 'handlers', label: 'FSM', icon: Workflow },
      { id: 'hwa', label: 'HWA Edit', icon: Sparkles },
      { id: 'epoc', label: 'EPOC', icon: Globe2 },
      { id: 'voxel', label: 'Voxel 5D', icon: Box },
    ],
  },
  {
    id: 'data',
    title: 'Data & Storage',
    subtitle: 'Relational atoms & dimensional memory layout',
    items: [
      { id: 'datastore', label: '6NF', icon: HardDrive },
      { id: 'quadbit5d', label: '5D→1D', icon: Grid3X3 },
    ],
  },
  {
    id: 'diagnostics',
    title: 'Verification & Diagnostics',
    subtitle: 'Oscilloscope, VM stepper, simulator & mesh proofs',
    items: [
      { id: 'oscilloscope', label: 'Scope 5D→()', icon: Activity },
      { id: 'debug', label: 'VM', icon: Bug },
      { id: 'trace', label: 'Sim', icon: Cpu },
      { id: 'narrative', label: '3D+t', icon: Compass },
      { id: 'cqnlnet', label: 'CQNL_NET A|B', icon: Radio },
    ],
  },
  {
    id: 'distribution',
    title: 'Distribution & Reference',
    subtitle: 'Firmware packaging & lab curriculum',
    items: [
      { id: 'package', label: 'ZIP', icon: FolderArchive },
      { id: 'guide', label: 'Labs', icon: GraduationCap },
    ],
  },
];

export function Mc5dFlowStudio({
  theme,
  config,
  appName,
  world,
  epocPlanet,
  widgets,
  handlers,
  disk6nf,
  hwaStore,
  lispCode,
  asmCode,
  fsmStateId,
  displayValue,
  lastTrace,
  fireLog,
  flashFileCount,
  checksumHex,
  onToggleTheme,
  onChangeAppName,
  onChangeChip,
  onChangeProfile,
  onChangeWorld,
  onChangePlanet,
  onChangeLispCode,
  onAddWidget,
  onUpdateWidget,
  onDeleteWidget,
  onUpdateWidgetValue,
  onAddHandler,
  onUpdateHandler,
  onDeleteHandler,
  onTriggerWidgetEvent,
  onSimulateVirtualStep,
  onPutAtom,
  onRetractAtom,
  onLoadDataset,
  onCommitHwaHolon,
  onApplyAiApp,
  onResetCleanProject,
  onResetFsm,
  onCalcDigit,
  onCalcOp,
  onCalcClear,
  onCalcNeg,
  onCalcEquals,
  onCustomLispEval,
  onDownloadZip,
  onOpenIdeTab,
  onNavigateSuite,
  onOpenProjectsModal,
  onOpenSerialModal,
  fb0Frame,
  fb1Frame,
  fbBindTarget,
  onChangeBindTarget,
  liveSummary,
  onStepEpoch,
  onSyncToQuadbit,
  onReverseEngineerCpp,
  cppIntellisenseSymbols,
}: Mc5dFlowStudioProps) {
  const [studioMode, setStudioMode] = useState<StudioMode>('idea');
  const [dockTab, setDockTab] = useState<'block' | StudioDockTab>('code');
  const [codeSubTab, setCodeSubTab] = useState<StudioCodeSubTab>('lisp');
  const [activeT, setActiveT] = useState<0 | 1 | 2 | 3>(0);
  const [viewMode, setViewMode] = useState<VoxelViewMode>('strata4d');
  const [interactionMode, setInteractionMode] = useState<StudioInteractionMode>('select');
  const [studentSelf, setStudentSelf] = useState<StudentSelfState>(() => initStudentSelfFromStorage());
  useEffect(() => subscribeStudentSelf(setStudentSelf), []);
  const [selectedTool, setSelectedTool] = useState<VoxelBlockId>(2);
  const [selectedBlock, setSelectedBlock] = useState<SelectedBlockCoord | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    coord: ExplodedBlockCoord;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [inspectorWidth, setInspectorWidth] = useState<number>(INSPECTOR_DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const [showOverlays, setShowOverlays] = useState(true);
  const [showTubes, setShowTubes] = useState(true);
  const [showAllLabels, setShowAllLabels] = useState(false);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [activeHolonBrush, setActiveHolonBrush] = useState<HolonToolboxItem | null>(null);
  const [selectedHolonCoord, setSelectedHolonCoord] = useState<{
    t: 0 | 1 | 2 | 3;
    x: number;
    y: number;
    z: number;
  } | null>(null);
  const [flowPath, setFlowPath] = useState<string[]>([]);
  const [explodedBlock, setExplodedBlock] = useState<ExplodedBlockCoord | null>(null);
  const [panelsOpen, setPanelsOpen] = useState(false);
  const [fbModalOpen, setFbModalOpen] = useState(false);

  const [ideaInput, setIdeaInput] = useState('');
  const [aiBusy, setAiBusy] = useState<'idea' | 'handler' | 'lisp_loop' | '6nf' | null>(null);
  const [aiNotice, setAiNotice] = useState<{ ok: boolean; label: string } | null>(null);

  // Live VM compiling continuously alongside user edits
  const compiled = useMemo(() => {
    const src = lispCode.trim() || CLEAN_STUDIO_LISP;
    const comp = compileLispToAsm(src);
    if (comp.errors.length > 0) {
      return {
        asm: comp.asm || '',
        program: assemble(''),
        error: `L${comp.errors[0].line}: ${comp.errors[0].message}`,
      };
    }
    const prog = assemble(comp.asm, comp.lineMap);
    const err = prog.errors.length > 0 ? prog.errors[0].message : null;
    return { asm: comp.asm, program: prog, error: err };
  }, [lispCode]);

  const [vmState, setVmState] = useState<VMState>(() => createInitialVMState());

  // Keep live VM auto-evaluating on code change so state is always live
  useEffect(() => {
    if (compiled.error) {
      setVmState(createInitialVMState());
      return;
    }
    setVmState(runVM(createInitialVMState(), compiled.program, 6000));
  }, [compiled]);

  const handleRunVm = useCallback(() => {
    if (compiled.error) return;
    setVmState(runVM(createInitialVMState(), compiled.program, 6000));
  }, [compiled]);

  const handleStepVm = useCallback(() => {
    if (compiled.error) return;
    setVmState((prev) => {
      const base = prev.flags.halted || prev.cycles === 0 ? createInitialVMState() : prev;
      return stepVM(base, compiled.program);
    });
  }, [compiled]);

  const handleResetVm = useCallback(() => {
    setVmState(createInitialVMState());
  }, []);

  const handleSwitchMode = useCallback(
    (next: StudioMode) => {
      setStudioMode(next);
      if (next === 'test') {
        handleRunVm();
        setDockTab((prev) => (prev === 'fb1' ? 'fb1' : 'sim'));
      } else {
        setDockTab('code');
      }
    },
    [handleRunVm]
  );

  // Keyboard shortcuts: 1-7 pick blocks, Ctrl/Cmd+Enter toggles Idea <-> Test
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSwitchMode(studioMode === 'idea' ? 'test' : 'idea');
        return;
      }
      if (e.key === 'Escape' && panelsOpen) {
        setPanelsOpen(false);
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '0' || e.key === 's' || e.key === 'S' || e.key === 'v' || e.key === 'V') {
        setInteractionMode('select');
        setActiveHolonBrush(null);
        return;
      }
      if (e.key >= '1' && e.key <= '7') {
        const blockId = (Number(e.key) - 1) as VoxelBlockId;
        setSelectedTool(blockId);
        setInteractionMode('build');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSwitchMode, panelsOpen, studioMode]);

  const flowRoot = useMemo(
    () =>
      buildRecursiveHwaFlow({
        appName,
        world,
        config,
        widgets,
        handlers,
        hwaStore,
      }),
    [appName, world, config, widgets, handlers, hwaStore]
  );

  const { trail: flowTrail, active: activeFlowNode } = useMemo(
    () => resolveFlowPath(flowRoot, flowPath),
    [flowRoot, flowPath]
  );

  const isInternalView = flowPath.length > 0;
  const displayWorld = useMemo(
    () =>
      isInternalView
        ? buildInternal5dWorldForNode(activeFlowNode, world.revision)
        : world,
    [isInternalView, activeFlowNode, world]
  );

  const physicalReport = useMemo(
    () => evaluatePhysicalResolution(displayWorld, config),
    [displayWorld, config]
  );
  const tautReport = useMemo(
    () => evaluateTautologicalResolution(displayWorld),
    [displayWorld]
  );

  const selectedBlockKey = selectedBlock
    ? holonCoordKey(selectedBlock.t, selectedBlock.x, selectedBlock.y, selectedBlock.z)
    : null;

  const selectedMatchedNode = useMemo(() => {
    if (!selectedBlock) return null;
    if (isInternalView) {
      return findInternalChildAtCoord(
        activeFlowNode,
        selectedBlock.t,
        selectedBlock.x,
        selectedBlock.y,
        selectedBlock.z
      );
    }
    const holonMeta = getHolonAt(
      world,
      selectedBlock.t,
      selectedBlock.x,
      selectedBlock.y,
      selectedBlock.z
    );
    return resolveFlowNodeForVoxel(flowRoot, selectedBlock, holonMeta)?.node ?? null;
  }, [selectedBlock, isInternalView, activeFlowNode, world, flowRoot]);

  const handleEnterBlockCoord = useCallback(
    (coord: SelectedBlockCoord) => {
      const holonMeta = !isInternalView
        ? getHolonAt(world, coord.t, coord.x, coord.y, coord.z)
        : undefined;
      const res = resolveBlockDoubleClick({
        coord,
        flowRoot,
        activeNode: activeFlowNode,
        activePathIds: flowTrail.map((n) => n.id),
        holon: holonMeta,
        isInternalView,
      });
      if (res.action === 'drill_in') {
        setFlowPath(res.pathIds.slice(1));
        if (res.node.epochT !== undefined) setActiveT(res.node.epochT);
        setSelectedBlock(null);
        setSelectedHolonCoord(null);
        setDockTab('block');
      } else {
        setExplodedBlock(coord);
      }
    },
    [isInternalView, world, flowRoot, activeFlowNode, flowTrail]
  );

  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      setIsResizing(true);
      const startX = e.clientX;
      const startWidth = inspectorWidth;

      const onMove = (ev: PointerEvent) => {
        const delta = startX - ev.clientX;
        setInspectorWidth(clampInspectorWidth(startWidth + delta, window.innerWidth));
      };
      const onUp = () => {
        setIsResizing(false);
        target.releasePointerCapture(e.pointerId);
        target.removeEventListener('pointermove', onMove);
        target.removeEventListener('pointerup', onUp);
        target.removeEventListener('pointercancel', onUp);
      };
      target.addEventListener('pointermove', onMove);
      target.addEventListener('pointerup', onUp);
      target.addEventListener('pointercancel', onUp);
    },
    [inspectorWidth]
  );

  const handleDrillFlowNode = useCallback(
    (nodeId: string) => {
      if (nodeId === activeFlowNode.id) return;
      const trailIdx = flowTrail.findIndex((n) => n.id === nodeId);
      if (trailIdx >= 0) {
        setFlowPath(flowTrail.slice(1, trailIdx + 1).map((n) => n.id));
        setSelectedBlock(null);
        const target = flowTrail[trailIdx];
        if (target?.epochT !== undefined) setActiveT(target.epochT);
        return;
      }
      const child = activeFlowNode.children.find((c) => c.id === nodeId);
      if (child) {
        setFlowPath((prev) => [...prev, child.id]);
        setSelectedBlock(null);
        if (child.epochT !== undefined) setActiveT(child.epochT);
      }
    },
    [activeFlowNode, flowTrail]
  );

  const selectedHolonKey = selectedHolonCoord
    ? holonCoordKey(selectedHolonCoord.t, selectedHolonCoord.x, selectedHolonCoord.y, selectedHolonCoord.z)
    : null;
  const selectedHolon = selectedHolonCoord
    ? getHolonAt(world, selectedHolonCoord.t, selectedHolonCoord.x, selectedHolonCoord.y, selectedHolonCoord.z) ?? null
    : null;

  const handleDropHolon = useCallback(
    (t: 0 | 1 | 2 | 3, x: number, y: number, z: number, item: HolonToolboxItem) => {
      const coordTag = `${t}:${x}:${y}:${z}`;
      const linkedWidget = item.linkedQtClass
        ? widgets.find((w) => w.qtClass === item.linkedQtClass)?.id
        : undefined;
      const meta = createHolonBlockMeta(item, coordTag, { linkedWidgetId: linkedWidget });
      const handler = buildHolonOnChangeHandler(meta, coordTag, linkedWidget);
      meta.linkedHandlerId = handler.id;
      onChangeWorld(setVoxelWithHolon(world, t, x, y, z, item.voxelBlockId, meta));
      const existing = handlers.find((h) => h.id === handler.id);
      if (existing) {
        onUpdateHandler(handler);
      } else {
        onAddHandler(handler);
      }
      setSelectedHolonCoord({ t, x, y, z });
      setToolboxOpen(true);
    },
    [handlers, onAddHandler, onChangeWorld, onUpdateHandler, widgets, world]
  );

  const handleTriggerHolonOnChange = useCallback(
    (
      coord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number },
      newValue: string,
      opts?: { morphShape?: HolonMorphShape; onChangeExpr?: string }
    ) => {
      const existingMeta = getHolonAt(world, coord.t, coord.x, coord.y, coord.z);
      if (!existingMeta) return;
      const coordTag = `${coord.t}:${coord.x}:${coord.y}:${coord.z}`;
      const nextMeta = evaluateHolonOnChange(existingMeta, newValue, {
        ...opts,
        coordTag,
      });
      onChangeWorld(updateHolonMeta(world, coord.t, coord.x, coord.y, coord.z, nextMeta));
      const updatedHandler = buildHolonOnChangeHandler(nextMeta, coordTag, nextMeta.linkedWidgetId);
      const found = handlers.find((h) => h.id === updatedHandler.id);
      if (found) onUpdateHandler(updatedHandler);
      else onAddHandler(updatedHandler);
    },
    [handlers, onAddHandler, onChangeWorld, onUpdateHandler, world]
  );

  const handleQuickPlaceHolon = useCallback(
    (item: HolonToolboxItem) => {
      for (let x = 0; x < 4; x += 1) {
        for (let z = 0; z < 4; z += 1) {
          if (getVoxel(world, activeT, x, 0, z) === 0) {
            handleDropHolon(activeT, x, 0, z, item);
            return;
          }
        }
      }
      handleDropHolon(activeT, 1, 1, 1, item);
    },
    [activeT, handleDropHolon, world]
  );

  const firstAtomSummary = useMemo(() => {
    const a = disk6nf.atoms[0];
    if (!a) return undefined;
    return `(${a.entityType}:${a.entityId} ${a.attr} ${String(a.value).slice(0, 8)})`;
  }, [disk6nf.atoms]);

  const handleForceMorphBlock = useCallback(
    (coord: SelectedBlockCoord, shape?: HolonMorphShape) => {
      if (isInternalView) return;
      const existing = getHolonAt(world, coord.t, coord.x, coord.y, coord.z);
      const linkedWidget =
        widgets.find(
          (w) =>
            (existing?.linkedWidgetId && w.id === existing.linkedWidgetId) ||
            (existing?.linkedPartId && w.partId === existing.linkedPartId) ||
            (existing?.linkedQtClass && w.qtClass === existing.linkedQtClass)
        ) ?? (coord.blockId === 2 ? widgets[0] : undefined);
      const linkedHandler =
        handlers.find((h) => existing?.linkedHandlerId && h.id === existing.linkedHandlerId) ??
        (coord.blockId === 3 ? handlers[0] : undefined);
      const meta = createForcedMorphMeta(world, coord.t, coord.x, coord.y, coord.z, coord.blockId, {
        appName,
        lispSnippet: lispCode.split('\n').find((l) => l.trim().length > 0) || '()',
        asmSnippet: asmCode.split('\n').find((l) => l.trim().length > 0) || 'LOADN',
        linkedWidget,
        linkedHandler,
        atomSummary: firstAtomSummary,
        shapeOverride: shape,
      });
      onChangeWorld(setVoxelWithHolon(world, coord.t, coord.x, coord.y, coord.z, coord.blockId, meta));
      setSelectedBlock(coord);
      setSelectedHolonCoord({ t: coord.t, x: coord.x, y: coord.y, z: coord.z });
    },
    [appName, asmCode, firstAtomSummary, handlers, isInternalView, lispCode, onChangeWorld, widgets, world]
  );

  const handleResetBlockMorph = useCallback(
    (coord: SelectedBlockCoord) => {
      if (isInternalView) return;
      onChangeWorld(clearBlockMorph(world, coord.t, coord.x, coord.y, coord.z));
      setSelectedHolonCoord(null);
    },
    [isInternalView, onChangeWorld, world]
  );

  const handleDuplicateBlockAbove = useCallback(
    (coord: SelectedBlockCoord) => {
      if (isInternalView || coord.y >= 3) return;
      const ny = coord.y + 1;
      const existing = getHolonAt(world, coord.t, coord.x, coord.y, coord.z);
      if (existing) {
        onChangeWorld(setVoxelWithHolon(world, coord.t, coord.x, ny, coord.z, coord.blockId, { ...existing }));
      } else {
        onChangeWorld(setVoxel(world, coord.t, coord.x, ny, coord.z, coord.blockId));
      }
      setSelectedBlock({ ...coord, y: ny });
    },
    [isInternalView, onChangeWorld, world]
  );

  const handleConvertBlockType = useCallback(
    (coord: SelectedBlockCoord, nextId: VoxelBlockId) => {
      if (isInternalView || nextId === 0) return;
      const existing = getHolonAt(world, coord.t, coord.x, coord.y, coord.z);
      if (existing) {
        const meta = createForcedMorphMeta(world, coord.t, coord.x, coord.y, coord.z, nextId, {
          appName,
          lispSnippet: lispCode.split('\n').find((l) => l.trim().length > 0) || '()',
          asmSnippet: asmCode.split('\n').find((l) => l.trim().length > 0) || 'LOADN',
          atomSummary: firstAtomSummary,
        });
        onChangeWorld(setVoxelWithHolon(world, coord.t, coord.x, coord.y, coord.z, nextId, meta));
      } else {
        onChangeWorld(setVoxel(world, coord.t, coord.x, coord.y, coord.z, nextId));
      }
      setSelectedBlock({ ...coord, blockId: nextId });
    },
    [appName, asmCode, firstAtomSummary, isInternalView, lispCode, onChangeWorld, world]
  );

  const handleTriggerBlockLogic = useCallback(
    (coord: SelectedBlockCoord) => {
      const existing = getHolonAt(world, coord.t, coord.x, coord.y, coord.z);
      if (existing) {
        const nextVal =
          existing.selfState.value === '1'
            ? '0'
            : existing.selfState.value === '0'
              ? '1'
              : `${existing.selfState.onChangeCount + 1}`;
        handleTriggerHolonOnChange(coord, nextVal);
        if (existing.linkedWidgetId) {
          onTriggerWidgetEvent(existing.linkedWidgetId, 'onClick');
        }
      } else if (coord.blockId === 2 && widgets[0]) {
        onTriggerWidgetEvent(widgets[0].id, 'onClick');
      } else {
        handleRunVm();
      }
    },
    [handleRunVm, handleTriggerHolonOnChange, onTriggerWidgetEvent, widgets, world]
  );

  const handleCopyBlockInfo = useCallback(
    (coord: SelectedBlockCoord) => {
      const sexpr = buildBlockSexprLines(coord.blockId, {
        epochT: coord.t,
        coordTag: `${coord.t}:${coord.x}:${coord.y}:${coord.z}`,
        lispSnippet: lispCode.split('\n').find((l) => l.trim().length > 0) || '()',
        asmSnippet: asmCode.split('\n').find((l) => l.trim().length > 0) || 'LOADN',
        atomSummary: firstAtomSummary,
      });
      const text = `(${coord.t},${coord.x},${coord.y},${coord.z}) ${sexpr.lines.join(' ')}`;
      navigator.clipboard?.writeText(text).catch(() => undefined);
    },
    [asmCode, firstAtomSummary, lispCode]
  );

  const stageStatuses = useMemo(
    () =>
      computeFlowStageStatuses({
        appName,
        world,
        widgets,
        handlers,
        lispCode,
        disk6nf,
        vmOk: !compiled.error && !vmState.error,
      }),
    [appName, world, widgets, handlers, lispCode, disk6nf, compiled.error, vmState.error]
  );

  const sensorCount = useMemo(
    () =>
      widgets.filter(
        (w) => Boolean(w.partId && getNativeBindingForPart(w.partId)?.hwKind === 'sensor')
      ).length,
    [widgets]
  );

  const blockCount = useMemo(() => {
    let n = 0;
    for (let i = 0; i < world.cells.length; i += 1) if (world.cells[i] > 0) n += 1;
    return n;
  }, [world]);

  const json6nfPreview = useMemo(
    () =>
      JSON.stringify(
        disk6nf.atoms.map((a) => ({
          entityType: a.entityType,
          entityId: a.entityId,
          attr: a.attr,
          value: a.value,
          valueType: a.valueType,
        })),
        null,
        2
      ),
    [disk6nf.atoms]
  );

  const handleRunAi = useCallback(
    async (mode: 'idea' | 'handler' | 'lisp_loop' | '6nf') => {
      const prompt = ideaInput.trim() || appName || 'ESP32 sensor node';
      setAiBusy(mode);
      setAiNotice(null);
      try {
        const res = await requestMc5dAiAssist(mode, prompt, {
          chip: config.chip,
          profile: config.profile,
          appName,
          widgets,
          currentLisp: lispCode,
          atomCount: disk6nf.atoms.length,
        });
        const data = res.data as Record<string, unknown>;
        if (mode === 'idea') {
          const bundle = normalizeAiAppBundle(data, config.profile);
          setFlowPath([]);
          onApplyAiApp(bundle);
          const snsCount = bundle.widgets.filter(
            (w) => Boolean(w.partId && getNativeBindingForPart(w.partId)?.hwKind === 'sensor')
          ).length;
          setAiNotice({
            ok: true,
            label: `${bundle.widgets.length} UI · ${snsCount} SNS · ${bundle.handlers.length} HDL`,
          });
          setCodeSubTab('lisp');
          setDockTab('fb1');
        } else if (mode === 'handler') {
          const h = normalizeAiSingleHandler(data, widgets);
          onAddHandler(h);
          setAiNotice({ ok: true, label: `HDL ${h.event}` });
          setDockTab('sim');
        } else if (mode === 'lisp_loop') {
          const code = typeof data.lispCode === 'string' ? data.lispCode.trim() : '';
          if (code) {
            onChangeLispCode(code);
            setCodeSubTab('lisp');
            setDockTab('code');
            setAiNotice({ ok: true, label: 'LISP updated' });
          } else {
            setAiNotice({ ok: false, label: 'Empty LISP' });
          }
        } else if (mode === '6nf') {
          const atoms = normalizeAiAtoms(data.atoms ?? data.atoms6nf ?? data);
          atoms.forEach((a) => onPutAtom(a));
          setCodeSubTab('6nf');
          setDockTab('code');
          setAiNotice({ ok: atoms.length > 0, label: `+${atoms.length} 6NF` });
        }
      } catch (err) {
        setAiNotice({ ok: false, label: err instanceof Error ? err.message : 'Network error' });
      } finally {
        setAiBusy(null);
      }
    },
    [
      appName,
      config.chip,
      config.profile,
      disk6nf.atoms.length,
      ideaInput,
      lispCode,
      onAddHandler,
      onApplyAiApp,
      onChangeLispCode,
      onPutAtom,
      widgets,
    ]
  );

  const handleInsert6nfSnippet = useCallback(
    (rawJson: string) => {
      try {
        const parsed = JSON.parse(rawJson) as {
          entityType?: string;
          entityId?: string;
          attr?: string;
          value?: string;
          valueType?: Datastore6nfValueType;
        };
        if (parsed.entityType && parsed.entityId && parsed.attr && parsed.value !== undefined) {
          onPutAtom({
            entityType: parsed.entityType,
            entityId: parsed.entityId,
            attr: parsed.attr,
            value: String(parsed.value),
            valueType: parsed.valueType ?? 'text',
          });
        }
      } catch {
        // ignore invalid json hint
      }
    },
    [onPutAtom]
  );

  const handleResetClean = () => {
    setFlowPath([]);
    setSelectedBlock(null);
    setIdeaInput('');
    setAiNotice(null);
    setStudioMode('idea');
    setDockTab('code');
    setCodeSubTab('lisp');
    onResetCleanProject();
  };

  const liveResultText = useMemo(() => {
    if (vmState.output.length > 0) return vmState.output.join(', ');
    if (vmState.cycles > 0 && !vmState.error) {
      return formatValue(vmState.regValues.R0, vmState.heap);
    }
    return '()';
  }, [vmState.cycles, vmState.error, vmState.heap, vmState.output, vmState.regValues.R0]);

  const vmStatusText = compiled.error
    ? compiled.error
    : vmState.error
      ? vmState.error.message
      : `OUT ${liveResultText} · ${vmState.cycles} cyc · ${vmState.heap.length} cells`;

  const openBlockPreviewModal = (blockId: VoxelBlockId) => {
    setExplodedBlock({ t: activeT, x: 0, y: 0, z: 0, blockId });
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-[#F5F7FB] text-slate-900 lg:h-screen lg:overflow-hidden dark:bg-[#080B12] dark:text-slate-100">
      {/* Shared Landing 5D->1D Tesseract Manifold Backdrop */}
      <ManifoldBackdrop5d theme={theme} />

      {/* Foreground Cockpit Shell */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {/* SLIM DESKTOP TOP BAR */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-2.5 py-1.5 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D121C]/85">
          <div className="flex min-w-0 items-center gap-2">
            <NerdyAppHeaderExpr
              appName={appName}
              onChangeAppName={onChangeAppName}
              onClickRoot={() => onNavigateSuite('landing')}
            />
            <select
              aria-label="ESP32 chip"
              value={config.chip}
              onChange={(e) => onChangeChip(e.target.value as Esp32ChipVariantId)}
              className="hidden rounded border border-slate-200 bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 focus:border-sky-500 focus:outline-none sm:block dark:border-slate-700 dark:bg-[#0B0F17] dark:text-sky-300"
            >
              {ESP32_CHIP_VARIANTS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.short}
                </option>
              ))}
            </select>
            <select
              aria-label="Display profile"
              value={config.profile}
              onChange={(e) => onChangeProfile(e.target.value as Esp32DisplayProfile)}
              className="hidden rounded border border-slate-200 bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 focus:border-sky-500 focus:outline-none xl:block dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
            >
              {ESP32_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.short}
                </option>
              ))}
            </select>
          </div>

          {/* 6-Stage Progression Rail */}
          <nav
            aria-label="Studio progression"
            className="hidden min-w-0 items-center gap-0.5 overflow-x-auto md:flex"
          >
            {FLOW_STAGES.map((stage, idx) => {
              const status = stageStatuses.find((s) => s.id === stage.id);
              const isDone = Boolean(status?.done);
              const active = dockTab === stage.dockTab && (stage.id !== 'empty' || idx === 0);
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => {
                    setDockTab(stage.dockTab);
                    setSelectedTool(stage.recommendedBlockId);
                    if (stage.id === 'test') handleSwitchMode('test');
                    if (stage.id === 'logic') setCodeSubTab('lisp');
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    active && studioMode === 'idea' && stage.id !== 'test'
                      ? 'bg-sky-500/15 text-sky-800 dark:text-sky-300'
                      : stage.id === 'test' && studioMode === 'test'
                        ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                        : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isDone ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                  <span>{stage.code}</span>
                  <span className="hidden text-[9.5px] font-normal opacity-80 2xl:inline">
                    {stage.label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Primary Controls: Idea <-> Test, New (), Panels, Publish ZIP, Theme */}
          <div className="flex shrink-0 items-center gap-1.5">
            <div
              role="group"
              aria-label="Workspace mode"
              className="flex items-center rounded-md border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                onClick={() => handleSwitchMode('idea')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  studioMode === 'idea'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Idea
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('test')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  studioMode === 'test'
                    ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Test
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetClean}
              title="Reset to clean () project"
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">New ()</span>
            </button>

            {fb0Frame && fb1Frame && liveSummary && (
              <button
                type="button"
                onClick={() => setFbModalOpen(true)}
                title="Quick /dev/fb* UI Validation Preview"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-300 bg-sky-50/90 px-2 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
              >
                <Monitor className="h-3 w-3" />
                <span className="hidden md:inline">/dev/fb*</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setPanelsOpen(true)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LayoutGrid className="h-3 w-3" />
              <span className="hidden sm:inline">Panels</span>
            </button>

            <button
              type="button"
              onClick={onDownloadZip}
              className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Download className="h-3 w-3" />
              <span className="hidden sm:inline">ZIP</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white/90 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        {/* Shared Studio 5D (TOOL) <-> Textbook & Teaching Lenses Bar */}
        <StudioScopeNavBar
          activeTab="studio"
          onSelectPrimary={(tab) => {
            if (tab !== 'studio') onOpenIdeTab(tab);
          }}
          onSelectSecondary={(tab) => onOpenIdeTab(tab)}
          onOpenTextbook={() => onNavigateSuite('book')}
        />

        {/* 3-ZONE RESIZABLE FULL-HEIGHT DESKTOP COCKPIT */}
        <main className="flex min-h-0 flex-1 flex-col gap-2 p-2 lg:flex-row lg:items-stretch lg:gap-0">
          {/* LEFT RAIL: AI Input + Select + Block Palette + Live Counts */}
          <aside className="flex min-h-0 shrink-0 flex-col gap-2 overflow-y-auto rounded-lg border border-slate-200/80 bg-white/82 p-2.5 backdrop-blur-md lg:mr-2 lg:w-[216px] dark:border-slate-800/80 dark:bg-[#0D121C]/82">
            {/* AI / Idea */}
            <section className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Idea · AI
                </span>
                {aiNotice && (
                  <span
                    className={`truncate font-mono text-[9.5px] font-semibold ${
                      aiNotice.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {aiNotice.label}
                  </span>
                )}
              </div>
              <textarea
                aria-label="App idea prompt"
                value={ideaInput}
                onChange={(e) => setIdeaInput(e.target.value)}
                rows={2}
                placeholder="Idea..."
                className="w-full resize-none rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { mode: 'idea', label: 'Build' },
                    { mode: 'handler', label: 'Handler' },
                    { mode: 'lisp_loop', label: 'Lisp' },
                    { mode: '6nf', label: '6NF' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.mode}
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={() => handleRunAi(btn.mode)}
                    className="inline-flex items-center justify-center gap-1 rounded border border-emerald-500/35 bg-emerald-50/90 px-1.5 py-1 text-[10.5px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                  >
                    {aiBusy === btn.mode ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    <span>{btn.label}</span>
                  </button>
                ))}
              </div>
            </section>

            <hr className="border-slate-200/80 dark:border-slate-800/80" />

            {/* Block = () / HWA Palette + First-Class SELECT Tool */}
            <section className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Block = () / HWA
                </span>
                <span className="font-mono text-[9.5px] text-slate-400">0, 1–7</span>
              </div>

              <button
                type="button"
                aria-pressed={interactionMode === 'select'}
                onClick={() => {
                  setInteractionMode('select');
                  setActiveHolonBrush(null);
                }}
                className={`flex items-center gap-1.5 rounded border px-1.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                  interactionMode === 'select'
                    ? 'border-sky-500 bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                    : 'border-slate-200/70 bg-white/80 text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0B0F17]/70 dark:text-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <MousePointer2 className="h-3.5 w-3.5 shrink-0" />
                <span>Select</span>
                <span className="ml-auto font-mono text-[9.5px] opacity-70">S / 0</span>
              </button>

              <div className="flex flex-col gap-1">
                {VOXEL_PALETTE.map((meta, idx) => {
                  const active = interactionMode === 'build' && selectedTool === meta.id;
                  const cls = meta.id > 0 ? classifyVoxelBlock(meta.id) : null;
                  return (
                    <div
                      key={meta.id}
                      className={`flex items-center gap-1 rounded border px-1.5 py-1 transition-colors ${
                        active
                          ? 'border-sky-500 bg-sky-50/90 dark:bg-sky-500/15'
                          : 'border-slate-200/70 bg-white/70 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0B0F17]/70 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTool(meta.id);
                          setInteractionMode('build');
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-xs border border-black/15"
                          style={{ backgroundColor: meta.colorHex }}
                        />
                        <span className="truncate font-mono text-[10.5px] font-semibold text-slate-900 dark:text-slate-100">
                          {meta.short}
                        </span>
                        <span className="ml-auto font-mono text-[9.5px] text-slate-400">
                          {idx + 1}
                        </span>
                      </button>
                      {cls && (() => {
                        const match = resolveFlowNodeForVoxel(flowRoot, {
                          t: activeT,
                          x: 0,
                          y: 0,
                          z: 0,
                          blockId: meta.id,
                        });
                        const hasChildren = Boolean(match && match.node.children.length > 0);
                        return (
                          <div className="flex items-center gap-0.5">
                            {hasChildren && match && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFlowPath(match.pathIds.slice(1));
                                  if (match.node.epochT !== undefined) setActiveT(match.node.epochT);
                                  setDockTab('flow');
                                }}
                                aria-label={`Explode into ${meta.short} children`}
                                title={`Explode into ${match.node.shortLabel} (${match.node.children.length} children)`}
                                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-500/20"
                              >
                                <Expand className="h-3 w-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openBlockPreviewModal(meta.id)}
                              aria-label={`Open ${meta.short} modal`}
                              title={`Inspect ${meta.short} internals`}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white"
                            >
                              <Maximize2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            </section>

            <hr className="border-slate-200/80 dark:border-slate-800/80" />

            {/* Live Compact Counts */}
            <section className="grid grid-cols-2 gap-1 font-mono text-[10px]">
              <div className="rounded border border-slate-200/70 bg-white/60 px-2 py-1 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                <div className="text-[9px] text-slate-400">Blocks</div>
                <div className="font-bold tabular-nums">{blockCount}</div>
              </div>
              <div className="rounded border border-slate-200/70 bg-white/60 px-2 py-1 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                <div className="text-[9px] text-slate-400">Qt&lt;T&gt;</div>
                <div className="font-bold tabular-nums">{widgets.length}</div>
              </div>
              <div className="rounded border border-slate-200/70 bg-white/60 px-2 py-1 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                <div className="text-[9px] text-slate-400">Sensors</div>
                <div className="font-bold tabular-nums">{sensorCount}</div>
              </div>
              <div className="rounded border border-slate-200/70 bg-white/60 px-2 py-1 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                <div className="text-[9px] text-slate-400">Handlers</div>
                <div className="font-bold tabular-nums">{handlers.length}</div>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded border border-slate-200/70 bg-white/60 px-2 py-1 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                <span className="text-[9px] text-slate-400">6NF Atoms</span>
                <span className="font-bold tabular-nums">{disk6nf.atoms.length}</span>
              </div>
            </section>
          </aside>

          {/* CENTER HERO: WYSIWYG Minecraft 5D Stage */}
          <section className="relative flex min-h-[380px] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200/80 bg-white/40 backdrop-blur-xs lg:min-h-0 dark:border-slate-800/80 dark:bg-[#0A0E17]/40">
            <VoxelMinecraftStage
              world={displayWorld}
              activeT={activeT}
              viewMode={viewMode}
              selectedTool={selectedTool}
              interactionMode={interactionMode}
              showGhosts={true}
              showOverlays={showOverlays}
              showTubes={showTubes}
              showAllLabels={showAllLabels}
              theme={theme}
              physicalReport={physicalReport}
              tautReport={tautReport}
              epocPlanet={isInternalView ? undefined : epocPlanet}
              activeFlowNode={activeFlowNode}
              flowTrail={flowTrail}
              selectedHolonKey={selectedHolonKey}
              selectedBlockKey={selectedBlockKey}
              activeHolonBrush={activeHolonBrush}
              widgets={widgets}
              liveUiLabel={isInternalView ? activeFlowNode.shortLabel : appName}
              liveUiValue={isInternalView ? `${activeFlowNode.children.length} sub` : displayValue}
              liveLispSnippet={activeFlowNode.lispLines[0] || lispCode.split('\n')[0] || '()'}
              liveAsmSnippet={activeFlowNode.asmLines[0] || asmCode.split('\n')[0] || 'LOADN'}
              onPlaceVoxel={(t, x, y, z, id) => {
                if (isInternalView) return;
                onChangeWorld(setVoxel(world, t, x, y, z, id));
              }}
              onBreakVoxel={(t, x, y, z) => {
                if (isInternalView) return;
                onChangeWorld(setVoxel(world, t, x, y, z, 0));
              }}
              onSelectEpoch={(t) => setActiveT(t)}
              onDrillFlowNode={handleDrillFlowNode}
              onSelectBlock={(coord) => {
                setSelectedBlock(coord);
                if (coord) setDockTab('block');
              }}
              onDoubleClickBlock={handleEnterBlockCoord}
              onContextMenuBlock={(coord, clientX, clientY) => {
                if (isInternalView) return;
                setSelectedBlock(coord);
                setCtxMenu({ coord, clientX, clientY });
              }}
              onExplodeBlock={(coord) => setExplodedBlock(coord)}
              onDropHolon={(t, x, y, z, item) => {
                if (isInternalView) return;
                handleDropHolon(t, x, y, z, item);
              }}
              onSelectHolon={(coord) => {
                setSelectedHolonCoord(coord);
                if (coord) setToolboxOpen(true);
              }}
            />

            <HolonToolboxDrawer
              open={toolboxOpen}
              onClose={() => setToolboxOpen(false)}
              activeBrush={activeHolonBrush}
              onSelectBrush={(item) => {
                setActiveHolonBrush(item);
                if (item) {
                  // Arming a toolbox holon must enter build mode or clicks never place.
                  setSelectedTool(item.voxelBlockId);
                  setInteractionMode('build');
                }
              }}
              selectedCoord={selectedHolonCoord}
              selectedHolon={selectedHolon}
              onTriggerOnChange={handleTriggerHolonOnChange}
              onQuickPlace={(item) => {
                setActiveHolonBrush(item);
                setSelectedTool(item.voxelBlockId);
                setInteractionMode('build');
                handleQuickPlaceHolon(item);
              }}
            />

            {/* self := student — whole-app witness */}
            <div className="pointer-events-auto absolute inset-x-2 bottom-2 z-20">
              <StudentSelfBadge
                state={studentSelf}
                onSeal={() => onStudentAcceptStar(studentSelf.lastEmit, studentSelf.lastCarrier ?? 'studio')}
                onReject={() => onStudentRejectStar()}
              />
            </div>

            {/* Minimal Floating Stage HUD (solid/rgba — no backdrop-blur over WebGL) */}
            <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-center justify-between gap-1.5">
              <div className="pointer-events-auto flex items-center gap-0.5 rounded-md border border-slate-200/80 bg-white/95 p-0.5 dark:border-slate-700/80 dark:bg-[#0D121C]/95">
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('select');
                    setActiveHolonBrush(null);
                  }}
                  title="Select mode (S / 0) — click blocks without placing"
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    interactionMode === 'select'
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <MousePointer2 className="h-3 w-3" />
                  <span className="hidden sm:inline">Select</span>
                </button>
                <span className="mx-0.5 h-3.5 w-px bg-slate-200 dark:bg-slate-700" />
                {([0, 1, 2, 3] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setActiveT(t)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      activeT === t
                        ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    t={t}
                  </button>
                ))}
              </div>

              {epocPlanet && epocPlanet.specialists.length > 1 && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-md border border-slate-200/80 bg-white/95 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700/80 dark:bg-[#0D121C]/95">
                  <span className="text-[9px] font-bold uppercase text-slate-500 dark:text-slate-400">Rails</span>
                  {epocPlanet.specialists.map((sp) => {
                    const col = sp.enabled ? getSpecialistColor(sp.threadSlot) : '#64748B';
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        disabled={!onChangePlanet}
                        onClick={() =>
                          onChangePlanet?.(
                            updateEpocSpecialist(epocPlanet, sp.id, { enabled: !sp.enabled }, config)
                          )
                        }
                        title={`${sp.name} (slot ${sp.threadSlot}, core ${sp.core}) — click to bind/unbind rail`}
                        className="rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition-opacity"
                        style={{
                          borderColor: col,
                          color: sp.enabled ? col : undefined,
                          opacity: sp.enabled ? 1 : 0.45,
                        }}
                      >
                        s{sp.threadSlot}:{sp.name.slice(0, 6)}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pointer-events-auto flex items-center gap-1 rounded-md border border-slate-200/80 bg-white/95 p-0.5 dark:border-slate-700/80 dark:bg-[#0D121C]/95">
                {(
                  [
                    { id: 'edit3dt', label: '3D+t' },
                    { id: 'strata4d', label: '4D' },
                    { id: 'fold5d', label: '5D' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      viewMode === m.id
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowTubes((v) => !v)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    showTubes
                      ? 'bg-sky-500/20 text-sky-800 dark:text-sky-300'
                      : 'text-slate-500 hover:bg-slate-200/70 dark:text-slate-400'
                  }`}
                >
                  Tubes
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllLabels((v) => !v)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    showAllLabels
                      ? 'bg-violet-500/20 text-violet-800 dark:text-violet-300'
                      : 'text-slate-500 hover:bg-slate-200/70 dark:text-slate-400'
                  }`}
                  title="Toggle hover-only floating tooltips vs all-on labels"
                >
                  {showAllLabels ? 'Labels: All' : 'Labels: Hover'}
                </button>
                <button
                  type="button"
                  onClick={() => setToolboxOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    toolboxOpen
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-300'
                  }`}
                  title="Open drag-and-drop sensor, Qt<T> & Lisp holon toolbox"
                >
                  <Wrench className="h-3 w-3" />
                  <span>Toolbox</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowOverlays((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    showOverlays
                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                      : 'text-slate-500 hover:bg-slate-200/70 dark:text-slate-400'
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>Proofs</span>
                </button>
              </div>
            </div>

            {/* Minimal Bottom Breadcrumb Chip with Explode / Up controls */}
            <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex max-w-[76%] items-center gap-1">
                {flowTrail.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = flowPath.slice(0, -1);
                      setFlowPath(next);
                      const parent = resolveFlowPath(flowRoot, next).active;
                      if (parent.epochT !== undefined) setActiveT(parent.epochT);
                    }}
                    title="Ascend to parent block"
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-slate-200/80 bg-white/95 px-2 py-1 font-mono text-[10px] font-semibold text-slate-800 hover:border-sky-500 dark:border-slate-700/80 dark:bg-[#0D121C]/95 dark:text-slate-200"
                  >
                    <ArrowUp className="h-3 w-3" />
                    <span>Up</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDockTab('flow')}
                  className="inline-flex min-w-0 items-center gap-1 truncate rounded-md border border-slate-200/80 bg-white/95 px-2 py-1 font-mono text-[10px] font-semibold text-slate-800 hover:border-sky-500 dark:border-slate-700/80 dark:bg-[#0D121C]/95 dark:text-slate-200"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: activeFlowNode.accentHex }} />
                  <span className="truncate">
                    {flowTrail.map((n) => n.shortLabel).join(' › ')}
                  </span>
                </button>
                {activeFlowNode.children.some((c) => !c.isTerminalOrigin) && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstChild = activeFlowNode.children.find((c) => !c.isTerminalOrigin);
                      if (firstChild) {
                        handleDrillFlowNode(firstChild.id);
                        setDockTab('flow');
                      }
                    }}
                    title={`Explode into ${activeFlowNode.shortLabel} children`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-400/70 bg-emerald-50/95 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/50 dark:bg-emerald-950/90 dark:text-emerald-200"
                  >
                    <Expand className="h-3 w-3" />
                    <span>Explode ({activeFlowNode.children.filter((c) => !c.isTerminalOrigin).length})</span>
                  </button>
                )}
              </div>
              <span className="rounded-md border border-slate-200/80 bg-white/95 px-2 py-1 font-mono text-[10px] font-semibold text-slate-700 dark:border-slate-700/80 dark:bg-[#0D121C]/95 dark:text-slate-300">
                {physicalReport.status === 'PASS' && tautReport.status === 'TAUT'
                  ? '5D OK'
                  : `${physicalReport.floatingCoords.length}↑ ${tautReport.conflictPairs.length}◇`}
              </span>
            </div>
          </section>

          {/* DRAGGABLE RESIZE HANDLE (Desktop) */}
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize right inspector panel"
            aria-valuemin={INSPECTOR_MIN_WIDTH}
            aria-valuemax={INSPECTOR_MAX_WIDTH}
            aria-valuenow={inspectorWidth}
            title="Drag to resize · Double-click to reset width"
            onPointerDown={handleResizePointerDown}
            onDoubleClick={() => setInspectorWidth(INSPECTOR_DEFAULT_WIDTH)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setInspectorWidth((w) => clampInspectorWidth(w + 20, window.innerWidth));
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setInspectorWidth((w) => clampInspectorWidth(w - 20, window.innerWidth));
              }
            }}
            className={`group hidden w-2.5 shrink-0 cursor-col-resize items-center justify-center lg:flex ${
              isResizing ? 'bg-sky-500/20' : 'hover:bg-sky-500/10'
            }`}
          >
            <span
              className={`h-10 w-1 rounded-full transition-colors ${
                isResizing
                  ? 'bg-sky-500'
                  : 'bg-slate-300/80 group-hover:bg-sky-500 dark:bg-slate-700'
              }`}
            />
          </div>

          {/* RIGHT RESIZABLE FULL-HEIGHT TABBED INSPECTOR DOCK */}
          <aside
            style={{ width: undefined }}
            className="flex min-h-[380px] w-full shrink-0 flex-col overflow-hidden rounded-lg border border-slate-200/80 bg-white/85 backdrop-blur-md lg:h-full lg:min-h-0 lg:w-[var(--studio-inspector-w)] dark:border-slate-800/80 dark:bg-[#0D121C]/85"
            ref={(el) => {
              if (el) el.style.setProperty('--studio-inspector-w', `${inspectorWidth}px`);
            }}
          >
            <div
              role="tablist"
              aria-label="Inspector dock"
              className="grid shrink-0 grid-cols-5 border-b border-slate-200/80 bg-slate-50/80 dark:border-slate-800/80 dark:bg-[#0B0F17]/80"
            >
              {(
                [
                  { id: 'block', label: 'Block' },
                  { id: 'code', label: 'Code' },
                  { id: 'fb1', label: 'fb1' },
                  { id: 'sim', label: 'Sim' },
                  { id: 'flow', label: 'Flow' },
                ] as const
              ).map((t) => {
                const active = dockTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDockTab(t.id)}
                    className={`border-b-2 py-1.5 font-mono text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'border-sky-600 bg-white text-sky-700 dark:border-sky-400 dark:bg-[#0D121C] dark:text-sky-300'
                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2.5">
              {dockTab === 'block' && (
                <StudioBlockInspectorTab
                  world={displayWorld}
                  rootWorld={world}
                  activeT={activeT}
                  isInternalView={isInternalView}
                  activeFlowNode={activeFlowNode}
                  selectedBlock={selectedBlock}
                  matchedNode={selectedMatchedNode}
                  widgets={widgets}
                  handlers={handlers}
                  physicalReport={physicalReport}
                  tautReport={tautReport}
                  onSelectEpoch={(t) => setActiveT(t)}
                  onEnterBlock={handleEnterBlockCoord}
                  onOpenModal={(coord) => setExplodedBlock(coord)}
                  onDeleteBlock={(coord) => {
                    onChangeWorld(setVoxel(world, coord.t, coord.x, coord.y, coord.z, 0));
                    setSelectedBlock(null);
                    setSelectedHolonCoord(null);
                  }}
                  onTriggerHolonOnChange={handleTriggerHolonOnChange}
                  onApplySupport={() => onChangeWorld(applyPhysicalSupport(world, config))}
                  onApplySeal={() => onChangeWorld(applyTautologySeal(world))}
                  onAscendFloor={() => {
                    const next = flowPath.slice(0, -1);
                    setFlowPath(next);
                    setSelectedBlock(null);
                    const parent = resolveFlowPath(flowRoot, next).active;
                    if (parent.epochT !== undefined) setActiveT(parent.epochT);
                  }}
                  onSwitchToSelectMode={() => {
                    setInteractionMode('select');
                    setActiveHolonBrush(null);
                  }}
                  onForceMorph={handleForceMorphBlock}
                  onResetMorph={handleResetBlockMorph}
                />
              )}

              {dockTab === 'code' && (
                <StudioMc5dCodeDeck
                  subTab={codeSubTab}
                  onChangeSubTab={setCodeSubTab}
                  world={world}
                  config={config}
                  hwaStore={hwaStore}
                  activeT={activeT}
                  theme={theme}
                  lispCode={lispCode}
                  json6nfPreview={json6nfPreview}
                  compiledAsm={compiled.asm || asmCode}
                  vmStatusText={vmStatusText}
                  vmHasError={Boolean(compiled.error || vmState.error)}
                  onChangeLispCode={onChangeLispCode}
                  onChangeWorld={onChangeWorld}
                  onSelectEpoch={(t) => setActiveT(t)}
                  onRunNow={handleRunVm}
                  onAiSuggest={() => handleRunAi(codeSubTab === '6nf' ? '6nf' : 'lisp_loop')}
                  onInsertAtom={handleInsert6nfSnippet}
                  onSyncToQuadbit={onSyncToQuadbit}
                  onCommitHwaHolon={onCommitHwaHolon}
                  onReverseEngineerCpp={onReverseEngineerCpp}
                  intellisenseSymbols={cppIntellisenseSymbols}
                />
              )}

              {dockTab === 'fb1' && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      http://fb1 · {widgets.length} Qt&lt;T&gt;
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenIdeTab('wysiwyg')}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-sky-700 hover:bg-sky-50 dark:border-slate-700 dark:text-sky-300 dark:hover:bg-sky-500/10"
                    >
                      <span>Qt&lt;T&gt;</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </button>
                  </div>
                  <div className="flex justify-center rounded-md border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#0B0F17]/70">
                    <QtAppSurface
                      config={config}
                      appName={appName}
                      widgets={widgets}
                      handlers={handlers}
                      fsmStateId={fsmStateId}
                      displayValue={displayValue}
                      lastTrace={lastTrace}
                      onCalcDigit={onCalcDigit}
                      onCalcOp={onCalcOp}
                      onCalcClear={onCalcClear}
                      onCalcNeg={onCalcNeg}
                      onCalcEquals={onCalcEquals}
                      onCustomLispEval={onCustomLispEval}
                      onUpdateWidgetValue={onUpdateWidgetValue}
                      onTriggerWidgetEvent={onTriggerWidgetEvent}
                      onSimulateVirtualStep={onSimulateVirtualStep}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => openBlockPreviewModal(2)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      Add Qt / Sensor
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenIdeTab('http')}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      HTTP Server
                    </button>
                  </div>
                </div>
              )}

              {dockTab === 'sim' && (
                <div className="flex flex-col gap-2">
                  {/* Inline Debugger Controls */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleRunVm}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <Play className="h-3 w-3" />
                      <span>Run</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStepVm}
                      className="inline-flex items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      <StepForward className="h-3 w-3" />
                      <span>Step</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetVm}
                      aria-label="Reset VM"
                      className="inline-flex items-center justify-center rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  </div>

                  {/* VM Telemetry Grid */}
                  <div className="grid grid-cols-3 gap-1 font-mono text-[10px]">
                    <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                      <div className="text-[9px] text-slate-400">Cycles</div>
                      <div className="font-bold tabular-nums">{vmState.cycles}</div>
                    </div>
                    <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                      <div className="text-[9px] text-slate-400">Heap</div>
                      <div className="font-bold tabular-nums">{vmState.heap.length}</div>
                    </div>
                    <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                      <div className="text-[9px] text-slate-400">FSM</div>
                      <div className="truncate font-bold text-sky-700 dark:text-sky-300">{fsmStateId}</div>
                    </div>
                  </div>

                  {/* VM Output */}
                  <div className="rounded border border-slate-200 bg-white p-2 font-mono text-[11px] dark:border-slate-800 dark:bg-[#0B0F17]">
                    <div className="mb-1 flex items-center justify-between text-[9.5px] font-semibold uppercase text-slate-400">
                      <span>Output</span>
                      <span>{vmState.flags.halted ? 'HALT' : 'LIVE'}</span>
                    </div>
                    <div className="max-h-20 overflow-y-auto text-emerald-700 dark:text-emerald-300">
                      {compiled.error
                        ? compiled.error
                        : vmState.error
                          ? vmState.error.message
                          : vmState.output.length > 0
                            ? vmState.output.join('\n')
                            : liveResultText}
                    </div>
                  </div>

                  {/* Handler Fire Log */}
                  <div className="rounded border border-slate-200 bg-white p-2 font-mono text-[10px] dark:border-slate-800 dark:bg-[#0B0F17]">
                    <div className="mb-1 flex items-center justify-between text-[9.5px] font-semibold uppercase text-slate-400">
                      <span>Trace</span>
                      <button
                        type="button"
                        onClick={onResetFsm}
                        className="text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Reset FSM
                      </button>
                    </div>
                    <div className="flex max-h-28 flex-col gap-1 overflow-y-auto text-slate-600 dark:text-slate-300">
                      {fireLog.length === 0 ? (
                        <span className="text-slate-400">()</span>
                      ) : (
                        fireLog.slice(0, 6).map((line, i) => (
                          <div key={i} className="truncate border-b border-slate-100 pb-0.5 last:border-0 dark:border-slate-800/70">
                            {line}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Inline Publish Package */}
                  <div className="mt-auto flex flex-col gap-1.5 rounded border border-sky-500/30 bg-sky-50/70 p-2 dark:bg-sky-500/10">
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-semibold text-sky-900 dark:text-sky-200">
                        {flashFileCount} files
                      </span>
                      <span className="text-sky-700/80 dark:text-sky-300/80">
                        {checksumHex.slice(0, 10)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onDownloadZip}
                      className="inline-flex items-center justify-center gap-1.5 rounded bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Publish Flash ZIP</span>
                    </button>
                  </div>
                </div>
              )}

              {dockTab === 'flow' && (
                <div className="flex flex-col gap-2">
                  {/* Breadcrumb */}
                  <div className="flex flex-wrap items-center gap-1">
                    {flowTrail.map((node, idx) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => handleDrillFlowNode(node.id)}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          idx === flowTrail.length - 1
                            ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                            : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300'
                        }`}
                      >
                        {node.shortLabel}
                      </button>
                    ))}
                  </div>

                  {/* Step Up / Root */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={flowPath.length === 0}
                      onClick={() => setFlowPath((p) => p.slice(0, -1))}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      <ArrowUp className="h-3 w-3" />
                      <span>Up</span>
                    </button>
                    <button
                      type="button"
                      disabled={flowPath.length === 0}
                      onClick={() => setFlowPath([])}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      Root
                    </button>
                    <span className="ml-auto font-mono text-[9.5px] font-semibold text-slate-400">
                      {activeFlowNode.badge}
                    </span>
                  </div>

                  {/* Children */}
                  {activeFlowNode.children.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {activeFlowNode.children.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => handleDrillFlowNode(child.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-800 hover:border-sky-500 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                        >
                          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: child.accentHex }} />
                          <span>{child.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Active Node Lisp / ASM */}
                  <div className="grid gap-1.5 font-mono text-[10px]">
                    <pre className="max-h-24 overflow-auto rounded border border-slate-200 bg-white p-1.5 text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
                      {activeFlowNode.lispLines.join('\n')}
                    </pre>
                    <pre className="max-h-24 overflow-auto rounded border border-slate-200 bg-white p-1.5 text-sky-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-sky-300">
                      {activeFlowNode.asmLines.join('\n')}
                    </pre>
                  </div>

                  {/* Quick Modal Actions */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => openBlockPreviewModal(2)}
                      className="inline-flex items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      <Layers className="h-3 w-3" />
                      <span>Qt / Sensor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openBlockPreviewModal(5)}
                      className="inline-flex items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    >
                      <Database className="h-3 w-3" />
                      <span>6NF Modal</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </main>
      </div>

      {/* Right-Click Block Context Menu */}
      {ctxMenu && (() => {
        const holonMeta = getHolonAt(
          world,
          ctxMenu.coord.t,
          ctxMenu.coord.x,
          ctxMenu.coord.y,
          ctxMenu.coord.z
        );
        const match = resolveFlowNodeForVoxel(flowRoot, ctxMenu.coord, holonMeta);
        const subBlocks = match
          ? match.node.children.filter((c) => !c.isTerminalOrigin)
          : [];
        const cls = classifyVoxelBlock(ctxMenu.coord.blockId);
        return (
          <BlockContextMenu
            coord={ctxMenu.coord}
            clientX={ctxMenu.clientX}
            clientY={ctxMenu.clientY}
            holonMeta={holonMeta}
            subBlockCount={subBlocks.length}
            canDuplicateAbove={
              !isInternalView &&
              ctxMenu.coord.y < 3 &&
              getVoxel(world, ctxMenu.coord.t, ctxMenu.coord.x, ctxMenu.coord.y + 1, ctxMenu.coord.z) === 0
            }
            onClose={() => setCtxMenu(null)}
            onSelect={() => {
              setSelectedBlock(ctxMenu.coord);
              setDockTab('block');
            }}
            onEnterFloor={subBlocks.length > 0 ? () => handleEnterBlockCoord(ctxMenu.coord) : undefined}
            onOpenModal={() => setExplodedBlock(ctxMenu.coord)}
            onOpenFullRoom={
              cls.linkedIdeTab !== 'voxel' ? () => onOpenIdeTab(cls.linkedIdeTab) : undefined
            }
            onForceMorph={(shape) => handleForceMorphBlock(ctxMenu.coord, shape)}
            onResetMorph={() => handleResetBlockMorph(ctxMenu.coord)}
            onTriggerLogic={() => handleTriggerBlockLogic(ctxMenu.coord)}
            onApplyGroundSupport={() => onChangeWorld(applyPhysicalSupport(world, config))}
            onApplyTautSeal={() => onChangeWorld(applyTautologySeal(world))}
            onDuplicateAbove={() => handleDuplicateBlockAbove(ctxMenu.coord)}
            onConvertType={(nextId) => handleConvertBlockType(ctxMenu.coord, nextId)}
            onCopyInfo={() => handleCopyBlockInfo(ctxMenu.coord)}
            onDelete={() => {
              onChangeWorld(
                setVoxel(world, ctxMenu.coord.t, ctxMenu.coord.x, ctxMenu.coord.y, ctxMenu.coord.z, 0)
              );
              setSelectedBlock(null);
              setSelectedHolonCoord(null);
            }}
          />
        );
      })()}

      {/* Block Internals Exploded Modal */}
      {explodedBlock && (() => {
        const holonMeta = getHolonAt(world, explodedBlock.t, explodedBlock.x, explodedBlock.y, explodedBlock.z);
        const match = resolveFlowNodeForVoxel(flowRoot, explodedBlock, holonMeta);
        const modalWidget =
          widgets.find(
            (w) =>
              (holonMeta?.linkedWidgetId && w.id === holonMeta.linkedWidgetId) ||
              (holonMeta?.linkedPartId && w.partId === holonMeta.linkedPartId) ||
              (holonMeta?.linkedQtClass && w.qtClass === holonMeta.linkedQtClass)
          ) ?? (explodedBlock.blockId === 2 ? widgets[0] : undefined);
        return (
          <BlockInternalsModal
            exploded={explodedBlock}
            appName={appName}
            config={config}
            world={world}
            widgets={widgets}
            handlers={handlers}
            hwaStore={hwaStore}
            disk6nf={disk6nf}
            lispCode={lispCode}
            asmCode={asmCode}
            liveWidget={modalWidget}
            atomSummary={firstAtomSummary}
            onForceMorph={!isInternalView ? (shape) => handleForceMorphBlock(explodedBlock, shape) : undefined}
            onResetMorph={!isInternalView ? () => handleResetBlockMorph(explodedBlock) : undefined}
            onPulseButton={() => handleTriggerBlockLogic(explodedBlock)}
            childCount={match?.node.children.length ?? 0}
            explodeLabel={match ? `Explode → ${match.node.shortLabel} (${match.node.children.length})` : undefined}
            onExplodeChildren={
              match
                ? () => {
                    setFlowPath(match.pathIds.slice(1));
                    if (match.node.epochT !== undefined) setActiveT(match.node.epochT);
                    setDockTab('flow');
                  }
                : undefined
            }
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
            onOpenIdeTab={(tab) => {
              setExplodedBlock(null);
              onOpenIdeTab(tab);
            }}
          />
        );
      })()}

      {/* Quick /dev/fb* UI Validation Modal */}
      {fbModalOpen && fb0Frame && fb1Frame && liveSummary && (
        <DevFbPreviewModal
          config={config}
          fb0Frame={fb0Frame}
          fb1Frame={fb1Frame}
          widgets={widgets}
          bindTarget={fbBindTarget ?? 'fb1'}
          onChangeBindTarget={(next) => onChangeBindTarget?.(next)}
          summary={liveSummary}
          displayValue={displayValue}
          onStepEpoch={() => onStepEpoch?.()}
          onClose={() => setFbModalOpen(false)}
          onJumpToTab={(t) => onOpenIdeTab(t)}
        />
      )}

      {/* Desktop Panels Modal Launcher (access entire ESP32 IDE + Suite) */}
      {panelsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="IDE Panels"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setPanelsOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-[#0E131D]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
              <div>
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                  Teachings &amp; Lenses on Studio 5D (TOOL)
                </span>
                <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  Grouped by classic systems programming taxonomy — start with the Textbook
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanelsOpen(false)}
                aria-label="Close panels dialog"
                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[62vh] space-y-3 overflow-y-auto pr-1">
              {IDE_PANEL_GROUPS.map((group) => (
                <section key={group.id}>
                  <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                      {group.title}
                    </h3>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      {group.subtitle}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setPanelsOpen(false);
                            onOpenIdeTab(item.id);
                          }}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-sky-500 hover:bg-sky-50 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:border-sky-500/60 dark:hover:bg-sky-500/10"
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
              {fb0Frame && fb1Frame && liveSummary && (
                <button
                  type="button"
                  onClick={() => {
                    setPanelsOpen(false);
                    setFbModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/50 dark:bg-sky-500/15 dark:text-sky-200"
                >
                  <Monitor className="h-3 w-3" />
                  <span>/dev/fb* Modal</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPanelsOpen(false);
                  onOpenProjectsModal();
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                <FolderOpen className="h-3 w-3" />
                <span>Projects</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelsOpen(false);
                  onOpenSerialModal();
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                <Terminal className="h-3 w-3" />
                <span>Serial</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelsOpen(false);
                  onNavigateSuite('book');
                }}
                className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/50 dark:bg-emerald-500/15 dark:text-emerald-200"
              >
                <BookOpen className="h-3 w-3" />
                <span>Textbook</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelsOpen(false);
                  onNavigateSuite('workbench');
                }}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                Workbench
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelsOpen(false);
                  onNavigateSuite('lab');
                }}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                Lab
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelsOpen(false);
                  onNavigateSuite('fb0');
                }}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                fb0
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
