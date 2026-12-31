/**
 * CQNL Studio server — local Ollama AI assist (no cloud keys).
 * Drop-in replacement for the Gemini-backed server.ts
 */
import { execFileSync } from 'child_process';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const OLLAMA_BASE = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  '100.100.100.200',
  'fd00:ec2::254',
  '[fd00:ec2::254]',
]);

function parseSafeOllamaBase(raw: unknown): string | null {
  if (raw === undefined || raw === null) return OLLAMA_BASE;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return OLLAMA_BASE;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.search || parsed.hash) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host) return null;
  if (BLOCKED_METADATA_HOSTS.has(host) || host.startsWith('169.254.')) return null;
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${cleanPath}`;
}

function isValidModelTag(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || s.includes('..')) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(s);
}

interface DetectedHardware {
  label: string;
  cpuSummary: string;
  systemRamGb: number;
  vramGb: number;
  unifiedMemory: boolean;
  gpuName: string;
  platform: string;
  arch: string;
  gpuDetected: boolean;
}

function detectHostHardware(): DetectedHardware {
  const cpus = os.cpus();
  const cpuModel = (cpus[0]?.model || `${os.arch()} CPU`).trim().replace(/\s+/g, ' ');
  const coreCount = cpus.length || 1;
  const totalRamGb = Math.max(1, Math.round(os.totalmem() / 1024 ** 3));
  const platform = os.platform();
  const arch = os.arch();
  const isAppleSilicon = platform === 'darwin' && arch === 'arm64';

  let gpuName = isAppleSilicon ? 'Apple Silicon Unified GPU' : 'None detected (CPU / unknown GPU)';
  let vramGb = isAppleSilicon ? totalRamGb : 0;
  let gpuDetected = isAppleSilicon;

  if (!isAppleSilicon) {
    try {
      const out = execFileSync(
        'nvidia-smi',
        ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'],
        { timeout: 2000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      ).trim();
      const firstLine = out.split(/\r?\n/)[0]?.trim() || '';
      if (firstLine) {
        const parts = firstLine.split(',');
        const name = parts[0]?.trim() || 'NVIDIA GPU';
        const memMib = Number(parts[1]?.trim() || 0);
        gpuName = name;
        vramGb = memMib > 0 ? Math.max(1, Math.round(memMib / 1024)) : 0;
        gpuDetected = true;
      }
    } catch {
      /* nvidia-smi absent or unavailable in container — non-fatal */
    }
  }

  const label = isAppleSilicon
    ? `Detected · ${cpuModel} · ${totalRamGb}GB Unified`
    : gpuDetected && vramGb > 0
      ? `Detected · ${totalRamGb}GB RAM · ${gpuName}`
      : `Detected · ${coreCount}C · ${totalRamGb}GB RAM`;

  return {
    label,
    cpuSummary: `${cpuModel} (${coreCount} threads, ${arch})`,
    systemRamGb: totalRamGb,
    vramGb,
    unifiedMemory: isAppleSilicon,
    gpuName,
    platform,
    arch,
    gpuDetected,
  };
}

type AiAssistMode = 'idea' | 'handler' | 'lisp_loop' | '6nf';

const SYSTEM_BASE =
  'You are the CQNL co-author assistant for an ESP32-S3 Studio. ' +
  'You speak in precise, runnable CQNL Lisp and structured JSON only. ' +
  'Never invent hardware pins outside the allowed partId set. For tic-tac-toe or dial games: ONLY VM primitives define/emit/if/arithmetic. NEVER emit make-6nf-entity-type, make-6nf-entity-tuple, set-game-state-*, get-game-state-*, makeMove, or closures. Prefer QDial cell 0-8, Place button, Reset, turn label, board label. ' +
  'CRITICAL: Reply with ONE JSON object only. No markdown. No code fences. ' +
  'No preamble, no commentary, no trailing text. First character must be { or [.';

const IDEA_SCHEMA_HINT = `Axiom: self := student. You are * (carrier). Propose only; the student seals. Never claim self. {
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

async function ollamaAvailable(base = OLLAMA_BASE): Promise<boolean> {
  try {
    // Short probe only — does not constrain generation.
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Local models often emit prose, fences, or trailing commentary even with format:json.
 * Peel layers until a parseable object/array remains.
 */
function extractJson(text: string): unknown {
  let candidate = text.trim();
  if (!candidate) throw new Error('Empty model output.');

  // Strip markdown fences (greedy + non-greedy)
  const fenceMatch = candidate.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch) candidate = fenceMatch[1].trim();

  // Strip common leading labels
  candidate = candidate.replace(/^(?:here(?:'s| is)|output|result|json)\s*[:\-]?\s*/i, '');

  // Direct parse first
  try {
    return JSON.parse(candidate);
  } catch {
    /* fall through */
  }

  // Locate first { or [
  const startObj = candidate.indexOf('{');
  const startArr = candidate.indexOf('[');
  let start = -1;
  if (startObj >= 0 && (startArr < 0 || startObj < startArr)) start = startObj;
  else if (startArr >= 0) start = startArr;
  if (start < 0) throw new Error('No JSON object/array found in model output.');

  const slice = candidate.slice(start);

  // Balanced scan: walk until braces/brackets balance (string-aware)
  const open = slice[0];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if (inStr) {
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }

  const attempts: string[] = [];
  if (end > 0) attempts.push(slice.slice(0, end));
  attempts.push(slice);

  // Progressive shrink as last resort
  for (let len = slice.length; len > 1; len--) {
    attempts.push(slice.slice(0, len));
  }

  let lastErr: unknown;
  const seen = new Set<string>();
  for (const a of attempts) {
    if (seen.has(a)) continue;
    seen.add(a);
    try {
      return JSON.parse(a);
    } catch (e) {
      lastErr = e;
    }
  }

  // Repair common local-model damage: trailing commas
  for (const a of attempts.slice(0, 3)) {
    const repaired = a
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/'/g, '"'); // single-quoted keys/strings (best-effort)
    try {
      return JSON.parse(repaired);
    } catch (e) {
      lastErr = e;
    }
  }

  const hint = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(`Failed to parse JSON from model output (${hint}).`);
}

/**
 * Local generation: wall-clock time is free.
 * No AbortSignal / fetch timeout — leave for the night, return to finished work.
 * Express default request timeout is also disabled for the AI route.
 */
async function callOllama(
  system: string,
  user: string,
  opts?: { base?: string; model?: string; keepAlive?: string; numPredict?: number }
): Promise<string> {
  const base = (opts?.base || OLLAMA_BASE).replace(/\/$/, '');
  const model = (opts?.model || OLLAMA_MODEL).trim() || OLLAMA_MODEL;
  const numPredict = opts?.numPredict ?? Number(process.env.OLLAMA_NUM_PREDICT || 4096);
  const keepAlive = opts?.keepAlive || process.env.OLLAMA_KEEP_ALIVE || '24h';

  // Intentionally no AbortSignal.timeout — local inference may run for hours.
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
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

  app.get('/api/health', async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ ok: false, error: 'Invalid Ollama base URL (http/https only, no query or metadata hosts).' });
      return;
    }
    const up = await ollamaAvailable(base);
    let models: unknown[] = [];
    let version: string | undefined;
    if (up) {
      try {
        const [tagsRes, verRes] = await Promise.all([
          fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5000) }),
          fetch(`${base}/api/version`, { signal: AbortSignal.timeout(3000) }).catch(() => null),
        ]);
        if (tagsRes.ok) {
          const j = (await tagsRes.json()) as { models?: unknown[] };
          models = j.models ?? [];
        }
        if (verRes && verRes.ok) {
          const v = (await verRes.json()) as { version?: string };
          if (typeof v.version === 'string') version = v.version;
        }
      } catch {
        /* ignore */
      }
    }
    res.json({
      ok: true,
      aiConfigured: up,
      provider: 'ollama',
      model: OLLAMA_MODEL,
      base,
      version,
      models,
    });
  });

  // Detect host CPU / RAM / GPU (non-fatal when GPU tools are unavailable)
  app.get('/api/system/hardware', (_req, res) => {
    res.json({ ok: true, ...detectHostHardware() });
  });

  // Proxy tags so the browser avoids CORS when listing models
  app.get('/api/ollama/tags', async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.', models: [] });
      return;
    }
    try {
      const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(8000) });
      const body = await r.text();
      res.status(r.status).type('json').send(body);
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : 'Ollama tags failed',
        models: [],
      });
    }
  });

  // Proxy currently loaded VRAM/RAM models
  app.get('/api/ollama/ps', async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.', models: [] });
      return;
    }
    try {
      const r = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(5000) });
      const body = await r.text();
      res.status(r.status).type('json').send(body);
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : 'Ollama ps failed',
        models: [],
      });
    }
  });

  // Streaming NDJSON proxy for `ollama pull`
  app.post('/api/ollama/pull', async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = (req.body ?? {}) as { baseUrl?: unknown; model?: unknown };
    const base = parseSafeOllamaBase(body.baseUrl);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    if (!isValidModelTag(body.model)) {
      res.status(400).json({ error: 'Invalid model tag. Use letters, digits, ., _, :, /, - only.' });
      return;
    }
    const model = body.model.trim();
    const controller = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);

    try {
      const upstream = await fetch(`${base}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: model, stream: true }),
        signal: controller.signal,
      });

      if (!upstream.ok || !upstream.body) {
        const text = await upstream.text().catch(() => '');
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: text.slice(0, 300) || `Ollama pull failed (${upstream.status}).`,
        });
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.flushHeaders?.();

      const reader = upstream.body.getReader();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (res.writableEnded) break;
        res.write(Buffer.from(value));
      }
      if (!res.writableEnded) res.end();
    } catch (e) {
      if (controller.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      if (!res.headersSent) {
        res.status(503).json({
          error: e instanceof Error ? e.message : `Ollama is not reachable at ${base}.`,
        });
      } else if (!res.writableEnded) {
        res.write(JSON.stringify({ error: e instanceof Error ? e.message : 'Pull stream interrupted' }) + '\n');
        res.end();
      }
    } finally {
      res.off('close', onClose);
    }
  });

  // Delete a local model from Ollama
  app.delete('/api/ollama/model', async (req, res) => {
    const body = (req.body ?? {}) as { baseUrl?: unknown; model?: unknown };
    const base = parseSafeOllamaBase(body.baseUrl);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    if (!isValidModelTag(body.model)) {
      res.status(400).json({ error: 'Invalid model tag.' });
      return;
    }
    const model = body.model.trim();
    try {
      const upstream = await fetch(`${base}/api/delete`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: model }),
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        const text = await upstream.text().catch(() => '');
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: text.slice(0, 300) || `Delete failed (${upstream.status}).`,
        });
        return;
      }
      res.json({ ok: true, model });
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : `Ollama delete failed at ${base}.`,
      });
    }
  });

  app.post('/api/mc5d/ai-assist', async (req, res) => {
    // Infinite wall-clock budget for local co-author runs (overnight-safe).
    req.setTimeout(0);
    res.setTimeout(0);
    const body = req.body as {
      mode?: AiAssistMode;
      prompt?: string;
      context?: Record<string, unknown>;
      ollama?: {
        baseUrl?: string;
        model?: string;
        keepAlive?: string;
        numPredict?: number;
      };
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

    // Studio-saved overrides (per request) — fall back to env defaults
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
      const text = await callOllama(SYSTEM_BASE, userInput, {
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

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  app.use('/downloads', (req, res, next) => {
    if (req.path.endsWith('.tar.gz')) {
      const safeName = path.basename(req.path);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Content-Type', 'application/gzip');
    }
    next();
  });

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
