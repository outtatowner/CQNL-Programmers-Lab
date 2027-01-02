/**
 * PipelineProgressModal — Live recursive generation progress & 'thinking' buffer.
 *
 * Shows:
 *   - Overall stage progress & per-stage recursive step counts (e.g. 2/3)
 *   - Live ticking elapsed timer so slow local Ollama runs always show activity
 *   - Real-time streamed Ollama `thinking` reasoning buffer + raw JSON output stream
 *   - `/dev/fb` Visual Verifier result preview (PNG snapshot, issues, HTTP wrapper link)
 *   - Clean Stop / Cancel abort control
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  FileJson,
  FileText,
  Globe,
  Loader2,
  Monitor,
  Network,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import type { PipelineStageId, PipelineStageStatus } from '../engine/recursive_pipeline';
import type {
  ConfigurableStageKey,
  PipelineStepSlot,
  StageRecursionConfig,
} from '../engine/ollama_config';
import type { VisualVerificationResult } from '../engine/visual_fb_verifier';
import {
  countDebugLogByLevel,
  downloadDebugLogFile,
  filterDebugLog,
  formatDebugLogText,
  type PipelineDebugLogEntry,
  type PipelineDebugLogLevel,
} from '../engine/pipeline_debug_log';
import {
  downloadAllStepsTuningBundleJson,
  downloadAllStepsTuningMarkdown,
  downloadSingleStepTuningJson,
  formatSingleStepTuningJson,
  type StepTuningRecord,
} from '../engine/step_tuning_log';
import type { SpecialistHandoff } from '../engine/specialist_bus';
import type { SpecQueryRewriteResult } from '../engine/spec_query_rewrite';
import type { QuorumDecision, QuorumInterposerState } from '../engine/llm_interposer';

export interface ThinkingBufferEntry {
  id: number;
  stage: PipelineStageId;
  step: number;
  kind: 'thinking' | 'token' | 'note';
  text: string;
}

export interface PipelineProgressModalProps {
  open: boolean;
  running: boolean;
  title?: string;
  idea: string;
  chip?: string;
  profile?: string;
  modelLabel: string;
  stageSteps: StageRecursionConfig;
  pipelineSteps?: PipelineStepSlot[];
  /** When true, render strictly the emitted stages (used by Build / Handler / Lisp / 6NF modal runs). */
  exactStages?: boolean;
  stages: PipelineStageStatus[];
  thinkingLog: string;
  tokenLog: string;
  specReview?: SpecQueryRewriteResult | null;
  existingSpecVersion?: number | null;
  visualReport?: VisualVerificationResult | null;
  handoffs?: SpecialistHandoff[];
  debugLogEnabled?: boolean;
  debugLogEntries?: PipelineDebugLogEntry[];
  stepTuningRecords?: StepTuningRecord[];
  startedAtMs: number;
  error?: string | null;
  onStop?: () => void;
  onClose: () => void;
  onOpenResult?: () => void;
  openResultLabel?: string;
  /** Optional Quorum Interposer gate status & interactive human sign-off controls. */
  quorumState?: QuorumInterposerState | null;
  attachedTeamLabel?: string;
  awaitingDecision?: boolean;
  onQuorumDecision?: (decision: QuorumDecision) => void;
}

const ORDERED_STAGES: ReadonlyArray<{ id: PipelineStageId; title: string }> = [
  { id: 'init', title: '() Preset' },
  { id: 'spec_review', title: 'Spec Review & CQNL' },
  { id: 'uml_draft', title: 'UML Draft' },
  { id: 'uml_critique', title: 'Spec Critique' },
  { id: 'ux_pre_layout', title: 'UX Pre Layout' },
  { id: 'ui_synthesize', title: 'UI & Sensors' },
  { id: 'logic_synthesize', title: 'Lisp & Handlers' },
  { id: 'ux_post_tidy', title: 'UX Post Tidy' },
  { id: 'data_synthesize', title: '6NF Data' },
  { id: 'visual_verify', title: 'Visual Verify (/dev/fb)' },
  { id: 'materialize', title: 'Studio 5D' },
];

