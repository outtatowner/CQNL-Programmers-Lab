import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FlipHorizontal,
  Grid3X3,
  Layers,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  QUADBIT_META,
  QUADBIT_PLANE_NAMES,
  QUADBIT_PRESETS,
  applyQuadbitTransform,
  computeLatticeMetrics,
  coord3To1,
  createQuadbitLattice,
  cycleCellAt1D,
  emitQuadbit5dArtifacts,
  fold2To1,
  formatCoordChain,
  unfold1To2,
  verifyLosslessBijection,
  type DimRank,
  type QuadbitLattice5D,
  type QuadbitPresetId,
  type QuadbitTransformOp,
} from '../engine/quadbit_5d';
import type { Esp32BoardConfig } from '../engine/esp32s3';
import { CodeHighlight, type CodeLang } from './CodeHighlight';

interface Quadbit5dIdePanelProps {
  config: Esp32BoardConfig;
  appSeed: string;
  lattice: QuadbitLattice5D;
  onChangeLattice: (next: QuadbitLattice5D) => void;
  onSendToCode: (code: string, mode: 'lisp' | 'asm') => void;
}

const RANK_STEPS: ReadonlyArray<{
  rank: DimRank;
  title: string;
  shape: string;
  formula: string;
}> = [
  { rank: 5, title: '5D Intent', shape: '4×2×2×2×2', formula: '(d0:Plane, d1:Qt, d2:Lisp, d3:ASM, d4:6NF)' },
  { rank: 4, title: '4D Epoch', shape: '4×2×2×4', formula: '(t=d0, u=d1, v=d2, w=(d3<<1)|d4)' },
  { rank: 3, title: '3D Cube', shape: '4×4×4', formula: '(x=(u<<1)|d3, y=(v<<1)|d4, z=t)' },
  { rank: 2, title: '2D Plane', shape: '8×8 fb0', formula: '(row=((z>>1)<<2)|y, col=((z&1)<<2)|x)' },
  { rank: 1, title: '1D Wire', shape: '64×2b (16B)', formula: 'i = morton_interleave(row, col) ∈ [0..63]' },
];

const CELL_BG: ReadonlyArray<string> = [
  'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  'bg-sky-500/20 text-sky-900 ring-1 ring-inset ring-sky-500/40 dark:bg-sky-500/25 dark:text-sky-200',
  'bg-amber-400/25 text-amber-900 ring-1 ring-inset ring-amber-500/40 dark:bg-amber-500/25 dark:text-amber-200',
  'bg-emerald-500/25 text-emerald-950 ring-1 ring-inset ring-emerald-500/50 dark:bg-emerald-500/30 dark:text-emerald-100',
];

