import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  Copy,
  Download,
  HardDrive,
  LayoutGrid,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  Workflow,
  Zap,
} from 'lucide-react';
import { hex16, hex32, type EmitTargetLang } from '../engine/cqnl';
import {
  LAYER_N_KEYS,
  LAYER_N_LABELS,
  Q16_BAN3,
  Q16_TWO_PI,
  createInitialWildcardCycle,
  kleeneLabel,
  presentSelfAsHwa,
  stepWildcardCycle,
  type KleeneAtom,
  type ManifoldDim,
  type SelfContainer,
  type WildcardCycleState,
} from '../engine/manifold';
import {
  QUADBIT_PRESETS,
  computeHwaCascade,
  emitQuadbitLispSeed,
  parseQuadbitHex,
  toggleQuadbitBit,
  type HwaEditDim,
  type QuadbitState,
} from '../engine/hwa_edit';
import {
  ESP32_PROFILES,
  getEsp32Profile,
  type Esp32BoardConfig,
  type Esp32DisplayProfile,
} from '../engine/esp32s3';
import { checkNetworkRadioCompat, parsePinList, validateWidgetPins } from '../engine/cqnl_native';
import type { Datastore6nfDiskState, Datastore6nfValueType } from '../engine/datastore_6nf';
import type { QtLispHandler } from '../engine/lisp_handlers';
import {
  VIRTUAL_VERB_LABELS,
  getVirtualProfileForWidget,
  type VirtualInteractionVerb,
} from '../engine/sensor_handlers';
import {
  clampWidgetToScreen,
  getCatalogItem,
  type QtCanvasWidget,
  type QtElementClass,
} from '../engine/qt_wysiwyg';
import { nextUniqueWidgetId } from '../engine/qt_fb1';
import { CodeHighlight } from './CodeHighlight';
import { ManifoldMiniCanvas, QUICK_HW_PARTS, QUICK_UI_CLASSES } from './hwa/ManifoldMiniCanvas';

export interface HwaEditViewProps {
  theme: 'light' | 'dark';
  appName: string;
  ideaPrompt: string;
  config: Esp32BoardConfig;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  lispCode: string;
  asmLines: string[];
  cycles: number;
  heapCells: number;
  vmOutput: string[];
  disk: Datastore6nfDiskState;
  fsmStateId: string;
  checksumHex: string;
  onChangeAppName: (next: string) => void;
  onChangeIdeaPrompt: (next: string) => void;
  onChangeProfile: (profile: Esp32DisplayProfile) => void;
  onChangeConfig: (updater: (prev: Esp32BoardConfig) => Esp32BoardConfig) => void;
  onChangeWidgets: (next: QtCanvasWidget[]) => void;
  onChangeLispCode: (next: string) => void;
  onAddHardwarePart: (partId: string, stayInHwa?: boolean) => void;
  onGenerateVirtualHandlers: () => void;
  onSimulateVirtualStep: (widgetId: string, verb?: VirtualInteractionVerb) => string | null;
  onPutAtom: (input: {
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType: Datastore6nfValueType;
  }) => void;
  onRetractAtom: (atomId: number) => void;
  onQuickSeedTemplate: (templateId: 'thermostat' | 'calculator' | 'sensor_hud') => void;
  onResetEmptyApp: () => void;
  onOpenTab: (tab: 'tensor' | 'idea' | 'wysiwyg' | 'handlers' | 'logic' | 'debug' | 'trace' | 'datastore' | 'package') => void;
  onDownloadFlashZip: () => void;
}

