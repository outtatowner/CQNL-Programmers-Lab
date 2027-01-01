/**
 * Per-Step Team Tuning Artifacts (Thinking Log + Structured JSON Output + Web Search Traces).
 *
 * Captures each individual pipeline step's reasoning trace alongside its exact
 * JSON output, model, thinking status, web search citations, and active domain
 * dataset so users can inspect and download per-step or full-run tuning files.
 */

import type { CumulativeProjectState, StepStateDiff } from './pipeline_state';
import type { TeamKnowledgeDomainId } from './team_member_datasets';
import type { ThinkingCaptureStatus } from './thinking_extract';

export interface StepWebSearchHit {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface StepWebSearchTrace {
  query: string;
  source: string;
  via?: 'ollama_tool' | 'preflight_grounding' | 'direct';
  elapsedMs?: number;
  error?: string;
  results: StepWebSearchHit[];
}

export interface StepTuningRecord {
  seq: number;
  slotId: string;
  stage: string;
  label: string;
  step: number;
  totalSteps: number;
  model: string;
  source: 'llm' | 'fallback' | 'offline';
  status: 'running' | 'streaming' | 'done' | 'fallback' | 'aborted';
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  thinkingStatus: ThinkingCaptureStatus | 'fallback_note';
  thinking: string;
  /** Raw structured delta returned by this individual specialist step. */
  jsonOutput: unknown;
  rawOutput?: string;
  /** End-to-end CumulativeProjectState revision after applying this step additively. */
  revision?: number;
  /** Additive diff showing exactly what this step added/updated without wiping prior work. */
  stateDiff?: StepStateDiff;
  /** Full canonical end-to-end project state snapshot at this revision. */
  projectState?: CumulativeProjectState;
  webSearches: StepWebSearchTrace[];
  knowledgeDomains: TeamKnowledgeDomainId[];
  memberNotes?: string;
  customDatasetChars?: number;
  webSearchRequested?: boolean;
  error?: string;
}

export interface StepTuningExportMeta {
  title?: string;
  idea?: string;
  chip?: string;
  profile?: string;
  modelLabel?: string;
  teamLabel?: string;
}

export function upsertStepTuningRecord(
  existing: ReadonlyArray<StepTuningRecord>,
  next: StepTuningRecord
): StepTuningRecord[] {
  const idx = existing.findIndex((r) =>
    r.slotId && next.slotId
      ? r.slotId === next.slotId
      : r.stage === next.stage && r.step === next.step
  );
  if (idx >= 0) {
    const copy = [...existing];
    copy[idx] = { ...next, seq: existing[idx].seq };
    return copy;
  }
  return [...existing, { ...next, seq: existing.length + 1 }];
}

function slugPart(raw: string | undefined, fallback: string): string {
  const s = (raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return s || fallback;
}

function stampForFilename(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/**
 * Formats a single pipeline step's thinking log + step delta JSON + cumulative
 * end-to-end project state + web searches as a clean, pretty-printed JSON artifact.
 */
export function formatSingleStepTuningJson(
  record: StepTuningRecord,
  meta?: StepTuningExportMeta
): string {
  const payload = {
    schemaVersion: 'cqnl-step-tuning/1.0',
    exportedAt: new Date().toISOString(),
    runMeta: {
      title: meta?.title ?? 'CQNL Pipeline Step',
      idea: meta?.idea ?? '',
      chip: meta?.chip ?? '',
      profile: meta?.profile ?? '',
      teamLabel: meta?.teamLabel ?? '',
    },
    step: {
      seq: record.seq,
      slotId: record.slotId,
      stage: record.stage,
      label: record.label,
      pass: `${record.step}/${record.totalSteps}`,
      model: record.model,
      source: record.source,
      status: record.status,
      ...(record.revision !== undefined ? { revision: record.revision } : {}),
      ...(record.stateDiff ? { stateDiff: record.stateDiff } : {}),
      startedAt: record.startedAt,
      completedAt: record.completedAt ?? null,
      durationMs: record.durationMs ?? null,
      thinkingStatus: record.thinkingStatus,
      tuningConfig: {
        knowledgeDomains: record.knowledgeDomains,
        memberNotes: record.memberNotes ?? '',
        customDatasetChars: record.customDatasetChars ?? 0,
        webSearchRequested: Boolean(record.webSearchRequested),
      },
      webSearches: record.webSearches,
      thinkingLog: record.thinking,
      jsonOutput: record.jsonOutput ?? null,
      stepDeltaJson: record.jsonOutput ?? null,
      cumulativeProjectState: record.projectState ?? null,
      ...(record.rawOutput ? { rawOutput: record.rawOutput } : {}),
      ...(record.error ? { error: record.error } : {}),
    },
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * Formats all recorded steps from a pipeline run into one combined JSON tuning bundle
 * pairing every step's thinking log, step delta JSON, and evolving cumulative project state.
 */
export function formatAllStepsTuningBundleJson(
  records: ReadonlyArray<StepTuningRecord>,
  meta?: StepTuningExportMeta
): string {
  const latestWithState = [...records].reverse().find((r) => r.projectState);
  const summary = {
    totalSteps: records.length,
    llmSteps: records.filter((r) => r.source === 'llm').length,
    fallbackSteps: records.filter((r) => r.source !== 'llm').length,
    thinkingCapturedSteps: records.filter(
      (r) =>
        (r.thinkingStatus === 'native' || r.thinkingStatus === 'inline_tag') &&
        r.thinking.trim().length > 0
    ).length,
    thinkingNotEmittedSteps: records.filter(
      (r) => r.thinkingStatus === 'not_emitted' || r.thinkingStatus === 'unsupported_fallback'
    ).length,
    totalWebSearches: records.reduce((acc, r) => acc + r.webSearches.length, 0),
    finalRevision: latestWithState?.revision ?? latestWithState?.projectState?.revision ?? 0,
  };

  const payload = {
    schemaVersion: 'cqnl-team-tuning-bundle/1.0',
    exportedAt: new Date().toISOString(),
    runMeta: {
      title: meta?.title ?? 'CQNL Pipeline Run',
      idea: meta?.idea ?? '',
      chip: meta?.chip ?? '',
      profile: meta?.profile ?? '',
      modelLabel: meta?.modelLabel ?? '',
      teamLabel: meta?.teamLabel ?? '',
    },
    summary,
    finalCumulativeProjectState: latestWithState?.projectState ?? null,
    steps: records.map((r) => ({
      seq: r.seq,
      slotId: r.slotId,
      stage: r.stage,
      label: r.label,
      pass: `${r.step}/${r.totalSteps}`,
      model: r.model,
      source: r.source,
      status: r.status,
      ...(r.revision !== undefined ? { revision: r.revision } : {}),
      ...(r.stateDiff ? { stateDiff: r.stateDiff } : {}),
      startedAt: r.startedAt,
      completedAt: r.completedAt ?? null,
      durationMs: r.durationMs ?? null,
      thinkingStatus: r.thinkingStatus,
      tuningConfig: {
        knowledgeDomains: r.knowledgeDomains,
        memberNotes: r.memberNotes ?? '',
        customDatasetChars: r.customDatasetChars ?? 0,
        webSearchRequested: Boolean(r.webSearchRequested),
      },
      webSearches: r.webSearches,
      thinkingLog: r.thinking,
      jsonOutput: r.jsonOutput ?? null,
      stepDeltaJson: r.jsonOutput ?? null,
      cumulativeProjectState: r.projectState ?? null,
      ...(r.rawOutput ? { rawOutput: r.rawOutput } : {}),
      ...(r.error ? { error: r.error } : {}),
    })),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * Formats all steps as a readable Markdown tuning dossier pairing each member's
 * Thinking Log directly alongside its fenced JSON Output, Cumulative Project State,
 * and Web Search citations.
 */
export function formatAllStepsTuningMarkdown(
  records: ReadonlyArray<StepTuningRecord>,
  meta?: StepTuningExportMeta
): string {
  const lines: string[] = [
    `# CQNL Team Tuning Report — ${meta?.title ?? 'Pipeline Run'}`,
    '',
    `- **Exported:** ${new Date().toISOString()}`,
    meta?.idea ? `- **Idea:** ${meta.idea}` : '',
    meta?.chip || meta?.profile ? `- **Target:** ${meta?.chip ?? ''} / ${meta?.profile ?? ''}` : '',
    meta?.teamLabel ? `- **Team:** ${meta.teamLabel}` : '',
    `- **Steps Recorded:** ${records.length}`,
    '',
  ].filter((l) => l !== '');

  for (const r of records) {
    lines.push(`---`);
    lines.push(`## Step ${r.seq}: ${r.label} (\`${r.stage}\` ${r.step}/${r.totalSteps})`);
    lines.push(
      `- **Model:** \`${r.model}\` · **Source:** \`${r.source}\` · **Status:** \`${r.status}\` · **Thinking:** \`${r.thinkingStatus}\`${typeof r.durationMs === 'number' ? ` · **Duration:** ${r.durationMs}ms` : ''}${r.revision !== undefined ? ` · **State Revision:** \`v${r.revision}\`` : ''}`
    );
    if (r.stateDiff?.summary) {
      lines.push(`- **Additive State Diff:** \`${r.stateDiff.summary}\``);
    }
    if (r.knowledgeDomains.length > 0) {
      lines.push(`- **Dataset Domains:** ${r.knowledgeDomains.map((d) => `\`${d}\``).join(', ')}`);
    }
    if (r.memberNotes) {
      lines.push(`- **Member Notes:** ${r.memberNotes}`);
    }
    if (r.error) {
      lines.push(`- **Error/Fallback Note:** ${r.error}`);
    }

    if (r.webSearches.length > 0) {
      lines.push('', '### Web Searches');
      for (const s of r.webSearches) {
        lines.push(`- Query: \`${s.query}\` (${s.source}${s.via ? `, ${s.via}` : ''}, ${s.results.length} hits)`);
        for (const hit of s.results) {
          lines.push(`  - **${hit.title}** (${hit.url}): ${hit.snippet}`);
        }
      }
    }

    lines.push('', '### Thinking Log');
    lines.push('```text');
    lines.push(r.thinking.trim() || '(no thinking trace emitted by this model/step)');
    lines.push('```');

    lines.push('', '### JSON Output');
    lines.push('```json');
    lines.push(JSON.stringify(r.jsonOutput ?? null, null, 2));
    lines.push('```');

    if (r.projectState) {
      lines.push('', `### Cumulative Project State (v${r.projectState.revision})`);
      lines.push('```json');
      lines.push(JSON.stringify(r.projectState, null, 2));
      lines.push('```');
    }
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

function triggerBrowserDownload(filename: string, content: string, mime: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return filename;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function downloadSingleStepTuningJson(
  record: StepTuningRecord,
  meta?: StepTuningExportMeta
): string {
  const filename = `cqnl-step-${String(record.seq).padStart(2, '0')}-${slugPart(record.stage, 'step')}-${stampForFilename()}.json`;
  const text = formatSingleStepTuningJson(record, meta);
  return triggerBrowserDownload(filename, text, 'application/json;charset=utf-8');
}

export function downloadAllStepsTuningBundleJson(
  records: ReadonlyArray<StepTuningRecord>,
  meta?: StepTuningExportMeta
): string {
  const filename = `cqnl-team-tuning-${slugPart(meta?.idea || meta?.title, 'run')}-${stampForFilename()}.json`;
  const text = formatAllStepsTuningBundleJson(records, meta);
  return triggerBrowserDownload(filename, text, 'application/json;charset=utf-8');
}

export function downloadAllStepsTuningMarkdown(
  records: ReadonlyArray<StepTuningRecord>,
  meta?: StepTuningExportMeta
): string {
  const filename = `cqnl-team-tuning-${slugPart(meta?.idea || meta?.title, 'run')}-${stampForFilename()}.md`;
  const text = formatAllStepsTuningMarkdown(records, meta);
  return triggerBrowserDownload(filename, text, 'text/markdown;charset=utf-8');
}
