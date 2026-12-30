import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Play, RotateCcw, SkipBack, Square, StepForward } from 'lucide-react';
import { compileLispToAsm } from '../engine/lisp';
import { assemble, createInitialVMState, runVM, stepBackVM, stepVM } from '../engine/vm';
import type { AssembledProgram, CompileError } from '../engine/types';
import { AssemblyPane } from './AssemblyPane';
import { CodeEditor } from './CodeEditor';
import { MachinePane } from './MachinePane';
import type { DiagnosticItem as EditorDiag } from '../engine/diagnostics';

interface IdeDebuggerPanelProps {
  mode: 'lisp' | 'asm';
  lispCode: string;
  asmCode: string;
  onChangeMode: (next: 'lisp' | 'asm') => void;
  onChangeLisp: (next: string) => void;
  onChangeAsm: (next: string) => void;
  onSendToSimulator: () => void;
}

export function IdeDebuggerPanel({
  mode,
  lispCode,
  asmCode,
  onChangeMode,
  onChangeLisp,
  onChangeAsm,
  onSendToSimulator,
}: IdeDebuggerPanelProps) {
  const activeSource = mode === 'lisp' ? lispCode : asmCode;

  const { program, compileErrors } = useMemo<{
    program: AssembledProgram;
    compileErrors: CompileError[];
  }>(() => {
    if (mode === 'lisp') {
      const compiled = compileLispToAsm(lispCode);
      if (compiled.errors.length > 0) {
        return {
          program: { instructions: [], labels: {}, sourceText: '', errors: [] },
          compileErrors: compiled.errors.map((e) => ({
            line: e.line,
            phase: e.phase,
            message: e.message,
          })),
        };
      }
      const assembled = assemble(compiled.asm, compiled.lineMap);
      return {
        program: assembled,
        compileErrors: assembled.errors.map((e) => ({
          line: e.line,
          phase: e.phase,
          message: e.message,
        })),
      };
    }
    const assembled = assemble(asmCode);
    return {
      program: assembled,
      compileErrors: assembled.errors.map((e) => ({
        line: e.line,
        phase: e.phase,
        message: e.message,
      })),
    };
  }, [mode, lispCode, asmCode]);

  const [vm, setVm] = useState(() => createInitialVMState());
  const [breakpoints, setBreakpoints] = useState<Set<number>>(() => new Set());
  const [isRunning, setIsRunning] = useState(false);
  const [speed, setSpeed] = useState<'instant' | 'fast' | 'slow'>('fast');
  const timerRef = useRef<number | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRunning(false);
  }, []);

  useEffect(() => {
    stopTimer();
    setVm(createInitialVMState());
  }, [activeSource, mode, stopTimer]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const handleToggleBp = (idx: number) => {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleStep = () => {
    stopTimer();
    if (compileErrors.length > 0) return;
    setVm((prev) => (prev.flags.halted || prev.error ? prev : stepVM(prev, program)));
  };

  const handleStepBack = () => {
    stopTimer();
    setVm((prev) => stepBackVM(prev));
  };

  const handleReset = () => {
    stopTimer();
    setVm(createInitialVMState());
  };

  const handleRun = () => {
    if (isRunning) {
      stopTimer();
      return;
    }
    if (compileErrors.length > 0 || program.instructions.length === 0) return;
    const startState = vm.flags.halted || vm.error ? createInitialVMState() : vm;

    if (speed === 'instant') {
      setVm(runVM(startState, program, 6000, breakpoints));
      return;
    }

    setVm(startState);
    setIsRunning(true);
    const delay = speed === 'fast' ? 120 : 420;
    timerRef.current = window.setInterval(() => {
      setVm((prev) => {
        if (prev.flags.halted || prev.error) {
          stopTimer();
          return prev;
        }
        const next = stepVM(prev, program);
        if (next.flags.halted || next.error || breakpoints.has(next.registers.IP)) {
          stopTimer();
        }
        return next;
      });
    }, delay);
  };

  const activeLine =
    !vm.flags.halted && vm.registers.IP < program.instructions.length
      ? program.instructions[vm.registers.IP].sourceLine
      : vm.lastLine;

  const runtimeDiags: EditorDiag[] = vm.error
    ? [
        {
          line: Math.max(1, vm.error.line),
          col: 1,
          endCol: 80,
          severity: 'error',
          phase: 'runtime',
          message: vm.error.message,
        },
      ]
    : [];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Debugger Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onChangeMode('lisp')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === 'lisp'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Lisp → ASM
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('asm')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === 'asm'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Raw ASM
            </button>
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={compileErrors.length > 0 && !isRunning}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold text-white transition-colors disabled:opacity-45 ${
              isRunning ? 'bg-rose-600 hover:bg-rose-700' : 'bg-sky-600 hover:bg-sky-700'
            }`}
          >
            {isRunning ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
            <span>{isRunning ? 'Stop' : 'Run'}</span>
          </button>

          <button
            type="button"
            onClick={handleStepBack}
            disabled={vm.history.length === 0}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <SkipBack className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={handleStep}
            disabled={compileErrors.length > 0 || vm.flags.halted}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <StepForward className="h-3.5 w-3.5" />
            <span>Step</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>

          <select
            aria-label="Debugger run speed"
            value={speed}
            onChange={(e) => setSpeed(e.target.value as 'instant' | 'fast' | 'slow')}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
          >
            <option value="instant">Instant</option>
            <option value="fast">Fast trace</option>
            <option value="slow">Slow trace</option>
          </select>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-[11px] text-slate-500 tabular-nums lg:inline dark:text-slate-400">
            IP {vm.registers.IP}/{program.instructions.length} · {vm.cycles} cycles · {vm.heap.length} cells
          </span>
          <button
            type="button"
            onClick={onSendToSimulator}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
          >
            <span>Simulate on ESP32-S3</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3-Column (. ASM (. LISP ())) Debugger Split */}
      <div className="grid min-w-0 gap-3 lg:h-[580px] lg:grid-cols-[minmax(300px,1.05fr)_minmax(340px,1.15fr)_minmax(290px,0.95fr)]">
        <section className="flex min-h-[340px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F] lg:min-h-0">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
            <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {mode === 'lisp' ? '(. LISP ()) Source' : '(. ASM ()) Source'}
            </h2>
            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
              Live highlighting · Cmd+Enter
            </span>
          </div>
          <CodeEditor
            value={activeSource}
            onChange={(next) => (mode === 'lisp' ? onChangeLisp(next) : onChangeAsm(next))}
            lang={mode}
            ariaLabel="Debugger source code editor"
            activeLine={activeLine}
            externalDiagnostics={runtimeDiags}
            onRunShortcut={handleRun}
          />
          {vm.output.length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-[11px] text-emerald-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-emerald-300">
              OUT: {vm.output.join(' · ')}
            </div>
          )}
        </section>

        <AssemblyPane
          program={program}
          ip={vm.registers.IP}
          lastIp={vm.lastIp}
          halted={vm.flags.halted}
          breakpoints={breakpoints}
          onToggleBreakpoint={handleToggleBp}
        />

        <MachinePane vm={vm} program={program} />
      </div>
    </div>
  );
}