function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Quadbit5dIdePanel({
  config,
  appSeed,
  lattice,
  onChangeLattice,
  onSendToCode,
}: Quadbit5dIdePanelProps) {
  const [activeRank, setActiveRank] = useState<DimRank>(5);
  const [selected1D, setSelected1D] = useState<number>(0);
  const [emitTab, setEmitTab] = useState<'cpp' | 'lisp' | 'asm'>('cpp');
  const [preset, setPreset] = useState<QuadbitPresetId>('app_live');
  const [copied, setCopied] = useState(false);
  const [bijectionReport, setBijectionReport] = useState<{
    passed: boolean;
    checkedCells: number;
    checkedBits: number;
  } | null>(null);

  const metrics = useMemo(() => computeLatticeMetrics(lattice), [lattice]);
  const selectedChain = useMemo(() => formatCoordChain(selected1D), [selected1D]);
  const emitted = useMemo(() => emitQuadbit5dArtifacts(lattice, config), [lattice, config]);

  const activeEmitCode =
    emitTab === 'cpp' ? emitted.cppHeader : emitTab === 'lisp' ? emitted.lisp : emitted.asm;
  const activeEmitLang: CodeLang = emitTab === 'cpp' ? 'cpp' : emitTab === 'lisp' ? 'lisp' : 'asm';
  const activeEmitFilename =
    emitTab === 'cpp'
      ? 'esp32_cqnl_quadbit5d.hpp'
      : emitTab === 'lisp'
        ? 'quadbit_5d.lisp'
        : 'quadbit_5d.asm';

  const handlePreset = (nextPreset: QuadbitPresetId) => {
    setPreset(nextPreset);
    onChangeLattice(createQuadbitLattice(nextPreset, appSeed, 0));
    setBijectionReport(null);
  };

  const handleTransform = (op: QuadbitTransformOp) => {
    onChangeLattice(applyQuadbitTransform(lattice, op));
    setBijectionReport(null);
  };

  const handleVerifyBijection = () => {
    const res = verifyLosslessBijection(lattice);
    setBijectionReport({
      passed: res.passed,
      checkedCells: res.checkedCells,
      checkedBits: res.checkedBits,
    });
  };

  const handleCopyEmit = async () => {
    try {
      await navigator.clipboard.writeText(activeEmitCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard may be restricted inside iframe
    }
  };

  // Precompute isometric points for the 4x4x4 3D voxel lattice
  const isoVoxels = useMemo(() => {
    const out: Array<{
      i1: number;
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      val: number;
      depth: number;
    }> = [];
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const i1 = coord3To1({
            x: x as 0 | 1 | 2 | 3,
            y: y as 0 | 1 | 2 | 3,
            z: z as 0 | 1 | 2 | 3,
          });
          const sx = 148 + (x - y) * 23;
          const sy = 158 + (x + y) * 11.5 - z * 28;
          out.push({
            i1,
            x,
            y,
            z,
            sx,
            sy,
            val: lattice.cells1d[i1] ?? 0,
            depth: z * 16 + x + y,
          });
        }
      }
    }
    return out.sort((a, b) => a.depth - b.depth);
  }, [lattice.cells1d]);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Top Paradigm Header Strip */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex items-center gap-1.5">
            <Layers className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <h1 className="font-mono text-xs font-semibold text-slate-900 sm:text-[13px] dark:text-slate-100">
              5D → 1D Quadbit Paradigm IDE
            </h1>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            64 cells · 128 bits · epoch {lattice.epoch} · {metrics.merkle64.slice(0, 14)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Quadbit lattice preset"
            value={preset}
            onChange={(e) => handlePreset(e.target.value as QuadbitPresetId)}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {QUADBIT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setPreset('app_live');
              onChangeLattice(createQuadbitLattice('app_live', appSeed, lattice.epoch + 1));
            }}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Sync App</span>
          </button>
          <button
            type="button"
            onClick={handleVerifyBijection}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Verify 5D↔1D</span>
          </button>
        </div>
      </section>

      {/* Dimensional Fold Pipeline Stepper: 5D -> 4D -> 3D -> 2D -> 1D */}
      <section className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-5">
        {RANK_STEPS.map((step) => {
          const active = activeRank === step.rank;
          return (
            <button
              key={step.rank}
              type="button"
              onClick={() => setActiveRank(step.rank)}
              className={`flex min-w-0 flex-col items-start overflow-hidden rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                active
                  ? 'border-sky-600 bg-sky-50 text-sky-950 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0F141F] dark:text-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex w-full min-w-0 items-center justify-between gap-1 font-mono text-[11px] font-semibold">
                <span className="truncate">{step.title}</span>
                <span className="shrink-0 text-[10px] font-normal text-slate-500 tabular-nums dark:text-slate-400">
                  {step.shape}
                </span>
              </div>
              <span
                title={step.formula}
                className="mt-0.5 w-full truncate font-mono text-[10px] text-slate-500 dark:text-slate-400"
              >
                {step.formula}
              </span>
            </button>
          );
        })}
      </section>

      {bijectionReport && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-50 px-3 py-1.5 font-mono text-[11px] text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Bijection {bijectionReport.passed ? 'EXACT PASS' : 'MISMATCH'}: {bijectionReport.checkedCells}/64 cells ·{' '}
            {bijectionReport.checkedBits}/128 bits preserved across 5D → 4D → 3D → 2D → 1D → 5D.
          </span>
        </div>
      )}

      {/* Selected Cell Coordinate Chain & Quadbit Algebra Toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="font-mono text-[10.5px] text-slate-700 tabular-nums dark:text-slate-200">
          {selectedChain.label} · val={QUADBIT_META[lattice.cells1d[selected1D] ?? 0].bits} ({QUADBIT_META[lattice.cells1d[selected1D] ?? 0].name})
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {[
            { op: 'invert' as const, label: 'Invert', icon: Sparkles },
            { op: 'taut_seal' as const, label: 'Seal T*', icon: ShieldCheck },
            { op: 'rotate_left' as const, label: 'Rot L', icon: RotateCcw },
            { op: 'rotate_right' as const, label: 'Rot R', icon: RotateCw },
            { op: 'mirror_x' as const, label: 'Mirror X', icon: FlipHorizontal },
            { op: 'consensus_fold' as const, label: 'Consensus', icon: Grid3X3 },
            { op: 'clear' as const, label: 'Clear', icon: Trash2 },
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.op}
                type="button"
                onClick={() => handleTransform(btn.op)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Icon className="h-3 w-3" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Spatial Split: 5D/4D/3D Projection + Interactive 2D 8x8 Quadbit Plane */}
      <div className="grid min-w-0 gap-1.5 lg:grid-cols-2">
        {/* Left: 5D Planes / 4D Epochs / 3D 4x4x4 Cube */}
        <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
            <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              {activeRank >= 4 ? `${activeRank}D Hyper-Slices (CQNL / EBBE / 4dOS / EPOC)` : '3D Holon Cube (4×4×4 Voxels)'}
            </h2>
            <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
              z={selectedChain.c3.z} · {QUADBIT_PLANE_NAMES[selectedChain.c5.d0]}
            </span>
          </div>

          {activeRank >= 4 ? (
            <div className="grid grid-cols-2 gap-2">
              {([0, 1, 2, 3] as const).map((planeIdx) => (
                <div
                  key={planeIdx}
                  className={`rounded border p-2 ${
                    selectedChain.c5.d0 === planeIdx
                      ? 'border-sky-500 bg-sky-50/40 dark:border-sky-400 dark:bg-sky-500/10'
                      : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-[#0B0F17]'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {activeRank === 5 ? `d0=${planeIdx}` : `t=${planeIdx}`} · {QUADBIT_PLANE_NAMES[planeIdx]}
                    </span>
                    <span className="text-slate-500 tabular-nums dark:text-slate-400">
                      E={metrics.planeEnergies[planeIdx]}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {([0, 1, 2, 3] as const).map((y) =>
                      ([0, 1, 2, 3] as const).map((x) => {
                        const i1 = coord3To1({ x, y, z: planeIdx });
                        const val = lattice.cells1d[i1] ?? 0;
                        const isSel = i1 === selected1D;
                        return (
                          <button
                            key={`${x}-${y}`}
                            type="button"
                            onClick={() => {
                              setSelected1D(i1);
                              onChangeLattice(cycleCellAt1D(lattice, i1));
                            }}
                            title={`1D[${i1}] ${QUADBIT_META[val].name}`}
                            className={`flex h-7 items-center justify-center rounded font-mono text-[10px] font-semibold transition-transform hover:scale-105 ${CELL_BG[val]} ${
                              isSel ? 'outline-2 outline-offset-1 outline-slate-900 dark:outline-white' : ''
                            }`}
                          >
                            {QUADBIT_META[val].bits}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
              <svg viewBox="58 58 180 182" className="h-[260px] w-full max-w-[300px]" role="img" aria-label="3D 4x4x4 quadbit cube">
                {isoVoxels.map((v) => {
                  const meta = QUADBIT_META[v.val];
                  const isSel = v.i1 === selected1D;
                  const fill = meta.hex;
                  const opacity = v.val === 0 ? 0.2 : 0.45 + v.val * 0.18;
                  return (
                    <g
                      key={v.i1}
                      onClick={() => {
                        setSelected1D(v.i1);
                        onChangeLattice(cycleCellAt1D(lattice, v.i1));
                      }}
                      className="cursor-pointer"
                    >
                      <polygon
                        points={`${v.sx},${v.sy - 8} ${v.sx + 13},${v.sy} ${v.sx},${v.sy + 8} ${v.sx - 13},${v.sy}`}
                        fill={fill}
                        fillOpacity={opacity}
                        className={isSel ? 'stroke-slate-900 dark:stroke-white' : 'stroke-white dark:stroke-slate-900'}
                        strokeWidth={isSel ? 2.2 : 0.9}
                      />
                    </g>
                  );
                })}
              </svg>
              <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                Click any voxel to cycle 00→01→10→11 · z=0..3
              </span>
            </div>
          )}
        </section>

        {/* Right: Interactive 2D 8x8 Quadbit Plane (/dev/fb0 quadrants) */}
        <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
            <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              2D Raster Plane (8×8 /dev/fb0 · Click to Paint)
            </h2>
            <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
              density {metrics.bitDensityPct}% · taut {metrics.tautologyPct}%
            </span>
          </div>

          <div className="grid grid-cols-8 gap-1">
            {Array.from({ length: 8 }, (_, row) =>
              Array.from({ length: 8 }, (_, col) => {
                const i1 = fold2To1({ row, col });
                const val = lattice.cells1d[i1] ?? 0;
                const isSel = i1 === selected1D;
                const seamBottom = row === 3 ? 'mb-1' : '';
                const seamRight = col === 3 ? 'mr-1' : '';
                return (
                  <button
                    key={`${row}-${col}`}
                    type="button"
                    onClick={() => {
                      setSelected1D(i1);
                      onChangeLattice(cycleCellAt1D(lattice, i1));
                    }}
                    title={`2D(${row},${col}) → 1D[${i1}] · ${QUADBIT_META[val].name}`}
                    className={`flex h-7 items-center justify-center rounded font-mono text-[10px] font-semibold transition-transform hover:scale-105 ${CELL_BG[val]} ${seamBottom} ${seamRight} ${
                      isSel ? 'outline-2 outline-offset-1 outline-slate-900 dark:outline-white' : ''
                    }`}
                  >
                    {QUADBIT_META[val].short}
                  </button>
                );
              })
            )}
          </div>

          {/* Quadbit Legend & Polarity Counts */}
          <div className="mt-auto grid grid-cols-4 gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
            {QUADBIT_META.map((q) => (
              <div key={q.bits} className="rounded border border-slate-100 bg-slate-50/70 px-2 py-1 font-mono text-[10px] dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-100">
                  <span>{q.bits}</span>
                  <span className="tabular-nums">{metrics.counts[q.val]}</span>
                </div>
                <div className="truncate text-[9.5px] text-slate-500 dark:text-slate-400">{q.name}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 1D Morton Serial Quadbit Wire Stream (4 x uint32_t = 128 bits) */}
      <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
          <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            1D Morton Wire Stream (64 quadbits = 4 × uint32_t = 16 B)
          </h2>
          <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
            {metrics.wordsHex.join(' · ')}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
          {([0, 1, 2, 3] as const).map((wIdx) => (
            <div key={wIdx} className="rounded border border-slate-200 bg-slate-50/60 p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                <span>W{wIdx} [{wIdx * 16}..{wIdx * 16 + 15}]</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">{metrics.wordsHex[wIdx]}</span>
              </div>
              <div className="grid grid-cols-8 gap-0.5">
                {Array.from({ length: 16 }, (_, off) => {
                  const i1 = wIdx * 16 + off;
                  const val = lattice.cells1d[i1] ?? 0;
                  const c2 = unfold1To2(i1);
                  const isSel = i1 === selected1D;
                  return (
                    <button
                      key={i1}
                      type="button"
                      onClick={() => {
                        setSelected1D(i1);
                        onChangeLattice(cycleCellAt1D(lattice, i1));
                      }}
                      title={`1D[${i1}] ← 2D(${c2.row},${c2.col}) · ${QUADBIT_META[val].bits}`}
                      className={`flex h-5 items-center justify-center rounded-[2px] font-mono text-[9.5px] font-semibold ${CELL_BG[val]} ${
                        isSel ? 'outline-2 outline-slate-900 dark:outline-white' : ''
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Lowered Code Artifact Panel (C++17 / Lisp / ASM) */}
      <section className="flex min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
          <div className="flex items-center gap-1 rounded bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                { id: 'cpp', label: 'esp32_cqnl_quadbit5d.hpp' },
                { id: 'lisp', label: 'quadbit_5d.lisp' },
                { id: 'asm', label: 'quadbit_5d.asm' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setEmitTab(t.id)}
                className={`rounded px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                  emitTab === t.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {emitTab !== 'cpp' && (
              <button
                type="button"
                onClick={() => onSendToCode(activeEmitCode, emitTab)}
                className="inline-flex items-center gap-1 rounded border border-sky-600/30 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-200"
              >
                <span>Open in Workbench</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyEmit}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadText(activeEmitCode, activeEmitFilename)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3 w-3" />
              <span>File</span>
            </button>
          </div>
        </div>
        <CodeHighlight code={activeEmitCode} lang={activeEmitLang} className="h-[260px] p-3" />
      </section>
    </div>
  );
}
