/**
 * Append-Only Pipeline Debug Log (`error` / `info` / `out`).
 *
 * When enabled in Ollama settings (`enableDebugLog: true`), every pipeline run
 * records structured, immutable chronological entries across specialist handoffs,
 * LLM requests/responses, streamed outputs, fallback notices, and errors.
 * Users can inspect and download the complete `.log` file directly from the
 * `() → UML Spec → 5D Pipeline` modal.
 */

export type PipelineDebugLogLevel = 'error' | 'info' | 'out';

export interface PipelineDebugLogEntry {
  seq: number;
  timestamp: string;
  level: PipelineDebugLogLevel;
  stage: string;
  slotId?: string;
  model?: string;
  message: string;
  detail?: string;
}

export interface PipelineDebugLogMeta {
  idea: string;
  chip?: string;
  profile?: string;
  modelLabel?: string;
  stepsSummary?: string;
  startedAtIso?: string;
}

export function createDebugLogEntry(
  seq: number,
  level: PipelineDebugLogLevel,
  stage: string,
  message: string,
  opts?: { slotId?: string; model?: string; detail?: string; timestamp?: string }
): PipelineDebugLogEntry {
  return {
    seq,
    timestamp: opts?.timestamp ?? new Date().toISOString(),
    level,
    stage,
    ...(opts?.slotId ? { slotId: opts.slotId } : {}),
    ...(opts?.model ? { model: opts.model } : {}),
    message,
    ...(opts?.detail ? { detail: opts.detail } : {}),
  };
}

/** Strictly append-only: never mutates or drops existing log entries. */
export function appendDebugLog(
  existing: ReadonlyArray<PipelineDebugLogEntry>,
  level: PipelineDebugLogLevel,
  stage: string,
  message: string,
  opts?: { slotId?: string; model?: string; detail?: string; timestamp?: string }
): PipelineDebugLogEntry[] {
  const nextSeq = existing.length > 0 ? existing[existing.length - 1].seq + 1 : 1;
  return [...existing, createDebugLogEntry(nextSeq, level, stage, message, opts)];
}

export function filterDebugLog(
  entries: ReadonlyArray<PipelineDebugLogEntry>,
  level: PipelineDebugLogLevel | 'all'
): PipelineDebugLogEntry[] {
  if (level === 'all') return [...entries];
  return entries.filter((e) => e.level === level);
}

export function countDebugLogByLevel(
  entries: ReadonlyArray<PipelineDebugLogEntry>
): { all: number; info: number; out: number; error: number } {
  let info = 0;
  let out = 0;
  let error = 0;
  for (const e of entries) {
    if (e.level === 'info') info += 1;
    else if (e.level === 'out') out += 1;
    else if (e.level === 'error') error += 1;
  }
  return { all: entries.length, info, out, error };
}

export function formatDebugLogText(
  entries: ReadonlyArray<PipelineDebugLogEntry>,
  meta?: PipelineDebugLogMeta
): string {
  const counts = countDebugLogByLevel(entries);
  const header: string[] = [
    '# CQNL Studio — Append-Only Pipeline Debug Log',
    `# Exported: ${new Date().toISOString()}`,
  ];
  if (meta?.startedAtIso) header.push(`# Started: ${meta.startedAtIso}`);
  if (meta?.idea) header.push(`# Idea: ${meta.idea.replace(/\r?\n/g, ' ')}`);
  if (meta?.chip || meta?.profile) {
    header.push(`# Target: ${meta.chip ?? 'esp32_s3'} / ${meta.profile ?? 'st7789_240'}`);
  }
  if (meta?.modelLabel) header.push(`# Active Model: ${meta.modelLabel}`);
  if (meta?.stepsSummary) header.push(`# Team Roster: ${meta.stepsSummary}`);
  header.push(
    `# Entries: ${counts.all} (INFO=${counts.info}, OUT=${counts.out}, ERROR=${counts.error})`,
    '--------------------------------------------------------------------------------'
  );

  const lines = entries.map((e) => {
    const lvl = e.level.toUpperCase().padEnd(5, ' ');
    const src = e.slotId ? `${e.stage}#${e.slotId}` : e.stage;
    const mod = e.model ? ` (${e.model})` : '';
    const base = `[${e.timestamp}] #${String(e.seq).padStart(4, '0')} [${lvl}] [${src}]${mod} ${e.message}`;
    if (!e.detail) return base;
    const indentedDetail = e.detail
      .split(/\r?\n/)
      .map((line) => `    | ${line}`)
      .join('\n');
    return `${base}\n${indentedDetail}`;
  });

  return [...header, ...lines].join('\n') + '\n';
}

export function buildDebugLogFilename(idea: string): string {
  const slug =
    idea
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'pipeline';
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  return `cqnl-debug-${slug}-${ts}.log`;
}

/** Triggers a safe client-side `.log` download inside the browser. */
export function downloadDebugLogFile(
  entries: ReadonlyArray<PipelineDebugLogEntry>,
  meta?: PipelineDebugLogMeta
): string {
  const text = formatDebugLogText(entries, meta);
  const filename = buildDebugLogFilename(meta?.idea || 'pipeline');
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  return filename;
}
