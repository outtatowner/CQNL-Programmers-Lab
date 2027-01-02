import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftToLine,
  ArrowRightFromLine,
  ArrowUp,
  BookOpen,
  BookOpenCheck,
  Box,
  Bug,
  ChevronDown,
  ChevronRight,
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
  MessageSquareText,
  Monitor,
  Moon,
  MousePointer2,
  PenTool,
  Play,
  Radio,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  StepForward,
  Sun,
  Terminal,
  Usb,
  Users,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import {
  ESP32_BOARD_MODULES,
  ESP32_CHIP_VARIANTS,
  ESP32_PROFILES,
  type Esp32BoardConfig,
  type Esp32BoardModuleId,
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
import { OllamaModelConfig } from './OllamaModelConfig';
import { HeaderFileMenu } from './HeaderFileMenu';
import { StudioScopeNavBar } from './StudioScopeNavBar';
import { compileLispToAsm, formatValue } from '../engine/lisp';
import type { QtLispHandler, HandlerEventType } from '../engine/lisp_handlers';
import type { PipelineDebugLogEntry } from '../engine/pipeline_debug_log';
import type { SpecialistHandoff } from '../engine/specialist_bus';
import {
  DEFAULT_PIPELINE_STEPS,
  DEFAULT_STAGE_STEPS,
  deriveStageStepsFromPipeline,
  fetchOllamaHealth,
  getStudioTeamById,
  getTeamDisplayLabel,
  loadOllamaConfig,
  normalizeActionTeamMap,
  normalizePipelineTeamSelection,
  normalizeStudioTeams,
  resolveTeamPipelineSteps,
  saveOllamaConfig,
  type OllamaStudioConfig,
  type PipelineStepSlot,
  type PipelineTeamSelection,
  type StageRecursionConfig,
  type StudioTeam,
} from '../engine/ollama_config';
import {
  buildSpecGroundingDigest,
  formatBlockContextPrompt,
  type SelectedBlockAiContext,
  type SpecificationDocument,
} from '../engine/uml_spec_doc';
import type { UmlModel } from '../engine/uml_to_scheme';
import {
  runRecursiveAppPipeline,
  type PipelineStageStatus,
  type RecursivePipelineResult,
} from '../engine/recursive_pipeline';
import {
  SPECIALIST_TARGET_META,
  runSingleAiActionWithModal,
  type SpecQueryRewriteResult,
} from '../engine/spec_query_rewrite';
import { requestMc5dAiStream } from '../engine/mc5d_ai_client';
import {
  invokeLlmWithInterposer,
  resolveTeamMemberForCapability,
  type QuorumDecision,
  type QuorumInterposerState,
} from '../engine/llm_interposer';
import type { VisualVerificationResult } from '../engine/visual_fb_verifier';
import { PipelineProgressModal } from './PipelineProgressModal';
import {
  PlanetConstitutionCard,
  PlanetConstitutionModal,
} from './PlanetConstitutionPanel';
import {
  auditPlanetConstitution,
  loadPlanetConstitution,
  type PlanetConstitution,
} from '../engine/planet_constitution';
import {
  upsertStepTuningRecord,
  type StepTuningRecord,
} from '../engine/step_tuning_log';
import {
  classifyVoxelBlock,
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
  filterHolonToolbox,
  HOLON_DRAG_MIME,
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
import { Studio5dStoryPanel } from './Studio5dStoryPanel';
import { TubeInspectorDrawer } from './TubeInspectorDrawer';
import { StudentSelfBadge } from './StudentSelfBadge';
import {
  addStoryBeat,
  autoGenerateStoryFromScene,
  buildExplainContextDigest,
  createEmptyStory,
  deleteStoryBeat,
  duplicateStoryBeat,
  getStoryTotalDurationMs,
  importStoryJson,
  loadStudio5dStory,
  makeStoryBeatId,
  normalizeAiExplainStory,
  reorderStoryBeat,
  sampleStoryAtElapsed,
  saveStudio5dStory,
  synthesizeExplainStoryDeterministic,
  updateStoryBeat,
  upsertVisualStoryOnUmlModel,
  type Studio5dStory,
  type Studio5dStoryBeat,
} from '../engine/studio5d_story';
import {
  executeTubeTestPulse,
  inspectVoxelTube,
  traceTubePath,
  type TubePathTrace,
  type TubeSignalLogEntry,
} from '../engine/tube_inspector';
import type { ActiveTubePulse, StageCameraCommand } from './VoxelMinecraftStage';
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
import {
  BLOCK_DRAG_MIME,
  VoxelMinecraftStage,
  type VoxelViewMode,
} from './VoxelMinecraftStage';
import {
  IDE_PANEL_GROUPS,
  type StudioPanelGroup,
  type StudioPanelTarget,
} from './studio5d/studioPanelGroups';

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
  onChangeBoardModule?: (mod: Esp32BoardModuleId | '') => void;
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
  onDownloadPrintableSpec?: () => void;
  onSaveProjectToDisk?: () => void;
  onOpenProjectFromDisk?: (file: File) => void;
  onOpenIdeTab: (tab: IdeMc5dTab | 'epoc' | 'uml' | 'cqnlnet' | 'oscilloscope' | 'teams' | 'components') => void;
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
  specDoc?: SpecificationDocument | null;
  umlModel?: UmlModel;
  onChangeUmlModel?: (next: UmlModel) => void;
  pendingStoryToPresent?: Studio5dStory | null;
  onClearPendingStory?: () => void;
  ideaPrompt?: string;
  onChangeIdeaPrompt?: (next: string) => void;
  onOpenSpecPanel?: () => void;
  onApplyPipelineResult?: (result: RecursivePipelineResult) => void;
}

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
  onChangeBoardModule,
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
  onDownloadPrintableSpec,
  onSaveProjectToDisk,
  onOpenProjectFromDisk,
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
  specDoc,
  umlModel,
  onChangeUmlModel,
  pendingStoryToPresent,
  onClearPendingStory,
  ideaPrompt: controlledIdeaPrompt,
  onChangeIdeaPrompt,
  onOpenSpecPanel,
  onApplyPipelineResult,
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
  const [renderStyle, setRenderStyle] = useState<'morphism' | 'classic'>('morphism');
  const [selectedTubeId, setSelectedTubeId] = useState<string | null>(null);
  const [tracedTubePath, setTracedTubePath] = useState<TubePathTrace | null>(null);
  const [signalLog, setSignalLog] = useState<TubeSignalLogEntry[]>([]);
  const [activePulses, setActivePulses] = useState<ActiveTubePulse[]>([]);
  const pulseSeqRef = useRef(1);
  const cameraPoseRef = useRef<{ pos: [number, number, number]; target: [number, number, number] } | null>(null);
  const camTokenRef = useRef(1);
  const [cameraCommand, setCameraCommand] = useState<StageCameraCommand | null>(null);
  const [story, setStory] = useState<Studio5dStory>(() => loadStudio5dStory() ?? createEmptyStory(appName));
  const [storyOpen, setStoryOpen] = useState(false);
  const [storyPlaying, setStoryPlaying] = useState(false);
  const [storyPresentMode, setStoryPresentMode] = useState(false);
  const [storyElapsedMs, setStoryElapsedMs] = useState(0);
  const lastStoryBeatRef = useRef<number>(-1);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [activeHolonBrush, setActiveHolonBrush] = useState<HolonToolboxItem | null>(null);
  const [selectedHolonCoord, setSelectedHolonCoord] = useState<{
    t: 0 | 1 | 2 | 3;
    x: number;
    y: number;
    z: number;
  } | null>(null);
  const [flowPath, setFlowPath] = useState<string[]>([]);
  const [internalWorlds, setInternalWorlds] = useState<Record<string, VoxelWorld>>({});
  const [newPlacementKey, setNewPlacementKey] = useState<string | null>(null);
  const [drawerQuery, setDrawerQuery] = useState('');
  const [openDrawers, setOpenDrawers] = useState<Record<'core' | 'sensor' | 'ui' | 'lisp', boolean>>({
    core: true,
    sensor: true,
    ui: false,
    lisp: false,
  });
  const [explodedBlock, setExplodedBlock] = useState<ExplodedBlockCoord | null>(null);
  const [panelsOpen, setPanelsOpen] = useState(false);
  const [fbModalOpen, setFbModalOpen] = useState(false);
  const [ollamaModalOpen, setOllamaModalOpen] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<{ online: boolean | null; model: string }>(() => ({
    online: null,
    model: loadOllamaConfig().model,
  }));

  useEffect(() => {
    let active = true;
    const cfg = loadOllamaConfig();
    fetchOllamaHealth(cfg.baseUrl)
      .then((h) => {
        if (active) setOllamaStatus({ online: h.aiConfigured, model: cfg.model });
      })
      .catch(() => {
        if (active) setOllamaStatus({ online: false, model: cfg.model });
      });
    return () => {
      active = false;
    };
  }, []);

  const [ideaInput, setIdeaInput] = useState(controlledIdeaPrompt ?? '');
  useEffect(() => {
    if (typeof controlledIdeaPrompt === 'string' && controlledIdeaPrompt !== ideaInput) {
      setIdeaInput(controlledIdeaPrompt);
    }
    // Sync only when parent prop changes (e.g. crash recovery or project load)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledIdeaPrompt]);
  const [aiBusy, setAiBusy] = useState<'idea' | 'handler' | 'lisp_loop' | '6nf' | 'pipeline' | 'explain' | null>(null);
  const [aiNotice, setAiNotice] = useState<{ ok: boolean; label: string } | null>(null);
  const [pipelineStages, setPipelineStages] = useState<PipelineStageStatus[]>([]);
  const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
  const [pipelineThinkingLog, setPipelineThinkingLog] = useState('');
  const [pipelineTokenLog, setPipelineTokenLog] = useState('');
  const [pipelineVisualReport, setPipelineVisualReport] = useState<VisualVerificationResult | null>(null);
  const [pipelineSpecReview, setPipelineSpecReview] = useState<SpecQueryRewriteResult | null>(null);
  const [pipelineModalTitle, setPipelineModalTitle] = useState<string | undefined>(undefined);
  const [pipelineExactStages, setPipelineExactStages] = useState(false);
  const [pipelineHandoffs, setPipelineHandoffs] = useState<SpecialistHandoff[]>([]);
  const [pipelineDebugLogEnabled, setPipelineDebugLogEnabled] = useState(false);
  const [pipelineDebugLogEntries, setPipelineDebugLogEntries] = useState<PipelineDebugLogEntry[]>([]);
  const [pipelineStepTuningRecords, setPipelineStepTuningRecords] = useState<StepTuningRecord[]>([]);
  const [pipelineStartedAt, setPipelineStartedAt] = useState(0);
  const [pipelineSteps, setPipelineSteps] = useState<StageRecursionConfig>(() => ({ ...DEFAULT_STAGE_STEPS }));
  const [pipelineRoster, setPipelineRoster] = useState<PipelineStepSlot[]>(() =>
    DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s }))
  );
  const [studioTeams, setStudioTeams] = useState<StudioTeam[]>(() =>
    normalizeStudioTeams(loadOllamaConfig().teams)
  );
  const [actionTeamMap, setActionTeamMap] = useState(() =>
    normalizeActionTeamMap(loadOllamaConfig().actionTeamMap)
  );
  const [pipelineTeamPick, setPipelineTeamPick] = useState<PipelineTeamSelection>(() =>
    normalizePipelineTeamSelection(loadOllamaConfig().activePipelineTeam)
  );
  const [pipelineModelLabel, setPipelineModelLabel] = useState('local-ollama');
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [pipelineQuorumState, setPipelineQuorumState] = useState<QuorumInterposerState | null>(null);
  const [pipelineAwaitingDecision, setPipelineAwaitingDecision] = useState(false);
  const [pipelineAttachedTeamLabel, setPipelineAttachedTeamLabel] = useState<string | undefined>(undefined);
  const quorumDecisionResolverRef = useRef<((d: QuorumDecision) => void) | null>(null);
  const pipelineAbortRef = useRef<AbortController | null>(null);
  const [constitutionModalOpen, setConstitutionModalOpen] = useState(false);
  const [planetConstitution, setPlanetConstitution] = useState<PlanetConstitution>(() =>
    loadPlanetConstitution(epocPlanet?.name || appName || 'ebbe_planet')
  );

  const requestQuorumDecisionFromModal = useCallback((state: QuorumInterposerState): Promise<QuorumDecision> => {
    setPipelineQuorumState(state);
    setPipelineAwaitingDecision(true);
    return new Promise((resolve) => {
      quorumDecisionResolverRef.current = (decision) => {
        quorumDecisionResolverRef.current = null;
        setPipelineAwaitingDecision(false);
        resolve(decision);
      };
    });
  }, []);

  const handleSelectPipelineTeam = useCallback((next: PipelineTeamSelection) => {
    setPipelineTeamPick(next);
    const latest = loadOllamaConfig();
    const teams = normalizeStudioTeams(latest.teams);
    saveOllamaConfig({
      ...latest,
      teams,
      activePipelineTeam: next,
      pipelineSteps: resolveTeamPipelineSteps(teams, next),
    });
  }, []);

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
      if (e.key === 'Escape' && ollamaModalOpen) {
        setOllamaModalOpen(false);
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
  }, [handleSwitchMode, ollamaModalOpen, panelsOpen, studioMode]);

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
        ? internalWorlds[activeFlowNode.id] ??
          buildInternal5dWorldForNode(activeFlowNode, world.revision)
        : world,
    [isInternalView, internalWorlds, activeFlowNode, world]
  );

  const commitActiveWorld = useCallback(
    (next: VoxelWorld) => {
      if (isInternalView) {
        setInternalWorlds((prev) => ({
          ...prev,
          [activeFlowNode.id]: next,
        }));
        return;
      }
      onChangeWorld(next);
    },
    [isInternalView, activeFlowNode.id, onChangeWorld]
  );

  const drawerHolons = useMemo(
    () => ({
      sensor: filterHolonToolbox('sensor', drawerQuery),
      ui: filterHolonToolbox('ui', drawerQuery),
      lisp: filterHolonToolbox('lisp', drawerQuery),
    }),
    [drawerQuery]
  );

  const isExpandedInspector = inspectorWidth >= 560;

  const physicalReport = useMemo(
    () => evaluatePhysicalResolution(displayWorld, config),
    [displayWorld, config]
  );
  const tautReport = useMemo(
    () => evaluateTautologicalResolution(displayWorld),
    [displayWorld]
  );
  const constitutionAudit = useMemo(
    () =>
      auditPlanetConstitution(planetConstitution, {
        world: displayWorld,
        config,
        epocPlanet,
        teams: studioTeams,
        widgets,
        handlers,
        disk6nf,
        lispCode,
        asmCode,
      }),
    [planetConstitution, displayWorld, config, epocPlanet, studioTeams, widgets, handlers, disk6nf, lispCode, asmCode]
  );

  const selectedBlockKey = selectedBlock
    ? holonCoordKey(selectedBlock.t, selectedBlock.x, selectedBlock.y, selectedBlock.z)
    : null;

  useEffect(() => {
    saveStudio5dStory(story);
  }, [story]);

  const tubeReport = useMemo(() => {
    if (!selectedTubeId) return null;
    return inspectVoxelTube(displayWorld, selectedTubeId, {
      widgets,
      handlers,
      fallbackLisp: lispCode.split('\n')[0],
      seqId: pulseSeqRef.current,
    });
  }, [selectedTubeId, displayWorld, widgets, handlers, lispCode]);

  const fireTubePulse = useCallback(
    (tubeId: string, rawValue: string) => {
      const rep = inspectVoxelTube(displayWorld, tubeId, {
        widgets,
        handlers,
        fallbackLisp: lispCode.split('\n')[0],
        seqId: pulseSeqRef.current,
      });
      if (!rep) return;
      const seq = pulseSeqRef.current++;
      const res = executeTubeTestPulse(rep, rawValue, seq);

      const pulseId = `pulse_${seq}`;
      const now = performance.now();
      setActivePulses((prev) => [
        ...prev.slice(-10),
        {
          id: pulseId,
          tubeId,
          value: res.targetValue,
          colorHex: res.decision === 'ALLOW' ? '#34D399' : '#FB7185',
          startedAtMs: now,
          durationMs: 900,
        },
      ]);
      window.setTimeout(() => {
        setActivePulses((prev) => prev.filter((p) => p.id !== pulseId));
      }, 980);

      setSignalLog((prev) => [
        ...prev.slice(-39),
        {
          id: seq,
          epoch: rep.edge.epochT,
          tubeId,
          rawValue,
          clampedValue: res.clampedValue,
          cycles: res.cycles,
          decision: res.decision,
          output: res.vmError ? `ERR:${res.vmError}` : res.targetValue,
        },
      ]);

      // Live target morphism update when holon exists
      const targetHolon = getHolonAt(displayWorld, rep.target.t, rep.target.x, rep.target.y, rep.target.z);
      if (targetHolon) {
        commitActiveWorld(
          updateHolonMeta(displayWorld, rep.target.t, rep.target.x, rep.target.y, rep.target.z, {
            ...targetHolon,
            selfState: {
              ...targetHolon.selfState,
              prevValue: targetHolon.selfState.value,
              value: res.targetValue,
              lastOutput: res.targetValue,
              onChangeCount: targetHolon.selfState.onChangeCount + 1,
            },
          })
        );
      }
    },
    [displayWorld, widgets, handlers, lispCode, commitActiveWorld]
  );

  // Story playback loop
  useEffect(() => {
    if (!storyPlaying || story.beats.length === 0) return;
    let last = performance.now();
    const total = getStoryTotalDurationMs(story);
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(200, now - last);
      last = now;
      setStoryElapsedMs((prev) => {
        const next = prev + dt;
        if (next >= total) {
          setStoryPlaying(false);
          return total;
        }
        return next;
      });
    }, 60);
    return () => window.clearInterval(id);
  }, [storyPlaying, story]);

  const activeStorySample = useMemo(
    () => (storyOpen || storyPresentMode || storyPlaying ? sampleStoryAtElapsed(story, storyElapsedMs) : null),
    [storyOpen, storyPresentMode, storyPlaying, story, storyElapsedMs]
  );

  useEffect(() => {
    if (!activeStorySample || !activeStorySample.activeBeat) return;
    const beat = activeStorySample.activeBeat;
    if (storyPlaying || storyPresentMode) {
      setCameraCommand({
        pos: activeStorySample.cameraPos,
        target: activeStorySample.cameraTarget,
        token: camTokenRef.current++,
        instant: storyPlaying,
      });
      if (beat.epochT !== activeT) {
        setActiveT(beat.epochT);
      }
    }
    if (storyPlaying && activeStorySample.beatIndex !== lastStoryBeatRef.current) {
      lastStoryBeatRef.current = activeStorySample.beatIndex;
      if (beat.injectPulse) {
        fireTubePulse(beat.injectPulse.tubeId, beat.injectPulse.value);
      }
    }
  }, [activeStorySample, storyPlaying, storyPresentMode, activeT, fireTubePulse]);

  const effectiveFocusBlockKeys = useMemo(() => {
    if ((storyPlaying || storyPresentMode) && activeStorySample?.activeBeat?.focusBlockKeys.length) {
      return activeStorySample.activeBeat.focusBlockKeys;
    }
    if (tracedTubePath && tracedTubePath.selectedTubeId === selectedTubeId) {
      return tracedTubePath.blockKeys;
    }
    return undefined;
  }, [storyPlaying, storyPresentMode, activeStorySample, tracedTubePath, selectedTubeId]);

  const effectiveHighlightedTubeIds = useMemo(() => {
    if ((storyPlaying || storyPresentMode) && activeStorySample?.activeBeat?.focusTubeIds.length) {
      return activeStorySample.activeBeat.focusTubeIds;
    }
    if (tracedTubePath && tracedTubePath.selectedTubeId === selectedTubeId) {
      return tracedTubePath.tubeIds;
    }
    return undefined;
  }, [storyPlaying, storyPresentMode, activeStorySample, tracedTubePath, selectedTubeId]);

  const handleCaptureStoryBeat = useCallback(() => {
    const pose = cameraPoseRef.current ?? {
      pos: [7.8, 6.8, 11.8] as [number, number, number],
      target: [0, 1.5, 0] as [number, number, number],
    };
    const beat: Studio5dStoryBeat = {
      id: makeStoryBeatId(story),
      title: selectedBlockKey
        ? `Focus ${selectedBlockKey}`
        : selectedTubeId
          ? `Inspect Tube`
          : `Epoch t=${activeT} Shot #${story.beats.length + 1}`,
      caption: selectedBlockKey
        ? `Deterministic 3D morphism spotlight at ${selectedBlockKey}.`
        : selectedTubeId
          ? `Typed signal tube inspection (${selectedTubeId}).`
          : `Captured camera angle inside epoch t=${activeT}.`,
      durationMs: 3200,
      easing: 'smoothstep',
      cameraPos: [...pose.pos],
      cameraTarget: [...pose.target],
      epochT: activeT,
      focusBlockKeys: selectedBlockKey ? [selectedBlockKey] : [],
      focusTubeIds: selectedTubeId ? [selectedTubeId] : [],
    };
    setStory((prev) => addStoryBeat(prev, beat));
    setStoryOpen(true);
  }, [story, selectedBlockKey, selectedTubeId, activeT]);

  const handleLoadAndPresentStory = useCallback(
    (nextStory: Studio5dStory, autoPresent = true) => {
      setStory(nextStory);
      setStoryElapsedMs(0);
      lastStoryBeatRef.current = 0;
      const firstBeat = nextStory.beats[0];
      if (firstBeat) {
        setActiveT(firstBeat.epochT);
        setCameraCommand({
          pos: firstBeat.cameraPos,
          target: firstBeat.cameraTarget,
          token: camTokenRef.current++,
        });
      }
      if (autoPresent && nextStory.beats.length > 0) {
        setStoryOpen(false);
        setStoryPresentMode(true);
        setStoryPlaying(true);
      } else {
        setStoryPresentMode(false);
        setStoryOpen(true);
        setStoryPlaying(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!pendingStoryToPresent) return;
    handleLoadAndPresentStory(pendingStoryToPresent, true);
    onClearPendingStory?.();
  }, [pendingStoryToPresent, handleLoadAndPresentStory, onClearPendingStory]);

  const handleSaveStoryToUml = useCallback(
    (targetStory: Studio5dStory) => {
      if (!umlModel || !onChangeUmlModel) return;
      const nextUml = upsertVisualStoryOnUmlModel(umlModel, targetStory);
      onChangeUmlModel(nextUml);
      setAiNotice({ ok: true, label: `Saved story to UML (${nextUml.visualStories?.length ?? 1})` });
    },
    [umlModel, onChangeUmlModel]
  );

  const handleJumpToStoryBeat = useCallback(
    (idx: number) => {
      if (story.beats.length === 0) return;
      const clampedIdx = Math.max(0, Math.min(story.beats.length - 1, idx));
      let acc = 0;
      for (let i = 0; i < clampedIdx; i += 1) {
        acc += Math.max(500, story.beats[i].durationMs);
      }
      const beat = story.beats[clampedIdx];
      lastStoryBeatRef.current = clampedIdx;
      setStoryElapsedMs(acc);
      setActiveT(beat.epochT);
      setCameraCommand({
        pos: beat.cameraPos,
        target: beat.cameraTarget,
        token: camTokenRef.current++,
      });
    },
    [story]
  );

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
      const holonMeta = getHolonAt(displayWorld, coord.t, coord.x, coord.y, coord.z);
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
        setNewPlacementKey(null);
        setExplodedBlock(coord);
      }
    },
    [isInternalView, displayWorld, flowRoot, activeFlowNode, flowTrail]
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
    ? getHolonAt(displayWorld, selectedHolonCoord.t, selectedHolonCoord.x, selectedHolonCoord.y, selectedHolonCoord.z) ?? null
    : null;

  const openNewBlockModal = useCallback((t: 0 | 1 | 2 | 3, x: number, y: number, z: number, blockId: VoxelBlockId) => {
    setSelectedBlock({ t, x, y, z, blockId });
    setNewPlacementKey(holonCoordKey(t, x, y, z));
    setExplodedBlock({ t, x, y, z, blockId });
  }, []);

  const handlePlaceNewBlock = useCallback(
    (t: 0 | 1 | 2 | 3, x: number, y: number, z: number, id: VoxelBlockId) => {
      commitActiveWorld(setVoxel(displayWorld, t, x, y, z, id));
      if (id > 0) {
        openNewBlockModal(t, x, y, z, id);
      }
    },
    [commitActiveWorld, displayWorld, openNewBlockModal]
  );

  const handleDropHolon = useCallback(
    (t: 0 | 1 | 2 | 3, x: number, y: number, z: number, item: HolonToolboxItem) => {
      const coordTag = `${t}:${x}:${y}:${z}`;
      const linkedWidget = item.linkedQtClass
        ? widgets.find((w) => w.qtClass === item.linkedQtClass)?.id
        : undefined;
      const meta = createHolonBlockMeta(item, coordTag, { linkedWidgetId: linkedWidget });
      const handler = buildHolonOnChangeHandler(meta, coordTag, linkedWidget);
      meta.linkedHandlerId = handler.id;
      commitActiveWorld(setVoxelWithHolon(displayWorld, t, x, y, z, item.voxelBlockId, meta));
      const existing = handlers.find((h) => h.id === handler.id);
      if (existing) {
        onUpdateHandler(handler);
      } else {
        onAddHandler(handler);
      }
      setSelectedHolonCoord({ t, x, y, z });
      openNewBlockModal(t, x, y, z, item.voxelBlockId);
    },
    [commitActiveWorld, displayWorld, handlers, onAddHandler, onUpdateHandler, openNewBlockModal, widgets]
  );

  const handleTriggerHolonOnChange = useCallback(
    (
      coord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number },
      newValue: string,
      opts?: { morphShape?: HolonMorphShape; onChangeExpr?: string }
    ) => {
      const existingMeta = getHolonAt(displayWorld, coord.t, coord.x, coord.y, coord.z);
      if (!existingMeta) return;
      const coordTag = `${coord.t}:${coord.x}:${coord.y}:${coord.z}`;
      const nextMeta = evaluateHolonOnChange(existingMeta, newValue, {
        ...opts,
        coordTag,
      });
      commitActiveWorld(updateHolonMeta(displayWorld, coord.t, coord.x, coord.y, coord.z, nextMeta));
      const updatedHandler = buildHolonOnChangeHandler(nextMeta, coordTag, nextMeta.linkedWidgetId);
      const found = handlers.find((h) => h.id === updatedHandler.id);
      if (found) onUpdateHandler(updatedHandler);
      else onAddHandler(updatedHandler);
    },
    [commitActiveWorld, displayWorld, handlers, onAddHandler, onUpdateHandler]
  );

  const handleQuickPlaceHolon = useCallback(
    (item: HolonToolboxItem) => {
      for (let x = 0; x < 4; x += 1) {
        for (let z = 0; z < 4; z += 1) {
          if (getVoxel(displayWorld, activeT, x, 0, z) === 0) {
            handleDropHolon(activeT, x, 0, z, item);
            return;
          }
        }
      }
      handleDropHolon(activeT, 1, 1, 1, item);
    },
    [activeT, displayWorld, handleDropHolon]
  );

  const handleQuickPlaceCoreBlock = useCallback(
    (blockId: VoxelBlockId) => {
      if (blockId === 0) return;
      for (let x = 0; x < 4; x += 1) {
        for (let z = 0; z < 4; z += 1) {
          if (getVoxel(displayWorld, activeT, x, 0, z) === 0) {
            handlePlaceNewBlock(activeT, x, 0, z, blockId);
            return;
          }
        }
      }
      handlePlaceNewBlock(activeT, 1, 1, 1, blockId);
    },
    [activeT, displayWorld, handlePlaceNewBlock]
  );

  const firstAtomSummary = useMemo(() => {
    const a = disk6nf.atoms[0];
    if (!a) return undefined;
    return `(${a.entityType}:${a.entityId} ${a.attr} ${String(a.value).slice(0, 8)})`;
  }, [disk6nf.atoms]);

  const handleForceMorphBlock = useCallback(
    (coord: SelectedBlockCoord, shape?: HolonMorphShape) => {
      const existing = getHolonAt(displayWorld, coord.t, coord.x, coord.y, coord.z);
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
      const meta = createForcedMorphMeta(displayWorld, coord.t, coord.x, coord.y, coord.z, coord.blockId, {
        appName,
        lispSnippet: lispCode.split('\n').find((l) => l.trim().length > 0) || '()',
        asmSnippet: asmCode.split('\n').find((l) => l.trim().length > 0) || 'LOADN',
        linkedWidget,
        linkedHandler,
        atomSummary: firstAtomSummary,
        shapeOverride: shape,
      });
      commitActiveWorld(setVoxelWithHolon(displayWorld, coord.t, coord.x, coord.y, coord.z, coord.blockId, meta));
      setSelectedBlock(coord);
      setSelectedHolonCoord({ t: coord.t, x: coord.x, y: coord.y, z: coord.z });
    },
    [appName, asmCode, commitActiveWorld, displayWorld, firstAtomSummary, handlers, lispCode, widgets]
  );

  const handleResetBlockMorph = useCallback(
    (coord: SelectedBlockCoord) => {
      commitActiveWorld(clearBlockMorph(displayWorld, coord.t, coord.x, coord.y, coord.z));
      setSelectedHolonCoord(null);
    },
    [commitActiveWorld, displayWorld]
  );

  const handleDuplicateBlockAbove = useCallback(
    (coord: SelectedBlockCoord) => {
      if (coord.y >= 3) return;
      const ny = coord.y + 1;
      const existing = getHolonAt(displayWorld, coord.t, coord.x, coord.y, coord.z);
      if (existing) {
        commitActiveWorld(setVoxelWithHolon(displayWorld, coord.t, coord.x, ny, coord.z, coord.blockId, { ...existing }));
      } else {
        commitActiveWorld(setVoxel(displayWorld, coord.t, coord.x, ny, coord.z, coord.blockId));
      }
      setSelectedBlock({ ...coord, y: ny });
    },
    [commitActiveWorld, displayWorld]
  );

  const handleConvertBlockType = useCallback(
    (coord: SelectedBlockCoord, nextId: VoxelBlockId) => {
      if (nextId === 0) return;
      const existing = getHolonAt(displayWorld, coord.t, coord.x, coord.y, coord.z);
      if (existing) {
        const meta = createForcedMorphMeta(displayWorld, coord.t, coord.x, coord.y, coord.z, nextId, {
          appName,
          lispSnippet: lispCode.split('\n').find((l) => l.trim().length > 0) || '()',
          asmSnippet: asmCode.split('\n').find((l) => l.trim().length > 0) || 'LOADN',
          atomSummary: firstAtomSummary,
        });
        commitActiveWorld(setVoxelWithHolon(displayWorld, coord.t, coord.x, coord.y, coord.z, nextId, meta));
      } else {
        commitActiveWorld(setVoxel(displayWorld, coord.t, coord.x, coord.y, coord.z, nextId));
      }
      setSelectedBlock({ ...coord, blockId: nextId });
    },
    [appName, asmCode, commitActiveWorld, displayWorld, firstAtomSummary, lispCode]
  );

  const handleUpdateBlockSpec = useCallback(
    (coord: ExplodedBlockCoord, input: { name: string; purpose: string; expr?: string }) => {
      const existing = getHolonAt(displayWorld, coord.t, coord.x, coord.y, coord.z);
      const baseMeta =
        existing ??
        createForcedMorphMeta(displayWorld, coord.t, coord.x, coord.y, coord.z, coord.blockId, {
          appName,
          lispSnippet: lispCode.split('\n').find((l) => l.trim().length > 0) || '()',
          asmSnippet: asmCode.split('\n').find((l) => l.trim().length > 0) || 'LOADN',
          atomSummary: firstAtomSummary,
        });
      const updatedMeta = {
        ...baseMeta,
        holonName: input.name || baseMeta.holonName,
        purpose: input.purpose,
        onChangeExpr: input.expr ?? baseMeta.onChangeExpr,
      };
      commitActiveWorld(setVoxelWithHolon(displayWorld, coord.t, coord.x, coord.y, coord.z, coord.blockId, updatedMeta));
      if (updatedMeta.linkedWidgetId) {
        const w = widgets.find((wg) => wg.id === updatedMeta.linkedWidgetId);
        if (w && input.name) {
          onUpdateWidget({ ...w, label: input.name });
        }
      }
      setNewPlacementKey(null);
    },
    [appName, asmCode, commitActiveWorld, displayWorld, firstAtomSummary, lispCode, onUpdateWidget, widgets]
  );

  const handleTriggerBlockLogic = useCallback(
    (coord: SelectedBlockCoord) => {
      const existing = getHolonAt(displayWorld, coord.t, coord.x, coord.y, coord.z);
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
    [displayWorld, handleRunVm, handleTriggerHolonOnChange, onTriggerWidgetEvent, widgets]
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

  const specDigest = useMemo(() => buildSpecGroundingDigest(specDoc), [specDoc]);

  const selectedBlockContext = useMemo<SelectedBlockAiContext | undefined>(() => {
    if (!selectedBlock) return undefined;
    const meta = getHolonAt(displayWorld, selectedBlock.t, selectedBlock.x, selectedBlock.y, selectedBlock.z);
    const cls = selectedBlock.blockId > 0 ? classifyVoxelBlock(selectedBlock.blockId) : null;
    const pal = VOXEL_PALETTE[selectedBlock.blockId];
    const neighbors: string[] = [];
    const offsets: Array<[number, number, number]> = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    for (const [dx, dy, dz] of offsets) {
      const nb = getVoxel(displayWorld, selectedBlock.t, selectedBlock.x + dx, selectedBlock.y + dy, selectedBlock.z + dz);
      if (nb > 0) {
        neighbors.push(VOXEL_PALETTE[nb]?.short || `B${nb}`);
      }
    }
    return {
      coord: `[t=${selectedBlock.t},x=${selectedBlock.x},y=${selectedBlock.y},z=${selectedBlock.z}]`,
      blockId: selectedBlock.blockId,
      role: cls?.modalKind || pal?.short || 'block',
      label: meta?.holonName || pal?.name || `Block ${selectedBlock.blockId}`,
      layer: pal?.short || 'HWA',
      linkedWidgetId: meta?.linkedWidgetId,
      linkedPartId: meta?.linkedPartId,
      linkedQtClass: meta?.linkedQtClass,
      neighbors: Array.from(new Set(neighbors)).slice(0, 6),
      summary: meta?.purpose,
    };
  }, [displayWorld, selectedBlock]);

  const handleRunAi = useCallback(
    async (mode: 'idea' | 'handler' | 'lisp_loop' | '6nf') => {
      const basePrompt = ideaInput.trim() || specDoc?.ideaPrompt || appName || 'ESP32 sensor node';
      const prompt = selectedBlockContext
        ? `${basePrompt} (${formatBlockContextPrompt(selectedBlockContext)})`
        : basePrompt;
      const ollamaCfg = loadOllamaConfig();
      const latestTeams = normalizeStudioTeams(ollamaCfg.teams);
      const latestActionMap = normalizeActionTeamMap(ollamaCfg.actionTeamMap);
      const attachedTeam = getStudioTeamById(latestTeams, latestActionMap[mode]);
      setStudioTeams(latestTeams);
      setActionTeamMap(latestActionMap);
      pipelineAbortRef.current?.abort();
      const controller = new AbortController();
      pipelineAbortRef.current = controller;
      setAiBusy(mode);
      setAiNotice(null);
      setPipelineError(null);
      setPipelineStages([]);
      setPipelineThinkingLog('');
      setPipelineTokenLog('');
      setPipelineVisualReport(null);
      setPipelineSpecReview(null);
      const resolvedMember = resolveTeamMemberForCapability(mode, {
        teams: latestTeams,
        actionTeamMap: latestActionMap,
        capabilityTeamMap: ollamaCfg.capabilityTeamMap,
        fallbackModel: ollamaCfg.model,
      });
      setPipelineModalTitle(`${SPECIALIST_TARGET_META[mode].stageTitle} · ${attachedTeam.shortName}`);
      setPipelineExactStages(true);
      setPipelineHandoffs([]);
      setPipelineQuorumState(null);
      setPipelineAwaitingDecision(false);
      setPipelineAttachedTeamLabel(`${resolvedMember.team.name} · ${resolvedMember.memberLabel}`);
      setPipelineDebugLogEnabled(ollamaCfg.enableDebugLog === true);
      setPipelineDebugLogEntries([]);
      setPipelineStepTuningRecords([]);
      setPipelineModelLabel(resolvedMember.effectiveModel || ollamaCfg.model || 'local-ollama');
      setPipelineStartedAt(Date.now());
      setPipelineModalOpen(true);
      try {
        const result = await runSingleAiActionWithModal({
          action: mode,
          humanQuery: prompt,
          config,
          appName,
          spec: specDoc,
          widgets,
          handlers,
          lispCode,
          atomCount: disk6nf.atoms.length,
          selectedBlock: selectedBlockContext,
          team: attachedTeam,
          useLlm: true,
          streamThinking: true,
          debugLog: ollamaCfg.enableDebugLog === true,
          signal: controller.signal,
          onProgress: (st) => {
            if (st.model) setPipelineModelLabel(st.model);
            setPipelineStages((prev) => {
              const idx = prev.findIndex((p) => p.slotId === st.slotId);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = st;
                return copy;
              }
              return [...prev, st];
            });
          },
          onStreamEvent: (stage, step, evt) => {
            if (evt.type === 'start') {
              setPipelineModelLabel(evt.model);
              setPipelineThinkingLog((prev) => `${prev}${prev ? '\n' : ''}── [${stage} #${step}] ${evt.model} ──\n`);
            } else if (evt.type === 'search') {
              setPipelineThinkingLog((prev) =>
                `${prev}${prev ? '\n' : ''}[web-search:${stage} #${step}] "${evt.query}" (${evt.results.length} hits via ${evt.source})\n`.slice(-48000)
              );
            } else if (evt.type === 'thinking') {
              setPipelineThinkingLog((prev) => (prev + evt.text).slice(-48000));
            } else if (evt.type === 'token') {
              setPipelineTokenLog((prev) => (prev + evt.text).slice(-48000));
            }
          },
          onThinkingNote: (stage, step, text) => {
            setPipelineThinkingLog((prev) => `${prev}${prev ? '\n' : ''}[${stage} #${step}] ${text}\n`.slice(-48000));
          },
          onHandoff: (h) => {
            setPipelineHandoffs((prev) => [...prev, h]);
          },
          onDebugLog: (entry) => {
            setPipelineDebugLogEntries((prev) => [...prev, entry]);
          },
          onStepTuning: (rec) => {
            setPipelineStepTuningRecords((prev) => upsertStepTuningRecord(prev, rec));
          },
          onQuorumState: (qs, awaiting) => {
            setPipelineQuorumState(qs);
            setPipelineAwaitingDecision(awaiting);
          },
          waitForQuorumDecision: requestQuorumDecisionFromModal,
        });
        setPipelineSpecReview(result.rewrite);
        setPipelineVisualReport(result.visualReport ?? null);
        setPipelineHandoffs(result.handoffs);
        setPipelineDebugLogEnabled(result.debugLogEnabled);
        setPipelineDebugLogEntries(result.debugLogEntries);
        setPipelineStepTuningRecords(result.stepTuningRecords);
        setPipelineModelLabel(result.modelLabel);

        if (mode === 'idea' && result.bundle) {
          setFlowPath([]);
          onApplyAiApp(result.bundle);
          const snsCount = result.bundle.widgets.filter(
            (w) => Boolean(w.partId && getNativeBindingForPart(w.partId)?.hwKind === 'sensor')
          ).length;
          setAiNotice({
            ok: true,
            label: `${result.bundle.widgets.length} UI · ${snsCount} SNS · ${result.bundle.handlers.length} HDL`,
          });
          setCodeSubTab('lisp');
          setDockTab('fb1');
        } else if (mode === 'handler' && result.handler) {
          onAddHandler(result.handler);
          setAiNotice({ ok: true, label: `HDL ${result.handler.event}` });
          setDockTab('sim');
        } else if (mode === 'lisp_loop') {
          if (result.lispCode) {
            onChangeLispCode(result.lispCode);
            setCodeSubTab('lisp');
            setDockTab('code');
            setAiNotice({ ok: true, label: 'LISP updated' });
          } else {
            setAiNotice({ ok: false, label: 'Empty LISP' });
          }
        } else if (mode === '6nf') {
          const atoms = result.atoms ?? [];
          atoms.forEach((a) => onPutAtom(a));
          setCodeSubTab('6nf');
          setDockTab('code');
          setAiNotice({ ok: atoms.length > 0, label: `+${atoms.length} 6NF` });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error';
        setPipelineError(msg);
        setAiNotice({ ok: false, label: msg });
      } finally {
        setAiBusy(null);
      }
    },
    [
      appName,
      config,
      disk6nf.atoms.length,
      handlers,
      ideaInput,
      lispCode,
      onAddHandler,
      onApplyAiApp,
      onChangeLispCode,
      onPutAtom,
      selectedBlockContext,
      specDoc,
      widgets,
    ]
  );

  const handleExplainWithStory = useCallback(async () => {
    const scopeLabel = selectedBlockContext
      ? `Block ${selectedBlockContext.label} (${selectedBlockContext.coord})`
      : selectedTubeId
        ? `Tube ${selectedTubeId}`
        : `${appName || 'App'} · Epoch t=${activeT}`;
    const question =
      ideaInput.trim() ||
      (selectedBlockContext
        ? `Explain how ${selectedBlockContext.label} handles inputs, timing, and signals inside ()`
        : selectedTubeId
          ? `Explain the signal path, sensors, and timing along tube ${selectedTubeId}`
          : `Walk step-by-step through ${appName || 'this app'} sensors, timing, and state inside ()`);

    const scopeOpts = {
      question,
      scopeLabel,
      epochT: activeT,
      selectedBlockKey: selectedBlockKey ?? null,
      selectedBlockName: selectedBlockContext?.label ?? null,
      selectedTubeId: selectedTubeId ?? null,
      widgets,
      handlers,
      lispSnippet: lispCode,
      asmSnippet: asmCode,
      umlModel: umlModel ?? null,
    };

    setAiBusy('explain');
    setAiNotice({ ok: true, label: 'Synthesizing 5D Explain walk…' });
    try {
      const digest = buildExplainContextDigest(displayWorld, appName || 'CQNL App', scopeOpts);
      const wrapped = await invokeLlmWithInterposer({
        capability: 'explain',
        title: `Explain in 5D · ${scopeLabel}`,
        prompt: question,
        appName: appName || 'CQNL App',
        chip: config.chip,
        profile: config.profile,
        context: {
          appName: appName || 'CQNL App',
          widgets,
          currentLisp: lispCode,
          modelJson: JSON.stringify(digest),
          selectedBlock: digest,
          specDigest: specDoc ? `Spec v${specDoc.version} (${specDoc.ratificationScore}%)` : undefined,
        },
        execute: async ({ ticket, member, signal, onStreamEvent, appendThinking }) => {
          if (!ticket.llmPresent) {
            appendThinking('[explain] Offline deterministic synthesis.\n');
            return synthesizeExplainStoryDeterministic(displayWorld, appName || 'CQNL App', scopeOpts);
          }
          try {
            const resp = await requestMc5dAiStream(
              'explain',
              ticket.effectivePrompt,
              {
                appName: appName || 'CQNL App',
                widgets,
                currentLisp: lispCode,
                modelJson: JSON.stringify(digest),
                selectedBlock: digest,
                stepNotes: member.notes,
                specDigest: specDoc ? `Spec v${specDoc.version} (${specDoc.ratificationScore}%)` : undefined,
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
            if (resp.ok && resp.data) {
              return normalizeAiExplainStory(
                resp.data as Record<string, unknown>,
                displayWorld,
                appName || 'CQNL App',
                scopeOpts
              );
            }
          } catch (err) {
            if (signal.aborted) throw err;
            appendThinking(`[explain] Falling back to deterministic walk: ${err instanceof Error ? err.message : String(err)}\n`);
          }
          return synthesizeExplainStoryDeterministic(displayWorld, appName || 'CQNL App', scopeOpts);
        },
        onSummary: (story) => `${story.beats.length} walked steps with sensor & timing notes`,
      });
      if (wrapped.cancelled || !wrapped.value) {
        setAiNotice({ ok: false, label: 'Explain cancelled at quorum gate' });
        return;
      }
      handleLoadAndPresentStory(wrapped.value, true);
      setAiNotice({
        ok: true,
        label: `Explain ready (${wrapped.value.beats.length} steps)`,
      });
    } finally {
      setAiBusy(null);
    }
  }, [
    activeT,
    appName,
    asmCode,
    displayWorld,
    handleLoadAndPresentStory,
    handlers,
    ideaInput,
    lispCode,
    ollamaStatus.online,
    selectedBlockContext,
    selectedBlockKey,
    selectedTubeId,
    specDoc,
    umlModel,
    widgets,
  ]);

  const handleRunFullPipeline = useCallback(async () => {
    const prompt = ideaInput.trim() || specDoc?.ideaPrompt || appName || 'ESP32 sensor node';
    const ollamaCfg = loadOllamaConfig();
    const latestTeams = normalizeStudioTeams(ollamaCfg.teams);
    setStudioTeams(latestTeams);
    const activeTeamSelection = pipelineTeamPick;
    const teamLabel = getTeamDisplayLabel(latestTeams, activeTeamSelection);
    const roster = resolveTeamPipelineSteps(latestTeams, activeTeamSelection);
    const steps = deriveStageStepsFromPipeline(roster);
    pipelineAbortRef.current?.abort();
    const controller = new AbortController();
    pipelineAbortRef.current = controller;
    setAiBusy('pipeline');
    setAiNotice(null);
    setPipelineError(null);
    setPipelineStages([]);
    setPipelineThinkingLog('');
    setPipelineTokenLog('');
    setPipelineVisualReport(null);
    setPipelineSpecReview(null);
    setPipelineModalTitle(
      specDoc
        ? `Revise Spec v${specDoc.version} → Studio 5D`
        : activeTeamSelection === 'all'
          ? '() → UML Spec → 5D Pipeline'
          : `() → ${teamLabel} Pipeline`
    );
    setPipelineExactStages(false);
    setPipelineHandoffs([]);
    setPipelineQuorumState(null);
    setPipelineAwaitingDecision(false);
    setPipelineAttachedTeamLabel(`${teamLabel} · Full Team`);
    setPipelineDebugLogEnabled(ollamaCfg.enableDebugLog === true);
    setPipelineDebugLogEntries([]);
    setPipelineStepTuningRecords([]);
    setPipelineSteps(steps);
    setPipelineRoster(roster);
    setPipelineModelLabel(ollamaCfg.model || 'local-ollama');
    setPipelineStartedAt(Date.now());
    setPipelineModalOpen(true);
    try {
      const result = await runRecursiveAppPipeline({
        idea: prompt,
        config,
        epocPlanet,
        existingModel:
          umlModel &&
          umlModel.classes.length > 0 &&
          (Boolean(specDoc) || !/^untitled\b/i.test((umlModel.name || '').trim()))
            ? umlModel
            : undefined,
        existingSpec: specDoc,
        stageSteps: steps,
        pipelineSteps: roster,
        teamLabel,
        visualModel: ollamaCfg.visualModel,
        useLlm: true,
        streamThinking: true,
        debugLog: ollamaCfg.enableDebugLog === true,
        signal: controller.signal,
        onProgress: (st) => {
          if (st.model) setPipelineModelLabel(st.model);
          setPipelineStages((prev) => {
            const idx = prev.findIndex((p) =>
              st.slotId && p.slotId
                ? p.slotId === st.slotId
                : p.stage === st.stage && p.step === st.step && p.round === st.round
            );
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = st;
              return copy;
            }
            return [...prev, st];
          });
        },
        onStreamEvent: (stage, step, evt) => {
          if (evt.type === 'start') {
            setPipelineModelLabel(evt.model);
            setPipelineThinkingLog((prev) => `${prev}${prev ? '\n' : ''}── [${stage} #${step}] ${evt.model} ──\n`);
          } else if (evt.type === 'search') {
            setPipelineThinkingLog((prev) =>
              `${prev}${prev ? '\n' : ''}[web-search:${stage} #${step}] "${evt.query}" (${evt.results.length} hits via ${evt.source})\n`.slice(-48000)
            );
          } else if (evt.type === 'thinking') {
            setPipelineThinkingLog((prev) => (prev + evt.text).slice(-48000));
          } else if (evt.type === 'token') {
            setPipelineTokenLog((prev) => (prev + evt.text).slice(-48000));
          }
        },
        onThinkingNote: (stage, step, text) => {
          setPipelineThinkingLog((prev) => `${prev}${prev ? '\n' : ''}[${stage} #${step}] ${text}\n`.slice(-48000));
        },
        onHandoff: (h) => {
          setPipelineHandoffs((prev) => [...prev, h]);
        },
        onDebugLog: (entry) => {
          setPipelineDebugLogEntries((prev) => [...prev, entry]);
        },
        onStepTuning: (rec) => {
          setPipelineStepTuningRecords((prev) => upsertStepTuningRecord(prev, rec));
        },
        onQuorumState: (qs, awaiting) => {
          setPipelineQuorumState(qs);
          setPipelineAwaitingDecision(awaiting);
        },
        waitForQuorumDecision: requestQuorumDecisionFromModal,
      });
      setPipelineVisualReport(result.visualReport ?? null);
      setPipelineSpecReview(result.specReview ?? null);
      setPipelineHandoffs(result.handoffs);
      setPipelineDebugLogEnabled(result.debugLogEnabled);
      setPipelineDebugLogEntries(result.debugLogEntries);
      setPipelineStepTuningRecords(result.stepTuningRecords);
      setPipelineModelLabel(result.modelLabel);
      setFlowPath([]);
      if (onApplyPipelineResult) {
        onApplyPipelineResult(result);
      } else {
        onApplyAiApp({
          appName: result.bundle.appName,
          summary: result.spec.executiveSummary,
          lispLoop: result.bundle.lispCode,
          widgets: result.bundle.widgets,
          handlers: result.bundle.handlers ?? [],
          atoms6nf: result.bundle.atoms6nf ?? [],
        });
      }
      setAiNotice({
        ok: true,
        label: `Spec v${result.spec.version} ${result.spec.ratificationScore}% · ${result.usedLlmStages} LLM`,
      });
      setCodeSubTab('lisp');
      setDockTab('fb1');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pipeline error';
      setPipelineError(msg);
      setAiNotice({ ok: false, label: msg });
    } finally {
      setAiBusy(null);
    }
  }, [appName, config, epocPlanet, ideaInput, onApplyAiApp, onApplyPipelineResult, pipelineTeamPick, specDoc, umlModel]);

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
            {onChangeBoardModule && (
              <select
                aria-label="Board memory module"
                value={config.boardModule ?? ''}
                onChange={(e) =>
                  onChangeBoardModule(e.target.value as Esp32BoardModuleId | '')
                }
                title="Select ESP32-S3 N16R8, N32R16V (1.8V), or ESP32-P4 board module"
                className="hidden rounded border border-indigo-200 bg-indigo-50/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 focus:border-indigo-500 focus:outline-none md:block dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                <option value="">Default Mem</option>
                {ESP32_BOARD_MODULES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.short} ({m.flashMb}M/{m.psramMb}M{m.vddSpiMv === 1800 ? ' 1.8V' : ''})
                  </option>
                ))}
              </select>
            )}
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

          {/* 6-Stage Progression Rail (flows left-to-right with subtle chevrons) */}
          <nav
            aria-label="Studio progression"
            className="hidden min-w-0 items-center gap-0.5 overflow-x-auto rounded-md border border-slate-200/70 bg-slate-100/70 px-1 py-0.5 md:flex dark:border-slate-800/80 dark:bg-[#0B0F17]/75"
          >
            {FLOW_STAGES.map((stage, idx) => {
              const status = stageStatuses.find((s) => s.id === stage.id);
              const isDone = Boolean(status?.done);
              const active = dockTab === stage.dockTab && (stage.id !== 'empty' || idx === 0);
              return (
                <div key={stage.id} className="flex shrink-0 items-center">
                  {idx > 0 && (
                    <ChevronRight
                      aria-hidden="true"
                      className="mx-0.5 h-2.5 w-2.5 shrink-0 text-slate-300 dark:text-slate-600"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDockTab(stage.dockTab);
                      setSelectedTool(stage.recommendedBlockId);
                      if (stage.id === 'test') handleSwitchMode('test');
                      if (stage.id === 'logic') setCodeSubTab('lisp');
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      active && studioMode === 'idea' && stage.id !== 'test'
                        ? 'bg-white text-sky-800 shadow-xs dark:bg-sky-500/20 dark:text-sky-200'
                        : stage.id === 'test' && studioMode === 'test'
                          ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                          : 'text-slate-500 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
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
                </div>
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
              onClick={() => setOllamaModalOpen(true)}
              title={`Configure Ollama (${ollamaStatus.model})`}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-violet-300 bg-violet-50/90 px-2 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  ollamaStatus.online === true
                    ? 'bg-emerald-500'
                    : ollamaStatus.online === false
                      ? 'bg-rose-500'
                      : 'bg-slate-400'
                }`}
              />
              <Cpu className="h-3 w-3" />
              <span className="hidden lg:inline">Ollama</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenIdeTab('package')}
              title="Open LOCAL_HOST_HARDWARE Build, USB Flash & Serial Monitor"
              className="inline-flex items-center gap-1 rounded border border-emerald-300/80 bg-emerald-50 px-2 py-1 font-mono text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
            >
              <Usb className="h-3 w-3" />
              <span className="hidden sm:inline">Flash</span>
            </button>

            <button
              type="button"
              onClick={() => setPanelsOpen(true)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LayoutGrid className="h-3 w-3" />
              <span className="hidden sm:inline">Panels</span>
            </button>

            <HeaderFileMenu
              onNewProject={handleResetClean}
              onOpenExamples={() => onNavigateSuite('examples')}
              onOpenProjectsModal={onOpenProjectsModal}
              onOpenSerialModal={onOpenSerialModal}
              onOpenOllamaModal={() => setOllamaModalOpen(true)}
              onOpenFlashPanel={() => onOpenIdeTab('package')}
              onDownloadZip={onDownloadZip}
              onDownloadPrintableSpec={onDownloadPrintableSpec ?? (() => onOpenSpecPanel?.())}
              onSaveProjectToDisk={onSaveProjectToDisk ?? (() => onOpenProjectsModal())}
              onOpenProjectFromDisk={onOpenProjectFromDisk ?? (() => onOpenProjectsModal())}
            />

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
          onOpenExamples={() => onNavigateSuite('examples')}
          onOpenSpec={onOpenSpecPanel}
          specScore={specDoc?.ratificationScore ?? null}
          isContractSealed={specDoc?.status === 'contract_sealed'}
        />

        {/* 3-ZONE RESIZABLE FULL-HEIGHT DESKTOP COCKPIT */}
        <main className="flex min-h-0 flex-1 flex-col gap-1.5 p-1.5 lg:flex-row lg:items-stretch lg:gap-0">
          {/* LEFT RAIL: 2·AI Whole App + 3·AI Sub-Components + Drag-Drop Drawers */}
          <aside className="flex min-h-0 shrink-0 flex-col gap-1.5 overflow-y-auto rounded-lg border border-slate-200/80 bg-white/88 p-2 backdrop-blur-md lg:mr-1.5 lg:w-[244px] dark:border-slate-800/80 dark:bg-[#0D121C]/88">
            {/* AI / Idea (Context-Aware for Selected Block + Spec Document) */}
            <section className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-400">
                  2 · AI Whole App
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
              <div className="flex flex-wrap items-center gap-1 font-mono text-[9px]">
                <span
                  className={`rounded px-1.5 py-0.5 font-semibold ${
                    selectedBlockContext
                      ? 'bg-sky-500/15 text-sky-800 dark:text-sky-300'
                      : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {selectedBlockContext
                    ? `${selectedBlockContext.coord} ${selectedBlockContext.label.slice(0, 14)}`
                    : 'Scope: whole app'}
                </span>
                {specDoc && (
                  <button
                    type="button"
                    onClick={onOpenSpecPanel}
                    className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                  >
                    Spec {specDoc.ratificationScore}%
                  </button>
                )}
              </div>
              <textarea
                aria-label="App idea prompt"
                value={ideaInput}
                onChange={(e) => {
                  setIdeaInput(e.target.value);
                  onChangeIdeaPrompt?.(e.target.value);
                }}
                rows={2}
                placeholder={
                  selectedBlockContext
                    ? `Refine ${selectedBlockContext.label}…`
                    : 'Idea for () → Spec → 5D…'
                }
                className="w-full resize-none rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
              <div className="flex items-center gap-1">
                <select
                  aria-label="Pipeline team selector"
                  value={pipelineTeamPick}
                  onChange={(e) => handleSelectPipelineTeam(e.target.value as PipelineTeamSelection)}
                  className="min-w-0 flex-1 rounded border border-violet-300/80 bg-violet-50/70 px-1.5 py-1 font-mono text-[9.5px] font-semibold text-violet-900 focus:border-violet-500 focus:outline-none dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200"
                >
                  <option value="all">All 3 Teams</option>
                  {studioTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onOpenIdeTab('teams')}
                  title="Open TEAMs panel to edit rosters, LLMs, notes & iterations"
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-violet-300/80 bg-white px-1.5 py-1 font-mono text-[9.5px] font-semibold text-violet-800 hover:bg-violet-50 dark:border-violet-500/40 dark:bg-[#0B0F17] dark:text-violet-200 dark:hover:bg-violet-500/20"
                >
                  <Users className="h-2.5 w-2.5" />
                  <span>TEAMs</span>
                </button>
              </div>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={() => void handleRunFullPipeline()}
                className="inline-flex items-center justify-center gap-1 rounded bg-violet-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-violet-500 disabled:opacity-50"
              >
                {aiBusy === 'pipeline' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Workflow className="h-3 w-3" />
                )}
                <span>() → UML Spec → 5D Pipeline</span>
              </button>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={() => void handleExplainWithStory()}
                title="Synthesize a step-by-step 5D Story for the current scope & question and present it in the bottom on-canvas bubble"
                className="inline-flex items-center justify-center gap-1.5 rounded border border-fuchsia-400/60 bg-fuchsia-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-fuchsia-500 disabled:opacity-50"
              >
                {aiBusy === 'explain' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <MessageSquareText className="h-3 w-3" />
                )}
                <span>Explain</span>
              </button>
              <PlanetConstitutionCard
                constitution={planetConstitution}
                audit={constitutionAudit}
                onOpen={() => setConstitutionModalOpen(true)}
              />
              <div className="pt-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                3 · AI Sub-Components
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { mode: 'idea', label: 'Build' },
                    { mode: 'handler', label: 'Handler' },
                    { mode: 'lisp_loop', label: 'Lisp' },
                    { mode: '6nf', label: '6NF' },
                  ] as const
                ).map((btn) => {
                  const attached = getStudioTeamById(studioTeams, actionTeamMap[btn.mode]);
                  return (
                    <button
                      key={btn.mode}
                      type="button"
                      disabled={aiBusy !== null}
                      onClick={() => handleRunAi(btn.mode)}
                      title={`${btn.label} · Team: ${attached.name}`}
                      className="inline-flex items-center justify-between gap-1 rounded border border-emerald-500/35 bg-emerald-50/90 px-1.5 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        {aiBusy === btn.mode ? (
                          <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3 shrink-0" />
                        )}
                        <span>{btn.label}</span>
                      </span>
                      <span className="shrink-0 rounded bg-emerald-600/15 px-1 py-0.2 font-mono text-[8px] font-bold text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200">
                        {attached.shortName}
                      </span>
                    </button>
                  );
                })}
              </div>
              {pipelineStages.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5 font-mono text-[9px]">
                  {pipelineStages.map((s) => (
                    <span
                      key={s.slotId ?? `${s.stage}_${s.step ?? 0}_${s.round ?? 0}`}
                      title={s.detail}
                      className={`rounded px-1 py-0.5 ${
                        s.state === 'running'
                          ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                          : s.state === 'done'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {s.label}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <hr className="border-slate-200/80 dark:border-slate-800/80" />

            {/* Searchable Collapsible Drag-and-Drop Component Drawers */}
            <section className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Components
                </span>
                <span className="font-mono text-[9px] text-slate-400">drag → stage</span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-slate-400" />
                <input
                  type="text"
                  aria-label="Filter component drawers"
                  value={drawerQuery}
                  onChange={(e) => setDrawerQuery(e.target.value)}
                  placeholder="Filter blocks, sensors..."
                  className="w-full rounded border border-slate-200 bg-white py-1 pl-6 pr-2 font-mono text-[10px] text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              {/* Drawer 1: Core Blocks */}
              <div className="rounded border border-slate-200/80 bg-white/60 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                <button
                  type="button"
                  onClick={() => setOpenDrawers((p) => ({ ...p, core: !p.core }))}
                  className="flex w-full items-center justify-between px-2 py-1 font-mono text-[10px] font-bold text-slate-700 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-slate-800/50"
                >
                  <span className="inline-flex items-center gap-1">
                    {openDrawers.core ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                    Core Blocks
                  </span>
                  <span className="text-[9px] font-normal text-slate-400">{VOXEL_PALETTE.length}</span>
                </button>
                {openDrawers.core && (
                  <div className="flex flex-col gap-1 border-t border-slate-200/70 p-1.5 dark:border-slate-800">
                    {VOXEL_PALETTE.filter(
                      (m) =>
                        !drawerQuery.trim() ||
                        m.short.toLowerCase().includes(drawerQuery.toLowerCase()) ||
                        m.name.toLowerCase().includes(drawerQuery.toLowerCase())
                    ).map((meta, idx) => {
                      const active = interactionMode === 'build' && !activeHolonBrush && selectedTool === meta.id;
                      const cls = meta.id > 0 ? classifyVoxelBlock(meta.id) : null;
                      return (
                        <div
                          key={meta.id}
                          draggable={meta.id > 0}
                          onDragStart={(e) => {
                            if (meta.id === 0) return;
                            e.dataTransfer.setData(BLOCK_DRAG_MIME, String(meta.id));
                            e.dataTransfer.setData('text/plain', `block:${meta.id}`);
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          onDoubleClick={() => {
                            if (meta.id > 0) handleQuickPlaceCoreBlock(meta.id);
                          }}
                          title={meta.id > 0 ? `Drag onto stage or double-click to place ${meta.name}` : 'Erase tool'}
                          className={`flex items-center gap-1 rounded border px-1.5 py-1 transition-colors ${
                            meta.id > 0 ? 'cursor-grab active:cursor-grabbing' : ''
                          } ${
                            active
                              ? 'border-sky-500 bg-sky-50/90 dark:bg-sky-500/15'
                              : 'border-slate-200/70 bg-white/80 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D121C]/80 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveHolonBrush(null);
                              setSelectedTool(meta.id);
                              setInteractionMode('build');
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-xs border border-black/15"
                              style={{ backgroundColor: meta.colorHex }}
                            />
                            <span className="truncate font-mono text-[10px] font-semibold text-slate-900 dark:text-slate-100">
                              {meta.short}
                            </span>
                            <span className="ml-auto font-mono text-[9px] text-slate-400">
                              {idx}
                            </span>
                          </button>
                          {cls && (
                            <button
                              type="button"
                              onClick={() => openBlockPreviewModal(meta.id)}
                              aria-label={`Open ${meta.short} modal`}
                              title={`Inspect ${meta.short} internals`}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white"
                            >
                              <Maximize2 className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Drawers 2–4: Sensors & IO, Qt<T> UI, Lisp / Logic */}
              {(
                [
                  { id: 'sensor', label: 'Sensors & IO', items: drawerHolons.sensor },
                  { id: 'ui', label: 'Qt<T> UI', items: drawerHolons.ui },
                  { id: 'lisp', label: 'Lisp / Logic', items: drawerHolons.lisp },
                ] as const
              ).map((drawer) => (
                <div
                  key={drawer.id}
                  className="rounded border border-slate-200/80 bg-white/60 dark:border-slate-800 dark:bg-[#0B0F17]/60"
                >
                  <button
                    type="button"
                    onClick={() => setOpenDrawers((p) => ({ ...p, [drawer.id]: !p[drawer.id] }))}
                    className="flex w-full items-center justify-between px-2 py-1 font-mono text-[10px] font-bold text-slate-700 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-slate-800/50"
                  >
                    <span className="inline-flex items-center gap-1">
                      {openDrawers[drawer.id] ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                      {drawer.label}
                    </span>
                    <span className="text-[9px] font-normal text-slate-400">{drawer.items.length}</span>
                  </button>
                  {openDrawers[drawer.id] && (
                    <div className="flex flex-col gap-1 border-t border-slate-200/70 p-1.5 dark:border-slate-800">
                      {drawer.items.length === 0 ? (
                        <span className="px-1 py-0.5 font-mono text-[9.5px] text-slate-400">
                          No matches
                        </span>
                      ) : (
                        drawer.items.map((item) => {
                          const isBrush = activeHolonBrush?.id === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData(HOLON_DRAG_MIME, item.id);
                                e.dataTransfer.setData('text/plain', item.id);
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              onClick={() => {
                                setActiveHolonBrush(item);
                                setSelectedTool(item.voxelBlockId);
                                setInteractionMode('build');
                              }}
                              onDoubleClick={() => {
                                setActiveHolonBrush(item);
                                setSelectedTool(item.voxelBlockId);
                                setInteractionMode('build');
                                handleQuickPlaceHolon(item);
                              }}
                              title={`${item.purpose} — drag onto 3D stage or double-click to place`}
                              className={`flex cursor-grab items-center gap-1.5 rounded border px-1.5 py-1 text-left transition-colors active:cursor-grabbing ${
                                isBrush
                                  ? 'border-emerald-500 bg-emerald-50/90 dark:bg-emerald-500/15'
                                  : 'border-slate-200/70 bg-white/80 hover:border-sky-400 dark:border-slate-800 dark:bg-[#0D121C]/80'
                              }`}
                            >
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: item.accentHex }}
                              />
                              <span className="min-w-0 flex-1 truncate font-mono text-[10px] font-semibold text-slate-800 dark:text-slate-100">
                                {item.holonName}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              ))}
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

          {/* CENTER HERO: Design Surface with integrated flowing toolbar */}
          <section className="relative flex min-h-[380px] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200/80 bg-white/40 backdrop-blur-xs lg:min-h-0 dark:border-slate-800/80 dark:bg-[#0A0E17]/40">
            {/* Integrated Design-Surface Toolbar */}
            <div
              role="toolbar"
              aria-label="Design surface controls"
              className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/80 px-2 py-1 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D121C]/80"
            >
              {/* Group 1: Depth / Interaction Tool / Epoch */}
              <div className="flex flex-wrap items-center gap-1.5">
                {isInternalView && (
                  <button
                    type="button"
                    onClick={() => setFlowPath((p) => p.slice(0, -1))}
                    title="Ascend to parent layer"
                    className="inline-flex items-center gap-0.5 rounded border border-sky-400/50 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-800 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-200"
                  >
                    <ArrowUp className="h-3 w-3" />
                    <span>Up</span>
                  </button>
                )}

                <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-[#0B0F17]">
                  <button
                    type="button"
                    aria-pressed={interactionMode === 'select'}
                    onClick={() => {
                      setInteractionMode('select');
                      setActiveHolonBrush(null);
                    }}
                    title="Select mode (S / 0)"
                    className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      interactionMode === 'select'
                        ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MousePointer2 className="h-3 w-3" />
                    <span>Sel</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={interactionMode === 'build'}
                    onClick={() => setInteractionMode('build')}
                    title="Build mode — click cells to place"
                    className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      interactionMode === 'build'
                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Box className="h-3 w-3" />
                    <span>Build</span>
                  </button>
                </div>

                <span aria-hidden="true" className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-700/80" />

                <div
                  role="group"
                  aria-label="Active epoch"
                  className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-[#0B0F17]"
                >
                  {([0, 1, 2, 3] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={activeT === t}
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
              </div>

              {/* Group 2: View Projection */}
              <div
                role="group"
                aria-label="Projection mode"
                className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-[#0B0F17]"
              >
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
                    aria-pressed={viewMode === m.id}
                    onClick={() => setViewMode(m.id)}
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      viewMode === m.id
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Group 3: Overlays + EPOC Specialist Rails */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  aria-pressed={showTubes}
                  onClick={() => setShowTubes((v) => !v)}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    showTubes
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-800 dark:text-sky-300'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400'
                  }`}
                >
                  Tubes
                </button>
                <button
                  type="button"
                  aria-pressed={showAllLabels}
                  onClick={() => setShowAllLabels((v) => !v)}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    showAllLabels
                      ? 'border-violet-500/50 bg-violet-500/15 text-violet-800 dark:text-violet-300'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400'
                  }`}
                >
                  {showAllLabels ? 'Labels' : 'Hover'}
                </button>
                <button
                  type="button"
                  aria-pressed={showOverlays}
                  onClick={() => setShowOverlays((v) => !v)}
                  className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    showOverlays
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400'
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>Proofs</span>
                </button>
                <button
                  type="button"
                  aria-pressed={renderStyle === 'morphism'}
                  onClick={() => setRenderStyle((m) => (m === 'morphism' ? 'classic' : 'morphism'))}
                  title="Toggle procedural 3D morphisms vs classic voxel cubes"
                  className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    renderStyle === 'morphism'
                      ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-800 dark:text-cyan-300'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{renderStyle === 'morphism' ? '3D Morphisms' : 'Classic'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={storyOpen}
                  onClick={() => setStoryOpen((v) => !v)}
                  title="Open Studio 5D Visual Story authoring & playback"
                  className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    storyOpen || storyPresentMode
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400'
                  }`}
                >
                  <Play className="h-3 w-3" />
                  <span>Story</span>
                </button>

                {epocPlanet && epocPlanet.specialists.length > 1 && (
                  <div className="flex items-center gap-0.5 border-l border-slate-200 pl-1.5 font-mono text-[9.5px] dark:border-slate-700/80">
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
                          title={`${sp.name} (slot ${sp.threadSlot}, core ${sp.core})`}
                          className="rounded border px-1 py-0.5 text-[9px] font-semibold transition-opacity"
                          style={{
                            borderColor: col,
                            color: sp.enabled ? col : undefined,
                            opacity: sp.enabled ? 1 : 0.45,
                          }}
                        >
                          s{sp.threadSlot}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="relative min-h-0 flex-1">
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
              showFlowBoard={false}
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
              onPlaceVoxel={handlePlaceNewBlock}
              onDropBlock={handlePlaceNewBlock}
              onBreakVoxel={(t, x, y, z) => {
                commitActiveWorld(setVoxel(displayWorld, t, x, y, z, 0));
              }}
              onSelectEpoch={(t) => setActiveT(t)}
              onDrillFlowNode={handleDrillFlowNode}
              onSelectBlock={(coord) => {
                setSelectedBlock(coord);
                if (coord) setDockTab('block');
              }}
              onDoubleClickBlock={handleEnterBlockCoord}
              onContextMenuBlock={(coord, clientX, clientY) => {
                setSelectedBlock(coord);
                setCtxMenu({ coord, clientX, clientY });
              }}
              onExplodeBlock={(coord) => {
                setNewPlacementKey(null);
                setExplodedBlock(coord);
              }}
              onDropHolon={handleDropHolon}
              onSelectHolon={(coord) => {
                setSelectedHolonCoord(coord);
              }}
              renderStyle={renderStyle}
              selectedTubeId={selectedTubeId}
              highlightedTubeIds={effectiveHighlightedTubeIds}
              focusBlockKeys={effectiveFocusBlockKeys}
              onSelectTube={(tubeId) => {
                setSelectedTubeId(tubeId);
                if (!tubeId) setTracedTubePath(null);
              }}
              activePulses={activePulses}
              cameraCommand={cameraCommand}
              cameraPoseRef={cameraPoseRef}
            />

            <TubeInspectorDrawer
              report={tubeReport}
              tracedPath={tracedTubePath}
              signalLog={signalLog}
              onClose={() => {
                setSelectedTubeId(null);
                setTracedTubePath(null);
              }}
              onFocusEndpoint={(coord) => {
                setActiveT(coord.t);
                setSelectedBlock(coord);
                const wx = Number(((coord.x - 1.5) * 1.12).toFixed(2));
                const wy = Number((coord.y * 1.06 + 0.5).toFixed(2));
                const wz = Number(((coord.z - 1.5) * 1.12).toFixed(2));
                setCameraCommand({
                  pos: [wx + 3.4, wy + 2.6, wz + 4.8],
                  target: [wx, wy, wz],
                  token: camTokenRef.current++,
                });
              }}
              onTracePath={() => {
                if (!selectedTubeId) return;
                setTracedTubePath((prev) =>
                  prev && prev.selectedTubeId === selectedTubeId
                    ? null
                    : traceTubePath(displayWorld, selectedTubeId)
                );
              }}
              onInjectPulse={(val) => {
                if (!selectedTubeId) return;
                fireTubePulse(selectedTubeId, val);
              }}
            />

            <Studio5dStoryPanel
              open={storyOpen}
              story={story}
              elapsedMs={storyElapsedMs}
              playing={storyPlaying}
              presentMode={storyPresentMode}
              storedUmlStories={umlModel?.visualStories ?? []}
              onClose={() => {
                setStoryOpen(false);
                setStoryPlaying(false);
              }}
              onTogglePlay={() => {
                if (story.beats.length === 0) return;
                setStoryPlaying((p) => {
                  const next = !p;
                  if (next && storyElapsedMs >= getStoryTotalDurationMs(story)) {
                    setStoryElapsedMs(0);
                    lastStoryBeatRef.current = -1;
                  }
                  return next;
                });
              }}
              onScrub={(ms) => {
                setStoryPlaying(false);
                setStoryElapsedMs(ms);
                const s = sampleStoryAtElapsed(story, ms);
                if (s.activeBeat) {
                  setActiveT(s.activeBeat.epochT);
                  setCameraCommand({
                    pos: s.cameraPos,
                    target: s.cameraTarget,
                    token: camTokenRef.current++,
                    instant: true,
                  });
                }
              }}
              onTogglePresentMode={() => setStoryPresentMode((v) => !v)}
              onOpenEditorFromPresent={() => {
                setStoryPresentMode(false);
                setStoryOpen(true);
              }}
              onCaptureBeat={handleCaptureStoryBeat}
              onAutoGenerate={() => {
                const next = autoGenerateStoryFromScene(displayWorld, appName, {
                  epochT: activeT,
                  lispSnippet: lispCode,
                  asmSnippet: asmCode,
                });
                setStory(next);
                setStoryElapsedMs(0);
                lastStoryBeatRef.current = -1;
                setStoryOpen(true);
              }}
              onSaveToUml={umlModel && onChangeUmlModel ? handleSaveStoryToUml : undefined}
              onLoadStory={(s, autoPresent) => handleLoadAndPresentStory(s, autoPresent)}
              onUpdateBeat={(id, patch) => setStory((prev) => updateStoryBeat(prev, id, patch))}
              onDeleteBeat={(id) => setStory((prev) => deleteStoryBeat(prev, id))}
              onDuplicateBeat={(id) => setStory((prev) => duplicateStoryBeat(prev, id))}
              onReorderBeat={(id, dir) => setStory((prev) => reorderStoryBeat(prev, id, dir))}
              onJumpToBeat={handleJumpToStoryBeat}
              onImportJson={(raw) => {
                const imported = importStoryJson(raw);
                if (!imported) return false;
                setStory(imported);
                setStoryElapsedMs(0);
                lastStoryBeatRef.current = -1;
                return true;
              }}
            />

            <HolonToolboxDrawer
              open={toolboxOpen}
              onClose={() => setToolboxOpen(false)}
              activeBrush={activeHolonBrush}
              onSelectBrush={(item) => {
                setActiveHolonBrush(item);
                if (item) {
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

            {/* Minimal Non-Overlapping Bottom Stack (tucked while Story Present comment bubble is active) */}
            {!(storyPresentMode && activeStorySample?.activeBeat) && (
            <div className="pointer-events-none absolute inset-x-2 bottom-2 z-20 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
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
                    title="Inspect active 5D hierarchy flow tree"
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
                <span
                  title="5D physical support & tautology resolution status"
                  className="rounded-md border border-slate-200/80 bg-white/95 px-2 py-1 font-mono text-[10px] font-semibold text-slate-700 dark:border-slate-700/80 dark:bg-[#0D121C]/95 dark:text-slate-300"
                >
                  {physicalReport.status === 'PASS' && tautReport.status === 'TAUT'
                    ? '5D OK'
                    : `${physicalReport.floatingCoords.length}↑ ${tautReport.conflictPairs.length}◇`}
                </span>
              </div>
              <div className="pointer-events-auto">
                <StudentSelfBadge
                  state={studentSelf}
                  onSeal={() => onStudentAcceptStar(studentSelf.lastEmit, studentSelf.lastCarrier ?? 'studio')}
                  onReject={() => onStudentRejectStar()}
                />
              </div>
            </div>
            )}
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
            <div className="flex shrink-0 items-stretch border-b border-slate-200/80 bg-slate-50/80 dark:border-slate-800/80 dark:bg-[#0B0F17]/80">
              <div
                role="tablist"
                aria-label="Inspector dock"
                className="grid flex-1 grid-cols-5"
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
              <button
                type="button"
                aria-label={isExpandedInspector ? 'Compact inspector panel' : 'Expand inspector panel left for dense code'}
                title={isExpandedInspector ? 'Compact right panel' : 'Expand right panel left for dense code'}
                onClick={() => {
                  if (isExpandedInspector) {
                    setInspectorWidth(INSPECTOR_DEFAULT_WIDTH);
                  } else {
                    const targetW = clampInspectorWidth(
                      Math.floor(window.innerWidth * 0.66),
                      window.innerWidth
                    );
                    setInspectorWidth(targetW);
                  }
                }}
                className="hidden shrink-0 items-center gap-1 border-l border-slate-200/80 px-2 font-mono text-[9.5px] font-semibold text-slate-600 hover:bg-white hover:text-sky-700 lg:inline-flex dark:border-slate-800 dark:text-slate-300 dark:hover:bg-[#0D121C] dark:hover:text-sky-300"
              >
                {isExpandedInspector ? (
                  <>
                    <ArrowRightFromLine className="h-3 w-3" />
                    <span>Compact</span>
                  </>
                ) : (
                  <>
                    <ArrowLeftToLine className="h-3 w-3" />
                    <span>Expand</span>
                  </>
                )}
              </button>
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
                  onOpenModal={(coord) => {
                    setNewPlacementKey(null);
                    setExplodedBlock(coord);
                  }}
                  onDeleteBlock={(coord) => {
                    commitActiveWorld(setVoxel(displayWorld, coord.t, coord.x, coord.y, coord.z, 0));
                    setSelectedBlock(null);
                    setSelectedHolonCoord(null);
                  }}
                  onTriggerHolonOnChange={handleTriggerHolonOnChange}
                  onApplySupport={() => commitActiveWorld(applyPhysicalSupport(displayWorld, config))}
                  onApplySeal={() => commitActiveWorld(applyTautologySeal(displayWorld))}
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
                  dense={isExpandedInspector}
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
          displayWorld,
          ctxMenu.coord.t,
          ctxMenu.coord.x,
          ctxMenu.coord.y,
          ctxMenu.coord.z
        );
        const match = isInternalView
          ? (() => {
              const child = findInternalChildAtCoord(
                activeFlowNode,
                ctxMenu.coord.t,
                ctxMenu.coord.x,
                ctxMenu.coord.y,
                ctxMenu.coord.z
              );
              return child ? { node: child, pathIds: [...flowTrail.map((n) => n.id), child.id] } : null;
            })()
          : resolveFlowNodeForVoxel(flowRoot, ctxMenu.coord, holonMeta);
        const subBlocks = match && !match.node.isTerminalOrigin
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
              ctxMenu.coord.y < 3 &&
              getVoxel(displayWorld, ctxMenu.coord.t, ctxMenu.coord.x, ctxMenu.coord.y + 1, ctxMenu.coord.z) === 0
            }
            onClose={() => setCtxMenu(null)}
            onSelect={() => {
              setSelectedBlock(ctxMenu.coord);
              setDockTab('block');
            }}
            onEnterFloor={subBlocks.length > 0 ? () => handleEnterBlockCoord(ctxMenu.coord) : undefined}
            onOpenModal={() => {
              setNewPlacementKey(null);
              setExplodedBlock(ctxMenu.coord);
            }}
            onOpenFullRoom={
              cls.linkedIdeTab !== 'voxel' ? () => onOpenIdeTab(cls.linkedIdeTab) : undefined
            }
            onForceMorph={(shape) => handleForceMorphBlock(ctxMenu.coord, shape)}
            onResetMorph={() => handleResetBlockMorph(ctxMenu.coord)}
            onTriggerLogic={() => handleTriggerBlockLogic(ctxMenu.coord)}
            onApplyGroundSupport={() => commitActiveWorld(applyPhysicalSupport(displayWorld, config))}
            onApplyTautSeal={() => commitActiveWorld(applyTautologySeal(displayWorld))}
            onDuplicateAbove={() => handleDuplicateBlockAbove(ctxMenu.coord)}
            onConvertType={(nextId) => handleConvertBlockType(ctxMenu.coord, nextId)}
            onCopyInfo={() => handleCopyBlockInfo(ctxMenu.coord)}
            onDelete={() => {
              commitActiveWorld(
                setVoxel(displayWorld, ctxMenu.coord.t, ctxMenu.coord.x, ctxMenu.coord.y, ctxMenu.coord.z, 0)
              );
              setSelectedBlock(null);
              setSelectedHolonCoord(null);
            }}
          />
        );
      })()}

      {/* Block Internals Exploded Modal */}
      {explodedBlock && (() => {
        const holonMeta = getHolonAt(displayWorld, explodedBlock.t, explodedBlock.x, explodedBlock.y, explodedBlock.z);
        const match = isInternalView
          ? (() => {
              const child = findInternalChildAtCoord(
                activeFlowNode,
                explodedBlock.t,
                explodedBlock.x,
                explodedBlock.y,
                explodedBlock.z
              );
              return child && !child.isTerminalOrigin
                ? { node: child, pathIds: [...flowTrail.map((n) => n.id), child.id] }
                : null;
            })()
          : resolveFlowNodeForVoxel(flowRoot, explodedBlock, holonMeta);
        const modalWidget =
          widgets.find(
            (w) =>
              (holonMeta?.linkedWidgetId && w.id === holonMeta.linkedWidgetId) ||
              (holonMeta?.linkedPartId && w.partId === holonMeta.linkedPartId) ||
              (holonMeta?.linkedQtClass && w.qtClass === holonMeta.linkedQtClass)
          ) ?? (explodedBlock.blockId === 2 ? widgets[0] : undefined);
        const explodedKey = holonCoordKey(explodedBlock.t, explodedBlock.x, explodedBlock.y, explodedBlock.z);
        return (
          <BlockInternalsModal
            exploded={explodedBlock}
            appName={appName}
            config={config}
            world={displayWorld}
            widgets={widgets}
            handlers={handlers}
            hwaStore={hwaStore}
            disk6nf={disk6nf}
            lispCode={lispCode}
            asmCode={asmCode}
            liveWidget={modalWidget}
            atomSummary={firstAtomSummary}
            isNewPlacement={newPlacementKey === explodedKey}
            onUpdateBlockSpec={(input) => handleUpdateBlockSpec(explodedBlock, input)}
            onForceMorph={(shape) => handleForceMorphBlock(explodedBlock, shape)}
            onResetMorph={() => handleResetBlockMorph(explodedBlock)}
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
            onClose={() => {
              setNewPlacementKey(null);
              setExplodedBlock(null);
            }}
            onChangeWorld={commitActiveWorld}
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
            specDigest={specDigest}
            selectedBlockContext={{
              coord: `[t=${explodedBlock.t},x=${explodedBlock.x},y=${explodedBlock.y},z=${explodedBlock.z}]`,
              blockId: explodedBlock.blockId,
              role: classifyVoxelBlock(explodedBlock.blockId).modalKind,
              label: holonMeta?.holonName || VOXEL_PALETTE[explodedBlock.blockId]?.name || `Block ${explodedBlock.blockId}`,
              layer: VOXEL_PALETTE[explodedBlock.blockId]?.short || 'HWA',
              linkedWidgetId: modalWidget?.id,
              linkedPartId: modalWidget?.partId ?? holonMeta?.linkedPartId,
              linkedQtClass: modalWidget?.qtClass ?? holonMeta?.linkedQtClass,
              summary: holonMeta?.purpose,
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-1.5 backdrop-blur-xs sm:p-2"
          onClick={() => setPanelsOpen(false)}
        >
          <div
            className="flex h-[96vh] max-h-[96vh] w-[98vw] max-w-none flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-[#0E131D]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex shrink-0 items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
              <div>
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                  Studio 5D Panels — Ordered by User Goal
                </span>
                <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  1 · Learn from Textbook &amp; Examples · 2 · Use AI to Build App · 3 · Build Manually + AI Sub-Components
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

            <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto pr-1 lg:grid-cols-3">
              {IDE_PANEL_GROUPS.map((group) => (
                <section
                  key={group.id}
                  className="flex flex-col rounded-lg border border-slate-200/80 bg-slate-50/50 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]/60"
                >
                  <div className="mb-2">
                    <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                      {group.title}
                    </h3>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {group.subtitle}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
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
                          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-sky-500 hover:bg-sky-50 dark:border-slate-800 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:border-sky-500/60 dark:hover:bg-sky-500/10"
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

            <div className="mt-2 flex shrink-0 flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2 dark:border-slate-800">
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
                  setOllamaModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-500/50 dark:bg-violet-500/15 dark:text-violet-200"
              >
                <Cpu className="h-3 w-3" />
                <span>Ollama Models</span>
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

      {/* Ollama Configuration Modal */}
      {ollamaModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ollama Configuration"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-1.5 backdrop-blur-xs sm:p-2"
          onClick={() => setOllamaModalOpen(false)}
        >
          <div
            className="h-[96vh] max-h-[96vh] w-[98vw] max-w-none overflow-y-auto rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <OllamaModelConfig
              onSaved={(saved: OllamaStudioConfig) => {
                setOllamaStatus((prev) => ({ ...prev, model: saved.model }));
                setStudioTeams(normalizeStudioTeams(saved.teams));
                setActionTeamMap(normalizeActionTeamMap(saved.actionTeamMap));
                setPipelineTeamPick(normalizePipelineTeamSelection(saved.activePipelineTeam));
                fetchOllamaHealth(saved.baseUrl)
                  .then((h) => setOllamaStatus({ online: h.aiConfigured, model: saved.model }))
                  .catch(() => setOllamaStatus({ online: false, model: saved.model }));
              }}
              onOpenTeams={() => onOpenIdeTab('teams')}
              onClose={() => setOllamaModalOpen(false)}
            />
          </div>
        </div>
      )}

      <PipelineProgressModal
        open={pipelineModalOpen}
        running={aiBusy !== null}
        title={pipelineModalTitle}
        idea={ideaInput.trim() || specDoc?.ideaPrompt || appName || 'ESP32 sensor node'}
        chip={config.chip}
        profile={config.profile}
        modelLabel={pipelineModelLabel}
        stageSteps={pipelineSteps}
        pipelineSteps={pipelineRoster}
        exactStages={pipelineExactStages}
        stages={pipelineStages}
        thinkingLog={pipelineThinkingLog}
        tokenLog={pipelineTokenLog}
        specReview={pipelineSpecReview}
        existingSpecVersion={specDoc?.version ?? null}
        visualReport={pipelineVisualReport}
        handoffs={pipelineHandoffs}
        debugLogEnabled={pipelineDebugLogEnabled}
        debugLogEntries={pipelineDebugLogEntries}
        stepTuningRecords={pipelineStepTuningRecords}
        startedAtMs={pipelineStartedAt}
        error={pipelineError}
        quorumState={pipelineQuorumState}
        attachedTeamLabel={pipelineAttachedTeamLabel}
        awaitingDecision={pipelineAwaitingDecision}
        onQuorumDecision={(decision) => quorumDecisionResolverRef.current?.(decision)}
        onStop={() => {
          if (quorumDecisionResolverRef.current) {
            quorumDecisionResolverRef.current('cancel');
          }
          pipelineAbortRef.current?.abort();
        }}
        onClose={() => {
          if (quorumDecisionResolverRef.current) {
            quorumDecisionResolverRef.current('cancel');
          }
          setPipelineModalOpen(false);
        }}
      />
      <PlanetConstitutionModal
        open={constitutionModalOpen}
        constitution={planetConstitution}
        world={displayWorld}
        config={config}
        epocPlanet={epocPlanet}
        teams={studioTeams}
        widgets={widgets}
        handlers={handlers}
        disk6nf={disk6nf}
        lispCode={lispCode}
        asmCode={asmCode}
        onChangeConstitution={(next) => setPlanetConstitution(next)}
        onSyncEpocPlanet={onChangePlanet}
        onClose={() => setConstitutionModalOpen(false)}
      />
    </div>
  );
}
