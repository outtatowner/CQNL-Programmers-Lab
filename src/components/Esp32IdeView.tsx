import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Box,
  Bug,
  Check,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FolderArchive,
  FolderOpen,
  Globe,
  GraduationCap,
  Layers,
  Monitor,
  Moon,
  PenTool,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_BOARD_MODULES,
  ESP32_CHIP_VARIANTS,
  ESP32_PROFILES,
  applyBoardModule,
  applyChipDefaultPins,
  applyMaxCapabilityConfig,
  estimateEsp32Budget,
  getEffectiveFlashMb,
  getEffectivePsramMb,
  getEffectiveVddSpiMv,
  getEsp32Chip,
  getEsp32Profile,
  validateEsp32Pins,
  type Esp32BoardConfig,
  type Esp32BoardModuleId,
  type Esp32ChipVariantId,
  type Esp32DisplayProfile,
  type Esp32Pins,
} from '../engine/esp32s3';
import {
  buildCalcTraceFrames,
  buildFb0FrameData,
  buildFlashPackageFiles,
  buildLiveLogicSummary,
  buildStoreZip,
  type DataTraceFrame,
} from '../engine/esp32_ide';
import { executeLabCode } from '../engine/lab';
import { type CalcOp, type UiHwaSpec } from '../engine/ui_hwa';
import { buildFb1FrameData, type FbBindTarget } from '../engine/qt_fb1';
import {
  clampWidgetToCircle,
  clampWidgetToScreen,
  generateWysiwygCode,
  type QtCanvasWidget,
} from '../engine/qt_wysiwyg';
import {
  type BeBlueprint,
} from '../engine/be_brainstorm';
import {
  buildTensor5dGraph,
  exportTraceManifestJson,
} from '../engine/tensor_5d';
import type { Studio5dStory } from '../engine/studio5d_story';
import {
  createDiskFromDataset,
  export6nfJson,
  generate6nfHeader,
  loadDiskFromStorage,
  putAtom6nf,
  retractAtom6nf,
  saveDiskToStorage,
  type Datastore6nfDiskState,
  type Datastore6nfValueType,
} from '../engine/datastore_6nf';
import {
  buildDefaultHandlersForWidgets,
  buildHandlersBundleHeader,
  compileAndTestHandler,
  reconcileHandlersWithWidgets,
  renameWidgetInHandlers,
  type HandlerEventType,
  type QtLispHandler,
} from '../engine/lisp_handlers';
import {
  buildFreenoveProjectBundle,
  generateFreenoveHeader,
} from '../engine/freenove_kit';
import {
  checkNetworkRadioCompat,
  createHardwareQtWidget,
  generateCqnlNativeHeader,
  generateCqnlNativeLispBindings,
} from '../engine/cqnl_native';
import {
  generateDeploymentGuide,
  generateHardwareAssemblyGuide,
  generateProjectBom,
} from '../engine/project_docs';
import {
  buildAllVirtualSensorHandlers,
  generateVirtualHandlersHeader,
  getVirtualProfileForWidget,
  simulateVirtualSensorStep,
  type VirtualInteractionVerb,
} from '../engine/sensor_handlers';
import { BeBrainstormPanel } from './BeBrainstormPanel';
import { CodeEditor } from './CodeEditor';
import { CodeHighlight, type CodeLang } from './CodeHighlight';
import { Datastore6nfPanel } from './Datastore6nfPanel';
import { EpocPlanetPanel } from './EpocPlanetPanel';
import { validatePeripheralBusConflicts } from '../engine/esp32_bus_validator';
import { Esp32Fb0Preview } from './Esp32Fb0Preview';
import { Esp32FlashPanel } from './Esp32FlashPanel';
import { Esp32GuidePanel } from './Esp32GuidePanel';
import { Esp32HttpFb0Panel } from './Esp32HttpFb0Panel';
import { Esp32PinoutTracer } from './Esp32PinoutTracer';
import { FreenoveKitPanel } from './FreenoveKitPanel';
import { HwaEditView } from './HwaEditView';
import { IdeDebuggerPanel } from './IdeDebuggerPanel';
import { LispHandlerEditor } from './LispHandlerEditor';
import { QtAppSurface } from './QtAppSurface';
import { QtWysiwygEditor } from './QtWysiwygEditor';
import { SensorSimPanel } from './SensorSimPanel';
import { OllamaModelConfig } from './OllamaModelConfig';
import { TeamsPanel } from './TeamsPanel';
import { ComponentsTextbookPanel } from './ComponentsTextbookPanel';
import { SpecDocumentPanel } from './SpecDocumentPanel';
import { CqnlNetProofPanel } from './CqnlNetProofPanel';
import {
  clearProjectAutosave,
  hasMeaningfulProjectState,
  loadProjectAutosave,
  markSessionClean,
  markSessionDirty,
  saveProjectAutosave,
  wasPreviousSessionDirty,
  type ProjectAutosaveEnvelope,
} from '../engine/project_autosave';
import {
  approveContractByAi,
  approveContractByHuman,
  buildSpecificationDocument,
  ensureSpecContractFields,
  reopenContractAsWorkingSpec,
  type SpecificationDocument,
} from '../engine/uml_spec_doc';
import {
  runSpecRefinementRound,
  type RecursivePipelineResult,
} from '../engine/recursive_pipeline';
import {
  buildCqnlNetProjectBundle,
  generateCqnlNetCppHeader,
  generateCqnlNetPerl5005Bridge,
  type CqnlNetProjectBundle,
} from '../engine/cqnl_net_ab';
import {
  compileUmlToScheme,
  createUmlPreset,
  deriveUmlModelFromLiveProject,
  mergeMaterializedWidgetsPreservingGeometry,
  type MaterializedUmlBundle,
  type UmlModel,
} from '../engine/uml_to_scheme';
import {
  cloneNapkinDoc,
  compileNapkinToReality,
  type NapkinCompiledReality,
  type NapkinSketchDoc,
} from '../engine/napkin_sketch';
import {
  createProjectId,
  deleteProjectFromStore,
  duplicateProjectInStore,
  listSavedProjects,
  parseProjectFile,
  saveProjectToStore,
  serializeProjectFile,
  type Esp32ProjectSnapshot,
} from '../engine/esp32_project';
import { Esp32ProjectModal } from './Esp32ProjectModal';
import { Esp32CqnlQtLibPanel } from './Esp32CqnlQtLibPanel';
import { NapkinSketchPanel } from './NapkinSketchPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { Quadbit5dIdePanel } from './Quadbit5dIdePanel';
import { CLEAN_STUDIO_APP_NAME, CLEAN_STUDIO_LISP } from '../engine/mc5d_flow_studio';
import {
  buildVoxelWorldFromAiApp,
  type NormalizedAiAppBundle,
} from '../engine/mc5d_block_modal';
import {
  hydrateReverseAtoms,
  mergeReverseEpocPlanet,
  reverseEngineerCppToStudio5d,
  type ReverseEngineeredResult,
} from '../engine/cpp_reverse_engineer';
import { compileLispToAsm } from '../engine/lisp';
import {
  createSeededHwaStore,
  prependHwaHolon,
  type HwaConsStore,
} from '../engine/hwa_cons';
import { buildEsp32CqnlQtLibraryFiles } from '../engine/esp32_cqnl_qt_lib';
import {
  createQuadbitLattice,
  emitQuadbit5dArtifacts,
  type QuadbitLattice5D,
} from '../engine/quadbit_5d';
import {
  createVoxelWorld,
  emitVoxelWorldHeader,
  exportEpochToQuadbitLattice,
  type VoxelWorld,
} from '../engine/voxel_world';
import { emitMc5dSelfHeader } from '../engine/mc5d_self';
import {
  emitIdeMc5dManifestHeader,
  formatPortalCoord,
  getPortalByTab,
  IDE_MC5D_EQUATIONS,
  type LiveIdeSnapshot,
} from '../engine/ide_mc5d_map';
import {
  clampPlanetCoresForChip,
  createEpocPlanet,
  createPlanetForGeneratedApp,
  deriveEpocPlanetSpec,
  emitEpocManifestJson,
  emitEpocPlanetHeader,
  emitEpocPlanetSpecMarkdown,
  evaluateEpocQuorum,
  getMaxEpocSpecialists,
  projectPlanetToVoxelCells,
  type EpocPlanet,
  type EpocPlanetScope,
} from '../engine/epoc_planet';
import { validateLiveProject } from '../engine/live_validation';
import {
  issuesToToasts,
  LiveValidationToasts,
  type ValidationToastItem,
} from './LiveValidationToasts';
import { buildOscilloscopeTrace } from '../engine/oscilloscope_5d';
import { buildScopeCrosswireMetrics } from '../engine/scope_crosswire';
import { DevFbPreviewModal } from './DevFbPreviewModal';
import { ManifoldBackdrop5d } from './ManifoldBackdrop5d';
import { NerdyAppHeaderExpr } from './NerdyAppHeaderExpr';
import { OscilloscopeDebuggerView } from './OscilloscopeDebuggerView';
import { ScopePanelFrame } from './ScopePanelFrame';
import { HeaderFileMenu } from './HeaderFileMenu';
import { StudioScopeNavBar } from './StudioScopeNavBar';
import {
  buildPrintableSpecHtml,
  openCqnlProject,
  sealCqnlProject,
  type CqnlProjectWorkingSet,
} from '../engine/cqnl_project_bundle';
import type { ActiveTab } from './TopBar';
import type { GuideIdeTab } from '../engine/esp32_guide';

import {
  EMPTY_APP_NAME,
  EMPTY_UI_SPEC,
  INITIAL_CALC,
  downloadBytes,
  filePathToLang,
  type CalcState,
  type IdeTab,
} from './esp32/esp32IdeHelpers';

export type { IdeTab };

const Mc5dFlowStudio = lazy(() =>
  import('./Mc5dFlowStudio').then((m) => ({ default: m.Mc5dFlowStudio }))
);
const VoxelMinecraftIdePanel = lazy(() =>
  import('./VoxelMinecraftIdePanel').then((m) => ({ default: m.VoxelMinecraftIdePanel }))
);
const Tensor5dView = lazy(() =>
  import('./Tensor5dView').then((m) => ({ default: m.Tensor5dView }))
);
const Narrative3dtView = lazy(() =>
  import('./Narrative3dtView').then((m) => ({ default: m.Narrative3dtView }))
);
const UmlSchemeStudio = lazy(() =>
  import('./UmlSchemeStudio').then((m) => ({ default: m.UmlSchemeStudio }))
);

function LensFallback({ label }: { label: string }) {
  return (
    <div className="flex min-h-[280px] flex-1 items-center justify-center rounded-lg border border-slate-200 bg-white/80 p-6 font-mono text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17]/80 dark:text-slate-400">
      Loading {label}…
    </div>
  );
}

interface Esp32IdeViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  initialIdeTab?: IdeTab;
  initialCqnlNetRole?: 'node_a' | 'node_b';
  initialGeneratedApp?: RecursivePipelineResult | null;
  onConsumeGeneratedApp?: () => void;
  onNavigate: (tab: Exclude<ActiveTab, 'esp32ide'>) => void;
  onOpenBookChapter?: (chapterId?: string) => void;
  completedGuideLabIds: string[];
  completedGuideSteps: Record<string, string[]>;
  onToggleGuideLab: (labId: string) => void;
  onToggleGuideStep: (labId: string, stepKey: string) => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

