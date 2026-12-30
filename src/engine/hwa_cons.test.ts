import assert from 'node:assert/strict';
import test from 'node:test';
import {
  A01U_0,
  A01U_1,
  A01U_ILL,
  A01U_U,
  EIGHT_CRAFT_CHROMOSOME,
  QUADBIT_MESH_TAUT,
  QUADBIT_MINUS_U,
  QUADBIT_PLUS_T,
  QUADBIT_ZERO_F,
  a01uNorm,
  a01uSelftestExhaustive,
  createHwaConsStore,
  createSeededHwaStore,
  evalPartAGoldenOracle,
  mazorStatorEval,
  noMastersNoSlavesOk,
  packQuadbitWord16,
  prependHwaHolon,
  quadbitFromFlags,
  quadbitInvert,
  recomputeUpwardChainL7ToL0,
  tautologyHolds,
  unpackQuadbitWord16,
  verifyOrganelleReplayWatermark,
  walkHwaConsChain,
} from './hwa_cons';

test('Part A golden oracle bijection and Q16.16 ASR vectors pass', () => {
  const res = evalPartAGoldenOracle();
  assert.equal(res.bijectionOk, true);
  assert.equal(res.passed, true, `Failures: ${JSON.stringify(res.vectors.filter((v) => !v.ok))}`);
});

test('Atomic (0|1|U) exhaustive Kleene selftest passes and ILL normalizes to U', () => {
  assert.equal(a01uNorm(A01U_ILL), A01U_U);
  const report = a01uSelftestExhaustive();
  assert.equal(report.passed, true, report.failures.join('; '));
  assert.equal(report.casesChecked, 85);
});

test('Quadbit lattice involution and 16-lane word packing round-trip cleanly', () => {
  assert.equal(quadbitInvert(QUADBIT_ZERO_F), QUADBIT_MESH_TAUT);
  assert.equal(quadbitInvert(QUADBIT_MESH_TAUT), QUADBIT_ZERO_F);
  assert.equal(quadbitInvert(QUADBIT_PLUS_T), QUADBIT_MINUS_U);
  assert.equal(quadbitInvert(QUADBIT_MINUS_U), QUADBIT_PLUS_T);

  assert.equal(quadbitFromFlags(true, true), QUADBIT_MESH_TAUT);
  assert.equal(quadbitFromFlags(true, false), QUADBIT_PLUS_T);
  assert.equal(quadbitFromFlags(false, true), QUADBIT_MINUS_U);
  assert.equal(quadbitFromFlags(false, false), QUADBIT_ZERO_F);

  const lanes = [0, 1, 2, 3, 1, 2, 3, 0, 3, 3, 2, 1, 0, 1, 2, 3];
  const packed = packQuadbitWord16(lanes);
  assert.deepEqual(unpackQuadbitWord16(packed), lanes);
});

test('HWA := (. HWA HWA[]) zero-heap cons-chain prepends, walks, caps, and seals deterministically', () => {
  let store = createHwaConsStore(4);
  assert.equal(store.headIdx, -1);
  store = prependHwaHolon(store, { tag: 'ROOT', payload: 'L0' });
  store = prependHwaHolon(store, { tag: 'MESH', payload: 'L1' });
  store = prependHwaHolon(store, { tag: 'QT', payload: 'L2' });
  store = prependHwaHolon(store, { tag: 'ART', payload: 'L7' });
  // Fifth cell must be ignored safely because zero-heap cap is 4
  const overflow = prependHwaHolon(store, { tag: 'OVER', payload: 'IGNORED' });
  assert.equal(overflow.count, 4);

  const chain = walkHwaConsChain(store);
  assert.deepEqual(
    chain.map((c) => c.tag),
    ['ART', 'QT', 'MESH', 'ROOT']
  );
  assert.equal(chain[chain.length - 1].tailIdx, -1);
});

test('Mesh/network tautology, no_masters_no_slaves_ok, and L7->L0 Merkle recompute', () => {
  assert.equal(tautologyHolds(true, true), true);
  assert.equal(tautologyHolds(false, false), true);
  assert.equal(tautologyHolds(true, false), false);
  assert.equal(tautologyHolds(false, true), false);

  const seeded = createSeededHwaStore(32);
  assert.equal(noMastersNoSlavesOk(seeded), true);
  assert.equal(noMastersNoSlavesOk({ ...seeded, masterCount: 1 }), false);
  assert.equal(noMastersNoSlavesOk({ ...seeded, isNetwork: false }), false);

  const merkleA = recomputeUpwardChainL7ToL0(seeded);
  assert.equal(merkleA.layers.length, EIGHT_CRAFT_CHROMOSOME.length);
  const merkleB = recomputeUpwardChainL7ToL0(
    prependHwaHolon(seeded, { tag: 'HWA||USER_DELTA', layer: 'L7', payload: 'patch' })
  );
  assert.notEqual(merkleA.rootMerkle64, merkleB.rootMerkle64);
});

test('mazorStatorEval respects BAN3 sanctuary and replay watermark enforces exactly-once', () => {
  const m = mazorStatorEval(QUADBIT_MESH_TAUT, 0x000fffff);
  assert.equal(m.ban3Ok, true);
  assert.equal(m.nextQuadbit, QUADBIT_MESH_TAUT);

  let wm = { highWaterId: 0, accepted: 0, replayed: 0 };
  const r1 = verifyOrganelleReplayWatermark(wm, 10);
  assert.equal(r1.accepted, true);
  wm = r1.next;

  const r2 = verifyOrganelleReplayWatermark(wm, 10);
  assert.equal(r2.accepted, false);
  assert.equal(r2.reason, 'replayed_duplicate');
  wm = r2.next;

  const r3 = verifyOrganelleReplayWatermark(wm, 7);
  assert.equal(r3.accepted, false);
  assert.equal(r3.next.replayed, 2);

  assert.ok(A01U_0 === 0 && A01U_1 === 1);
});
