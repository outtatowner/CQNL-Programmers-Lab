/**
 * Direct static documentation/manifest mirror routes (never SPA soft-404 fallbacks).
 * Preserves HTTP 200 + `X-Content-Type-Options: nosniff` on /llms.txt, /doc/, /README.md,
 * /slice-manifest.json, /SHA256SUMS.txt, /assets/aistudio/*, and /downloads/*.
 */
import type { Express, Response } from 'express';
import fs from 'fs';
import path from 'path';

const ROOT_DOC_ALLOWLIST = new Set([
  'README.md',
  'COAUTHOR.md',
  'CORNERSTONE_5D.md',
  'EMIT_T_SPINE.md',
  'GENERATOR_TTT_DIAL_2P.md',
  'OLLAMA.md',
  'QT_T_TYPEMAP.md',
  'STUDENT_SELF.md',
  'STUDIO_OLLAMA_UI.md',
  'slice-manifest.json',
  'SHA256SUMS.txt',
]);

const MIME_BY_EXT: Record<string, string> = {
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.gz': 'application/gzip',
  '.hpp': 'text/plain; charset=utf-8',
  '.cpp': 'text/plain; charset=utf-8',
  '.asm': 'text/plain; charset=utf-8',
  '.lisp': 'text/plain; charset=utf-8',
  '.ini': 'text/plain; charset=utf-8',
};

function resolveConfinedFile(baseDir: string, relPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(relPath);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0')) return null;
  const normalized = decoded.replace(/^\/+/, '');
  if (!normalized) return null;
  const resolved = path.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function sendDirectMirror(
  res: Response,
  absPath: string,
  opts?: { attachment?: boolean }
): void {
  const ext = absPath.endsWith('.tar.gz')
    ? '.gz'
    : path.extname(absPath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (opts?.attachment) {
    const safeName = path.basename(absPath).replace(/[^A-Za-z0-9._-]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  res.status(200).sendFile(absPath);
}

export function registerStaticMirrorRoutes(app: Express, rootDir = path.resolve(process.cwd())): void {
  const publicDir = path.resolve(rootDir, 'public');

  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (req.path === '/' || req.path === '/index.html') {
        res.setHeader(
          'Link',
          [
            '</llms.txt>; rel="alternate"; type="text/plain"; title="LLM entry map (llms.txt)"',
            '</README.md>; rel="alternate"; type="text/markdown"; title="Repository README"',
            '</doc/>; rel="alternate"; type="text/html"; title="No-JS documentation index"',
          ].join(', ')
        );
      }
    }
    next();
  });

  app.get('/llms.txt', (_req, res) => {
    const file = path.resolve(publicDir, 'llms.txt');
    if (!fs.existsSync(file)) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('llms.txt not found');
      return;
    }
    sendDirectMirror(res, file);
  });

  app.get(/^\/([A-Za-z0-9_.-]+\.(?:md|txt|json))$/, (req, res, next) => {
    const filename = req.params[0];
    if (ROOT_DOC_ALLOWLIST.has(filename)) {
      const file = resolveConfinedFile(rootDir, filename);
      if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
        sendDirectMirror(res, file);
        return;
      }
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send(`${filename} not found`);
      return;
    }
    if (filename.endsWith('.md') || filename.endsWith('.txt')) {
      const pubFile = resolveConfinedFile(publicDir, filename);
      if (pubFile && fs.existsSync(pubFile) && fs.statSync(pubFile).isFile()) {
        sendDirectMirror(res, pubFile);
        return;
      }
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send(`${filename} not found`);
      return;
    }
    next();
  });

  app.get(/^\/doc(?:\/(.*))?$/, (req, res) => {
    const sub = (req.params[0] || 'index.html').replace(/^\/+/, '') || 'index.html';
    const docBase = path.resolve(publicDir, 'doc');
    const file = resolveConfinedFile(docBase, sub);
    if (!file || !fs.existsSync(file)) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Documentation path not found');
      return;
    }
    const stat = fs.statSync(file);
    if (stat.isDirectory()) {
      const idx = path.join(file, 'index.html');
      if (fs.existsSync(idx)) {
        sendDirectMirror(res, idx);
        return;
      }
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Directory index not found');
      return;
    }
    sendDirectMirror(res, file);
  });

  app.get(/^\/assets\/aistudio\/(.+)$/, (req, res) => {
    const assetsBase = path.resolve(publicDir, 'assets', 'aistudio');
    const file = resolveConfinedFile(assetsBase, req.params[0]);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Asset not found');
      return;
    }
    sendDirectMirror(res, file);
  });

  app.get(/^\/downloads\/(.+)$/, (req, res) => {
    const dlBase = path.resolve(publicDir, 'downloads');
    const file = resolveConfinedFile(dlBase, req.params[0]);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Download artifact not found');
      return;
    }
    sendDirectMirror(res, file, { attachment: file.endsWith('.tar.gz') });
  });
}
