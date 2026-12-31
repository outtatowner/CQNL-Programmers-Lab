import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  GitBranch,
  Layers,
  Plus,
  RotateCcw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  ESP32_CHIP_VARIANTS,
  computeTargetMaxCapability,
  getEsp32Chip,
  type Esp32BoardConfig,
  type Esp32ChipVariantId,
} from '../engine/esp32s3';
import { buildStoreZip } from '../engine/esp32_ide';
import { buildEsp32CqnlQtLibraryFiles } from '../engine/esp32_cqnl_qt_lib';
import {
  EIGHT_CRAFT_CHROMOSOME,
  a01uSelftestExhaustive,
  evalPartAGoldenOracle,
  noMastersNoSlavesOk,
  quadbitFromFlags,
  quadbitName,
  recomputeUpwardChainL7ToL0,
  tautologyHolds,
  walkHwaConsChain,
  type HwaConsStore,
} from '../engine/hwa_cons';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import { CodeEditor } from './CodeEditor';
import { CodeHighlight, type CodeLang } from './CodeHighlight';

interface Esp32CqnlQtLibPanelProps {
  config: Esp32BoardConfig;
  appName: string;
  widgets: ReadonlyArray<QtCanvasWidget>;
  hwaStore: HwaConsStore;
  fileOverrides?: Record<string, string>;
  onEditLibFile?: (path: string, content: string) => void;
  onRevertLibFile?: (path: string) => void;
  onSyncToStudio5d?: (path: string, content: string) => void;
  intellisenseSymbols?: string[];
  onSelectChip: (chipId: Esp32ChipVariantId) => void;
  onApplyMaxConfig: () => void;
  onPrependHolon: (input: { tag: string; layer: string; craftOpcode: number; payload: string }) => void;
  onToggleMeshFlag: (field: 'isMesh' | 'isNetwork') => void;
  onResetHwaStore: () => void;
}

function libPathToLang(path: string): CodeLang {
  if (
    path.endsWith('.hpp') ||
    path.endsWith('.h') ||
    path.endsWith('.cpp') ||
    path.endsWith('.c') ||
    path.endsWith('.cc') ||
    path.endsWith('.cxx') ||
    path.endsWith('.ino')
  ) {
    return 'cpp';
  }
  if (path.endsWith('.json')) return 'json';
  return 'plain';
}

