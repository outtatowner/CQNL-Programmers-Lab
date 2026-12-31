import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Copy,
  GitBranch,
  PlayCircle,
  RefreshCw,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  LEGACY_CPP_SAMPLES,
  reverseEngineerCppToStudio5d,
  type ReverseEngineeredResult,
} from '../engine/cpp_reverse_engineer';
import type { Esp32BoardConfig } from '../engine/esp32s3';
import type { HwaConsStore } from '../engine/hwa_cons';
import {
  buildHwaMc5dArray,
  emitMc5dSelfHeader,
  MC5D_CANONICAL_DEFS,
  parseMc5dSelfToWorld,
  verifySelfFixedPoint,
} from '../engine/mc5d_self';
import type { QuadbitLattice5D } from '../engine/quadbit_5d';
import {
  emitVoxelWorldHeader,
  exportEpochToQuadbitLattice,
  type VoxelWorld,
} from '../engine/voxel_world';
import { CodeEditor } from './CodeEditor';
import { StudioCodePane } from './StudioCodePane';

export type StudioCodeSubTab = 'lisp' | 'asm' | '6nf' | 'mc5d' | 'cpp' | 'hwa';

export interface StudioMc5dCodeDeckProps {
  subTab: StudioCodeSubTab;
  onChangeSubTab: (tab: StudioCodeSubTab) => void;
  world: VoxelWorld;
  config: Esp32BoardConfig;
  hwaStore?: HwaConsStore;
  activeT: 0 | 1 | 2 | 3;
  theme: 'light' | 'dark';
  lispCode: string;
  json6nfPreview: string;
  compiledAsm: string;
  vmStatusText: string;
  vmHasError: boolean;
  onChangeLispCode: (next: string) => void;
  onChangeWorld: (next: VoxelWorld) => void;
  onSelectEpoch: (t: 0 | 1 | 2 | 3) => void;
  onRunNow: () => void;
  onAiSuggest: () => void;
  onInsertAtom: (jsonSnippet: string) => void;
  onSyncToQuadbit?: (nextLattice: QuadbitLattice5D) => void;
  onCommitHwaHolon?: (input: { tag: string; layer: string; payload: string }) => void;
  onReverseEngineerCpp?: (filePath: string, source: string) => ReverseEngineeredResult;
  intellisenseSymbols?: string[];
  dense?: boolean;
}

/**
 * Unified full-height Code deck bringing all Voxel 5D code-level capabilities
 * (homoiconic Voxel 5D Lisp rebuild, *->self->* fixed-point proof, C++17 headers,
 * Quadbit sync, and HWA[] cons-chain commits) directly into Studio 5D.
 */
