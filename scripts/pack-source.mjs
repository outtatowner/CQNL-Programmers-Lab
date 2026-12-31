#!/usr/bin/env node
/**
 * Builds a clean, self-published source archive of this repository into
 * `public/downloads/cqnl-programmers-lab-source.tar.gz` plus a small JSON
 * manifest (`public/downloads/source-release.json`) containing byte size,
 * file count, and SHA-256 checksum so anyone can download and self-host.
 *
 * Strictly excludes dependencies, build outputs, VCS internals, AI Studio
 * scratch folders, local env files, and previous archive outputs.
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
const TOP_PREFIX = 'cqnl-programmers-lab';

const EXCLUDED_DIRS = new Set([
  '.git',
  '.aistudio',
  '.verify',
  '.playwright-cli',
  'node_modules',
  'dist',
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

function collectFiles(absDir, relPrefix = '') {
  const results = [];
  const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      // Only skip nested public/downloads, keep everything else
      const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      results.push(...collectFiles(path.join(absDir, entry.name), nextRel));
    } else if (entry.isFile()) {
      if (EXCLUDED_FILE_PATTERNS.some((re) => re.test(entry.name))) continue;
      results.push(relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
    }
  }
  return results;
}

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
    [
      '-czf',
      ARCHIVE_PATH,
      `--transform=s,^,${TOP_PREFIX}/,`,
      '-C',
      ROOT,
      '-T',
      listFile,
    ],
    { stdio: 'inherit' }
  );
} finally {
  fs.rmSync(listFile, { force: true });
}

const buf = fs.readFileSync(ARCHIVE_PATH);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

const manifest = {
  filename: ARCHIVE_NAME,
  url: `/downloads/${ARCHIVE_NAME}`,
  bytes: buf.byteLength,
  sizeLabel: buf.byteLength >= 1024 * 1024
    ? `${(buf.byteLength / (1024 * 1024)).toFixed(2)} MB`
    : `${Math.max(1, Math.round(buf.byteLength / 1024))} KB`,
  sha256,
  fileCount: files.length,
  generatedAt: new Date().toISOString(),
  quickStart: `tar -xzf ${ARCHIVE_NAME} && cd ${TOP_PREFIX} && npm install && npm run dev`,
};

fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Published ${manifest.url} (${manifest.sizeLabel}, ${manifest.fileCount} files, sha256:${sha256.slice(0, 12)}…)`);
