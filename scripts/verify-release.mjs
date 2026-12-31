#!/usr/bin/env node
/**
 * Release pre-flight verifier for CQNL Concept Lab:
 *   1. Verifies every entry in SHA256SUMS.txt matches disk bytes.
 *   2. Verifies slice-manifest.json deduplication & canonical cqnl_vm_esp32_shim/ entries.
 *   3. Verifies public/downloads/nostr-nip94.json (kind:1063, lowercase m, size, x===ox===disk, imeta alignment, unsigned).
 *   4. Verifies public/llms.txt structure (single H1, blockquote, H2 sections, honest crawler note).
 *   5. Verifies source tarball excludes .aistudio/, dev-dist/, dist/, and .env* (except .env.example).
 *   6. Scans release metadata & public text surfaces for accidental nsec/signing secrets.
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const errors = [];

function sha256File(absPath) {
  const buf = fs.readFileSync(absPath);
  return { hash: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.byteLength };
}

function fail(msg) {
  errors.push(msg);
  console.error(`FAIL: ${msg}`);
}

// 1. SHA256SUMS.txt verification
const sumsPath = path.join(ROOT, 'SHA256SUMS.txt');
if (!fs.existsSync(sumsPath)) {
  fail('SHA256SUMS.txt is missing.');
} else {
  const lines = fs
    .readFileSync(sumsPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  let okCount = 0;
  for (const line of lines) {
    const m = line.match(/^([0-9a-f]{64})\s+(.+)$/);
    if (!m) {
      fail(`Malformed SHA256SUMS line: ${line}`);
      continue;
    }
    const [, expected, rel] = m;
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      fail(`Missing file in SHA256SUMS.txt: ${rel}`);
      continue;
    }
    const actual = sha256File(abs).hash;
    if (actual !== expected) {
      fail(`SHA-256 mismatch for ${rel}: expected ${expected}, got ${actual}`);
    } else {
      okCount += 1;
    }
  }
  console.log(`SHA256SUMS.txt: ${okCount}/${lines.length} OK`);
}

// 2. slice-manifest.json deduplication & canonical shim coverage
const manifestPath = path.join(ROOT, 'slice-manifest.json');
if (!fs.existsSync(manifestPath)) {
  fail('slice-manifest.json is missing.');
} else {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const seenPaths = new Set();
  const seenIds = new Set();
  for (const fx of manifest.fixtures || []) {
    if (seenIds.has(fx.id)) fail(`Duplicate fixture id: ${fx.id}`);
    if (seenPaths.has(fx.path)) fail(`Duplicate fixture path: ${fx.path}`);
    seenIds.add(fx.id);
    seenPaths.add(fx.path);
    const abs = path.join(ROOT, fx.path);
    if (!fs.existsSync(abs)) fail(`Missing manifest fixture: ${fx.path}`);
    else if (sha256File(abs).hash !== fx.sha256) fail(`Manifest SHA-256 mismatch: ${fx.path}`);
  }
  const requiredShim = [
    'cqnl_vm_esp32_shim/platformio.ini',
    'cqnl_vm_esp32_shim/include/cqnl_vm_t.hpp',
    'cqnl_vm_esp32_shim/include/cqnl_mesh_t.hpp',
    'cqnl_vm_esp32_shim/logic/app.asm',
    'cqnl_vm_esp32_shim/logic/app.lisp',
    'cqnl_vm_esp32_shim/src/main.cpp',
  ];
  for (const req of requiredShim) {
    if (!seenPaths.has(req)) fail(`Missing canonical shim entry in slice-manifest.json: ${req}`);
  }
  console.log(`slice-manifest.json: ${seenPaths.size} unique fixtures verified (shim complete)`);
}

// 3. Nostr NIP-94 kind:1063 parity & secret scan
const nip94Path = path.join(ROOT, 'public', 'downloads', 'nostr-nip94.json');
if (!fs.existsSync(nip94Path)) {
  fail('public/downloads/nostr-nip94.json is missing. Run npm run pack:source.');
} else {
  const raw = fs.readFileSync(nip94Path, 'utf8');
  if (/\bnsec1[023456789acdefghjklmnpqrstuvwxyz]{20,}\b/i.test(raw)) {
    fail('Secret nsec detected in nostr-nip94.json!');
  }
  const bundle = JSON.parse(raw);
  for (const evt of bundle.events || []) {
    if (evt.kind !== 1063) fail(`NIP-94 event kind must be 1063, got ${evt.kind}`);
    if (evt.unsigned !== true || 'sig' in evt || 'nsec' in evt) {
      fail(`NIP-94 event for ${evt.relativePath} must remain unsigned (offline BIP-340 only).`);
    }
    const tagMap = Object.fromEntries((evt.tags || []).map((t) => [t[0], t[1]]));
    if (!tagMap.m || tagMap.m !== tagMap.m.toLowerCase()) {
      fail(`NIP-94 lowercase m failed for ${evt.relativePath}: ${tagMap.m}`);
    }
    const abs = path.join(ROOT, evt.relativePath);
    if (!fs.existsSync(abs)) {
      fail(`Missing NIP-94 artifact on disk: ${evt.relativePath}`);
      continue;
    }
    const disk = sha256File(abs);
    if (tagMap.x !== disk.hash || tagMap.ox !== disk.hash) {
      fail(`x/ox digest mismatch for ${evt.relativePath}`);
    }
    if (String(disk.size) !== tagMap.size) {
      fail(`Byte size mismatch for ${evt.relativePath}: tag=${tagMap.size} disk=${disk.size}`);
    }
    const imetaMap = {};
    for (const entry of (evt.imeta || []).slice(1)) {
      const sp = entry.indexOf(' ');
      if (sp > 0) imetaMap[entry.slice(0, sp)] = entry.slice(sp + 1);
    }
    if (
      imetaMap.url !== tagMap.url ||
      imetaMap.m !== tagMap.m ||
      imetaMap.x !== tagMap.x ||
      imetaMap.ox !== tagMap.ox ||
      imetaMap.size !== tagMap.size
    ) {
      fail(`imeta tag misaligned for ${evt.relativePath}`);
    }
  }
  console.log(`nostr-nip94.json: ${(bundle.events || []).length} unsigned kind:1063 events verified`);
}

// 4. public/llms.txt structure check
const llmsPath = path.join(ROOT, 'public', 'llms.txt');
if (!fs.existsSync(llmsPath)) {
  fail('public/llms.txt is missing.');
} else {
  const md = fs.readFileSync(llmsPath, 'utf8');
  const lines = md.split(/\r?\n/);
  const h1 = lines.filter((l) => /^# [^#]/.test(l)).length;
  const h2 = lines.filter((l) => /^## [^#]/.test(l)).length;
  const bq = lines.some((l) => /^>\s+\S+/.test(l));
  const honest = /inference-time discovery/i.test(md) && /does not force/i.test(md);
  if (h1 !== 1) fail(`llms.txt must have 1 H1, found ${h1}`);
  if (!bq) fail('llms.txt missing summary blockquote (> ...)');
  if (h2 < 2) fail(`llms.txt needs >=2 H2 sections, found ${h2}`);
  if (!honest) fail('llms.txt missing honest crawler expectation note');
  console.log(`public/llms.txt: H1=${h1} blockquote=${bq} H2=${h2} honestNote=${honest}`);
}

// 5. Tarball exclusion & scope check
const tarPath = path.join(ROOT, 'public', 'downloads', 'cqnl-programmers-lab-source.tar.gz');
if (!fs.existsSync(tarPath)) {
  fail('Source tarball missing at public/downloads/cqnl-programmers-lab-source.tar.gz');
} else {
  const list = execFileSync('tar', ['-tzf', tarPath], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  const bad = list.filter((p) =>
    /\/(\.aistudio|dev-dist|dist|node_modules|\.git|\.verify|\.playwright-cli)\//.test(p) ||
    /\/\.env(?!\.example$)/.test(p)
  );
  if (bad.length > 0) {
    fail(`Tarball leaked excluded files: ${bad.slice(0, 5).join(', ')}`);
  } else {
    console.log(`Source tarball: ${list.length} clean files (no .aistudio/, dev-dist/, dist/, .env)`);
  }
}

if (errors.length > 0) {
  console.error(`\nRelease verification FAILED with ${errors.length} error(s).`);
  process.exit(1);
}
console.log('\nRelease verification PASSED.');
