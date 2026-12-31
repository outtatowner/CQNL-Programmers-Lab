/**
 * Dedicated Specification Document Panel
 *
 * Displays the live or ratified UML->Scheme Specification Document generated
 * during the recursive () -> Idea -> UML->Scheme -> Studio 5D pipeline.
 * Supports:
 * - Live Overview & Datum/Factum/Qualia breakdown
 * - Native part binding matrix, state machine transitions, invariants & non-claims
 * - Recursive Refinement History (each LLM/fallback round, deltas, open questions)
 * - Full Markdown export (copy & download `.md`)
 * - Direct student actions: Refine Round (LLM), Ratify & Seal, Send to Studio 5D
 */
import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileText,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { SpecificationDocument } from '../engine/uml_spec_doc';

interface SpecDocumentPanelProps {
  spec: SpecificationDocument | null;
  refining?: boolean;
  onRefineRound?: () => void;
  onRatify?: () => void;
  onSendToStudio?: () => void;
  onClose?: () => void;
  compact?: boolean;
}

type SpecTab = 'overview' | 'rounds' | 'markdown';

export function SpecDocumentPanel({
  spec,
  refining = false,
  onRefineRound,
  onRatify,
  onSendToStudio,
  onClose,
  compact = false,
}: SpecDocumentPanelProps) {
  const [tab, setTab] = useState<SpecTab>('overview');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!spec) return;
    try {
      await navigator.clipboard.writeText(spec.markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const handleDownloadMd = () => {
    if (!spec) return;
    const blob = new Blob([spec.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${spec.id || 'specification'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!spec) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5 text-slate-800 dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
            <FileText className="h-4 w-4" />
            <span>Specification Document</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close specification panel"
              className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
          No Specification Document drafted yet. Enter an idea on the landing page, run the UML→Scheme generator, or click <strong>Pipeline</strong> inside Studio 5D to generate and ratify a spec.
        </p>
      </section>
    );
  }

  return (
    <section
      className={`flex flex-col rounded-xl border border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-100 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <h2 className="truncate font-mono text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
              {spec.title}
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                spec.ratified
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {spec.ratified ? <ShieldCheck className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
              {spec.ratified ? 'Ratified' : 'Draft'}
            </span>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              v{spec.version} · {spec.ratificationScore}%
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            {spec.groundingAxiom}
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close specification panel"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Readiness Progress + Hardware Preset Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
          <span className="inline-flex items-center gap-1 rounded bg-slate-200/80 px-1.5 py-0.5 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            <Cpu className="h-3 w-3" />
            {spec.hardware.chipLabel}
          </span>
          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-semibold text-sky-800 dark:text-sky-300">
            {spec.hardware.profileLabel} ({spec.hardware.screenSummary})
          </span>
          <span className="text-slate-500 dark:text-slate-400">{spec.hardware.epocSummary}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            Readiness {spec.ratificationScore}/{spec.ratificationThreshold}%
          </span>
          <progress
            value={spec.ratificationScore}
            max={100}
            aria-label="Specification readiness score"
            className="h-2 w-24 overflow-hidden rounded-full [&::-moz-progress-bar]:bg-emerald-600 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-emerald-600 dark:[&::-moz-progress-bar]:bg-emerald-400 dark:[&::-webkit-progress-bar]:bg-slate-800 dark:[&::-webkit-progress-value]:bg-emerald-400"
          />
        </div>
      </div>

      {/* Tabs + Action Buttons */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-[#0B0F17]">
          {(
            [
              { id: 'overview', label: 'Overview & Qualia', icon: FileText },
              { id: 'rounds', label: `Refinements (${spec.rounds.length})`, icon: History },
              { id: 'markdown', label: 'Markdown', icon: Copy },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onRefineRound && (
            <button
              type="button"
              disabled={refining}
              onClick={onRefineRound}
              className="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200"
            >
              {refining ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              <span>{refining ? 'Refining…' : 'Refine Round'}</span>
            </button>
          )}
          {onRatify && !spec.ratified && (
            <button
              type="button"
              onClick={onRatify}
              className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>Ratify Spec</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy MD'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            <Download className="h-3 w-3" />
            <span>.md</span>
          </button>
          {onSendToStudio && (
            <button
              type="button"
              onClick={onSendToStudio}
              className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
            >
              <Sparkles className="h-3 w-3" />
              <span>Open Studio 5D</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Tab Content */}
      <div className={`mt-3 min-h-0 flex-1 overflow-y-auto ${compact ? 'max-h-[420px]' : 'max-h-[62vh]'}`}>
        {tab === 'overview' && (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Executive Summary
              </h3>
              <p className="mt-1 leading-relaxed text-slate-800 dark:text-slate-200">
                {spec.executiveSummary}
              </p>
              <div className="mt-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                Idea: &ldquo;{spec.ideaPrompt}&rdquo;
              </div>
            </div>

            {/* Datum / Factum / Qualia Grid */}
            <div className="grid gap-2 md:grid-cols-3">
              <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-2.5 dark:border-sky-500/30 dark:bg-sky-500/10">
                <div className="font-mono text-[10px] font-bold uppercase text-sky-800 dark:text-sky-300">
                  Datum ({spec.stories.datum.length})
                </div>
                <ul className="mt-1 space-y-1 text-[11px] text-sky-950 dark:text-sky-100">
                  {spec.stories.datum.length > 0 ? (
                    spec.stories.datum.map((d, i) => <li key={i}>• {d}</li>)
                  ) : (
                    <li className="italic opacity-65">No datum clauses yet</li>
                  )}
                </ul>
              </div>
              <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-2.5 dark:border-violet-500/30 dark:bg-violet-500/10">
                <div className="font-mono text-[10px] font-bold uppercase text-violet-800 dark:text-violet-300">
                  Factum ({spec.stories.factum.length})
                </div>
                <ul className="mt-1 space-y-1 text-[11px] text-violet-950 dark:text-violet-100">
                  {spec.stories.factum.length > 0 ? (
                    spec.stories.factum.map((f, i) => <li key={i}>• {f}</li>)
                  ) : (
                    <li className="italic opacity-65">No factum rules yet</li>
                  )}
                </ul>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="font-mono text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300">
                  Qualia ({spec.stories.qualia.length})
                </div>
                <ul className="mt-1 space-y-1 text-[11px] text-emerald-950 dark:text-emerald-100">
                  {spec.stories.qualia.length > 0 ? (
                    spec.stories.qualia.map((q, i) => <li key={i}>• {q}</li>)
                  ) : (
                    <li className="italic opacity-65">No qualia specifics yet</li>
                  )}
                </ul>
              </div>
            </div>

            {spec.stories.compounded.length > 0 && (
              <div className="rounded-lg border border-amber-300/70 bg-amber-50/80 p-2.5 font-mono text-[10.5px] text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                <div className="mb-1 flex items-center gap-1 font-bold uppercase">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Compounded Datum+Factum Splits ({spec.stories.compounded.length})</span>
                </div>
                {spec.stories.compounded.map((c, i) => (
                  <div key={i} className="truncate">
                    • &ldquo;{c.clause}&rdquo; → datum: <strong>{c.datumHint}</strong> | factum:{' '}
                    <strong>{c.factumHint}</strong>
                  </div>
                ))}
              </div>
            )}

            {/* Hardware & UI Binding Matrix */}
            {spec.bindings.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left font-mono text-[10.5px]">
                  <thead className="bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                    <tr>
                      <th className="px-2.5 py-1.5">Part</th>
                      <th className="px-2.5 py-1.5">Kind</th>
                      <th className="px-2.5 py-1.5">Pins</th>
                      <th className="px-2.5 py-1.5">Qt&lt;T&gt; / Bus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {spec.bindings.map((b) => (
                      <tr key={b.partId}>
                        <td className="px-2.5 py-1.5 font-semibold">{b.label} ({b.partId})</td>
                        <td className="px-2.5 py-1.5 uppercase">{b.hwKind}</td>
                        <td className="px-2.5 py-1.5">{b.pins}</td>
                        <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">{b.role}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Classes & Invariants */}
            <div className="grid gap-2 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Classes &amp; Invariants ({spec.classes.length})
                </div>
                <div className="mt-1.5 space-y-1.5">
                  {spec.classes.map((c) => (
                    <div key={c.name} className="rounded border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-[#0E131D]">
                      <div className="font-mono text-[11px] font-bold">
                        {c.name}{' '}
                        <span className="font-normal text-slate-500">&lt;&lt;{c.stereotype}&gt;&gt;</span>
                      </div>
                      {c.invariants.length > 0 && (
                        <div className="mt-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                          inv: {c.invariants.join(' ∧ ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  States &amp; Verification ({spec.verification.passedCount}/{spec.verification.contractCount})
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-[10px]">
                  {spec.states.map((s, i) => (
                    <div key={i} className="text-slate-700 dark:text-slate-300">
                      {s.owner}: <strong>{s.from}</strong> → <strong>{s.to}</strong> ({s.event})
                    </div>
                  ))}
                  {spec.states.length === 0 && (
                    <div className="italic text-slate-500">No explicit FSM transitions yet</div>
                  )}
                  <div className="mt-2 border-t border-slate-200 pt-1.5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    VM: {spec.verification.asmOps} ops · {spec.verification.vmCycles} cycles ·{' '}
                    {spec.verification.allContractsPass ? 'CONTRACTS PASS' : 'CHECK CONTRACTS'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'rounds' && (
          <div className="space-y-2">
            {spec.rounds.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No recursive refinement rounds recorded yet. Click <strong>Refine Round</strong> to audit invariants, edge states, and qualia splits.
              </div>
            ) : (
              spec.rounds.map((r) => (
                <div
                  key={`${r.round}_${r.timestamp}`}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0B0F17]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-bold">
                      <span>Round {r.round}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9.5px] uppercase ${
                          r.source === 'llm'
                            ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                            : r.source === 'student'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {r.source}
                        {r.model ? `:${r.model}` : ''}
                      </span>
                      <span className={r.ratified ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                        {r.score}% {r.ratified ? '· RATIFIED' : '· OPEN'}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      +{r.addedInvariants} inv · +{r.addedStates} states · +{r.addedStories} stories
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">{r.summary}</p>
                  {r.resolvedIssues.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                      {r.resolvedIssues.map((item, i) => (
                        <li key={i}>✓ {item}</li>
                      ))}
                    </ul>
                  )}
                  {r.openQuestions.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 font-mono text-[10px] text-amber-700 dark:text-amber-300">
                      {r.openQuestions.map((item, i) => (
                        <li key={i}>? {item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'markdown' && (
          <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 select-text dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
            {spec.markdown}
          </pre>
        )}
      </div>
    </section>
  );
}
