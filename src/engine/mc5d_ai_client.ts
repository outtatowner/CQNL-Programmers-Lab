/**
 * Browser client for the server-side Gemini AI assistant route (`/api/mc5d/ai-assist`).
 * Never imports `@google/genai` or reads API keys on the client.
 */

import type { QtCanvasWidget } from './qt_wysiwyg';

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
  const res = await fetch('/api/mc5d/ai-assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode,
      prompt,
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
    model: payload.model ?? 'gemini-helium',
    data: payload.data,
  };
}
