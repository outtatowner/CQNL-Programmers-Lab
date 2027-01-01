/**
 * CQNL Studio server — thin Express entrypoint delegating to modular route handlers
 * under `server/routes/`. Supports local Ollama AI assist (no cloud keys) and direct
 * static documentation mirrors (/doc/, /llms.txt, /README.md, /slice-manifest.json,
 * /SHA256SUMS.txt).
 */
import dotenv from 'dotenv';
import express, { type Express } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { OLLAMA_BASE, OLLAMA_MODEL, PORT } from './server/config';
import { registerDevFbRoutes } from './server/routes/devfb';
import { registerEsp32FlashRoutes } from './server/routes/esp32_flash';
import { registerMc5dAiRoutes } from './server/routes/mc5dAi';
import { registerOllamaRoutes } from './server/routes/ollama';
import { registerStaticMirrorRoutes } from './server/routes/staticMirrors';

dotenv.config();

/**
 * Constructs the Express application with all API and static mirror routes mounted
 * (without attaching Vite dev middleware or listening on a port — ideal for smoke tests).
 */
export function createApiApp(rootDir = path.resolve(process.cwd())): Express {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  registerDevFbRoutes(app);
  registerEsp32FlashRoutes(app, rootDir);
  registerOllamaRoutes(app);
  registerMc5dAiRoutes(app);
  registerStaticMirrorRoutes(app, rootDir);

  return app;
}

async function startServer(): Promise<void> {
  const rootDir = path.resolve(process.cwd());
  const distDir = path.resolve(rootDir, 'dist');
  const isProd = process.env.NODE_ENV === 'production';

  const app = createApiApp(rootDir);

  if (isProd && fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff');
        },
      })
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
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
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.timeout = 0;
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
