import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  GraduationCap,
  Play,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  BOOK_CHAPTERS,
  BOOK_PARTS,
  getBookChaptersByPart,
  isBookChapterRead,
  type BookChapter,
  type BookDiagramId,
  type BookPartMeta,
  type BookTargetLink,
} from '../engine/book';
import { executeLabCode } from '../engine/lab';
import type { GuideIdeTab } from '../engine/esp32_guide';
import { CodeHighlight } from './CodeHighlight';
import { BookDiagram, partAccentClasses } from './textbook/BookDiagram';

interface BookViewProps {
  completedChapterIds: string[];
  legacyCalcReadIds: string[];
  initialChapterId?: string;
  onToggleChapterRead: (chapterId: string) => void;
  onOpenIdeAtTab: (
    ideTab:
      | 'studio'
      | 'oscilloscope'
      | 'epoc'
      | 'uml'
      | 'quadbit5d'
      | 'narrative'
      | 'cqnlnet'
      | GuideIdeTab
      | 'guide'
  ) => void;
  onLoadCqnlNetPreset?: (mode: 'node_a' | 'node_b' | 'workbench') => void;
  onOpenWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
  onOpenLab: () => void;
  onOpenFb0: () => void;
}

export function BookView({
  completedChapterIds,
  legacyCalcReadIds,
  initialChapterId,
  onToggleChapterRead,
  onOpenIdeAtTab,
  onLoadCqnlNetPreset,
  onOpenWorkbench,
  onOpenLab,
  onOpenFb0,
}: BookViewProps) {
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialChapterId && BOOK_CHAPTERS.some((c) => c.id === initialChapterId)) {
      return initialChapterId;
    }
    return BOOK_CHAPTERS[0].id;
  });
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [checkedWalkSteps, setCheckedWalkSteps] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem('cqnl_book_walkthrough_checks_v1');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [runResult, setRunResult] = useState<{
    chapterId: string;
    output: string[];
    error: string | null;
    cycles: number;
    passed: boolean;
  } | null>(null);

  const toggleWalkStep = (key: string) => {
    setCheckedWalkSteps((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem('cqnl_book_walkthrough_checks_v1', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (initialChapterId && BOOK_CHAPTERS.some((c) => c.id === initialChapterId)) {
      setSelectedId(initialChapterId);
    }
  }, [initialChapterId]);

  const combinedReadIds = useMemo(
    () => [...completedChapterIds, ...legacyCalcReadIds],
    [completedChapterIds, legacyCalcReadIds]
  );

  const readCount = useMemo(
    () => BOOK_CHAPTERS.filter((ch) => isBookChapterRead(ch, combinedReadIds)).length,
    [combinedReadIds]
  );

  const filteredIds = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      BOOK_CHAPTERS.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.subtitle.toLowerCase().includes(q) ||
          c.formula.toLowerCase().includes(q) ||
          c.sections.some((s) => s.heading.toLowerCase().includes(q) || s.body.toLowerCase().includes(q))
      ).map((c) => c.id)
    );
  }, [query]);

  const chapterIndex = Math.max(
    0,
    BOOK_CHAPTERS.findIndex((c) => c.id === selectedId)
  );
  const chapter: BookChapter = BOOK_CHAPTERS[chapterIndex];
  const partMeta = BOOK_PARTS.find((p) => p.id === chapter.partId) ?? BOOK_PARTS[0];
  const isRead = isBookChapterRead(chapter, combinedReadIds);
  const accent = partAccentClasses(partMeta.accent);
  const pct = Math.round((readCount / BOOK_CHAPTERS.length) * 100);

  const handleRunExample = () => {
    const res = executeLabCode(chapter.example.code, chapter.example.mode);
    const error = res.errors[0]?.message ?? null;
    const passed =
      !error &&
      chapter.example.expectedOutput.every((exp, idx) => res.output[idx] === exp);
    setRunResult({
      chapterId: chapter.id,
      output: res.output,
      error,
      cycles: res.cycles,
      passed,
    });
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(chapter.example.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore iframe clipboard restriction
    }
  };

  const handleFollowLink = (link: BookTargetLink) => {
    if (link.kind === 'ide') onOpenIdeAtTab(link.ideTab);
    else if (link.kind === 'cqnlnet') {
      if (onLoadCqnlNetPreset) onLoadCqnlNetPreset(link.mode);
      else onOpenIdeAtTab(link.mode === 'workbench' ? 'cqnlnet' : 'studio');
    } else if (link.kind === 'workbench') onOpenWorkbench(chapter.example.code, chapter.example.mode);
    else if (link.kind === 'lab') onOpenLab();
    else onOpenFb0();
  };

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 px-4 py-4 sm:px-6">
      {/* Header Band */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-3.5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            <BookOpen className="h-3.5 w-3.5" />
            <span>CQNL ERA TEXTBOOK · TEACHINGS ON STUDIO 5D (TOOL)</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
            Programming in the CQNL Era
          </h1>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            A student how-to for designing deterministic systems with <strong className="font-semibold text-slate-800 dark:text-slate-200">Studio 5D (the TOOL)</strong> while keeping everyday engineering workflows (Git, VS Code, C++17, PlatformIO, DevTools, and CI).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0F141F]">
            <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
              {readCount}/{BOOK_CHAPTERS.length} read ({pct}%)
            </span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenIdeAtTab('studio')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Open Studio 5D (TOOL)</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenIdeAtTab('guide')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            <span>Hands-On Labs</span>
          </button>
        </div>
      </header>

      {/* Main Split: Chapter Rail + Reader */}
      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
        {/* Part I-IV Navigation Rail */}
        <aside className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <label htmlFor="book-search" className="sr-only">
              Search chapters
            </label>
            <input
              id="book-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Filter ${BOOK_CHAPTERS.length} chapters...`}
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </div>

          <nav aria-label="Book chapters" className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-0.5">
            {BOOK_PARTS.map((part) => {
              const list = getBookChaptersByPart(part.id).filter(
                (c) => !filteredIds || filteredIds.has(c.id)
              );
              if (list.length === 0) return null;
              const pAccent = partAccentClasses(part.accent);
              return (
                <div key={part.id} className="space-y-1">
                  <div className="flex items-center justify-between px-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Part {part.roman} · {part.title}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {list.filter((c) => isBookChapterRead(c, combinedReadIds)).length}/{list.length}
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {list.map((ch) => {
                      const active = ch.id === chapter.id;
                      const done = isBookChapterRead(ch, combinedReadIds);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(ch.id);
                            setRunResult(null);
                          }}
                          className={`flex w-full items-start gap-2 rounded-md border px-2 py-1.5 text-left transition-colors ${
                            active
                              ? pAccent.activeRow
                              : 'border-transparent text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {done ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-1.5">
                              <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                                {ch.number}
                              </span>
                              <span className="truncate text-xs font-medium">{ch.title}</span>
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {filteredIds && filteredIds.size === 0 && (
              <p className="px-2 py-6 text-center text-xs text-slate-400">
                No chapters match &ldquo;{query}&rdquo;.
              </p>
            )}
          </nav>
        </aside>

        {/* Chapter Reading Pane */}
        <article className="flex min-w-0 flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${accent.badge}`}>
                  Part {partMeta.roman} · Ch. {chapter.number}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {chapter.readTime}
                </span>
              </div>
              <h2 className="mt-2 font-display text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl dark:text-white">
                {chapter.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{chapter.subtitle}</p>
              <div className="mt-2.5 inline-block rounded bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-800 dark:bg-[#0B0F17] dark:text-sky-300">
                {chapter.formula}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onToggleChapterRead(chapter.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                isRead
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {isRead ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
              <span>{isRead ? 'Read' : 'Mark Read'}</span>
            </button>
          </div>

          {/* Crisp Inline Diagram */}
          <figure className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0B0F17]">
            <BookDiagram id={chapter.diagram} />
            <figcaption className="mt-2 text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {chapter.diagramCaption}
            </figcaption>
          </figure>

          {/* Sections */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {chapter.sections.map((sec) => (
              <section key={sec.heading} className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sec.heading}
                </h3>
                <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {sec.body}
                </p>
              </section>
            ))}
          </div>

          {/* Key Takeaways + Day-to-Day Tools Bridge */}
          <div className="grid gap-3 xl:grid-cols-2">
            <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-[#0B0F17]/70">
              <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                <span>Key Takeaways</span>
              </h3>
              <ul className="mt-2 space-y-1.5">
                {chapter.keyTakeaways.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/5">
              <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                <Wrench className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Day-to-Day Engineering Tools Bridge</span>
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chapter.dailyTools.map((tool) => (
                  <span
                    key={tool}
                    className="rounded border border-emerald-300/70 bg-white px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-900 dark:border-emerald-500/35 dark:bg-[#0B0F17] dark:text-emerald-200"
                  >
                    {tool}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {chapter.dailyWorkflowTip}
              </p>
            </section>
          </div>

          {/* Optional Hands-On Studio 5D Walkthrough Checklist */}
          {chapter.walkthroughSteps && chapter.walkthroughSteps.length > 0 && (() => {
            const steps = chapter.walkthroughSteps;
            const doneCount = steps.filter((_, idx) => Boolean(checkedWalkSteps[`${chapter.id}:${idx}`])).length;
            return (
              <section className="rounded-lg border border-sky-200/80 bg-sky-50/40 p-3.5 dark:border-sky-500/30 dark:bg-sky-500/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-sky-900 dark:text-sky-300">
                    <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Studio 5D Step-by-Step Walkthrough</span>
                  </h3>
                  <span className="font-mono text-[10.5px] font-semibold text-sky-700 tabular-nums dark:text-sky-300">
                    {doneCount}/{steps.length} complete
                  </span>
                </div>
                <ol className="mt-2.5 space-y-2">
                  {steps.map((step, idx) => {
                    const key = `${chapter.id}:${idx}`;
                    const checked = Boolean(checkedWalkSteps[key]);
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          onClick={() => toggleWalkStep(key)}
                          className={`flex w-full items-start gap-2.5 rounded-md border p-2.5 text-left transition-colors ${
                            checked
                              ? 'border-emerald-300/80 bg-emerald-50/70 dark:border-emerald-500/35 dark:bg-emerald-500/10'
                              : 'border-slate-200 bg-white hover:border-sky-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:hover:border-sky-500/40'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {checked ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="h-4 w-4 text-slate-300 dark:text-slate-600" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1 space-y-0.5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                                Step {idx + 1}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                {step.tool}
                              </span>
                            </span>
                            <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                              {step.action}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              Verify: {step.verify}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })()}

          {/* Runnable Example Card */}
          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                    {chapter.example.title}
                  </span>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {chapter.example.mode}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {chapter.example.caption}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRunExample}
                  className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Run on VM</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWorkbench(chapter.example.code, chapter.example.mode)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span>Open in Workbench</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
            <CodeHighlight
              code={chapter.example.code}
              lang={chapter.example.mode}
              className="max-h-[260px] p-3.5"
            />
            {runResult && runResult.chapterId === chapter.id && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2 font-mono text-xs ${
                  runResult.passed
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                <span>
                  {runResult.error
                    ? `ERR: ${runResult.error}`
                    : `OUT: ${runResult.output.join(' · ')} (${runResult.passed ? 'verified' : 'mismatch'})`}
                </span>
                <span className="tabular-nums opacity-80">{runResult.cycles} cycles</span>
              </div>
            )}
          </section>

          {/* Congruent Cross-Links */}
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3.5 dark:border-slate-800">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Jump directly:
            </span>
            {chapter.links.map((lnk) => (
              <button
                key={lnk.label}
                type="button"
                onClick={() => handleFollowLink(lnk)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:border-sky-400 hover:bg-sky-50 hover:text-sky-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:border-sky-500/60 dark:hover:bg-sky-500/15"
              >
                <span>{lnk.label}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            ))}
            {chapter.guideLabId && (
              <button
                type="button"
                onClick={() => onOpenIdeAtTab('guide')}
                className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-800 transition-colors hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200"
              >
                <GraduationCap className="h-3 w-3" />
                <span>Hands-On Lab</span>
              </button>
            )}
          </div>

          {/* Prev / Next Footer */}
          <footer className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={chapterIndex === 0}
              onClick={() => {
                setSelectedId(BOOK_CHAPTERS[chapterIndex - 1].id);
                setRunResult(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>

            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {chapter.number} / {String(BOOK_CHAPTERS.length).padStart(2, '0')}
            </span>

            <button
              type="button"
              disabled={chapterIndex === BOOK_CHAPTERS.length - 1}
              onClick={() => {
                setSelectedId(BOOK_CHAPTERS[chapterIndex + 1].id);
                setRunResult(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Next Chapter</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </footer>
        </article>
      </div>
    </main>
  );
}
