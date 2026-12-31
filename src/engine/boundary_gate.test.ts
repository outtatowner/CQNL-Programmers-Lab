import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BOUNDARY_PROBE_FIXTURES,
  CQNL_EXPLICIT_NON_CLAIMS,
  checkConsOrder,
  createInitialBoundaryState,
  evaluateBoundaryFrame,
  evaluateGateAByte,
  exportDeterministicTraceJson,
  informationJoin,
  informationLeq,
  runDeterministicReplay,
  stepReplayCursor,
} from './boundary_gate';
import { buildAndRunQco } from './cqnl_core';

const ROOT = resolve(process.cwd());

function sha256File(relPath: string): string {
  const bytes = readFileSync(resolve(ROOT, relPath));
  return createHash('sha256').update(bytes).digest('hex');
}

describe('Gate A vs. Scott preorder (⊑) vs. anti-commutative cons', () => {
  it('enforces exact boundary byte domain: 1->ALLOW, 0->DENY, else->DEFER', () => {
    assert.equal(evaluateGateAByte(1).decision, 'ALLOW');
    assert.equal(evaluateGateAByte(0).decision, 'DENY');
    for (const bad of [2, -1, 255, 0.5, Number.NaN, null, undefined, '1', true, {}]) {
      const res = evaluateGateAByte(bad);
      assert.equal(res.decision, 'DEFER', `expected DEFER for ${String(bad)}`);
      assert.equal(res.invariantTripped, 'GATE_A_BYTE_DOMAIN');
    }
  });

  it('keeps Scott preorder strictly separate from Gate A authority', () => {
    assert.equal(informationLeq('bottom', 'provisional'), true);
    assert.equal(informationLeq('provisional', 'sealed'), true);
    assert.equal(informationLeq('sealed', 'bottom'), false);
    assert.equal(informationJoin('bottom', 'provisional'), 'provisional');
    assert.equal(informationJoin('provisional', 'sealed'), 'sealed');
  });

  it('enforces anti-commutative cons order (. ASM (. LISP ())) !== (. LISP (. ASM ()))', () => {
    const ok = checkConsOrder({ car: 'ASM', cdr: '(. LISP ())' });
    assert.equal(ok.ok, true);
    assert.equal(ok.antiCommutativeDistinct, true);

    const flipped = checkConsOrder({ car: 'LISP', cdr: '(. ASM ())' });
    assert.equal(flipped.ok, false);
    assert.equal(flipped.invariantTripped, 'CONS_ORDER_REVERSED');
    assert.equal(flipped.antiCommutativeDistinct, true);
  });
});

describe('Zero-mutation fail-closed boundary checks', () => {
  it('returns exact same state object reference on every DENY/DEFER fixture', () => {
    const init = createInitialBoundaryState();
    const allow = evaluateBoundaryFrame(init, BOUNDARY_PROBE_FIXTURES.validAllow);
    assert.equal(allow.decision, 'ALLOW');
    assert.equal(allow.mutated, true);
    assert.notStrictEqual(allow.nextState, init);

    const state = allow.nextState;
    const cases: Array<{
      name: string;
      frame: Parameters<typeof evaluateBoundaryFrame>[1];
      decision: 'DENY' | 'DEFER';
      invariant: string;
    }> = [
      {
        name: 'invalid gate byte',
        frame: BOUNDARY_PROBE_FIXTURES.invalidGateByte,
        decision: 'DEFER',
        invariant: 'GATE_A_BYTE_DOMAIN',
      },
      {
        name: 'malformed magic',
        frame: BOUNDARY_PROBE_FIXTURES.malformedMagic,
        decision: 'DENY',
        invariant: 'MALFORMED_FRAME_MAGIC',
      },
      {
        name: 'unknown type tag',
        frame: { ...BOUNDARY_PROBE_FIXTURES.validAllow, seqId: 2, typeTag: 99 },
        decision: 'DENY',
        invariant: 'UNKNOWN_TYPE_TAG',
      },
      {
        name: 'stale/duplicate replay watermark',
        frame: BOUNDARY_PROBE_FIXTURES.staleReplay,
        decision: 'DEFER',
        invariant: 'REPLAY_WATERMARK_STALE',
      },
      {
        name: 'missing/bottom witness',
        frame: BOUNDARY_PROBE_FIXTURES.missingWitness,
        decision: 'DEFER',
        invariant: 'MISSING_WITNESS',
      },
    ];

    for (const c of cases) {
      const res = evaluateBoundaryFrame(state, c.frame);
      assert.equal(res.decision, c.decision, c.name);
      assert.equal(res.invariantTripped, c.invariant, c.name);
      assert.equal(res.mutated, false, c.name);
      assert.strictEqual(res.nextState, state, `${c.name} must not mutate state reference`);
    }
  });
});

