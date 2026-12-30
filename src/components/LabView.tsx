import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  Lightbulb,
  Moon,
  Play,
  RotateCcw,
  Sun,
  XCircle,
} from 'lucide-react';
import {
  LAB_LESSONS,
  buildUniversalPair,
  checkLesson,
  type LabCheckResult,
  type LabLesson,
} from '../engine/lab';
import { CodeEditor } from './CodeEditor';
import { ConsHeapGraph } from './ConsHeapGraph';
import { CqnlSimulatorPanel } from './CqnlSimulatorPanel';
import { Esp32ChallengePanel } from './Esp32ChallengePanel';
import { HwaQtGuidePanel } from './HwaQtGuidePanel';
import { TextbookPanel } from './TextbookPanel';
import { UiHwaBuilderPanel } from './UiHwaBuilderPanel';

interface LabViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  completedLessonIds: string[];
  onCompleteLesson: (lessonId: string) => void;
  completedChapterIds: string[];
  onToggleChapterRead: (chapterId: string) => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
  onOpenBook?: () => void;
}

const TRACK_LABELS: Record<LabLesson['track'], string> = {
  core: 'Core',
  lisp: 'Lisp 0/1/U',
  asm: 'ASM',
  q16: 'Q16.16',
  os: '4dOS',
  mesh: 'Mesh',
  qt: 'Qt<T> HWA',
};

const QUICK_ANY_INPUTS = ['()', '42', '(+ 20 22)', 'klein', '(1 2 3)', 'hello world'];

