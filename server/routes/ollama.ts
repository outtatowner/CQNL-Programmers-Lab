/**
 * Express routes for health check, host hardware detection, and local Ollama model management.
 */
import type { Express } from 'express';
import {
  OLLAMA_MODEL,
  detectHostHardware,
  isValidModelTag,
  ollamaAvailable,
  parseSafeOllamaBase,
} from '../config';

export function registerOllamaRoutes(app: Express): void {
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

  app.get('/api/system/hardware', (_req, res) => {
    res.json({ ok: true, ...detectHostHardware() });
  });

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
}
