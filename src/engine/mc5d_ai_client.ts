/**
 * Browser client for `/api/mc5d/ai-assist` (local Ollama).
 * Sends Studio-saved model config so the server uses the user's choice.
 */

import type { QtCanvasWidget } from './qt_wysiwyg';
import { loadOllamaConfig } from './ollama_config';

export type Mc5dAiMode = 'idea' | 'handler' | 'lisp_loop' | '6nf';

export interface Mc5dAiContext {
  appName?: string;
  chip?: string;
  profile?: string;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  activeBlock?: string;
  currentLisp?: string;
  atomCount?: number;
}

export interface Mc5dAiResponse {
  ok: true;
  mode: Mc5dAiMode;
  model: string;
  data: unknown;
}

export async function requestMc5dAiAssist(
  mode: Mc5dAiMode,
  prompt: string,
  context?: Mc5dAiContext
): Promise<Mc5dAiResponse> {
  const cfg = loadOllamaConfig();

  const res = await fetch('/api/mc5d/ai-assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode,
      prompt,
      ollama: {
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        keepAlive: cfg.keepAlive,
        numPredict: cfg.numPredict,
      },
      context: {
        ...context,
        widgets: context?.widgets?.map((w) => ({
          id: w.id,
          qtClass: w.qtClass,
          label: w.label,
          partId: w.partId,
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
    model: payload.model ?? cfg.model,
    data: payload.data,
  };
}
