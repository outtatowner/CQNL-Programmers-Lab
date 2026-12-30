import { formatValue, toHex } from '../engine/lisp';
import { ConsHeapGraph } from './ConsHeapGraph';
import type { AssembledProgram, VMState } from '../engine/types';

interface MemoryViewProps {
  vm: VMState;
  program: AssembledProgram;
}

export function MemoryView({ vm, program }: MemoryViewProps) {
  const rootAddr = vm.regValues.R0.kind === 'pair' ? vm.regValues.R0.addr : null;
  const globalEntries = Object.entries(vm.globals);

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Memory & Cons-Cell Heap
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Live box-and-pointer graph of allocated pairs, frame stack slots, global bindings, and encoded program words.
          </p>
        </div>
        <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {vm.heap.length} cells · {vm.heap.length * 8} bytes · {vm.stack.length} stack slots · {program.instructions.length * 4}B code
        </div>
      </div>

      {/* Expanded Heap Diagram */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Box-and-Pointer Graph</h2>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3.5 bg-emerald-600" />
              cdr link
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3.5 bg-amber-600" />
              car link
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono text-slate-400">/</span>
              nil ()
            </span>
          </div>
        </div>
        <ConsHeapGraph heap={vm.heap} rootAddr={rootAddr} />
      </section>

      {/* Stack + Globals two-column split */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Stack Slots</h2>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              SP={vm.registers.SP} · FP={vm.registers.FP}
            </span>
          </div>
          {vm.stack.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">
              Stack is currently empty. Step through a recursive program like Factorial to observe frames.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17]/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-medium">Index</th>
                    <th className="px-4 py-2 font-medium">Kind</th>
                    <th className="px-4 py-2 text-right font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {vm.stack.map((val, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-2 text-slate-500 tabular-nums">[{idx}]</td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{val.kind}</td>
                      <td className="px-4 py-2 text-right font-medium text-slate-900 dark:text-slate-100">
                        {formatValue(val, vm.heap)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Global Environment</h2>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {globalEntries.length} {globalEntries.length === 1 ? 'binding' : 'bindings'}
            </span>
          </div>
          {globalEntries.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">
              No symbols bound yet. Define variables or functions with <span className="font-mono">define</span> or{' '}
              <span className="font-mono">:=</span>.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17]/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-medium">Symbol</th>
                    <th className="px-4 py-2 font-medium">Kind</th>
                    <th className="px-4 py-2 text-right font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {globalEntries.map(([name, val]) => (
                    <tr key={name} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-2 font-semibold text-emerald-700 dark:text-emerald-400">{name}</td>
                      <td className="px-4 py-2 text-slate-500">{val.kind}</td>
                      <td className="px-4 py-2 text-right text-slate-900 dark:text-slate-100">
                        {formatValue(val, vm.heap)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Program Memory Hex Dump */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Program Memory Hex Dump</h2>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {program.instructions.length} words (32-bit big-endian)
          </span>
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead className="sticky top-0 border-b border-slate-100 bg-slate-50 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
              <tr>
                <th className="px-4 py-2 font-medium">Address</th>
                <th className="px-4 py-2 font-medium">Bytes</th>
                <th className="px-4 py-2 font-medium">Instruction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {program.instructions.map((instr) => {
                const w = instr.word >>> 0;
                const bytes = [24, 16, 8, 0]
                  .map((shift) => ((w >>> shift) & 0xff).toString(16).toUpperCase().padStart(2, '0'))
                  .join(' ');
                return (
                  <tr key={instr.index} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-1.5 text-slate-400 tabular-nums">{toHex(instr.addr, 4)}</td>
                    <td className="px-4 py-1.5 text-slate-700 tabular-nums dark:text-slate-300">{bytes}</td>
                    <td className="px-4 py-1.5 text-slate-900 dark:text-slate-100">{instr.raw}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


