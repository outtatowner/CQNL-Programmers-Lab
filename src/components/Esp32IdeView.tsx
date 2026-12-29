import { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FolderArchive,
  Globe,
  LayoutTemplate,
  Moon,
  RotateCcw,
  Sun,
} from 'lucide-react';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_INTERNAL_SRAM_BYTES,
  ESP32_PROFILES,
  estimateEsp32Budget,
  getEsp32Profile,
  validateEsp32Pins,
  type Esp32BoardConfig,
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
  clampWidgetToScreen,
  defaultWysiwygWidgets,
  generateWysiwygCode,
  type QtCanvasWidget,
} from '../engine/qt_wysiwyg';
import { CalcTextbookPanel } from './CalcTextbookPanel';
import { CodeHighlight, type CodeLang } from './CodeHighlight';
import { Esp32Fb0Preview } from './Esp32Fb0Preview';
import { Esp32HttpFb0Panel } from './Esp32HttpFb0Panel';
import { Esp32PinoutTracer } from './Esp32PinoutTracer';
import { QtAppSurface } from './QtAppSurface';
import { QtWysiwygEditor } from './QtWysiwygEditor';

interface Esp32IdeViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  completedChapterIds: string[];
  onToggleChapterRead: (id: string) => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

type IdeTab = 'trace' | 'wysiwyg' | 'http' | 'logic' | 'package' | 'textbook';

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

