/**
 * CQNL Studio server — local Ollama AI assist (no cloud keys).
 * Drop-in replacement for the Gemini-backed server.ts
 */
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const OLLAMA_BASE = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

type AiAssistMode = 'idea' | 'handler' | 'lisp_loop' | '6nf';

const SYSTEM_BASE =
  'You are the CQNL co-author assistant for an ESP32-S3 Studio. ' +
  'You speak in precise, runnable CQNL Lisp and structured JSON only. ' +
  'Never invent hardware pins outside the allowed partId set. ' +
  'Return strictly valid JSON matching the requested schema. No markdown fences.';

const IDEA_SCHEMA_HINT = `{
  "appName": "string (2-4 words)",
  "summary": "one sentence",
  "lispLoop": "runnable CQNL Lisp with (define ...) (emit ...)",
  "widgets": [{ "qtClass": "QLabel|QLCDNumber|QPushButton|QSlider|QDial|...", "label": "", "value": "", "x":0, "y":0, "w":0, "h":0, "action": "", "partId": "" }],
  "handlers": [{ "label": "", "widgetIndex": 0, "event": "onClick|onChange|onTick", "fromState": "", "targetState": "", "rawExpr": "(emit ...)" }],
  "atoms6nf": [{ "entityType": "", "entityId": "", "attr": "", "value": "", "valueType": "int|q16|text|bool" }]
}`;

const HANDLER_SCHEMA_HINT = `{
  "label": "",
  "event": "onClick|onChange|onToggle|onTick|onBoot|onDbCommit",
  "fromState": "",
  "targetState": "",
  "rawExpr": "(emit ...)",
  "explanation": ""
}`;

const LISP_LOOP_SCHEMA_HINT = `{
  "lispCode": "runnable CQNL Lisp with (define ...) (if ...) (emit ...)",
  "explanation": ""
}`;

const ATOMS_6NF_SCHEMA_HINT = `{
  "atoms": [{ "entityType": "", "entityId": "", "attr": "", "value": "", "valueType": "int|q16|text|bool" }],
  "explanation": ""
}`;

