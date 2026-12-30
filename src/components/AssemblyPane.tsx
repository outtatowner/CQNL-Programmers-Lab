import { useEffect, useRef, useState } from 'react';
import { toHex } from '../engine/lisp';
import { OPCODE_MAP } from '../engine/vm';
import type { AssembledProgram, OpcodeSpec } from '../engine/types';

interface AssemblyPaneProps {
  program: AssembledProgram;
  ip: number;
  lastIp: number;
  halted: boolean;
  breakpoints: Set<number>;
  onToggleBreakpoint: (index: number) => void;
  onSelectSourceLine?: (line: number) => void;
}

function categoryColor(cat: OpcodeSpec['category']): string {
  switch (cat) {
    case 'lisp':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'alu':
      return 'text-amber-700 dark:text-amber-400';
    case 'control':
      return 'text-blue-700 dark:text-blue-400';
    case 'io':
      return 'text-purple-700 dark:text-purple-400';
    default:
      return 'text-slate-900 dark:text-slate-100';
  }
}

export function AssemblyPane({
  program,
  ip,
  lastIp,
  halted,
  breakpoints,
  onToggleBreakpoint,
}: AssemblyPaneProps) {
  const [showHex, setShowHex] = useState(true);
  const activeRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [ip]);

  return (
    <section className="flex min-h-[380px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F] lg:min-h-0">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="whitespace-nowrap text-xs font-semibold text-slate-800 dark:text-slate-200">
            Assembly Listing
          </h2>
          <span className="truncate font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
            {program.instructions.length} op
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowHex((v) => !v)}
          aria-pressed={showHex}
          className={`whitespace-nowrap shrink-0 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
            showHex
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/60'
          }`}
        >
          Hex Words
        </button>
      </div>

      <div className="flex-1 overflow-auto font-mono text-[12px] leading-6">
        {program.instructions.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-400 dark:text-slate-500">
            Fix source errors to emit register-machine instructions.
          </div>
        ) : (
          <div className="min-w-[380px] py-1">
            {program.instructions.map((instr) => {
              const isCurrent = !halted && ip === instr.index;
              const isLast = halted && lastIp === instr.index;
              const hasBp = breakpoints.has(instr.index);
              const spec = OPCODE_MAP.get(instr.opcode);

              return (
                <div key={instr.index}>
                  {instr.label && (
                    <div className="mt-1.5 border-t border-slate-100 px-3.5 pt-1 text-[11px] font-semibold text-slate-500 dark:border-slate-800/70 dark:text-slate-400">
                      {instr.label}:
                    </div>
                  )}
                  <div
                    ref={isCurrent ? activeRowRef : undefined}
                    className={`group flex items-center gap-2 px-2 py-0.5 transition-colors ${
                      isCurrent
                        ? 'bg-blue-50 dark:bg-blue-950/50'
                        : isLast
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/35'
                    }`}
                  >
                    {/* Breakpoint toggle */}
                    <button
                      type="button"
                      onClick={() => onToggleBreakpoint(instr.index)}
                      aria-label={`${hasBp ? 'Remove' : 'Add'} breakpoint at ${toHex(instr.addr, 4)}`}
                      className="flex h-5 w-4 shrink-0 items-center justify-center rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-500"
                    >
                      <span
                        className={`block h-2 w-2 rounded-full transition-opacity ${
                          hasBp
                            ? 'bg-red-500 opacity-100'
                            : 'bg-slate-300 opacity-0 group-hover:opacity-70 dark:bg-slate-600'
                        }`}
                      />
                    </button>

                    {/* Address */}
                    <span className="w-[50px] shrink-0 text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                      {toHex(instr.addr, 4)}
                    </span>

                    {/* 32-bit encoded hex word */}
                    {showHex && (
                      <span className="hidden w-[82px] shrink-0 text-[11px] text-slate-400 tabular-nums dark:text-slate-500 sm:inline">
                        {toHex(instr.word, 8)}
                      </span>
                    )}

                    {/* Opcode & operands */}
                    <div className="min-w-0 flex-1 truncate">
                      <span className={`font-semibold ${spec ? categoryColor(spec.category) : ''}`}>
                        {instr.opcode}
                      </span>
                      {instr.operands.length > 0 && (
                        <span className="text-slate-700 dark:text-slate-300"> {instr.operands.join(', ')}</span>
                      )}
                      {instr.comment && (
                        <span className="ml-2 text-[11px] text-slate-400 dark:text-slate-500">; {instr.comment}</span>
                      )}
                    </div>

                    {/* Pointer indicator */}
                    {isCurrent && (
                      <span className="shrink-0 font-sans text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                        IP
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}