export function LabView({
  theme,
  onToggleTheme,
  completedLessonIds,
  onCompleteLesson,
  completedChapterIds,
  onToggleChapterRead,
  onLoadInWorkbench,
  onOpenBook,
}: LabViewProps) {
  const [subTab, setSubTab] = useState<'lessons' | 'hwa' | 'builder' | 'textbook' | 'sandbox' | 'cqnl' | 'esp32'>('lessons');
  const [builderPreset, setBuilderPreset] = useState<string>('calculator');
  const [activeLessonId, setActiveLessonId] = useState<string>(LAB_LESSONS[0].id);
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(LAB_LESSONS.map((l) => [l.id, l.starterCode]))
  );
  const [results, setResults] = useState<Record<string, LabCheckResult>>({});
  const [showHint, setShowHint] = useState(false);
  const [rightPane, setRightPane] = useState<'asm' | 'heap'>('asm');

  // "Try Any ()" sandbox state
  const [anyInput, setAnyInput] = useState('(+ 20 22)');
  const universal = useMemo(() => buildUniversalPair(anyInput), [anyInput]);

  const activeIdx = Math.max(
    0,
    LAB_LESSONS.findIndex((l) => l.id === activeLessonId)
  );
  const lesson = LAB_LESSONS[activeIdx];
  const code = drafts[lesson.id] ?? lesson.starterCode;
  const result = results[lesson.id];
  const isCompleted = completedLessonIds.includes(lesson.id);

  const selectLesson = (id: string) => {
    setActiveLessonId(id);
    setShowHint(false);
  };

  const handleCheck = () => {
    const res = checkLesson(lesson, code);
    setResults((prev) => ({ ...prev, [lesson.id]: res }));
    if (res.passed) {
      onCompleteLesson(lesson.id);
    }
  };

  const handleResetLesson = () => {
    setDrafts((prev) => ({ ...prev, [lesson.id]: lesson.starterCode }));
    setResults((prev) => {
      const next = { ...prev };
      delete next[lesson.id];
      return next;
    });
    setShowHint(false);
  };

  const handleShowSolution = () => {
    setDrafts((prev) => ({ ...prev, [lesson.id]: lesson.solutionCode }));
    const res = checkLesson(lesson, lesson.solutionCode);
    setResults((prev) => ({ ...prev, [lesson.id]: res }));
    if (res.passed) onCompleteLesson(lesson.id);
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
      {/* Header Band */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            4dOS &amp; CQNL Teaching Lab
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            Learn <code className="font-mono text-xs text-slate-800 dark:text-slate-200">(. asm ())</code> and{' '}
            <code className="font-mono text-xs text-slate-800 dark:text-slate-200">(. lisp ())</code> for next-gen 4dOS systems using the CQNL 1.0 codebase, Q16.16 arithmetic, and bare-metal HAL simulations.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {completedLessonIds.length} / {LAB_LESSONS.length} completed
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center gap-4 overflow-x-auto border-b border-slate-200 dark:border-slate-800 sm:gap-6">
        <button
          type="button"
          onClick={() => setSubTab('lessons')}
          className={`relative whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
            subTab === 'lessons'
              ? 'text-slate-900 dark:text-slate-50'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <span className="hidden sm:inline">Guided </span>Lessons
          {subTab === 'lessons' && (
            <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-600 dark:bg-blue-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('hwa')}
          className={`relative whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
            subTab === 'hwa'
              ? 'text-slate-900 dark:text-slate-50'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          HWA · Qt&lt;T&gt;
          {subTab === 'hwa' && (
            <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-600 dark:bg-blue-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('builder')}
          className={`relative whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
            subTab === 'builder'
              ? 'text-slate-900 dark:text-slate-50'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          UI Builder
          {subTab === 'builder' && (
            <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-600 dark:bg-blue-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('textbook')}
          className={`relative whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
            subTab === 'textbook'
              ? 'text-slate-900 dark:text-slate-50'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          Textbook
          {subTab === 'textbook' && (
            <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-600 dark:bg-blue-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('sandbox')}
          className={`relative whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
            subTab === 'sandbox'
              ? 'text-slate-900 dark:text-slate-50'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          Try Any ()
          {subTab === 'sandbox' && (
            <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-600 dark:bg-blue-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('cqnl')}
          className={`relative whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
            subTab === 'cqnl'
              ? 'text-slate-900 dark:text-slate-50'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          CQNL<span className="hidden sm:inline"> Simulator</span>
          {subTab === 'cqnl' && (
            <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-600 dark:bg-blue-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('esp32')}
          className={`relative whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
            subTab === 'esp32'
              ? 'text-slate-900 dark:text-slate-50'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          ESP32-S3
          {subTab === 'esp32' && (
            <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-600 dark:bg-blue-400" />
          )}
        </button>
      </div>

      {subTab === 'esp32' ? (
        <Esp32ChallengePanel onLoadInWorkbench={onLoadInWorkbench} />
      ) : subTab === 'builder' ? (
        <UiHwaBuilderPanel
          key={builderPreset}
          initialPresetId={builderPreset}
          onLoadInWorkbench={onLoadInWorkbench}
        />
      ) : subTab === 'textbook' ? (
        <div className="space-y-3">
          {onOpenBook && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2 text-xs dark:border-sky-500/30 dark:bg-sky-500/10">
              <span className="text-slate-700 dark:text-slate-200">
                Looking for all 16 chapters covering HWA Edit, 5D Tensor, 56 Qt&lt;T&gt;, Virtual Handlers, and 6NF?
              </span>
              <button
                type="button"
                onClick={onOpenBook}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-sky-600 px-2.5 py-1 font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
              >
                <span>Open Full Book</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
          <TextbookPanel
            completedChapterIds={completedChapterIds}
            onToggleChapterRead={onToggleChapterRead}
            onOpenLesson={(lessonId) => {
              selectLesson(lessonId);
              setSubTab('lessons');
            }}
            onOpenUiBuilder={(presetId) => {
              setBuilderPreset(presetId);
              setSubTab('builder');
            }}
            onLoadInWorkbench={onLoadInWorkbench}
          />
        </div>
      ) : subTab === 'hwa' ? (
        <HwaQtGuidePanel
          onStartLesson09={() => {
            selectLesson('hwa-asm-qt-lisp');
            setSubTab('lessons');
          }}
          onLoadInWorkbench={onLoadInWorkbench}
        />
      ) : subTab === 'cqnl' ? (
        <CqnlSimulatorPanel />
      ) : subTab === 'lessons' ? (
        <div className="grid gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
          {/* Lesson Navigation Rail */}
          <nav
            aria-label="Lab lessons"
            className="flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0F141F]"
          >
            {LAB_LESSONS.map((item) => {
              const active = item.id === lesson.id;
              const done = completedLessonIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectLesson(item.id)}
                  className={`flex items-start gap-2.5 rounded-md px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'bg-blue-50 text-slate-900 dark:bg-blue-500/12 dark:text-slate-50'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle
                        className={`h-4 w-4 ${
                          active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{item.number}</span>
                      <span>{TRACK_LABELS[item.track]}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Active Lesson Workspace */}
          <div className="min-w-0 space-y-4">
            {/* Lesson Concept Brief */}
            <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    <span>Lesson {lesson.number}</span>
                    <span aria-hidden="true">·</span>
                    <span>{lesson.mode === 'lisp' ? 'Lisp → ASM' : 'Raw ASM'}</span>
                    {isCompleted && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" /> Completed
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                    {lesson.title}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Source: {lesson.sourceRef}
                  </p>
                </div>

                <code className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-sky-300">
                  {lesson.formula}
                </code>
              </div>

              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {lesson.concept}
              </p>

              <p className="mt-3 border-t border-slate-100 pt-3 text-xs font-medium text-slate-800 dark:border-slate-800 dark:text-slate-200">
                Goal: <span className="font-normal text-slate-600 dark:text-slate-300">{lesson.goal}</span>
                <span className="ml-2 font-mono text-[11px] text-slate-400">
                  (expects {lesson.expectedPreview})
                </span>
              </p>
            </section>

            {/* Editor + Output / ASM Split */}
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
              {/* Student Editor */}
              <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
                  <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-200">
                    {lesson.mode === 'lisp' ? 'editor.lisp' : 'editor.asm'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowHint((h) => !h)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>Hint</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShowSolution}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Solution</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetLesson}
                      aria-label="Reset lesson code"
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {showHint && (
                  <div className="border-b border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    Hint: {lesson.hint}
                  </div>
                )}

                <CodeEditor
                  ariaLabel="Lesson code editor"
                  value={code}
                  lang={lesson.mode}
                  onChange={(next) => setDrafts((prev) => ({ ...prev, [lesson.id]: next }))}
                  onRunShortcut={handleCheck}
                  heightClass="h-[240px]"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onLoadInWorkbench(code, lesson.mode)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                  >
                    <span>Open in Workbench</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleCheck}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Check Solution</span>
                  </button>
                </div>
              </section>

              {/* Live Check Output + Lowered ASM / Cons Heap */}
              <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setRightPane('asm')}
                      className={`text-xs font-medium transition-colors ${
                        rightPane === 'asm'
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      {lesson.mode === 'lisp' ? 'Lowered ASM' : 'Assembled View'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightPane('heap')}
                      className={`text-xs font-medium transition-colors ${
                        rightPane === 'heap'
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      Cons Heap
                    </button>
                  </div>

                  {result && (
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {result.cycles} cycles · {result.heapCells} cells
                    </span>
                  )}
                </div>

                {result && (
                  <div
                    className={`flex items-start gap-2 border-b px-3.5 py-2.5 text-xs ${
                      result.passed
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : 'border-red-200 bg-red-50/70 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
                    }`}
                  >
                    {result.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium">{result.message}</p>
                      {result.output.length > 0 && (
                        <p className="mt-0.5 font-mono text-[11px] opacity-85">
                          Output: {result.output.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="min-h-[210px] flex-1 overflow-auto p-3.5">
                  {!result ? (
                    <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center text-xs text-slate-400 dark:text-slate-500">
                      <p>Edit the code and click Check Solution to run it on the VM.</p>
                    </div>
                  ) : rightPane === 'asm' ? (
                    <pre className="font-mono text-xs leading-5 text-slate-800 dark:text-slate-200">
                      {result.asm || '; No assembly emitted (fix error above)'}
                    </pre>
                  ) : (
                    <ConsHeapGraph heap={result.heap} />
                  )}
                </div>
              </section>
            </div>

            {/* Previous / Next Footer */}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={activeIdx === 0}
                onClick={() => selectLesson(LAB_LESSONS[activeIdx - 1].id)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>

              <button
                type="button"
                disabled={activeIdx === LAB_LESSONS.length - 1}
                onClick={() => selectLesson(LAB_LESSONS[activeIdx + 1].id)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span>Next Lesson</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Try Any () Universal Sandbox */
        <div className="space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141F]">
            <label
              htmlFor="lab-any-input"
              className="block font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Put anything inside <code className="font-mono">()</code>
            </label>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              See the exact runnable <code className="font-mono">(. lisp ())</code>, lowered{' '}
              <code className="font-mono">(. asm ())</code>, and live cons-cell heap generated for it.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="flex min-w-[240px] flex-1 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 focus-within:border-blue-500 dark:border-slate-700 dark:bg-[#0B0F17]">
                <span className="font-mono text-sm font-semibold text-blue-600 dark:text-sky-400">(</span>
                <input
                  id="lab-any-input"
                  type="text"
                  value={anyInput}
                  onChange={(e) => setAnyInput(e.target.value)}
                  placeholder="42, (+ 20 22), klein, (1 2 3)..."
                  className="min-w-0 flex-1 bg-transparent font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                />
                <span className="font-mono text-sm font-semibold text-blue-600 dark:text-sky-400">)</span>
              </div>

              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                → {universal.pairSummary}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_ANY_INPUTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setAnyInput(sample)}
                    className={`whitespace-nowrap rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      anyInput === sample
                        ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-sky-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {sample}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                QNL1 0x314C4E51 · v0x0100 · BAN3 0x7000 · ΔE 0x0100
              </span>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* (. lisp ()) Panel */}
            <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  (. lisp {universal.normalizedExpr})
                </span>
                <button
                  type="button"
                  onClick={() => onLoadInWorkbench(universal.lispCode, 'lisp')}
                  className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  <span>Open in Workbench</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <pre className="max-h-[260px] flex-1 overflow-auto bg-slate-50/70 p-4 font-mono text-xs leading-6 text-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
                {universal.lispCode}
              </pre>
            </section>

            {/* (. asm ()) Panel */}
            <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  (. asm {universal.normalizedExpr})
                </span>
                <button
                  type="button"
                  onClick={() => onLoadInWorkbench(universal.asmCode, 'asm')}
                  className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  <span>Open in Workbench</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <pre className="max-h-[260px] flex-1 overflow-auto bg-slate-50/70 p-4 font-mono text-xs leading-6 text-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
                {universal.asmCode}
              </pre>
            </section>
          </div>

          {/* Live Cons Heap Diagram */}
          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Live Cons-Cell Heap for {universal.pairSummary}
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {universal.instructionCount} ops · {universal.cycles} cycles · {universal.heapCells} heap cells
              </span>
            </div>
            <div className="overflow-x-auto p-4">
              {universal.errors.length > 0 ? (
                <p className="font-mono text-xs text-red-600 dark:text-red-400">
                  {universal.errors[0].message}
                </p>
              ) : (
                <ConsHeapGraph heap={universal.heap} />
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}