async function ollamaAvailable(): Promise<boolean> {
  try {
    // Short probe only — does not constrain generation.
    const res = await fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  // Prefer fenced block if present
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : trimmed;
  // Find outermost object/array
  const startObj = candidate.indexOf('{');
  const startArr = candidate.indexOf('[');
  let start = -1;
  if (startObj >= 0 && (startArr < 0 || startObj < startArr)) start = startObj;
  else if (startArr >= 0) start = startArr;
  if (start < 0) throw new Error('No JSON object/array found in model output.');
  const slice = candidate.slice(start);
  // Try progressive parse from end
  for (let end = slice.length; end > 0; end--) {
    try {
      return JSON.parse(slice.slice(0, end));
    } catch {
      /* keep shrinking */
    }
  }
  throw new Error('Failed to parse JSON from model output.');
}

/**
 * Local generation: wall-clock time is free.
 * No AbortSignal / fetch timeout — leave for the night, return to finished work.
 * Express default request timeout is also disabled for the AI route.
 */
async function callOllama(system: string, user: string): Promise<string> {
  const numPredict = Number(process.env.OLLAMA_NUM_PREDICT || 4096);
  const keepAlive = process.env.OLLAMA_KEEP_ALIVE || '24h';

  // Intentionally no AbortSignal.timeout — local inference may run for hours.
  const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      format: 'json',
      keep_alive: keepAlive,
      options: {
        temperature: 0.2,
        num_predict: Number.isFinite(numPredict) && numPredict > 0 ? numPredict : 4096,
      },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw Object.assign(new Error(`Ollama error ${res.status}: ${body.slice(0, 300)}`), {
      status: res.status >= 400 && res.status < 600 ? res.status : 502,
    });
  }

  const payload = (await res.json()) as {
    message?: { content?: string };
    response?: string;
  };
  const text = payload.message?.content ?? payload.response ?? '';
  if (!text.trim()) {
    throw Object.assign(new Error('Ollama returned an empty response.'), { status: 502 });
  }
  return text;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req, res) => {
    const up = await ollamaAvailable();
    res.json({
      ok: true,
      aiConfigured: up,
      provider: 'ollama',
      model: OLLAMA_MODEL,
      base: OLLAMA_BASE,
    });
  });

  app.post('/api/mc5d/ai-assist', async (req, res) => {
    // Infinite wall-clock budget for local co-author runs (overnight-safe).
    req.setTimeout(0);
    res.setTimeout(0);
    const body = req.body as {
      mode?: AiAssistMode;
      prompt?: string;
      context?: Record<string, unknown>;
    };

    const mode: AiAssistMode =
      body.mode === 'handler' || body.mode === 'lisp_loop' || body.mode === '6nf' || body.mode === 'idea'
        ? body.mode
        : 'idea';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }

    if (!(await ollamaAvailable())) {
      res.status(503).json({
        error: `Ollama is not reachable at ${OLLAMA_BASE}. Start it with: ollama serve`,
      });
      return;
    }

    const ctx = body.context ?? {};
    const ctxSummary = JSON.stringify(ctx).slice(0, 1200);

    let schemaHint = IDEA_SCHEMA_HINT;
    let userInput = '';

    if (mode === 'idea') {
      schemaHint = IDEA_SCHEMA_HINT;
      userInput =
        `Design a complete CQNL ESP32 app idea for: "${prompt}".\n` +
        `Current context: ${ctxSummary}\n` +
        `Wire widgets, handlers, lispLoop, and 6NF atoms.\n` +
        `Respond with JSON only matching this shape:\n${schemaHint}`;
    } else if (mode === 'handler') {
      schemaHint = HANDLER_SCHEMA_HINT;
      userInput =
        `Design one reactive CQNL Lisp handler for: "${prompt}".\n` +
        `Current context: ${ctxSummary}\n` +
        `Keep rawExpr clean and runnable, e.g. (emit (+ 20 22)).\n` +
        `Respond with JSON only matching this shape:\n${schemaHint}`;
    } else if (mode === 'lisp_loop') {
      schemaHint = LISP_LOOP_SCHEMA_HINT;
      userInput =
        `Design a concise runnable CQNL Lisp logic loop for: "${prompt}".\n` +
        `Current context: ${ctxSummary}\n` +
        `Use (define ...) (if ...) arithmetic and (emit ...).\n` +
        `Respond with JSON only matching this shape:\n${schemaHint}`;
    } else {
      schemaHint = ATOMS_6NF_SCHEMA_HINT;
      userInput =
        `Generate 4 to 8 normalized 6NF atomic tuples for: "${prompt}".\n` +
        `Current context: ${ctxSummary}\n` +
        `Respond with JSON only matching this shape:\n${schemaHint}`;
    }

    try {
      const text = await callOllama(SYSTEM_BASE, userInput);
      let parsed: unknown;
      try {
        parsed = extractJson(text);
      } catch (e) {
        res.status(502).json({
          error: 'Ollama returned non-JSON output.',
          raw: text.slice(0, 400),
          detail: e instanceof Error ? e.message : String(e),
        });
        return;
      }
      res.json({ ok: true, mode, model: OLLAMA_MODEL, data: parsed });
    } catch (err) {
      const e = err as { status?: number; message?: string };
      const status = typeof e.status === 'number' ? e.status : 502;
      res.status(status).json({
        error: e.message || 'Ollama request failed.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CQNL Studio (Ollama) running on http://localhost:${PORT}`);
    console.log(`  model=${OLLAMA_MODEL}  base=${OLLAMA_BASE}`);
    console.log(`  AI route timeout: none (local overnight-safe)`);
  });
  // Node HTTP server: no request / headers timeout on long Ollama generations
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.timeout = 0;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
