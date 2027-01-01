/**
 * Studio-side client for local Ollama AI assist & streaming thinking buffer
 * (`/api/mc5d/ai-assist`, `/api/mc5d/ai-stream`, `/api/mc5d/web-search`).
 * Automatically attaches saved `ollamaBaseUrl`, `model`, per-member dataset,
 * web-search insistence, and universal thinking-buffer preferences.
 */

import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  normalizeCqnlSpecMode,
  normalizeCqnlSpecStage,
  sanitizeCustomContextBlock,
  type CqnlAiMode,
} from './cqnl_llm_spec';
import { loadOllamaConfig } from './ollama_config';
import type { StepWebSearchTrace } from './step_tuning_log';
import type { ThinkingCaptureStatus } from './thinking_extract';

export type Mc5dAiMode = CqnlAiMode;

export interface Mc5dAiContext {
  chip?: string;
  profile?: string;
  appName?: string;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  activeBlock?: string;
  /** Compact Spec Document grounding digest from previous stage(s). */
  specDigest?: string;
  /** Compact summary of an existing SpecificationDocument carried into a revision/action. */
  existingSpecBlock?: string;
  /** CQNL-rewritten specialist query emitted by the front-door Spec Review step. */
  rewrittenQuery?: string;
  /** Target specialist role identifier & scope for Spec Review. */
  targetSpecialist?: string;
  targetScope?: string;
  /** Focused 5D block context (layer, label, coord, source snippet). */
  selectedBlock?: object;
  /** Current UML model JSON or critique metadata. */
  modelJson?: string;
  round?: number;
  step?: number;
  totalSteps?: number;
  openQuestions?: string[];
  currentLisp?: string;
  atomCount?: number;
  epocSummary?: string;
  /** Compact prior stage output when recursively refining a stage. */
  priorOutput?: string;
  /** Designer/UX pre-layout architecture plan passed to UI/UX synthesis stages. */
  uxPlanJson?: string;
  /** Summary of wired reactive handlers passed to UX post-tidy stage. */
  handlersSummary?: string;
  /** Formatted peer-specialist handoff context block (8×7 specialist bus). */
  peerHandoffBlock?: string;
  /** Structured subset of upstream peer artifacts. */
  peerArtifacts?: Record<string, unknown>;
  /** Compact /dev/fb1 telemetry JSON for visual verification stage. */
  fbReportJson?: string;
  /** Raw base64 PNG snapshot of /dev/fb1 for vision-capable Ollama models. */
  fbImageBase64?: string;
  /** Local HTTP URL exposing /dev/fb1 for the visual verifier. */
  fbHttpUrl?: string;
  /** Optional per-member specialist instructions from a Studio Team slot. */
  stepNotes?: string;
  /** Full end-to-end stateful project JSON snapshot carried across all pipeline steps. */
  cumulativeProjectJson?: string;
  /** Monotonic revision counter of the cumulative project state. */
  stateRevision?: number;
}

export interface Mc5dAiResponse {
  ok: true;
  mode: Mc5dAiMode;
  model: string;
  data: unknown;
  raw?: string;
  thinking?: string;
  thinkingStatus?: ThinkingCaptureStatus;
  webSearches?: StepWebSearchTrace[];
}

export type AiStreamEvent =
  | {
      type: 'start';
      mode: Mc5dAiMode;
      model: string;
      hasImage?: boolean;
      webSearchEnabled?: boolean;
      thinkingEnabled?: boolean;
    }
  | {
      type: 'search';
      query: string;
      results: Array<{ title: string; url: string; snippet: string; source: string }>;
      source: string;
      elapsedMs?: number;
      via?: 'ollama_tool' | 'preflight_grounding';
      error?: string;
    }
  | { type: 'thinking'; text: string }
  | { type: 'token'; text: string }
  | {
      type: 'done';
      mode: Mc5dAiMode;
      model: string;
      data: unknown;
      raw?: string;
      thinking?: string;
      thinkingStatus?: ThinkingCaptureStatus;
      webSearches?: StepWebSearchTrace[];
    }
  | { type: 'error'; error: string };

function buildCompactContext(context?: Mc5dAiContext): Record<string, unknown> {
  return context
    ? {
        ...context,
        widgets: context.widgets?.slice(0, 16).map((w) => ({
          id: w.id,
          qtClass: w.qtClass,
          label: w.label,
          value: w.value,
          x: w.x,
          y: w.y,
          w: w.w,
          h: w.h,
          partId: w.partId,
        })),
      }
    : {};
}

