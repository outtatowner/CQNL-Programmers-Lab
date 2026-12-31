/**
 * Browser client for `/api/mc5d/ai-assist` and streaming `/api/mc5d/ai-stream` (local Ollama).
 * Sends Studio-saved model config, active Specification Document digest,
 * and selected 5D block context so every AI call stays grounded.
 */

import type { QtCanvasWidget } from './qt_wysiwyg';
import { loadOllamaConfig } from './ollama_config';
import type { SelectedBlockAiContext } from './uml_spec_doc';

import { resolveCqnlSpecMode, sanitizeSelectedSpecSections } from './cqnl_llm_spec';

export type Mc5dAiMode =
  | 'idea'
  | 'handler'
  | 'lisp_loop'
  | '6nf'
  | 'uml_draft'
  | 'uml_critique'
  | 'ux_plan'
  | 'ui_synthesize'
  | 'logic_synthesize'
  | 'ux_polish'
  | 'data_synthesize'
  | 'visual_verify';

export interface Mc5dAiContext {
  appName?: string;
  chip?: string;
  profile?: string;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  activeBlock?: string;
  selectedBlock?: SelectedBlockAiContext;
  specDigest?: string;
  uxPlanDigest?: string;
  handlersSummary?: string;
  epocSummary?: string;
  currentLisp?: string;
  atomCount?: number;
  round?: number;
  step?: number;
  totalSteps?: number;
  priorOutput?: string;
  openQuestions?: string[];
  modelJson?: string;
  fbReportJson?: string;
  fbImageBase64?: string;
  fbHttpUrl?: string;
}

export interface Mc5dAiResponse {
  ok: true;
  mode: Mc5dAiMode;
  model: string;
  data: unknown;
  thinking?: string;
  durationMs?: number;
}

export type AiStreamEvent =
  | { type: 'start'; mode: Mc5dAiMode; model: string; base: string }
  | { type: 'thinking'; text: string }
  | { type: 'token'; text: string }
  | {
      type: 'done';
      mode: Mc5dAiMode;
      model: string;
      data: unknown;
      thinking?: string;
      raw?: string;
      durationMs: number;
    }
  | { type: 'error'; error: string; status?: number };

export interface StreamAssistOptions {
  signal?: AbortSignal;
  modelOverride?: string;
  enableThinking?: boolean;
  onEvent?: (evt: AiStreamEvent) => void;
}

export async function requestMc5dAiAssist(
  mode: Mc5dAiMode,
  prompt: string,
  context?: Mc5dAiContext,
  opts?: { signal?: AbortSignal; modelOverride?: string }
): Promise<Mc5dAiResponse> {
  const cfg = loadOllamaConfig();
  const model = (opts?.modelOverride?.trim() || cfg.model).trim();

  const cqnlSpecMode = resolveCqnlSpecMode(cfg.cqnlSpecMode, cfg.sendCqnlSpec);
  const selectedSpecSections = sanitizeSelectedSpecSections(cfg.selectedSpecSections);

  const res = await fetch('/api/mc5d/ai-assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: opts?.signal,
    body: JSON.stringify({
      mode,
      prompt,
      ollama: {
        baseUrl: cfg.baseUrl,
        model,
        keepAlive: cfg.keepAlive,
        numPredict: cfg.numPredict,
        cqnlSpecMode,
        selectedSpecSections,
        sendCqnlSpec: cqnlSpecMode !== 'none',
        customContextBlock: cfg.customContextBlock ?? '',
      },
      context: {
        ...context,
        widgets: context?.widgets?.map((w) => ({
          id: w.id,
          qtClass: w.qtClass,
          label: w.label,
          partId: w.partId,
          x: w.x,
          y: w.y,
          w: w.w,
          h: w.h,
          fontSize: w.fontSize,
          fontBold: w.fontBold,
          fontItalic: w.fontItalic,
          parentId: w.parentId,
        })),
      },
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    mode?: Mc5dAiMode;
    model?: string;
    data?: unknown;
    error?: string;
  };

  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `AI request failed (${res.status}).`);
  }

  return {
    ok: true,
    mode: payload.mode ?? mode,
    model: payload.model ?? model,
    data: payload.data,
  };
}

/**
 * Streaming NDJSON variant backed by `POST /api/mc5d/ai-stream`.
 * Emits live `thinking` and `token` deltas as Ollama computes locally so
 * users can watch progress and cancel slow runs cleanly.
 */
export async function requestMc5dAiStream(
  mode: Mc5dAiMode,
  prompt: string,
  context?: Mc5dAiContext,
  opts?: StreamAssistOptions
): Promise<Mc5dAiResponse> {
  const cfg = loadOllamaConfig();
  const model = (opts?.modelOverride?.trim() || cfg.model).trim();
  const enableThinking = opts?.enableThinking ?? (cfg.enableThinkingStream !== false);

  const cqnlSpecMode = resolveCqnlSpecMode(cfg.cqnlSpecMode, cfg.sendCqnlSpec);
  const selectedSpecSections = sanitizeSelectedSpecSections(cfg.selectedSpecSections);

  const res = await fetch('/api/mc5d/ai-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: opts?.signal,
    body: JSON.stringify({
      mode,
      prompt,
      think: enableThinking,
      ollama: {
        baseUrl: cfg.baseUrl,
        model,
        keepAlive: cfg.keepAlive,
        numPredict: cfg.numPredict,
        cqnlSpecMode,
        selectedSpecSections,
        sendCqnlSpec: cqnlSpecMode !== 'none',
        customContextBlock: cfg.customContextBlock ?? '',
      },
      context: {
        ...context,
        widgets: context?.widgets?.map((w) => ({
          id: w.id,
          qtClass: w.qtClass,
          label: w.label,
          partId: w.partId,
          x: w.x,
          y: w.y,
          w: w.w,
          h: w.h,
          fontSize: w.fontSize,
          fontBold: w.fontBold,
          fontItalic: w.fontItalic,
          parentId: w.parentId,
        })),
      },
    }),
  });

  if (!res.ok || !res.body) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `AI stream request failed (${res.status}).`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResp: Mc5dAiResponse | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let evt: AiStreamEvent;
      try {
        evt = JSON.parse(trimmed) as AiStreamEvent;
      } catch {
        continue;
      }
      opts?.onEvent?.(evt);
      if (evt.type === 'error') {
        throw new Error(evt.error || 'Ollama stream error.');
      }
      if (evt.type === 'done') {
        finalResp = {
          ok: true,
          mode: evt.mode ?? mode,
          model: evt.model ?? model,
          data: evt.data,
          thinking: evt.thinking,
          durationMs: evt.durationMs,
        };
      }
    }
  }

  if (buffer.trim()) {
    try {
      const evt = JSON.parse(buffer.trim()) as AiStreamEvent;
      opts?.onEvent?.(evt);
      if (evt.type === 'error') throw new Error(evt.error);
      if (evt.type === 'done') {
        finalResp = {
          ok: true,
          mode: evt.mode ?? mode,
          model: evt.model ?? model,
          data: evt.data,
          thinking: evt.thinking,
          durationMs: evt.durationMs,
        };
      }
    } catch (e) {
      if (e instanceof Error && !(e instanceof SyntaxError)) throw e;
    }
  }

  if (!finalResp) {
    throw new Error('Ollama stream closed before returning JSON output.');
  }
  return finalResp;
}
