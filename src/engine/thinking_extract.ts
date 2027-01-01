/**
 * Universal Thinking Buffer Extractor (pure logic, browser + server safe).
 *
 * Different local Ollama models return reasoning traces in different places:
 *   1. Native Ollama field: `chunk.message.thinking`
 *   2. Reasoning fields:    `chunk.message.reasoning` / `chunk.message.reasoning_content`
 *   3. Inline XML tags:     `<think>...</think>`, `<thought>...</thought>`, `<reasoning>...</reasoning>`
 *   4. No thinking emitted: plain JSON content only
 *
 * This module normalizes all four cases deterministically in both streaming
 * and batch modes so thinking tokens are captured cleanly while keeping JSON
 * output free of reasoning tags.
 */

export type ThinkingCaptureStatus =
  | 'native'
  | 'inline_tag'
  | 'not_emitted'
  | 'unsupported_fallback'
  | 'disabled';

const OPEN_TAGS = ['<think>', '<thought>', '<reasoning>'] as const;
const CLOSE_TAGS = ['</think>', '</thought>', '</reasoning>'] as const;

export const MAX_THINKING_BUFFER_CHARS = 65536;

/**
 * Extracts native thinking/reasoning text from an Ollama NDJSON chunk or batch response.
 */
export function extractChunkThinking(chunk: unknown): string {
  if (!chunk || typeof chunk !== 'object') return '';
  const obj = chunk as Record<string, unknown>;
  const msg = obj.message && typeof obj.message === 'object'
    ? (obj.message as Record<string, unknown>)
    : undefined;

  const candidates = [
    msg?.thinking,
    msg?.reasoning,
    msg?.reasoning_content,
    obj.thinking,
    obj.reasoning,
    obj.reasoning_content,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.length > 0) {
      return c;
    }
  }
  return '';
}

/**
 * Batch extraction of inline `<think>...</think>`, `<thought>...</thought>`,
 * and `<reasoning>...</reasoning>` blocks from a full response string.
 */
export function extractInlineThinkingFromText(raw: string): {
  thinking: string;
  content: string;
  foundInlineTag: boolean;
} {
  if (!raw) {
    return { thinking: '', content: '', foundInlineTag: false };
  }
  const thinkingParts: string[] = [];
  let foundInlineTag = false;

  // Match well-formed paired tags first (case-insensitive)
  let remaining = raw.replace(
    /<(think|thought|reasoning)>([\s\S]*?)<\/\1>/gi,
    (_m, _tag, inner: string) => {
      foundInlineTag = true;
      if (inner.trim()) thinkingParts.push(inner.trim());
      return '';
    }
  );

  // Handle unclosed trailing opening tag if the model was cut off mid-thought
  const unclosedMatch = remaining.match(/<(think|thought|reasoning)>([\s\S]*)$/i);
  if (unclosedMatch && typeof unclosedMatch.index === 'number') {
    foundInlineTag = true;
    const inner = unclosedMatch[2] ?? '';
    if (inner.trim()) thinkingParts.push(inner.trim());
    remaining = remaining.slice(0, unclosedMatch.index);
  }

  return {
    thinking: thinkingParts.join('\n\n').slice(0, MAX_THINKING_BUFFER_CHARS),
    content: remaining.trim(),
    foundInlineTag,
  };
}

export interface StreamingThinkDelta {
  thinkingDelta: string;
  contentDelta: string;
  sawInlineTag: boolean;
}

export interface StreamingThinkExtractor {
  push: (chunk: string) => StreamingThinkDelta;
  flush: () => StreamingThinkDelta;
  sawInlineTag: () => boolean;
}

/**
 * Streaming parser that splits `<think>...</think>` / `<thought>...</thought>` /
 * `<reasoning>...</reasoning>` across arbitrary token boundaries without leaking
 * partial tags into either stream.
 */
export function createStreamingThinkExtractor(): StreamingThinkExtractor {
  let inThink = false;
  let activeCloseTag = '</think>';
  let pending = '';
  let detectedInline = false;

  const findNextOpenTag = (s: string): { index: number; openLen: number; closeTag: string } | null => {
    const lower = s.toLowerCase();
    let bestIdx = -1;
    let bestOpenLen = 0;
    let bestClose = '</think>';
    for (let i = 0; i < OPEN_TAGS.length; i += 1) {
      const idx = lower.indexOf(OPEN_TAGS[i]);
      if (idx >= 0 && (bestIdx < 0 || idx < bestIdx)) {
        bestIdx = idx;
        bestOpenLen = OPEN_TAGS[i].length;
        bestClose = CLOSE_TAGS[i];
      }
    }
    return bestIdx >= 0 ? { index: bestIdx, openLen: bestOpenLen, closeTag: bestClose } : null;
  };

  const trailingPartialTagLength = (s: string, tags: readonly string[]): number => {
    const lower = s.toLowerCase();
    const maxLen = Math.max(...tags.map((t) => t.length)) - 1;
    const checkStart = Math.max(0, lower.length - maxLen);
    for (let i = checkStart; i < lower.length; i += 1) {
      const suffix = lower.slice(i);
      if (tags.some((t) => t.startsWith(suffix))) {
        return suffix.length;
      }
    }
    return 0;
  };

  const push = (chunk: string): StreamingThinkDelta => {
    if (!chunk) {
      return { thinkingDelta: '', contentDelta: '', sawInlineTag: detectedInline };
    }
    pending += chunk;
    let thinkingDelta = '';
    let contentDelta = '';

    while (pending.length > 0) {
      if (!inThink) {
        const hit = findNextOpenTag(pending);
        if (hit) {
          if (hit.index > 0) contentDelta += pending.slice(0, hit.index);
          pending = pending.slice(hit.index + hit.openLen);
          inThink = true;
          activeCloseTag = hit.closeTag;
          detectedInline = true;
          continue;
        }
        const hold = trailingPartialTagLength(pending, OPEN_TAGS);
        if (hold < pending.length) {
          contentDelta += pending.slice(0, pending.length - hold);
          pending = pending.slice(pending.length - hold);
        }
        break;
      } else {
        const lower = pending.toLowerCase();
        const closeIdx = lower.indexOf(activeCloseTag);
        if (closeIdx >= 0) {
          if (closeIdx > 0) thinkingDelta += pending.slice(0, closeIdx);
          pending = pending.slice(closeIdx + activeCloseTag.length);
          inThink = false;
          continue;
        }
        const hold = trailingPartialTagLength(pending, [activeCloseTag]);
        if (hold < pending.length) {
          thinkingDelta += pending.slice(0, pending.length - hold);
          pending = pending.slice(pending.length - hold);
        }
        break;
      }
    }

    return { thinkingDelta, contentDelta, sawInlineTag: detectedInline };
  };

  const flush = (): StreamingThinkDelta => {
    if (!pending) {
      return { thinkingDelta: '', contentDelta: '', sawInlineTag: detectedInline };
    }
    const rest = pending;
    pending = '';
    return inThink
      ? { thinkingDelta: rest, contentDelta: '', sawInlineTag: detectedInline }
      : { thinkingDelta: '', contentDelta: rest, sawInlineTag: detectedInline };
  };

  return {
    push,
    flush,
    sawInlineTag: () => detectedInline,
  };
}