export async function requestMc5dAiAssist(
  mode: Mc5dAiMode,
  prompt: string,
  context?: Mc5dAiContext,
  opts?: {
    signal?: AbortSignal;
    modelOverride?: string;
    memberDatasetBlock?: string;
    enableWebSearch?: boolean;
    enableThinking?: boolean;
  }
): Promise<Mc5dAiResponse> {
  const cfg = loadOllamaConfig();
  const compactContext = buildCompactContext(context);
  const specMode = normalizeCqnlSpecMode(cfg.specMode, cfg.sendCqnlSpec);
  const selectedSpecStage = normalizeCqnlSpecStage(cfg.selectedSpecStage, mode);
  const customContextBlock = sanitizeCustomContextBlock(cfg.customContextBlock);

  const res = await fetch('/api/mc5d/ai-assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: opts?.signal,
    body: JSON.stringify({
      mode,
      prompt: prompt.trim(),
      context: compactContext,
      ollamaBaseUrl: cfg.baseUrl,
      model: opts?.modelOverride?.trim() || cfg.model,
      sendCqnlSpec: specMode !== 'none',
      specMode,
      selectedSpecStage,
      customContextBlock,
      memberDatasetBlock: opts?.memberDatasetBlock,
      enableWebSearch: opts?.enableWebSearch === true,
      enableThinking: opts?.enableThinking !== false && cfg.enableThinkingStream !== false,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    mode?: Mc5dAiMode;
    model?: string;
    data?: unknown;
    raw?: string;
    thinking?: string;
    thinkingStatus?: ThinkingCaptureStatus;
    webSearches?: StepWebSearchTrace[];
    error?: string;
  };

  if (!res.ok || !payload.ok) {
    throw new Error(
      payload.error ||
        `Local AI request failed (HTTP ${res.status}). Ensure Ollama is running on ${cfg.baseUrl}.`
    );
  }

  return {
    ok: true,
    mode: payload.mode ?? mode,
    model: payload.model ?? (opts?.modelOverride?.trim() || cfg.model),
    data: payload.data,
    raw: payload.raw,
    thinking: payload.thinking,
    thinkingStatus: payload.thinkingStatus,
    webSearches: Array.isArray(payload.webSearches) ? payload.webSearches : [],
  };
}

/**
 * Streams NDJSON events (`start`, `search`, `thinking`, `token`, `done`, `error`)
 * from `/api/mc5d/ai-stream` for live thinking-buffer rendering and web-search grounding.
 */
export async function requestMc5dAiStream(
  mode: Mc5dAiMode,
  prompt: string,
  context?: Mc5dAiContext,
  opts?: {
    signal?: AbortSignal;
    modelOverride?: string;
    enableThinking?: boolean;
    enableWebSearch?: boolean;
    memberDatasetBlock?: string;
    onEvent?: (evt: AiStreamEvent) => void;
  }
): Promise<Mc5dAiResponse> {
  const cfg = loadOllamaConfig();
  const compactContext = buildCompactContext(context);
  const specMode = normalizeCqnlSpecMode(cfg.specMode, cfg.sendCqnlSpec);
  const selectedSpecStage = normalizeCqnlSpecStage(cfg.selectedSpecStage, mode);
  const customContextBlock = sanitizeCustomContextBlock(cfg.customContextBlock);

  const res = await fetch('/api/mc5d/ai-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: opts?.signal,
    body: JSON.stringify({
      mode,
      prompt: prompt.trim(),
      context: compactContext,
      ollamaBaseUrl: cfg.baseUrl,
      model: opts?.modelOverride?.trim() || cfg.model,
      enableThinking: opts?.enableThinking ?? cfg.enableThinkingStream !== false,
      enableWebSearch: opts?.enableWebSearch === true,
      sendCqnlSpec: specMode !== 'none',
      specMode,
      selectedSpecStage,
      customContextBlock,
      memberDatasetBlock: opts?.memberDatasetBlock,
    }),
  });

  if (!res.ok || !res.body) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errPayload.error ||
        `Local AI stream failed (HTTP ${res.status}). Ensure Ollama is running on ${cfg.baseUrl}.`
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let finalResponse: Mc5dAiResponse | null = null;
  let streamError: string | null = null;

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let evt: AiStreamEvent;
    try {
      evt = JSON.parse(trimmed) as AiStreamEvent;
    } catch {
      return;
    }
    opts?.onEvent?.(evt);
    if (evt.type === 'error') {
      streamError = evt.error || 'Local AI stream failed.';
    } else if (evt.type === 'done') {
      finalResponse = {
        ok: true,
        mode: evt.mode ?? mode,
        model: evt.model ?? (opts?.modelOverride?.trim() || cfg.model),
        data: evt.data,
        raw: evt.raw,
        thinking: evt.thinking,
        thinkingStatus: evt.thinkingStatus,
        webSearches: Array.isArray(evt.webSearches) ? evt.webSearches : [],
      };
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl = buf.indexOf('\n');
    while (nl >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      processLine(line);
      nl = buf.indexOf('\n');
    }
  }
  if (buf.trim()) processLine(buf);

  if (streamError) {
    throw new Error(streamError);
  }
  if (!finalResponse) {
    throw new Error('Local AI stream closed without emitting a final JSON payload.');
  }
  return finalResponse;
}
