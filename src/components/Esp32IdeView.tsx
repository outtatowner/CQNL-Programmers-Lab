import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Box,
  Bug,
  Check,
  Code2,
  Compass,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FolderArchive,
  FolderOpen,
  GitBranch,
  Globe,
  Globe2,
  GraduationCap,
  Grid3X3,
  HardDrive,
  Layers,
  LayoutTemplate,
  Moon,
  PenTool,
  Radio,
  RotateCcw,
  Sparkles,
  Sun,
  Terminal,
  Workflow,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_CHIP_VARIANTS,
  ESP32_PROFILES,
  applyChipDefaultPins,
  applyMaxCapabilityConfig,
  estimateEsp32Budget,
  getEsp32Chip,
  getEsp32Profile,
  validateEsp32Pins,
  type Esp32BoardConfig,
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
import { UI_HWA_PRESETS, clonePreset, generateUiHwaBundle, type CalcOp, type UiHwaSpec } from '../engine/ui_hwa';
import { buildFb1FrameData, type FbBindTarget } from '../engine/qt_fb1';
import {
  clampWidgetToCircle,
  clampWidgetToScreen,
  generateWysiwygCode,
  type QtCanvasWidget,
} from '../engine/qt_wysiwyg';
import {
  BE_IDEA_TEMPLATES,
  brainstormFromIdea,
  type BeBlueprint,
} from '../engine/be_brainstorm';
import {
  buildTensor5dGraph,
  exportTraceManifestJson,
} from '../engine/tensor_5d';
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
import { Esp32Fb0Preview } from './Esp32Fb0Preview';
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
import { Tensor5dView } from './Tensor5dView';
import { UmlSchemeStudio } from './UmlSchemeStudio';
import { CqnlNetProofPanel } from './CqnlNetProofPanel';
import {
  buildCqnlNetProjectBundle,
  generateCqnlNetCppHeader,
  generateCqnlNetPerl5005Bridge,
  type CqnlNetProjectBundle,
} from '../engine/cqnl_net_ab';
import {
  createUmlPreset,
  type MaterializedUmlBundle,
  type UmlModel,
} from '../engine/uml_to_scheme';
import {
  NAPKIN_PRESETS,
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
import { Narrative3dtView } from './Narrative3dtView';
import { PWAInstallButton } from './PWAInstallButton';
import { Quadbit5dIdePanel } from './Quadbit5dIdePanel';
import { Mc5dFlowStudio } from './Mc5dFlowStudio';
import { VoxelMinecraftIdePanel } from './VoxelMinecraftIdePanel';
import { CLEAN_STUDIO_APP_NAME, CLEAN_STUDIO_LISP } from '../engine/mc5d_flow_studio';
import {
  buildVoxelWorldFromAiApp,
  type NormalizedAiAppBundle,
} from '../engine/mc5d_block_modal';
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
import type { ActiveTab } from './TopBar';
import type { GuideIdeTab } from '../engine/esp32_guide';

export type IdeTab =
  | 'studio'
  | 'quadbit5d'
  | 'narrative'
  | 'voxel'
  | 'sketch'
  | 'hwa'
  | 'tensor'
  | 'idea'
  | 'kit'
  | 'wysiwyg'
  | 'handlers'
  | 'logic'
  | 'debug'
  | 'trace'
  | 'http'
  | 'datastore'
  | 'library'
  | 'epoc'
  | 'uml'
  | 'cqnlnet'
  | 'package'
  | 'guide';

interface Esp32IdeViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  initialIdeTab?: IdeTab;
  onNavigate: (tab: Exclude<ActiveTab, 'esp32ide'>) => void;
  onOpenBookChapter?: (chapterId?: string) => void;
  completedGuideLabIds: string[];
  completedGuideSteps: Record<string, string[]>;
  onToggleGuideLab: (labId: string) => void;
  onToggleGuideStep: (labId: string, stepKey: string) => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

function filePathToLang(path: string): CodeLang {
  if (path.endsWith('.cpp') || path.endsWith('.h') || path.endsWith('.hpp')) return 'cpp';
  if (path.endsWith('.lisp')) return 'lisp';
  if (path.endsWith('.asm')) return 'asm';
  if (path.endsWith('.ini') || path.endsWith('.csv')) return 'ini';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.html')) return 'html';
  return 'plain';
}

interface CalcState {
  display: string;
  acc: number | null;
  op: CalcOp | null;
  resetNext: boolean;
  lastA: number;
  lastB: number;
  lastOp: CalcOp;
  lastTrace: string;
}

const EMPTY_APP_NAME = CLEAN_STUDIO_APP_NAME;

const EMPTY_UI_SPEC: UiHwaSpec = {
  id: 'empty',
  name: EMPTY_APP_NAME,
  summary: 'Minimal () unit app waiting for Qt<T> widgets, Lisp logic, and 6NF datum rows.',
  wrapWithQt: true,
  includeFb0: true,
  columns: 2,
  widgets: [],
};

const INITIAL_CALC: CalcState = {
  display: '0',
  acc: null,
  op: null,
  resetNext: true,
  lastA: 0,
  lastB: 0,
  lastOp: '+',
  lastTrace: '() empty unit seed',
};

function downloadBytes(bytes: Uint8Array, filename: string, mime: string): void {
  const safeCopy = new Uint8Array(bytes);
  const blob = new Blob([safeCopy], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Esp32IdeView({
  theme,
  onToggleTheme,
  initialIdeTab = 'studio',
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
  const [copiedFile, setCopiedFile] = useState(false);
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
    createQuadbitLattice('mesh_wave', EMPTY_APP_NAME, 0)
  );
  const [voxelWorld, setVoxelWorld] = useState<VoxelWorld>(() =>
    createVoxelWorld('flat_world')
  );
  const [epocPlanet, setEpocPlanet] = useState<EpocPlanet>(() =>
    createEpocPlanet('empty', EMPTY_APP_NAME)
  );
  const [umlModel, setUmlModel] = useState<UmlModel>(() => createUmlPreset('sat_net'));
  const [projectScope, setProjectScope] = useState<EpocPlanetScope>('single');
  const [toasts, setToasts] = useState<ValidationToastItem[]>([]);
  const lastValidationSigRef = useRef<string>('');
  const hadValidationErrRef = useRef<boolean>(false);
  const [activeKitProjectId, setActiveKitProjectId] = useState<string | null>(null);
  const [napkinDoc, setNapkinDoc] = useState<NapkinSketchDoc>(() =>
    cloneNapkinDoc(NAPKIN_PRESETS[0].doc)
  );
  const [savedProjects, setSavedProjects] = useState<Esp32ProjectSnapshot[]>(() =>
    listSavedProjects()
  );
  const [projectModalTab, setProjectModalTab] = useState<'projects' | 'serial' | null>(null);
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

  const handleMaterializeUml = useCallback(
    (bundle: MaterializedUmlBundle, targetView: 'studio' | 'epoc' | 'wysiwyg') => {
      handleChangeEpocPlanet(bundle.epocPlanet, true);
      setProjectScope('planet');
      setActiveKitProjectId(null);
      setWysiwygAppName(bundle.appName);
      setAppliedAppName(bundle.appName);
      setWysiwygWidgets(bundle.widgets);
      setAppliedWidgets(bundle.widgets);
      widgetsRef.current = bundle.widgets;
      const defaultHandlers = buildDefaultHandlersForWidgets(bundle.widgets, bundle.appName);
      setHandlers(defaultHandlers);
      handlersRef.current = defaultHandlers;
      setLispCode(bundle.lispCode);
      setLogicMode('lisp');
      setDisplaySource('code');
      setFbBindTarget('fb1');
      setFb0Epoch((e) => e + 1);
      setHandlerFireLog((prev) => [
        `[UML→Scheme] Materialized "${bundle.appName}" (${bundle.epocPlanet.specialists.length} parallel EPOC lanes, ${bundle.widgets.length} Qt<T> widgets)`,
        ...prev.slice(0, 7),
      ]);
      setIdeTab(targetView);
    },
    [handleChangeEpocPlanet]
  );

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

  const handleLiveWidgetsMirror = useCallback(
    (next: QtCanvasWidget[]) => {
      const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
      setWysiwygWidgets(next);
      setAppliedWidgets(next.map((w) => ({ ...w })));
      setAppliedAppName(wysiwygAppName);
      setLispCode(code.lisp);
      setAsmCode(code.asm);
      setQtLayoutCpp(code.cpp);
      setFb0Epoch((e) => e + 1);
    },
    [wysiwygAppName, config.profile]
  );

  const flashFiles = useMemo(() => {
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
          summary: 'Strict Perl 5.005 legacy SRA/NetManager2 Webmin 64B wire-frame bridge',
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
    appliedAppName,
  ]);

  const activeFile = flashFiles.find((f) => f.path === selectedFilePath) ?? flashFiles[0];
  const sramPct = Math.min(100, budget.sramPercent);

  const handleChipChange = (nextChip: Esp32ChipVariantId) => {
    setConfig((prev) => {
      const updated = applyChipDefaultPins(prev, nextChip);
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

  const handleSelectUiPreset = (id: string) => {
    const next = clonePreset(id);
    const bundle = generateUiHwaBundle(next);
    setUiSpec(next);
    setLogicMode('lisp');
    setLispCode(bundle.lisp);
    setAsmCode(bundle.asm);
    setDisplaySource('code');
    setFb0Epoch((e) => e + 1);
  };

  const handleDownloadZip = () => {
    const zipBytes = buildStoreZip(flashFiles);
    downloadBytes(zipBytes, `esp32s3_cqnl_${liveSummary.safeIdent}.zip`, 'application/zip');
  };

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
    setWysiwygWidgets(bp.widgets.map((w) => ({ ...w })));
    setAppliedWidgets(bp.widgets.map((w) => ({ ...w })));
    setHandlers(buildDefaultHandlersForWidgets(bp.widgets, bp.title));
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

  const handleQuickSeedTemplate = (templateId: 'thermostat' | 'calculator' | 'sensor_hud') => {
    const tmpl = BE_IDEA_TEMPLATES.find((t) => t.id === templateId);
    if (!tmpl) return;
    const bp = brainstormFromIdea(tmpl.prompt, config.profile, tmpl.title);
    handleAcceptBlueprint(bp, 'tensor');
  };

  const handleLoadFreenoveProject = (projectId: string, targetTab: 'wysiwyg' | 'trace') => {
    const bundle = buildFreenoveProjectBundle(projectId, config.profile);
    setActiveKitProjectId(bundle.project.id);
    setWysiwygAppName(bundle.appName);
    setAppliedAppName(bundle.appName);
    setWysiwygWidgets(bundle.widgets.map((w) => ({ ...w })));
    setAppliedWidgets(bundle.widgets.map((w) => ({ ...w })));
    setHandlers(bundle.handlers);
    setFsmStateId('BOOT');
    setLastFiredEdgeId(null);
    setHandlerFireLog([
      `Loaded Freenove ${bundle.project.chapter} · ${bundle.project.title} (${bundle.project.wiring.length} safe GPIOs).`,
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
      handlerCount: bundle.handlers.length,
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

  const handleResetEmptyApp = () => {
    const emptyBundle = generateWysiwygCode([], EMPTY_APP_NAME, config.profile);
    virtualStepRef.current = {};
    widgetsRef.current = [];
    handlersRef.current = [];
    setActiveKitProjectId(null);
    setIdeaPrompt('');
    setWysiwygAppName(EMPTY_APP_NAME);
    setAppliedAppName(EMPTY_APP_NAME);
    setWysiwygWidgets([]);
    setAppliedWidgets([]);
    setHandlers([]);
    setFsmStateId('BOOT');
    setLastFiredEdgeId(null);
    setLispCode(emptyBundle.lisp);
    setAsmCode(emptyBundle.asm);
    setQtLayoutCpp(emptyBundle.cpp);
    setCustomOutOverride(null);
    updateDisk(() => createDiskFromDataset('empty'));
    setFb0Epoch((e) => e + 1);
    setHandlerFireLog(['Reset to empty () app at BOOT.']);
  };

  const handleCommitNapkin = (
    compiled: NapkinCompiledReality,
    targetTab: 'wysiwyg' | 'trace' | 'handlers' | 'package'
  ) => {
    setActiveKitProjectId(null);
    setIdeaPrompt(napkinDoc.note ?? compiled.summary);
    setWysiwygAppName(compiled.appName);
    setAppliedAppName(compiled.appName);
    setWysiwygWidgets(compiled.widgets.map((w) => ({ ...w })));
    setAppliedWidgets(compiled.widgets.map((w) => ({ ...w })));
    setHandlers(compiled.handlers);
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
      handlerCount: compiled.handlers.length,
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
    setWysiwygWidgets(proj.widgets.map((w) => ({ ...w })));
    setAppliedWidgets(proj.widgets.map((w) => ({ ...w })));
    setHandlers(proj.handlers);
    updateDisk(() => proj.disk6nf);
    setNapkinDoc(cloneNapkinDoc(proj.napkinDoc));
    setActiveKitProjectId(proj.activeKitProjectId);
    setEpocPlanet(proj.epocPlanet ?? createEpocPlanet('empty', proj.appName));
    setProjectScope(proj.projectScope ?? (proj.epocPlanet && proj.epocPlanet.specialists.length > 1 ? 'planet' : 'single'));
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
    setQuadbitLattice(createQuadbitLattice('mesh_wave', CLEAN_STUDIO_APP_NAME, 0));
    setUiSpec({ ...EMPTY_UI_SPEC, widgets: [] });
    updateDisk(() => createDiskFromDataset('empty'));
    setFb0Epoch((e) => e + 1);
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

    setWysiwygAppName(bundle.appName);
    setAppliedAppName(bundle.appName);
    setUiSpec((prev) => ({
      ...prev,
      id: bundle.appName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'ai_app',
      name: bundle.appName,
      summary: bundle.summary,
    }));
    setIdeaPrompt(bundle.summary);
    setWysiwygWidgets(bundle.widgets.map((w) => ({ ...w })));
    setAppliedWidgets(bundle.widgets.map((w) => ({ ...w })));
    setHandlers(bundle.handlers);
    setLogicMode('lisp');
    setDisplaySource('code');
    setFbBindTarget('fb1');
    setLispCode(nextLisp);
    setAsmCode(nextAsm);
    setQtLayoutCpp(code.cpp);
    setCustomOutOverride(null);
    setFsmStateId(bundle.handlers[0]?.fromState || 'BOOT');
    setCalc((prev) => ({
      ...prev,
      lastTrace: `${bundle.appName} · ${bundle.handlers[0]?.fromState || 'BOOT'}`,
    }));
    setLastFiredEdgeId(null);
    setHandlerFireLog([
      `[ai] ${bundle.appName} · ${bundle.widgets.length} UI · ${bundle.handlers.length} HDL · ${bundle.atoms6nf.length} 6NF`,
    ]);
    const aiPlanet = createPlanetForGeneratedApp(bundle.appName, projectScope, config, {
      hasSensors: bundle.widgets.some((w) => Boolean(w.partId)),
      hasDisplay: meta.hasScreen,
      handlerCount: bundle.handlers.length,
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
        payload: `${bundle.widgets.length}w/${bundle.handlers.length}h/${bundle.atoms6nf.length}a`,
      })
    );
    updateDisk(() =>
      bundle.atoms6nf.reduce((acc, atom) => putAtom6nf(acc, atom), createDiskFromDataset('empty'))
    );
    setFb0Epoch((e) => e + 1);
  };

  if (ideTab === 'studio') {
    return (
      <>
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
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onUpdateWidget={(widget) => {
            const next = wysiwygWidgets.map((w) => (w.id === widget.id ? widget : w));
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onDeleteWidget={(widgetId) => {
            const next = wysiwygWidgets.filter((w) => w.id !== widgetId);
            const code = generateWysiwygCode(next, wysiwygAppName, config.profile);
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setHandlers((prev) => prev.filter((h) => h.widgetId !== widgetId));
            setQtLayoutCpp(code.cpp);
            setCustomOutOverride(null);
            setFb0Epoch((e) => e + 1);
          }}
          onUpdateWidgetValue={(id, value) => {
            setWysiwygWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, value } : w)));
            setAppliedWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, value } : w)));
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
          onResetCleanProject={handleResetCleanProject}
          onResetFsm={handleResetFsm}
          onCalcDigit={handleDigit}
          onCalcOp={handleOp}
          onCalcClear={handleClear}
          onCalcNeg={handleNegate}
          onCalcEquals={handleEquals}
          onCustomLispEval={handleCustomLispEval}
          onDownloadZip={handleDownloadZip}
          onOpenIdeTab={(tab) => setIdeTab(tab)}
          onNavigateSuite={onNavigate}
          onOpenProjectsModal={() => setProjectModalTab('projects')}
          onOpenSerialModal={() => setProjectModalTab('serial')}
        />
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
      </>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F7F8FA] text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Stand-alone ESP32-S3 IDE Application Header */}
      <header className="sticky top-0 z-30 flex h-10 w-full items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2.5 backdrop-blur dark:border-slate-800 dark:bg-[#0E131D]/95">
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="whitespace-nowrap shrink-0 font-mono text-[11px] font-semibold tracking-tight text-slate-900 transition-colors hover:text-sky-600 sm:text-[13px] dark:text-slate-100 dark:hover:text-sky-400"
          >
            (. asm (.lisp ()))
          </button>
          <span className="hidden h-3.5 w-px bg-slate-200 sm:inline-block dark:bg-slate-700" />
          <span className="hidden whitespace-nowrap font-mono text-[11px] font-semibold text-sky-700 sm:inline dark:text-sky-400">
            {chip.short} IDE
          </span>
        </div>

        <nav aria-label="Suite navigation" className="hidden min-w-0 items-center gap-1 overflow-x-auto sm:flex sm:gap-2">
          <button
            type="button"
            onClick={() => (onOpenBookChapter ? onOpenBookChapter() : onNavigate('book'))}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <BookOpen className="h-3 w-3" />
            <span>Book</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workbench')}
            className="whitespace-nowrap shrink-0 rounded px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Workbench
          </button>
          <button
            type="button"
            onClick={() => onNavigate('lab')}
            className="whitespace-nowrap shrink-0 rounded px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Lab
          </button>
          <button
            type="button"
            onClick={() => onNavigate('fb0')}
            className="hidden whitespace-nowrap shrink-0 rounded px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 md:inline-block dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            fb0
          </button>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="hidden font-mono text-[10px] text-slate-500 tabular-nums lg:inline dark:text-slate-400">
            {(budget.totalSramBytes / 1024).toFixed(0)}KB ({sramPct}%) · CRC {liveSummary.checksumHex.slice(2, 8)}
          </span>
          <button
            type="button"
            onClick={() => setProjectModalTab('projects')}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FolderOpen className="h-3 w-3" />
            <span className="hidden md:inline">Projects</span>
          </button>
          <button
            type="button"
            onClick={() => setProjectModalTab('serial')}
            aria-label="Open USB serial monitor"
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Terminal className="h-3 w-3" />
            <span className="hidden lg:inline">Serial</span>
          </button>
          <PWAInstallButton />
          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">Flash ZIP</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'light' ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />}
          </button>
        </div>
      </header>

      <main className="flex w-full flex-1 flex-col gap-1.5 overflow-x-hidden px-2 py-1.5">
      {/* Unified Ultra-Compact IDE Workflow & Target Strip */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 xl:flex-nowrap dark:border-slate-800 dark:bg-[#0F141F]">
        <div
          role="tablist"
          aria-label="ESP32-S3 IDE workflow stages"
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {(
            [
              { id: 'studio', label: 'Studio 5D', icon: Sparkles, primary: true },
              { id: 'voxel', label: 'Minecraft 5D · IDE', icon: Box, primary: true },
              { id: 'epoc', label: 'EPOC', icon: Globe2, primary: true },
              { id: 'uml', label: 'UML→Scheme', icon: GitBranch, primary: true },
              { id: 'cqnlnet', label: 'CQNL_NET A|B', icon: Radio, primary: true },
              { id: 'quadbit5d', label: '5D→1D', icon: Grid3X3, primary: true },
              { id: 'narrative', label: '3D+t', icon: Compass, primary: true },
              { id: 'sketch', label: 'Napkin', icon: PenTool, primary: true },
              { id: 'hwa', label: 'HWA Edit', icon: Sparkles, primary: true },
              { id: 'tensor', label: '5D 3D', icon: Box, primary: true },
              { id: 'idea', label: 'Idea', icon: Sparkles, primary: true },
              { id: 'wysiwyg', label: 'Qt<T>', icon: LayoutTemplate, primary: true },
              { id: 'handlers', label: 'FSM', icon: Workflow, primary: true },
              { id: 'logic', label: 'Code', icon: Code2, primary: true },
              { id: 'debug', label: 'VM', icon: Bug, primary: true },
              { id: 'trace', label: 'Sim', icon: Cpu, primary: true },
              { id: 'kit', label: 'Kit', icon: Wrench, primary: false },
              { id: 'http', label: 'HTTP', icon: Globe, primary: false },
              { id: 'datastore', label: '6NF', icon: HardDrive, primary: false },
              { id: 'library', label: 'QT<T> Lib', icon: Layers, primary: true },
              { id: 'package', label: 'ZIP', icon: FolderArchive, primary: false },
              { id: 'guide', label: 'Guide', icon: GraduationCap, primary: false },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = ideTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setIdeTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? tab.primary
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : tab.primary
                      ? 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <label htmlFor="esp32-ide-chip" className="sr-only">
            Target ESP32 chip variant
          </label>
          <select
            id="esp32-ide-chip"
            value={chip.id}
            onChange={(e) => handleChipChange(e.target.value as Esp32ChipVariantId)}
            title={chip.summary}
            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-sky-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-sky-300"
          >
            {ESP32_CHIP_VARIANTS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.short}
              </option>
            ))}
          </select>

          <select
            aria-label="Project scope"
            value={projectScope}
            onChange={(e) => handleChangeProjectScope(e.target.value as EpocPlanetScope)}
            title={epocPlanetSpec.summary}
            className="rounded border border-emerald-500/40 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-800 focus:outline-none dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-200"
          >
            <option value="single">()</option>
            <option value="planet">Planet ({epocPlanetSpec.enabledCount}/4)</option>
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

          <label htmlFor="esp32-ide-profile" className="sr-only">
            Target display profile
          </label>
          <select
            id="esp32-ide-profile"
            value={config.profile}
            onChange={(e) => handleProfileChange(e.target.value as Esp32DisplayProfile)}
            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {ESP32_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.short}
              </option>
            ))}
          </select>

          <label className="hidden cursor-pointer items-center gap-1 whitespace-nowrap font-mono text-[10px] text-slate-600 sm:inline-flex dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.psramOctal}
              onChange={(e) => setConfig((prev) => ({ ...prev, psramOctal: e.target.checked }))}
              className="rounded border-slate-300 accent-sky-600"
            />
            <span>PSRAM</span>
          </label>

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
                className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                <option value={20}>20M</option>
                <option value={40}>40M</option>
                <option value={80}>80M</option>
              </select>
            </>
          )}

          <span className="hidden font-mono text-[10px] text-slate-500 tabular-nums lg:inline dark:text-slate-400">
            {meta.width > 0 ? `${meta.width}×${meta.height}${meta.shape === 'round' ? 'Ø' : ''}` : 'headless'}
          </span>
        </div>
      </div>

      {radioWarnings.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="font-mono">{radioWarnings[0]}</span>
        </div>
      )}

      {/* Portal-in Breadcrumb: shows exact Minecraft 5d voxel room while inside any IDE tool */}
      {ideTab !== 'voxel' && (() => {
        if (ideTab === 'epoc') {
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-emerald-50/70 px-2.5 py-1 dark:border-emerald-500/25 dark:bg-emerald-500/10">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-emerald-950 dark:text-emerald-100">
                <Globe2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="font-semibold">EPOC · EBBE Planet On a Chip</span>
                <span className="text-emerald-700/70 dark:text-emerald-300/70">/</span>
                <span className="tabular-nums">t=3 (EPOC) · 44:16:4 bus</span>
                <span className="text-emerald-700/70 dark:text-emerald-300/70">·</span>
                <span className="font-semibold">
                  {epocPlanet.specialists.length}/4 concurrent ebbe_specialist threads
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIdeTab('voxel')}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Box className="h-3 w-3" />
                <span>← Minecraft 5D World</span>
              </button>
            </div>
          );
        }
        if (ideTab === 'uml') {
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-indigo-500/25 bg-indigo-50/70 px-2.5 py-1 dark:border-indigo-500/25 dark:bg-indigo-500/10">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-indigo-950 dark:text-indigo-100">
                <GitBranch className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span className="font-semibold">UML 2.x → Executable Scheme</span>
                <span className="text-indigo-700/70 dark:text-indigo-300/70">/</span>
                <span>Carleton &apos;99→&apos;26 · EPOC 44:16:4 + Perl 5.005</span>
                <span className="text-indigo-700/70 dark:text-indigo-300/70">·</span>
                <span className="font-semibold">
                  {umlModel.classes.length} classes · {umlModel.relations.length} links
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIdeTab('studio')}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-indigo-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:text-slate-950"
              >
                <Sparkles className="h-3 w-3" />
                <span>← Studio 5D</span>
              </button>
            </div>
          );
        }
        if (ideTab === 'cqnlnet') {
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-emerald-50/70 px-2.5 py-1 dark:border-emerald-500/25 dark:bg-emerald-500/10">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-emerald-950 dark:text-emerald-100">
                <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="font-semibold">CQNL_NET_A|B · Dual-Node Proof</span>
                <span className="text-emerald-700/70 dark:text-emerald-300/70">/</span>
                <span>Node A (NetManager2 Display) ↔ Node B (SRA Headless Webmin) · Wi-Fi + BLE → cqnl_net</span>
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
              <span>← Minecraft 5D World</span>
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
          onQuickSeedTemplate={(templateId) => {
            const tmpl = BE_IDEA_TEMPLATES.find((t) => t.id === templateId);
            if (!tmpl) return;
            const bp = brainstormFromIdea(tmpl.prompt, config.profile, tmpl.title);
            handleAcceptBlueprint(bp, 'hwa');
          }}
          onResetEmptyApp={handleResetEmptyApp}
          onOpenTab={(tab) => setIdeTab(tab)}
          onDownloadFlashZip={handleDownloadZip}
        />
      )}

      {/* 3D MODEL: 5D Code-Paths Tensor & Datum/Factum Traceability */}
      {ideTab === 'tensor' && (
        <Tensor5dView
          graph={trace5dGraph}
          theme={theme}
          epocPlanet={epocPlanet}
          onOpenStage={(stage) => setIdeTab(stage)}
          onQuickSeedTemplate={handleQuickSeedTemplate}
          onDownloadFlashZip={handleDownloadZip}
        />
      )}

      {/* STAGE 1: Idea (Brainstorm with BE <>) */}
      {ideTab === 'idea' && (
        <BeBrainstormPanel
          profile={config.profile}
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
        <QtWysiwygEditor
          config={config}
          widgets={wysiwygWidgets}
          handlers={handlers}
          appName={wysiwygAppName}
          liveDisplayValue={effectiveDisplayValue}
          hasUnappliedChanges={hasUnappliedWysiwyg}
          focusWidgetId={focusWysiwygWidgetId}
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
      )}

      {/* TAB: WYSIWYG Lisp Logic & Qt<T> Handlers + Combined ASM/LISP State Machine */}
      {ideTab === 'handlers' && (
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
      )}

      {/* TAB 4: UI & Logic (Lisp <-> ASM) */}
      {ideTab === 'logic' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="ui-preset-select" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                UI Preset
              </label>
              <select
                id="ui-preset-select"
                value={uiSpec.id}
                onChange={(e) => handleSelectUiPreset(e.target.value)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                {UI_HWA_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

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
      )}

      {/* TAB: Brand-New 5D -> 1D over Quadbit Paradigm IDE */}
      {ideTab === 'quadbit5d' && (
        <Quadbit5dIdePanel
          config={config}
          appSeed={`${appliedAppName}|${liveSummary.checksumHex}|${appliedWidgets.length}`}
          lattice={quadbitLattice}
          onChangeLattice={setQuadbitLattice}
          onSendToCode={(code, mode) => onLoadInWorkbench(code, mode)}
        />
      )}

      {/* TAB: 3D+t Narrative Development Interface across () */}
      {ideTab === 'narrative' && (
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
          onQuickSeedTemplate={(templateId) => {
            const tmpl = BE_IDEA_TEMPLATES.find((t) => t.id === templateId);
            if (!tmpl) return;
            const bp = brainstormFromIdea(tmpl.prompt, config.profile, tmpl.title);
            handleAcceptBlueprint(bp, 'narrative');
          }}
        />
      )}

      {/* TAB: Minecraft 3D+t over 4D Voxel IDE with 5D Physical & Tautological Resolution */}
      {ideTab === 'voxel' && (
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
            setWysiwygWidgets(next);
            setAppliedWidgets(next.map((w) => ({ ...w })));
            setHandlers((prev) => prev.filter((h) => h.widgetId !== widgetId));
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
      )}

      {/* TAB: ESP32_CQNL_QT<T> Library, HWA := (. HWA HWA[]) & (. target (. max ())) */}
      {ideTab === 'epoc' && (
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
      )}

      {ideTab === 'uml' && (
        <UmlSchemeStudio
          config={config}
          model={umlModel}
          onChangeModel={setUmlModel}
          onMaterializeToStudio={handleMaterializeUml}
        />
      )}

      {ideTab === 'cqnlnet' && (
        <CqnlNetProofPanel onLoadProjectBundle={handleLoadCqnlNetBundle} />
      )}

      {ideTab === 'library' && (
        <Esp32CqnlQtLibPanel
          config={config}
          appName={appliedAppName}
          widgets={appliedWidgets}
          hwaStore={hwaStore}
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

      {/* TAB 3: Flash Package Explorer + Pure-TS PKZIP Download */}
      {ideTab === 'package' && (
        <div className="grid min-w-0 gap-1.5 lg:grid-cols-[248px_minmax(0,1fr)]">
          <aside className="flex min-w-0 flex-col gap-1.5 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-col gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Flash Bundle ({flashFiles.length} files)
                </span>
                <span className="font-mono text-[10px] text-emerald-700 tabular-nums dark:text-emerald-400">
                  ${bomReport.estimatedTotalUsd.toFixed(0)} est.
                </span>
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
            </div>
            <div className="flex flex-col gap-1">
              {flashFiles.map((file) => {
                const active = file.path === activeFile.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedFilePath(file.path)}
                    className={`flex items-center gap-2 rounded-md px-2.5 py-2 text-left font-mono text-xs transition-colors ${
                      active
                        ? 'bg-sky-50 font-semibold text-sky-900 dark:bg-sky-500/15 dark:text-sky-200'
                        : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{file.path}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleDownloadZip}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Full .zip</span>
            </button>
          </aside>

          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {activeFile.path}
                </span>
                <span className="font-mono text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                  Live · {liveSummary.appName} · {liveSummary.asmLines.length} ops · CRC {liveSummary.checksumHex.slice(2, 8)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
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
            <CodeHighlight
              code={activeFile.content}
              lang={filePathToLang(activeFile.path)}
              className="min-h-[420px] flex-1 p-4"
            />
          </section>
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
      <LiveValidationToasts
        toasts={toasts}
        onDismiss={handleDismissToast}
        onJumpToTab={(t) => setIdeTab(t)}
      />
    </div>
  );
}
