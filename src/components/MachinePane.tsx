import { useState } from 'react';
import { formatValue, toHex } from '../engine/lisp';
import { ConsHeapGraph } from './ConsHeapGraph';
import type { AssembledProgram, RegisterName, VMState } from '../engine/types';

interface MachinePaneProps {
  vm: VMState;
  program: AssembledProgram;
}

const REG_ORDER: RegisterName[] = ['R0', 'R1', 'R2', 'R3', 'SP', 'FP', 'HP', 'IP'];

export function MachinePane({ vm, program }: MachinePaneProps) {
  const [subTab, setSubTab] = useState<'stack' | 'heap' | 'hex'>('heap');

  const changedSet = new Set(vm.changedRegs);
  const rootAddr = vm.regValues.R0.kind === 'pair' ? vm.regValues.R0.addr : null;
  const globalEntries = Object.entries(vm.globals);

  return (
    <section className="flex min-h-[380px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F] lg:min-h-0">
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
        <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">Register Machine</h2>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
          {vm.cycles} cycles
        </span>
      </div>

      {/* Registers 2x4 grid */}
      <div className="grid grid-cols-2 gap-px border-b border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800">
        {REG_ORDER.map((reg) => {
          const isChanged = changedSet.has(reg);
          const isDataReg = reg === 'R0' || reg === 'R1' || reg === 'R2' || reg === 'R3';
          const symbolic = isDataReg ? formatValue(vm.regValues[reg], vm.heap) : String(vm.registers[reg]);
          const hexStr = reg === 'HP' ? toHex(vm.registers[reg], 4) : toHex(vm.registers[reg], 4);

          return (
            <div
              key={reg}
              className={`flex items-baseline justify-between gap-2 px-3 py-2 transition-colors ${
                isChanged
                  ? 'bg-amber-50 dark:bg-amber-950/35'
                  : 'bg-white dark:bg-[#0F141F]'
              }`}
            >
              <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">{reg}</span>
              <div className="min-w-0 text-right">
                <div className="truncate font-mono text-[12.5px] font-medium text-slate-900 tabular-nums dark:text-slate-100">
                  {reg === 'HP' ? hexStr : symbolic}
                </div>
                <div className="font-mono text-[10px] text-slate-400 tabular-nums dark:text-slate-500">
                  {reg === 'HP' ? `${vm.heap.length} cells` : hexStr}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Explicit Flag Indicators (never hue-only) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3.5 py-1.5 font-mono text-[11px] dark:border-slate-800 dark:bg-[#0B0F17]/60">
        <span className={vm.flags.zero ? 'font-semibold text-blue-700 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'}>
          ZERO: {vm.flags.zero ? 'ON' : 'OFF'}
        </span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className={vm.flags.negative ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'}>
          NEG: {vm.flags.negative ? 'ON' : 'OFF'}
        </span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span
          className={
            vm.error
              ? 'font-semibold text-red-600 dark:text-red-400'
              : vm.flags.halted
                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
          }
        >
          {vm.error ? 'ERROR' : vm.flags.halted ? 'HALTED' : 'READY'}
        </span>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
        {(
          [
            { id: 'heap', label: `Heap (${vm.heap.length})` },
            { id: 'stack', label: `Stack & Env (${vm.stack.length})` },
            { id: 'hex', label: 'Hex Dump' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              subTab === t.id
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Inspector content */}
      <div className="flex-1 overflow-auto p-3">
        {subTab === 'heap' && <ConsHeapGraph heap={vm.heap} compact rootAddr={rootAddr} />}

        {subTab === 'stack' && (
          <div className="space-y-4">
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Value & Frame Stack
              </h3>
              {vm.stack.length === 0 ? (
                <p className="rounded border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
                  Stack is empty (SP = 0).
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded border border-slate-200 font-mono text-[11.5px] dark:divide-slate-800/80 dark:border-slate-800">
                  {[...vm.stack].reverse().map((val, revIdx) => {
                    const idx = vm.stack.length - 1 - revIdx;
                    const isFpBoundary = idx === vm.registers.FP - 1;
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 ${
                          isFpBoundary ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                        }`}
                      >
                        <span className="text-slate-400 tabular-nums dark:text-slate-500">
                          [{idx}]{idx === vm.registers.SP - 1 ? ' SP' : ''}
                          {isFpBoundary ? ' FP' : ''}
                        </span>
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {formatValue(val, vm.heap)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Global Symbol Table
              </h3>
              {globalEntries.length === 0 ? (
                <p className="rounded border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
                  No globals bound yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded border border-slate-200 font-mono text-[11.5px] dark:divide-slate-800/80 dark:border-slate-800">
                  {globalEntries.map(([name, val]) => (
                    <div key={name} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">{name}</span>
                      <span className="truncate text-slate-800 dark:text-slate-200">{formatValue(val, vm.heap)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === 'hex' && (
          <div className="divide-y divide-slate-100 rounded border border-slate-200 font-mono text-[11px] dark:divide-slate-800/80 dark:border-slate-800">
            {program.instructions.slice(0, 80).map((instr) => {
              const word = instr.word >>> 0;
              const bytes = [
                (word >>> 24) & 0xff,
                (word >>> 16) & 0xff,
                (word >>> 8) & 0xff,
                word & 0xff,
              ]
                .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
                .join(' ');
              return (
                <div
                  key={instr.index}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1 ${
                    !vm.flags.halted && vm.registers.IP === instr.index
                      ? 'bg-blue-50 dark:bg-blue-950/40'
                      : ''
                  }`}
                >
                  <span className="text-slate-400 tabular-nums">{toHex(instr.addr, 4)}</span>
                  <span className="text-slate-700 tabular-nums dark:text-slate-300">{bytes}</span>
                  <span className="truncate text-slate-500 dark:text-slate-400">{instr.opcode}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}