export function Esp32IdeView({
  theme,
  onToggleTheme,
  initialIdeTab = 'studio',
  initialCqnlNetRole,
  initialGeneratedApp,
  onConsumeGeneratedApp,
  onNavigate,
  onOpenBookChapter,
  completedGuideLabIds,
  completedGuideSteps,
  onToggleGuideLab,
  onToggleGuideStep,
  onLoadInWorkbench,
}: Esp32IdeViewProps) {
  const initialEmptyBundle = useMemo(
    () => generateWysiwygCode([], EMPTY_APP_NAME, DEFAULT_ESP32_CONFIG.profile),
    []
  );
  const [ideTab, setIdeTab] = useState<IdeTab>(initialIdeTab);
  const [recoveryBanner, setRecoveryBanner] = useState<{
    envelope: ProjectAutosaveEnvelope;
    crashed: boolean;
  } | null>(null);
  const [lastAutosaveAt, setLastAutosaveAt] = useState<string | null>(null);
  const autosaveBootCheckedRef = useRef(false);
  const latestWorkingSetRef = useRef<CqnlProjectWorkingSet | null>(null);
  const latestIdeTabRef = useRef<IdeTab>(initialIdeTab);
  latestIdeTabRef.current = ideTab;
  const [config, setConfig] = useState<Esp32BoardConfig>(() => ({
    ...DEFAULT_ESP32_CONFIG,
    pins: { ...DEFAULT_ESP32_CONFIG.pins },
  }));
  const [uiSpec, setUiSpec] = useState<UiHwaSpec>(() => ({ ...EMPTY_UI_SPEC, widgets: [] }));
  const [lispCode, setLispCode] = useState<string>(CLEAN_STUDIO_LISP);
  const [asmCode, setAsmCode] = useState<string>(() => initialEmptyBundle.asm);
  const [logicMode, setLogicMode] = useState<'lisp' | 'asm'>('lisp');
  const [displaySource, setDisplaySource] = useState<'calc' | 'code'>('code');
  const [wysiwygAppName, setWysiwygAppName] = useState<string>(EMPTY_APP_NAME);
  const [wysiwygWidgets, setWysiwygWidgets] = useState<QtCanvasWidget[]>([]);
  const [appliedAppName, setAppliedAppName] = useState<string>(EMPTY_APP_NAME);
  const [appliedWidgets, setAppliedWidgets] = useState<QtCanvasWidget[]>([]);
  const [ideaPrompt, setIdeaPrompt] = useState<string>('');
  const [fbBindTarget, setFbBindTarget] = useState<FbBindTarget>('fb1');
  const [qtLayoutCpp, setQtLayoutCpp] = useState<string>(() => initialEmptyBundle.cpp);
  const [fb0Epoch, setFb0Epoch] = useState<number>(0);
  const [customOutOverride, setCustomOutOverride] = useState<string | null>(null);
  const [calc, setCalc] = useState<CalcState>(INITIAL_CALC);
  const [activeTraceStep, setActiveTraceStep] = useState<number>(3);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('src/main.cpp');
  const [fileOverrides, setFileOverrides] = useState<Record<string, string>>({});
  const [customFiles, setCustomFiles] = useState<Array<{ path: string; content: string }>>([]);
  const [addingCustomFile, setAddingCustomFile] = useState(false);
  const [newCustomFilePath, setNewCustomFilePath] = useState('src/custom_hook.hpp');
  const [copiedFile, setCopiedFile] = useState(false);
  const [lastReverseSync, setLastReverseSync] = useState<{
    filePath: string;
    result: ReverseEngineeredResult;
  } | null>(null);
  const [handlers, setHandlers] = useState<QtLispHandler[]>([]);
  const [focusHandlerWidgetId, setFocusHandlerWidgetId] = useState<string | null>(null);
  const [focusHandlerId, setFocusHandlerId] = useState<string | null>(null);
  const [focusWysiwygWidgetId, setFocusWysiwygWidgetId] = useState<string | null>(null);
  const [fsmStateId, setFsmStateId] = useState<string>('BOOT');
  const [lastFiredEdgeId, setLastFiredEdgeId] = useState<string | null>(null);
  const [handlerFireLog, setHandlerFireLog] = useState<string[]>([]);
  const [disk6nf, setDisk6nf] = useState<Datastore6nfDiskState>(() => createDiskFromDataset('empty'));
  const [hwaStore, setHwaStore] = useState<HwaConsStore>(() => createSeededHwaStore(64));
  const [quadbitLattice, setQuadbitLattice] = useState<QuadbitLattice5D>(() =>
    createQuadbitLattice('vacuum', EMPTY_APP_NAME, 0)
  );
  const [voxelWorld, setVoxelWorld] = useState<VoxelWorld>(() =>
    createVoxelWorld('flat_world')
  );
  const [epocPlanet, setEpocPlanet] = useState<EpocPlanet>(() =>
    createEpocPlanet('empty', EMPTY_APP_NAME)
  );
  const [umlModel, setUmlModel] = useState<UmlModel>(() => createUmlPreset('empty'));
  const [projectScope, setProjectScope] = useState<EpocPlanetScope>('single');
  const [toasts, setToasts] = useState<ValidationToastItem[]>([]);
  const lastValidationSigRef = useRef<string>('');
  const hadValidationErrRef = useRef<boolean>(false);
  const [activeKitProjectId, setActiveKitProjectId] = useState<string | null>(null);
  const [napkinDoc, setNapkinDoc] = useState<NapkinSketchDoc>(() => ({
    title: EMPTY_APP_NAME,
    note: '',
    strokes: [],
    stamps: [],
    wires: [],
  }));
  const [savedProjects, setSavedProjects] = useState<Esp32ProjectSnapshot[]>(() =>
    listSavedProjects()
  );
  const [projectModalTab, setProjectModalTab] = useState<'projects' | 'serial' | null>(null);
  const [fbModalOpen, setFbModalOpen] = useState(false);
  const [ollamaModalOpen, setOllamaModalOpen] = useState(false);
  const [specDoc, setSpecDoc] = useState<SpecificationDocument | null>(null);
  const [specModalOpen, setSpecModalOpen] = useState(false);
  const [specRefining, setSpecRefining] = useState(false);
  const [pendingStoryToPresent, setPendingStoryToPresent] = useState<Studio5dStory | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const virtualStepRef = useRef<Record<string, number>>({});
  const widgetsRef = useRef<QtCanvasWidget[]>(wysiwygWidgets);
  widgetsRef.current = wysiwygWidgets;
  const handlersRef = useRef<QtLispHandler[]>(handlers);
  handlersRef.current = handlers;

  const updateDisk = useCallback((updater: (prev: Datastore6nfDiskState) => Datastore6nfDiskState) => {
    setDisk6nf((prev) => {
      const next = updater(prev);
      saveDiskToStorage(next);
      return next;
    });
  }, []);

  const executeHandlerRuntime = useCallback(
    (handler: QtLispHandler, source: 'fsm' | 'display') => {
      const res = compileAndTestHandler(handler);
      if (res.dbWrites.length > 0) {
        updateDisk((prev) => res.dbWrites.reduce((acc, w) => putAtom6nf(acc, w), prev));
      }
      if (res.widgetUpdates.length > 0) {
        setWysiwygWidgets((prev) => {
          let next = prev;
          for (const u of res.widgetUpdates) {
            next = next.map((w) => (w.id === u.targetWidgetId ? { ...w, value: u.value } : w));
          }
          return next;
        });
        setAppliedWidgets((prev) => {
          let next = prev;
          for (const u of res.widgetUpdates) {
            next = next.map((w) => (w.id === u.targetWidgetId ? { ...w, value: u.value } : w));
          }
          return next;
        });
        // If a display widget (QLCDNumber / QLineEdit) was updated, drive the live readout directly
        const dispTarget = res.widgetUpdates.find((u) => {
          const w = appliedWidgets.find((item) => item.id === u.targetWidgetId);
          return w?.qtClass === 'QLCDNumber' || w?.qtClass === 'QLineEdit';
        });
        if (dispTarget) {
          setCustomOutOverride(dispTarget.value);
        }
      }
      // If the handler emitted output (e.g. #title.onClick with emit block), reflect it on live display readout
      const lastEmitted = res.output[res.output.length - 1];
      if (lastEmitted !== undefined) {
        setCustomOutOverride(lastEmitted);
        setCalc((prev) => ({
          ...prev,
          lastTrace: `#${handler.widgetId}.${handler.event} => ${lastEmitted}`,
        }));
      }
      setFsmStateId(handler.targetState || 'ACTIVE');
      setLastFiredEdgeId(`edge_${handler.id}`);
      setFb0Epoch((e) => e + 1);
      const srcTag = source === 'display' ? '[display]' : '[fsm]';
      const msg = `${srcTag} ${handler.widgetId}.${handler.event}: ${handler.fromState} -> ${handler.targetState} · ${res.asmLines.length} ops · OUT ${res.output.join(',') || '()'}${
        res.dbWrites.length > 0 ? ` · +${res.dbWrites.length} 6NF disk` : ''
      }`;
      setHandlerFireLog((prev) => [msg, ...prev.slice(0, 7)]);
    },
    [appliedWidgets, updateDisk]
  );

  const handleGenerateVirtualHandlers = useCallback(() => {
    setHandlers((prev) => {
      const next = buildAllVirtualSensorHandlers(wysiwygWidgets, prev);
      const added = next.length - prev.length;
      setHandlerFireLog((log) => [
        added > 0
          ? `[virtual] Generated ${added} virtual sensor handler${added === 1 ? '' : 's'} (${next.length} total).`
          : '[virtual] All bound hardware parts already have virtual handlers.',
        ...log.slice(0, 7),
      ]);
      return next;
    });
    setFb0Epoch((e) => e + 1);
  }, [wysiwygWidgets]);

  const handleSimulateVirtualStep = useCallback(
    (widgetId: string, verb?: VirtualInteractionVerb): string | null => {
      const sourceList = wysiwygWidgets.length > 0 ? wysiwygWidgets : appliedWidgets;
      const widget = sourceList.find((w) => w.id === widgetId);
      if (!widget) return null;
      const profile = getVirtualProfileForWidget(widget);
      if (!profile) return null;
      const activeVerb = verb && profile.verbs.includes(verb) ? verb : profile.defaultVerb;
      const stepKey = `${widgetId}::${activeVerb}`;
      const stepIdx = virtualStepRef.current[stepKey] ?? 0;
      const sim = simulateVirtualSensorStep(widget, activeVerb, stepIdx, sourceList);
      if (!sim) return null;
      virtualStepRef.current[stepKey] = stepIdx + 1;

      const applyUpdates = (list: QtCanvasWidget[]) =>
        list.map((w) => {
          if (w.id === widgetId) return { ...w, value: sim.nextValue };
          const linked = sim.targetWidgetUpdates.find((u) => u.targetWidgetId === w.id);
          return linked ? { ...w, value: linked.value } : w;
        });

      setWysiwygWidgets((prev) => {
        const next = applyUpdates(prev);
        widgetsRef.current = next;
        return next;
      });
      setAppliedWidgets(applyUpdates);

      if (sim.dbWrites.length > 0) {
        updateDisk((prev) =>
          sim.dbWrites.reduce(
            (acc, w) =>
              putAtom6nf(acc, {
                entityType: w.entityType,
                entityId: w.entityId,
                attr: w.attr,
                value: w.value,
                valueType: /^-?\d+$/.test(w.value) ? 'int' : 'text',
              }),
            prev
          )
        );
      }

      setCustomOutOverride(sim.displayValue);
      setCalc((prev) => ({
        ...prev,
        lastTrace: `#${widgetId}.${activeVerb} · ${sim.sampleLabel}`,
      }));
      setFsmStateId(sim.handler.targetState);
      setLastFiredEdgeId(`edge_${sim.handler.id}`);
      setFb0Epoch((e) => e + 1);
      setHandlerFireLog((prev) => [sim.trace, ...prev.slice(0, 7)]);
      return sim.trace;
    },
    [appliedWidgets, updateDisk, wysiwygWidgets]
  );

  const handleTriggerWidgetEvent = useCallback(
    (widgetId: string, event: HandlerEventType): boolean => {
      const matching = handlers.filter((h) => h.widgetId === widgetId && h.event === event);
      if (matching.length === 0) return false;
      for (const h of matching) {
        executeHandlerRuntime(h, 'display');
      }
      return true;
    },
    [handlers, executeHandlerRuntime]
  );

  const handleResetFsm = useCallback(() => {
    setFsmStateId('BOOT');
    setLastFiredEdgeId(null);
    setHandlerFireLog(['Reset state machine to BOOT.']);
  }, []);

  const handleStepEpoch = useCallback(() => {
    setFb0Epoch((e) => e + 1);
  }, []);

  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const pinIssues = useMemo(() => validateEsp32Pins(config), [config]);
  const busIssues = useMemo(
    () => validatePeripheralBusConflicts(config, wysiwygWidgets),
    [config, wysiwygWidgets]
  );
  const [codeJumpTarget, setCodeJumpTarget] = useState<{ line: number; col?: number; token: number } | null>(null);
  const budget = useMemo(() => estimateEsp32Budget(config), [config]);
  const radioWarnings = useMemo(() => {
    const out: string[] = [];
    for (const w of wysiwygWidgets) {
      const check = checkNetworkRadioCompat(w.qtClass, config);
      if (!check.ok && check.warning && !out.includes(check.warning)) {
        out.push(check.warning);
      }
    }
    return out;
  }, [wysiwygWidgets, config]);

  const activeSource = logicMode === 'lisp' ? lispCode : asmCode;
  const logicExec = useMemo(
    () => executeLabCode(activeSource, logicMode),
    [activeSource, logicMode]
  );

  const tracePacket = useMemo(
    () => buildCalcTraceFrames(config, calc.lastOp, calc.lastA, calc.lastB),
    [config, calc.lastOp, calc.lastA, calc.lastB]
  );

  const frames: DataTraceFrame[] = tracePacket.frames;
  const clampedStep = Math.max(0, Math.min(frames.length - 1, activeTraceStep));

  const effectiveLisp = lispCode;
  const effectiveAsm = logicMode === 'asm' ? asmCode : logicExec.asm || asmCode;

  const liveSummary = useMemo(
    () =>
      buildLiveLogicSummary({
        mode: logicMode,
        lispSource: effectiveLisp,
        asmSource: effectiveAsm,
        output: logicExec.output,
        cycles: logicExec.cycles,
        heapCells: logicExec.heapCells,
        errors: logicExec.errors.map((e) => e.message),
        fallbackName: uiSpec.name,
      }),
    [logicMode, effectiveLisp, effectiveAsm, logicExec, uiSpec.name]
  );

  const effectiveDisplayValue =
    customOutOverride !== null
      ? customOutOverride
      : displaySource === 'code' && liveSummary.primaryValue !== null
        ? liveSummary.primaryValue
        : calc.display;

  const fb0Frame = useMemo(
    () => buildFb0FrameData(config, liveSummary, effectiveDisplayValue, fb0Epoch),
    [config, liveSummary, effectiveDisplayValue, fb0Epoch]
  );

  const fb1Frame = useMemo(
    () => buildFb1FrameData(config, appliedWidgets, effectiveDisplayValue, fb0Epoch),
    [config, appliedWidgets, effectiveDisplayValue, fb0Epoch]
  );

  const hasUnappliedWysiwyg = useMemo(
    () =>
      wysiwygAppName !== appliedAppName ||
      JSON.stringify(wysiwygWidgets) !== JSON.stringify(appliedWidgets),
    [wysiwygAppName, appliedAppName, wysiwygWidgets, appliedWidgets]
  );

  const datastoreHeaderCpp = useMemo(
    () => generate6nfHeader(disk6nf, appliedAppName),
    [disk6nf, appliedAppName]
  );
  const datastoreDatasetJson = useMemo(() => export6nfJson(disk6nf), [disk6nf]);
  const handlersHeaderCpp = useMemo(
    () =>
      `${buildHandlersBundleHeader(handlers, appliedAppName, config.profile)}\n${generateVirtualHandlersHeader(
        appliedWidgets,
        appliedAppName
      )}`,
    [handlers, appliedWidgets, appliedAppName, config.profile]
  );
  const freenoveHeaderCpp = useMemo(
    () => generateFreenoveHeader(activeKitProjectId ?? undefined),
    [activeKitProjectId]
  );
  const cqnlNativeHeaderCpp = useMemo(
    () => generateCqnlNativeHeader(appliedAppName, appliedWidgets, config),
    [appliedAppName, appliedWidgets, config]
  );
  const cqnlNativeLisp = useMemo(
    () => generateCqnlNativeLispBindings(appliedAppName, appliedWidgets),
    [appliedAppName, appliedWidgets]
  );

  const trace5dGraph = useMemo(
    () =>
      buildTensor5dGraph({
        appName: appliedAppName,
        profileLabel: meta.label,
        profileId: config.profile,
        widgets: appliedWidgets,
        handlers,
        lispCode: effectiveLisp,
        asmLines: liveSummary.asmLines,
        cycles: logicExec.cycles,
        heapCells: logicExec.heapCells,
        vmOutput: logicExec.output,
        disk: disk6nf,
        appChecksumHex: liveSummary.checksumHex,
        ideaPrompt,
      }),
    [
      appliedAppName,
      meta.label,
      config.profile,
      appliedWidgets,
      handlers,
      effectiveLisp,
      liveSummary.asmLines,
      liveSummary.checksumHex,
      logicExec.cycles,
      logicExec.heapCells,
      logicExec.output,
      disk6nf,
      ideaPrompt,
    ]
  );

  const traceManifestJson = useMemo(() => exportTraceManifestJson(trace5dGraph), [trace5dGraph]);
  const napkinCompiledForExport = useMemo(
    () => compileNapkinToReality(napkinDoc, config),
    [napkinDoc, config]
  );

  const liveIdeSnapshot = useMemo<LiveIdeSnapshot>(
    () => ({
      appName: appliedAppName,
      widgetCount: appliedWidgets.length,
      handlerCount: handlers.length,
      asmLines: liveSummary.asmLines.length,
      atomCount: disk6nf.atoms.length,
      hwaCount: hwaStore.count,
    }),
    [appliedAppName, appliedWidgets.length, handlers.length, liveSummary.asmLines.length, disk6nf.atoms.length, hwaStore.count]
  );

  const esp32CqnlQtLibFiles = useMemo(() => {
    const baseLib = buildEsp32CqnlQtLibraryFiles(config, hwaStore, appliedAppName, appliedWidgets);
    const q5 = emitQuadbit5dArtifacts(quadbitLattice, config);
    const voxelCpp = emitVoxelWorldHeader(voxelWorld, config);
    const mc5dSelfCpp = emitMc5dSelfHeader(voxelWorld, config, hwaStore);
    const ideMc5dCpp = emitIdeMc5dManifestHeader(liveIdeSnapshot, config);
    return [
      ...baseLib,
      { path: 'include/esp32_cqnl_quadbit5d.hpp', content: q5.cppHeader },
      { path: 'include/esp32_cqnl_voxel4d.hpp', content: voxelCpp },
      { path: 'include/esp32_cqnl_mc5d_self.hpp', content: mc5dSelfCpp },
      { path: 'include/esp32_cqnl_ide_mc5d.hpp', content: ideMc5dCpp },
    ];
  }, [config, hwaStore, appliedAppName, appliedWidgets, quadbitLattice, voxelWorld, liveIdeSnapshot]);

  const bomReport = useMemo(
    () => generateProjectBom(config, appliedWidgets, appliedAppName),
    [config, appliedWidgets, appliedAppName]
  );

  const assemblyGuideMd = useMemo(
    () => generateHardwareAssemblyGuide(config, appliedWidgets, appliedAppName),
    [config, appliedWidgets, appliedAppName]
  );

  const epocPlanetSpec = useMemo(
    () =>
      deriveEpocPlanetSpec(epocPlanet, config, {
        widgetCount: appliedWidgets.length,
        handlerCount: handlers.length,
        atomCount: disk6nf.atoms.length,
      }),
    [epocPlanet, config, appliedWidgets.length, handlers.length, disk6nf.atoms.length]
  );

  const planetSpecMd = useMemo(
    () => emitEpocPlanetSpecMarkdown(epocPlanetSpec, epocPlanet),
    [epocPlanetSpec, epocPlanet]
  );

  const deploymentGuideMd = useMemo(
    () =>
      generateDeploymentGuide(config, appliedWidgets, {
        appName: liveSummary.appName,
        mode: liveSummary.mode,
        asmOps: liveSummary.asmLines.length,
        checksumHex: liveSummary.checksumHex,
        outputPreview: liveSummary.output.join(' | ') || '(none)',
        planetSpecSummary: epocPlanetSpec.summary,
        planetBoundCount: epocPlanetSpec.enabledCount,
        planetCapabilities: epocPlanetSpec.aggregatedCapabilities,
      }),
    [config, appliedWidgets, liveSummary, epocPlanetSpec]
  );

  const epocHeaderCpp = useMemo(
    () => emitEpocPlanetHeader(epocPlanet, config),
    [epocPlanet, config]
  );

  const epocManifestJson = useMemo(
    () => emitEpocManifestJson(epocPlanet, config),
    [epocPlanet, config]
  );

  const liveValidation = useMemo(
    () =>
      validateLiveProject({
        config,
        world: voxelWorld,
        widgets: appliedWidgets,
        epocPlanet,
        codeErrors: logicExec.errors.map((e) => e.message),
      }),
    [config, voxelWorld, appliedWidgets, epocPlanet, logicExec.errors]
  );

  useEffect(() => {
    if (liveValidation.signature === lastValidationSigRef.current) return;
    lastValidationSigRef.current = liveValidation.signature;
    if (liveValidation.issues.length > 0) {
      hadValidationErrRef.current = true;
      setToasts(issuesToToasts(liveValidation.issues));
    } else if (hadValidationErrRef.current) {
      hadValidationErrRef.current = false;
      setToasts([
        {
          id: `valid-ok-${Date.now().toString(36)}`,
          severity: 'ok',
          source: '5D · Validated',
          message: 'All live checks passed across 5D, Qt<T>, GPIO, Code, and EPOC.',
        },
      ]);
    }
  }, [liveValidation]);

  const handleDismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleChangeVoxelWorld = useCallback((nextWorld: VoxelWorld) => {
    setVoxelWorld(nextWorld);
    setQuadbitLattice((prev) => ({
      ...exportEpochToQuadbitLattice(nextWorld, 0),
      name: nextWorld.name || prev.name,
    }));
  }, []);

  const handleChangeEpocPlanet = useCallback(
    (next: EpocPlanet, forceProjectTo5d = true) => {
      setEpocPlanet(next);
      if (forceProjectTo5d) {
        const projected: VoxelWorld = {
          name: next.name || voxelWorld.name,
          revision: voxelWorld.revision + 1,
          cells: projectPlanetToVoxelCells(next) as VoxelWorld['cells'],
        };
        setVoxelWorld(projected);
        setQuadbitLattice({
          ...exportEpochToQuadbitLattice(projected, 0),
          name: projected.name,
        });
      }
      setFb0Epoch((e) => e + 1);
    },
    [voxelWorld.name, voxelWorld.revision]
  );

  const handleChangeProjectScope = useCallback(
    (nextScope: EpocPlanetScope) => {
      setProjectScope(nextScope);
      if (nextScope === 'planet' && epocPlanet.specialists.length <= 1) {
        const expanded = createPlanetForGeneratedApp(appliedAppName, 'planet', config, {
          hasSensors: appliedWidgets.some((w) => Boolean(w.partId)),
          hasDisplay: meta.hasScreen,
          handlerCount: handlers.length,
          lispCode: effectiveLisp,
        });
        handleChangeEpocPlanet(expanded, true);
      } else if (nextScope === 'single' && epocPlanet.specialists.length > 1) {
        const single = createPlanetForGeneratedApp(appliedAppName, 'single', config, {
          lispCode: effectiveLisp,
        });
        handleChangeEpocPlanet(single, true);
      }
    },
    [
      epocPlanet.specialists.length,
      appliedAppName,
      config,
      appliedWidgets,
      meta.hasScreen,
      handlers.length,
      effectiveLisp,
      handleChangeEpocPlanet,
    ]
  );

  const [pendingWorkspaceConfirm, setPendingWorkspaceConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  const effectiveUmlModel = useMemo(
    () =>
      deriveUmlModelFromLiveProject({
        appName: wysiwygAppName || appliedAppName,
        ideaPrompt,
        widgets: wysiwygWidgets,
        handlers,
        lispCode: effectiveLisp,
        disk6nf,
        epocPlanet,
        config,
        existingModel: umlModel,
      }),
    [
      wysiwygAppName,
      appliedAppName,
      ideaPrompt,
      wysiwygWidgets,
      handlers,
      effectiveLisp,
      disk6nf,
      epocPlanet,
      config,
      umlModel,
    ]
  );

  const handleMaterializeUml = useCallback(
    (
      bundle: MaterializedUmlBundle,
      targetView: 'studio' | 'epoc' | 'wysiwyg',
      spec?: SpecificationDocument,
      replaceAll = false
    ) => {
      if (spec) setSpecDoc(spec);
      handleChangeEpocPlanet(bundle.epocPlanet, true);
      setProjectScope('planet');
      setActiveKitProjectId(null);
      setWysiwygAppName(bundle.appName);
      setAppliedAppName(bundle.appName);
      const mergedWidgets = replaceAll
        ? bundle.widgets.map((w) => ({ ...w }))
        : mergeMaterializedWidgetsPreservingGeometry(widgetsRef.current, bundle.widgets);
      setWysiwygWidgets(mergedWidgets);
      setAppliedWidgets(mergedWidgets.map((w) => ({ ...w })));
      widgetsRef.current = mergedWidgets;
      const rawHandlers =
        bundle.handlers && bundle.handlers.length > 0
          ? bundle.handlers
          : buildDefaultHandlersForWidgets(mergedWidgets, bundle.appName);
      const nextHandlers = reconcileHandlersWithWidgets(rawHandlers, mergedWidgets);
      setHandlers(nextHandlers);
      handlersRef.current = nextHandlers;
      if (bundle.atoms6nf && bundle.atoms6nf.length > 0) {
        updateDisk((prev) =>
          bundle.atoms6nf!.reduce(
            (acc, atom) =>
              putAtom6nf(acc, {
                entityType: atom.entityType,
                entityId: atom.entityId,
                attr: atom.attr,
                value: atom.value,
                valueType: atom.valueType,
              }),
            prev
          )
        );
      }
      const generatedCode = generateWysiwygCode(mergedWidgets, bundle.appName, config.profile);
      const compiledLisp = compileLispToAsm(bundle.lispCode);
      setLispCode(bundle.lispCode);
      setAsmCode(
        compiledLisp.errors.length === 0 && compiledLisp.asm ? compiledLisp.asm : generatedCode.asm
      );
      setQtLayoutCpp(generatedCode.cpp);
      setCustomOutOverride(null);
      setLogicMode('lisp');
      setDisplaySource('code');
      setFbBindTarget('fb1');
      setFb0Epoch((e) => e + 1);
      const sourceTag =
        bundle.enrichmentSource === 'llm'
          ? `LLM:${bundle.enrichmentModel ?? 'local'}`
          : bundle.enrichmentSource === 'fallback'
            ? 'story-fallback'
            : 'UML';
      setHandlerFireLog((prev) => [
        `[UML→Scheme · ${sourceTag}] Materialized "${bundle.appName}" (${bundle.epocPlanet.specialists.length} EPOC lanes, ${mergedWidgets.length} Qt<T> widgets, ${nextHandlers.length} handlers${bundle.atoms6nf?.length ? `, ${bundle.atoms6nf.length} 6NF atoms` : ''})`,
        ...prev.slice(0, 7),
      ]);
      setIdeTab(targetView);
    },
    [config.profile, handleChangeEpocPlanet, updateDisk]
  );

  const handleApplyPipelineResult = useCallback(
    (result: RecursivePipelineResult) => {
      setUmlModel(result.model);
      setSpecDoc(result.spec);
      if (result.spec.ideaPrompt || result.spec.executiveSummary) {
        setIdeaPrompt(result.spec.ideaPrompt || result.spec.executiveSummary);
      }
      handleMaterializeUml(result.bundle, 'studio', result.spec, true);
    },
    [handleMaterializeUml]
  );

  const handleRefineActiveSpec = useCallback(async () => {
    if (specRefining) return;
    if (latestWorkingSetRef.current) {
      const saved = saveProjectAutosave(latestWorkingSetRef.current, {
        activeTab: latestIdeTabRef.current,
        reason: 'before_ai',
      });
      if (saved.ok && saved.envelope) setLastAutosaveAt(saved.envelope.savedAt);
    }
    const wasSealed = specDoc?.status === 'contract_sealed';
    setSpecRefining(true);
    try {
      const refined = await runSpecRefinementRound({
        model: effectiveUmlModel,
        config,
        epocPlanet,
        existingSpec: specDoc,
        useLlm: true,
      });
      setUmlModel(refined.model);
      setSpecDoc(refined.spec);
      if (wasSealed) {
        setToasts([
          {
            id: `spec-reopen-refine-${Date.now().toString(36)}`,
            severity: 'warning',
            source: 'Spec · Reopened',
            message: `Refinement moved Contract v${specDoc?.version} back to Open Working Spec v${refined.spec.version}. Complete Human-AI quorum to re-seal.`,
          },
        ]);
      }
    } finally {
      setSpecRefining(false);
    }
  }, [config, effectiveUmlModel, epocPlanet, specDoc, specRefining]);

  const handleHumanApproveSpec = useCallback(() => {
    if (!specDoc) return;
    const next = approveContractByHuman(specDoc, 'student');
    setSpecDoc(next);
    setToasts([
      {
        id: `spec-human-${Date.now().toString(36)}`,
        severity: 'ok',
        source: next.status === 'contract_sealed' ? 'Contract · Sealed' : 'Spec · Human Signed',
        message:
          next.status === 'contract_sealed'
            ? `Software Contract v${next.version} sealed by Human-AI quorum (${next.contractSeal?.crc32}).`
            : `Human sign-off recorded on v${next.version}. Awaiting AI verification & co-sign.`,
      },
    ]);
  }, [specDoc]);

  const handleAiApproveSpec = useCallback(() => {
    if (!specDoc) return;
    const next = approveContractByAi(specDoc, 'cqnl-verifier');
    setSpecDoc(next);
    const sealed = next.status === 'contract_sealed';
    setToasts([
      {
        id: `spec-ai-${Date.now().toString(36)}`,
        severity: next.quorum.aiApproved ? 'ok' : 'error',
        source: sealed ? 'Contract · Sealed' : next.quorum.aiApproved ? 'Spec · AI Signed' : 'Spec · Drift Blocked',
        message: sealed
          ? `Software Contract v${next.version} sealed by Human-AI quorum (${next.contractSeal?.crc32}).`
          : next.quorum.aiApproved
            ? `AI verified Human↔LLM equivalence (${next.semanticCrc32}). Awaiting human co-sign.`
            : 'AI withheld co-sign because Human and LLM specs drifted.',
      },
    ]);
  }, [specDoc]);

  const handleReopenSpecForUpdate = useCallback(
    (reason: string) => {
      if (!specDoc) return;
      const reopened = reopenContractAsWorkingSpec(specDoc, reason, 'student');
      setSpecDoc(reopened);
      setToasts([
        {
          id: `spec-reopen-${Date.now().toString(36)}`,
          severity: 'warning',
          source: 'Spec · Reopened',
          message: `Converted Software Contract to Open Working Spec v${reopened.version}. Re-seal by Human-AI quorum after updates.`,
        },
      ]);
    },
    [specDoc]
  );

  const handleChangeUmlModel = useCallback(
    (nextModel: UmlModel) => {
      setUmlModel(nextModel);
      if (specDoc && specDoc.status === 'contract_sealed') {
        const compiled = compileUmlToScheme(nextModel, config);
        const priorReopen = specDoc.reopenHistory ? [...specDoc.reopenHistory] : [];
        if (specDoc.contractSeal) {
          priorReopen.push({
            fromVersion: specDoc.version,
            previousSealCrc32: specDoc.contractSeal.crc32,
            reason: 'UML model edited after Contract seal',
            reopenedBy: 'student',
            reopenedAt: new Date().toISOString(),
          });
        }
        const reopened = buildSpecificationDocument(nextModel, compiled, config, {
          ideaPrompt: specDoc.ideaPrompt,
          epocPlanet,
          rounds: specDoc.rounds,
          version: specDoc.version + 1,
          previousId: specDoc.id,
          reopenHistory: priorReopen,
          status: 'open_spec',
          contractSeal: null,
        });
        setSpecDoc(reopened);
        setToasts([
          {
            id: `spec-auto-reopen-${Date.now().toString(36)}`,
            severity: 'warning',
            source: 'Contract · Auto-Reopened',
            message: `UML updated — Contract v${specDoc.version} reopened as Open Working Spec v${reopened.version} until re-sealed by Human-AI quorum.`,
          },
        ]);
      }
    },
    [config, epocPlanet, specDoc]
  );

  const handleRatifyActiveSpec = handleHumanApproveSpec;

  const handleLoadCqnlNetBundle = useCallback(
    (bundle: CqnlNetProjectBundle, targetView: 'studio' | 'wysiwyg' | 'trace') => {
      setConfig(bundle.config);
      setProjectScope('planet');
      setActiveKitProjectId(null);
      setWysiwygAppName(bundle.appName);
      setAppliedAppName(bundle.appName);
      setIdeaPrompt(bundle.ideaPrompt);
      setWysiwygWidgets(bundle.widgets);
      setAppliedWidgets(bundle.widgets);
      widgetsRef.current = bundle.widgets;
      const gen = generateWysiwygCode(bundle.widgets, bundle.appName, bundle.config.profile);
      setQtLayoutCpp(gen.cpp);
      setHandlers(bundle.handlers);
      handlersRef.current = bundle.handlers;
      setLispCode(bundle.lispCode);
      setLogicMode('lisp');
      setDisplaySource('code');
      updateDisk(() => bundle.disk6nf);
      setUmlModel(bundle.umlModel);
      handleChangeEpocPlanet(bundle.epocPlanet, true);
      setFbBindTarget(bundle.config.profile === 'headless' ? 'fb0' : 'fb1');
      setFsmStateId('JOINED_CQNL_NET');
      setFb0Epoch((e) => e + 1);
      setHandlerFireLog((prev) => [
        `[CQNL_NET_A|B] Loaded ${bundle.appName} (${bundle.config.profile} · ${bundle.epocPlanet.specialists.length} EPOC lanes · ${bundle.disk6nf.atoms.length} 6NF atoms)`,
        ...prev.slice(0, 7),
      ]);
      setIdeTab(targetView);
    },
    [handleChangeEpocPlanet, updateDisk]
  );

  const handleLoadCqnlNetFromModal = useCallback(
    (mode: 'node_a' | 'node_b' | 'workbench') => {
      if (mode === 'workbench') {
        setIdeTab('cqnlnet');
        return;
      }
      handleLoadCqnlNetBundle(buildCqnlNetProjectBundle(mode), 'studio');
    },
    [handleLoadCqnlNetBundle]
  );

  const initialCqnlAppliedRef = useRef(false);
  useEffect(() => {
    if (!initialCqnlNetRole || initialCqnlAppliedRef.current) return;
    initialCqnlAppliedRef.current = true;
    handleLoadCqnlNetBundle(buildCqnlNetProjectBundle(initialCqnlNetRole), 'studio');
  }, [initialCqnlNetRole, handleLoadCqnlNetBundle]);

  const initialGenAppliedRef = useRef(false);
  useEffect(() => {
    if (!initialGeneratedApp || initialGenAppliedRef.current) return;
    initialGenAppliedRef.current = true;
    const chip = initialGeneratedApp.spec.hardware.chip as Esp32ChipVariantId;
    const profile = initialGeneratedApp.spec.hardware.profile as Esp32DisplayProfile;
    setConfig((prev) => ({ ...prev, chip, profile }));
    handleApplyPipelineResult(initialGeneratedApp);
    setSpecModalOpen(true);
    onConsumeGeneratedApp?.();
  }, [handleApplyPipelineResult, initialGeneratedApp, onConsumeGeneratedApp]);

  const handleLiveWidgetsMirror = useCallback(
    (next: QtCanvasWidget[]) => {
      const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
      widgetsRef.current = next;
      setWysiwygWidgets(next);
      setAppliedWidgets(next.map((w) => ({ ...w })));
      setAppliedAppName(wysiwygAppName);
      setHandlers((prev) => {
        const reconciled = reconcileHandlersWithWidgets(prev, next);
        handlersRef.current = reconciled;
        return reconciled;
      });
      setLispCode(code.lisp);
      setAsmCode(code.asm);
      setQtLayoutCpp(code.cpp);
      setFb0Epoch((e) => e + 1);
    },
    [wysiwygAppName, config.profile]
  );

  const baseFlashFiles = useMemo(() => {
    const base = buildFlashPackageFiles(config, effectiveLisp, effectiveAsm, uiSpec, liveSummary, qtLayoutCpp, {
      datastoreHeaderCpp,
      datastoreDatasetJson,
      handlersHeaderCpp,
      freenoveHeaderCpp,
      traceManifestJson,
      cqnlNativeHeaderCpp,
      cqnlNativeLisp,
      bomMd: bomReport.markdown,
      assemblyGuideMd,
      deploymentGuideMd,
      epocHeaderCpp,
      epocManifestJson,
      planetSpecMd,
      napkinSvg: napkinCompiledForExport.napkinSvg,
      libraryFiles: esp32CqnlQtLibFiles,
      activeWidgets: wysiwygWidgets,
    });
    if (appliedAppName.startsWith('CQNL_NET_')) {
      const role = appliedAppName.includes('NET_B') ? 'node_b' : 'node_a';
      return [
        ...base,
        {
          path: 'src/cqnl_net_ab.h',
          summary: 'CQNL_NET_A|B Wi-Fi/BLE 44:16:4 framing & static report reassembler',
          content: generateCqnlNetCppHeader(role),
        },
        {
          path: 'scripts/sra_cqnl_bridge.pl',
          summary: 'Compact scripted 64-byte wire-frame bridge for legacy host gateways',
          content: generateCqnlNetPerl5005Bridge(),
        },
      ];
    }
    return base;
  }, [
    config,
    effectiveLisp,
    effectiveAsm,
    uiSpec,
    liveSummary,
    qtLayoutCpp,
    datastoreHeaderCpp,
    datastoreDatasetJson,
    handlersHeaderCpp,
    freenoveHeaderCpp,
    traceManifestJson,
    cqnlNativeHeaderCpp,
    cqnlNativeLisp,
    bomReport.markdown,
    assemblyGuideMd,
    deploymentGuideMd,
    epocHeaderCpp,
    epocManifestJson,
    planetSpecMd,
    napkinCompiledForExport.napkinSvg,
    esp32CqnlQtLibFiles,
    wysiwygWidgets,
    appliedAppName,
  ]);

  const baseFileMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of baseFlashFiles) map.set(f.path, f.content);
    return map;
  }, [baseFlashFiles]);

  const customFilePathSet = useMemo(
    () => new Set(customFiles.map((cf) => cf.path)),
    [customFiles]
  );

  const flashFiles = useMemo(() => {
    const merged = baseFlashFiles.map((f) => {
      const override = fileOverrides[f.path];
      return override !== undefined ? { ...f, content: override } : f;
    });
    const existing = new Set(merged.map((f) => f.path));
    for (const cf of customFiles) {
      if (!existing.has(cf.path)) {
        merged.push({
          path: cf.path,
          content: fileOverrides[cf.path] ?? cf.content,
        });
      }
    }
    return merged;
  }, [baseFlashFiles, fileOverrides, customFiles]);

  const editedFileCount = useMemo(() => {
    let count = customFiles.length;
    for (const path of Object.keys(fileOverrides)) {
      if (!customFilePathSet.has(path) && baseFileMap.has(path)) count += 1;
    }
    return count;
  }, [fileOverrides, customFiles.length, customFilePathSet, baseFileMap]);

  const libFileOverrides = useMemo(() => {
    const prefix = 'lib/ESP32_CQNL_QT/';
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(fileOverrides)) {
      if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
    }
    return out;
  }, [fileOverrides]);

  const cppIntellisenseSymbols = useMemo(() => {
    const syms = new Set<string>();
    const clean = (raw: string) => raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
    if (appliedAppName) {
      const appSym = clean(appliedAppName);
      if (appSym) syms.add(appSym);
    }
    for (const w of appliedWidgets) {
      const id = clean(w.id);
      if (id) syms.add(`kWidget_${id}`);
      const label = clean(w.label ?? '');
      if (label) syms.add(label);
    }
    for (const h of handlers) {
      const fn = clean(h.id || h.event);
      if (fn) syms.add(`on_${fn}`);
    }
    for (const sp of epocPlanet.specialists) {
      if (sp.entrySymbol) syms.add(sp.entrySymbol);
    }
    return Array.from(syms).slice(0, 64);
  }, [appliedAppName, appliedWidgets, handlers, epocPlanet.specialists]);

  const handleEditPackageFile = useCallback(
    (path: string, nextContent: string) => {
      const baseContent = baseFileMap.get(path);
      setFileOverrides((prev) => {
        if (baseContent !== undefined && nextContent === baseContent) {
          if (!(path in prev)) return prev;
          const copy = { ...prev };
          delete copy[path];
          return copy;
        }
        return { ...prev, [path]: nextContent };
      });
    },
    [baseFileMap]
  );

  const handleRevertPackageFile = useCallback((path: string) => {
    setFileOverrides((prev) => {
      if (!(path in prev)) return prev;
      const copy = { ...prev };
      delete copy[path];
      return copy;
    });
  }, []);

  const handleResetAllFileOverrides = useCallback(() => {
    setFileOverrides({});
    setCustomFiles([]);
  }, []);

  const handleCreateCustomFile = () => {
    const normalized = newCustomFilePath.trim().replace(/^\/+/, '').replace(/\\/g, '/');
    if (!normalized) return;
    const isCpp = filePathToLang(normalized) === 'cpp';
    const isHeader = normalized.endsWith('.h') || normalized.endsWith('.hpp');
    const starter = isCpp
      ? isHeader
        ? `#pragma once\n\n#include <stdint.h>\n#include "esp32_cqnl_qt.hpp"\n#include "epoc_planet.h"\n\n// Custom C++17 hook — press Ctrl+Space for Qt<T> & CQNL/Ebbe IntelliSense\ninline void custom_hook_step() {\n  \n}\n`
        : `#include <stdint.h>\n#include "esp32_cqnl_qt.hpp"\n#include "epoc_planet.h"\n\n// Custom C++17 translation unit — press Ctrl+Space for IntelliSense\nvoid custom_unit_init() {\n  \n}\n`
      : '';
    if (!baseFileMap.has(normalized) && !customFilePathSet.has(normalized)) {
      setCustomFiles((prev) => [...prev, { path: normalized, content: starter }]);
    }
    setSelectedFilePath(normalized);
    setAddingCustomFile(false);
    setNewCustomFilePath('src/custom_hook.hpp');
  };

  const handleDeleteCustomFile = (path: string) => {
    setCustomFiles((prev) => prev.filter((cf) => cf.path !== path));
    setFileOverrides((prev) => {
      if (!(path in prev)) return prev;
      const copy = { ...prev };
      delete copy[path];
      return copy;
    });
    if (selectedFilePath === path) setSelectedFilePath('src/main.cpp');
  };

  const handleReverseEngineerCpp = useCallback(
    (filePath: string, source: string): ReverseEngineeredResult => {
      const result = reverseEngineerCppToStudio5d(filePath, source, {
        profile: config.profile,
        fallbackAppName: wysiwygAppName || appliedAppName || 'Reverse App',
      });

      const targetAppName = result.appName || wysiwygAppName || appliedAppName;
      const targetProfile = result.profile ?? config.profile;

      if (result.appName) {
        setWysiwygAppName(result.appName);
        setAppliedAppName(result.appName);
        setUiSpec((prev) => ({ ...prev, name: result.appName! }));
      }
      if (result.chip && result.chip !== config.chip) {
        handleChipChange(result.chip);
      }
      if (result.profile && result.profile !== config.profile) {
        handleProfileChange(result.profile);
      }
      if (result.ledGpio !== undefined) {
        const ledPin = result.ledGpio;
        setConfig((prev) => ({
          ...prev,
          pins: { ...prev.pins, led: ledPin },
        }));
      }
      if (result.widgets && result.widgets.length > 0) {
        const nextWidgets = result.widgets.map((w) => ({ ...w }));
        const code = generateWysiwygCode(nextWidgets, targetAppName || 'App', targetProfile);
        setWysiwygWidgets(nextWidgets);
        setAppliedWidgets(nextWidgets.map((w) => ({ ...w })));
        setQtLayoutCpp(code.cpp);
        setCustomOutOverride(null);
      }
      if (result.handlers && result.handlers.length > 0) {
        setHandlers(result.handlers);
      }
      if (result.atoms && result.atoms.length > 0) {
        const incoming = hydrateReverseAtoms(result.atoms, 1);
        updateDisk((prev) => {
          const nowIso = new Date().toISOString();
          if (result.sourceKind === 'main_cpp') {
            const existingKeys = new Set(
              prev.atoms.map((a) => `${a.entityType}:${a.entityId}:${a.attr}:${a.value}`)
            );
            const nextAtoms = [...prev.atoms];
            let nextId = prev.nextId;
            for (const atom of incoming) {
              const key = `${atom.entityType}:${atom.entityId}:${atom.attr}:${atom.value}`;
              if (!existingKeys.has(key)) {
                nextAtoms.push({ ...atom, id: nextId });
                nextId += 1;
              }
            }
            return {
              ...prev,
              atoms: nextAtoms,
              nextId,
              currentEpoch: Math.max(prev.currentEpoch, result.atomEpoch ?? prev.currentEpoch),
              lastWriteIso: nowIso,
            };
          }
          return {
            activeDatasetId: result.datasetId || prev.activeDatasetId || 'reverse_cpp',
            partitionBytes: prev.partitionBytes,
            currentEpoch: result.atomEpoch ?? Math.max(1, prev.currentEpoch),
            nextId: incoming.length + 1,
            atoms: incoming,
            lastWriteIso: nowIso,
          };
        });
      }
      if (result.epocPlanet && result.epocPlanet.specialists.length > 0) {
        const incomingEpoc = result.epocPlanet;
        setEpocPlanet((prev) => mergeReverseEpocPlanet(prev, incomingEpoc));
        if (incomingEpoc.specialists.length > 1) {
          setProjectScope('planet');
        }
      }
      if (result.voxelWorld) {
        setVoxelWorld(result.voxelWorld);
      }
      if (result.lispCode) {
        setLogicMode('lisp');
        setLispCode(result.lispCode);
        setCustomOutOverride(null);
      }

      setFb0Epoch((e) => e + 1);
      setHandlerFireLog((prev) =>
        [`[REV ${filePath}] ${result.summary}`, ...prev].slice(0, 24)
      );
      setLastReverseSync({ filePath, result });
      return result;
    },
    [appliedAppName, config.chip, config.profile, updateDisk, wysiwygAppName]
  );

  const activeFile = flashFiles.find((f) => f.path === selectedFilePath) ?? flashFiles[0];
  const isActiveFileCustom = customFilePathSet.has(activeFile.path);
  const isActiveFileModified = fileOverrides[activeFile.path] !== undefined || isActiveFileCustom;
  const activeFileLang = filePathToLang(activeFile.path);
  const sramPct = Math.min(100, budget.sramPercent);

  const liveScopeTrace = useMemo(
    () =>
      buildOscilloscopeTrace({
        sourceLabel: appliedAppName || wysiwygAppName || 'ESP32 App',
        config,
        world: voxelWorld,
        widgets: appliedWidgets,
        handlers,
        lispCode: effectiveLisp,
        asmLines: liveSummary.asmLines,
        hwaStore,
        checksumHex: liveSummary.checksumHex,
        sampleCount: 64,
      }),
    [
      appliedAppName,
      wysiwygAppName,
      config,
      voxelWorld,
      appliedWidgets,
      handlers,
      effectiveLisp,
      liveSummary.asmLines,
      liveSummary.checksumHex,
      hwaStore,
    ]
  );

  const scopeCrosswireMetrics = useMemo(() => {
    const quorum = evaluateEpocQuorum(epocPlanet);
    const activeCells = quadbitLattice.cells1d.filter((c) => c !== 0).length;
    return buildScopeCrosswireMetrics({
      appName: wysiwygAppName || appliedAppName || 'ESP32 App',
      checksumHex: liveSummary.checksumHex,
      fixedPointClosed: liveScopeTrace.fixedPointClosed,
      epocEnabledCount: epocPlanetSpec.enabledCount,
      epocTotalCount: epocPlanet.specialists.length,
      epocQuorumStatus: quorum.status,
      umlClassCount: effectiveUmlModel.classes.length,
      umlRelationCount: effectiveUmlModel.relations.length,
      quadbitEpoch: quadbitLattice.epoch,
      quadbitActiveCells: activeCells,
      widgetCount: wysiwygWidgets.length,
      asmOpCount: liveSummary.asmLines.length,
      hasLogicError: liveSummary.hasErrors,
      atomCount: disk6nf.atoms.length,
      diskEpoch: disk6nf.currentEpoch,
      handlerCount: handlers.length,
      fsmStateId,
    });
  }, [
    epocPlanet,
    epocPlanetSpec.enabledCount,
    quadbitLattice.cells1d,
    quadbitLattice.epoch,
    wysiwygAppName,
    appliedAppName,
    liveSummary.checksumHex,
    liveSummary.asmLines.length,
    liveSummary.hasErrors,
    liveScopeTrace.fixedPointClosed,
    effectiveUmlModel.classes.length,
    effectiveUmlModel.relations.length,
    wysiwygWidgets.length,
    disk6nf.atoms.length,
    disk6nf.currentEpoch,
    handlers.length,
    fsmStateId,
  ]);

  const handleChipChange = (nextChip: Esp32ChipVariantId) => {
    setConfig((prev) => {
      const updated = applyChipDefaultPins(prev, nextChip);
      setEpocPlanet((cur) => clampPlanetCoresForChip(cur, updated));
      return updated;
    });
    setFb0Epoch((e) => e + 1);
  };

  const handleBoardModuleChange = (nextMod: Esp32BoardModuleId | '') => {
    setConfig((prev) => {
      if (!nextMod) {
        const cleared: Esp32BoardConfig = {
          ...prev,
          boardModule: undefined,
          flashMb: undefined,
          psramMb: undefined,
          fullQtMode: prev.chip === 'esp32_p4' ? true : undefined,
        };
        setEpocPlanet((cur) => clampPlanetCoresForChip(cur, cleared));
        return cleared;
      }
      const updated = applyBoardModule(prev, nextMod);
      setEpocPlanet((cur) => clampPlanetCoresForChip(cur, updated));
      return updated;
    });
    setFb0Epoch((e) => e + 1);
  };

  const handleProfileChange = (nextProfile: Esp32DisplayProfile) => {
    const nextMeta = getEsp32Profile(nextProfile);
    setConfig((prev) => ({ ...prev, profile: nextProfile }));
    if (nextMeta.hasScreen) {
      const clamp = (w: QtCanvasWidget) =>
        nextMeta.shape === 'round'
          ? clampWidgetToCircle(w, nextMeta.width)
          : clampWidgetToScreen(w, nextMeta.width, nextMeta.height);
      setWysiwygWidgets((prev) => prev.map(clamp));
      setAppliedWidgets((prev) => prev.map(clamp));
    }
    setActiveTraceStep(nextProfile === 'headless' ? 3 : 6);
  };

  const handlePinChange = (pinKey: keyof Esp32Pins, rawValue: string) => {
    const parsed = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(parsed)) return;
    setConfig((prev) => ({
      ...prev,
      pins: {
        ...prev.pins,
        [pinKey]: Math.max(0, Math.min(chip.maxGpio, parsed)),
      },
    }));
  };

  const handleResetPins = () => {
    setConfig((prev) => ({ ...prev, pins: { ...chip.defaultPins } }));
  };

  const handleRunPresetEval = (op: CalcOp, a: number, b: number) => {
    const res = buildCalcTraceFrames(config, op, a, b);
    setDisplaySource('calc');
    setFb0Epoch((e) => e + 1);
    setCalc({
      display: res.resultDisplay,
      acc: null,
      op: null,
      resetNext: true,
      lastA: a,
      lastB: b,
      lastOp: op,
      lastTrace: `(${op} ${a} ${b}) => ${res.resultDisplay}`,
    });
    setActiveTraceStep(config.profile === 'headless' ? 3 : 6);
  };

  const handleDigit = (digit: string) => {
    setCustomOutOverride(null);
    setDisplaySource('calc');
    setCalc((prev) => {
      const nextDisp =
        prev.resetNext || prev.display === '0' || prev.display.startsWith('ERR')
          ? digit
          : (prev.display + digit).slice(0, 9);
      return { ...prev, display: nextDisp, resetNext: false };
    });
  };

  const handleNegate = () => {
    setCustomOutOverride(null);
    setDisplaySource('calc');
    setCalc((prev) => {
      if (prev.display.startsWith('ERR') || prev.display === '0') return prev;
      const next = prev.display.startsWith('-') ? prev.display.slice(1) : `-${prev.display}`;
      return { ...prev, display: next };
    });
  };

  const handleClear = () => {
    setCustomOutOverride(null);
    setDisplaySource('calc');
    setCalc({
      ...INITIAL_CALC,
      display: '0',
      lastTrace: 'Cleared accumulator',
    });
  };

  const handleOp = (op: CalcOp) => {
    setCustomOutOverride(null);
    setDisplaySource('calc');
    setCalc((prev) => {
      const currentNum = Number.parseInt(prev.display, 10) || 0;
      return {
        ...prev,
        acc: currentNum,
        op,
        resetNext: true,
        lastTrace: `${currentNum} ${op} …`,
      };
    });
  };

  const handleEquals = () => {
    setCustomOutOverride(null);
    setDisplaySource('calc');
    setFb0Epoch((e) => e + 1);
    setCalc((prev) => {
      if (prev.acc === null || prev.op === null) return prev;
      const b = Number.parseInt(prev.display, 10) || 0;
      const res = buildCalcTraceFrames(config, prev.op, prev.acc, b);
      return {
        display: res.resultDisplay,
        acc: null,
        op: null,
        resetNext: true,
        lastA: prev.acc,
        lastB: b,
        lastOp: prev.op,
        lastTrace: `(${prev.op} ${prev.acc} ${b}) => ${res.resultDisplay}`,
      };
    });
    setActiveTraceStep(config.profile === 'headless' ? 3 : 6);
  };

  const handleCustomLispEval = (expr: string, output: string[], error: string | null) => {
    setFb0Epoch((e) => e + 1);
    if (error) {
      setCustomOutOverride('ERR');
      setCalc((prev) => ({ ...prev, lastTrace: `${expr} => ERR` }));
    } else {
      const val = output[output.length - 1] ?? 'ok';
      setCustomOutOverride(val);
      setCalc((prev) => ({ ...prev, lastTrace: `${expr} => ${val}` }));
    }
  };

  const handleSwitchLogicMode = (nextMode: 'lisp' | 'asm') => {
    if (nextMode === logicMode) return;
    if (nextMode === 'asm' && logicExec.asm) {
      setAsmCode(logicExec.asm);
    }
    setLogicMode(nextMode);
  };

  const handleDownloadZip = () => {
    const zipBytes = buildStoreZip(flashFiles);
    downloadBytes(zipBytes, `esp32s3_cqnl_${liveSummary.safeIdent}.zip`, 'application/zip');
  };

  const handleDownloadPrintableSpec = useCallback(() => {
    const doc =
      specDoc ??
      buildSpecificationDocument(
        effectiveUmlModel,
        compileUmlToScheme(effectiveUmlModel, config),
        config,
        {
          ideaPrompt,
          epocPlanet,
        }
      );
    const html = buildPrintableSpecHtml(doc);
    const safe =
      (doc.title || liveSummary.safeIdent || 'cqnl_spec')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'cqnl_spec';
    downloadBytes(
      new TextEncoder().encode(html),
      `${safe}_uml_spec.html`,
      'text/html;charset=utf-8'
    );
    setToasts([
      {
        id: `spec-export-${Date.now().toString(36)}`,
        severity: 'ok',
        source: 'Spec · Print Export',
        message: `Downloaded printable UML specification "${safe}_uml_spec.html".`,
      },
    ]);
  }, [config, effectiveUmlModel, epocPlanet, ideaPrompt, liveSummary.safeIdent, specDoc]);

  const buildWorkingSet = useCallback((): CqnlProjectWorkingSet => {
    return {
      schema: 'cqnl-working-set-v1',
      projectId: activeProjectId,
      name: wysiwygAppName || napkinDoc.title || liveSummary.safeIdent || 'cqnl_project',
      config: { ...config, pins: { ...config.pins } },
      uiSpec,
      logicMode,
      displaySource,
      lispCode,
      asmCode,
      qtLayoutCpp,
      wysiwygAppName,
      wysiwygWidgets,
      appliedAppName,
      appliedWidgets,
      ideaPrompt,
      fbBindTarget,
      fileOverrides,
      customFiles,
      handlers,
      fsmStateId,
      disk6nf,
      hwaStore,
      quadbitLattice,
      voxelWorld,
      epocPlanet,
      umlModel: effectiveUmlModel,
      projectScope,
      activeKitProjectId,
      napkinDoc: cloneNapkinDoc(napkinDoc),
      specDoc,
    };
  }, [
    activeKitProjectId,
    activeProjectId,
    appliedAppName,
    appliedWidgets,
    asmCode,
    config,
    customFiles,
    disk6nf,
    displaySource,
    effectiveUmlModel,
    epocPlanet,
    fbBindTarget,
    fileOverrides,
    fsmStateId,
    handlers,
    hwaStore,
    ideaPrompt,
    lispCode,
    liveSummary.safeIdent,
    logicMode,
    napkinDoc,
    projectScope,
    qtLayoutCpp,
    quadbitLattice,
    specDoc,
    uiSpec,
    voxelWorld,
    wysiwygAppName,
    wysiwygWidgets,
  ]);

  const applyWorkingSet = useCallback(
    (ws: CqnlProjectWorkingSet) => {
      setActiveProjectId(ws.projectId ?? null);
      setConfig({ ...ws.config, pins: { ...ws.config.pins } });
      setUiSpec(ws.uiSpec);
      setLogicMode(ws.logicMode);
      setDisplaySource(ws.displaySource);
      setLispCode(ws.lispCode);
      setAsmCode(ws.asmCode);
      setQtLayoutCpp(ws.qtLayoutCpp);
      setWysiwygAppName(ws.wysiwygAppName);
      setWysiwygWidgets(ws.wysiwygWidgets);
      setAppliedAppName(ws.appliedAppName);
      setAppliedWidgets(ws.appliedWidgets);
      widgetsRef.current = ws.wysiwygWidgets;
      setIdeaPrompt(ws.ideaPrompt);
      setFbBindTarget(ws.fbBindTarget);
      setFileOverrides(ws.fileOverrides ? { ...ws.fileOverrides } : {});
      setCustomFiles(ws.customFiles ? ws.customFiles.map((cf) => ({ ...cf })) : []);
      const reconciledHandlers = reconcileHandlersWithWidgets(ws.handlers, ws.wysiwygWidgets);
      setHandlers(reconciledHandlers);
      handlersRef.current = reconciledHandlers;
      setFsmStateId(ws.fsmStateId || 'BOOT');
      updateDisk(() => ws.disk6nf);
      setHwaStore(ws.hwaStore);
      setQuadbitLattice(ws.quadbitLattice);
      setVoxelWorld(ws.voxelWorld);
      setEpocPlanet(ws.epocPlanet);
      setUmlModel(ws.umlModel);
      setProjectScope(ws.projectScope);
      setActiveKitProjectId(ws.activeKitProjectId ?? null);
      setNapkinDoc(cloneNapkinDoc(ws.napkinDoc));
      setSpecDoc(ws.specDoc ? ensureSpecContractFields(ws.specDoc) : null);
      setCustomOutOverride(null);
      setFb0Epoch((e) => e + 1);
    },
    [updateDisk]
  );

  // Keep latest working set ref fresh for synchronous unload/visibility flushes
  latestWorkingSetRef.current = useMemo(() => buildWorkingSet(), [buildWorkingSet]);

  // Recover auto-saved project on mount (detecting unexpected exit / LLM crash via dirty sentinel)
  useEffect(() => {
    if (autosaveBootCheckedRef.current) return;
    autosaveBootCheckedRef.current = true;
    const crashed = wasPreviousSessionDirty();
    if (!initialGeneratedApp) {
      const loaded = loadProjectAutosave();
      if (loaded.found && loaded.valid && loaded.envelope) {
        if (hasMeaningfulProjectState(loaded.envelope.workingSet)) {
          applyWorkingSet(loaded.envelope.workingSet);
          setLastAutosaveAt(loaded.envelope.savedAt);
          setRecoveryBanner({ envelope: loaded.envelope, crashed });
        }
      }
    }
    markSessionDirty();
  }, [applyWorkingSet, initialGeneratedApp]);

  // Debounced auto-save whenever working set mutates
  useEffect(() => {
    if (!autosaveBootCheckedRef.current) return;
    const ws = latestWorkingSetRef.current;
    if (!ws || !hasMeaningfulProjectState(ws)) return;
    const timer = window.setTimeout(() => {
      markSessionDirty();
      const res = saveProjectAutosave(ws, {
        activeTab: latestIdeTabRef.current,
        reason: 'debounced',
      });
      if (res.ok && res.envelope) {
        setLastAutosaveAt(res.envelope.savedAt);
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [buildWorkingSet, ideTab]);

  // Flush synchronously before unload/hide so crashes or reloads preserve the exact latest state
  useEffect(() => {
    const flush = (reason: 'unload' | 'visibility') => {
      const ws = latestWorkingSetRef.current;
      if (!ws || !hasMeaningfulProjectState(ws)) return;
      saveProjectAutosave(ws, { activeTab: latestIdeTabRef.current, reason });
    };
    const onBeforeUnload = () => flush('unload');
    const onPageHide = () => flush('unload');
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush('visibility');
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const handleSaveProjectToDisk = useCallback(() => {
    const workingSet = buildWorkingSet();
    const res = saveProjectAutosave(workingSet, { activeTab: ideTab, reason: 'manual' });
    if (res.ok && res.envelope) setLastAutosaveAt(res.envelope.savedAt);
    const sealed = sealCqnlProject(workingSet, flashFiles);
    downloadBytes(
      new TextEncoder().encode(sealed.text),
      sealed.filename,
      'application/octet-stream'
    );
    setToasts([
      {
        id: `cqnl-save-${Date.now().toString(36)}`,
        severity: 'ok',
        source: 'CQNL · Sealed',
        message: `Saved "${sealed.filename}" · CRC32 ${sealed.seal.payloadCrc32} · ${sealed.seal.deploymentFileCount} deployment files.`,
      },
    ]);
  }, [buildWorkingSet, flashFiles, ideTab]);

  const handleOpenProjectFromDisk = useCallback(
    async (file: File) => {
      try {
        const rawText = await file.text();
        const result = openCqnlProject(rawText);
        if (!result.ok || !result.workingSet || !result.seal || !result.deploymentPackage) {
          const detail = result.errors[0] ?? 'Invalid or corrupted CQNL project file.';
          setToasts([
            {
              id: `cqnl-open-err-${Date.now().toString(36)}`,
              severity: 'error',
              source: result.driftDetected ? 'CQNL · Drift Detected' : 'CQNL · Open Failed',
              message: detail,
            },
          ]);
          return;
        }
        const ws = result.workingSet;
        applyWorkingSet(ws);
        setRecoveryBanner(null);
        const res = saveProjectAutosave(ws, { activeTab: ideTab, reason: 'manual' });
        if (res.ok && res.envelope) setLastAutosaveAt(res.envelope.savedAt);
        setHandlerFireLog([
          `[cqnl] Restored "${ws.name}" · seal ${result.seal.payloadCrc32} verified (${result.deploymentPackage.fileCount} deployment files).`,
        ]);
        setToasts([
          {
            id: `cqnl-open-ok-${Date.now().toString(36)}`,
            severity: 'ok',
            source: 'CQNL · Verified',
            message: `Opened "${ws.name}" · zero-drift seal ${result.seal.payloadCrc32} · ${result.deploymentPackage.fileCount} deployment files.`,
          },
        ]);
      } catch (err) {
        setToasts([
          {
            id: `cqnl-read-err-${Date.now().toString(36)}`,
            severity: 'error',
            source: 'CQNL · Read Error',
            message: err instanceof Error ? err.message : 'Unable to read project file.',
          },
        ]);
      }
    },
    [applyWorkingSet, ideTab]
  );

  const handleDownloadSingleFile = () => {
    const enc = new TextEncoder();
    const baseName = activeFile.path.split('/').pop() ?? 'file.txt';
    downloadBytes(enc.encode(activeFile.content), baseName, 'text/plain;charset=utf-8');
  };

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedFile(true);
      window.setTimeout(() => setCopiedFile(false), 1400);
    } catch {
      // Clipboard may be blocked inside iframe
    }
  };

  const handleJumpFromGuide = (tab: GuideIdeTab) => {
    setIdeTab(tab);
  };

  const handleApplyWysiwyg = (nextLisp: string, nextAsm: string, nextCpp: string) => {
    setLispCode(nextLisp);
    setAsmCode(nextAsm);
    setQtLayoutCpp(nextCpp);
    setAppliedAppName(wysiwygAppName);
    setAppliedWidgets(wysiwygWidgets.map((w) => ({ ...w })));
    setCustomOutOverride(null);
    setLogicMode('lisp');
    setDisplaySource('code');
    setFbBindTarget('fb1');
    setFb0Epoch((e) => e + 1);
    setIdeTab('trace');
  };

  const handleAcceptBlueprint = (bp: BeBlueprint, nextTab: IdeTab = 'wysiwyg') => {
    setActiveKitProjectId(null);
    setConfig((prev) => ({ ...prev, profile: bp.profile }));
    setIdeaPrompt(bp.summary);
    setWysiwygAppName(bp.title);
    setAppliedAppName(bp.title);
    const clonedWidgets = bp.widgets.map((w) => ({ ...w }));
    setWysiwygWidgets(clonedWidgets);
    setAppliedWidgets(clonedWidgets.map((w) => ({ ...w })));
    widgetsRef.current = clonedWidgets;
    const nextHandlers = reconcileHandlersWithWidgets(
      buildDefaultHandlersForWidgets(clonedWidgets, bp.title),
      clonedWidgets
    );
    setHandlers(nextHandlers);
    handlersRef.current = nextHandlers;
    setUmlModel(createUmlPreset('empty'));
    setSpecDoc(null);
    setFsmStateId('BOOT');
    setLastFiredEdgeId(null);
    setHandlerFireLog(['State machine ready at BOOT. Click a transition, Test Fire, or a linked widget on Display.']);
    const datasetByDomain: Record<BeBlueprint['domain'], string> = {
      thermostat: 'thermostat_log',
      calculator: 'calc_history',
      sensor: 'sensor_telemetry',
      synth: 'synth_patches',
      timer: 'sensor_telemetry',
      tracker: 'habit_tracker',
      custom: 'thermostat_log',
      blank: 'empty',
    };
    updateDisk(() => createDiskFromDataset(datasetByDomain[bp.domain] ?? 'empty'));
    setLispCode(bp.lispCode);
    setAsmCode(bp.asmCode);
    setQtLayoutCpp(bp.cppLayout);
    setCustomOutOverride(null);
    setLogicMode('lisp');
    setDisplaySource('code');
    setFbBindTarget('fb1');
    const bpPlanet = createPlanetForGeneratedApp(bp.title, projectScope, { ...config, profile: bp.profile }, {
      hasSensors: bp.widgets.some((w) => Boolean(w.partId)),
      hasDisplay: getEsp32Profile(bp.profile).hasScreen,
      handlerCount: bp.widgets.length,
      lispCode: bp.lispCode,
    });
    handleChangeEpocPlanet(bpPlanet, projectScope === 'planet');
    setFb0Epoch((e) => e + 1);
    setIdeTab(nextTab);
  };

  const handleLoadFreenoveProject = (projectId: string, targetTab: 'wysiwyg' | 'trace') => {
    const bundle = buildFreenoveProjectBundle(projectId, config.profile);
    setActiveKitProjectId(bundle.project.id);
    setWysiwygAppName(bundle.appName);
    setAppliedAppName(bundle.appName);
    const clonedWidgets = bundle.widgets.map((w) => ({ ...w }));
    setWysiwygWidgets(clonedWidgets);
    setAppliedWidgets(clonedWidgets.map((w) => ({ ...w })));
    widgetsRef.current = clonedWidgets;
    const nextHandlers = reconcileHandlersWithWidgets(bundle.handlers, clonedWidgets);
    setHandlers(nextHandlers);
    handlersRef.current = nextHandlers;
    setUmlModel(createUmlPreset('empty'));
    setSpecDoc(null);
    setFsmStateId('BOOT');
    setLastFiredEdgeId(null);
    setHandlerFireLog([
      `Loaded Lab Kit ${bundle.project.chapter} · ${bundle.project.title} (${bundle.project.wiring.length} safe GPIOs).`,
    ]);
    updateDisk(() => createDiskFromDataset(bundle.datasetId));
    setLispCode(bundle.lispCode);
    setAsmCode(bundle.asmCode);
    setQtLayoutCpp(bundle.cppLayout);
    setCustomOutOverride(null);
    setLogicMode('lisp');
    setDisplaySource('code');
    setFbBindTarget('fb1');
    const kitPlanet = createPlanetForGeneratedApp(bundle.appName, projectScope, config, {
      hasSensors: bundle.widgets.some((w) => Boolean(w.partId)),
      hasDisplay: meta.hasScreen,
      handlerCount: nextHandlers.length,
      lispCode: bundle.lispCode,
    });
    handleChangeEpocPlanet(kitPlanet, projectScope === 'planet');
    setFb0Epoch((e) => e + 1);
    setIdeTab(targetTab);
  };

  const handleAddHardwarePart = (partId: string, stayInHwa = false) => {
    const currentWidgets = widgetsRef.current;
    const currentHandlers = handlersRef.current;
    const nextHw = createHardwareQtWidget(partId, currentWidgets, config.profile);
    const nextWidgets = [...currentWidgets, nextHw];
    widgetsRef.current = nextWidgets;
    const code = generateWysiwygCode(nextWidgets, wysiwygAppName, config.profile);
    setWysiwygWidgets(nextWidgets);
    setAppliedWidgets(nextWidgets.map((w) => ({ ...w })));
    setAppliedAppName(wysiwygAppName);
    setLispCode(code.lisp);
    setAsmCode(code.asm);
    setQtLayoutCpp(code.cpp);
    const mergedHandlers = buildAllVirtualSensorHandlers(nextWidgets, currentHandlers);
    const addedVirtualCount = mergedHandlers.length - currentHandlers.length;
    if (addedVirtualCount > 0) {
      handlersRef.current = mergedHandlers;
      setHandlers(mergedHandlers);
    }
    setFb0Epoch((e) => e + 1);
    setFocusWysiwygWidgetId(nextHw.id);
    setHandlerFireLog((prev) => [
      `Bound ${nextHw.partId ?? partId} as ${nextHw.qtClass} (#${nextHw.id}) on GPIO[${(nextHw.pins ?? []).join(',')}]${
        addedVirtualCount > 0 ? ` · +${addedVirtualCount} virtual` : ''
      }.`,
      ...prev.slice(0, 7),
    ]);
    if (!stayInHwa) {
      setIdeTab('wysiwyg');
    }
  };

  const handleCommitNapkin = (
    compiled: NapkinCompiledReality,
    targetTab: 'wysiwyg' | 'trace' | 'handlers' | 'package'
  ) => {
    setActiveKitProjectId(null);
    setIdeaPrompt(napkinDoc.note ?? compiled.summary);
    setWysiwygAppName(compiled.appName);
    setAppliedAppName(compiled.appName);
    const clonedWidgets = compiled.widgets.map((w) => ({ ...w }));
    setWysiwygWidgets(clonedWidgets);
    setAppliedWidgets(clonedWidgets.map((w) => ({ ...w })));
    widgetsRef.current = clonedWidgets;
    const nextHandlers = reconcileHandlersWithWidgets(compiled.handlers, clonedWidgets);
    setHandlers(nextHandlers);
    handlersRef.current = nextHandlers;
    setUmlModel(createUmlPreset('empty'));
    setSpecDoc(null);
    setFsmStateId('BOOT');
    setLastFiredEdgeId(null);
    setLispCode(compiled.lispCode);
    setAsmCode(compiled.asmCode);
    setQtLayoutCpp(compiled.cppLayout);
    setCustomOutOverride(null);
    setLogicMode('lisp');
    setDisplaySource('code');
    setFbBindTarget('fb1');
    updateDisk(() => createDiskFromDataset(compiled.datasetId));
    const napPlanet = createPlanetForGeneratedApp(compiled.appName, projectScope, config, {
      hasSensors: compiled.widgets.some((w) => Boolean(w.partId)),
      hasDisplay: meta.hasScreen,
      handlerCount: nextHandlers.length,
      lispCode: compiled.lispCode,
    });
    handleChangeEpocPlanet(napPlanet, projectScope === 'planet');
    setFb0Epoch((e) => e + 1);
    setHandlerFireLog([
      `[napkin] Compiled "${compiled.appName}": ${compiled.widgets.length} Qt<T> · ${compiled.bom.length} HW · ${compiled.wireLinks.length} wires.`,
    ]);
    setIdeTab(targetTab);
  };

  const buildCurrentSnapshot = (name: string, idOverride?: string): Esp32ProjectSnapshot => ({
    schema: 'cqnl-esp32-project-v1',
    id: idOverride ?? activeProjectId ?? createProjectId(name),
    name,
    updatedAt: new Date().toISOString(),
    config: { ...config, pins: { ...config.pins } },
    appName: wysiwygAppName,
    ideaPrompt,
    logicMode,
    lispCode,
    asmCode,
    qtLayoutCpp,
    widgets: wysiwygWidgets.map((w) => ({ ...w })),
    handlers,
    disk6nf,
    napkinDoc: cloneNapkinDoc(napkinDoc),
    activeKitProjectId,
    epocPlanet,
    projectScope,
    umlModel: effectiveUmlModel,
    specDoc,
    fsmStateId,
    voxelWorld,
    quadbitLattice,
    hwaStore,
    fileOverrides: Object.keys(fileOverrides).length > 0 ? fileOverrides : undefined,
    customFiles: customFiles.length > 0 ? customFiles : undefined,
  });

  const handleSaveProject = (name: string) => {
    const existing = savedProjects.find((p) => p.name === name);
    const snap = buildCurrentSnapshot(name, existing?.id);
    setActiveProjectId(snap.id);
    setSavedProjects(saveProjectToStore(snap));
  };

  const handleLoadProject = (proj: Esp32ProjectSnapshot) => {
    setActiveProjectId(proj.id);
    setConfig({ ...proj.config, pins: { ...proj.config.pins } });
    setWysiwygAppName(proj.appName);
    setAppliedAppName(proj.appName);
    setIdeaPrompt(proj.ideaPrompt);
    setLogicMode(proj.logicMode);
    setLispCode(proj.lispCode);
    setAsmCode(proj.asmCode);
    setQtLayoutCpp(proj.qtLayoutCpp);
    const loadedWidgets = proj.widgets.map((w) => ({ ...w }));
    setWysiwygWidgets(loadedWidgets);
    setAppliedWidgets(loadedWidgets.map((w) => ({ ...w })));
    widgetsRef.current = loadedWidgets;
    const loadedHandlers = reconcileHandlersWithWidgets(proj.handlers, loadedWidgets);
    setHandlers(loadedHandlers);
    handlersRef.current = loadedHandlers;
    updateDisk(() => proj.disk6nf);
    setNapkinDoc(cloneNapkinDoc(proj.napkinDoc));
    setActiveKitProjectId(proj.activeKitProjectId);
    setEpocPlanet(proj.epocPlanet ?? createEpocPlanet('empty', proj.appName));
    setProjectScope(proj.projectScope ?? (proj.epocPlanet && proj.epocPlanet.specialists.length > 1 ? 'planet' : 'single'));
    setUmlModel(proj.umlModel ?? createUmlPreset('empty'));
    setSpecDoc(proj.specDoc ? ensureSpecContractFields(proj.specDoc) : null);
    setFsmStateId(proj.fsmStateId || 'BOOT');
    if (proj.voxelWorld) setVoxelWorld(proj.voxelWorld);
    if (proj.quadbitLattice) setQuadbitLattice(proj.quadbitLattice);
    if (proj.hwaStore) setHwaStore(proj.hwaStore);
    setFileOverrides(proj.fileOverrides ? { ...proj.fileOverrides } : {});
    setCustomFiles(proj.customFiles ? proj.customFiles.map((cf) => ({ ...cf })) : []);
    setCustomOutOverride(null);
    setFb0Epoch((e) => e + 1);
    setHandlerFireLog([`[project] Loaded "${proj.name}".`]);
  };

  const handleExportProjectBundle = () => {
    const snap = buildCurrentSnapshot(wysiwygAppName || napkinDoc.title || 'cqnl_project');
    const json = serializeProjectFile(snap);
    const safe = snap.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'project';
    downloadBytes(new TextEncoder().encode(json), `${safe}.cqnl.json`, 'application/json');
  };

  const handleImportProjectBundle = (rawJson: string): { ok: boolean; error?: string } => {
    const parsed = parseProjectFile(rawJson);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    setSavedProjects(saveProjectToStore(parsed.project));
    handleLoadProject(parsed.project);
    return { ok: true };
  };

  const pinFields: Array<{ key: keyof Esp32Pins; label: string }> = meta.hasScreen
    ? [
        { key: 'mosi', label: 'MOSI' },
        { key: 'sclk', label: 'SCLK' },
        { key: 'cs', label: 'CS' },
        { key: 'dc', label: 'DC' },
        { key: 'rst', label: 'RST' },
        ...(meta.id === 'ssd1306_128' ? [] : [{ key: 'bl' as const, label: 'BL' }]),
        { key: 'led', label: 'LED' },
      ]
    : [{ key: 'led', label: 'LED' }];

  const handleResetCleanProject = () => {
    const emptyBundle = generateWysiwygCode([], CLEAN_STUDIO_APP_NAME, config.profile);
    virtualStepRef.current = {};
    widgetsRef.current = [];
    handlersRef.current = [];
    setWysiwygAppName(CLEAN_STUDIO_APP_NAME);
    setAppliedAppName(CLEAN_STUDIO_APP_NAME);
    setWysiwygWidgets([]);
    setAppliedWidgets([]);
    setHandlers([]);
    setIdeaPrompt('');
    setLogicMode('lisp');
    setLispCode(CLEAN_STUDIO_LISP);
    setAsmCode(emptyBundle.asm);
    setQtLayoutCpp(emptyBundle.cpp);
    setCustomOutOverride(null);
    setFsmStateId('BOOT');
    setLastFiredEdgeId(null);
    setHandlerFireLog([]);
    setVoxelWorld(createVoxelWorld('flat_world'));
    setEpocPlanet(createEpocPlanet('empty', CLEAN_STUDIO_APP_NAME));
    setUmlModel(createUmlPreset('empty'));
    setQuadbitLattice(createQuadbitLattice('vacuum', CLEAN_STUDIO_APP_NAME, 0));
    setNapkinDoc({ title: CLEAN_STUDIO_APP_NAME, note: '', strokes: [], stamps: [], wires: [] });
    setUiSpec({ ...EMPTY_UI_SPEC, widgets: [] });
    updateDisk(() => createDiskFromDataset('empty'));
    setSpecDoc(null);
    setFileOverrides({});
    setCustomFiles([]);
    clearProjectAutosave();
    markSessionClean();
    setLastAutosaveAt(null);
    setRecoveryBanner(null);
    setFb0Epoch((e) => e + 1);
  };

  const requestNewCleanProject = () => {
    const ws = latestWorkingSetRef.current;
    if (ws && hasMeaningfulProjectState(ws)) {
      setPendingWorkspaceConfirm({
        title: 'Start a new () project?',
        message:
          'Your active workspace has live changes. Resetting will clear the current project unless you save it to disk first.',
        confirmLabel: 'Reset to ()',
        onConfirm: () => {
          setPendingWorkspaceConfirm(null);
          handleResetCleanProject();
        },
      });
      return;
    }
    handleResetCleanProject();
  };

  const requestOpenExamples = () => {
    const ws = latestWorkingSetRef.current;
    if (ws && hasMeaningfulProjectState(ws)) {
      setPendingWorkspaceConfirm({
        title: 'Open Examples & Starter Templates?',
        message:
          'Your active workspace has live changes. Loading a starter template from Examples will replace the workspace unless you save it first.',
        confirmLabel: 'Open Examples',
        onConfirm: () => {
          setPendingWorkspaceConfirm(null);
          onNavigate('examples');
        },
      });
      return;
    }
    onNavigate('examples');
  };

  const handleApplyAiApp = (bundle: NormalizedAiAppBundle) => {
    const code = generateWysiwygCode(bundle.widgets, bundle.appName, config.profile);
    const nextLisp = bundle.lispLoop || code.lisp;
    const compiledLisp = compileLispToAsm(nextLisp);
    const nextAsm = compiledLisp.errors.length === 0 && compiledLisp.asm ? compiledLisp.asm : code.asm;
    const nextWorld = buildVoxelWorldFromAiApp(bundle, config);
    const nextLattice = {
      ...exportEpochToQuadbitLattice(nextWorld, 0),
      name: bundle.appName,
    };

    const clonedWidgets = bundle.widgets.map((w) => ({ ...w }));
    const nextHandlers = reconcileHandlersWithWidgets(bundle.handlers, clonedWidgets);

    setWysiwygAppName(bundle.appName);
    setAppliedAppName(bundle.appName);
    setUiSpec((prev) => ({
      ...prev,
      id: bundle.appName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'ai_app',
      name: bundle.appName,
      summary: bundle.summary,
    }));
    setIdeaPrompt(bundle.summary);
    setWysiwygWidgets(clonedWidgets);
    setAppliedWidgets(clonedWidgets.map((w) => ({ ...w })));
    widgetsRef.current = clonedWidgets;
    setHandlers(nextHandlers);
    handlersRef.current = nextHandlers;
    setUmlModel(createUmlPreset('empty'));
    setSpecDoc(null);
    setLogicMode('lisp');
    setDisplaySource('code');
    setFbBindTarget('fb1');
    setLispCode(nextLisp);
    setAsmCode(nextAsm);
    setQtLayoutCpp(code.cpp);
    setCustomOutOverride(null);
    setFsmStateId(nextHandlers[0]?.fromState || 'BOOT');
    setCalc((prev) => ({
      ...prev,
      lastTrace: `${bundle.appName} · ${nextHandlers[0]?.fromState || 'BOOT'}`,
    }));
    setLastFiredEdgeId(null);
    setHandlerFireLog([
      `[ai] ${bundle.appName} · ${clonedWidgets.length} UI · ${nextHandlers.length} HDL · ${bundle.atoms6nf.length} 6NF`,
    ]);
    const aiPlanet = createPlanetForGeneratedApp(bundle.appName, projectScope, config, {
      hasSensors: clonedWidgets.some((w) => Boolean(w.partId)),
      hasDisplay: meta.hasScreen,
      handlerCount: nextHandlers.length,
      lispCode: nextLisp,
    });
    const aiWorld: VoxelWorld =
      projectScope === 'planet'
        ? {
            name: `${bundle.appName} Planet`,
            revision: nextWorld.revision + 1,
            cells: projectPlanetToVoxelCells(aiPlanet) as VoxelWorld['cells'],
          }
        : nextWorld;
    setEpocPlanet(aiPlanet);
    setVoxelWorld(aiWorld);
    setQuadbitLattice(
      projectScope === 'planet'
        ? { ...exportEpochToQuadbitLattice(aiWorld, 0), name: aiWorld.name }
        : nextLattice
    );
    setHwaStore((prev) =>
      prependHwaHolon(prev, {
        tag: bundle.appName.slice(0, 12).toUpperCase(),
        layer: 'AI',
        payload: `${clonedWidgets.length}w/${nextHandlers.length}h/${bundle.atoms6nf.length}a`,
      })
    );
    updateDisk(() =>
      bundle.atoms6nf.reduce((acc, atom) => putAtom6nf(acc, atom), createDiskFromDataset('empty'))
    );
    setFb0Epoch((e) => e + 1);
  };

  const recoveryBannerNode = recoveryBanner ? (
    <div
      role="status"
      aria-label="Project auto-save recovery"
      className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 font-mono text-[11px] ${
        recoveryBanner.crashed
          ? 'border-amber-400/70 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100'
          : 'border-emerald-400/60 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-100'
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="font-bold">
          {recoveryBanner.crashed
            ? 'Recovered state after unexpected exit'
            : 'Restored auto-saved draft'}
        </span>
        <span className="truncate opacity-85">
          &ldquo;{recoveryBanner.envelope.workingSet.name || 'cqnl_project'}&rdquo; ·{' '}
          {new Date(recoveryBanner.envelope.savedAt).toLocaleTimeString()} · CRC32{' '}
          {recoveryBanner.envelope.crc32}
          {recoveryBanner.envelope.compacted ? ' · compacted' : ''}
        </span>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setRecoveryBanner(null)}
          className="rounded bg-emerald-600 px-2 py-0.5 text-[10.5px] font-bold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
        >
          Keep Recovered
        </button>
        <button
          type="button"
          onClick={handleSaveProjectToDisk}
          className="rounded border border-slate-400/60 bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold text-slate-800 hover:bg-white dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        >
          Download .cqnl
        </button>
        <button
          type="button"
          onClick={handleResetCleanProject}
          className="rounded border border-rose-400/60 bg-rose-50 px-2 py-0.5 text-[10.5px] font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
        >
          Start Fresh
        </button>
      </div>
    </div>
  ) : null;

  const workspaceConfirmModalNode = pendingWorkspaceConfirm ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-confirm-title"
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={() => setPendingWorkspaceConfirm(null)}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#0F141F]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="min-w-0 flex-1">
            <h2
              id="workspace-confirm-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {pendingWorkspaceConfirm.title}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {pendingWorkspaceConfirm.message}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingWorkspaceConfirm(null)}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              handleSaveProjectToDisk();
            }}
            className="rounded-md border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
          >
            Save .cqnl First
          </button>
          <button
            type="button"
            onClick={pendingWorkspaceConfirm.onConfirm}
            className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950"
          >
            {pendingWorkspaceConfirm.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (ideTab === 'studio') {
    return (
      <>
        {recoveryBannerNode}
        <Suspense fallback={<LensFallback label="Studio 5D" />}>
        <Mc5dFlowStudio
          theme={theme}
          config={config}
          appName={wysiwygAppName}
          world={voxelWorld}
          epocPlanet={epocPlanet}
          widgets={wysiwygWidgets}
          handlers={handlers}
          disk6nf={disk6nf}
          hwaStore={hwaStore}
          lispCode={effectiveLisp}
          asmCode={asmCode}
          fsmStateId={fsmStateId}
          displayValue={effectiveDisplayValue}
          lastTrace={calc.lastTrace}
          fireLog={handlerFireLog}
          flashFileCount={flashFiles.length}
          checksumHex={liveSummary.checksumHex}
          onToggleTheme={onToggleTheme}
          onChangeAppName={(next) => {
            setWysiwygAppName(next);
            setAppliedAppName(next);
            setUiSpec((prev) => ({ ...prev, name: next }));
          }}
          onChangeChip={handleChipChange}
          onChangeBoardModule={handleBoardModuleChange}
          onChangeProfile={handleProfileChange}
          onChangeWorld={handleChangeVoxelWorld}
          onChangePlanet={handleChangeEpocPlanet}
          onChangeLispCode={(nextLisp) => {
            setLogicMode('lisp');
            setLispCode(nextLisp);
            setFb0Epoch((e) => e + 1);
          }}
          onAddWidget={(widget) => {
            const next = [...wysiwygWidgets, widget];
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            widgetsRef.current = next;
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onUpdateWidget={(widget) => {
            const next = wysiwygWidgets.map((w) => (w.id === widget.id ? widget : w));
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            widgetsRef.current = next;
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onDeleteWidget={(widgetId) => {
            const next = wysiwygWidgets.filter((w) => w.id !== widgetId);
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            widgetsRef.current = next;
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setHandlers((prev) => {
              const reconciled = reconcileHandlersWithWidgets(prev, next);
              handlersRef.current = reconciled;
              return reconciled;
            });
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onUpdateWidgetValue={(id, value) => {
            setWysiwygWidgets((prev) => {
              const next = prev.map((w) => (w.id === id ? { ...w, value } : w));
              widgetsRef.current = next;
              return next;
            });
            setAppliedWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, value } : w)));
            setFb0Epoch((e) => e + 1);
          }}
          onAddHandler={(handler) => {
            setHandlers((prev) => {
              const next = [...prev, handler];
              handlersRef.current = next;
              return next;
            });
            setFb0Epoch((e) => e + 1);
          }}
          onUpdateHandler={(handler) => {
            setHandlers((prev) => {
              const next = prev.map((h) => (h.id === handler.id ? handler : h));
              handlersRef.current = next;
              return next;
            });
            setFb0Epoch((e) => e + 1);
          }}
          onDeleteHandler={(handlerId) => {
            setHandlers((prev) => {
              const next = prev.filter((h) => h.id !== handlerId);
              handlersRef.current = next;
              return next;
            });
            setFb0Epoch((e) => e + 1);
          }}
          onTriggerWidgetEvent={handleTriggerWidgetEvent}
          onSimulateVirtualStep={handleSimulateVirtualStep}
          onPutAtom={(input) => updateDisk((prev) => putAtom6nf(prev, input))}
          onRetractAtom={(atomId) => updateDisk((prev) => retractAtom6nf(prev, atomId))}
          onLoadDataset={(datasetId) => updateDisk(() => createDiskFromDataset(datasetId))}
          onCommitHwaHolon={(input) => {
            setHwaStore((prev) => prependHwaHolon(prev, input));
            setFb0Epoch((e) => e + 1);
          }}
          onApplyAiApp={handleApplyAiApp}
          specDoc={specDoc}
          umlModel={effectiveUmlModel}
          onChangeUmlModel={handleChangeUmlModel}
          pendingStoryToPresent={pendingStoryToPresent}
          onClearPendingStory={() => setPendingStoryToPresent(null)}
          ideaPrompt={ideaPrompt}
          onChangeIdeaPrompt={setIdeaPrompt}
          onOpenSpecPanel={() => setSpecModalOpen(true)}
          onApplyPipelineResult={handleApplyPipelineResult}
          onResetCleanProject={requestNewCleanProject}
          onResetFsm={handleResetFsm}
          onCalcDigit={handleDigit}
          onCalcOp={handleOp}
          onCalcClear={handleClear}
          onCalcNeg={handleNegate}
          onCalcEquals={handleEquals}
          onCustomLispEval={handleCustomLispEval}
          onDownloadZip={handleDownloadZip}
          onDownloadPrintableSpec={handleDownloadPrintableSpec}
          onSaveProjectToDisk={handleSaveProjectToDisk}
          onOpenProjectFromDisk={handleOpenProjectFromDisk}
          onOpenIdeTab={(tab) => setIdeTab(tab)}
          onNavigateSuite={(page) => {
            if (page === 'examples') requestOpenExamples();
            else onNavigate(page);
          }}
          onOpenProjectsModal={() => setProjectModalTab('projects')}
          onOpenSerialModal={() => setProjectModalTab('serial')}
          fb0Frame={fb0Frame}
          fb1Frame={fb1Frame}
          fbBindTarget={fbBindTarget}
          onChangeBindTarget={setFbBindTarget}
          liveSummary={liveSummary}
          onStepEpoch={handleStepEpoch}
          quadbitLattice={quadbitLattice}
          onSyncToQuadbit={(nextLattice) => {
            setQuadbitLattice(nextLattice);
            setFb0Epoch((e) => e + 1);
          }}
          onReverseEngineerCpp={handleReverseEngineerCpp}
          cppIntellisenseSymbols={cppIntellisenseSymbols}
        />
        </Suspense>
        {projectModalTab && (
          <Esp32ProjectModal
            initialTab={projectModalTab}
            currentAppName={wysiwygAppName || napkinDoc.title || 'ESP32 Project'}
            serialBaud={config.serialBaud}
            savedProjects={savedProjects}
            onClose={() => setProjectModalTab(null)}
            onSaveProject={handleSaveProject}
            onLoadProject={handleLoadProject}
            onDuplicateProject={(id) => setSavedProjects(duplicateProjectInStore(id).projects)}
            onDeleteProject={(id) => setSavedProjects(deleteProjectFromStore(id))}
            onExportBundle={handleExportProjectBundle}
            onImportBundle={handleImportProjectBundle}
            onLoadCqnlNetExample={handleLoadCqnlNetFromModal}
          />
        )}
        <LiveValidationToasts
          toasts={toasts}
          onDismiss={handleDismissToast}
          onJumpToTab={(t) => setIdeTab(t)}
        />
      {specModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Specification Document"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-1.5 backdrop-blur-xs sm:p-2"
          onClick={() => setSpecModalOpen(false)}
        >
          <div
            className="flex h-[96vh] max-h-[96vh] w-[98vw] max-w-none flex-col overflow-hidden rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <SpecDocumentPanel
              spec={specDoc}
              fullHeight
              refining={specRefining}
              onRefineRound={() => void handleRefineActiveSpec()}
              onHumanApprove={handleHumanApproveSpec}
              onAiApprove={handleAiApproveSpec}
              onReopenSpec={handleReopenSpecForUpdate}
              onRatify={handleRatifyActiveSpec}
              onDownloadPrintable={handleDownloadPrintableSpec}
              onSendToStudio={() => {
                setSpecModalOpen(false);
                setIdeTab('studio');
              }}
              onClose={() => setSpecModalOpen(false)}
            />
          </div>
        </div>
      )}
      {workspaceConfirmModalNode}
      </>
    );
  }

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-[#F5F7FB] text-slate-900 dark:bg-[#080B12] dark:text-slate-100">
      {/* Shared Studio 5D Animated Tesseract Manifold Backdrop */}
      <ManifoldBackdrop5d theme={theme} />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {/* Frosted Studio 5D Top Bar */}
        <header className="sticky top-0 z-30 flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/85 px-2 py-1 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D121C]/85">
          <div className="flex min-w-0 items-center gap-2">
            <NerdyAppHeaderExpr
              appName={wysiwygAppName}
              onChangeAppName={(next) => {
                setWysiwygAppName(next);
                setAppliedAppName(next);
                setUiSpec((prev) => ({ ...prev, name: next }));
              }}
              onClickRoot={() => onNavigate('landing')}
            />
            <label htmlFor="esp32-ide-chip" className="sr-only">
              Target ESP32 chip variant
            </label>
            <select
              id="esp32-ide-chip"
              value={chip.id}
              onChange={(e) => handleChipChange(e.target.value as Esp32ChipVariantId)}
              title={chip.summary}
              className="hidden rounded border border-slate-200 bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 focus:border-sky-500 focus:outline-none sm:block dark:border-slate-700 dark:bg-[#0B0F17] dark:text-sky-300"
            >
              {ESP32_CHIP_VARIANTS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.short}
                </option>
              ))}
            </select>
            <label htmlFor="esp32-ide-board-module" className="sr-only">
              Board memory module
            </label>
            <select
              id="esp32-ide-board-module"
              aria-label="Board memory module"
              value={config.boardModule ?? ''}
              onChange={(e) =>
                handleBoardModuleChange(e.target.value as Esp32BoardModuleId | '')
              }
              title="Select ESP32-S3 N16R8, N32R16V (1.8V VDD_SPI), or ESP32-P4 memory module"
              className="hidden rounded border border-indigo-200 bg-indigo-50/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 focus:border-indigo-500 focus:outline-none md:block dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200"
            >
              <option value="">Default Mem</option>
              {ESP32_BOARD_MODULES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.short} ({m.flashMb}M/{m.psramMb}M{m.vddSpiMv === 1800 ? ' 1.8V' : ''})
                </option>
              ))}
            </select>
            <label htmlFor="esp32-ide-profile" className="sr-only">
              Target display profile
            </label>
            <select
              id="esp32-ide-profile"
              value={config.profile}
              onChange={(e) => handleProfileChange(e.target.value as Esp32DisplayProfile)}
              className="hidden rounded border border-slate-200 bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 focus:border-sky-500 focus:outline-none xl:block dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
            >
              {ESP32_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.short}
                </option>
              ))}
            </select>
          </div>

          {/* Studio 5D 6-Stage Progression Rail (cross-wired to live IDE panels) */}
          <nav
            aria-label="Studio progression"
            className="hidden min-w-0 items-center gap-0.5 overflow-x-auto md:flex"
          >
            {(
              [
                {
                  id: 'empty',
                  code: '()',
                  label: 'Seed',
                  target: 'studio',
                  done: voxelWorld.cells.length > 0 || wysiwygWidgets.length > 0 || disk6nf.atoms.length > 0,
                },
                {
                  id: 'ai',
                  code: 'AI',
                  label: 'HWA',
                  target: 'hwa',
                  done: wysiwygWidgets.length > 0 || disk6nf.atoms.length > 0,
                },
                {
                  id: 'ui',
                  code: 'UI',
                  label: 'Qt<T>.',
                  target: 'wysiwyg',
                  done: wysiwygWidgets.length > 0,
                },
                {
                  id: 'hdl',
                  code: 'HDL',
                  label: 'FSM',
                  target: 'handlers',
                  done: handlers.length > 0,
                },
                {
                  id: 'logic',
                  code: 'LISP',
                  label: 'Code',
                  target: 'logic',
                  done: liveSummary.asmLines.length > 0 && !liveSummary.hasErrors,
                },
                {
                  id: 'test',
                  code: 'TEST',
                  label: 'Scope',
                  target: 'oscilloscope',
                  done: liveScopeTrace.fixedPointClosed,
                },
              ] as const
            ).map((stage) => {
              const active = ideTab === stage.target;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setIdeTab(stage.target)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    active && stage.id === 'test'
                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                      : active
                        ? 'bg-sky-500/15 text-sky-800 dark:text-sky-300'
                        : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      stage.done ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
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

          {/* Compact Right Action Cluster */}
          <div className="flex shrink-0 items-center gap-1">
            <nav aria-label="Suite navigation" className="hidden items-center gap-0.5 lg:flex">
              <button
                type="button"
                onClick={() => onNavigate('workbench')}
                className="shrink-0 whitespace-nowrap rounded px-1.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                Workbench
              </button>
              <button
                type="button"
                onClick={() => onNavigate('lab')}
                className="shrink-0 whitespace-nowrap rounded px-1.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                Lab
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fb0')}
                className="hidden shrink-0 whitespace-nowrap rounded px-1.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-950 xl:inline-block dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                fb0
              </button>
            </nav>

            <button
              type="button"
              onClick={() => setProjectModalTab('projects')}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FolderOpen className="h-3 w-3" />
              <span className="hidden xl:inline">Projects</span>
            </button>
            <button
              type="button"
              onClick={() => setFbModalOpen(true)}
              aria-label="Open /dev/fb* preview modal"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-sky-300 bg-sky-50/90 px-2 py-1 text-[11px] font-semibold text-sky-800 transition-colors hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
            >
              <Monitor className="h-3 w-3" />
              <span className="hidden md:inline">/dev/fb*</span>
            </button>
            <button
              type="button"
              onClick={() => setOllamaModalOpen(true)}
              aria-label="Open Ollama configuration"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-violet-300 bg-violet-50/90 px-2 py-1 text-[11px] font-semibold text-violet-800 transition-colors hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
            >
              <Cpu className="h-3 w-3" />
              <span className="hidden lg:inline">Ollama</span>
            </button>
            <button
              type="button"
              onClick={() => setProjectModalTab('serial')}
              aria-label="Open USB serial monitor"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Terminal className="h-3 w-3" />
              <span className="hidden 2xl:inline">Serial</span>
            </button>
            <PWAInstallButton />
            <HeaderFileMenu
              onNewProject={requestNewCleanProject}
              onOpenExamples={requestOpenExamples}
              onOpenProjectsModal={() => setProjectModalTab('projects')}
              onOpenSerialModal={() => setProjectModalTab('serial')}
              onOpenOllamaModal={() => setOllamaModalOpen(true)}
              onOpenFlashPanel={() => setIdeTab('package')}
              onDownloadZip={handleDownloadZip}
              onDownloadPrintableSpec={handleDownloadPrintableSpec}
              onSaveProjectToDisk={handleSaveProjectToDisk}
              onOpenProjectFromDisk={handleOpenProjectFromDisk}
            />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white/90 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        {/* Shared Studio 5D (TOOL) <-> Textbook & Teaching Lenses Bar */}
        <StudioScopeNavBar
          activeTab={ideTab}
          onSelectPrimary={(tab) => setIdeTab(tab)}
          onSelectSecondary={(tab) => setIdeTab(tab)}
          onOpenTextbook={() => (onOpenBookChapter ? onOpenBookChapter() : onNavigate('book'))}
          onOpenExamples={requestOpenExamples}
          onOpenSpec={() => setSpecModalOpen(true)}
          specScore={specDoc?.ratificationScore ?? null}
          isContractSealed={specDoc?.status === 'contract_sealed'}
          rightSlot={
            <>
              <select
                aria-label="Project scope"
                value={projectScope}
                onChange={(e) => handleChangeProjectScope(e.target.value as EpocPlanetScope)}
                title={epocPlanetSpec.summary}
                className="rounded border border-emerald-500/40 bg-emerald-50/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 focus:outline-none dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-200"
              >
                <option value="single">()</option>
                <option value="planet">
                  Planet ({epocPlanetSpec.enabledCount}/{getMaxEpocSpecialists(config)})
                </option>
              </select>

              {liveValidation.errorCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIdeTab(liveValidation.issues[0]?.targetTab ?? 'voxel')}
                  className="rounded border border-rose-500/50 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  {liveValidation.errorCount} err
                </button>
              )}

              <label className="hidden cursor-pointer items-center gap-1 whitespace-nowrap font-mono text-[10px] text-slate-600 sm:inline-flex dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.psramOctal}
                  onChange={(e) => setConfig((prev) => ({ ...prev, psramOctal: e.target.checked }))}
                  className="rounded border-slate-300 accent-sky-600"
                />
                <span>
                  {getEffectiveFlashMb(config)}M/{getEffectivePsramMb(config)}M
                  {getEffectiveVddSpiMv(config) === 1800 ? ' 1.8V' : ''}
                </span>
              </label>

              {chip.id === 'esp32_p4' && (
                <label className="hidden cursor-pointer items-center gap-1 whitespace-nowrap font-mono text-[10px] text-sky-700 sm:inline-flex dark:text-sky-300">
                  <input
                    type="checkbox"
                    checked={Boolean(config.companionC6)}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, companionC6: e.target.checked }))
                    }
                    className="rounded border-slate-300 accent-sky-600"
                  />
                  <span>C6 SDIO</span>
                </label>
              )}

              {meta.hasScreen && (
                <>
                  <label className="hidden cursor-pointer items-center gap-1 whitespace-nowrap font-mono text-[10px] text-slate-600 sm:inline-flex dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={config.stripDma}
                      onChange={(e) => setConfig((prev) => ({ ...prev, stripDma: e.target.checked }))}
                      className="rounded border-slate-300 accent-sky-600"
                    />
                    <span>DMA</span>
                  </label>

                  <select
                    aria-label="SPI clock frequency"
                    value={config.spiMhz}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        spiMhz: Number(e.target.value) as 20 | 40 | 80,
                      }))
                    }
                    className="rounded border border-slate-200 bg-white/90 px-1 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                  >
                    <option value={20}>20M</option>
                    <option value={40}>40M</option>
                    <option value={80}>80M</option>
                  </select>
                </>
              )}

              {lastAutosaveAt && (
                <span
                  title={`Auto-saved locally at ${new Date(lastAutosaveAt).toLocaleString()}`}
                  className="hidden font-mono text-[10px] text-emerald-700 tabular-nums 2xl:inline dark:text-emerald-300"
                >
                  Saved {new Date(lastAutosaveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              )}

              <span className="hidden font-mono text-[10px] text-slate-500 tabular-nums xl:inline dark:text-slate-400">
                {(budget.totalSramBytes / 1024).toFixed(0)}KB ({sramPct}%) ·{' '}
                {meta.width > 0 ? `${meta.width}×${meta.height}${meta.shape === 'round' ? 'Ø' : ''}` : 'headless'}
              </span>
            </>
          }
        />

        {recoveryBannerNode}

        <main className="flex w-full flex-1 flex-col gap-2 overflow-x-hidden p-2">

      {radioWarnings.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="font-mono">{radioWarnings[0]}</span>
        </div>
      )}

      {/* Portal-in Breadcrumb: shown for secondary tools (Scope-family panels render their own unified instrument header) */}
      {ideTab !== 'voxel' &&
        !['oscilloscope', 'epoc', 'uml', 'quadbit5d', 'narrative', 'hwa', 'wysiwyg', 'logic', 'datastore', 'handlers', 'teams', 'components'].includes(ideTab) &&
        (() => {
        if (ideTab === 'cqnlnet') {
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-emerald-50/70 px-2.5 py-1 dark:border-emerald-500/25 dark:bg-emerald-500/10">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-emerald-950 dark:text-emerald-100">
                <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="font-semibold">CQNL_NET_A|B · Dual-Node Proof</span>
                <span className="text-emerald-700/70 dark:text-emerald-300/70">/</span>
                <span>Node A (Display Hub) ↔ Node B (Headless Edge HTTP) · Wi-Fi + BLE → cqnl_net</span>
              </div>
              <button
                type="button"
                onClick={() => setIdeTab('studio')}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Sparkles className="h-3 w-3" />
                <span>← Studio 5D</span>
              </button>
            </div>
          );
        }
        if (
          ideTab === 'epoc' ||
          ideTab === 'uml' ||
          ideTab === 'oscilloscope' ||
          ideTab === 'teams' ||
          ideTab === 'components'
        ) {
          return null;
        }
        const activePortal = getPortalByTab(ideTab);
        return (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-emerald-50/70 px-2.5 py-1 dark:border-emerald-500/25 dark:bg-emerald-500/10">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-emerald-950 dark:text-emerald-100">
              <Box className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="font-semibold">{IDE_MC5D_EQUATIONS.forward}</span>
              <span className="text-emerald-700/70 dark:text-emerald-300/70">/</span>
              <span className="tabular-nums">{formatPortalCoord(activePortal)}</span>
              <span className="text-emerald-700/70 dark:text-emerald-300/70">·</span>
              <span className="inline-flex items-center gap-1 font-semibold">
                <span
                  className="inline-block h-2 w-2 rounded-[2px]"
                  style={{ backgroundColor: activePortal.colorHex }}
                />
                {activePortal.blockShort} · {activePortal.label}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIdeTab('voxel')}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              <Box className="h-3 w-3" />
              <span>← Voxel 5D World</span>
            </button>
          </div>
        );
      })()}

      {/* STAGE 0: Napkin Sketch → Reality Studio */}
      {ideTab === 'sketch' && (
        <NapkinSketchPanel
          doc={napkinDoc}
          config={config}
          theme={theme}
          onChangeDoc={setNapkinDoc}
          onChangeProfile={handleProfileChange}
          onCommitToIde={handleCommitNapkin}
          onDownloadFlashZip={handleDownloadZip}
        />
      )}

      {/* HWA EDIT MODE: 5D -> 4D -> 3D -> 2D -> 1D -> quadbit || () */}
      {ideTab === 'hwa' && (
        <ScopePanelFrame
          panelId="hwa"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <HwaEditView
            theme={theme}
            appName={wysiwygAppName}
            ideaPrompt={ideaPrompt}
            config={config}
            widgets={wysiwygWidgets}
            handlers={handlers}
            lispCode={lispCode}
            asmLines={liveSummary.asmLines}
            cycles={logicExec.cycles}
            heapCells={logicExec.heapCells}
            vmOutput={logicExec.output}
            disk={disk6nf}
            fsmStateId={fsmStateId}
            checksumHex={liveSummary.checksumHex}
            onChangeAppName={(next) => {
              setWysiwygAppName(next);
              setAppliedAppName(next);
            }}
            onChangeIdeaPrompt={setIdeaPrompt}
            onChangeProfile={handleProfileChange}
            onChangeConfig={setConfig}
            onChangeWidgets={handleLiveWidgetsMirror}
            onChangeLispCode={(next) => {
              setLispCode(next);
              setLogicMode('lisp');
              setDisplaySource('code');
            }}
            onAddHardwarePart={handleAddHardwarePart}
            onGenerateVirtualHandlers={handleGenerateVirtualHandlers}
            onSimulateVirtualStep={handleSimulateVirtualStep}
            onPutAtom={(input) => updateDisk((prev) => putAtom6nf(prev, input))}
            onRetractAtom={(atomId) => updateDisk((prev) => retractAtom6nf(prev, atomId))}
            onOpenTab={(tab) => setIdeTab(tab)}
            onDownloadFlashZip={handleDownloadZip}
          />
        </ScopePanelFrame>
      )}

      {/* 3D MODEL: 5D Code-Paths Tensor & Datum/Factum Traceability */}
      {ideTab === 'tensor' && (
        <Suspense fallback={<LensFallback label="5D Tensor View" />}>
          <Tensor5dView
            graph={trace5dGraph}
            theme={theme}
            epocPlanet={epocPlanet}
            onOpenStage={(stage) => setIdeTab(stage)}
            onDownloadFlashZip={handleDownloadZip}
          />
        </Suspense>
      )}

      {/* STAGE 1: Idea (Brainstorm with BE <>) */}
      {ideTab === 'idea' && (
        <BeBrainstormPanel
          profile={config.profile}
          initialTitle={wysiwygAppName}
          initialPrompt={ideaPrompt}
          onChangeProfile={handleProfileChange}
          onAcceptBlueprint={handleAcceptBlueprint}
        />
      )}

      {/* TOOL: Freenove ESP32-S3 Starter Kit (FNK0082 / FNK0083) */}
      {ideTab === 'kit' && (
        <FreenoveKitPanel
          profile={config.profile}
          activeProjectId={activeKitProjectId}
          onLoadProject={handleLoadFreenoveProject}
          onAddHardwarePart={handleAddHardwarePart}
        />
      )}

      {/* STAGE 3: (. ASM (. LISP ())) Interactive Debugger */}
      {ideTab === 'debug' && (
        <IdeDebuggerPanel
          mode={logicMode}
          lispCode={lispCode}
          asmCode={asmCode}
          onChangeMode={handleSwitchLogicMode}
          onChangeLisp={(next) => {
            setLispCode(next);
            setDisplaySource('code');
          }}
          onChangeAsm={(next) => {
            setAsmCode(next);
            setDisplaySource('code');
          }}
          onSendToSimulator={() => setIdeTab('trace')}
        />
      )}

      {/* STAGE 4: Simulated Visual ESP32-S3 + Selected Display Module */}
      {ideTab === 'trace' && (
        <div className="flex min-w-0 flex-col gap-1.5">
        <div className="grid min-w-0 gap-1.5 xl:grid-cols-[296px_minmax(0,1fr)]">
          {/* Left Rail: Live Qt<T> App View + Dual /dev/fb1 & /dev/fb0 Preview + GPIO Pin Editor */}
          <div className="flex min-w-0 flex-col gap-1.5">
            <QtAppSurface
              config={config}
              appName={appliedAppName}
              widgets={appliedWidgets}
              handlers={handlers}
              fsmStateId={fsmStateId}
              displayValue={effectiveDisplayValue}
              lastTrace={
                customOutOverride !== null
                  ? calc.lastTrace
                  : displaySource === 'code'
                    ? `${liveSummary.appName} (${liveSummary.mode.toUpperCase()} live)`
                    : calc.lastTrace
              }
              onCalcDigit={handleDigit}
              onCalcOp={handleOp}
              onCalcClear={handleClear}
              onCalcNeg={handleNegate}
              onCalcEquals={handleEquals}
              onCustomLispEval={handleCustomLispEval}
              onUpdateWidgetValue={(id, nextVal) => {
                setAppliedWidgets((prev) =>
                  prev.map((w) => (w.id === id ? { ...w, value: nextVal } : w))
                );
                setWysiwygWidgets((prev) =>
                  prev.map((w) => (w.id === id ? { ...w, value: nextVal } : w))
                );
                setFb0Epoch((e) => e + 1);
              }}
              onUpdateWidgetActiveChild={(id, activeChildIdx) => {
                setAppliedWidgets((prev) =>
                  prev.map((w) => (w.id === id ? { ...w, activeChildIdx } : w))
                );
                setWysiwygWidgets((prev) =>
                  prev.map((w) => (w.id === id ? { ...w, activeChildIdx } : w))
                );
                setFb0Epoch((e) => e + 1);
              }}
              onTriggerWidgetEvent={handleTriggerWidgetEvent}
              onSimulateVirtualStep={handleSimulateVirtualStep}
            />

            {/* Embedded Dual Framebuffer Preview (/dev/fb1 Qt<T> UI & /dev/fb0 Heartbeat) */}
            <Esp32Fb0Preview
              config={config}
              frame={fb0Frame}
              fb1Frame={fb1Frame}
              widgets={appliedWidgets}
              bindTarget={fbBindTarget}
              onChangeBindTarget={setFbBindTarget}
              summary={liveSummary}
              displayValue={effectiveDisplayValue}
              compact
              onStepEpoch={handleStepEpoch}
            />

            {/* GPIO Pinout Editor */}
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="flex items-center justify-between gap-2 pb-2">
                <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  GPIO Pin Assignment
                </h2>
                <button
                  type="button"
                  onClick={handleResetPins}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Defaults</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {pinFields.map((pf) => (
                  <label
                    key={pf.key}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#0B0F17]"
                  >
                    <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {pf.label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={chip.maxGpio}
                      value={config.pins[pf.key]}
                      onChange={(e) => handlePinChange(pf.key, e.target.value)}
                      className="w-12 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-900 tabular-nums focus:border-sky-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </label>
                ))}
              </div>

              {pinIssues.length > 0 && (
                <div className="mt-2.5 flex flex-col gap-1 rounded-md border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                  {pinIssues.map((issue, idx) => (
                    <div key={`${issue.pinName}-${idx}`} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{issue.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Interactive SVG Pinout + Logic Analyzer + Trace Log */}
          <Esp32PinoutTracer
            config={config}
            pinIssues={pinIssues}
            busIssues={busIssues}
            frames={frames}
            activeStep={clampedStep}
            displayValue={effectiveDisplayValue}
            onSelectStep={setActiveTraceStep}
            onStepPrev={() => setActiveTraceStep((s) => Math.max(0, s - 1))}
            onStepNext={() => setActiveTraceStep((s) => Math.min(frames.length - 1, s + 1))}
          />
        </div>
        <SensorSimPanel
          config={config}
          widgets={appliedWidgets}
          onPlaceHardwarePart={(partId, pins, value) => {
            const currentWidgets = widgetsRef.current;
            const currentHandlers = handlersRef.current;
            const created = createHardwareQtWidget(partId, currentWidgets, config.profile);
            const nextHw: QtCanvasWidget = { ...created, pins: pins.length ? [...pins] : created.pins, value };
            const nextWidgets = [...currentWidgets, nextHw];
            widgetsRef.current = nextWidgets;
            const code = generateWysiwygCode(nextWidgets, wysiwygAppName, config.profile);
            setWysiwygWidgets(nextWidgets);
            setAppliedWidgets(nextWidgets.map((w) => ({ ...w })));
            setAppliedAppName(wysiwygAppName);
            setLispCode(code.lisp);
            setAsmCode(code.asm);
            setQtLayoutCpp(code.cpp);
            const merged = buildAllVirtualSensorHandlers(nextWidgets, currentHandlers);
            if (merged.length !== currentHandlers.length) {
              handlersRef.current = merged;
              setHandlers(merged);
            }
            setFb0Epoch((e) => e + 1);
          }}
          onSyncPartValue={(partId, value) => {
            setAppliedWidgets((prev) => {
              const hasMatch = prev.some((w) => w.partId === partId);
              if (!hasMatch) return prev;
              return prev.map((w) => (w.partId === partId ? { ...w, value } : w));
            });
            setWysiwygWidgets((prev) => {
              const hasMatch = prev.some((w) => w.partId === partId);
              if (!hasMatch) return prev;
              return prev.map((w) => (w.partId === partId ? { ...w, value } : w));
            });
            setFb0Epoch((e) => e + 1);
          }}
        />
        </div>
      )}

      {/* TAB 2: Qt<T> WYSIWYG UI Editor */}
      {ideTab === 'wysiwyg' && (
        <ScopePanelFrame
          panelId="wysiwyg"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <QtWysiwygEditor
            config={config}
            widgets={wysiwygWidgets}
            handlers={handlers}
            appName={wysiwygAppName}
            liveDisplayValue={effectiveDisplayValue}
            hasUnappliedChanges={hasUnappliedWysiwyg}
            focusWidgetId={focusWysiwygWidgetId}
            specDoc={specDoc}
            umlModel={effectiveUmlModel}
            onChangeWidgets={handleLiveWidgetsMirror}
            onChangeAppName={(next) => {
              setWysiwygAppName(next);
              setAppliedAppName(next);
            }}
            onRenameWidgetId={(oldId, newId) => {
              setHandlers((prev) => renameWidgetInHandlers(prev, oldId, newId));
            }}
            onApplyToIde={handleApplyWysiwyg}
            onAttachHandler={(widgetId) => {
              setFocusHandlerId(null);
              setFocusHandlerWidgetId(widgetId);
              setIdeTab('handlers');
            }}
            onOpenHandler={(handlerId, widgetId) => {
              setFocusHandlerId(handlerId);
              setFocusHandlerWidgetId(widgetId);
              setIdeTab('handlers');
            }}
          />
        </ScopePanelFrame>
      )}

      {/* TAB: WYSIWYG Lisp Logic & Qt<T> Handlers + Combined ASM/LISP State Machine */}
      {ideTab === 'handlers' && (
        <ScopePanelFrame
          panelId="handlers"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <LispHandlerEditor
            widgets={wysiwygWidgets}
            handlers={handlers}
            initialWidgetId={focusHandlerWidgetId}
            initialHandlerId={focusHandlerId}
            activeStateId={fsmStateId}
            lastFiredEdgeId={lastFiredEdgeId}
            fireLog={handlerFireLog}
            onChangeHandlers={setHandlers}
            onFireHandler={executeHandlerRuntime}
            onGenerateVirtualHandlers={handleGenerateVirtualHandlers}
            onSimulateVirtualStep={handleSimulateVirtualStep}
            onResetFsm={handleResetFsm}
            appName={wysiwygAppName}
            onRunInDebugger={(handlerLisp) => {
              setLogicMode('lisp');
              setLispCode(handlerLisp);
              setDisplaySource('code');
              setIdeTab('debug');
            }}
          />
        </ScopePanelFrame>
      )}

      {/* TAB 3: HTTP /dev/fb0 + /dev/fb1 Canvas Server */}
      {ideTab === 'http' && (
        <Esp32HttpFb0Panel
          config={config}
          frame={fb0Frame}
          fb1Frame={fb1Frame}
          widgets={appliedWidgets}
          bindTarget={fbBindTarget}
          onChangeBindTarget={setFbBindTarget}
          summary={liveSummary}
          displayValue={effectiveDisplayValue}
          onStepEpoch={handleStepEpoch}
        />
      )}

      {/* TAB: 6NF Temporal Datastore (SPIFFS / Disk Persistence) */}
      {ideTab === 'datastore' && (
        <ScopePanelFrame
          panelId="datastore"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <Datastore6nfPanel
            disk={disk6nf}
            appName={appliedAppName}
            onLoadDataset={(datasetId) => updateDisk(() => createDiskFromDataset(datasetId))}
            onPutAtom={(input: {
              entityType: string;
              entityId: string;
              attr: string;
              value: string;
              valueType: Datastore6nfValueType;
            }) => updateDisk((prev) => putAtom6nf(prev, input))}
            onRetractAtom={(atomId) => updateDisk((prev) => retractAtom6nf(prev, atomId))}
          />
        </ScopePanelFrame>
      )}

      {/* TAB 4: UI & Logic (Lisp <-> ASM) */}
      {ideTab === 'logic' && (
        <ScopePanelFrame
          panelId="logic"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => handleSwitchLogicMode('lisp')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    logicMode === 'lisp'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Lisp Source
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchLogicMode('asm')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    logicMode === 'asm'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Raw ASM
                </button>
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {liveSummary.hasErrors ? 'Sync paused (fix error)' : `Live synced · CRC ${liveSummary.checksumHex.slice(2, 8)}`}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onLoadInWorkbench(activeSource, logicMode)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Open in Workbench</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid min-w-0 gap-1.5 lg:grid-cols-2">
            {/* Editable Logic Pane */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {logicMode === 'lisp' ? 'logic/app.lisp' : 'logic/app.asm'}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Updates main.cpp · fb0 · ZIP live
                </span>
              </div>
              <CodeEditor
                value={activeSource}
                onChange={(next) => {
                  if (logicMode === 'lisp') setLispCode(next);
                  else setAsmCode(next);
                  setDisplaySource('code');
                }}
                lang={logicMode}
                variant="dark"
                ariaLabel={logicMode === 'lisp' ? 'ESP32 IDE Lisp editor' : 'ESP32 IDE Assembly editor'}
                heightClass="h-[360px]"
              />
            </section>

            {/* Live Compiled ASM Output */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Compiled Assembly &amp; VM Output
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {liveSummary.asmLines.length} ops · {logicExec.cycles} cycles · {logicExec.heapCells} heap cells
                </span>
              </div>
              <CodeHighlight
                code={
                  logicMode === 'lisp'
                    ? logicExec.asm || '; fix syntax error to view compiled assembly'
                    : asmCode
                }
                lang="asm"
                className="h-[318px] p-4"
              />
              <div className="border-t border-slate-800 bg-slate-950 px-4 py-2.5 font-mono text-xs">
                {logicExec.errors.length > 0 ? (
                  <span className="text-rose-400">Error: {logicExec.errors[0].message}</span>
                ) : (
                  <span className="text-emerald-300">
                    VM Output: {logicExec.output.join(' · ') || '(no emit output)'}
                  </span>
                )}
              </div>
            </section>
          </div>

          {/* Embedded Dual Framebuffer Render (/dev/fb1 UI + /dev/fb0 Heartbeat) */}
          <div className="mx-auto w-full max-w-xl">
            <Esp32Fb0Preview
              config={config}
              frame={fb0Frame}
              fb1Frame={fb1Frame}
              widgets={appliedWidgets}
              bindTarget={fbBindTarget}
              onChangeBindTarget={setFbBindTarget}
              summary={liveSummary}
              displayValue={effectiveDisplayValue}
              onStepEpoch={handleStepEpoch}
            />
          </div>
        </div>
        </ScopePanelFrame>
      )}

      {/* TAB: Brand-New 5D -> 1D over Quadbit Paradigm IDE */}
      {ideTab === 'quadbit5d' && (
        <ScopePanelFrame
          panelId="quadbit5d"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <Quadbit5dIdePanel
            config={config}
            appSeed={`${appliedAppName}|${liveSummary.checksumHex}|${appliedWidgets.length}`}
            lattice={quadbitLattice}
            onChangeLattice={(next) => {
              setQuadbitLattice(next);
              setFb0Epoch((e) => e + 1);
            }}
            onSendToCode={(code, mode) => {
              setLogicMode(mode);
              if (mode === 'lisp') setLispCode(code);
              else setAsmCode(code);
              setDisplaySource('code');
              setIdeTab('logic');
            }}
          />
        </ScopePanelFrame>
      )}

      {/* TAB: 3D+t Narrative Development Interface across () */}
      {ideTab === 'narrative' && (
        <ScopePanelFrame
          panelId="narrative"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <Suspense fallback={<LensFallback label="3D+t Narrative" />}>
            <Narrative3dtView
              input={{
                appName: appliedAppName,
                ideaPrompt,
                config,
                widgets: appliedWidgets,
                handlers,
                lispCode: effectiveLisp,
                asmLines: liveSummary.asmLines,
                cycles: logicExec.cycles,
                heapCells: logicExec.heapCells,
                vmOutput: logicExec.output,
                disk: disk6nf,
                quadbitLattice,
                checksumHex: liveSummary.checksumHex,
                flashFileCount: flashFiles.length,
                fsmStateId,
              }}
              theme={theme}
              onOpenStage={(stage) => setIdeTab(stage)}
            />
          </Suspense>
        </ScopePanelFrame>
      )}

      {/* TAB: Minecraft 3D+t over 4D Voxel IDE with 5D Physical & Tautological Resolution */}
      {ideTab === 'voxel' && (
        <Suspense fallback={<LensFallback label="Voxel 5D World" />}>
        <VoxelMinecraftIdePanel
          config={config}
          world={voxelWorld}
          quadbitLattice={quadbitLattice}
          epocPlanet={epocPlanet}
          hwaStore={hwaStore}
          ideSnapshot={liveIdeSnapshot}
          widgets={wysiwygWidgets}
          handlers={handlers}
          disk6nf={disk6nf}
          lispCode={effectiveLisp}
          asmCode={asmCode}
          theme={theme}
          onChangeWorld={handleChangeVoxelWorld}
          onChangePlanet={handleChangeEpocPlanet}
          onSyncToQuadbit={(nextLattice) => {
            setQuadbitLattice(nextLattice);
            setFb0Epoch((e) => e + 1);
          }}
          onCommitHwaHolon={(input) => {
            setHwaStore((prev) => prependHwaHolon(prev, input));
            setFb0Epoch((e) => e + 1);
          }}
          onOpenIdeTab={(tab) => setIdeTab(tab)}
          onAddWidget={(widget) => {
            const next = [...wysiwygWidgets, widget];
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            widgetsRef.current = next;
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setLispCode(code.lisp);
            setAsmCode(code.asm);
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onUpdateWidget={(widget) => {
            const next = wysiwygWidgets.map((w) => (w.id === widget.id ? widget : w));
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            widgetsRef.current = next;
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setLispCode(code.lisp);
            setAsmCode(code.asm);
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onDeleteWidget={(widgetId) => {
            const next = wysiwygWidgets.filter((w) => w.id !== widgetId);
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            widgetsRef.current = next;
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setHandlers((prev) => {
              const reconciled = reconcileHandlersWithWidgets(prev, next);
              handlersRef.current = reconciled;
              return reconciled;
            });
            setLispCode(code.lisp);
            setAsmCode(code.asm);
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onAddHandler={(handler) => {
            setHandlers((prev) => [...prev, handler]);
            setFb0Epoch((e) => e + 1);
          }}
          onUpdateHandler={(handler) => {
            setHandlers((prev) => prev.map((h) => (h.id === handler.id ? handler : h)));
            setFb0Epoch((e) => e + 1);
          }}
          onDeleteHandler={(handlerId) => {
            setHandlers((prev) => prev.filter((h) => h.id !== handlerId));
            setFb0Epoch((e) => e + 1);
          }}
          onChangeLispCode={(nextLisp) => {
            setLogicMode('lisp');
            setLispCode(nextLisp);
            setFb0Epoch((e) => e + 1);
          }}
          onPutAtom={(input) => updateDisk((prev) => putAtom6nf(prev, input))}
          onRetractAtom={(atomId) => updateDisk((prev) => retractAtom6nf(prev, atomId))}
          onLoadDataset={(datasetId) => updateDisk(() => createDiskFromDataset(datasetId))}
          onApplyAiApp={handleApplyAiApp}
        />
        </Suspense>
      )}

      {/* TAB: EPOC Planet On a Chip */}
      {ideTab === 'epoc' && (
        <ScopePanelFrame
          panelId="epoc"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <EpocPlanetPanel
            config={config}
            planet={epocPlanet}
            projectScope={projectScope}
            onChangeProjectScope={handleChangeProjectScope}
            onChangePlanet={handleChangeEpocPlanet}
            onOpen5dPlanet={() => setIdeTab('voxel')}
            onOpenHeaderInPackage={() => {
              setSelectedFilePath('src/epoc_planet.h');
              setIdeTab('package');
            }}
          />
        </ScopePanelFrame>
      )}

      {ideTab === 'uml' && (
        <ScopePanelFrame
          panelId="uml"
          trace={liveScopeTrace}
          metrics={scopeCrosswireMetrics}
          onJumpToTab={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          studioStatsLabel={`${wysiwygWidgets.length}Qt · ${handlers.length}HDL · ${disk6nf.atoms.length}a`}
          onOpenFbModal={() => setFbModalOpen(true)}
        >
          <Suspense fallback={<LensFallback label="UML→Scheme Studio" />}>
            <UmlSchemeStudio
              config={config}
              model={effectiveUmlModel}
              onChangeModel={handleChangeUmlModel}
              specDoc={specDoc}
              onChangeSpecDoc={setSpecDoc}
              onMaterializeToStudio={handleMaterializeUml}
              onPresentVisualStory={(story) => {
                setPendingStoryToPresent(story);
                setIdeTab('studio');
              }}
              onBackToStudio={() => setIdeTab('studio')}
            />
          </Suspense>
        </ScopePanelFrame>
      )}

      {ideTab === 'cqnlnet' && (
        <CqnlNetProofPanel onLoadProjectBundle={handleLoadCqnlNetBundle} />
      )}

      {ideTab === 'teams' && (
        <TeamsPanel
          onBackToStudio={() => setIdeTab('studio')}
          onOpenOllama={() => setOllamaModalOpen(true)}
        />
      )}

      {ideTab === 'components' && (
        <ComponentsTextbookPanel
          onBackToStudio={() => setIdeTab('studio')}
          onLoadUmlEntities={(model) => {
            setUmlModel(model);
            setIdeTab('uml');
            setToasts([
              {
                id: `kb-uml-${Date.now().toString(36)}`,
                severity: 'ok',
                source: 'Components KB → UML',
                message: `Loaded ${model.classes.length} HWA entities and ${model.relations.length} relations into UML→Scheme.`,
              },
            ]);
          }}
        />
      )}

      {ideTab === 'oscilloscope' && (
        <OscilloscopeDebuggerView
          variant="panel"
          trace={liveScopeTrace}
          onJumpToTab={(t) => setIdeTab(t)}
          crosswireMetrics={scopeCrosswireMetrics}
          onCrossJump={(t) => setIdeTab(t)}
          onBackToStudio={() => setIdeTab('studio')}
          onOpenFbModal={() => setFbModalOpen(true)}
        />
      )}

      {ideTab === 'library' && (
        <Esp32CqnlQtLibPanel
          config={config}
          appName={appliedAppName}
          widgets={appliedWidgets}
          hwaStore={hwaStore}
          fileOverrides={libFileOverrides}
          onEditLibFile={(path, next) => handleEditPackageFile(`lib/ESP32_CQNL_QT/${path}`, next)}
          onRevertLibFile={(path) => handleRevertPackageFile(`lib/ESP32_CQNL_QT/${path}`)}
          onSyncToStudio5d={(path, content) =>
            handleReverseEngineerCpp(`lib/ESP32_CQNL_QT/${path}`, content)
          }
          intellisenseSymbols={cppIntellisenseSymbols}
          onSelectChip={handleChipChange}
          onApplyMaxConfig={() => {
            setConfig((prev) => applyMaxCapabilityConfig(prev));
            setFb0Epoch((e) => e + 1);
          }}
          onPrependHolon={(input) => setHwaStore((prev) => prependHwaHolon(prev, input))}
          onToggleMeshFlag={(field) =>
            setHwaStore((prev) => ({
              ...prev,
              [field]: !prev[field],
            }))
          }
          onResetHwaStore={() => setHwaStore(createSeededHwaStore(64))}
        />
      )}

      {/* TAB 3: Flash Package Explorer + Direct C/C++ Editor + Pure-TS PKZIP Download */}
      {ideTab === 'package' && (
        <div className="grid min-w-0 gap-1.5 lg:grid-cols-[268px_minmax(0,1fr)]">
          <aside className="flex min-w-0 flex-col gap-1.5 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-col gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Flash Bundle ({flashFiles.length})
                </span>
                <div className="flex items-center gap-1.5">
                  {editedFileCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetAllFileOverrides}
                      title="Revert all hand-tuned file edits and remove custom files"
                      className="font-mono text-[10px] font-semibold text-amber-700 hover:underline dark:text-amber-300"
                    >
                      {editedFileCount} edited · Reset
                    </button>
                  )}
                  <span className="font-mono text-[10px] text-emerald-700 tabular-nums dark:text-emerald-400">
                    ${bomReport.estimatedTotalUsd.toFixed(0)}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { label: 'BOM', path: 'docs/BOM.md' },
                    { label: 'Asm', path: 'docs/HARDWARE_ASSEMBLY.md' },
                    { label: 'Deploy', path: 'docs/DEPLOYMENT_GUIDE.md' },
                    { label: 'EPOC', path: 'src/epoc_planet.h' },
                  ] as const
                ).map((doc) => {
                  const isActive = activeFile.path === doc.path;
                  return (
                    <button
                      key={doc.path}
                      type="button"
                      onClick={() => setSelectedFilePath(doc.path)}
                      className={`rounded border px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                        isActive
                          ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-400 hover:bg-sky-50/50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300'
                      }`}
                    >
                      {doc.label}
                    </button>
                  );
                })}
              </div>

              {addingCustomFile ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateCustomFile();
                  }}
                  className="flex items-center gap-1 pt-0.5"
                >
                  <input
                    type="text"
                    value={newCustomFilePath}
                    onChange={(e) => setNewCustomFilePath(e.target.value)}
                    aria-label="New package file path"
                    placeholder="src/custom_hook.hpp"
                    autoFocus
                    className="min-w-0 flex-1 rounded border border-sky-400 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-900 focus:outline-none dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="rounded bg-sky-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingCustomFile(false)}
                    className="rounded border border-slate-200 px-1.5 py-1 font-mono text-[10px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    ×
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingCustomFile(true)}
                  className="inline-flex w-full items-center justify-center gap-1 rounded border border-dashed border-slate-300 bg-slate-50/70 px-2 py-1 font-mono text-[10.5px] font-medium text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:border-sky-500 dark:hover:text-sky-300"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add C/C++ or Source File</span>
                </button>
              )}
            </div>
            <div className="flex max-h-[420px] flex-col gap-0.5 overflow-y-auto">
              {flashFiles.map((file) => {
                const active = file.path === activeFile.path;
                const isCustom = customFilePathSet.has(file.path);
                const isModified = fileOverrides[file.path] !== undefined || isCustom;
                return (
                  <div key={file.path} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedFilePath(file.path)}
                      className={`flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left font-mono text-[11px] transition-colors ${
                        active
                          ? 'bg-sky-50 font-semibold text-sky-900 dark:bg-sky-500/15 dark:text-sky-200'
                          : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{file.path}</span>
                      </span>
                      {isModified && (
                        <span
                          title={isCustom ? 'Custom file (included in ZIP)' : 'Hand-tuned override (included in ZIP)'}
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${isCustom ? 'bg-emerald-400' : 'bg-amber-400'}`}
                        />
                      )}
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomFile(file.path)}
                        aria-label={`Remove ${file.path}`}
                        title={`Remove ${file.path}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleDownloadZip}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Full .zip{editedFileCount > 0 ? ` (${editedFileCount} edited)` : ''}</span>
            </button>
          </aside>

          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {activeFile.path}
                </span>
                {isActiveFileModified && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      isActiveFileCustom
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    {isActiveFileCustom ? 'Custom' : 'Edited'}
                  </span>
                )}
                <span className="font-mono text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                  {activeFileLang === 'cpp'
                    ? 'Editable C/C++ · Ctrl+Space IntelliSense'
                    : `Live · ${liveSummary.appName} · ${liveSummary.asmLines.length} ops · CRC ${liveSummary.checksumHex.slice(2, 8)}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeFileLang === 'cpp' && (
                  <button
                    type="button"
                    onClick={() => handleReverseEngineerCpp(activeFile.path, activeFile.content)}
                    title="Parse this C/C++ file back into Studio 5D widgets, FSM handlers, 6NF atoms, EPOC specialists, Lisp, and voxels"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span>Sync → Studio 5D</span>
                  </button>
                )}
                {fileOverrides[activeFile.path] !== undefined && !isActiveFileCustom && (
                  <button
                    type="button"
                    onClick={() => handleRevertPackageFile(activeFile.path)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Revert</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyFile}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedFile ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedFile ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSingleFile}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download File</span>
                </button>
              </div>
            </div>
            <CodeEditor
              value={activeFile.content}
              onChange={(next) => handleEditPackageFile(activeFile.path, next)}
              lang={activeFileLang}
              variant="dark"
              intellisense={activeFileLang === 'cpp'}
              intellisenseSymbols={cppIntellisenseSymbols}
              jumpToTarget={codeJumpTarget}
              ariaLabel={`Edit package file ${activeFile.path}`}
              heightClass={lastReverseSync ? 'h-[390px] min-h-[300px] flex-1' : 'h-[520px] min-h-[420px] flex-1'}
            />
            {lastReverseSync && (
              <div className="border-t border-emerald-500/30 bg-emerald-50/70 px-4 py-2.5 dark:bg-emerald-950/30">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">
                      Synced {lastReverseSync.filePath}
                    </span>
                    <span className="text-emerald-800 dark:text-emerald-300">
                      {lastReverseSync.result.summary}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIdeTab('studio')}
                      className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                    >
                      <span>Open Studio 5D</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Dismiss migration findings"
                      onClick={() => setLastReverseSync(null)}
                      className="rounded p-1 text-emerald-800 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {lastReverseSync.result.findings.length > 0 && (
                  <div className="flex max-h-[128px] flex-col gap-1 overflow-y-auto pr-1 font-mono text-[10.5px]">
                    {lastReverseSync.result.findings.map((f, idx) => (
                      <div
                        key={`${f.line}-${idx}`}
                        className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded border border-slate-200/80 bg-white/85 px-2.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]/90"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-slate-500 tabular-nums">Ln {f.line}</span>
                          <span
                            className={`rounded px-1 py-0.5 text-[9px] font-semibold uppercase ${
                              f.severity === 'warning'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                : f.severity === 'refactor'
                                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            }`}
                          >
                            {f.severity}
                          </span>
                          <span className="font-semibold text-rose-700 dark:text-rose-400">
                            {f.oldPattern}
                          </span>
                          <span className="text-slate-400">→</span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            {f.newPattern}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-600 dark:text-slate-400">
                          {f.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
          <div className="lg:col-span-2">
            <Esp32FlashPanel
              config={config}
              projectId={appliedAppName || wysiwygAppName || 'cqnl_app'}
              files={flashFiles}
              onJumpToFileLine={(filePath, line, col) => {
                const match = flashFiles.find(
                  (f) => f.path === filePath || filePath.endsWith(`/${f.path}`) || filePath.endsWith(f.path)
                );
                if (match) {
                  setSelectedFilePath(match.path);
                  setCodeJumpTarget({ line, col, token: Date.now() });
                }
              }}
            />
          </div>
        </div>
      )}

      {/* ESP32-S3 IDE Teaching Guide (8 Studio Labs + Syllabus + Safety Sheet) */}
      {ideTab === 'guide' && (
        <Esp32GuidePanel
          completedGuideLabIds={completedGuideLabIds}
          completedGuideSteps={completedGuideSteps}
          onToggleGuideLab={onToggleGuideLab}
          onToggleGuideStep={onToggleGuideStep}
          onJumpToIdeTab={handleJumpFromGuide}
          onOpenBookChapter={onOpenBookChapter}
        />
      )}
      </main>

      {projectModalTab && (
        <Esp32ProjectModal
          initialTab={projectModalTab}
          currentAppName={wysiwygAppName || napkinDoc.title || 'ESP32 Project'}
          serialBaud={config.serialBaud}
          savedProjects={savedProjects}
          onClose={() => setProjectModalTab(null)}
          onSaveProject={handleSaveProject}
          onLoadProject={handleLoadProject}
          onDuplicateProject={(id) => setSavedProjects(duplicateProjectInStore(id).projects)}
          onDeleteProject={(id) => setSavedProjects(deleteProjectFromStore(id))}
          onExportBundle={handleExportProjectBundle}
          onImportBundle={handleImportProjectBundle}
          onLoadCqnlNetExample={handleLoadCqnlNetFromModal}
        />
      )}
      {fbModalOpen && (
        <DevFbPreviewModal
          config={config}
          fb0Frame={fb0Frame}
          fb1Frame={fb1Frame}
          widgets={appliedWidgets}
          bindTarget={fbBindTarget}
          onChangeBindTarget={setFbBindTarget}
          summary={liveSummary}
          displayValue={effectiveDisplayValue}
          onStepEpoch={handleStepEpoch}
          onClose={() => setFbModalOpen(false)}
          onJumpToTab={(t) => setIdeTab(t)}
          onApplyWidgets={(next) => {
            setWysiwygWidgets(next);
            setAppliedWidgets(next);
          }}
        />
      )}
      {ollamaModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ollama Configuration"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-1.5 backdrop-blur-xs sm:p-2"
          onClick={() => setOllamaModalOpen(false)}
        >
          <div
            className="max-h-[96vh] h-[96vh] w-[98vw] max-w-none overflow-y-auto rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <OllamaModelConfig
              onClose={() => setOllamaModalOpen(false)}
              onOpenTeams={() => setIdeTab('teams')}
            />
          </div>
        </div>
      )}
      {specModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Specification Document"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-1.5 backdrop-blur-xs sm:p-2"
          onClick={() => setSpecModalOpen(false)}
        >
          <div
            className="flex h-[96vh] max-h-[96vh] w-[98vw] max-w-none flex-col overflow-hidden rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <SpecDocumentPanel
              spec={specDoc}
              fullHeight
              refining={specRefining}
              onRefineRound={() => void handleRefineActiveSpec()}
              onHumanApprove={handleHumanApproveSpec}
              onAiApprove={handleAiApproveSpec}
              onReopenSpec={handleReopenSpecForUpdate}
              onRatify={handleRatifyActiveSpec}
              onDownloadPrintable={handleDownloadPrintableSpec}
              onSendToStudio={() => {
                setSpecModalOpen(false);
                setIdeTab('studio');
              }}
              onClose={() => setSpecModalOpen(false)}
            />
          </div>
        </div>
      )}
      <LiveValidationToasts
        toasts={toasts}
        onDismiss={handleDismissToast}
        onJumpToTab={(t) => setIdeTab(t)}
      />
      {workspaceConfirmModalNode}
      </div>
    </div>
  );
}