function downloadUint8(bytes: Uint8Array, filename: string, mime: string): void {
  const safe = new Uint8Array(bytes);
  const blob = new Blob([safe], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Esp32CqnlQtLibPanel({
  config,
  appName,
  widgets,
  hwaStore,
  fileOverrides,
  onEditLibFile,
  onRevertLibFile,
  onSyncToStudio5d,
  intellisenseSymbols = [],
  onSelectChip,
  onApplyMaxConfig,
  onPrependHolon,
  onToggleMeshFlag,
  onResetHwaStore,
}: Esp32CqnlQtLibPanelProps) {
  const [selectedPath, setSelectedPath] = useState<string>('include/esp32_cqnl_qt.hpp');
  const [copied, setCopied] = useState(false);
  const [newTag, setNewTag] = useState('HWA||SENSOR_CELL');
  const [newLayer, setNewLayer] = useState('L7');
  const [newPayload, setNewPayload] = useState('q16_stream_patch');
  const [appliedMaxFlash, setAppliedMaxFlash] = useState(false);
  const [selftestResult, setSelftestResult] = useState<{
    passed: boolean;
    casesChecked: number;
    oraclePassed: boolean;
  } | null>(null);

  const chip = getEsp32Chip(config.chip);
  const maxCap = useMemo(() => computeTargetMaxCapability(config), [config]);
  const baseLibFiles = useMemo(
    () => buildEsp32CqnlQtLibraryFiles(config, hwaStore, appName, widgets),
    [config, hwaStore, appName, widgets]
  );
  const libFiles = useMemo(
    () =>
      baseLibFiles.map((f) => {
        const override = fileOverrides?.[f.path];
        return override !== undefined ? { ...f, content: override } : f;
      }),
    [baseLibFiles, fileOverrides]
  );
  const activeFile = libFiles.find((f) => f.path === selectedPath) ?? libFiles[0];
  const isActiveModified = fileOverrides?.[activeFile.path] !== undefined;
  const activeLang = libPathToLang(activeFile.path);
  const chain = useMemo(() => walkHwaConsChain(hwaStore), [hwaStore]);
  const merkle = useMemo(() => recomputeUpwardChainL7ToL0(hwaStore), [hwaStore]);

  const tautOk = tautologyHolds(hwaStore.isMesh, hwaStore.isNetwork);
  const peerlessOk = noMastersNoSlavesOk(hwaStore);
  const qbit = quadbitFromFlags(hwaStore.isMesh, hwaStore.isNetwork);

  const handleApplyMax = () => {
    onApplyMaxConfig();
    setAppliedMaxFlash(true);
    window.setTimeout(() => setAppliedMaxFlash(false), 1400);
  };

  const handleDownloadLibZip = () => {
    const zip = buildStoreZip(libFiles);
    downloadUint8(zip, `ESP32_CQNL_QT_${chip.id}.zip`, 'application/zip');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard may be restricted in iframe
    }
  };

  const handleDownloadSingle = () => {
    const name = activeFile.path.split('/').pop() ?? 'header.hpp';
    downloadUint8(new TextEncoder().encode(activeFile.content), name, 'text/plain;charset=utf-8');
  };

  const handleAddCell = () => {
    const cleanTag = newTag.trim() || 'HWA||HOLON';
    const cleanPayload = newPayload.trim() || 'cell';
    const matchedGene =
      EIGHT_CRAFT_CHROMOSOME.find((g) => g.layer === newLayer) ?? EIGHT_CRAFT_CHROMOSOME[0];
    onPrependHolon({
      tag: cleanTag,
      layer: matchedGene.layer,
      craftOpcode: matchedGene.opcode,
      payload: cleanPayload,
    });
  };

  const handleRunSelftest = () => {
    const a01u = a01uSelftestExhaustive();
    const oracle = evalPartAGoldenOracle();
    setSelftestResult({
      passed: a01u.passed,
      casesChecked: a01u.casesChecked,
      oraclePassed: oracle.passed,
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Top Control & Formula Strip */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex items-center gap-1.5">
            <Layers className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <h1 className="font-mono text-xs font-semibold text-slate-900 sm:text-[13px] dark:text-slate-100">
              ESP32_CQNL_QT&lt;T&gt;
            </h1>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            HWA := (. HWA HWA[]) · target := ESP32* · {maxCap.formula}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleApplyMax}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-600/30 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 transition-colors hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-200 dark:hover:bg-sky-500/20"
          >
            {appliedMaxFlash ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Zap className="h-3.5 w-3.5" />}
            <span>{appliedMaxFlash ? 'Max Applied' : 'Apply Max Profile'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadLibZip}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Library .zip</span>
          </button>
        </div>
      </section>

      {/* Upper 2-Column Workbench: (. target (. max ())) + HWA := (. HWA HWA[]) */}
      <div className="grid min-w-0 gap-1.5 xl:grid-cols-2">
        {/* Card 1: ESP32* Family & (. target (. max ())) */}
        <section className="flex min-w-0 flex-col gap-2.5 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Target Ceiling · (. target (. max ()))
              </h2>
            </div>
            <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
              {maxCap.idfTargetMacro}
            </span>
          </div>

          {/* ESP32* Family Selector Grid */}
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
            {ESP32_CHIP_VARIANTS.map((c) => {
              const active = c.id === chip.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectChip(c.id)}
                  title={c.label}
                  className={`flex flex-col items-start rounded border px-2 py-1 text-left font-mono transition-colors ${
                    active
                      ? 'border-sky-600 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className="text-[11px] font-semibold">{c.short}</span>
                  <span className="text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
                    {c.maxMhz}M · {Math.round(c.sramBytes / 1024)}K
                  </span>
                </button>
              );
            })}
          </div>

          {/* Key Quantitative Metrics */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {[
              { label: 'SRAM / Usable', value: `${Math.round(maxCap.sramBytes / 1024)} / ${Math.round(maxCap.usableSramBytes / 1024)} KB` },
              { label: 'Cons Cap', value: `${maxCap.consCap} cells` },
              { label: 'Organelle / Pages', value: `${maxCap.organelleSlots} / ${maxCap.continuumPages}p` },
              { label: 'Est. Q16 MOPS', value: `${maxCap.estQ16Mops}` },
              { label: 'PSRAM / Flash', value: `${maxCap.psramMaxMb} / ${maxCap.flashMaxMb} MB` },
              { label: 'Barrier ISA', value: maxCap.barrierIsa },
              { label: 'SIMD Lanes', value: `×${maxCap.vectorLanes}` },
              { label: 'Buffer Mode', value: maxCap.recommendedBufferMode },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded border border-slate-100 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800/80 dark:bg-[#0B0F17]"
              >
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{m.label}</div>
                <div className="truncate font-mono text-[11px] font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-[11px] leading-snug dark:border-slate-800">
            <span className="font-mono text-slate-600 dark:text-slate-300">
              {maxCap.radioSummary}
            </span>
            <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              {maxCap.peripherals.join(' · ')}
            </span>
          </div>
        </section>

        {/* Card 2: Recursive HWA := (. HWA HWA[]) Cons-Chain & Selftest */}
        <section className="flex min-w-0 flex-col gap-2.5 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Recursive Cons-Chain · HWA := (. HWA HWA[])
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRunSelftest}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                <span>Run (0|1|U) Test</span>
              </button>
              <button
                type="button"
                onClick={onResetHwaStore}
                title="Reset cons-chain to 8-craft seed"
                className="inline-flex items-center justify-center rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Tautology & Merkle Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50/80 px-2.5 py-1.5 text-[11px] dark:border-slate-800/80 dark:bg-[#0B0F17]">
            <div className="flex flex-wrap items-center gap-3 font-mono">
              <label className="inline-flex cursor-pointer items-center gap-1 text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={hwaStore.isMesh}
                  onChange={() => onToggleMeshFlag('isMesh')}
                  className="accent-sky-600"
                />
                <span>is_mesh</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={hwaStore.isNetwork}
                  onChange={() => onToggleMeshFlag('isNetwork')}
                  className="accent-sky-600"
                />
                <span>is_network</span>
              </label>
              <span className={tautOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                taut={tautOk ? 'OK' : 'DRIFT'}
              </span>
              <span className={peerlessOk ? 'text-sky-700 dark:text-sky-300' : 'text-slate-500 dark:text-slate-400'}>
                peerless={peerlessOk ? 'OK' : 'OFF'}
              </span>
              <span className="text-slate-600 dark:text-slate-300">{quadbitName(qbit)}</span>
            </div>
            <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
              L7→L0 {merkle.rootMerkle64.slice(0, 14)}
            </span>
          </div>

          {selftestResult && (
            <div className="flex items-center gap-2 rounded border border-emerald-500/30 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                (0|1|U) {selftestResult.passed ? 'PASS' : 'FAIL'} ({selftestResult.casesChecked} laws) · Part A Oracle{' '}
                {selftestResult.oraclePassed ? 'PASS' : 'FAIL'}
              </span>
            </div>
          )}

          {/* Prepend Holon Controls */}
          <div className="grid grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)_auto] gap-1.5">
            <input
              type="text"
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              aria-label="Holon tag"
              placeholder="HWA||TAG"
              className="min-w-0 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
            <select
              value={newLayer}
              onChange={(e) => setNewLayer(e.target.value)}
              aria-label="Holon layer"
              className="rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            >
              {EIGHT_CRAFT_CHROMOSOME.map((g) => (
                <option key={g.layer} value={g.layer}>
                  {g.layer}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newPayload}
              onChange={(e) => setNewPayload(e.target.value)}
              aria-label="Holon payload"
              placeholder="payload"
              className="min-w-0 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleAddCell}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
            >
              <Plus className="h-3 w-3" />
              <span>Prepend</span>
            </button>
          </div>

          {/* Static Cons-Chain Rows */}
          <div className="max-h-[188px] overflow-y-auto rounded border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left font-mono text-[10.5px]">
              <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-[#0B0F17] dark:text-slate-400">
                <tr>
                  <th className="px-2 py-1 font-medium">idx</th>
                  <th className="px-2 py-1 font-medium">tag</th>
                  <th className="px-2 py-1 font-medium">layer</th>
                  <th className="px-2 py-1 font-medium">tail</th>
                  <th className="px-2 py-1 font-medium">seal32</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {chain.map((cell) => (
                  <tr key={cell.idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2 py-1 text-sky-700 tabular-nums dark:text-sky-400">{cell.idx}</td>
                    <td className="max-w-[160px] truncate px-2 py-1 font-medium text-slate-800 dark:text-slate-200">
                      {cell.tag}
                    </td>
                    <td className="px-2 py-1 text-slate-500 dark:text-slate-400">{cell.layer}</td>
                    <td className="px-2 py-1 text-slate-500 tabular-nums dark:text-slate-400">{cell.tailIdx}</td>
                    <td className="px-2 py-1 text-slate-600 tabular-nums dark:text-slate-300">
                      0x{cell.seal32.toString(16).toUpperCase().padStart(8, '0')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Generated ESP32_CQNL_QT<T> Library File Explorer */}
      <div className="grid min-w-0 gap-1.5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex min-w-0 flex-col gap-1 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="border-b border-slate-100 px-1 pb-1.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
            ESP32_CQNL_QT ({libFiles.length} files)
          </div>
          <div className="flex max-h-[380px] flex-col gap-0.5 overflow-y-auto">
            {libFiles.map((file) => {
              const active = file.path === activeFile.path;
              const modified = fileOverrides?.[file.path] !== undefined;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex items-center justify-between gap-1.5 rounded px-2 py-1.5 text-left font-mono text-[10.5px] transition-colors ${
                    active
                      ? 'bg-sky-50 font-semibold text-sky-900 dark:bg-sky-500/15 dark:text-sky-200'
                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{file.path}</span>
                  </span>
                  {modified && (
                    <span
                      title="Edited override (included in ZIP)"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        <section className="flex min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {activeFile.path}
              </span>
              {isActiveModified && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  Edited
                </span>
              )}
              {onEditLibFile && activeLang === 'cpp' && (
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  Ctrl+Space IntelliSense
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {onSyncToStudio5d && activeLang === 'cpp' && (
                <button
                  type="button"
                  onClick={() => onSyncToStudio5d(activeFile.path, activeFile.content)}
                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  <span>Sync → Studio 5D</span>
                </button>
              )}
              {isActiveModified && onRevertLibFile && (
                <button
                  type="button"
                  onClick={() => onRevertLibFile(activeFile.path)}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Revert</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                <span>File</span>
              </button>
            </div>
          </div>
          {onEditLibFile ? (
            <CodeEditor
              value={activeFile.content}
              onChange={(next) => onEditLibFile(activeFile.path, next)}
              lang={activeLang}
              variant="dark"
              intellisense={activeLang === 'cpp'}
              intellisenseSymbols={intellisenseSymbols}
              ariaLabel={`Edit ${activeFile.path}`}
              heightClass="h-[380px]"
            />
          ) : (
            <CodeHighlight
              code={activeFile.content}
              lang={activeLang}
              className="h-[380px] p-3"
            />
          )}
        </section>
      </div>
    </div>
  );
}
