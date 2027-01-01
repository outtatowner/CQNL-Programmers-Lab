/**
 * MC5D AI assist (batch + streaming NDJSON) routes backed by local Ollama,
 * with universal thinking-buffer extraction, per-member dataset injection,
 * and safe allowlisted web-search grounding / Ollama tool-calling.
 */
import type { Express, Request, Response } from 'express';
import {
  OLLAMA_MODEL,
  callOllamaWithThinking,
  extractJson,
  isValidModelTag,
  ollamaAvailable,
  parseSafeOllamaBase,
  sanitizeBase64Image,
} from '../config';
import { ALLOWED_AI_MODES, SYSTEM_BASE, buildAiUserPrompt, type AiAssistMode } from '../prompts';
import {
  OLLAMA_WEB_SEARCH_TOOL,
  buildStageResearchQuery,
  formatWebSearchFindingsForPrompt,
  performSafeWebSearch,
  sanitizeSearchQuery,
  type WebSearchResponse,
} from '../webSearch';
import {
  buildCqnlStageSystemPrompt,
  normalizeCqnlSpecMode,
  normalizeCqnlSpecStage,
} from '../../src/engine/cqnl_llm_spec';
import {
  MAX_THINKING_BUFFER_CHARS,
  createStreamingThinkExtractor,
  extractChunkThinking,
  type ThinkingCaptureStatus,
} from '../../src/engine/thinking_extract';

const MAX_TOOL_SEARCH_CALLS = 2;

interface OllamaToolCall {
  function?: {
    name?: string;
    arguments?: Record<string, unknown> | string;
  };
}

/**
 * Attempts a bounded Ollama native tool-calling research round (`web_search`)
 * when a team member insists on web search and the model supports tool calling.
 * Automatically returns `{ supported: false, searches: [] }` if Ollama returns
 * 400 (model does not support tools), letting the caller fall back to safe
 * pre-flight server-side web search grounding.
 */
