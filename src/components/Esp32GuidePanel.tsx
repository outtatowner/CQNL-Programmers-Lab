import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  GraduationCap,
  Play,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  ESP32_GUIDE_LABS,
  ESP32_QUICK_REF_ROWS,
  ESP32_SYLLABUS_ROWS,
  type GuideIdeTab,
} from '../engine/esp32_guide';
import { executeLabCode } from '../engine/lab';
import { CodeHighlight } from './CodeHighlight';

interface Esp32GuidePanelProps {
  completedGuideLabIds: string[];
  completedGuideSteps: Record<string, string[]>;
  onToggleGuideLab: (labId: string) => void;
  onToggleGuideStep: (labId: string, stepKey: string) => void;
  onJumpToIdeTab: (tab: GuideIdeTab) => void;
  onOpenBookChapter?: (chapterId: string) => void;
}

const QUICK_REF_CATEGORIES = ['All', 'GPIO Safety', 'Boot Magic', 'Serial REPL', 'DMA / SRAM'] as const;

export function Esp32GuidePanel({
  completedGuideLabIds,
  completedGuideSteps,
  onToggleGuideLab,
  onToggleGuideStep,
  onJumpToIdeTab,
  onOpenBookChapter,
}: Esp32GuidePanelProps) {
  const [subView, setSubView] = useState<'labs' | 'syllabus' | 'reference'>('labs');
  const [selectedLabId, setSelectedLabId] = useState<string>(ESP32_GUIDE_LABS[0].id);
  const [refFilter, setRefFilter] = useState<(typeof QUICK_REF_CATEGORIES)[number]>('All');
  const [vmCheck, setVmCheck] = useState<{
    labId: string;
    output: string[];
    error: string | null;
    cycles: number;
    passed: boolean;
  } | null>(null);

  const activeLab = useMemo(
    () => ESP32_GUIDE_LABS.find((l) => l.id === selectedLabId) ?? ESP32_GUIDE_LABS[0],
    [selectedLabId]
  );

  const labDone = completedGuideLabIds.includes(activeLab.id);
  const checkedStepKeys = completedGuideSteps[activeLab.id] ?? [];
  const pct = Math.round((completedGuideLabIds.length / ESP32_GUIDE_LABS.length) * 100);

  const filteredRefRows = useMemo(
    () =>
      refFilter === 'All'
        ? ESP32_QUICK_REF_ROWS
        : ESP32_QUICK_REF_ROWS.filter((r) => r.category === refFilter),
    [refFilter]
  );

  const handleRunVerify = () => {
    const res = executeLabCode(activeLab.verifyExample.code, activeLab.verifyExample.mode);
    const error = res.errors[0]?.message ?? null;
    const passed =
      !error &&
      activeLab.verifyExample.expectedOutput.every((exp, idx) => res.output[idx] === exp);
    setVmCheck({
      labId: activeLab.id,
      output: res.output,
      error,
      cycles: res.cycles,
      passed,
    });
  };

  return (
    <div className="flex flex-1 flex-col gap-2">
      {/* Compact Guide Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-sky-700 dark:text-sky-400">
            <GraduationCap className="h-4 w-4" />
            <span className="font-display text-sm font-semibold text-slate-950 dark:text-white">
              ESP32-S3 IDE Teaching Guide
            </span>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-slate-800/80">
            {(
              [
                { id: 'labs', label: '8 Studio Labs', icon: Sparkles },
                { id: 'syllabus', label: '4-Week Syllabus', icon: Calendar },
                { id: 'reference', label: 'Safety & Cheat Sheet', icon: ShieldAlert },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = subView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubView(item.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
            <span>
              {completedGuideLabIds.length}/{ESP32_GUIDE_LABS.length} labs ({pct}%)
            </span>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          {onOpenBookChapter && (
            <button
              type="button"
              onClick={() => onOpenBookChapter(activeLab.bookChapterId)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-400 hover:bg-sky-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <BookOpen className="h-3 w-3" />
              <span>Full Book</span>
            </button>
          )}
        </div>
      </div>

      {/* View 1: 8 Sequential Studio Labs */}
      {subView === 'labs' && (
        <div className="grid flex-1 gap-2 lg:grid-cols-[270px_minmax(0,1fr)]">
          <nav
            aria-label="Teaching guide labs"
            className="flex flex-col gap-1 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0F141F]"
          >
            {ESP32_GUIDE_LABS.map((lab) => {
              const active = lab.id === activeLab.id;
              const done = completedGuideLabIds.includes(lab.id);
              const doneSteps = (completedGuideSteps[lab.id] ?? []).length;
              return (
                <button
                  key={lab.id}
                  type="button"
                  onClick={() => {
                    setSelectedLabId(lab.id);
                    setVmCheck(null);
                  }}
                  className={`flex items-start gap-2 rounded px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-sky-50 text-slate-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-white dark:ring-sky-500/40'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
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
                    <span className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                        LAB {lab.number}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {doneSteps}/{lab.steps.length}
                      </span>
                    </span>
                    <span className="block truncate text-xs font-medium">{lab.title}</span>
                    <span className="block font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {lab.week} · {lab.duration}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>

          <section className="flex min-w-0 flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                  <span className="rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                    Lab {activeLab.number}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {activeLab.week} · {activeLab.duration}
                  </span>
                </div>
                <h2 className="mt-1.5 font-display text-lg font-semibold text-slate-950 dark:text-white">
                  {activeLab.title}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{activeLab.subtitle}</p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onJumpToIdeTab(activeLab.ideTab)}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                >
                  <span>Open IDE Stage</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                {onOpenBookChapter && (
                  <button
                    type="button"
                    onClick={() => onOpenBookChapter(activeLab.bookChapterId)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Read Chapter</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleGuideLab(activeLab.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    labDone
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {labDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                  <span>{labDone ? 'Completed' : 'Mark Complete'}</span>
                </button>
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Objective:{' '}
              </span>
              {activeLab.objective}
            </div>

            {/* Checkable Steps */}
            <div className="space-y-1.5">
              <h3 className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Studio Checklist ({checkedStepKeys.length}/{activeLab.steps.length})
              </h3>
              <ul className="space-y-1.5">
                {activeLab.steps.map((step, i) => {
                  const key = `s${i}`;
                  const checked = checkedStepKeys.includes(key);
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => onToggleGuideStep(activeLab.id, key)}
                        className={`flex w-full items-start gap-2.5 rounded border px-3 py-2 text-left text-xs transition-colors ${
                          checked
                            ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="mt-0.5 shrink-0">
                          {checked ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Circle className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                          )}
                        </span>
                        <span className={checked ? 'line-through opacity-80' : ''}>{step}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Outcome, Instructor Note, Pitfall */}
            <div className="grid gap-2 md:grid-cols-3">
              <div className="rounded border border-emerald-200 bg-emerald-50/50 p-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/25">
                <div className="font-mono text-[10px] font-semibold uppercase text-emerald-800 dark:text-emerald-300">
                  Observable Outcome
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-emerald-950/90 dark:text-emerald-100/90">
                  {activeLab.observableOutcome}
                </p>
              </div>
              <div className="rounded border border-sky-200 bg-sky-50/50 p-2.5 dark:border-sky-900/50 dark:bg-sky-950/25">
                <div className="font-mono text-[10px] font-semibold uppercase text-sky-800 dark:text-sky-300">
                  Instructor Note
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-sky-950/90 dark:text-sky-100/90">
                  {activeLab.instructorNote}
                </p>
              </div>
              <div className="rounded border border-amber-200 bg-amber-50/50 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/25">
                <div className="flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-3 w-3" />
                  <span>Common Pitfall</span>
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-amber-950/90 dark:text-amber-100/90">
                  {activeLab.pitfall}
                </p>
              </div>
            </div>

            {/* Live VM Verification Block */}
            <div className="overflow-hidden rounded border border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                  VM Check · {activeLab.verifyExample.title}
                </span>
                <button
                  type="button"
                  onClick={handleRunVerify}
                  className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Run Check</span>
                </button>
              </div>
              <CodeHighlight
                code={activeLab.verifyExample.code}
                lang={activeLab.verifyExample.mode}
                className="p-3"
              />
              {vmCheck && vmCheck.labId === activeLab.id && (
                <div
                  className={`flex items-center justify-between border-t px-3 py-1.5 font-mono text-[11px] ${
                    vmCheck.passed
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  <span>
                    {vmCheck.error
                      ? `ERR: ${vmCheck.error}`
                      : `OUT: ${vmCheck.output.join(' · ')} (${vmCheck.passed ? 'passed' : 'mismatch'})`}
                  </span>
                  <span className="tabular-nums opacity-80">{vmCheck.cycles} cycles</span>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* View 2: 4-Week Syllabus Pacing Table */}
      {subView === 'syllabus' && (
        <div className="overflow-x-auto rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-mono text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
              <tr>
                <th className="px-3.5 py-2.5">Session</th>
                <th className="px-3.5 py-2.5">Topic</th>
                <th className="px-3.5 py-2.5">Book Chapters</th>
                <th className="px-3.5 py-2.5">Deliverable</th>
                <th className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {ESP32_SYLLABUS_ROWS.map((row) => {
                const done = completedGuideLabIds.includes(row.labId);
                return (
                  <tr
                    key={row.session}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-semibold text-sky-700 dark:text-sky-400">
                      {row.session}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {row.topic}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                      {row.bookChapters}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                      {row.deliverable}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLabId(row.labId);
                          setSubView('labs');
                        }}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 font-mono text-[11px] font-medium ${
                          done
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300'
                        }`}
                      >
                        {done ? <CheckCircle2 className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
                        <span>{done ? 'Done' : 'Open Lab'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* View 3: Safety & Quick-Reference Cheat Sheet */}
      {subView === 'reference' && (
        <div className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_REF_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setRefFilter(cat)}
                className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  refFilter === cat
                    ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-mono text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Value / Rule</th>
                  <th className="px-3 py-2">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRefRows.map((row) => (
                  <tr key={`${row.category}-${row.key}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {row.category}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                      {row.key}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-sky-700 dark:text-sky-300">
                      {row.value}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