export function StudioMc5dCodeDeck({
  subTab,
  onChangeSubTab,
  world,
  config,
  hwaStore,
  activeT,
  theme,
  lispCode,
  json6nfPreview,
  compiledAsm,
  vmStatusText,
  vmHasError,
  onChangeLispCode,
  onChangeWorld,
  onSelectEpoch,
  onRunNow,
  onAiSuggest,
  onInsertAtom,
  onSyncToQuadbit,
  onCommitHwaHolon,
  onReverseEngineerCpp,
  intellisenseSymbols = [],
  dense = false,
}: StudioMc5dCodeDeckProps) {
  const [lispDraft, setLispDraft] = useState('');
  const [lispDirty, setLispDirty] = useState(false);
  const [parseFeedback, setParseFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [selfCycles, setSelfCycles] = useState(0);
  const [cppKind, setCppKind] = useState<'self' | 'voxel4d' | 'legacy'>('self');
  const [selectedLegacyId, setSelectedLegacyId] = useState<string>(LEGACY_CPP_SAMPLES[0].id);
  const [cppDrafts, setCppDrafts] = useState<Partial<Record<'self' | 'voxel4d' | 'legacy', string>>>({});
  const [cppSyncResult, setCppSyncResult] = useState<ReverseEngineeredResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [syncedMsg, setSyncedMsg] = useState(false);
  const [committedHwa, setCommittedHwa] = useState(false);

  const selfVerify = useMemo(() => verifySelfFixedPoint(world, config), [world, config]);
  const hwaSlots = useMemo(() => buildHwaMc5dArray(world, config, hwaStore), [world, config, hwaStore]);
  const selfCppHeader = useMemo(() => emitMc5dSelfHeader(world, config, hwaStore), [world, config, hwaStore]);
  const voxelCppHeader = useMemo(() => emitVoxelWorldHeader(world, config), [world, config]);
  const activeLegacySample = useMemo(
    () => LEGACY_CPP_SAMPLES.find((s) => s.id === selectedLegacyId) ?? LEGACY_CPP_SAMPLES[0],
    [selectedLegacyId]
  );

  const baseCppSource =
    cppKind === 'self'
      ? selfCppHeader
      : cppKind === 'voxel4d'
        ? voxelCppHeader
        : activeLegacySample.code;
  const activeCppPath =
    cppKind === 'self'
      ? 'include/mc5d_self.hpp'
      : cppKind === 'voxel4d'
        ? 'include/esp32_cqnl_voxel4d.hpp'
        : activeLegacySample.filename;
  const activeCppSource = cppDrafts[cppKind] ?? baseCppSource;
  const isCppDirty = cppDrafts[cppKind] !== undefined;

  useEffect(() => {
    if (!lispDirty) {
      setLispDraft(selfVerify.lispExpr);
    }
  }, [selfVerify.lispExpr, lispDirty]);

  const handleSyncCppToStudio = () => {
    const res = onReverseEngineerCpp
      ? onReverseEngineerCpp(activeCppPath, activeCppSource)
      : reverseEngineerCppToStudio5d(activeCppPath, activeCppSource, {
          profile: config.profile,
          fallbackAppName: world.name,
        });
    if (res.voxelWorld && !onReverseEngineerCpp) {
      onChangeWorld(res.voxelWorld);
    }
    setCppSyncResult(res);
  };

  const handleRebuildFromDraft = () => {
    const parsed = parseMc5dSelfToWorld(lispDraft, world.name);
    if (parsed.error) {
      setParseFeedback({ ok: false, msg: parsed.error });
      return;
    }
    onChangeWorld(parsed.world);
    setLispDirty(false);
    setParseFeedback({ ok: true, msg: `Rebuilt ${parsed.parsedCells} voxels` });
  };

  const handleRunSelfLoop = () => {
    const next = verifySelfFixedPoint(world, config);
    setSelfCycles((c) => c + 1);
    setParseFeedback({
      ok: next.fixedPointOk,
      msg: next.fixedPointOk ? `*→self→* OK (${next.sourceMerkle})` : 'Fixed-point DIFF',
    });
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1200);
    } catch {
      // Clipboard may be blocked in sandboxed iframe
    }
  };

  const handleSyncQuadbit = () => {
    if (!onSyncToQuadbit) return;
    onSyncToQuadbit(exportEpochToQuadbitLattice(world, activeT));
    setSyncedMsg(true);
    window.setTimeout(() => setSyncedMsg(false), 1400);
  };

  const handleCommitHwa = () => {
    if (!onCommitHwaHolon) return;
    onCommitHwaHolon({
      tag: `MC5D_T${activeT}`,
      layer: `t=${activeT}`,
      payload: `merkle=${selfVerify.sourceMerkle} ops=${selfVerify.asm.opCount}`,
    });
    setCommittedHwa(true);
    window.setTimeout(() => setCommittedHwa(false), 1200);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* Sub-tab Strip */}
      <div
        role="tablist"
        aria-label="Studio 5D code tools"
        className="flex shrink-0 flex-wrap items-center gap-0.5 rounded-md border border-slate-200/80 bg-slate-100/90 p-0.5 dark:border-slate-800 dark:bg-[#0B0F17]"
      >
        {(
          [
            { id: 'lisp', label: 'Lisp' },
            { id: 'asm', label: 'ASM' },
            { id: '6nf', label: '6NF' },
            { id: 'mc5d', label: 'MC5D' },
            { id: 'cpp', label: 'C++17' },
            { id: 'hwa', label: 'HWA[]' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            onClick={() => onChangeSubTab(t.id)}
            className={`flex-1 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
              subTab === t.id
                ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500/20 dark:text-sky-200'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Live Lisp / ASM / 6NF Editor (fills full height) */}
      {(subTab === 'lisp' || subTab === 'asm' || subTab === '6nf') && (
        <div className="min-h-0 flex-1">
          <StudioCodePane
            mode={subTab}
            code={subTab === '6nf' ? json6nfPreview : lispCode}
            compiledAsm={compiledAsm}
            theme={theme}
            vmStatusText={vmStatusText}
            vmHasError={vmHasError}
            onChangeMode={(m) => onChangeSubTab(m)}
            onChangeCode={(next) => {
              if (subTab === 'lisp') onChangeLispCode(next);
            }}
            onRunNow={onRunNow}
            onAiSuggest={onAiSuggest}
            onInsertAtom={onInsertAtom}
            hideModeSwitch
            dense={dense}
          />
        </div>
      )}

      {/* Voxel 5D Homoiconic Self-Source + *->self->* Fixed-Point Verifier */}
      {subTab === 'mc5d' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px]">
            <span className="truncate font-bold text-slate-800 dark:text-slate-100">
              {MC5D_CANONICAL_DEFS.minecraft5d}
            </span>
            <button
              type="button"
              onClick={handleRebuildFromDraft}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:text-slate-950"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Rebuild Voxels</span>
            </button>
          </div>

          <textarea
            aria-label="Voxel 5D homoiconic Lisp source"
            value={lispDraft}
            onChange={(e) => {
              setLispDraft(e.target.value);
              setLispDirty(true);
            }}
            spellCheck={false}
            className={`min-h-[180px] flex-1 resize-none rounded-md border border-slate-200 bg-white font-mono text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200 ${
              dense ? 'p-2 text-[10px] leading-[1.35]' : 'p-2 text-[10.5px] leading-relaxed'
            }`}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
            <span>
              {selfVerify.asm.targetMacro} · {selfVerify.asm.opCount} ops · {selfVerify.asm.byteSize}B
            </span>
            {parseFeedback && (
              <span
                className={
                  parseFeedback.ok
                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-semibold text-rose-600 dark:text-rose-400'
                }
              >
                {parseFeedback.msg}
              </span>
            )}
          </div>

          {/* *->self->* Fixed-Point Proof Strip */}
          <section className="rounded-md border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <span className="inline-flex min-w-0 items-center gap-1 truncate font-mono text-[10px] font-bold text-slate-800 dark:text-slate-100">
                <Repeat className="h-3 w-3 shrink-0 text-emerald-500" />
                <span className="truncate">{MC5D_CANONICAL_DEFS.selfLoop}</span>
              </span>
              <button
                type="button"
                onClick={handleRunSelfLoop}
                className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-700"
              >
                <PlayCircle className="h-3 w-3" />
                <span>Verify</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {selfVerify.stages.map((st, idx) => (
                <div key={st.id} className="flex items-center gap-0.5">
                  <div
                    className={`rounded border px-1.5 py-0.5 text-center font-mono ${
                      st.ok
                        ? 'border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200'
                        : 'border-rose-500/40 bg-rose-50 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200'
                    }`}
                  >
                    <div className="text-[9px] font-bold">{st.label}</div>
                    <div className="text-[8px] opacity-80">{st.detail}</div>
                  </div>
                  {idx < selfVerify.stages.length - 1 && (
                    <ArrowRight className="h-2.5 w-2.5 text-slate-400" />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-1 flex items-center justify-between font-mono text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
              <span>{selfVerify.fixedPointOk ? 'FIXED-POINT EQ' : 'DIFF'} · {selfVerify.sourceMerkle}</span>
              <span>cyc: {selfCycles}</span>
            </div>
          </section>
        </div>
      )}

      {/* Editable Bi-Directional C++17 Editor + Legacy C/C++ Reverse-Engineer */}
      {subTab === 'cpp' && (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-[#0B0F17]">
              {(
                [
                  { id: 'self', label: 'self.hpp' },
                  { id: 'voxel4d', label: 'voxel4d.hpp' },
                  { id: 'legacy', label: 'Legacy C++' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setCppKind(opt.id);
                    setCppSyncResult(null);
                  }}
                  className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                    cppKind === opt.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {isCppDirty && (
                <button
                  type="button"
                  onClick={() =>
                    setCppDrafts((prev) => {
                      const next = { ...prev };
                      delete next[cppKind];
                      return next;
                    })
                  }
                  title="Revert edits back to generated source"
                  className="inline-flex items-center gap-0.5 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Revert</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy(cppKind, activeCppSource)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                {copiedKey === cppKind ? (
                  <Check className="h-2.5 w-2.5 text-emerald-500" />
                ) : (
                  <Copy className="h-2.5 w-2.5" />
                )}
                <span>{copiedKey === cppKind ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {cppKind === 'legacy' && (
            <div className="flex items-center gap-1">
              <select
                aria-label="Choose legacy C/C++ sample"
                value={selectedLegacyId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedLegacyId(id);
                  setCppDrafts((prev) => {
                    const next = { ...prev };
                    delete next.legacy;
                    return next;
                  });
                  setCppSyncResult(null);
                }}
                className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                {LEGACY_CPP_SAMPLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.filename})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="min-h-[190px] flex-1 overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
            <CodeEditor
              value={activeCppSource}
              onChange={(next) =>
                setCppDrafts((prev) => ({
                  ...prev,
                  [cppKind]: next,
                }))
              }
              lang="cpp"
              variant="dark"
              intellisense
              intellisenseSymbols={intellisenseSymbols}
              ariaLabel={`Edit ${activeCppPath}`}
              heightClass="h-full min-h-[190px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSyncCppToStudio}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-emerald-600 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>Sync → Studio 5D</span>
            </button>
            {onSyncToQuadbit && (
              <button
                type="button"
                onClick={handleSyncQuadbit}
                className="inline-flex items-center justify-center gap-1 rounded border border-sky-500/40 bg-sky-50 px-2 py-1.5 font-mono text-[10px] font-semibold text-sky-900 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-200"
              >
                {syncedMsg ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                <span>{syncedMsg ? `t=${activeT} OK` : `5D→1D`}</span>
              </button>
            )}
          </div>

          {cppSyncResult && (
            <div className="max-h-[140px] shrink-0 overflow-y-auto rounded-md border border-emerald-500/30 bg-emerald-50/70 p-2 font-mono text-[9.5px] dark:border-emerald-500/30 dark:bg-emerald-950/30">
              <div className="mb-1 flex items-start justify-between gap-2">
                <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                  {cppSyncResult.summary}
                </span>
                <button
                  type="button"
                  aria-label="Dismiss migration findings"
                  onClick={() => setCppSyncResult(null)}
                  className="shrink-0 text-emerald-700 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              {cppSyncResult.findings.length > 0 && (
                <div className="flex flex-col gap-1">
                  {cppSyncResult.findings.slice(0, 6).map((f, idx) => (
                    <div
                      key={`${f.line}-${idx}`}
                      className="rounded border border-slate-200/80 bg-white/80 px-1.5 py-1 text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17]/90 dark:text-slate-300"
                    >
                      <div className="flex flex-wrap items-center gap-1 font-semibold">
                        <span className="text-slate-500">Ln {f.line}</span>
                        <span
                          className={
                            f.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : f.severity === 'refactor'
                                ? 'text-sky-600 dark:text-sky-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {f.severity}
                        </span>
                        <span className="text-rose-600 dark:text-rose-400">{f.oldPattern}</span>
                        <span className="text-slate-400">→</span>
                        <span className="text-emerald-700 dark:text-emerald-300">{f.newPattern}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Recursive HWA[] Cons-Chain Array */}
      {subTab === 'hwa' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
            <span className="inline-flex min-w-0 items-center gap-1 truncate font-bold text-slate-800 dark:text-slate-100">
              <GitBranch className="h-3.5 w-3.5 shrink-0 text-sky-500" />
              <span className="truncate">{MC5D_CANONICAL_DEFS.hwa}</span>
            </span>
            {onCommitHwaHolon && (
              <button
                type="button"
                onClick={handleCommitHwa}
                className="inline-flex shrink-0 items-center gap-1 rounded bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-700"
              >
                {committedHwa ? <Check className="h-3 w-3" /> : <GitBranch className="h-3 w-3" />}
                <span>{committedHwa ? 'Committed' : `Commit t=${activeT}`}</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1 font-mono text-[10px]">
            {hwaSlots.map((slot) => {
              const isSelected = slot.epochT !== null && slot.epochT === activeT;
              const isSelf = slot.epochT === null;
              return (
                <button
                  key={slot.slot}
                  type="button"
                  onClick={() => {
                    if (slot.epochT !== null) onSelectEpoch(slot.epochT);
                  }}
                  className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-left transition-colors ${
                    isSelf
                      ? 'border-emerald-500/35 bg-emerald-50/70 text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-200'
                      : isSelected
                        ? 'border-sky-500 bg-sky-50 text-sky-950 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200'
                  }`}
                >
                  <span className="truncate font-semibold">
                    {slot.slot} · {slot.label}
                    {slot.linkedCellTag && (
                      <span className="ml-1 font-normal text-slate-400">[{slot.linkedCellTag}]</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
                    {slot.blocks}v · {slot.beacons}T* · g:{slot.groundedPct}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