const INITIAL_CALC: CalcState = {
  display: '42',
  acc: null,
  op: null,
  resetNext: true,
  lastA: 6,
  lastB: 7,
  lastOp: '*',
  lastTrace: '(* 6 7) => 42',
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
  completedChapterIds,
  onToggleChapterRead,
  onLoadInWorkbench,
}: Esp32IdeViewProps) {
  const [ideTab, setIdeTab] = useState<IdeTab>('trace');
  const [config, setConfig] = useState<Esp32BoardConfig>(() => ({
    ...DEFAULT_ESP32_CONFIG,
    pins: { ...DEFAULT_ESP32_CONFIG.pins },
  }));
  const [uiSpec, setUiSpec] = useState<UiHwaSpec>(() => clonePreset('calculator'));
  const [lispCode, setLispCode] = useState<string>(() => generateUiHwaBundle(clonePreset('calculator')).lisp);
  const [asmCode, setAsmCode] = useState<string>(() => generateUiHwaBundle(clonePreset('calculator')).asm);
  const [logicMode, setLogicMode] = useState<'lisp' | 'asm'>('lisp');
  const [displaySource, setDisplaySource] = useState<'calc' | 'code'>('calc');
  const [wysiwygAppName, setWysiwygAppName] = useState<string>('CQNL Calculator');
  const [wysiwygWidgets, setWysiwygWidgets] = useState<QtCanvasWidget[]>(() =>
    defaultWysiwygWidgets(DEFAULT_ESP32_CONFIG.profile, 'calculator')
  );
  const [appliedAppName, setAppliedAppName] = useState<string>('CQNL Calculator');
  const [appliedWidgets, setAppliedWidgets] = useState<QtCanvasWidget[]>(() =>
    defaultWysiwygWidgets(DEFAULT_ESP32_CONFIG.profile, 'calculator')
  );
  const [fbBindTarget, setFbBindTarget] = useState<FbBindTarget>('fb1');
  const [qtLayoutCpp, setQtLayoutCpp] = useState<string>(
    () =>
      generateWysiwygCode(
        defaultWysiwygWidgets(DEFAULT_ESP32_CONFIG.profile, 'calculator'),
        'CQNL Calculator',
        DEFAULT_ESP32_CONFIG.profile
      ).cpp
  );
  const [fb0Epoch, setFb0Epoch] = useState<number>(0);
  const [customOutOverride, setCustomOutOverride] = useState<string | null>(null);
  const [calc, setCalc] = useState<CalcState>(INITIAL_CALC);
  const [activeTraceStep, setActiveTraceStep] = useState<number>(3);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('src/main.cpp');
  const [copiedFile, setCopiedFile] = useState(false);

  const handleStepEpoch = useCallback(() => {
    setFb0Epoch((e) => e + 1);
  }, []);

  const meta = getEsp32Profile(config.profile);
  const pinIssues = useMemo(() => validateEsp32Pins(config), [config]);
  const budget = useMemo(() => estimateEsp32Budget(config), [config]);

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

  const flashFiles = useMemo(
    () => buildFlashPackageFiles(config, effectiveLisp, effectiveAsm, uiSpec, liveSummary, qtLayoutCpp),
    [config, effectiveLisp, effectiveAsm, uiSpec, liveSummary, qtLayoutCpp]
  );

  const activeFile = flashFiles.find((f) => f.path === selectedFilePath) ?? flashFiles[0];
  const sramPct = Math.min(100, Math.round((budget.totalSramBytes / ESP32_INTERNAL_SRAM_BYTES) * 100));

  const handleProfileChange = (nextProfile: Esp32DisplayProfile) => {
    const nextMeta = getEsp32Profile(nextProfile);
    setConfig((prev) => ({ ...prev, profile: nextProfile }));
    if (nextMeta.hasScreen) {
      setWysiwygWidgets((prev) =>
        prev.map((w) => clampWidgetToScreen(w, nextMeta.width, nextMeta.height))
      );
      setAppliedWidgets((prev) =>
        prev.map((w) => clampWidgetToScreen(w, nextMeta.width, nextMeta.height))
      );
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
        [pinKey]: Math.max(0, Math.min(48, parsed)),
      },
    }));
  };

  const handleResetPins = () => {
    setConfig((prev) => ({ ...prev, pins: { ...DEFAULT_ESP32_CONFIG.pins } }));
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

  const handleLoadFromTextbook = (code: string, mode: 'lisp' | 'asm') => {
    setLogicMode(mode);
    if (mode === 'lisp') setLispCode(code);
    else setAsmCode(code);
    setDisplaySource('code');
    setFb0Epoch((e) => e + 1);
    setIdeTab('logic');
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

  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 overflow-x-hidden px-4 py-3 sm:px-6">
      {/* Top IDE Hardware & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Cpu className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span className="whitespace-nowrap">ESP32-S3 IDE</span>
          </div>

          <label htmlFor="esp32-ide-profile" className="sr-only">
            Target display profile
          </label>
          <select
            id="esp32-ide-profile"
            value={config.profile}
            onChange={(e) => handleProfileChange(e.target.value as Esp32DisplayProfile)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {ESP32_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.psramOctal}
              onChange={(e) => setConfig((prev) => ({ ...prev, psramOctal: e.target.checked }))}
              className="rounded border-slate-300 accent-sky-600"
            />
            <span>Octal PSRAM</span>
          </label>

          {meta.hasScreen && (
            <>
              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.stripDma}
                  onChange={(e) => setConfig((prev) => ({ ...prev, stripDma: e.target.checked }))}
                  className="rounded border-slate-300 accent-sky-600"
                />
                <span>Strip DMA</span>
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
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                <option value={20}>20 MHz</option>
                <option value={40}>40 MHz</option>
                <option value={80}>80 MHz</option>
              </select>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="hidden font-mono text-[11px] text-slate-500 tabular-nums xl:inline dark:text-slate-400">
            SRAM {(budget.totalSramBytes / 1024).toFixed(1)}/512 KB ({sramPct}%) · {liveSummary.asmLines.length} ops · CRC {liveSummary.checksumHex.slice(2, 8)}
          </span>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Flash ZIP</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Inner IDE Tab Strip */}
      <div
        role="tablist"
        aria-label="ESP32-S3 IDE sections"
        className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#0F141F]"
      >
        {(
          [
            { id: 'trace', label: 'Workbench & Trace', icon: Cpu },
            { id: 'wysiwyg', label: 'Qt<T> WYSIWYG', icon: LayoutTemplate },
            { id: 'http', label: 'HTTP /fb0+1', icon: Globe },
            { id: 'logic', label: 'UI & Logic', icon: Code2 },
            { id: 'package', label: 'Flash Package', icon: FolderArchive },
            { id: 'textbook', label: 'Calc Textbook', icon: BookOpen },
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
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Workbench & Live Pinout Data Trace */}
      {ideTab === 'trace' && (
        <div className="grid min-w-0 gap-3 xl:grid-cols-[310px_minmax(0,1fr)]">
          {/* Left Rail: Live Qt<T> App View + Dual /dev/fb1 & /dev/fb0 Preview + GPIO Pin Editor */}
          <div className="flex min-w-0 flex-col gap-3">
            <QtAppSurface
              config={config}
              appName={appliedAppName}
              widgets={appliedWidgets}
              displayValue={effectiveDisplayValue}
              lastTrace={
                displaySource === 'code'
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
                setFb0Epoch((e) => e + 1);
              }}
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
                      max={48}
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
      )}

      {/* TAB 2: Qt<T> WYSIWYG UI Editor */}
      {ideTab === 'wysiwyg' && (
        <QtWysiwygEditor
          config={config}
          widgets={wysiwygWidgets}
          appName={wysiwygAppName}
          liveDisplayValue={effectiveDisplayValue}
          hasUnappliedChanges={hasUnappliedWysiwyg}
          onChangeWidgets={setWysiwygWidgets}
          onChangeAppName={setWysiwygAppName}
          onApplyToIde={handleApplyWysiwyg}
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

      {/* TAB 4: UI & Logic (Lisp <-> ASM) */}
      {ideTab === 'logic' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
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

          <div className="grid min-w-0 gap-3 lg:grid-cols-2">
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
              <textarea
                value={activeSource}
                onChange={(e) => {
                  const next = e.target.value;
                  if (logicMode === 'lisp') setLispCode(next);
                  else setAsmCode(next);
                  setDisplaySource('code');
                }}
                spellCheck={false}
                className="h-[360px] resize-none overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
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
      )}

      {/* TAB 3: Flash Package Explorer + Pure-TS PKZIP Download */}
      {ideTab === 'package' && (
        <div className="grid min-w-0 gap-3 lg:grid-cols-[270px_minmax(0,1fr)]">
          <aside className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Flash Bundle ({flashFiles.length} files)
              </span>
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

      {/* TAB 4: Full 8-Chapter Calculator Textbook */}
      {ideTab === 'textbook' && (
        <CalcTextbookPanel
          completedChapterIds={completedChapterIds}
          onToggleChapterRead={onToggleChapterRead}
          onLoadInIde={handleLoadFromTextbook}
        />
      )}
    </main>
  );
}
