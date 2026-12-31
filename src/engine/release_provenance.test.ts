import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildNip94EventTemplate,
  detectSigningSecrets,
  normalizeLowercaseMime,
  validateLlmsTxtStructure,
  validateNip94Event,
  verifyShimDeduplication,
} from './release_provenance.ts';

const SAMPLE_SHA = 'a'.repeat(64);
const OTHER_SHA = 'b'.repeat(64);

test('buildNip94EventTemplate produces unsigned kind:1063 event with lowercase m, x/ox parity, and aligned imeta', () => {
  const evt = buildNip94EventTemplate(
    {
      url: 'https://example.org/downloads/cqnl-programmers-lab-source.tar.gz',
      relativePath: 'public/downloads/cqnl-programmers-lab-source.tar.gz',
      mimeType: 'Application/GZIP; charset=binary',
      size: 123456,
      sha256Served: SAMPLE_SHA.toUpperCase(),
      sha256Original: SAMPLE_SHA,
      alt: 'Clean source archive',
    },
    1700000000
  );

  assert.equal(evt.kind, 1063);
  assert.equal(evt.unsigned, true);
  assert.equal(evt.signingPolicy, 'offline_bip340_only');
  assert.equal(normalizeLowercaseMime('Text/Plain; charset=utf-8'), 'text/plain');

  const check = validateNip94Event(evt as unknown as Record<string, unknown>, SAMPLE_SHA);
  assert.equal(check.ok, true, check.errors.join('; '));
});

test('validateNip94Event rejects uppercase m, x/ox mismatch, signed/nsec events, and misaligned imeta', () => {
  const valid = buildNip94EventTemplate({
    url: 'https://example.org/a.txt',
    relativePath: 'public/assets/a.txt',
    mimeType: 'text/plain',
    size: 42,
    sha256Served: SAMPLE_SHA,
  });

  // x/ox mismatch
  const badOx = structuredClone(valid);
  badOx.tags.find((t) => t[0] === 'ox')![1] = OTHER_SHA;
  assert.equal(validateNip94Event(badOx as unknown as Record<string, unknown>).ok, false);

  // uppercase MIME
  const badMime = structuredClone(valid);
  badMime.tags.find((t) => t[0] === 'm')![1] = 'Text/Plain';
  assert.equal(validateNip94Event(badMime as unknown as Record<string, unknown>).ok, false);

  // aligned imeta broken
  const badImeta = structuredClone(valid);
  badImeta.imeta[2] = 'm application/octet-stream';
  assert.equal(validateNip94Event(badImeta as unknown as Record<string, unknown>).ok, false);

  // sig/nsec forbidden
  const signed = { ...valid, sig: 'deadbeef' };
  assert.equal(validateNip94Event(signed as unknown as Record<string, unknown>).ok, false);
});

test('detectSigningSecrets catches nsec and private key assignments without false positives', () => {
  assert.deepEqual(detectSigningSecrets('Sign offline with BIP-340; never commit nsec.'), []);
  const fakeNsec = 'nsec1' + 'q'.repeat(58);
  assert.deepEqual(detectSigningSecrets(`key=${fakeNsec}`), ['bech32_nsec']);
  assert.deepEqual(detectSigningSecrets('NOSTR_PRIVATE_KEY=0123456789abcdef0123'), ['nostr_nsec_assignment']);
});

test('verifyShimDeduplication distinguishes canonical duplicates from modified copies', () => {
  const canonical = [
    {
      id: 'shim_vm_hpp',
      path: 'cqnl_vm_esp32_shim/include/cqnl_vm_t.hpp',
      role: 'Embedded shim',
      testRef: 'src/engine/boundary_gate.test.ts',
      sha256: SAMPLE_SHA,
    },
  ];
  const findings = verifyShimDeduplication(
    [
      { path: 'coauthor_patch/cqnl_vm_esp32_shim/include/cqnl_vm_t.hpp', sha256: SAMPLE_SHA },
      { path: 'alt_patch/cqnl_vm_esp32_shim/include/cqnl_vm_t.hpp', sha256: OTHER_SHA },
      { path: 'alt_patch/cqnl_vm_esp32_shim/extra.hpp', sha256: OTHER_SHA },
    ],
    canonical
  );
  assert.equal(findings[0].status, 'duplicate_canonical');
  assert.equal(findings[1].status, 'modified_mismatch');
  assert.equal(findings[2].status, 'unlisted');
});

test('repo public/llms.txt satisfies required Markdown structure and honest crawler note', () => {
  const md = readFileSync(resolve(process.cwd(), 'public/llms.txt'), 'utf8');
  const res = validateLlmsTxtStructure(md);
  assert.equal(res.ok, true, res.errors.join('; '));
});