export function HwaEditView({
  appName,
  ideaPrompt,
  config,
  widgets,
  handlers,
  lispCode,
  asmLines,
  cycles,
  heapCells,
  vmOutput,
  disk,
  fsmStateId,
  checksumHex,
  onChangeAppName,
  onChangeIdeaPrompt,
  onChangeProfile,
  onChangeConfig,
  onChangeWidgets,
  onChangeLispCode,
  onAddHardwarePart,
  onGenerateVirtualHandlers,
  onSimulateVirtualStep,
  onPutAtom,
  onRetractAtom,
  onQuickSeedTemplate,
  onResetEmptyApp,
  onOpenTab,
  onDownloadFlashZip,
}: HwaEditViewProps) {
  const [viewMode, setViewMode] = useState<'all' | HwaEditDim>('all');
  const [quadbitNibble, setQuadbitNibble] = useState<number>(0);
  const [isUnitEmpty, setIsUnitEmpty] = useState<boolean>(true);
  const [ban3Clamped, setBan3Clamped] = useState<boolean>(true);
  const [hexDraft, setHexDraft] = useState<string>('()');
  const [cycle, setCycle] = useState<WildcardCycleState>(() =>
    createInitialWildcardCycle(
      computeHwaCascade({
        appName,
        ideaPrompt,
        config,
        widgets,
        handlers,
        lispCode,
        asmLines,
        cycles,
        heapCells,
        vmOutput,
        disk,
        fsmStateId,
        checksumHex,
        quadbitNibble: 0,
        isUnitEmpty: true,
        ban3Clamped: true,
        cycleDepth: 0,
      }).container
    )
  );
  const [hwaLang, setHwaLang] = useState<EmitTargetLang>('cpp');
  const [copied, setCopied] = useState(false);

  // Quick 6NF atom entry form
  const [atomEntity, setAtomEntity] = useState('sensor.ntc_1');
  const [atomAttr, setAtomAttr] = useState('temp_c');
  const [atomValue, setAtomValue] = useState('23.5');

  const model = useMemo(
    () =>
      computeHwaCascade({
        appName,
        ideaPrompt,
        config,
        widgets,
        handlers,
        lispCode,
        asmLines,
        cycles,
        heapCells,
        vmOutput,
        disk,
        fsmStateId,
        checksumHex,
        quadbitNibble,
        isUnitEmpty,
        ban3Clamped,
        cycleDepth: cycle.depth,
      }),
    [
      appName,
      ideaPrompt,
      config,
      widgets,
      handlers,
      lispCode,
      asmLines,
      cycles,
      heapCells,
      vmOutput,
      disk,
      fsmStateId,
      checksumHex,
      quadbitNibble,
      isUnitEmpty,
      ban3Clamped,
      cycle.depth,
    ]
  );

  const meta = getEsp32Profile(config.profile);
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;

  const focusedDimForHwa: ManifoldDim =
    viewMode === 'all' || viewMode === 'quadbit' ? '1d' : viewMode;
  const emittedSource = useMemo(() => {
    if (viewMode === 'quadbit') {
      if (hwaLang === 'lisp') return emitQuadbitLispSeed(model.quadbit, appName);
      if (hwaLang === 'cpp') {
        return `// quadbit || () atomic binding — ${appName}\n#pragma once\n#include <cstdint>\n\nconstexpr uint8_t  CQNL_QUADBIT_VAL   = 0x${model.quadbit.nibble.toString(16).toUpperCase()}u;\nconstexpr bool     CQNL_UNIT_EMPTY    = ${model.quadbit.isUnitEmpty ? 'true' : 'false'};\nconstexpr bool     CQNL_BAN3_CLAMPED  = ${model.quadbit.ban3Clamped ? 'true' : 'false'};\nconstexpr int32_t  CQNL_QUADBIT_Q16   = ${model.quadbit.q16Value}; // ${hex32(model.quadbit.q16Value)}\nconstexpr uint8_t  CQNL_KLEENE_TRIT   = ${model.quadbit.kleene}u; // ${kleeneLabel(model.quadbit.kleene)}`;
      }
      if (hwaLang === 'ts') {
        return `export const QUADBIT_SEED = {\n  hex: '${model.quadbit.hexLabel}',\n  bin: '${model.quadbit.binLabel}',\n  isUnitEmpty: ${model.quadbit.isUnitEmpty},\n  ban3Clamped: ${model.quadbit.ban3Clamped},\n  q16: '${hex32(model.quadbit.q16Value)}',\n  kleene: '${kleeneLabel(model.quadbit.kleene)}',\n} as const;`;
      }
      return `; quadbit || () ASM seed\nLOADI R0, ${model.quadbit.nibble} ; ${model.quadbit.hexLabel}\nLOADI R1, ${model.quadbit.q16Value} ; Q16\nPRINT R0\nHALT`;
    }
    return presentSelfAsHwa(model.container, focusedDimForHwa, hwaLang);
  }, [viewMode, hwaLang, model.quadbit, model.container, appName, focusedDimForHwa]);

  const handleToggleBit = (bitIdx: 0 | 1 | 2 | 3) => {
    const base = isUnitEmpty ? 0 : quadbitNibble;
    const next = toggleQuadbitBit(base, bitIdx);
    setIsUnitEmpty(false);
    setQuadbitNibble(next);
    setHexDraft(`0x${next.toString(16).toUpperCase()}`);
  };

  const handleApplyPreset = (p: (typeof QUADBIT_PRESETS)[number]) => {
    setQuadbitNibble(p.nibble);
    setIsUnitEmpty(p.isUnitEmpty);
    setBan3Clamped(p.ban3Clamped);
    setHexDraft(p.isUnitEmpty ? '()' : `0x${p.nibble.toString(16).toUpperCase()}`);
  };

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    const parsed = parseQuadbitHex(raw);
    if (parsed.ok) {
      setQuadbitNibble(parsed.nibble);
      setIsUnitEmpty(parsed.isUnitEmpty);
    }
  };

  const handleStepWildcard = () => {
    const { cycle: nextCycle } = stepWildcardCycle(cycle, model.query);
    setCycle(nextCycle);
  };

  const handleQuickAddUi = (qtClass: QtElementClass) => {
    const item = getCatalogItem(qtClass);
    const id = nextUniqueWidgetId(widgets, qtClass);
    const w = clampWidgetToScreen(
      {
        id,
        qtClass,
        label: item.defaultLabel,
        x: 6 + (widgets.length % 4) * 14,
        y: 6 + (widgets.length % 5) * 20,
        w: Math.min(screenW - 8, item.defaultW),
        h: Math.min(screenH - 8, item.defaultH),
        action: item.defaultAction,
        value: item.defaultValue,
        color: item.defaultColor,
      },
      screenW,
      screenH
    );
    onChangeWidgets([...widgets, w]);
  };

  const handleUpdateWidget = (id: string, patch: Partial<QtCanvasWidget>) => {
    onChangeWidgets(
      widgets.map((w) => (w.id === id ? clampWidgetToScreen({ ...w, ...patch }, screenW, screenH) : w))
    );
  };

  const handleQuickPutAtom = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = atomEntity.trim().split('.');
    const entityType = parts[0] || 'node';
    const entityId = parts[1] || '1';
    if (!atomAttr.trim()) return;
    onPutAtom({
      entityType,
      entityId,
      attr: atomAttr.trim(),
      value: atomValue.trim() || '0',
      valueType: /^-?\d+(\.\d+)?$/.test(atomValue.trim()) ? 'q16' : 'text',
    });
  };

  const handleCopyEmitted = async () => {
    try {
      await navigator.clipboard.writeText(emittedSource);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Ignore clipboard failure in sandboxed iframes
    }
  };

  const activeAtoms = useMemo(
    () => disk.atoms.filter((a) => a.validToEpoch === null).slice(-6).reverse(),
    [disk.atoms]
  );

  // Reusable dimension card headers with jump button
  const renderCardHeader = (
    dim: HwaEditDim,
    label: string,
    sub: string,
    action?: React.ReactNode
  ) => {
    const st = model.stages.find((s) => s.id === dim);
    return (
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-200 bg-slate-50/90 px-2 py-1 dark:border-slate-800 dark:bg-[#0A0F1A]">
        <button
          type="button"
          onClick={() => setViewMode(viewMode === dim ? 'all' : dim)}
          className="flex min-w-0 items-center gap-1.5 text-left"
        >
          <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 dark:bg-sky-500/20 dark:text-sky-300">
            {st?.shortLabel}
          </span>
          <span className="truncate text-[11px] font-semibold text-slate-900 dark:text-slate-100">
            {label}
          </span>
          <span className="hidden truncate font-mono text-[10px] text-slate-500 2xl:inline dark:text-slate-400">
            {sub}
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">{action}</div>
      </div>
    );
  };

  const panel5d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '5d',
        'Manifold & App',
        'Aperiodic · Φ⁰..Φ⁴',
        <button
          type="button"
          onClick={() => onOpenTab('idea')}
          className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Idea
        </button>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2 text-[11px]">
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_110px]">
          <label className="flex flex-col gap-0.5">
            <span className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">App</span>
            <input
              type="text"
              aria-label="HWA app name"
              value={appName}
              onChange={(e) => onChangeAppName(e.target.value)}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">Target</span>
            <select
              aria-label="HWA target profile"
              value={config.profile}
              onChange={(e) => onChangeProfile(e.target.value as Esp32DisplayProfile)}
              className="rounded border border-slate-200 bg-slate-50 px-1 py-1 font-mono text-[10.5px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
            >
              {ESP32_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.short}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-0.5">
          <span className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">
            Idea Seed () → self[256]
          </span>
          <input
            type="text"
            aria-label="HWA idea seed query"
            value={ideaPrompt}
            onChange={(e) => onChangeIdeaPrompt(e.target.value)}
            placeholder="enter query () e.g. NTC thermostat HUD"
            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
        </label>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-slate-200 bg-slate-50/70 px-2 py-1 font-mono text-[10px] dark:border-slate-800 dark:bg-[#070B12]">
          <label className="inline-flex cursor-pointer items-center gap-1 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.psramOctal}
              onChange={(e) => onChangeConfig((p) => ({ ...p, psramOctal: e.target.checked }))}
              className="accent-sky-600"
            />
            PSRAM
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.stripDma}
              onChange={(e) => onChangeConfig((p) => ({ ...p, stripDma: e.target.checked }))}
              className="accent-sky-600"
            />
            StripDMA
          </label>
          <select
            aria-label="HWA SPI speed"
            value={config.spiMhz}
            onChange={(e) => onChangeConfig((p) => ({ ...p, spiMhz: Number(e.target.value) as 20 | 40 | 80 }))}
            className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value={20}>20MHz</option>
            <option value={40}>40MHz</option>
            <option value={80}>80MHz</option>
          </select>
          <span className="ml-auto text-slate-500 tabular-nums dark:text-slate-400">
            {model.container.count}/256 · {model.container.congruent ? 'EQUIV' : 'SKEW'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => onQuickSeedTemplate('thermostat')}
            className="rounded border border-sky-300/70 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
          >
            Thermostat
          </button>
          <button
            type="button"
            onClick={() => onQuickSeedTemplate('calculator')}
            className="rounded border border-sky-300/70 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
          >
            Calculator
          </button>
          <button
            type="button"
            onClick={() => onQuickSeedTemplate('sensor_hud')}
            className="rounded border border-sky-300/70 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
          >
            Sensor HUD
          </button>
          <button
            type="button"
            onClick={onResetEmptyApp}
            className="ml-auto inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            () Empty
          </button>
        </div>

        <div className="mt-auto rounded border border-slate-200/80 bg-[#05070E] px-2 py-1 font-mono text-[9.5px] text-sky-200/90 tabular-nums">
          <div className="truncate">query: ({model.query})</div>
          <div className="truncate text-slate-400">
            seal {model.cascadeSealHex} · BAN3 {hex16(Q16_BAN3)} · K:{kleeneLabel(model.container.kleeneFold)}
          </div>
        </div>
      </div>
    </section>
  );

  const panel4d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '4d',
        '6NF & FSM Time',
        'S³ · epochs',
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onOpenTab('handlers')}
            className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Workflow className="h-2.5 w-2.5" />
            FSM
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('datastore')}
            className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <HardDrive className="h-2.5 w-2.5" />
            6NF
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden p-2 text-[11px]">
        <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] tabular-nums dark:border-slate-800 dark:bg-[#070B12]">
          <span className="font-semibold text-violet-700 dark:text-violet-300">FSM: {fsmStateId}</span>
          <span className="text-slate-600 dark:text-slate-300">
            e={disk.currentEpoch} · {model.activeAtomCount} datum · {model.closedFactumCount} factum
          </span>
        </div>

        <form onSubmit={handleQuickPutAtom} className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_58px_auto] gap-1">
          <input
            type="text"
            aria-label="6NF entity"
            value={atomEntity}
            onChange={(e) => setAtomEntity(e.target.value)}
            placeholder="type.id"
            className="min-w-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <input
            type="text"
            aria-label="6NF attribute"
            value={atomAttr}
            onChange={(e) => setAtomAttr(e.target.value)}
            placeholder="attr"
            className="min-w-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <input
            type="text"
            aria-label="6NF value"
            value={atomValue}
            onChange={(e) => setAtomValue(e.target.value)}
            placeholder="val"
            className="min-w-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center rounded bg-sky-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
          >
            <Plus className="h-3 w-3" />
          </button>
        </form>

        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
          {activeAtoms.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-300 px-2 py-3 text-center font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Empty 6NF store () · add an atomic datum above
            </div>
          ) : (
            activeAtoms.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-1.5 rounded border border-slate-200 bg-slate-50/70 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-800 dark:bg-[#070B12]"
              >
                <span className="min-w-0 truncate text-slate-800 dark:text-slate-200">
                  <span className="text-sky-700 dark:text-sky-400">{a.entityType}.{a.entityId}</span>.{a.attr}=<span className="font-semibold">{a.value}</span>
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="text-[9px] text-slate-400">e{a.validFromEpoch}</span>
                  <button
                    type="button"
                    onClick={() => onRetractAtom(a.id)}
                    aria-label={`Close atom ${a.id}`}
                    className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="mt-auto flex shrink-0 items-center justify-between rounded border border-slate-200/80 bg-[#05070E] px-2 py-1 font-mono text-[9.5px] text-violet-200/90 tabular-nums">
          <span className="truncate">handlers: {handlers.length} · state: {fsmStateId}</span>
          <span className="shrink-0 text-slate-400">
            {model.activeAtomCount}D / {model.closedFactumCount}F
          </span>
        </div>
      </div>
    </section>
  );

  const panel3d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '3d',
        'HW & GPIO Spatial',
        '30-bit Z · CQNL',
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onGenerateVirtualHandlers}
            title="Auto-generate virtual Qt<T> connection handlers for bound hardware"
            className="inline-flex items-center gap-0.5 rounded border border-emerald-300/80 bg-emerald-50 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/12 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
          >
            <Zap className="h-2.5 w-2.5" />
            Virtual
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('wysiwyg')}
            className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LayoutGrid className="h-2.5 w-2.5" />
            Qt&lt;T&gt;
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden p-2 text-[11px]">
        <div className="flex flex-wrap gap-1">
          {QUICK_HW_PARTS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onAddHardwarePart(p.id, true)}
              className={
                p.kind === 'net'
                  ? 'rounded border border-sky-300/80 bg-sky-50/90 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/12 dark:text-sky-200 dark:hover:bg-sky-500/20'
                  : 'rounded border border-amber-300/70 bg-amber-50/80 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20'
              }
            >
              +{p.label}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
          {model.hardwareWidgets.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-300 px-2 py-3 text-center font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No hardware bound () · click a sensor/part chip
            </div>
          ) : (
            model.hardwareWidgets.map((hw) => {
              const audit = validateWidgetPins(hw.pins ?? []);
              const radio = checkNetworkRadioCompat(hw.qtClass, config);
              const vProfile = getVirtualProfileForWidget(hw);
              return (
                <div
                  key={hw.id}
                  className={`flex flex-wrap items-center justify-between gap-1 rounded border px-1.5 py-1 font-mono text-[10px] ${
                    !audit.isSafe
                      ? 'border-rose-400 bg-rose-50 dark:border-rose-500/60 dark:bg-rose-500/10'
                      : !radio.ok
                        ? 'border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10'
                        : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#070B12]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {hw.partId ?? hw.qtClass}
                    </span>
                    <span className="shrink-0 text-[9px] text-slate-500 dark:text-slate-400">
                      #{hw.id}
                    </span>
                    {hw.value && (
                      <span className="shrink-0 rounded bg-slate-200/80 px-1 py-0 text-[9px] text-slate-700 tabular-nums dark:bg-slate-800 dark:text-sky-300">
                        {hw.value}
                      </span>
                    )}
                    {!radio.ok && (
                      <span title={radio.warning ?? ''} className="shrink-0 text-[8.5px] font-semibold text-amber-700 dark:text-amber-300">
                        no radio
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {vProfile?.verbs.map((verb) => (
                      <button
                        key={verb}
                        type="button"
                        onClick={() => onSimulateVirtualStep(hw.id, verb)}
                        title={`Simulate virtual ${verb} on #${hw.id}`}
                        className="rounded border border-sky-300/80 bg-sky-50 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/12 dark:text-sky-300 dark:hover:bg-sky-500/20"
                      >
                        {VIRTUAL_VERB_LABELS[verb]}
                      </button>
                    ))}
                    {vProfile?.hwKind === 'network' ? (
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[8.5px] font-medium text-sky-700 dark:text-sky-300">
                        radio
                      </span>
                    ) : (
                      <input
                        type="text"
                        aria-label={`GPIO pins for ${hw.id}`}
                        value={(hw.pins ?? []).join(',')}
                        onChange={(e) => handleUpdateWidget(hw.id, { pins: parsePinList(e.target.value) })}
                        className="w-16 rounded border border-slate-200 bg-white px-1 py-0.5 text-center text-[9.5px] text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    )}
                    {!audit.isSafe && (
                      <AlertTriangle className="h-3 w-3 text-rose-500" aria-label="Unsafe GPIO" />
                    )}
                    <button
                      type="button"
                      onClick={() => onChangeWidgets(widgets.filter((w) => w.id !== hw.id))}
                      aria-label={`Remove ${hw.id}`}
                      className="rounded p-0.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="mt-auto flex shrink-0 items-center justify-between rounded border border-slate-200/80 bg-[#05070E] px-2 py-1 font-mono text-[9.5px] text-amber-200/90 tabular-nums">
          <span className="truncate">cqnl_native.h · {model.hardwareWidgets.length} bound</span>
          <span className={model.unsafePinWidgetIds.length > 0 ? 'text-rose-300' : 'text-emerald-300'}>
            {model.unsafePinWidgetIds.length > 0
              ? `${model.unsafePinWidgetIds.length} unsafe`
              : 'GPIO safe'}
          </span>
        </div>
      </div>
    </section>
  );

  const panel2d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '2d',
        'Qt<T> Surface',
        `${screenW}×${screenH} · ${model.screenOccupancyPct}%`,
        <div className="flex items-center gap-1">
          {QUICK_UI_CLASSES.map((u) => (
            <button
              key={u.cls}
              type="button"
              onClick={() => handleQuickAddUi(u.cls)}
              className="rounded border border-sky-300/70 bg-sky-50 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              +{u.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex min-h-0 flex-1 gap-2 overflow-hidden p-2 text-[10px]">
        {/* Live miniature /dev/fb1 plane map */}
        <div
          onClick={() => onOpenTab('wysiwyg')}
          title="Open full Qt<T> WYSIWYG designer"
          className="relative hidden shrink-0 cursor-pointer overflow-hidden rounded border border-slate-700 bg-[#050B16] sm:block"
          style={{ width: 92, height: 92 * (screenH / screenW) > 120 ? 120 : Math.max(54, Math.round(92 * (screenH / screenW))) }}
        >
          {widgets.map((w) => (
            <div
              key={w.id}
              style={{
                left: `${(w.x / screenW) * 100}%`,
                top: `${(w.y / screenH) * 100}%`,
                width: `${Math.max(4, (w.w / screenW) * 100)}%`,
                height: `${Math.max(4, (w.h / screenH) * 100)}%`,
              }}
              className={`absolute rounded-[1px] border ${
                w.partId
                  ? 'border-amber-400/80 bg-amber-400/25'
                  : 'border-sky-400/80 bg-sky-400/25'
              }`}
            />
          ))}
          {widgets.length === 0 && (
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[9px] text-slate-500">
              fb1 ()
            </span>
          )}
        </div>

        {/* Inline geometry editor */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5 font-mono">
          {widgets.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-300 px-2 py-3 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No Qt&lt;T&gt; elements () · click +Lbl/+LCD/+Dial/+Btn
            </div>
          ) : (
            widgets.map((w) => (
              <div
                key={w.id}
                className="grid grid-cols-[minmax(0,1fr)_40px_40px_54px_auto] items-center gap-1 rounded border border-slate-200 bg-slate-50/70 px-1 py-0.5 dark:border-slate-800 dark:bg-[#070B12]"
              >
                <span className="truncate font-semibold text-slate-900 dark:text-slate-100" title={`${w.qtClass} #${w.id}`}>
                  {w.id}
                </span>
                <input
                  type="number"
                  aria-label={`${w.id} x`}
                  value={w.x}
                  onChange={(e) => handleUpdateWidget(w.id, { x: Number(e.target.value) || 0 })}
                  className="w-full rounded border border-slate-200 bg-white px-0.5 py-0.5 text-center text-[9.5px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="number"
                  aria-label={`${w.id} y`}
                  value={w.y}
                  onChange={(e) => handleUpdateWidget(w.id, { y: Number(e.target.value) || 0 })}
                  className="w-full rounded border border-slate-200 bg-white px-0.5 py-0.5 text-center text-[9.5px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  aria-label={`${w.id} value`}
                  value={w.value}
                  onChange={(e) => handleUpdateWidget(w.id, { value: e.target.value })}
                  className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[9.5px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => onChangeWidgets(widgets.filter((item) => item.id !== w.id))}
                  aria-label={`Delete widget ${w.id}`}
                  className="rounded p-0.5 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );

  const panel1d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '1d',
        'Lisp ↔ ASM Line',
        '2-NN · opcodes',
        <div className="flex items-center gap-1">
          <span className="font-mono text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
            {asmLines.length}op · {cycles}c
          </span>
          <button
            type="button"
            onClick={() => onOpenTab('debug')}
            className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            VM
          </button>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-1.5 overflow-hidden p-2 sm:grid-cols-2">
        <textarea
          aria-label="HWA 1D Lisp editor"
          value={lispCode}
          onChange={(e) => onChangeLispCode(e.target.value)}
          spellCheck={false}
          className="h-full min-h-[110px] w-full resize-none rounded border border-slate-700 bg-[#05070E] p-1.5 font-mono text-[10.5px] leading-snug text-sky-100 focus:border-sky-400 focus:outline-none"
        />
        <div className="flex min-h-0 flex-col overflow-hidden rounded border border-slate-700 bg-[#05070E]">
          <pre className="min-h-0 flex-1 overflow-auto p-1.5 font-mono text-[10px] leading-snug text-emerald-200/90">
            {asmLines.slice(0, 20).join('\n') || '; () empty'}
          </pre>
          <div className="shrink-0 truncate border-t border-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] text-sky-300 tabular-nums">
            OUT: {vmOutput.join(' · ') || '()'} · heap {heapCells}
          </div>
        </div>
      </div>
    </section>
  );

  const panelQuadbit = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        'quadbit',
        'Quadbit || ()',
        '4-bit · BAN3 · unit',
        <button
          type="button"
          onClick={() => onChangeLispCode(emitQuadbitLispSeed(model.quadbit, appName))}
          className="inline-flex items-center gap-0.5 rounded bg-violet-600 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-white hover:bg-violet-700 dark:bg-violet-500 dark:text-slate-950"
        >
          <Zap className="h-2.5 w-2.5" />
          Emit Seed
        </button>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2 text-[11px]">
        {/* Interactive 4-bit quadbit latch */}
        <div className="grid grid-cols-4 gap-1.5">
          {([0, 1, 2, 3] as const).map((idx) => {
            const bit = model.quadbit.isUnitEmpty ? 0 : model.quadbit.bits[idx];
            const weight = 1 << (3 - idx);
            return (
              <button
                key={idx}
                type="button"
                aria-label={`Toggle quadbit b${3 - idx}`}
                aria-pressed={bit === 1 && !model.quadbit.isUnitEmpty}
                onClick={() => handleToggleBit(idx)}
                className={`flex flex-col items-center justify-center rounded border py-2 font-mono transition-colors ${
                  model.quadbit.isUnitEmpty
                    ? 'border-violet-400/50 bg-[#05070E] text-violet-300 hover:border-violet-400'
                    : bit
                      ? 'border-sky-400 bg-sky-500/20 text-sky-900 dark:text-sky-100'
                      : 'border-slate-300 bg-slate-100 text-slate-500 hover:border-slate-400 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-400'
                }`}
              >
                <span className="text-base font-bold leading-none tabular-nums">
                  {model.quadbit.isUnitEmpty ? '·' : bit}
                </span>
                <span className="mt-1 text-[9px] opacity-80">
                  b{3 - idx} ({weight})
                </span>
              </button>
            );
          })}
        </div>

        {/* Hex / Unit / BAN3 row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            aria-label="Quadbit hex or () unit"
            value={hexDraft}
            onChange={(e) => handleHexInput(e.target.value)}
            className="w-16 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-300">
            <input
              type="checkbox"
              checked={ban3Clamped}
              onChange={(e) => setBan3Clamped(e.target.checked)}
              className="accent-sky-600"
            />
            BAN3
          </label>
          <span className="ml-auto font-mono text-[10px] text-slate-600 tabular-nums dark:text-slate-300">
            K:{kleeneLabel(model.quadbit.kleene)} · {hex32(model.quadbit.q16Value)}
          </span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1">
          {QUADBIT_PRESETS.map((p) => {
            const active =
              model.quadbit.isUnitEmpty === p.isUnitEmpty &&
              (p.isUnitEmpty || model.quadbit.nibble === p.nibble);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyPreset(p)}
                title={p.note}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                  active
                    ? 'border-violet-500 bg-violet-600 text-white dark:bg-violet-500 dark:text-slate-950'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div className="mt-auto rounded border border-slate-800 bg-[#05070E] px-2 py-1 font-mono text-[10px] text-violet-200">
          {model.quadbit.symbolExpr}
        </div>
      </div>
    </section>
  );

  const focusedPanel =
    viewMode === '5d'
      ? panel5d
      : viewMode === '4d'
        ? panel4d
        : viewMode === '3d'
          ? panel3d
          : viewMode === '2d'
            ? panel2d
            : viewMode === '1d'
              ? panel1d
              : panelQuadbit;

  return (
    <div className="flex w-full flex-col gap-1.5" data-testid="hwa-edit-view">
      {/* Compact Cascade Dimension Strip: 5D -> 4D -> 3D -> 2D -> 1D -> quadbit||() */}
      <div className="flex items-center justify-between gap-1.5 overflow-x-auto rounded-md border border-slate-800/80 bg-[#05070E] px-2 py-1 text-slate-100">
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setViewMode('all')}
            className={`shrink-0 rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
              viewMode === 'all'
                ? 'bg-sky-400 text-slate-950'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            All 6
          </button>

          {model.stages.map((st, idx) => {
            const active = viewMode === st.id;
            return (
              <div key={st.id} className="flex shrink-0 items-center">
                {idx > 0 && (
                  <span aria-hidden="true" className="px-0.5 font-mono text-[10px] text-slate-600">
                    →
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setViewMode(st.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] transition-colors ${
                    active
                      ? 'bg-white font-semibold text-slate-950'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{st.shortLabel}</span>
                  <span
                    className={`rounded px-1 text-[9.5px] tabular-nums ${
                      active
                        ? 'bg-slate-900/15 text-slate-900'
                        : st.hasWarning
                          ? 'bg-rose-500/25 text-rose-200'
                          : 'bg-white/10 text-sky-300'
                    }`}
                  >
                    {st.countLabel}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-nums">
          <span className="hidden text-slate-400 xl:inline">
            {model.container.congruent ? 'EQUIV' : 'SKEW'} · {model.cascadeSealHex.slice(2, 10)}
          </span>
          <button
            type="button"
            onClick={handleStepWildcard}
            className="inline-flex items-center gap-1 rounded border border-sky-400/40 bg-sky-400/15 px-1.5 py-0.5 text-sky-200 hover:bg-sky-400/25"
          >
            <Repeat className="h-3 w-3" />
            <span>*→self→*{cycle.depth > 0 ? `#${cycle.depth}` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('tensor')}
            className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-slate-200 hover:bg-white/15"
          >
            <Box className="h-3 w-3 text-sky-300" />
            <span>5D 3D</span>
          </button>
          <button
            type="button"
            onClick={onDownloadFlashZip}
            className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200 hover:bg-emerald-500/25"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">ZIP</span>
          </button>
        </div>
      </div>

      {viewMode === 'all' ? (
        <>
          {/* Live 6-Stage Pure-Vector Projection Strip (Landing Page Principles) */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
            {model.stages.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setViewMode(st.id)}
                className="group relative flex flex-col overflow-hidden rounded-md border border-slate-800 bg-[#05070E] text-left transition-colors hover:border-sky-400/70"
              >
                <ManifoldMiniCanvas
                  container={model.container}
                  dim={st.id}
                  quadbit={model.quadbit}
                  cycleDepth={cycle.depth}
                  compact
                  heightClass="h-[104px]"
                />
                <div className="flex items-center justify-between gap-1 border-t border-white/10 bg-[#070B14] px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums">
                  <span className="font-bold text-sky-300">{st.shortLabel}</span>
                  <span className={st.hasWarning ? 'text-rose-300' : 'text-slate-300'}>
                    {st.metric}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Dense Edge-to-Edge 3x2 Live Edit Deck locked cleanly to viewport height on desktop */}
          <div className="grid gap-1.5 md:grid-cols-2 xl:h-[calc(100vh-270px)] xl:min-h-[520px] xl:grid-cols-3 xl:grid-rows-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
            <div className="flex min-h-[220px] min-w-0 flex-col xl:min-h-0">{panel5d}</div>
            <div className="flex min-h-[220px] min-w-0 flex-col xl:min-h-0">{panel4d}</div>
            <div className="flex min-h-[220px] min-w-0 flex-col xl:min-h-0">{panel3d}</div>
            <div className="flex min-h-[245px] min-w-0 flex-col xl:min-h-0">{panel2d}</div>
            <div className="flex min-h-[245px] min-w-0 flex-col xl:min-h-0">{panel1d}</div>
            <div className="flex min-h-[245px] min-w-0 flex-col xl:min-h-0">{panelQuadbit}</div>
          </div>
        </>
      ) : (
        /* Focused Single-Dimension Split View: Live Manifold + Emitted HWA + Full Editor + Live Sibling Cascade */
        <div
          className="grid min-w-0 gap-1.5 lg:h-[calc(100vh-146px)] lg:min-h-[540px] lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]"
        >
          <div className="flex min-h-[420px] flex-col overflow-hidden rounded-md border border-slate-800 bg-[#05070E] lg:min-h-0">
            <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-2.5 py-1 font-mono text-[10.5px] text-slate-300">
              <span>
                <span className="font-bold text-sky-300">{viewMode.toUpperCase()}→HWA</span> ·{' '}
                {model.stages.find((s) => s.id === viewMode)?.principle}
              </span>
              <span className="text-slate-400 tabular-nums">
                {model.stages.find((s) => s.id === viewMode)?.sealHex}
              </span>
            </div>
            <div className="relative min-h-[250px] flex-1">
              <ManifoldMiniCanvas
                container={model.container}
                dim={viewMode}
                quadbit={model.quadbit}
                cycleDepth={cycle.depth}
                compact={false}
                heightClass="h-full min-h-[250px]"
              />
            </div>
            <div className="flex shrink-0 items-center justify-between border-t border-white/10 bg-[#070B14] px-2.5 py-1">
              <div className="flex items-center gap-1">
                {(['cpp', 'ts', 'lisp', 'asm'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setHwaLang(lang)}
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      hwaLang === lang
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-400 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopyEmitted}
                className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 font-mono text-[10px] text-slate-200 hover:bg-white/10"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <CodeHighlight
              code={emittedSource}
              lang={hwaLang === 'ts' ? 'plain' : hwaLang}
              className="max-h-[190px] shrink-0 overflow-auto border-t border-white/10 bg-[#05070E] p-2 text-[10.5px]"
            />
          </div>

          <div className="flex min-h-[420px] min-w-0 flex-col gap-1.5 lg:min-h-0">
            <div className="flex min-h-0 flex-1 flex-col">{focusedPanel}</div>

            {/* Live Sibling Cascade Jump Deck (eliminates dead vertical space in focused mode) */}
            <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3">
              {model.stages
                .filter((st) => st.id !== viewMode)
                .map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setViewMode(st.id)}
                    className="flex flex-col overflow-hidden rounded-md border border-slate-800 bg-[#05070E] text-left transition-colors hover:border-sky-400/70"
                  >
                    <ManifoldMiniCanvas
                      container={model.container}
                      dim={st.id}
                      quadbit={model.quadbit}
                      cycleDepth={cycle.depth}
                      compact
                      heightClass="h-[72px]"
                    />
                    <div className="flex items-center justify-between gap-1 border-t border-white/10 bg-[#070B14] px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums">
                      <span className="font-bold text-sky-300">{st.shortLabel}</span>
                      <span className={st.hasWarning ? 'text-rose-300' : 'text-slate-300'}>
                        {st.countLabel}
                      </span>
                    </div>
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-sky-400/40 bg-[#070B14] p-2 font-mono text-[10.5px] font-semibold text-sky-300 transition-colors hover:border-sky-400 hover:bg-sky-500/10"
              >
                <span>All 6 Matrix</span>
                <span className="text-[9px] font-normal text-slate-400">
                  {model.cascadeSealHex.slice(2, 10)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
