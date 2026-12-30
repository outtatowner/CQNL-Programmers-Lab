import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Layers,
  Play,
  Repeat,
  X,
} from 'lucide-react';
import { hex16, hex32 } from '../engine/cqnl';
import type { SelfContainer } from '../engine/manifold';
import {
  BAN3,
  FB0_CONCEPT_H,
  FB0_CONCEPT_W,
  GOLD_MODALS,
  MMIO_BASE,
  PATCH_GRID,
  QT_ROLE_ATOMS,
  WAVE_N,
  buildAspChain,
  getAtomById,
  type AspChainStage,
  type AtomKindId,
  type GoldModalSpec,
  type HolonQt6State,
  type QtLinkMode,
} from '../engine/qt_bridge';

interface QtInterposerDrawerProps {
  container: SelfContainer;
  qtState: HolonQt6State;
  linkMode: QtLinkMode;
  cycleDepth: number;
  onClose: () => void;
  onLinkModeChange: (mode: QtLinkMode) => void;
  onTick: () => void;
  onControlChange: (patch: {
    phaseDeltaQ16?: number;
    permeabilityQ16?: number;
    ban3Guard?: boolean;
    interposeEnabled?: boolean;
    activeAtom?: AtomKindId;
    activeModal?: GoldModalSpec['id'];
  }) => void;
  onStepWildcard: () => void;
  onProjectQuery: () => void;
  onRunLispInWorkbench: (lispSource: string) => void;
}

type DrawerTab = 'surface' | 'chain' | 'atoms';

const LINK_MODES: ReadonlyArray<{ id: QtLinkMode; short: string }> = [
  { id: 'QT6_MOCLESS_PARITY_C++17', short: 'parity' },
  { id: 'HEADER_ONLY_MOCLESS_C++17', short: 'mocless' },
  { id: 'SYSTEM_QT6', short: 'QT6' },
];

const CHAIN_STAGES: ReadonlyArray<{ id: AspChainStage; label: string }> = [
  { id: 'asp', label: 'ASP' },
  { id: 'c', label: 'C ABI' },
  { id: 'cpp', label: 'C++ Qt<T>' },
  { id: 'lisp', label: 'Lisp' },
];

function formatQ16(val: number): string {
  const f = val / 65536;
  return (f >= 0 ? '+' : '') + f.toFixed(3);
}

function railPercent(val: number): number {
  return Math.round((Math.min(BAN3, Math.abs(val)) / BAN3) * 100);
}

