/**
 * Express routes for Studio 5D AI assist (batch + streaming NDJSON via local Ollama).
 */
import type { Express } from 'express';
import {
  buildCqnlStageSystemPrompt,
  normalizeCqnlSpecMode,
  normalizeCqnlSpecStage,
  sanitizeCustomContextBlock,
  type CqnlAiMode,
  type CqnlSpecMode,
} from '../../src/engine/cqnl_llm_spec';
import {
  OLLAMA_MODEL,
  callOllama,
  extractJson,
  isValidModelTag,
  ollamaAvailable,
  parseSafeOllamaBase,
  sanitizeBase64Image,
} from '../config';
import {
  ALLOWED_AI_MODES,
  SYSTEM_BASE,
  buildAiUserPrompt,
  type AiAssistMode,
} from '../prompts';

interface Mc5dAiRequestBody {
  mode?: AiAssistMode;
  prompt?: string;
  think?: boolean;
  context?: Record<string, unknown>;
  ollama?: {
    baseUrl?: string;
    model?: string;
    keepAlive?: string;
    numPredict?: number;
    specMode?: CqnlSpecMode;
    selectedSpecStage?: CqnlAiMode;
    sendCqnlSpec?: boolean;
    customContextBlock?: unknown;
  };
}

export function registerMc5dAiRoutes(app: Express): void {
  app.post('/api/mc5d/ai-assist', async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = (req.body ?? {}) as Mc5dAiRequestBody;

    const mode: AiAssistMode =
      typeof body.mode === 'string' && ALLOWED_AI_MODES.has(body.mode as AiAssistMode)
        ? (body.mode as AiAssistMode)
        : 'idea';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }

    const reqBase = parseSafeOllamaBase(body.ollama?.baseUrl);
    if (!reqBase) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    const rawModel = body.ollama?.model ?? OLLAMA_MODEL;
    if (!isValidModelTag(rawModel)) {
      res.status(400).json({ error: 'Invalid Ollama model tag.' });
      return;
    }
    const reqModel = rawModel.trim();
    const reqKeepAlive =
      typeof body.ollama?.keepAlive === 'string' && body.ollama.keepAlive.trim()
        ? body.ollama.keepAlive.trim()
        : process.env.OLLAMA_KEEP_ALIVE || '24h';
    const reqNumPredict =
      typeof body.ollama?.numPredict === 'number' && body.ollama.numPredict > 0
        ? Math.floor(body.ollama.numPredict)
        : Number(process.env.OLLAMA_NUM_PREDICT || 4096);

    if (!(await ollamaAvailable(reqBase))) {
      res.status(503).json({
        error: `Ollama is not reachable at ${reqBase}. Start it with: ollama serve`,
      });
      return;
    }

    const specMode = normalizeCqnlSpecMode(body.ollama?.specMode, body.ollama?.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(body.ollama?.selectedSpecStage, mode);
    const customContextBlock = sanitizeCustomContextBlock(body.ollama?.customContextBlock);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      sendCqnlSpec: specMode !== 'none',
      customContextBlock,
    });

    const ctx = (body.context ?? {}) as Record<string, unknown>;
    const userInput = buildAiUserPrompt(mode, prompt, ctx);

    try {
      const text = await callOllama(systemPrompt, userInput, {
        base: reqBase,
        model: reqModel,
        keepAlive: reqKeepAlive,
        numPredict: reqNumPredict,
      });
      let parsed: unknown;
      try {
        parsed = extractJson(text);
      } catch (e) {
        res.status(502).json({
          error: 'Ollama returned non-JSON output.',
          raw: text.slice(0, 800),
          detail: e instanceof Error ? e.message : String(e),
          hint: 'Try a stronger instruct model (e.g. qwen2.5-coder:7b, llama3.2) or re-run; local models sometimes add prose.',
        });
        return;
      }
      res.json({ ok: true, mode, model: reqModel, data: parsed });
    } catch (err) {
      const e = err as { status?: number; message?: string };
      const status = typeof e.status === 'number' ? e.status : 502;
      res.status(status).json({
        error: e.message || 'Ollama request failed.',
      });
    }
  });

  app.post('/api/mc5d/ai-stream', async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = (req.body ?? {}) as Mc5dAiRequestBody;

    const mode: AiAssistMode =
      typeof body.mode === 'string' && ALLOWED_AI_MODES.has(body.mode as AiAssistMode)
        ? (body.mode as AiAssistMode)
        : 'idea';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }

    const reqBase = parseSafeOllamaBase(body.ollama?.baseUrl);
    if (!reqBase) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    const rawModel = body.ollama?.model ?? OLLAMA_MODEL;
    if (!isValidModelTag(rawModel)) {
      res.status(400).json({ error: 'Invalid Ollama model tag.' });
      return;
    }
    const reqModel = rawModel.trim();
    const reqKeepAlive =
      typeof body.ollama?.keepAlive === 'string' && body.ollama.keepAlive.trim()
        ? body.ollama.keepAlive.trim()
        : process.env.OLLAMA_KEEP_ALIVE || '24h';
    const reqNumPredict =
      typeof body.ollama?.numPredict === 'number' && body.ollama.numPredict > 0
        ? Math.floor(body.ollama.numPredict)
        : Number(process.env.OLLAMA_NUM_PREDICT || 4096);

    if (!(await ollamaAvailable(reqBase))) {
      res.status(503).json({
        error: `Ollama is not reachable at ${reqBase}. Start it with: ollama serve`,
      });
      return;
    }

    const specMode = normalizeCqnlSpecMode(body.ollama?.specMode, body.ollama?.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(body.ollama?.selectedSpecStage, mode);
    const customContextBlock = sanitizeCustomContextBlock(body.ollama?.customContextBlock);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      sendCqnlSpec: specMode !== 'none',
      customContextBlock,
    });

    const ctx = (body.context ?? {}) as Record<string, unknown>;
    const userInput = buildAiUserPrompt(mode, prompt, ctx);
    const visionImg = mode === 'visual_verify' ? sanitizeBase64Image(ctx.fbImageBase64) : null;
    const wantThink = body.think !== false;

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvt = (obj: Record<string, unknown>) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(obj)}\n`);
    };

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const t0 = Date.now();
    writeEvt({ type: 'start', mode, model: reqModel, base: reqBase });

    const doFetch = async (includeThink: boolean) => {
      const userMsg: Record<string, unknown> = { role: 'user', content: userInput };
      if (visionImg) userMsg.images = [visionImg];
      const payload: Record<string, unknown> = {
        model: reqModel,
        stream: true,
        format: 'json',
        keep_alive: reqKeepAlive,
        options: {
          temperature: 0.2,
          num_predict: Number.isFinite(reqNumPredict) && reqNumPredict > 0 ? reqNumPredict : 4096,
        },
        messages: [{ role: 'system', content: systemPrompt }, userMsg],
      };
      if (includeThink) payload.think = true;
      return fetch(`${reqBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    };

    try {
      let upstream = await doFetch(wantThink);
      if (!upstream.ok && wantThink && upstream.status === 400) {
        const errText = await upstream.text().catch(() => '');
        if (/think/i.test(errText)) {
          upstream = await doFetch(false);
        } else {
          writeEvt({ type: 'error', status: 400, error: errText.slice(0, 300) || 'Ollama rejected request.' });
          res.end();
          return;
        }
      }

      if (!upstream.ok || !upstream.body) {
        const errText = await upstream.text().catch(() => '');
        writeEvt({
          type: 'error',
          status: upstream.status,
          error: `Ollama error ${upstream.status}: ${errText.slice(0, 300)}`,
        });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let thinkingAcc = '';
      let contentAcc = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const chunk = JSON.parse(trimmed) as {
              message?: { content?: string; thinking?: string };
              response?: string;
              error?: string;
            };
            if (chunk.error) {
              writeEvt({ type: 'error', error: chunk.error });
              res.end();
              return;
            }
            const th = chunk.message?.thinking;
            if (typeof th === 'string' && th) {
              thinkingAcc += th;
              writeEvt({ type: 'thinking', text: th });
            }
            const tok = chunk.message?.content ?? chunk.response;
            if (typeof tok === 'string' && tok) {
              contentAcc += tok;
              writeEvt({ type: 'token', text: tok });
            }
          } catch {
            /* ignore partial line */
          }
        }
      }

      if (controller.signal.aborted) {
        res.end();
        return;
      }

      let parsed: unknown;
      try {
        parsed = extractJson(contentAcc);
      } catch (e) {
        writeEvt({
          type: 'error',
          status: 502,
          error: `Ollama returned non-JSON output: ${e instanceof Error ? e.message : String(e)}`,
        });
        res.end();
        return;
      }

      writeEvt({
        type: 'done',
        mode,
        model: reqModel,
        data: parsed,
        thinking: thinkingAcc.slice(0, 8000),
        raw: contentAcc.slice(0, 2000),
        durationMs: Date.now() - t0,
      });
      res.end();
    } catch (err) {
      if (!controller.signal.aborted) {
        writeEvt({
          type: 'error',
          status: 502,
          error: err instanceof Error ? err.message : 'Ollama stream failed.',
        });
      }
      if (!res.writableEnded) res.end();
    }
  });
}