const STAGE_TITLE_BY_KEY: Record<ConfigurableStageKey, string> = {
  uml_draft: 'UML Draft',
  uml_critique: 'Spec Critique',
  ux_pre_layout: 'UX Pre Layout',
  ui_synthesize: 'UI & Sensors',
  logic_synthesize: 'Lisp & Handlers',
  ux_post_tidy: 'UX Post Tidy',
  data_synthesize: '6NF Data',
  visual_verify: 'Visual Verify (/dev/fb)',
  multimedia_architect: 'Multimedia (P4)',
  edge_compute_architect: 'Edge Compute / EPOC',
};

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PipelineProgressModal({
  open,
  running,
  title,
  idea,
  chip,
  profile,
  modelLabel,
  stageSteps,
  pipelineSteps,
  exactStages = false,
  stages,
  thinkingLog,
  tokenLog,
  specReview,
  existingSpecVersion,
  visualReport,
  handoffs = [],
  debugLogEnabled = false,
  debugLogEntries = [],
  stepTuningRecords = [],
  startedAtMs,
  error,
  onStop,
  onClose,
  onOpenResult,
  openResultLabel = 'Open in Studio 5D',
  quorumState,
  attachedTeamLabel,
  awaitingDecision = false,
  onQuorumDecision,
}: PipelineProgressModalProps) {
  const [tab, setTab] = useState<'thinking' | 'tokens' | 'tuning' | 'visual' | 'handoffs' | 'debug'>('thinking');
  const [selectedTuningSlotId, setSelectedTuningSlotId] = useState<string | null>(null);
  const [tuningJsonView, setTuningJsonView] = useState<'cumulative' | 'delta'>('cumulative');
  const [debugFilter, setDebugFilter] = useState<PipelineDebugLogLevel | 'all'>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const [savedLogName, setSavedLogName] = useState<string | null>(null);
  const [savedTuningNotice, setSavedTuningNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const bufRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (!open || !running) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [open, running]);

  useEffect(() => {
    if (!autoScroll || !bufRef.current) return;
    bufRef.current.scrollTop = bufRef.current.scrollHeight;
  }, [thinkingLog, tokenLog, debugLogEntries, debugFilter, tab, autoScroll]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !running) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, running, onClose]);

  const stageSummary = useMemo(() => {
    if (exactStages) {
      return stages.map((st) => ({
        key: st.slotId ?? `${st.stage}_${st.step ?? 0}_${st.round ?? 0}`,
        id: st.stage,
        title: st.label,
        latest: st,
        totalPlanned: st.totalSteps ?? 1,
        stepDone: st.state === 'done' || st.state === 'fallback' || st.state === 'aborted' ? (st.step ?? 1) : 0,
        assignedModel: st.model,
      }));
    }

    const activeCustom = (pipelineSteps ?? []).filter((s) => s.enabled !== false);
    if (activeCustom.length > 0) {
      const items: Array<{
        key: string;
        id: PipelineStageId;
        title: string;
        latest?: PipelineStageStatus;
        totalPlanned: number;
        stepDone: number;
        assignedModel?: string;
      }> = [];

      const initStatus = stages.find((s) => s.slotId === '__init__' || s.stage === 'init');
      items.push({
        key: '__init__',
        id: 'init',
        title: '() Preset',
        latest: initStatus,
        totalPlanned: 1,
        stepDone: initStatus ? 1 : 0,
      });

      const specReviewStatus = stages.find(
        (s) => s.slotId === '__spec_review__' || s.stage === 'spec_review'
      );
      if (specReviewStatus || (running && existingSpecVersion)) {
        items.push({
          key: '__spec_review__',
          id: 'spec_review',
          title: 'Spec Review & CQNL',
          latest: specReviewStatus,
          totalPlanned: 1,
          stepDone:
            specReviewStatus &&
            (specReviewStatus.state === 'done' ||
              specReviewStatus.state === 'fallback' ||
              specReviewStatus.state === 'aborted')
              ? 1
              : 0,
          assignedModel: specReviewStatus?.model,
        });
      }

      const totals: Partial<Record<ConfigurableStageKey, number>> = {};
      for (const slot of activeCustom) {
        totals[slot.stage] = (totals[slot.stage] ?? 0) + 1;
      }
      const seen: Partial<Record<ConfigurableStageKey, number>> = {};
      activeCustom.forEach((slot) => {
        const occ = (seen[slot.stage] ?? 0) + 1;
        seen[slot.stage] = occ;
        const matched = stages.find((s) => s.slotId === slot.id);
        items.push({
          key: slot.id,
          id: slot.stage,
          title: slot.label?.trim() || STAGE_TITLE_BY_KEY[slot.stage],
          latest: matched,
          totalPlanned: totals[slot.stage] ?? 1,
          stepDone: matched ? occ : 0,
          assignedModel: matched?.model || slot.model,
        });
      });

      const matStatus = stages.find((s) => s.slotId === '__materialize__' || s.stage === 'materialize');
      items.push({
        key: '__materialize__',
        id: 'materialize',
        title: 'Studio 5D',
        latest: matStatus,
        totalPlanned: 1,
        stepDone: matStatus ? 1 : 0,
      });
      return items;
    }

    return ORDERED_STAGES.filter((meta) => meta.id !== 'spec_review' || stages.some((s) => s.stage === 'spec_review') || (running && existingSpecVersion)).map((meta) => {
      const matches = stages.filter((s) => s.stage === meta.id);
      const latest = matches[matches.length - 1];
      const totalPlanned =
        meta.id === 'init' || meta.id === 'spec_review' || meta.id === 'materialize'
          ? 1
          : (stageSteps[meta.id as keyof StageRecursionConfig] ?? 1);
      return {
        key: meta.id,
        id: meta.id,
        title: meta.title,
        latest,
        totalPlanned,
        stepDone: latest?.step ?? 0,
        assignedModel: latest?.model,
      };
    });
  }, [exactStages, existingSpecVersion, running, stages, stageSteps, pipelineSteps]);

  const completedStages = stageSummary.filter(
    (s) =>
      s.latest?.state === 'done' ||
      s.latest?.state === 'fallback' ||
      s.latest?.state === 'aborted'
  ).length;
  const activeStage = stageSummary.find(
    (s) => s.latest?.state === 'running' || s.latest?.state === 'streaming'
  );
  const progressPct = Math.min(
    100,
    Math.round(
      ((completedStages + (activeStage ? 0.5 : 0)) / Math.max(1, stageSummary.length)) * 100
    )
  );

  const elapsedMs = Math.max(0, (running ? nowMs : Math.max(nowMs, startedAtMs)) - startedAtMs);

  const debugCounts = useMemo(() => countDebugLogByLevel(debugLogEntries), [debugLogEntries]);
  const filteredDebugEntries = useMemo(
    () => filterDebugLog(debugLogEntries, debugFilter),
    [debugLogEntries, debugFilter]
  );
  const stepsSummary = useMemo(() => {
    if (pipelineSteps && pipelineSteps.length > 0) {
      return pipelineSteps
        .filter((s) => s.enabled !== false)
        .map((s) => (s.model ? `${s.stage}(${s.model})` : s.stage))
        .join(' -> ');
    }
    return `uml_draft:${stageSteps.uml_draft} -> uml_critique:${stageSteps.uml_critique} -> ux_pre_layout:${stageSteps.ux_pre_layout} -> ui_synthesize:${stageSteps.ui_synthesize} -> logic_synthesize:${stageSteps.logic_synthesize} -> ux_post_tidy:${stageSteps.ux_post_tidy} -> data_synthesize:${stageSteps.data_synthesize} -> visual_verify:${stageSteps.visual_verify}`;
  }, [pipelineSteps, stageSteps]);

  const debugLogMeta = useMemo(
    () => ({
      idea: idea || 'Interactive ESP32 Studio App',
      chip,
      profile,
      modelLabel,
      stepsSummary,
      startedAtIso: startedAtMs > 0 ? new Date(startedAtMs).toISOString() : undefined,
    }),
    [chip, idea, modelLabel, profile, startedAtMs, stepsSummary]
  );

  const tuningBySlotId = useMemo(() => {
    const map = new Map<string, StepTuningRecord>();
    for (const r of stepTuningRecords) {
      map.set(r.slotId, r);
    }
    return map;
  }, [stepTuningRecords]);

  const selectedTuningRecord = useMemo(() => {
    if (stepTuningRecords.length === 0) return null;
    if (selectedTuningSlotId && tuningBySlotId.has(selectedTuningSlotId)) {
      return tuningBySlotId.get(selectedTuningSlotId) ?? null;
    }
    return stepTuningRecords[stepTuningRecords.length - 1] ?? null;
  }, [selectedTuningSlotId, stepTuningRecords, tuningBySlotId]);

  const tuningExportMeta = useMemo(
    () => ({
      title: title || 'CQNL Pipeline Run',
      idea: idea || 'Interactive ESP32 Studio App',
      chip,
      profile,
      modelLabel,
    }),
    [chip, idea, modelLabel, profile, title]
  );

  const activeBuffer =
    tab === 'thinking'
      ? thinkingLog
      : tab === 'debug'
        ? formatDebugLogText(filteredDebugEntries, debugLogMeta)
        : tab === 'tuning' && selectedTuningRecord
          ? formatSingleStepTuningJson(selectedTuningRecord, tuningExportMeta)
          : tokenLog;

  const handleSaveLog = () => {
    const filename = downloadDebugLogFile(debugLogEntries, debugLogMeta);
    setSavedLogName(filename);
    window.setTimeout(() => setSavedLogName(null), 2500);
  };

  const flashTuningNotice = (msg: string) => {
    setSavedTuningNotice(msg);
    window.setTimeout(() => setSavedTuningNotice(null), 2500);
  };

  const handleSaveAllTuningJson = () => {
    if (stepTuningRecords.length === 0) return;
    const filename = downloadAllStepsTuningBundleJson(stepTuningRecords, tuningExportMeta);
    flashTuningNotice(`Saved ${filename}`);
  };

  const handleSaveAllTuningMarkdown = () => {
    if (stepTuningRecords.length === 0) return;
    const filename = downloadAllStepsTuningMarkdown(stepTuningRecords, tuningExportMeta);
    flashTuningNotice(`Saved ${filename}`);
  };

  const handleSaveSingleStep = (rec: StepTuningRecord) => {
    const filename = downloadSingleStepTuningJson(rec, tuningExportMeta);
    flashTuningNotice(`Saved ${filename}`);
  };

  const isSafeExternalUrl = (raw: string): boolean => {
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeBuffer || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard blocked */
    }
  };

  if (!open) return null;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recursive LLM generation progress"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-1.5 sm:p-2"
    >
      <div className="flex h-[96vh] max-h-[96vh] w-[98vw] max-w-none flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#0B0F17] text-slate-100 shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F141F] px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {running ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-400" />
              ) : error ? (
                <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <h2 className="truncate font-mono text-sm font-bold text-slate-100">
                {running
                  ? `${title ? `${title} · ` : 'Computing: '}${activeStage?.title ?? 'Starting…'}`
                  : error
                    ? `${title ?? 'Pipeline'} interrupted`
                    : title
                      ? `${title} Complete`
                      : 'Recursive Generation Complete'}
              </h2>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300 tabular-nums">
                {formatElapsed(elapsedMs)}
              </span>
              <span className="rounded bg-violet-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-300">
                {modelLabel}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-slate-400">
              {idea || 'Interactive ESP32 Studio App'} ·{' '}
              {existingSpecVersion ? `Spec v${existingSpecVersion} active · ` : ''}
              {exactStages
                ? `${stageSummary.length} staged step(s)`
                : pipelineSteps && pipelineSteps.length > 0
                  ? `${pipelineSteps.filter((s) => s.enabled !== false).length} custom team steps`
                  : `Steps: ${stageSteps.uml_draft}/${stageSteps.uml_critique}/${stageSteps.ux_pre_layout}/${stageSteps.ui_synthesize}/${stageSteps.logic_synthesize}/${stageSteps.ux_post_tidy}/${stageSteps.data_synthesize}/${stageSteps.visual_verify}`}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {stepTuningRecords.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleSaveAllTuningJson}
                  title={
                    savedTuningNotice ||
                    'Save all steps (thinking logs + JSON outputs + web searches) as a .json team tuning bundle'
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/50 bg-sky-500/15 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  <FileJson className="h-3.5 w-3.5" />
                  {savedTuningNotice ? 'Saved!' : 'Save Tuning JSON'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveAllTuningMarkdown}
                  title="Save readable Markdown tuning dossier pairing every step's thinking log and JSON output"
                  className="inline-flex items-center gap-1 rounded-md border border-violet-500/45 bg-violet-500/15 px-2 py-1.5 font-mono text-[11px] font-semibold text-violet-200 hover:bg-violet-500/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  .md
                </button>
              </>
            )}
            {debugLogEnabled && (
              <button
                type="button"
                onClick={handleSaveLog}
                disabled={debugLogEntries.length === 0}
                title={
                  savedLogName
                    ? `Saved ${savedLogName}`
                    : 'Save append-only debug log (error/info/out) to a .log file'
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {savedLogName ? 'Saved .log' : 'Save Log'}
              </button>
            )}
            {running && onStop && (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/50 bg-rose-500/15 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            )}
            {!running && onOpenResult && (
              <button
                type="button"
                onClick={() => {
                  onOpenResult();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
              >
                <Check className="h-3.5 w-3.5" />
                {openResultLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close progress modal"
              className="rounded-md border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Overall progress bar */}
        <div className="border-b border-slate-800 bg-[#0E131D] px-4 py-2">
          <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
            <span>
              {completedStages}/{stageSummary.length} steps completed
              {activeStage?.latest?.detail ? ` · ${activeStage.latest.detail}` : ''}
            </span>
            <span className="font-semibold text-sky-300 tabular-nums">{progressPct}%</span>
          </div>
          <progress
            value={progressPct}
            max={100}
            aria-label="Pipeline progress"
            className="h-1.5 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-sky-400 [&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-sky-400"
          />
        </div>

        {/* Quorum Interposer Gate Banner */}
        {quorumState && (
          <div
            role="status"
            aria-label="Quorum interposer gate"
            className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 font-mono text-[10.5px] ${
              quorumState.status === 'awaiting_human'
                ? 'border-amber-500/40 bg-amber-950/35 text-amber-100'
                : quorumState.status === 'quorum_reached' || quorumState.status === 'human_override'
                  ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
                  : quorumState.status === 'cancelled' || quorumState.status === 'denied'
                    ? 'border-rose-500/35 bg-rose-950/25 text-rose-100'
                    : 'border-slate-800 bg-[#0D1320] text-slate-200'
            }`}
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-violet-200">
                  {attachedTeamLabel || `${quorumState.teamShortName} · ${quorumState.memberLabel}`}
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] text-slate-300">
                  Interposer: {quorumState.interposerTeamName} · {quorumState.interposerMemberLabel}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                    quorumState.humanApproved
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  Human: {quorumState.humanApproved ? 'YES' : 'WAIT'}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                    !quorumState.llmPresent
                      ? 'bg-slate-700/80 text-slate-300'
                      : quorumState.aiApproved
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : quorumState.status === 'voting'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  AI: {!quorumState.llmPresent ? 'OFFLINE' : quorumState.aiApproved ? `YES${quorumState.confidence !== undefined ? ` (${quorumState.confidence}%)` : ''}` : quorumState.status === 'voting' ? 'VOTING…' : 'HOLD'}
                </span>
              </div>
              <div className="text-[10.5px] leading-snug text-slate-200">
                {quorumState.rationale}
              </div>
              {quorumState.risks.length > 0 && (
                <div className="flex flex-wrap gap-1 text-[9.5px] text-amber-300">
                  {quorumState.risks.map((risk, i) => (
                    <span key={i} className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5">
                      Risk: {risk}
                    </span>
                  ))}
                </div>
              )}
              {quorumState.constraints.length > 0 && (
                <div className="flex flex-wrap gap-1 text-[9.5px] text-sky-300">
                  {quorumState.constraints.slice(0, 4).map((c, i) => (
                    <span key={i} className="rounded border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {awaitingDecision && onQuorumDecision && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onQuorumDecision('approve')}
                  className="rounded-md bg-emerald-500 px-2.5 py-1 font-mono text-[10.5px] font-bold text-slate-950 hover:bg-emerald-400"
                >
                  Approve &amp; Proceed
                </button>
                <button
                  type="button"
                  onClick={() => onQuorumDecision('retry')}
                  className="rounded-md border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  Retry Quorum
                </button>
                <button
                  type="button"
                  onClick={() => onQuorumDecision('cancel')}
                  className="rounded-md border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[290px_minmax(0,1fr)]">
          {/* Left: Stage stepper */}
          <aside className="overflow-y-auto border-b border-slate-800 bg-[#0D121B] p-3 md:border-b-0 md:border-r">
            <div className="mb-2 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Staged Execution</span>
              {stepTuningRecords.length > 0 && (
                <span className="font-normal normal-case text-slate-500">Click step to inspect</span>
              )}
            </div>
            <div className="space-y-1.5">
              {stageSummary.map((st) => {
                const state = st.latest?.state;
                const isActive = state === 'running' || state === 'streaming';
                const stepRec = tuningBySlotId.get(st.key);
                const isSelected = tab === 'tuning' && selectedTuningRecord?.slotId === st.key;
                return (
                  <div
                    key={st.key}
                    onClick={() => {
                      if (stepRec) {
                        setSelectedTuningSlotId(stepRec.slotId);
                        setTab('tuning');
                      }
                    }}
                    className={`rounded-lg border px-2.5 py-2 transition-colors ${
                      stepRec ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50'
                        : isActive
                          ? 'border-sky-500/60 bg-sky-500/10'
                          : state === 'done'
                            ? 'border-emerald-500/30 bg-emerald-500/5 hover:border-emerald-400/60'
                            : state === 'fallback'
                              ? 'border-amber-500/30 bg-amber-500/5 hover:border-amber-400/60'
                              : state === 'aborted'
                                ? 'border-rose-500/30 bg-rose-500/5'
                                : 'border-slate-800 bg-[#0B0F17]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isActive ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                        ) : state === 'done' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : state === 'fallback' ? (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        ) : state === 'aborted' ? (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        ) : (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-slate-600" />
                        )}
                        <span className="truncate font-mono text-[11px] font-semibold text-slate-100">
                          {st.title}
                        </span>
                      </div>
                      <span className="shrink-0 rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300 tabular-nums">
                        {st.stepDone}/{st.totalPlanned}
                      </span>
                    </div>
                    {(st.assignedModel || stepRec) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {st.assignedModel && (
                          <span className="truncate rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-violet-300">
                            {st.assignedModel}
                          </span>
                        )}
                        {stepRec && stepRec.revision !== undefined && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-300 tabular-nums">
                            v{stepRec.revision}
                          </span>
                        )}
                        {stepRec && (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                              stepRec.thinkingStatus === 'native' || stepRec.thinkingStatus === 'inline_tag'
                                ? 'bg-sky-500/20 text-sky-300'
                                : stepRec.thinkingStatus === 'fallback_note'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {stepRec.thinkingStatus === 'native'
                              ? 'think:native'
                              : stepRec.thinkingStatus === 'inline_tag'
                                ? 'think:tag'
                                : stepRec.thinkingStatus === 'fallback_note'
                                  ? 'note'
                                  : 'think:none'}
                          </span>
                        )}
                        {stepRec && stepRec.webSearches.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-emerald-300">
                            <Globe className="h-2.5 w-2.5" />
                            {stepRec.webSearches.length}
                          </span>
                        )}
                        {stepRec && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSaveSingleStep(stepRec);
                            }}
                            title={`Save ${st.title} thinking log + JSON output`}
                            className="ml-auto inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-sky-300 hover:border-sky-500/60 hover:bg-sky-500/15"
                          >
                            <Download className="h-2.5 w-2.5" />
                            JSON
                          </button>
                        )}
                      </div>
                    )}
                    <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                      <span className="truncate">
                        {st.latest?.detail || 'Queued'}
                      </span>
                      {st.latest?.durationMs !== undefined && (
                        <span className="shrink-0 tabular-nums text-slate-500">
                          {(st.latest.durationMs / 1000).toFixed(1)}s
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right: Live thinking buffer / output stream / visual verifier */}
          <section className="flex min-h-0 flex-col overflow-hidden bg-[#06090F]">
            {specReview && (
              <div className="border-b border-indigo-500/30 bg-indigo-950/30 px-3.5 py-2.5 font-mono text-[10.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-indigo-500/25 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-indigo-200">
                      Spec Review &amp; CQNL Rewrite
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] font-semibold text-cyan-300">
                      {specReview.targetRoleTitle}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                        specReview.source === 'llm'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : specReview.source === 'deterministic'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {specReview.source === 'no_spec'
                        ? 'no prior spec'
                        : specReview.source === 'llm'
                          ? `llm${specReview.model ? `:${specReview.model}` : ''}`
                          : 'deterministic'}
                    </span>
                  </div>
                  {specReview.existingSpecVersion && (
                    <span className="text-[9.5px] text-indigo-300">
                      Spec v{specReview.existingSpecVersion} ({specReview.existingSpecStatus === 'contract_sealed' ? 'SEALED' : 'OPEN'})
                    </span>
                  )}
                </div>
                <div className="mt-1.5 space-y-1 text-[10.5px]">
                  <div className="truncate text-slate-400">
                    <span className="font-semibold text-slate-300">Human:</span> {specReview.humanQuery}
                  </div>
                  <div className="max-h-16 overflow-y-auto rounded border border-indigo-500/25 bg-[#070B13] px-2 py-1 text-sky-200 break-words">
                    <span className="font-semibold text-indigo-300">CQNL →</span> {specReview.cqnlQuery}
                  </div>
                </div>
                {specReview.invariantsToHonor.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {specReview.invariantsToHonor.slice(0, 4).map((inv, idx) => (
                      <span
                        key={`${idx}-${inv.slice(0, 14)}`}
                        className="rounded border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 text-[9px] text-slate-300"
                      >
                        {inv.slice(0, 48)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F141F] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1 font-mono text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setTab('thinking')}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold ${
                    tab === 'thinking'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Brain className="h-3 w-3" />
                  Thinking Buffer
                </button>
                <button
                  type="button"
                  onClick={() => setTab('tokens')}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold ${
                    tab === 'tokens'
                      ? 'bg-violet-500/20 text-violet-300'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  Output Stream
                </button>
                <button
                  type="button"
                  onClick={() => setTab('tuning')}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold ${
                    tab === 'tuning'
                      ? 'bg-sky-500/25 text-sky-200'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <FileJson className="h-3 w-3" />
                  Step Tuning
                  {stepTuningRecords.length > 0 && (
                    <span className="ml-0.5 rounded bg-slate-800 px-1 text-[9.5px] tabular-nums">
                      {stepTuningRecords.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('handoffs')}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold ${
                    tab === 'handoffs'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Network className="h-3 w-3" />
                  Handoffs
                  {handoffs.length > 0 && (
                    <span className="ml-0.5 rounded bg-slate-800 px-1 text-[9.5px] tabular-nums">
                      {handoffs.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('visual')}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold ${
                    tab === 'visual'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  /dev/fb Verify
                  {visualReport && (
                    <span className="ml-0.5 rounded bg-slate-800 px-1 text-[9.5px] tabular-nums">
                      {visualReport.score}%
                    </span>
                  )}
                </button>
                {(debugLogEnabled || debugLogEntries.length > 0) && (
                  <button
                    type="button"
                    onClick={() => setTab('debug')}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold ${
                      tab === 'debug'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <FileText className="h-3 w-3" />
                    Debug Log
                    <span className="ml-0.5 rounded bg-slate-800 px-1 text-[9.5px] tabular-nums">
                      {debugCounts.all}
                    </span>
                  </button>
                )}
              </div>

              {(tab === 'thinking' || tab === 'tokens' || tab === 'debug' || tab === 'tuning') && (
                <div className="flex items-center gap-2 font-mono text-[10px]">
                  {tab !== 'tuning' && (
                    <label className="inline-flex cursor-pointer items-center gap-1 text-slate-400">
                      <input
                        type="checkbox"
                        checked={autoScroll}
                        onChange={(e) => setAutoScroll(e.target.checked)}
                        className="h-3 w-3 accent-sky-400"
                      />
                      Auto-scroll
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300 hover:bg-slate-800"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {copied ? 'Copied' : tab === 'tuning' ? 'Copy Step JSON' : 'Copy'}
                  </button>
                </div>
              )}
            </div>

            {tab === 'thinking' || tab === 'tokens' ? (
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <pre
                  ref={bufRef}
                  className="h-full min-h-0 overflow-y-auto whitespace-pre-wrap break-words p-3 font-mono text-[11.5px] leading-relaxed text-slate-200"
                >
                  {activeBuffer
                    ? activeBuffer
                    : running
                      ? tab === 'thinking'
                        ? 'Waiting for local LLM thinking tokens…\n(Slow CPU/hybrid inference may pause while loading model weights into VRAM/RAM.)'
                        : 'Waiting for streamed JSON output tokens from Ollama…'
                      : tab === 'thinking'
                        ? 'No thinking tokens emitted (model does not emit separate reasoning trace or ran deterministic fallback).'
                        : 'No raw LLM token stream captured for this run.'}
                  {running && <span className="ml-1 inline-block h-3 w-1.5 animate-pulse bg-sky-400 align-middle" />}
                </pre>
                {error && (
                  <div className="border-t border-rose-500/40 bg-rose-500/10 px-3.5 py-2 font-mono text-[11px] text-rose-200">
                    {error}
                  </div>
                )}
              </div>
            ) : tab === 'tuning' ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {!selectedTuningRecord ? (
                  <div className="m-3 rounded-lg border border-dashed border-slate-700 p-6 text-center font-mono text-xs text-slate-400">
                    {running
                      ? 'Per-step thinking logs and JSON outputs will appear here as each specialist completes…'
                      : 'No per-step tuning records captured yet.'}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-[10.5px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          value={selectedTuningRecord.slotId}
                          aria-label="Select pipeline step to inspect"
                          onChange={(e) => setSelectedTuningSlotId(e.target.value)}
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-100 focus:border-sky-400 focus:outline-none"
                        >
                          {stepTuningRecords.map((rec) => (
                            <option key={rec.slotId} value={rec.slotId}>
                              #{rec.seq} {rec.label} ({rec.stage} {rec.step}/{rec.totalSteps})
                            </option>
                          ))}
                        </select>
                        <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-violet-300">
                          {selectedTuningRecord.model}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                            selectedTuningRecord.thinkingStatus === 'native' ||
                            selectedTuningRecord.thinkingStatus === 'inline_tag'
                              ? 'bg-sky-500/20 text-sky-300'
                              : selectedTuningRecord.thinkingStatus === 'fallback_note'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          thinking: {selectedTuningRecord.thinkingStatus}
                        </span>
                        {selectedTuningRecord.revision !== undefined && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300 tabular-nums">
                            rev v{selectedTuningRecord.revision}
                          </span>
                        )}
                        {selectedTuningRecord.stateDiff?.summary && (
                          <span className="rounded border border-emerald-500/30 bg-emerald-950/40 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-200">
                            {selectedTuningRecord.stateDiff.summary}
                          </span>
                        )}
                        {selectedTuningRecord.knowledgeDomains.length > 0 && (
                          <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[9.5px] text-slate-300">
                            {selectedTuningRecord.knowledgeDomains.map((d) => d.toUpperCase()).join(' · ')}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSaveSingleStep(selectedTuningRecord)}
                        className="inline-flex items-center gap-1 rounded border border-sky-500/50 bg-sky-500/15 px-2 py-1 font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        <Download className="h-3 w-3" />
                        Save Step JSON
                      </button>
                    </div>

                    {selectedTuningRecord.webSearches.length > 0 && (
                      <div className="border-b border-emerald-500/25 bg-emerald-950/20 px-3 py-2 font-mono text-[10px]">
                        <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-300">
                          <Globe className="h-3 w-3" />
                          Web Research Grounding ({selectedTuningRecord.webSearches.length} search
                          {selectedTuningRecord.webSearches.length === 1 ? '' : 'es'})
                        </div>
                        <div className="max-h-24 space-y-1 overflow-y-auto">
                          {selectedTuningRecord.webSearches.map((ws, i) => (
                            <div key={`${ws.query}-${i}`} className="rounded border border-emerald-500/20 bg-[#070B13] px-2 py-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-emerald-200">
                                <span className="font-semibold">&ldquo;{ws.query}&rdquo;</span>
                                <span className="text-[9px] text-slate-400">
                                  ({ws.source}{ws.via ? ` · ${ws.via}` : ''} · {ws.results.length} hits)
                                </span>
                              </div>
                              {ws.results.slice(0, 3).map((hit, hi) => (
                                <div key={`${hit.url}-${hi}`} className="mt-0.5 truncate text-[9.5px] text-slate-300">
                                  {isSafeExternalUrl(hit.url) ? (
                                    <a
                                      href={hit.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="font-semibold text-sky-300 hover:underline"
                                    >
                                      {hit.title}
                                    </a>
                                  ) : (
                                    <span className="font-semibold text-slate-200">{hit.title}</span>
                                  )}
                                  {' — '}
                                  <span className="text-slate-400">{hit.snippet}</span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-slate-800 overflow-hidden lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                      <div className="flex min-h-0 flex-col overflow-hidden">
                        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0C111B] px-3 py-1.5 font-mono text-[10px] font-semibold text-sky-300">
                          <span className="inline-flex items-center gap-1">
                            <Brain className="h-3 w-3" />
                            Step Thinking Log
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {selectedTuningRecord.thinking.length} chars
                          </span>
                        </div>
                        <pre className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                          {selectedTuningRecord.thinking.trim() ||
                            '(Model did not return a thinking trace for this step; thinkingStatus=' +
                              selectedTuningRecord.thinkingStatus +
                              ')'}
                        </pre>
                      </div>
                      <div className="flex min-h-0 flex-col overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 bg-[#0C111B] px-3 py-1.5 font-mono text-[10px] font-semibold">
                          <div className="flex items-center gap-1">
                            <Code2 className="h-3 w-3 text-violet-300" />
                            <button
                              type="button"
                              onClick={() => setTuningJsonView('cumulative')}
                              disabled={!selectedTuningRecord.projectState}
                              className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors disabled:opacity-40 ${
                                tuningJsonView === 'cumulative' && selectedTuningRecord.projectState
                                  ? 'bg-emerald-500/25 text-emerald-200'
                                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                              }`}
                            >
                              Cumulative State{selectedTuningRecord.revision !== undefined ? ` (v${selectedTuningRecord.revision})` : ''}
                            </button>
                            <button
                              type="button"
                              onClick={() => setTuningJsonView('delta')}
                              className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                tuningJsonView === 'delta' || !selectedTuningRecord.projectState
                                  ? 'bg-violet-500/25 text-violet-200'
                                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                              }`}
                            >
                              Step Delta
                            </button>
                          </div>
                          <span className="text-slate-500">
                            {selectedTuningRecord.source} · {selectedTuningRecord.status}
                          </span>
                        </div>
                        <pre className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words p-3 font-mono text-[11px] leading-relaxed text-emerald-200">
                          {JSON.stringify(
                            tuningJsonView === 'cumulative' && selectedTuningRecord.projectState
                              ? selectedTuningRecord.projectState
                              : (selectedTuningRecord.jsonOutput ?? null),
                            null,
                            2
                          )}
                        </pre>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : tab === 'handoffs' ? (
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
                {handoffs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center font-mono text-xs text-slate-400">
                    {running
                      ? 'Specialist peer-to-peer handoffs will appear as each stage passes context & artifacts…'
                      : 'No specialist handoffs recorded for this run.'}
                  </div>
                ) : (
                  handoffs.map((h) => (
                    <div
                      key={`${h.seq}-${h.from}-${h.to}-${h.slotId ?? ''}`}
                      className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-[11px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-400 tabular-nums">
                            #{String(h.seq).padStart(2, '0')}
                          </span>
                          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-semibold text-cyan-300">
                            {h.from}
                          </span>
                          <ArrowRight className="h-3 w-3 text-slate-500" />
                          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 font-semibold text-violet-300">
                            {h.to}
                          </span>
                          {h.stateRevision !== undefined && (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300 tabular-nums">
                              state v{h.stateRevision}
                            </span>
                          )}
                          {h.stateCounts && (
                            <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[9.5px] text-slate-300 tabular-nums">
                              {h.stateCounts.classes} cls · {h.stateCounts.widgets} UI · {h.stateCounts.handlers} HDL · {h.stateCounts.atoms6nf} 6NF
                            </span>
                          )}
                        </div>
                        <span className="text-[9.5px] text-slate-500 tabular-nums">
                          {h.timestamp.slice(11, 19)}
                        </span>
                      </div>
                      {h.stateDiffSummary && (
                        <div className="mt-1 inline-block rounded border border-emerald-500/25 bg-emerald-950/30 px-1.5 py-0.5 text-[9.5px] text-emerald-200">
                          {h.stateDiffSummary}
                        </div>
                      )}
                      {h.artifacts.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {h.artifacts.map((art) => (
                            <span
                              key={`${h.seq}-${art}`}
                              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9.5px] text-slate-300"
                            >
                              {art}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="mt-1.5 text-[11px] leading-snug text-slate-300">{h.summary}</p>
                    </div>
                  ))
                )}
              </div>
            ) : tab === 'debug' ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-[10px]">
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'All', count: debugCounts.all, activeCls: 'bg-slate-200 text-slate-950' },
                        { id: 'info', label: 'INFO', count: debugCounts.info, activeCls: 'bg-sky-500/30 text-sky-200' },
                        { id: 'out', label: 'OUT', count: debugCounts.out, activeCls: 'bg-emerald-500/30 text-emerald-200' },
                        { id: 'error', label: 'ERROR', count: debugCounts.error, activeCls: 'bg-rose-500/30 text-rose-200' },
                      ] as const
                    ).map((chipItem) => (
                      <button
                        key={chipItem.id}
                        type="button"
                        onClick={() => setDebugFilter(chipItem.id)}
                        className={`rounded px-2 py-0.5 font-semibold tabular-nums ${
                          debugFilter === chipItem.id
                            ? chipItem.activeCls
                            : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {chipItem.label} ({chipItem.count})
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveLog}
                    disabled={debugLogEntries.length === 0}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download className="h-3 w-3" />
                    {savedLogName ? 'Saved!' : 'Save Log'}
                  </button>
                </div>
                <pre
                  ref={bufRef}
                  className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words p-3 font-mono text-[11px] leading-relaxed"
                >
                  {filteredDebugEntries.length === 0 ? (
                    <span className="text-slate-500">
                      {debugLogEntries.length === 0
                        ? 'No append-only debug entries recorded yet.'
                        : `No ${debugFilter.toUpperCase()} entries in this run.`}
                    </span>
                  ) : (
                    filteredDebugEntries.map((e) => {
                      const cls =
                        e.level === 'error'
                          ? 'text-rose-300'
                          : e.level === 'out'
                            ? 'text-emerald-300'
                            : 'text-sky-300';
                      return (
                        <div key={e.seq} className="mb-1 border-b border-slate-900/80 pb-1">
                          <span className="text-slate-500">
                            [{e.timestamp.slice(11, 23)}] #{String(e.seq).padStart(4, '0')}{' '}
                          </span>
                          <span className={`font-bold ${cls}`}>[{e.level.toUpperCase().padEnd(5, ' ')}]</span>{' '}
                          <span className="text-violet-300">
                            [{e.slotId ? `${e.stage}#${e.slotId}` : e.stage}]
                          </span>{' '}
                          {e.model && <span className="text-slate-400">({e.model}) </span>}
                          <span className="text-slate-100">{e.message}</span>
                          {e.detail && (
                            <div className="mt-0.5 pl-4 text-[10.5px] text-slate-400">{e.detail}</div>
                          )}
                        </div>
                      );
                    })
                  )}
                </pre>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {!visualReport ? (
                  <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center font-mono text-xs text-slate-400">
                    {running
                      ? 'Visual verifier will inspect /dev/fb1 right after 6NF synthesis completes…'
                      : 'No /dev/fb1 visual verification report available yet.'}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                    <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] p-2.5">
                      {visualReport.pngDataUrl ? (
                        <img
                          src={visualReport.pngDataUrl}
                          alt="/dev/fb1 snapshot"
                          className="max-h-48 w-full rounded border border-slate-700 object-contain [image-rendering:pixelated]"
                        />
                      ) : (
                        <div className="flex h-32 w-full items-center justify-center rounded border border-slate-800 text-slate-500">
                          <Monitor className="h-8 w-8" />
                        </div>
                      )}
                      <a
                        href={visualReport.httpUrl || '/api/devfb'}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1 font-mono text-[10.5px] font-semibold text-sky-300 hover:bg-sky-500/20"
                      >
                        <Monitor className="h-3 w-3" />
                        HTTP /api/devfb
                      </a>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                            visualReport.verdict === 'pass'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : visualReport.verdict === 'warn'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {visualReport.verdict} · {visualReport.score}%
                        </span>
                        <span className="font-mono text-[10.5px] text-slate-400">
                          source={visualReport.source}
                          {visualReport.model ? ` (${visualReport.model})` : ''}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200">{visualReport.summary}</p>
                      {visualReport.reasoning && (
                        <p className="rounded border border-slate-800 bg-[#0B0F17] p-2 font-mono text-[11px] text-slate-300">
                          {visualReport.reasoning}
                        </p>
                      )}
                      <div className="space-y-1">
                        {visualReport.issues.length === 0 ? (
                          <div className="rounded border border-emerald-500/30 bg-emerald-500/5 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
                            No visual, clipping, or overlap issues detected.
                          </div>
                        ) : (
                          visualReport.issues.map((iss, idx) => (
                            <div
                              key={`${idx}-${iss.message.slice(0, 16)}`}
                              className="rounded border border-slate-800 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-[11px]"
                            >
                              <span
                                className={`mr-1.5 font-bold uppercase ${
                                  iss.severity === 'error'
                                    ? 'text-rose-400'
                                    : iss.severity === 'warn'
                                      ? 'text-amber-400'
                                      : 'text-sky-400'
                                }`}
                              >
                                {iss.severity}
                              </span>
                              <span className="text-slate-200">{iss.message}</span>
                              {iss.fixHint && (
                                <div className="mt-0.5 text-[10px] text-emerald-300">
                                  Fix: {iss.fixHint}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