describe('Deterministic replay & export parity', () => {
  it('produces byte-identical trace JSON across fresh runs and forward/backward cursor steps', () => {
    const seq = [
      BOUNDARY_PROBE_FIXTURES.validAllow,
      BOUNDARY_PROBE_FIXTURES.staleReplay,
      BOUNDARY_PROBE_FIXTURES.invalidGateByte,
      BOUNDARY_PROBE_FIXTURES.malformedMagic,
      BOUNDARY_PROBE_FIXTURES.missingWitness,
      { ...BOUNDARY_PROBE_FIXTURES.validAllow, seqId: 5, payloadI: 108 },
    ];

    const runA = runDeterministicReplay(seq);
    const runB = runDeterministicReplay(seq);
    assert.equal(exportDeterministicTraceJson(runA), exportDeterministicTraceJson(runB));

    const back1 = stepReplayCursor(runA, -1);
    assert.equal(back1.cursor, seq.length - 1);
    const fwd1 = stepReplayCursor(back1, 1);
    assert.equal(fwd1.cursor, seq.length);
    assert.equal(exportDeterministicTraceJson(fwd1), exportDeterministicTraceJson(runA));

    // Also verify deterministic Q16.16 .qco compiler run parity
    const q1 = buildAndRunQco('0.5, 0.25', 3, 'LYAP');
    const q2 = buildAndRunQco('0.5, 0.25', 3, 'LYAP');
    assert.deepEqual(q1, q2);
  });
});

describe('Freestanding Q16.16 & shallow VM shim scope guardrails', () => {
  it('forbids malloc/calloc/realloc/free/new/float/double/HTTP/socket assumptions in shim headers', () => {
    const shimFiles = [
      'cqnl_vm_esp32_shim/include/cqnl_vm_t.hpp',
      'cqnl_vm_esp32_shim/include/cqnl_mesh_t.hpp',
      'cqnl_vm_esp32_shim/src/main.cpp',
    ];
    const forbidden = /\b(malloc|calloc|realloc|free|new\s+[A-Za-z_]|float|double|WiFiClient|HTTPClient|socket|fetch)\b/;
    for (const rel of shimFiles) {
      const text = readFileSync(resolve(ROOT, rel), 'utf8');
      const codeLines = text
        .split(/\r?\n/)
        .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*'));
      const hit = codeLines.find((l) => forbidden.test(l));
      assert.equal(hit, undefined, `forbidden freestanding construct in ${rel}: ${hit}`);
    }
  });

  it('declares explicit non-claims for sky130, native Qt 6, Lean/lake, and host simulation', () => {
    const ids = new Set(CQNL_EXPLICIT_NON_CLAIMS.map((c) => c.id));
    assert.ok(ids.has('no_sky130_tapeout'));
    assert.ok(ids.has('no_native_qt6_parity'));
    assert.ok(ids.has('no_lean_closure'));
    assert.ok(ids.has('host_simulation_bridge'));
  });
});

describe('slice-manifest.json & SHA256SUMS.txt parity', () => {
  it('every manifest fixture is deduplicated, hashed, exists, and maps to an existing deterministic test', () => {
    const manifestPath = resolve(ROOT, 'slice-manifest.json');
    assert.equal(existsSync(manifestPath), true, 'slice-manifest.json must exist');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      fixtures: Array<{ id: string; path: string; sha256: string; testRef: string; role: string }>;
    };
    const seenPaths = new Set<string>();
    const seenIds = new Set<string>();
    for (const fx of manifest.fixtures) {
      assert.equal(seenIds.has(fx.id), false, `duplicate fixture id: ${fx.id}`);
      assert.equal(seenPaths.has(fx.path), false, `duplicate fixture path: ${fx.path}`);
      seenIds.add(fx.id);
      seenPaths.add(fx.path);

      assert.equal(existsSync(resolve(ROOT, fx.path)), true, `missing fixture file: ${fx.path}`);
      assert.equal(sha256File(fx.path), fx.sha256, `SHA-256 mismatch for ${fx.path}`);
      assert.equal(existsSync(resolve(ROOT, fx.testRef)), true, `missing testRef for ${fx.id}: ${fx.testRef}`);
    }

    // Exercise the embedded shim fixture contents deterministically
    const vmHpp = readFileSync(resolve(ROOT, 'cqnl_vm_esp32_shim/include/cqnl_vm_t.hpp'), 'utf8');
    assert.match(vmHpp, /0xC0/);
    assert.match(vmHpp, /0x4E/);
    assert.match(vmHpp, /enum class T/);
    const meshHpp = readFileSync(resolve(ROOT, 'cqnl_vm_esp32_shim/include/cqnl_mesh_t.hpp'), 'utf8');
    assert.match(meshHpp, /mesh_accept/);
    assert.match(meshHpp, /mesh_exchange/);
    const shimLisp = readFileSync(resolve(ROOT, 'cqnl_vm_esp32_shim/logic/app.lisp'), 'utf8');
    assert.ok(shimLisp.trim().length > 0);
    const shimAsm = readFileSync(resolve(ROOT, 'cqnl_vm_esp32_shim/logic/app.asm'), 'utf8');
    assert.ok(shimAsm.trim().length > 0);

    // Check doc/no-JS index parity
    const llms = readFileSync(resolve(ROOT, 'public/llms.txt'), 'utf8');
    const docHtml = readFileSync(resolve(ROOT, 'public/doc/index.html'), 'utf8');
    for (const needle of ['SIMULATED_HOST_MODEL', 'sky130', 'Qt 6', 'Lean', 'npx tsx --test src/engine/*.test.ts']) {
      assert.ok(llms.includes(needle), `public/llms.txt missing: ${needle}`);
      assert.ok(docHtml.includes(needle), `public/doc/index.html missing: ${needle}`);
    }
  });
});
