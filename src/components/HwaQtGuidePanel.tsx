import { useMemo, useState } from 'react';
import { ArrowRight, Play } from 'lucide-react';
import { executeLabCode } from '../engine/lab';
import { hex16, hex32 } from '../engine/cqnl';
import {
  BAN3,
  FB0_CONCEPT_H,
  FB0_CONCEPT_W,
  MAGIC_4DOS,
  MAGIC_HQ6T,
  MMIO_BASE,
  PATCH_GRID,
  TAG_HOLON_QT6_T,
  WAVE_N,
} from '../engine/qt_bridge';
import { ConsHeapGraph } from './ConsHeapGraph';

interface HwaQtGuidePanelProps {
  onStartLesson09: () => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

type LayerId = 'asm' | 'qt' | 'lisp' | 'unit';

interface SpineLayer {
  id: LayerId;
  symbol: string;
  title: string;
  accessor: string;
  cellOffset: string;
  role: string;
  asmLower: string;
  cppBinding: string;
  invariant: string;
  accent: string;
  activeBorder: string;
}

const SPINE_LAYERS: ReadonlyArray<SpineLayer> = [
  {
    id: 'asm',
    symbol: 'asm',
    title: 'Register Substrate',
    accessor: '(car HWA)',
    cellOffset: 'Cell 0 · car',
    role: 'Lowest deterministic layer. Executes frozen register instructions over signed integers and Q16.16 fixed-point values without hidden float drift.',
    asmLower: 'LOADS R0, sym:"asm"\nCONS  R0, R0, R1',
    cppBinding: `MAGIC_4DOS = ${hex32(MAGIC_4DOS)} · MMIO ${hex32(MMIO_BASE)}`,
    invariant: 'STAS (0x00) .. BAN3 (0x0F) frozen opcode bijection',
    accent: 'text-sky-600 dark:text-sky-300',
    activeBorder: 'border-sky-500 bg-sky-50/70 dark:border-sky-400/70 dark:bg-sky-400/10',
  },
  {
    id: 'qt',
    symbol: 'Qt<T>',
    title: 'UI Transposer / Interposer',
    accessor: '(car (cdr HWA))',
    cellOffset: 'Cell 1 · cadr',
    role: 'Sits between ASM and Lisp so symbolic programs can project directly onto /dev/fb0 without running Qt moc. Changes trigger typed onChanged callbacks.',
    asmLower: 'LOADS R0, sym:"Qt<T>"\nCONS  R0, R0, R1',
    cppBinding: `HQ6T ${hex32(MAGIC_HQ6T)} · tag ${hex16(TAG_HOLON_QT6_T)} · HolonMesh.hwa`,
    invariant: `8×8 (${WAVE_N} patches) → ${FB0_CONCEPT_W}×${FB0_CONCEPT_H} · BAN3 ±${hex16(BAN3 & 0xffff)}`,
    accent: 'text-violet-600 dark:text-violet-300',
    activeBorder: 'border-violet-500 bg-violet-50/70 dark:border-violet-400/70 dark:bg-violet-400/10',
  },
  {
    id: 'lisp',
    symbol: 'lisp',
    title: 'Symbolic Evaluator',
    accessor: '(car (cdr (cdr HWA)))',
    cellOffset: 'Cell 2 · caddr',
    role: 'High-level homoiconic surface where code and data share the same cons cells. Programs inspect, rewrite, and emit their own HWA spine.',
    asmLower: 'LOADS R0, sym:"lisp"\nCONS  R0, R0, R1',
    cppBinding: '(. lisp Qt<T>) · (. ASP (. C (. C++ ())))',
    invariant: '3 linked cons cells allocated inside-out',
    accent: 'text-cyan-700 dark:text-cyan-300',
    activeBorder: 'border-cyan-500 bg-cyan-50/70 dark:border-cyan-400/70 dark:bg-cyan-400/10',
  },
  {
    id: 'unit',
    symbol: '()',
    title: 'Empty Terminator',
    accessor: '(cdr (cdr (cdr HWA)))',
    cellOffset: 'NIL · 0 cells',
    role: 'Stasis base value ending every proper list spine. Lowering () emits a single LOADN instruction with zero heap allocations.',
    asmLower: 'LOADN\nMOV   R1, R0',
    cppBinding: 'STAS (1 ≡ 1) identity base',
    invariant: '0 bytes allocated · closes the right-nested chain',
    accent: 'text-slate-600 dark:text-slate-300',
    activeBorder: 'border-slate-500 bg-slate-100/80 dark:border-slate-400/70 dark:bg-slate-400/10',
  },
];

const DEFAULT_HWA_PROGRAM = `; Interactive HWA := (. asm (. Qt<T> (. lisp ())))
HWA := (. asm (. Qt<T> (. lisp ())))

(emit HWA)
(emit (car HWA))
(emit (car (cdr HWA)))
(emit (car (cdr (cdr HWA))))
(emit (cdr (cdr (cdr HWA))))`;

export function HwaQtGuidePanel({
  onStartLesson09,
  onLoadInWorkbench,
}: HwaQtGuidePanelProps) {
  const [selectedLayer, setSelectedLayer] = useState<LayerId>('qt');
  const [rightView, setRightView] = useState<'heap' | 'asm'>('heap');
  const [includeFb0, setIncludeFb0] = useState(false);

  const source = useMemo(() => {
    if (!includeFb0) return DEFAULT_HWA_PROGRAM;
    return `; Coupling HWA with /dev/fb0 inside Qt<T>
surface := (. Qt<T> (. /dev/fb0 ()))
HWA := (. asm (. surface (. lisp ())))

(emit HWA)
(emit (car HWA))
(emit (car (cdr HWA)))
(emit (car (cdr (cdr HWA))))
(emit (cdr (cdr (cdr HWA))))`;
  }, [includeFb0]);

  const exec = useMemo(() => executeLabCode(source, 'lisp'), [source]);
  const layer = SPINE_LAYERS.find((l) => l.id === selectedLayer) ?? SPINE_LAYERS[1];

  return (
    <div className="space-y-5">
      {/* Intro & interactive spine diagram */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              How <code className="font-mono text-lg">HWA := (. asm (. Qt&lt;T&gt; (. lisp ())))</code> Works
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
              Click any node in the right-nested cons spine to trace how the register machine, the zero-moc{' '}
              <code className="font-mono text-xs text-slate-800 dark:text-slate-200">Qt&lt;T&gt;</code> interposer, and symbolic Lisp compose in memory.
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeFb0}
              onChange={(e) => setIncludeFb0(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-violet-600"
            />
            <span>Nest /dev/fb0 in Qt&lt;T&gt;</span>
          </label>
        </div>

        {/* 4-cell clickable cons spine */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {SPINE_LAYERS.map((node, idx) => {
            const active = node.id === selectedLayer;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedLayer(node.id)}
                className={`relative rounded-md border p-3.5 text-left transition-colors ${
                  active
                    ? node.activeBorder
                    : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17]/70 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{node.cellOffset}</span>
                  {idx < SPINE_LAYERS.length - 1 && (
                    <span className="text-slate-400 dark:text-slate-600">cdr →</span>
                  )}
                </div>
                <div className={`mt-1.5 font-mono text-lg font-semibold ${node.accent}`}>
                  {node.symbol}
                </div>
                <div className="mt-0.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {node.title}
                </div>
                <code className="mt-2 block font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {node.accessor}
                </code>
              </button>
            );
          })}
        </div>

        {/* Selected layer deep dive */}
        <div className="mt-4 grid gap-4 rounded-md border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-[#0B0F17]/80 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className={`font-semibold ${layer.accent}`}>{layer.symbol}</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-700 dark:text-slate-200">{layer.title}</span>
              <span className="text-slate-400">·</span>
              <code className="text-slate-500 dark:text-slate-400">{layer.accessor}</code>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {layer.role}
            </p>
            <p className="break-words [overflow-wrap:anywhere] font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Contract: {layer.cppBinding}
            </p>
            <p className="break-words [overflow-wrap:anywhere] font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Invariant: {layer.invariant}
            </p>
          </div>

          <div className="min-w-0">
            <div className="mb-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Compiled ASM emission
            </div>
            <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#05070E] dark:text-slate-200">
              {layer.asmLower}
            </pre>
          </div>
        </div>
      </section>

      {/* Live VM execution of HWA := (. asm (. Qt<T> (. lisp ()))) */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-200">
              Live VM Evaluation
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {exec.cycles} cycles · {exec.heapCells} heap cells · {PATCH_GRID}×{PATCH_GRID} fb0
            </span>
          </div>

          <pre className="overflow-x-auto border-b border-slate-200 bg-slate-50/70 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
            {source}
          </pre>

          <div className="space-y-2 p-4">
            <div className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Emitted Values (car / cadr / caddr / cdddr)
            </div>
            <ul className="space-y-1 font-mono text-xs">
              {exec.output.map((line, i) => (
                <li
                  key={`${i}-${line}`}
                  className="flex items-center justify-between gap-3 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]"
                >
                  <span className="text-slate-500 dark:text-slate-400">
                    {['HWA', 'car', 'cadr', 'caddr', 'cdddr'][i] ?? `out[${i}]`}
                  </span>
                  <span className="break-words [overflow-wrap:anywhere] font-semibold text-slate-900 dark:text-sky-200">
                    {line}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onStartLesson09}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Practice Lesson 09</span>
            </button>

            <button
              type="button"
              onClick={() => onLoadInWorkbench(source, 'lisp')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Open in Workbench</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        <section className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setRightView('heap')}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                  rightView === 'heap'
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-sky-200'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Cons Heap ({exec.heapCells})
              </button>
              <button
                type="button"
                onClick={() => setRightView('asm')}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                  rightView === 'asm'
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-sky-200'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Compiled ASM
              </button>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {includeFb0 ? 'Qt<T> ↦ /dev/fb0' : '3-cell spine'}
            </span>
          </div>

          <div className="min-h-[300px] flex-1 overflow-auto p-3">
            {rightView === 'heap' ? (
              <ConsHeapGraph heap={exec.heap} />
            ) : (
              <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
                {exec.asm}
              </pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}


