/**
 * Dedicated Specification Document & Software Contract Panel
 *
 * Displays the co-authored specification in BOTH equivalent representations:
 * - Human representation (Overview, Datum/Factum/Qualia, UML bindings, Markdown, printable HTML)
 * - LLM-equivalent representation (canonical `cqnl-llm-contract-v1` JSON + prompt bundle)
 *
 * Lifecycle:
 * - OPEN WORKING SPEC: editable/refinable until BOTH Human and AI approve.
 * - SOFTWARE CONTRACT: sealed by Human-AI quorum with deterministic CRC32/hash.
 * - Any update (or explicit Reopen) returns it to Open Working Spec until re-sealed by quorum.
 */
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileText,
  History,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ensureSpecContractFields,
  renderLlmContractJson,
  renderLlmSystemPromptBundle,
  verifySpecEquivalence,
  type SpecificationDocument,
} from '../engine/uml_spec_doc';

interface SpecDocumentPanelProps {
  spec: SpecificationDocument | null;
  refining?: boolean;
  onRefineRound?: () => void;
  onHumanApprove?: () => void;
  onAiApprove?: () => void;
  onReopenSpec?: (reason: string) => void;
  onRatify?: () => void;
  onDownloadPrintable?: () => void;
  onSendToStudio?: () => void;
  onClose?: () => void;
  compact?: boolean;
  fullHeight?: boolean;
}

type SpecTab = 'overview' | 'rounds' | 'logs' | 'markdown' | 'llm';

