#!/usr/bin/env node
/**
 * Builds a clean, self-published source archive of this repository into
 * `public/downloads/cqnl-programmers-lab-source.tar.gz`, refreshes:
 *   - `public/downloads/source-release.json`
 *   - `public/downloads/nostr-nip94.json` (unsigned kind:1063 templates + imeta)
 *   - `slice-manifest.json` (canonical hashes for updated docs + shim platformio.ini)
 *   - `SHA256SUMS.txt` (locked checksums for fixtures, docs, tarball, and assets)
 *
 * Strictly excludes dependencies, build outputs, VCS internals, `.aistudio/`
 * (including `.aistudio/artifacts/**` screenshots), `dev-dist/`, local env files,
 * and previous archive outputs.
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'downloads');
const ARCHIVE_NAME = 'cqnl-programmers-lab-source.tar.gz';
const ARCHIVE_PATH = path.join(OUT_DIR, ARCHIVE_NAME);
const MANIFEST_PATH = path.join(OUT_DIR, 'source-release.json');
const NIP94_PATH = path.join(OUT_DIR, 'nostr-nip94.json');
const SLICE_MANIFEST_PATH = path.join(ROOT, 'slice-manifest.json');
const SHA256SUMS_PATH = path.join(ROOT, 'SHA256SUMS.txt');
const TOP_PREFIX = 'cqnl-programmers-lab';

const BASE_URL = (process.env.APP_URL || '').replace(/\/+$/, '');

const EXCLUDED_DIRS = new Set([
  '.git',
  '.aistudio',
  '.verify',
  '.playwright-cli',
  'node_modules',
  'dist',
  '.build',
  'dev-dist',
  'downloads', // excludes public/downloads to prevent recursive self-packing
]);

const EXCLUDED_FILE_PATTERNS = [
  /^\.env($|\.(?!example$).*)/,
  /\.tar\.gz$/,
  /\.tgz$/,
  /\.zip$/,
  /\.log$/,
  /^\.DS_Store$/,
];

const MIME_MAP = {
  '.gz': 'application/gzip',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function sha256File(absPath) {
  const buf = fs.readFileSync(absPath);
  return { hash: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.byteLength };
}

function getMime(relPath) {
  if (relPath.endsWith('.tar.gz')) return 'application/gzip';
  return MIME_MAP[path.extname(relPath).toLowerCase()] || 'application/octet-stream';
}

function syncSliceManifest() {
  if (!fs.existsSync(SLICE_MANIFEST_PATH)) return null;
  const manifest = JSON.parse(fs.readFileSync(SLICE_MANIFEST_PATH, 'utf8'));
  const hasPlatformio = manifest.fixtures.some((f) => f.id === 'shim_platformio_ini');
  if (!hasPlatformio && fs.existsSync(path.join(ROOT, 'cqnl_vm_esp32_shim/platformio.ini'))) {
    manifest.fixtures.push({
      id: 'shim_platformio_ini',
      path: 'cqnl_vm_esp32_shim/platformio.ini',
      role: 'Embedded shim PlatformIO target config (deduplicated)',
      testRef: 'src/engine/boundary_gate.test.ts',
      sha256: '',
    });
  }
  for (const fx of manifest.fixtures) {
    const abs = path.join(ROOT, fx.path);
    if (fs.existsSync(abs)) {
      fx.sha256 = sha256File(abs).hash;
    }
  }
  // Keep deterministic fixture ordering
  manifest.fixtures.sort((a, b) => a.path.localeCompare(b.path));
  fs.writeFileSync(SLICE_MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

function collectFiles(absDir, relPrefix = '') {
  const results = [];
  const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      results.push(...collectFiles(path.join(absDir, entry.name), nextRel));
    } else if (entry.isFile()) {
      if (EXCLUDED_FILE_PATTERNS.some((re) => re.test(entry.name))) continue;
      results.push(relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
    }
  }
  return results;
}

function buildNip94Template(relPath, urlPath, alt, createdAt) {
  const abs = path.join(ROOT, relPath);
  const { hash, size } = sha256File(abs);
  const fullUrl = BASE_URL ? `${BASE_URL}${urlPath}` : urlPath;
  const m = getMime(relPath).toLowerCase();
  const tags = [
    ['url', fullUrl],
    ['m', m],
    ['x', hash],
    ['ox', hash],
    ['size', String(size)],
    ['alt', alt],
  ];
  const imeta = ['imeta', `url ${fullUrl}`, `m ${m}`, `x ${hash}`, `ox ${hash}`, `size ${size}`, `alt ${alt}`];
  return {
    kind: 1063,
    unsigned: true,
    signingPolicy: 'offline_bip340_only',
    created_at: createdAt,
    content: alt,
    relativePath: relPath,
    tags,
    imeta,
  };
}

// 1. Refresh slice-manifest.json before packing so archive includes accurate hashes
const sliceManifest = syncSliceManifest();

// 2. Pack clean source tarball
fs.mkdirSync(OUT_DIR, { recursive: true });
const files = collectFiles(ROOT);
if (files.length === 0) {
  throw new Error('No source files found to archive.');
}

const listFile = path.join(OUT_DIR, '.pack-list.tmp');
fs.writeFileSync(listFile, `${files.join('\n')}\n`, 'utf8');

try {
  execFileSync(
    'tar',
    ['-czf', ARCHIVE_PATH, `--transform=s,^,${TOP_PREFIX}/,`, '-C', ROOT, '-T', listFile],
    { stdio: 'inherit' }
  );
} finally {
  fs.rmSync(listFile, { force: true });
}

const archiveInfo = sha256File(ARCHIVE_PATH);
const nowIso = new Date().toISOString();
const nowSec = Math.floor(Date.now() / 1000);

const releaseManifest = {
  filename: ARCHIVE_NAME,
  url: `/downloads/${ARCHIVE_NAME}`,
  bytes: archiveInfo.size,
  sizeLabel:
    archiveInfo.size >= 1024 * 1024
      ? `${(archiveInfo.size / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(archiveInfo.size / 1024))} KB`,
  sha256: archiveInfo.hash,
  fileCount: files.length,
  generatedAt: nowIso,
  excludedDirs: Array.from(EXCLUDED_DIRS).sort(),
  quickStart: `tar -xzf ${ARCHIVE_NAME} && cd ${TOP_PREFIX} && npm install && npm run dev`,
};
fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(releaseManifest, null, 2)}\n`, 'utf8');

// 3. Emit unsigned NIP-94 (kind:1063) templates for release tarball + public/assets/aistudio/*
const assetDir = path.join(ROOT, 'public', 'assets', 'aistudio');
const assetEvents = [];
if (fs.existsSync(assetDir)) {
  const assetFiles = fs.readdirSync(assetDir).sort((a, b) => a.localeCompare(b));
  for (const name of assetFiles) {
    const abs = path.join(assetDir, name);
    if (!fs.statSync(abs).isFile()) continue;
    assetEvents.push(
      buildNip94Template(
        `public/assets/aistudio/${name}`,
        `/assets/aistudio/${name}`,
        `CQNL study artifact: ${name}`,
        nowSec
      )
    );
  }
}

const nip94Bundle = {
  schema: 'cqnl.nostr-nip94.v1',
  signingPolicy: 'offline_bip340_only',
  note: 'Sign events offline using external BIP-340 key management. Never place nsec or signing secrets in git, CI logs, or client bundles.',
  baseUrlApplied: BASE_URL || '(root-relative; set APP_URL before publishing to external relays)',
  generatedAt: nowIso,
  events: [
    buildNip94Template(
      `public/downloads/${ARCHIVE_NAME}`,
      `/downloads/${ARCHIVE_NAME}`,
      'CQNL Programmers Lab clean source release archive',
      nowSec
    ),
    ...assetEvents,
  ],
};
fs.writeFileSync(NIP94_PATH, `${JSON.stringify(nip94Bundle, null, 2)}\n`, 'utf8');

// 4. Write deterministic SHA256SUMS.txt covering core manifest, docs, shim, assets, and release bundle
const sumPaths = new Set([
  'README.md',
  'slice-manifest.json',
  'public/llms.txt',
  'public/doc/index.html',
  'public/downloads/cqnl-programmers-lab-source.tar.gz',
  'public/downloads/source-release.json',
  'public/downloads/nostr-nip94.json',
]);
if (sliceManifest?.fixtures) {
  for (const fx of sliceManifest.fixtures) sumPaths.add(fx.path);
}
if (fs.existsSync(assetDir)) {
  for (const name of fs.readdirSync(assetDir)) {
    const rel = `public/assets/aistudio/${name}`;
    if (fs.statSync(path.join(ROOT, rel)).isFile()) sumPaths.add(rel);
  }
}

const sumLines = Array.from(sumPaths)
  .filter((rel) => fs.existsSync(path.join(ROOT, rel)))
  .sort((a, b) => a.localeCompare(b))
  .map((rel) => `${sha256File(path.join(ROOT, rel)).hash}  ${rel}`);
fs.writeFileSync(SHA256SUMS_PATH, `${sumLines.join('\n')}\n`, 'utf8');

console.log(
  `Published ${releaseManifest.url} (${releaseManifest.sizeLabel}, ${releaseManifest.fileCount} files, sha256:${archiveInfo.hash.slice(0, 12)}…)`
);
console.log(`Updated ${path.relative(ROOT, NIP94_PATH)} (${nip94Bundle.events.length} unsigned kind:1063 templates)`);
console.log(`Locked ${sumLines.length} checksums in SHA256SUMS.txt`);