async function tryOllamaToolWebSearch(opts: {
  ollamaBase: string;
  model: string;
  keepAlive: string;
  system: string;
  userPrompt: string;
  emitSearch: (search: WebSearchResponse) => void;
  emitThinking?: (text: string) => void;
}): Promise<{ supported: boolean; searches: WebSearchResponse[]; extraThinking: string }> {
  const { ollamaBase, model, keepAlive, system, userPrompt, emitSearch, emitThinking } = opts;
  const searches: WebSearchResponse[] = [];
  let extraThinking = '';

  const toolDirective =
    `${userPrompt}\n\n` +
    '[RESEARCH CHECKPOINT]: Before producing your final JSON, if any sensor/display protocol, ESP32 pinout, Qt<T> widget mapping, or technical definition benefits from verification, call the `web_search` tool now (1-2 focused queries). Otherwise briefly state that no external search is needed.';

  try {
    const res = await fetch(`${ollamaBase}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        keep_alive: keepAlive,
        tools: [OLLAMA_WEB_SEARCH_TOOL],
        options: { temperature: 0.1, num_predict: 512 },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: toolDirective },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      return { supported: false, searches: [], extraThinking: '' };
    }

    const payload = (await res.json()) as {
      message?: {
        content?: string;
        thinking?: string;
        reasoning?: string;
        reasoning_content?: string;
        tool_calls?: OllamaToolCall[];
      };
    };

    const nativeThought = extractChunkThinking(payload);
    if (nativeThought) {
      extraThinking = nativeThought.slice(0, 4000);
      emitThinking?.(`[tool-research] ${extraThinking}\n`);
    }

    const calls = Array.isArray(payload.message?.tool_calls) ? payload.message!.tool_calls! : [];
    for (const call of calls.slice(0, MAX_TOOL_SEARCH_CALLS)) {
      if (call.function?.name !== 'web_search') continue;
      let queryArg = '';
      const rawArgs = call.function.arguments;
      if (typeof rawArgs === 'string') {
        try {
          const parsed = JSON.parse(rawArgs) as { query?: unknown };
          queryArg = sanitizeSearchQuery(parsed.query);
        } catch {
          queryArg = sanitizeSearchQuery(rawArgs);
        }
      } else if (rawArgs && typeof rawArgs === 'object') {
        queryArg = sanitizeSearchQuery((rawArgs as Record<string, unknown>).query);
      }
      if (!queryArg) continue;
      const result = await performSafeWebSearch(queryArg, { maxResults: 4 });
      searches.push(result);
      emitSearch(result);
    }

    return { supported: true, searches, extraThinking };
  } catch {
    return { supported: false, searches: [], extraThinking: '' };
  }
}

export function registerMc5dAiRoutes(app: Express): void {
  // Safe allowlisted web search endpoint (DuckDuckGo Instant Answer + Wikipedia API only)
  app.post('/api/mc5d/web-search', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { query?: unknown; maxResults?: unknown };
    const query = sanitizeSearchQuery(body.query);
    if (!query) {
      res.status(400).json({ ok: false, error: 'A non-empty search query (max 180 chars) is required.' });
      return;
    }
    const maxResults =
      typeof body.maxResults === 'number' && Number.isFinite(body.maxResults)
        ? Math.max(1, Math.min(6, Math.round(body.maxResults)))
        : 4;
    const result = await performSafeWebSearch(query, { maxResults });
    res.json({ ok: true, ...result });
  });

  app.post('/api/mc5d/ai-assist', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      mode?: unknown;
      prompt?: unknown;
      context?: unknown;
      ollamaBaseUrl?: unknown;
      model?: unknown;
      sendCqnlSpec?: unknown;
      specMode?: unknown;
      selectedSpecStage?: unknown;
      customContextBlock?: unknown;
      memberDatasetBlock?: unknown;
      enableWebSearch?: unknown;
      enableThinking?: unknown;
    };
    const mode = typeof body.mode === 'string' ? (body.mode as AiAssistMode) : 'idea';
    if (!ALLOWED_AI_MODES.has(mode)) {
      res.status(400).json({ ok: false, error: 'Invalid AI assist mode.' });
      return;
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 2400) {
      res.status(400).json({ ok: false, error: 'Prompt is required (max 2400 chars).' });
      return;
    }

    const ollamaBase = parseSafeOllamaBase(body.ollamaBaseUrl);
    if (!ollamaBase) {
      res.status(400).json({ ok: false, error: 'Invalid Ollama base URL.' });
      return;
    }
    const requestedModel =
      body.model !== undefined && body.model !== null && String(body.model).trim() !== ''
        ? String(body.model).trim()
        : OLLAMA_MODEL;
    if (!isValidModelTag(requestedModel)) {
      res.status(400).json({ ok: false, error: 'Invalid Ollama model tag.' });
      return;
    }

    if (!(await ollamaAvailable(ollamaBase))) {
      res.status(503).json({
        ok: false,
        error: `Ollama is not reachable at ${ollamaBase}. Start Ollama (e.g. \`ollama serve\`) and ensure model \`${requestedModel}\` is pulled.`,
      });
      return;
    }

    const ctx =
      body.context && typeof body.context === 'object'
        ? ({ ...(body.context as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const enableWebSearch = body.enableWebSearch === true;
    const enableThinking = body.enableThinking !== false;

    const webSearches: WebSearchResponse[] = [];
    if (enableWebSearch) {
      const q = buildStageResearchQuery(mode, prompt, ctx);
      if (q) {
        const searchRes = await performSafeWebSearch(q, { maxResults: 4 });
        webSearches.push(searchRes);
        const formatted = formatWebSearchFindingsForPrompt(webSearches);
        if (formatted) {
          ctx.webSearchBlock = formatted;
        }
      }
    }

    const userPrompt = buildAiUserPrompt(mode, prompt, ctx);
    const specMode = normalizeCqnlSpecMode(
      body.specMode,
      typeof body.sendCqnlSpec === 'boolean' ? body.sendCqnlSpec : undefined
    );
    const selectedSpecStage = normalizeCqnlSpecStage(body.selectedSpecStage, mode);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      customContextBlock: body.customContextBlock,
      memberDatasetBlock: body.memberDatasetBlock,
      insistWebSearch: enableWebSearch,
      enableThinking,
    });

    try {
      const result = await callOllamaWithThinking(systemPrompt, userPrompt, {
        base: ollamaBase,
        model: requestedModel,
        enableThinking,
      });
      const parsed = extractJson(result.text);
      res.json({
        ok: true,
        mode,
        model: requestedModel,
        data: parsed,
        raw: result.text.slice(0, 16000),
        thinking: result.thinking,
        thinkingStatus: result.thinkingStatus,
        webSearches,
      });
    } catch (err: unknown) {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message = err instanceof Error ? err.message : 'Local AI request failed.';
      res.status(status).json({ ok: false, error: message, webSearches });
    }
  });

  // Streaming NDJSON AI stage endpoint (live thinking buffer + web search + optional /dev/fb1 vision image)
  app.post('/api/mc5d/ai-stream', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      mode?: unknown;
      prompt?: unknown;
      context?: unknown;
      ollamaBaseUrl?: unknown;
      model?: unknown;
      enableThinking?: unknown;
      enableWebSearch?: unknown;
      sendCqnlSpec?: unknown;
      specMode?: unknown;
      selectedSpecStage?: unknown;
      customContextBlock?: unknown;
      memberDatasetBlock?: unknown;
    };
    const mode = typeof body.mode === 'string' ? (body.mode as AiAssistMode) : 'idea';
    if (!ALLOWED_AI_MODES.has(mode)) {
      res.status(400).json({ ok: false, error: 'Invalid AI assist mode.' });
      return;
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 2400) {
      res.status(400).json({ ok: false, error: 'Prompt is required (max 2400 chars).' });
      return;
    }

    const ollamaBase = parseSafeOllamaBase(body.ollamaBaseUrl);
    if (!ollamaBase) {
      res.status(400).json({ ok: false, error: 'Invalid Ollama base URL.' });
      return;
    }
    const requestedModel =
      body.model !== undefined && body.model !== null && String(body.model).trim() !== ''
        ? String(body.model).trim()
        : OLLAMA_MODEL;
    if (!isValidModelTag(requestedModel)) {
      res.status(400).json({ ok: false, error: 'Invalid Ollama model tag.' });
      return;
    }

    if (!(await ollamaAvailable(ollamaBase))) {
      res.status(503).json({
        ok: false,
        error: `Ollama is not reachable at ${ollamaBase}. Start Ollama and pull \`${requestedModel}\`.`,
      });
      return;
    }

    const ctx =
      body.context && typeof body.context === 'object'
        ? ({ ...(body.context as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const imageB64 = sanitizeBase64Image(ctx.fbImageBase64);
    const wantThinking = body.enableThinking !== false;
    const enableWebSearch = body.enableWebSearch === true;
    const numPredict = Number(process.env.OLLAMA_NUM_PREDICT || 4096);
    const keepAlive = process.env.OLLAMA_KEEP_ALIVE || '24h';

    const specMode = normalizeCqnlSpecMode(
      body.specMode,
      typeof body.sendCqnlSpec === 'boolean' ? body.sendCqnlSpec : undefined
    );
    const selectedSpecStage = normalizeCqnlSpecStage(body.selectedSpecStage, mode);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      customContextBlock: body.customContextBlock,
      memberDatasetBlock: body.memberDatasetBlock,
      insistWebSearch: enableWebSearch,
      enableThinking: wantThinking,
    });

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (evt: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(evt)}\n`);
      }
    };

    const ac = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) ac.abort();
    });

    writeEvent({
      type: 'start',
      mode,
      model: requestedModel,
      hasImage: Boolean(imageB64),
      webSearchEnabled: enableWebSearch,
      thinkingEnabled: wantThinking,
    });

    const webSearches: WebSearchResponse[] = [];
    let thinkingAcc = '';

    // Insist on web search refinement when member has enableWebSearch=true
    if (enableWebSearch && !ac.signal.aborted) {
      const basePromptForSearch = buildAiUserPrompt(mode, prompt, ctx);
      // 1. Try native Ollama tool-calling if non-vision stage
      if (!imageB64) {
        const toolProbe = await tryOllamaToolWebSearch({
          ollamaBase,
          model: requestedModel,
          keepAlive,
          system: systemPrompt,
          userPrompt: basePromptForSearch,
          emitSearch: (searchRes) => {
            writeEvent({
              type: 'search',
              query: searchRes.query,
              results: searchRes.results,
              source: searchRes.source,
              elapsedMs: searchRes.elapsedMs,
              via: 'ollama_tool',
              ...(searchRes.error ? { error: searchRes.error } : {}),
            });
          },
          emitThinking: (text) => {
            if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
              thinkingAcc += text;
            }
            writeEvent({ type: 'thinking', text });
          },
        });
        webSearches.push(...toolProbe.searches);
      }

      // 2. If model did not support tools or skipped calling web_search, insist via pre-flight safe search grounding
      if (webSearches.length === 0 && !ac.signal.aborted) {
        const derivedQuery = buildStageResearchQuery(mode, prompt, ctx);
        if (derivedQuery) {
          const searchRes = await performSafeWebSearch(derivedQuery, { maxResults: 4 });
          webSearches.push(searchRes);
          writeEvent({
            type: 'search',
            query: searchRes.query,
            results: searchRes.results,
            source: searchRes.source,
            elapsedMs: searchRes.elapsedMs,
            via: 'preflight_grounding',
            ...(searchRes.error ? { error: searchRes.error } : {}),
          });
          if (searchRes.results.length > 0) {
            const digestNote = `[web-search] "${searchRes.query}" (${searchRes.results.length} hits via ${searchRes.source})\n`;
            if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
              thinkingAcc += digestNote;
            }
            writeEvent({ type: 'thinking', text: digestNote });
          }
        }
      }

      const formattedFindings = formatWebSearchFindingsForPrompt(webSearches);
      if (formattedFindings) {
        ctx.webSearchBlock = formattedFindings;
      }
    }

    const userPrompt = buildAiUserPrompt(mode, prompt, ctx);

    const buildPayload = (withThink: boolean, withImage: boolean) => {
      const userMsg: Record<string, unknown> = { role: 'user', content: userPrompt };
      if (withImage && imageB64) {
        userMsg.images = [imageB64];
      }
      const payload: Record<string, unknown> = {
        model: requestedModel,
        stream: true,
        format: 'json',
        keep_alive: keepAlive,
        options: {
          temperature: 0.2,
          num_predict: Number.isFinite(numPredict) && numPredict > 0 ? numPredict : 4096,
        },
        messages: [
          { role: 'system', content: systemPrompt },
          userMsg,
        ],
      };
      if (withThink) {
        payload.think = true;
      }
      return payload;
    };

    try {
      let useThink = wantThinking;
      let useImage = Boolean(imageB64);
      let usedThinkFallback = false;

      let upstream = await fetch(`${ollamaBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(useThink, useImage)),
        signal: ac.signal,
      });

      // Graceful fallback when model rejects `think: true` or vision images (400)
      if (!upstream.ok && upstream.status === 400) {
        const errBody = await upstream.text().catch(() => '');
        if (useThink && /think/i.test(errBody)) {
          useThink = false;
          usedThinkFallback = true;
        }
        if (useImage && /image|vision|multimodal/i.test(errBody)) {
          useImage = false;
        }
        if (!useThink || !useImage) {
          upstream = await fetch(`${ollamaBase}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildPayload(useThink, useImage)),
            signal: ac.signal,
          });
        } else {
          writeEvent({ type: 'error', error: `Ollama error 400: ${errBody.slice(0, 260)}` });
          res.end();
          return;
        }
      }

      if (!upstream.ok || !upstream.body) {
        const errBody = await upstream.text().catch(() => '');
        writeEvent({
          type: 'error',
          error: `Ollama error ${upstream.status}: ${errBody.slice(0, 260)}`,
        });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let contentAcc = '';
      let sawNativeThinking = false;
      const inlineExtractor = createStreamingThinkExtractor();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl = buf.indexOf('\n');
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          nl = buf.indexOf('\n');
          if (!line) continue;
          try {
            const chunk = JSON.parse(line) as {
              message?: {
                thinking?: string;
                reasoning?: string;
                reasoning_content?: string;
                content?: string;
              };
              response?: string;
              error?: string;
            };
            if (chunk.error) {
              writeEvent({ type: 'error', error: chunk.error });
              res.end();
              return;
            }
            const nativeThinking = extractChunkThinking(chunk);
            if (nativeThinking) {
              sawNativeThinking = true;
              if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
                thinkingAcc += nativeThinking;
              }
              writeEvent({ type: 'thinking', text: nativeThinking });
            }
            const rawToken = chunk.message?.content ?? chunk.response ?? '';
            if (rawToken) {
              const split = inlineExtractor.push(rawToken);
              if (split.thinkingDelta) {
                if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
                  thinkingAcc += split.thinkingDelta;
                }
                writeEvent({ type: 'thinking', text: split.thinkingDelta });
              }
              if (split.contentDelta) {
                contentAcc += split.contentDelta;
                writeEvent({ type: 'token', text: split.contentDelta });
              }
            }
          } catch {
            /* ignore partial line */
          }
        }
      }

      const flushed = inlineExtractor.flush();
      if (flushed.thinkingDelta) {
        if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
          thinkingAcc += flushed.thinkingDelta;
        }
        writeEvent({ type: 'thinking', text: flushed.thinkingDelta });
      }
      if (flushed.contentDelta) {
        contentAcc += flushed.contentDelta;
        writeEvent({ type: 'token', text: flushed.contentDelta });
      }

      const thinkingStatus: ThinkingCaptureStatus = !wantThinking
        ? 'disabled'
        : sawNativeThinking
          ? 'native'
          : inlineExtractor.sawInlineTag()
            ? 'inline_tag'
            : usedThinkFallback
              ? 'unsupported_fallback'
              : 'not_emitted';

      const parsed = extractJson(contentAcc);
      writeEvent({
        type: 'done',
        mode,
        model: requestedModel,
        data: parsed,
        raw: contentAcc.slice(0, 16000),
        thinking: thinkingAcc.slice(0, MAX_THINKING_BUFFER_CHARS),
        thinkingStatus,
        webSearches,
      });
      res.end();
    } catch (err: unknown) {
      if (!ac.signal.aborted) {
        const message = err instanceof Error ? err.message : 'Streaming AI request failed.';
        writeEvent({ type: 'error', error: message });
      }
      res.end();
    }
  });
}
