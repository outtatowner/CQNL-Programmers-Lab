/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, RotateCcw, SkipBack, StepForward, Sun } from 'lucide-react';
import { EXAMPLES } from './engine/examples';
import { compileLispToAsm, formatValue } from './engine/lisp';
import { loadPreferences, savePreferences } from './engine/storage';
import { assemble, createInitialVMState, runVM, stepBackVM, stepVM } from './engine/vm';
import type { AssembledProgram, CompileError, ExampleProgram, ReplEntry, VMState } from './engine/types';
import { AssemblyPane } from './components/AssemblyPane';
import type { IdeTab } from './components/esp32/esp32IdeHelpers';
import { MachinePane } from './components/MachinePane';
import { SourcePane } from './components/SourcePane';
import { TopBar, type ActiveTab } from './components/TopBar';
import { OfflineIndicator } from './components/PWAInstallButton';
import { LlmInterposerHost } from './components/LlmInterposerHost';
import type { RecursivePipelineResult } from './engine/recursive_pipeline';

const BookView = lazy(() => import('./components/BookView').then((m) => ({ default: m.BookView })));
const Esp32IdeView = lazy(() =>
  import('./components/Esp32IdeView').then((m) => ({ default: m.Esp32IdeView }))
);
const ExamplesView = lazy(() =>
  import('./components/ExamplesView').then((m) => ({ default: m.ExamplesView }))
);
const Fb0HwaView = lazy(() =>
  import('./components/Fb0HwaView').then((m) => ({ default: m.Fb0HwaView }))
);
const InstructionSetView = lazy(() =>
  import('./components/InstructionSetView').then((m) => ({ default: m.InstructionSetView }))
);
const LabView = lazy(() => import('./components/LabView').then((m) => ({ default: m.LabView })));
const MemoryView = lazy(() =>
  import('./components/MemoryView').then((m) => ({ default: m.MemoryView }))
);
const SelfLandingView = lazy(() =>
  import('./components/SelfLandingView').then((m) => ({ default: m.SelfLandingView }))
);

function ViewFallback({ label }: { label: string }) {
  return (
    <div className="flex min-h-[60vh] flex-1 items-center justify-center bg-[#F7F8FA] font-mono text-xs text-slate-500 dark:bg-[#0B0F17] dark:text-slate-400">
      Loading {label}…
    </div>
  );
}

type RunSpeed = 'instant' | 'fast' | 'slow';

const DEFAULT_EXAMPLE = EXAMPLES[0];