function buildSparklinePath(samples: number[], width: number, height: number): string {
  if (samples.length === 0) return '';
  const midY = height / 2;
  const amp = height * 0.42;
  const stepX = width / Math.max(1, samples.length - 1);
  return samples
    .map((v, i) => {
      const norm = Math.max(-1, Math.min(1, v / BAN3));
      const x = (i * stepX).toFixed(1);
      const y = (midY - norm * amp).toFixed(1);
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ');
}

export function QtInterposerDrawer({
  container,
  qtState,
  linkMode,
  cycleDepth,
  onClose,
  onLinkModeChange,
  onTick,
  onControlChange,
  onStepWildcard,
  onProjectQuery,
  onRunLispInWorkbench,
}: QtInterposerDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('surface');
  const [chainStage, setChainStage] = useState<AspChainStage>('cpp');
  const [selectedPatch, setSelectedPatch] = useState<number>(0);
  const [copied, setCopied] = useState(false);
  const fbCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const chainSources = useMemo(
    () => buildAspChain(container, qtState, linkMode),
    [container, qtState, linkMode]
  );

  const activeCode = chainSources[chainStage];
  const currentPatch = qtState.fb0Patches[selectedPatch] ?? qtState.fb0Patches[0];
  const activeAtomInfo = getAtomById(qtState.activeAtom);
  const wavePath = useMemo(
    () => buildSparklinePath(qtState.wavePure, 320, 56),
    [qtState.wavePure]
  );

  useEffect(() => {
    const canvas = fbCanvasRef.current;
    if (!canvas || tab !== 'surface') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 192;
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
    }

    const cell = size / PATCH_GRID;
    ctx.fillStyle = '#05070E';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < qtState.fb0Patches.length; i += 1) {
      const p = qtState.fb0Patches[i];
      const x = p.gx * cell;
      const y = p.gy * cell;
      ctx.fillStyle = `rgb(${p.r}, ${p.g}, ${p.b})`;
      ctx.fillRect(x, y, cell, cell);

      // Subtle hairline separation between 8x8 patches
      ctx.strokeStyle = 'rgba(5, 7, 14, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);

      if (i === selectedPatch) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 1, y + 1, cell - 2, cell - 2);
      }
    }
  }, [qtState.fb0Patches, selectedPatch, tab]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be restricted in sandboxed iframes
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const gx = Math.max(
      0,
      Math.min(PATCH_GRID - 1, Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * PATCH_GRID))
    );
    const gy = Math.max(
      0,
      Math.min(PATCH_GRID - 1, Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * PATCH_GRID))
    );
    setSelectedPatch(gy * PATCH_GRID + gx);
  };

  const railsList: ReadonlyArray<{ label: string; value: number; color: string }> = [
    { label: 'a0', value: qtState.rails.a0, color: 'bg-sky-400' },
    { label: 'a1', value: qtState.rails.a1, color: 'bg-cyan-300' },
    { label: 'aU', value: qtState.rails.aU, color: 'bg-violet-400' },
    { label: 'aX', value: qtState.rails.aX, color: 'bg-indigo-300' },
  ];

  return (
    <aside
      aria-label="Qt<T> /dev/fb0 UI transposer and interposer"
      className="absolute inset-y-0 right-0 z-30 flex w-full flex-col border-l border-white/15 bg-[#070B14]/94 backdrop-blur-xl sm:w-[490px]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-mono text-sm font-semibold text-white">
            Qt&lt;T&gt; · /dev/fb0 Transposer
          </h2>
          <p className="mt-0.5 break-words [overflow-wrap:anywhere] font-mono text-[11px] text-slate-400 tabular-nums">
            HQ6T {hex32(qtState.magic)} · {hex16(qtState.tag)} · e={qtState.epoch} ·{' '}
            {hex32(qtState.collapseSeal)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Qt<T> UI drawer"
          className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab selector + moc-less link mode */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2">
        <div role="tablist" aria-label="Qt<T> interposer sections" className="flex items-center gap-1">
          {(
            [
              { id: 'surface', label: 'UI Surface' },
              { id: 'chain', label: 'ASP→C→C++' },
              { id: 'atoms', label: 'Atoms' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              role="tab"
              type="button"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                tab === item.id
                  ? 'bg-sky-400/20 text-sky-100'
                  : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {LINK_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onLinkModeChange(m.id)}
              className={`whitespace-nowrap shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                linkMode === m.id
                  ? 'border-sky-400/45 bg-sky-400/15 text-sky-200'
                  : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.short}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
        {tab === 'surface' && (
          <div className="space-y-4">
            {/* 8x8 /dev/fb0 live patch surface + Quadbit rails */}
            <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start">
              <div className="shrink-0 self-center sm:self-start">
                <canvas
                  ref={fbCanvasRef}
                  onClick={handleCanvasClick}
                  aria-label="8x8 /dev/fb0 patch grid transposed from self[] container"
                  className="block h-[168px] w-[168px] cursor-pointer rounded border border-white/15 bg-[#05070E]"
                />
                <p className="mt-1.5 text-center font-mono text-[10px] text-slate-400 tabular-nums sm:text-left">
                  fb0 {FB0_CONCEPT_W}×{FB0_CONCEPT_H} · {PATCH_GRID}×{PATCH_GRID} ({WAVE_N})
                </p>
              </div>

              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-slate-300">
                    Patch #{currentPatch.index}{' '}
                    <span className="text-slate-500">
                      ({currentPatch.gx},{currentPatch.gy})
                    </span>
                  </span>
                  <span className="text-sky-200 tabular-nums">
                    self[{currentPatch.slotIndex}]
                  </span>
                </div>

                <div className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-2 font-mono text-[11px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">E(Q16)</span>
                    <span className="text-slate-100">{formatQ16(currentPatch.energyQ16)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-slate-400">RGB</span>
                    <span className="inline-flex items-center gap-1.5 text-slate-200">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-sm border border-white/25"
                        style={{
                          backgroundColor: `rgb(${currentPatch.r}, ${currentPatch.g}, ${currentPatch.b})`,
                        }}
                      />
                      {currentPatch.r},{currentPatch.g},{currentPatch.b}
                    </span>
                  </div>
                </div>

                {/* Quadbit rails */}
                <div className="space-y-1.5">
                  {railsList.map((r) => (
                    <div key={r.label} className="flex items-center gap-2 font-mono text-[10px] tabular-nums">
                      <span className="w-5 shrink-0 text-slate-400">{r.label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full ${r.color} transition-[width] duration-150`}
                          style={{ width: `${railPercent(r.value)}%` }}
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right text-slate-300">
                        {formatQ16(r.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Standing wave sparkline */}
            <div className="rounded border border-white/10 bg-[#05070E]/70 px-3 py-2">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-400 tabular-nums">
                <span>ψ- = ban3(bwd - (fwd &gt;&gt; 1))</span>
                <span>{WAVE_N} samples</span>
              </div>
              <svg
                viewBox="0 0 320 56"
                className="h-14 w-full overflow-visible"
                role="img"
                aria-label="Standing-wave psi- waveform"
              >
                <line
                  x1="0"
                  y1="28"
                  x2="320"
                  y2="28"
                  stroke="rgba(148,163,184,0.22)"
                  strokeDasharray="3 3"
                />
                <path
                  d={wavePath}
                  fill="none"
                  stroke="rgba(56,189,248,0.88)"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* QSlider & QCheckBox parity controls */}
            <div className="space-y-3 rounded border border-white/10 bg-white/[0.025] p-3">
              <div>
                <div className="mb-1 flex items-center justify-between font-mono text-[11px] tabular-nums">
                  <label htmlFor="qt-phase-slider" className="text-slate-300">
                    Phase Δ
                  </label>
                  <span className="text-sky-200">{formatQ16(qtState.phaseDeltaQ16)}</span>
                </div>
                <input
                  id="qt-phase-slider"
                  type="range"
                  min={-BAN3}
                  max={BAN3}
                  step={512}
                  value={qtState.phaseDeltaQ16}
                  onChange={(e) => onControlChange({ phaseDeltaQ16: Number(e.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-sky-400"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between font-mono text-[11px] tabular-nums">
                  <label htmlFor="qt-perm-slider" className="text-slate-300">
                    Permeability
                  </label>
                  <span className="text-sky-200">
                    {Math.round((qtState.permeabilityQ16 / BAN3) * 100)}%
                  </span>
                </div>
                <input
                  id="qt-perm-slider"
                  type="range"
                  min={0}
                  max={BAN3}
                  step={512}
                  value={qtState.permeabilityQ16}
                  onChange={(e) => onControlChange({ permeabilityQ16: Number(e.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-violet-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5 font-mono text-[11px] text-slate-300">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={qtState.ban3Guard}
                    onChange={(e) => onControlChange({ ban3Guard: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-white/25 bg-slate-900 accent-sky-400"
                  />
                  <span>BAN3 Guard (±0x7000)</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={qtState.interposeEnabled}
                    onChange={(e) => onControlChange({ interposeEnabled: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-white/25 bg-slate-900 accent-violet-400"
                  />
                  <span>Interpose fb0</span>
                </label>
              </div>
            </div>

            {/* QPushButton actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onTick}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-white px-3 py-1.5 font-mono text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-100"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Tick Holon</span>
              </button>

              <button
                type="button"
                onClick={onStepWildcard}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-sky-400/35 bg-sky-400/15 px-3 py-1.5 font-mono text-xs font-medium text-sky-100 transition-colors hover:bg-sky-400/25"
              >
                <Repeat className="h-3.5 w-3.5" />
                <span>*→self→*{cycleDepth > 0 ? ` #${cycleDepth}` : ''}</span>
              </button>

              <button
                type="button"
                onClick={onProjectQuery}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-xs text-slate-200 transition-colors hover:bg-white/12"
              >
                <span>Project ()</span>
              </button>
            </div>
          </div>
        )}

        {tab === 'chain' && (
          <div className="flex h-full flex-col gap-3">
            <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-slate-300">
              <span className="text-sky-300">(.</span> ASP{' '}
              <span className="text-sky-300">(.</span> C{' '}
              <span className="text-sky-300">(.</span> C++{' '}
              <span className="text-sky-300">())))</span>
              <span className="mt-1 block text-[10px] text-slate-400">
                Header-only moc-less parity ({linkMode}); HolonMesh backs onto{' '}
                <code className="text-slate-200">hwa</code> rather than{' '}
                <code className="text-slate-200">slots</code>.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {CHAIN_STAGES.map((stage) => (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setChainStage(stage.id)}
                  className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                    chainStage === stage.id
                      ? 'border-sky-400/50 bg-sky-400/20 text-sky-100'
                      : 'border-white/12 bg-white/[0.03] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {stage.label}
                </button>
              ))}
            </div>

            <pre className="min-h-[260px] flex-1 overflow-auto rounded border border-white/12 bg-[#05070E] p-3 font-mono text-[11px] leading-relaxed text-slate-200 select-text">
              {activeCode}
            </pre>
          </div>
        )}

        {tab === 'atoms' && (
          <div className="space-y-4">
            <section>
              <h3 className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Layers className="h-3.5 w-3.5 text-sky-300" />
                <span>GOLD Modals (collapse_stable seal)</span>
              </h3>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {GOLD_MODALS.map((m) => {
                  const selected = qtState.activeModal === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onControlChange({ activeModal: m.id })}
                      className={`rounded border px-2.5 py-2 text-left font-mono transition-colors ${
                        selected
                          ? 'border-sky-400/50 bg-sky-400/15 text-white'
                          : 'border-white/10 bg-white/[0.025] text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold">{m.id}</div>
                      <div className="mt-0.5 break-words [overflow-wrap:anywhere] text-[10px] text-slate-400">
                        {m.binding}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  NativeQt6Runtime Role Atoms
                </h3>
                <span className="font-mono text-[10px] text-sky-300">
                  {activeAtomInfo.cppName}
                </span>
              </div>
              <div className="space-y-1.5">
                {QT_ROLE_ATOMS.map((atom) => {
                  const active = qtState.activeAtom === atom.id;
                  return (
                    <button
                      key={atom.id}
                      type="button"
                      onClick={() => onControlChange({ activeAtom: atom.id })}
                      className={`flex w-full items-start justify-between gap-3 rounded border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-sky-400/45 bg-sky-400/12'
                          : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-semibold text-slate-100">
                          {atom.cppName}
                          {atom.inherits.length > 0 && (
                            <span className="ml-1.5 font-normal text-sky-300/90">
                              : {atom.inherits.join(' + ')}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 break-words [overflow-wrap:anywhere] text-[11px] text-slate-400">
                          {atom.role}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {atom.widgetParity}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Footer action bar / QStatusBar parity */}
      <div className="border-t border-white/10 bg-[#05070E]/75 px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {tab === 'chain' && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-xs text-slate-200 transition-colors hover:bg-white/12"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
              MMIO {hex32(MMIO_BASE)} · e={qtState.epoch}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onRunLispInWorkbench(chainSources.lisp)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-100"
          >
            <span>Run Lisp in Workbench</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}