export function SpecDocumentPanel({
  spec: rawSpec,
  refining = false,
  onRefineRound,
  onHumanApprove,
  onAiApprove,
  onReopenSpec,
  onRatify,
  onDownloadPrintable,
  onSendToStudio,
  onClose,
  compact = false,
  fullHeight = false,
}: SpecDocumentPanelProps) {
  const [tab, setTab] = useState<SpecTab>('overview');
  const [logFilter, setLogFilter] = useState<'all' | 'info' | 'out' | 'error'>('all');
  const [copiedMode, setCopiedMode] = useState<'md' | 'json' | 'prompt' | 'logs' | null>(null);
  const [reopening, setReopening] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  const spec = useMemo(() => (rawSpec ? ensureSpecContractFields(rawSpec) : null), [rawSpec]);
  const equivalence = useMemo(() => (spec ? verifySpecEquivalence(spec) : null), [spec]);
  const llmJson = useMemo(() => (spec ? renderLlmContractJson(spec) : ''), [spec]);
  const llmPrompt = useMemo(() => (spec ? renderLlmSystemPromptBundle(spec) : ''), [spec]);
  const genLogs = spec?.generationLogs ?? [];
  const filteredLogs = useMemo(
    () => (logFilter === 'all' ? genLogs : genLogs.filter((entry) => entry.level === logFilter)),
    [genLogs, logFilter]
  );
  const logCounts = useMemo(() => {
    let info = 0;
    let out = 0;
    let error = 0;
    for (const e of genLogs) {
      if (e.level === 'info') info += 1;
      else if (e.level === 'out') out += 1;
      else if (e.level === 'error') error += 1;
    }
    return { all: genLogs.length, info, out, error };
  }, [genLogs]);
  const formattedLogsText = useMemo(() => {
    if (!spec) return '';
    const lines = [
      `# ${spec.title} — Generation & Provenance Log`,
      `# Spec ID: ${spec.id} | Version: v${spec.version} | CRC32: ${spec.semanticCrc32}`,
      `# Idea: ${spec.ideaPrompt}`,
      `# Entries: ${genLogs.length} (INFO=${logCounts.info}, OUT=${logCounts.out}, ERROR=${logCounts.error})`,
      '--------------------------------------------------------------------------------',
      ...genLogs.map((e) => {
        const actor = e.actor ? ` (${e.actor})` : '';
        const slot = e.slotId ? `#${e.slotId}` : '';
        const dur = typeof e.durationMs === 'number' ? ` [${e.durationMs}ms]` : '';
        const head = `[${e.timestamp}] #${String(e.seq).padStart(4, '0')} [${e.level.toUpperCase().padEnd(5, ' ')}] [${e.stage}${slot}]${actor}${dur} ${e.message}`;
        if (!e.detail) return head;
        return `${head}\n${e.detail
          .split(/\r?\n/)
          .map((d) => `    | ${d}`)
          .join('\n')}`;
      }),
    ];
    return `${lines.join('\n')}\n`;
  }, [spec, genLogs, logCounts]);

  const copyText = async (mode: 'md' | 'json' | 'prompt' | 'logs', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 1600);
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!spec) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5 text-slate-800 dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
            <FileText className="h-4 w-4" />
            <span>Open Working Spec / Software Contract</span>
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
          No specification drafted yet. Enter an idea on the landing page, run the UML→Scheme generator, or launch the pipeline inside Studio 5D to generate an Open Working Spec with both Human Markdown and LLM-equivalent JSON views. Once both Human and AI sign off, it seals as the <strong>Software Contract</strong>.
        </p>
      </section>
    );
  }

  const isSealed = spec.status === 'contract_sealed' && Boolean(spec.contractSeal);
  const humanApproveFn = onHumanApprove ?? onRatify;

  const handleConfirmReopen = () => {
    if (!onReopenSpec) return;
    onReopenSpec(reopenReason.trim() || 'Update required — reopened for co-authored revision');
    setReopenReason('');
    setReopening(false);
  };

  return (
    <section
      className={`flex flex-col rounded-xl border bg-white text-slate-900 dark:bg-[#0E131D] dark:text-slate-100 ${
        fullHeight ? 'h-full min-h-0' : ''
      } ${
        isSealed
          ? 'border-emerald-400/70 dark:border-emerald-500/50'
          : 'border-slate-200 dark:border-slate-800'
      } ${compact ? 'p-2.5' : 'p-2.5 sm:p-3'}`}
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {isSealed ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <FileText className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            )}
            <h2 className="truncate font-mono text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
              {spec.title}
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                isSealed
                  ? 'border border-emerald-400/60 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'border border-amber-400/60 bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {isSealed ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
              {isSealed ? 'Software Contract' : 'Open Working Spec'}
            </span>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              v{spec.version} · {spec.ratificationScore}%
            </span>
            {equivalence && (
              <span
                title={`Human Markdown and LLM JSON equivalence check: ${equivalence.semanticHash}`}
                className={`font-mono text-[10px] font-semibold ${
                  equivalence.equivalent
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {equivalence.equivalent
                  ? `≡ LLM ${spec.semanticCrc32}`
                  : '≠ LLM DRIFT'}
              </span>
            )}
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

      {/* Human-AI Quorum Contract Strip */}
      <div
        className={`mt-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
          isSealed
            ? 'border-emerald-300/80 bg-emerald-50/70 dark:border-emerald-500/40 dark:bg-emerald-500/10'
            : 'border-amber-300/70 bg-amber-50/60 dark:border-amber-500/35 dark:bg-amber-500/10'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
          <span className="font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Quorum
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${
              spec.quorum.humanApproved
                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <UserCheck className="h-3 w-3" />
            Human: {spec.quorum.humanApproved ? spec.quorum.humanSigner || 'signed' : 'pending'}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${
              spec.quorum.aiApproved
                ? 'bg-violet-500/15 text-violet-800 dark:text-violet-200'
                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <Bot className="h-3 w-3" />
            AI: {spec.quorum.aiApproved ? spec.quorum.aiSigner || 'signed' : 'pending'}
          </span>
          {isSealed && spec.contractSeal && (
            <span className="text-[10px] text-emerald-800 dark:text-emerald-300">
              Sealed {spec.contractSeal.crc32}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isSealed && onAiApprove && !spec.quorum.aiApproved && (
            <button
              type="button"
              onClick={onAiApprove}
              className="inline-flex items-center gap-1 rounded border border-violet-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-violet-800 hover:bg-violet-50 dark:border-violet-500/40 dark:bg-[#0B0F17] dark:text-violet-200 dark:hover:bg-violet-500/20"
            >
              <Bot className="h-3 w-3" />
              <span>AI Verify &amp; Co-Sign</span>
            </button>
          )}
          {!isSealed && humanApproveFn && !spec.quorum.humanApproved && (
            <button
              type="button"
              onClick={humanApproveFn}
              className="inline-flex items-center gap-1 rounded border border-emerald-400 bg-emerald-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>{spec.quorum.aiApproved ? 'Human Sign & Seal Contract' : 'Human Approve'}</span>
            </button>
          )}
          {isSealed && onReopenSpec && !reopening && (
            <button
              type="button"
              onClick={() => setReopening(true)}
              className="inline-flex items-center gap-1 rounded border border-amber-400/70 bg-white px-2 py-1 text-[10.5px] font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-500/50 dark:bg-[#0B0F17] dark:text-amber-300 dark:hover:bg-amber-500/20"
            >
              <Unlock className="h-3 w-3" />
              <span>Reopen for Update</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Reopen Reason Form (no window.prompt) */}
      {reopening && onReopenSpec && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-2 dark:border-amber-500/40 dark:bg-amber-500/10">
          <input
            type="text"
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirmReopen();
              if (e.key === 'Escape') setReopening(false);
            }}
            placeholder="Reason for reopening Software Contract (e.g., add fail-safe sensor pin)…"
            aria-label="Reason for reopening Software Contract"
            className="min-w-[200px] flex-1 rounded border border-amber-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:outline-none dark:border-amber-500/40 dark:bg-[#0B0F17] dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleConfirmReopen}
            className="rounded bg-amber-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-amber-700"
          >
            Convert to Open Spec
          </button>
          <button
            type="button"
            onClick={() => setReopening(false)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Readiness Progress + Hardware Preset Strip */}
      <div className="mt-1.5 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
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
      <div className="mt-2 flex shrink-0 flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-[#0B0F17]">
          {(
            [
              { id: 'overview', label: 'Overview & Qualia', icon: FileText },
              { id: 'rounds', label: `History (${spec.rounds.length})`, icon: History },
              { id: 'logs', label: `Logs (${genLogs.length})`, icon: ScrollText },
              { id: 'markdown', label: 'Human MD', icon: Copy },
              { id: 'llm', label: 'LLM Spec', icon: Braces },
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
              title={isSealed ? 'Refining reopens this Software Contract as an Open Working Spec' : 'Run a critique & refinement round'}
              className="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200"
            >
              {refining ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              <span>{refining ? 'Refining…' : isSealed ? 'Refine (Reopens)' : 'Refine Round'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void copyText('md', spec.markdown)}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {copiedMode === 'md' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            <span>{copiedMode === 'md' ? 'Copied' : 'Copy MD'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(`${spec.id || 'specification'}_v${spec.version}.md`, spec.markdown, 'text/markdown;charset=utf-8')
            }
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            <Download className="h-3 w-3" />
            <span>.md</span>
          </button>
          {onDownloadPrintable && (
            <button
              type="button"
              onClick={onDownloadPrintable}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              <Printer className="h-3 w-3" />
              <span>Print</span>
            </button>
          )}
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
      <div className={`mt-2 min-h-0 flex-1 overflow-y-auto ${fullHeight ? '' : compact ? 'max-h-[420px]' : 'max-h-[68vh]'}`}>
        {tab === 'overview' && (
          <div className="space-y-2 text-xs">
            {/* Prose Preamble */}
            <div className="rounded-lg border border-sky-200/80 bg-sky-50/40 p-3 dark:border-sky-500/30 dark:bg-sky-500/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
                  Preamble &amp; Provenance Narrative
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('logs')}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-sky-700 hover:underline dark:text-sky-300"
                >
                  <ScrollText className="h-3 w-3" />
                  <span>View {genLogs.length} generation log{genLogs.length === 1 ? '' : 's'}</span>
                </button>
              </div>
              <div className="mt-1.5 space-y-2 text-[11.5px] leading-relaxed text-slate-800 dark:text-slate-200">
                {spec.prosePreamble
                  .split(/\n\n+/)
                  .filter((p) => p.trim().length > 0)
                  .map((paragraph, idx) => (
                    <p key={idx} className="break-words">
                      {paragraph}
                    </p>
                  ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Executive Summary
              </h3>
              <p className="mt-1 leading-relaxed text-slate-800 dark:text-slate-200">
                {spec.executiveSummary}
              </p>
              <div className="mt-2 break-words font-mono text-[10px] text-slate-500 dark:text-slate-400">
                Idea: &ldquo;{spec.ideaPrompt}&rdquo;
              </div>
              <div className="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                Scope: {spec.classes.length} classes · {spec.relations.length} relations · {spec.states.length} transitions · {spec.bindings.length} bindings · {spec.stories.storyCount} user stories · {spec.rounds.length} rounds · {genLogs.length} logs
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
                    spec.stories.datum.map((d, i) => <li key={i} className="break-words leading-relaxed">• {d}</li>)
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
                    spec.stories.factum.map((f, i) => <li key={i} className="break-words leading-relaxed">• {f}</li>)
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
                    spec.stories.qualia.map((q, i) => <li key={i} className="break-words leading-relaxed">• {q}</li>)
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
                  <div key={i} className="leading-relaxed break-words">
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
                      <th className="px-2.5 py-1.5">Grounding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {spec.bindings.map((b) => (
                      <tr key={b.partId}>
                        <td className="px-2.5 py-1.5 align-top font-semibold">{b.label} ({b.partId})</td>
                        <td className="px-2.5 py-1.5 align-top uppercase">{b.hwKind}</td>
                        <td className="px-2.5 py-1.5 align-top">{b.pins}</td>
                        <td className="px-2.5 py-1.5 align-top text-slate-600 dark:text-slate-300">{b.role}</td>
                        <td className="px-2.5 py-1.5 align-top break-words text-slate-600 dark:text-slate-300">{b.datumSource}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Classes, Attributes, Operations, Relations & Invariants */}
            <div className="grid gap-2 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Classes, Members &amp; Invariants ({spec.classes.length})
                </div>
                <div className="mt-1.5 space-y-1.5">
                  {spec.classes.map((c) => (
                    <div key={c.name} className="rounded border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-[#0E131D]">
                      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[11px] font-bold">
                        <span>
                          {c.name}{' '}
                          <span className="font-normal text-slate-500">&lt;&lt;{c.stereotype}&gt;&gt;</span>
                        </span>
                        <span className="text-[9.5px] font-normal text-slate-500">
                          core {c.core} · slot {c.threadSlot}
                        </span>
                      </div>
                      {c.attributes.length > 0 && (
                        <div className="mt-1 break-words font-mono text-[10px] text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-slate-500">attr:</span> {c.attributes.join('; ')}
                        </div>
                      )}
                      {c.operations.length > 0 && (
                        <div className="mt-0.5 break-words font-mono text-[10px] text-sky-800 dark:text-sky-300">
                          <span className="font-semibold text-slate-500">ops:</span> {c.operations.join('; ')}
                        </div>
                      )}
                      {c.invariants.length > 0 && (
                        <div className="mt-0.5 break-words font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                          <span className="font-semibold text-slate-500">inv:</span> {c.invariants.join(' ∧ ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {spec.relations.length > 0 && (
                  <div className="mt-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                    <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      Relations ({spec.relations.length})
                    </div>
                    <ul className="mt-1 space-y-0.5 font-mono text-[10px] text-slate-700 dark:text-slate-300">
                      {spec.relations.map((r, i) => (
                        <li key={i} className="break-words">
                          • {r.from} --({r.kind}: {r.label})--&gt; {r.to}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                  <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    State Transitions ({spec.states.length})
                  </div>
                  <div className="mt-1.5 space-y-1 font-mono text-[10px]">
                    {spec.states.map((s, i) => (
                      <div key={i} className="break-words rounded border border-slate-200/70 bg-white px-2 py-1 text-slate-700 dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-300">
                        <strong>{s.owner}</strong>: <code>{s.from}</code> → <code>{s.to}</code> on <strong>{s.event}</strong>
                        <span className="text-slate-500"> [guard: {s.guard}]</span>
                        <span className="text-sky-700 dark:text-sky-300"> ⇒ {s.action}</span>
                      </div>
                    ))}
                    {spec.states.length === 0 && (
                      <div className="italic text-slate-500">No explicit FSM transitions yet</div>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                  <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    Verification, Boundaries &amp; Non-Claims ({spec.verification.passedCount}/{spec.verification.contractCount})
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-700 dark:text-slate-300">
                    VM: {spec.verification.asmOps} ops · {spec.verification.vmCycles} cycles · output=[{spec.verification.vmOutput.join(', ')}] ·{' '}
                    <strong className={spec.verification.allContractsPass ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}>
                      {spec.verification.allContractsPass ? 'CONTRACTS PASS' : 'CHECK CONTRACTS'}
                    </strong>
                  </div>
                  <ul className="mt-1.5 space-y-0.5 font-mono text-[10px] text-emerald-800 dark:text-emerald-300">
                    {spec.verification.boundaryChecks.map((b, i) => (
                      <li key={i} className="break-words">✓ {b}</li>
                    ))}
                  </ul>
                  <ul className="mt-1.5 space-y-0.5 border-t border-slate-200 pt-1.5 font-mono text-[10px] text-amber-800 dark:border-slate-800 dark:text-amber-300">
                    {spec.verification.nonClaims.map((n, i) => (
                      <li key={i} className="break-words">! Non-claim: {n}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'rounds' && (
          <div className="space-y-2">
            {spec.reopenHistory.length > 0 && (
              <div className="rounded-lg border border-amber-300/70 bg-amber-50/60 p-2.5 dark:border-amber-500/40 dark:bg-amber-500/10">
                <div className="font-mono text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                  Contract Reopen Log ({spec.reopenHistory.length})
                </div>
                <ul className="mt-1 space-y-1 font-mono text-[10px] text-amber-950 dark:text-amber-200">
                  {spec.reopenHistory.map((ev, i) => (
                    <li key={`${ev.fromVersion}_${i}`}>
                      v{ev.fromVersion} (seal {ev.previousSealCrc32}) reopened by {ev.reopenedBy}: {ev.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {spec.rounds.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No recursive refinement rounds recorded yet. Click <strong>Refine Round</strong> or complete Human-AI quorum above to seal the Software Contract.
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
                        {r.score}% {r.ratified ? '· SEALED' : '· OPEN'}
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

        {tab === 'logs' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0B0F17]">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', label: `All (${logCounts.all})` },
                    { id: 'info', label: `Info (${logCounts.info})` },
                    { id: 'out', label: `Out (${logCounts.out})` },
                    { id: 'error', label: `Error (${logCounts.error})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLogFilter(item.id)}
                    className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                      logFilter === item.id
                        ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void copyText('logs', formattedLogsText)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200"
                >
                  {copiedMode === 'logs' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedMode === 'logs' ? 'Copied' : 'Copy Log'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `${spec.id || 'spec'}_v${spec.version}_provenance.log`,
                      formattedLogsText,
                      'text/plain;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200"
                >
                  <Download className="h-3 w-3" />
                  <span>.log</span>
                </button>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No {logFilter === 'all' ? '' : `${logFilter.toUpperCase()} `}generation log entries recorded yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredLogs.map((entry) => (
                  <div
                    key={`${entry.seq}_${entry.timestamp}`}
                    className={`rounded-lg border p-2.5 font-mono text-[10.5px] ${
                      entry.level === 'error'
                        ? 'border-rose-300/80 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-500/10'
                        : entry.level === 'out'
                          ? 'border-emerald-300/70 bg-emerald-50/60 dark:border-emerald-500/35 dark:bg-emerald-500/10'
                          : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#0B0F17]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400">
                        #{String(entry.seq).padStart(4, '0')}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${
                          entry.level === 'error'
                            ? 'bg-rose-500/20 text-rose-800 dark:text-rose-200'
                            : entry.level === 'out'
                              ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                              : 'bg-sky-500/15 text-sky-800 dark:text-sky-200'
                        }`}
                      >
                        {entry.level}
                      </span>
                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                        {entry.stage}
                        {entry.slotId ? `#${entry.slotId}` : ''}
                      </span>
                      {entry.actor && (
                        <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[9.5px] text-violet-800 dark:text-violet-200">
                          {entry.actor}
                        </span>
                      )}
                      {typeof entry.durationMs === 'number' && (
                        <span className="text-[9.5px] text-slate-500">{entry.durationMs}ms</span>
                      )}
                      <span className="ml-auto text-[9.5px] text-slate-400">
                        {entry.timestamp}
                      </span>
                    </div>
                    <div className="mt-1 break-words font-sans text-[11.5px] text-slate-900 dark:text-slate-100">
                      {entry.message}
                    </div>
                    {entry.detail && (
                      <pre className="mt-1.5 whitespace-pre-wrap break-words rounded border border-slate-200/80 bg-white/80 p-2 font-mono text-[10px] leading-relaxed text-slate-700 select-text dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-300">
                        {entry.detail}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'markdown' && (
          <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 select-text dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
            {spec.markdown}
          </pre>
        )}

        {tab === 'llm' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 font-mono text-[10.5px] dark:border-sky-500/30 dark:bg-sky-500/10">
              <div className="flex flex-wrap items-center gap-2 text-sky-900 dark:text-sky-200">
                <span className="font-bold">cqnl-llm-contract-v1</span>
                <span>·</span>
                <span>
                  Equivalence:{' '}
                  <strong className={equivalence?.equivalent ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'}>
                    {equivalence?.equivalent ? `VERIFIED (${spec.semanticCrc32})` : 'DRIFT'}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void copyText('prompt', llmPrompt)}
                  className="inline-flex items-center gap-1 rounded border border-violet-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-violet-800 hover:bg-violet-50 dark:border-violet-500/40 dark:bg-[#0B0F17] dark:text-violet-200"
                >
                  {copiedMode === 'prompt' ? <Check className="h-3 w-3 text-emerald-500" /> : <Bot className="h-3 w-3" />}
                  <span>{copiedMode === 'prompt' ? 'Prompt Copied' : 'Copy LLM Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void copyText('json', llmJson)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                >
                  {copiedMode === 'json' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedMode === 'json' ? 'JSON Copied' : 'Copy JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `${spec.id || 'contract'}_v${spec.version}.llm.json`,
                      llmJson,
                      'application/json;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                >
                  <Download className="h-3 w-3" />
                  <span>.llm.json</span>
                </button>
              </div>
            </div>
            <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[10.5px] leading-relaxed text-slate-800 select-text dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
              {llmJson}
            </pre>
          </div>
        )}
      </div>
    </section>
  );
}