export default function App() {
  const saved = useMemo(() => loadPreferences(), []);

  const [theme, setTheme] = useState<'light' | 'dark'>(saved.theme === 'dark' ? 'dark' : 'light');
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window === 'undefined') return 'esp32ide';
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'esp32ide';
    const req = params.get('tab');
    if (req === 'landing' || req === 'workbench' || req === 'book' || req === 'lab' || req === 'esp32ide' || req === 'fb0' || req === 'memory' || req === 'instructions' || req === 'examples') {
      return req;
    }
    return 'esp32ide';
  });
  const [ideInitialTab, setIdeInitialTab] = useState<IdeTab>(() => {
    if (typeof window === 'undefined') return 'studio';
    const params = new URLSearchParams(window.location.search);
    const ide = params.get('ide') as IdeTab | null;
    const valid: IdeTab[] = ['studio', 'voxel', 'quadbit5d', 'narrative', 'oscilloscope', 'epoc', 'uml', 'cqnlnet', 'sketch', 'hwa', 'tensor', 'idea', 'kit', 'wysiwyg', 'handlers', 'logic', 'debug', 'trace', 'http', 'datastore', 'library', 'package', 'guide'];
    return ide && valid.includes(ide) ? ide : 'studio';
  });
  const [ideMountKey, setIdeMountKey] = useState<number>(0);
  const [ideCqnlNetRole, setIdeCqnlNetRole] = useState<'node_a' | 'node_b' | undefined>(undefined);
  const [pendingGeneratedApp, setPendingGeneratedApp] = useState<RecursivePipelineResult | null>(null);
  const [bookChapterId, setBookChapterId] = useState<string | undefined>(undefined);
  const [activeExampleId, setActiveExampleId] = useState<string>(saved.activeExampleId ?? DEFAULT_EXAMPLE.id);
  const [mode, setMode] = useState<'lisp' | 'asm'>(saved.mode === 'asm' ? 'asm' : DEFAULT_EXAMPLE.mode);
  const [code, setCode] = useState<string>(saved.code ?? DEFAULT_EXAMPLE.code);
  const [speed, setSpeed] = useState<RunSpeed>('instant');

  const [breakpoints, setBreakpoints] = useState<Set<number>>(() => new Set());
  const [replHistory, setReplHistory] = useState<ReplEntry[]>([]);
  const [completedLessonIds, setCompletedLessonIds] = useState<string[]>(
    saved.completedLessonIds ?? []
  );
  const [completedChapterIds, setCompletedChapterIds] = useState<string[]>(
    saved.completedChapterIds ?? []
  );
  const [calcTextbookReadIds] = useState<string[]>(
    saved.calcTextbookReadIds ?? []
  );
  const [completedGuideLabIds, setCompletedGuideLabIds] = useState<string[]>(
    saved.completedGuideLabIds ?? []
  );
  const [completedGuideSteps, setCompletedGuideSteps] = useState<Record<string, string[]>>(
    saved.completedGuideSteps ?? {}
  );
  const [isRunning, setIsRunning] = useState(false);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Persist user preferences
  useEffect(() => {
    savePreferences({
      theme,
      activeExampleId,
      mode,
      code,
      completedLessonIds,
      completedChapterIds,
      calcTextbookReadIds,
      completedGuideLabIds,
      completedGuideSteps,
    });
  }, [
    theme,
    activeExampleId,
    mode,
    code,
    completedLessonIds,
    completedChapterIds,
    calcTextbookReadIds,
    completedGuideLabIds,
    completedGuideSteps,
  ]);

  const handleCompleteLesson = useCallback((lessonId: string) => {
    setCompletedLessonIds((prev) => (prev.includes(lessonId) ? prev : [...prev, lessonId]));
  }, []);

  const handleToggleChapterRead = useCallback((chapterId: string) => {
    setCompletedChapterIds((prev) =>
      prev.includes(chapterId) ? prev.filter((id) => id !== chapterId) : [...prev, chapterId]
    );
  }, []);

  const handleToggleGuideLab = useCallback((labId: string) => {
    setCompletedGuideLabIds((prev) =>
      prev.includes(labId) ? prev.filter((id) => id !== labId) : [...prev, labId]
    );
  }, []);

  const handleToggleGuideStep = useCallback((labId: string, stepKey: string) => {
    setCompletedGuideSteps((prev) => {
      const current = prev[labId] ?? [];
      const next = current.includes(stepKey)
        ? current.filter((k) => k !== stepKey)
        : [...current, stepKey];
      return { ...prev, [labId]: next };
    });
  }, []);

  const handleOpenIdeAtTab = useCallback((tab: IdeTab) => {
    setIdeCqnlNetRole(undefined);
    setIdeInitialTab(tab);
    setIdeMountKey((k) => k + 1);
    setActiveTab('esp32ide');
  }, []);

  const handleLoadCqnlNetFromBook = useCallback((mode: 'node_a' | 'node_b' | 'workbench') => {
    if (mode === 'workbench') {
      setIdeCqnlNetRole(undefined);
      setIdeInitialTab('cqnlnet');
    } else {
      setIdeCqnlNetRole(mode);
      setIdeInitialTab('studio');
    }
    setIdeMountKey((k) => k + 1);
    setActiveTab('esp32ide');
  }, []);

  const handleLaunchGeneratedApp = useCallback((result: RecursivePipelineResult) => {
    setIdeCqnlNetRole(undefined);
    setPendingGeneratedApp(result);
    setIdeInitialTab('studio');
    setIdeMountKey((k) => k + 1);
    setActiveTab('esp32ide');
  }, []);

  const handleOpenBookChapter = useCallback((chapterId?: string) => {
    if (chapterId) setBookChapterId(chapterId);
    setActiveTab('book');
  }, []);

  // Compile & assemble deterministically whenever source or mode changes
  const { program, compileErrors } = useMemo<{
    program: AssembledProgram;
    compileErrors: CompileError[];
  }>(() => {
    if (mode === 'lisp') {
      const compiled = compileLispToAsm(code);
      if (compiled.errors.length > 0) {
        return {
          program: { instructions: [], labels: {}, sourceText: '', errors: [] },
          compileErrors: compiled.errors,
        };
      }
      const assembled = assemble(compiled.asm, compiled.lineMap);
      return { program: assembled, compileErrors: assembled.errors };
    }
    const assembled = assemble(code);
    return { program: assembled, compileErrors: assembled.errors };
  }, [code, mode]);

  const [vm, setVm] = useState<VMState>(() => createInitialVMState());
  const timerRef = useRef<number | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRunning(false);
  }, []);

  // Reset VM cleanly when source program changes
  useEffect(() => {
    stopTimer();
    setVm(createInitialVMState());
  }, [code, mode, stopTimer]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const allErrors = vm.error ? [...compileErrors, vm.error] : compileErrors;

  const handleReset = useCallback(() => {
    stopTimer();
    setVm(createInitialVMState());
  }, [stopTimer]);

  const handleStep = useCallback(() => {
    stopTimer();
    if (compileErrors.length > 0) return;
    setVm((prev) => {
      if (prev.flags.halted || prev.error) return prev;
      return stepVM(prev, program);
    });
  }, [compileErrors.length, program, stopTimer]);

  const handleStepBack = useCallback(() => {
    stopTimer();
    setVm((prev) => stepBackVM(prev));
  }, [stopTimer]);

  const handleRun = useCallback(() => {
    if (isRunning) {
      stopTimer();
      return;
    }
    if (compileErrors.length > 0 || program.instructions.length === 0) return;

    const startState = vm.flags.halted || vm.error ? createInitialVMState() : vm;

    if (speed === 'instant') {
      setVm(runVM(startState, program, 8000, breakpoints));
      return;
    }

    setVm(startState);
    setIsRunning(true);
    const delayMs = speed === 'fast' ? 140 : 480;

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
    }, delayMs);
  }, [breakpoints, compileErrors.length, isRunning, program, speed, stopTimer, vm]);

  const handleLoadExample = useCallback(
    (ex: ExampleProgram) => {
      stopTimer();
      setActiveExampleId(ex.id);
      setMode(ex.mode);
      setCode(ex.code);
      setBreakpoints(new Set());
      setActiveTab('workbench');
    },
    [stopTimer]
  );

  const handleLoadInWorkbench = useCallback(
    (nextCode: string, nextMode: 'lisp' | 'asm') => {
      stopTimer();
      setMode(nextMode);
      setCode(nextCode);
      setBreakpoints(new Set());
      setActiveTab('workbench');
    },
    [stopTimer]
  );

  const handleModeSwitch = useCallback(
    (nextMode: 'lisp' | 'asm') => {
      if (nextMode === mode) return;
      stopTimer();
      if (nextMode === 'asm' && mode === 'lisp' && program.sourceText) {
        // Lower current compiled assembly directly into the editable ASM buffer
        setCode(program.sourceText);
      } else if (nextMode === 'lisp') {
        const match = EXAMPLES.find((e) => e.id === activeExampleId && e.mode === 'lisp') ?? DEFAULT_EXAMPLE;
        setCode(match.code);
      }
      setMode(nextMode);
      setBreakpoints(new Set());
    },
    [activeExampleId, mode, program.sourceText, stopTimer]
  );

  const handleToggleBreakpoint = useCallback((idx: number) => {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }, []);

  const handleEvalRepl = useCallback(
    (expr: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existingGlobalNames = Object.keys(vm.globals);
      const compiled = compileLispToAsm(expr, existingGlobalNames);
      if (compiled.errors.length > 0) {
        setReplHistory((prev) => [
          ...prev,
          { id, input: expr, error: compiled.errors[0].message, asmLines: 0, cycles: 0 },
        ]);
        return;
      }

      const replProgram = assemble(compiled.asm, compiled.lineMap);
      if (replProgram.errors.length > 0) {
        setReplHistory((prev) => [
          ...prev,
          { id, input: expr, error: replProgram.errors[0].message, asmLines: 0, cycles: 0 },
        ]);
        return;
      }

      // Seed REPL VM with current live globals & heap so user can query definitions interactively
      const seedState: VMState = {
        ...createInitialVMState(),
        globals: { ...vm.globals },
        heap: vm.heap.map((c) => ({ ...c })),
        registers: {
          ...createInitialVMState().registers,
          HP: vm.registers.HP,
        },
      };

      const endState = runVM(seedState, replProgram, 5000);
      if (endState.error) {
        setReplHistory((prev) => [
          ...prev,
          {
            id,
            input: expr,
            error: endState.error!.message,
            asmLines: replProgram.instructions.length,
            cycles: endState.cycles,
          },
        ]);
        return;
      }

      const formatted =
        endState.output.length > 0
          ? endState.output.join(' · ')
          : formatValue(endState.regValues.R0, endState.heap);

      setReplHistory((prev) => [
        ...prev,
        {
          id,
          input: expr,
          result: formatted,
          asmLines: replProgram.instructions.length,
          cycles: endState.cycles,
        },
      ]);

      // Merge any newly defined globals and cons cells back into live VM state
      setVm((prev) => ({
        ...prev,
        globals: { ...prev.globals, ...endState.globals },
        heap: endState.heap,
        registers: {
          ...prev.registers,
          HP: endState.registers.HP,
        },
      }));
    },
    [vm.globals, vm.heap, vm.registers.HP]
  );

  const currentInstructionLine =
    !vm.flags.halted && vm.registers.IP < program.instructions.length
      ? program.instructions[vm.registers.IP].sourceLine
      : vm.lastLine;

  if (activeTab === 'landing') {
    return (
      <>
        <Suspense fallback={<ViewFallback label="Overview" />}>
          <SelfLandingView
            onNavigate={(tab) => setActiveTab(tab)}
            onLoadInWorkbench={handleLoadInWorkbench}
            onLaunchGeneratedApp={handleLaunchGeneratedApp}
          />
        </Suspense>
        <LlmInterposerHost />
      </>
    );
  }

  if (activeTab === 'esp32ide') {
    return (
      <>
        <Suspense fallback={<ViewFallback label="ESP32 IDE & Studio 5D" />}>
          <Esp32IdeView
            key={ideMountKey}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            initialIdeTab={ideInitialTab}
            initialCqnlNetRole={ideCqnlNetRole}
            initialGeneratedApp={pendingGeneratedApp}
            onConsumeGeneratedApp={() => setPendingGeneratedApp(null)}
            onNavigate={(tab) => setActiveTab(tab)}
            onOpenBookChapter={handleOpenBookChapter}
            completedGuideLabIds={completedGuideLabIds}
            completedGuideSteps={completedGuideSteps}
            onToggleGuideLab={handleToggleGuideLab}
            onToggleGuideStep={handleToggleGuideStep}
            onLoadInWorkbench={handleLoadInWorkbench}
          />
        </Suspense>
        <OfflineIndicator />
        <LlmInterposerHost />
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FA] text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isRunning={isRunning}
        onPrimaryAction={handleRun}
        hasErrors={compileErrors.length > 0}
      />

      {activeTab === 'workbench' && (
        <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-3 sm:px-6">
          {/* Compact Workspace Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="preset-select" className="sr-only">
                Load example program
              </label>
              <select
                id="preset-select"
                value={activeExampleId}
                onChange={(e) => {
                  const found = EXAMPLES.find((item) => item.id === e.target.value);
                  if (found) handleLoadExample(found);
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                {EXAMPLES.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('lisp')}
                  className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    mode === 'lisp'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Lisp → ASM
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('asm')}
                  className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    mode === 'asm'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Raw ASM
                </button>
              </div>

              <div className="hidden h-4 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleStepBack}
                  disabled={vm.history.length === 0}
                  aria-label="Step backward"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleStep}
                  disabled={compileErrors.length > 0 || vm.flags.halted}
                  aria-label="Step forward"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <StepForward className="h-3.5 w-3.5" />
                  <span>Step</span>
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset machine"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
              </div>

              <label htmlFor="speed-select" className="sr-only">
                Execution speed
              </label>
              <select
                id="speed-select"
                value={speed}
                onChange={(e) => setSpeed(e.target.value as RunSpeed)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
              >
                <option value="instant">Instant</option>
                <option value="fast">Fast trace</option>
                <option value="slow">Slow trace</option>
              </select>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400 xl:inline">
                {program.instructions.length} op · {vm.heap.length} cells · {vm.cycles} cycles
              </span>
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* 3-Column Workbench Split */}
          <div className="grid flex-1 gap-3 lg:h-[calc(100vh-136px)] lg:min-h-[580px] lg:grid-cols-[minmax(300px,1.05fr)_minmax(340px,1.15fr)_minmax(290px,0.95fr)]">
            <SourcePane
              mode={mode}
              code={code}
              onChangeCode={setCode}
              activeLine={currentInstructionLine}
              errors={allErrors}
              output={vm.output}
              replHistory={replHistory}
              onEvalRepl={handleEvalRepl}
              onClearRepl={() => {
                setReplHistory([]);
                setVm((prev) => ({ ...prev, output: [] }));
              }}
              onRunShortcut={handleRun}
            />

            <AssemblyPane
              program={program}
              ip={vm.registers.IP}
              lastIp={vm.lastIp}
              halted={vm.flags.halted}
              breakpoints={breakpoints}
              onToggleBreakpoint={handleToggleBreakpoint}
            />

            <MachinePane vm={vm} program={program} />
          </div>
        </main>
      )}

      {activeTab === 'book' && (
        <Suspense fallback={<ViewFallback label="Textbook" />}>
          <BookView
            completedChapterIds={completedChapterIds}
            legacyCalcReadIds={calcTextbookReadIds}
            initialChapterId={bookChapterId}
            onToggleChapterRead={handleToggleChapterRead}
            onOpenIdeAtTab={handleOpenIdeAtTab}
            onLoadCqnlNetPreset={handleLoadCqnlNetFromBook}
            onOpenWorkbench={handleLoadInWorkbench}
            onOpenLab={() => setActiveTab('lab')}
            onOpenFb0={() => setActiveTab('fb0')}
          />
        </Suspense>
      )}

      {activeTab === 'lab' && (
        <main className="flex-1">
          <Suspense fallback={<ViewFallback label="Interactive Lab" />}>
            <LabView
              theme={theme}
              onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              completedLessonIds={completedLessonIds}
              onCompleteLesson={handleCompleteLesson}
              onLoadInWorkbench={handleLoadInWorkbench}
            />
          </Suspense>
        </main>
      )}

      {activeTab === 'fb0' && (
        <main className="flex-1">
          <Suspense fallback={<ViewFallback label="Framebuffer Inspector" />}>
            <Fb0HwaView
              theme={theme}
              onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              onLoadInWorkbench={handleLoadInWorkbench}
            />
          </Suspense>
        </main>
      )}

      {activeTab === 'memory' && (
        <main className="flex-1">
          <Suspense fallback={<ViewFallback label="Memory Inspector" />}>
            <MemoryView vm={vm} program={program} />
          </Suspense>
        </main>
      )}

      {activeTab === 'instructions' && (
        <main className="flex-1">
          <Suspense fallback={<ViewFallback label="Instruction Set" />}>
            <InstructionSetView />
          </Suspense>
        </main>
      )}

      {activeTab === 'examples' && (
        <main className="flex-1">
          <Suspense fallback={<ViewFallback label="Examples" />}>
            <ExamplesView activeExampleId={activeExampleId} onLoadExample={handleLoadExample} />
          </Suspense>
        </main>
      )}
      <OfflineIndicator />
      <LlmInterposerHost />
    </div>
  );
}
