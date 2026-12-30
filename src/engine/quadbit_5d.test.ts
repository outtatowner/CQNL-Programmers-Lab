import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyQuadbitTransform,
  computeLatticeMetrics,
  createQuadbitLattice,
  cycleCellAt1D,
  emitQuadbit5dArtifacts,
  fold2To1,
  fold3To2,
  fold4To3,
  fold5To1,
  fold5To4,
  formatCoordChain,
  packTo4Words,
  unfold1To2,
  unfold1To5,
  unfold2To3,
  unfold3To4,
  unfold4To5,
  unpackFrom4Words,
  verifyLosslessBijection,
} from './quadbit_5d';
import { DEFAULT_ESP32_CONFIG, applyChipDefaultPins } from './esp32s3';

test('5D <-> 4D <-> 3D <-> 2D <-> 1D coordinate maps are exact bijections on all 64 cells', () => {
  const seen = new Set<number>();
  for (let i = 0; i < 64; i += 1) {
    const c2 = unfold1To2(i);
    assert.equal(fold2To1(c2), i);
    const c3 = unfold2To3(c2);
    assert.deepEqual(fold3To2(c3), c2);
    const c4 = unfold3To4(c3);
    assert.deepEqual(fold4To3(c4), c3);
    const c5 = unfold4To5(c4);
    assert.deepEqual(fold5To4(c5), c4);
    assert.equal(fold5To1(c5), i);
    seen.add(fold5To1(c5));

    const chain = formatCoordChain(i);
    assert.equal(chain.i1, i);
    assert.ok(chain.label.includes(`1D[${i}]`));
  }
  assert.equal(seen.size, 64);
});

test('128-bit (4 x uint32_t) quadbit packing and lossless verification pass', () => {
  const lattice = createQuadbitLattice('mesh_wave', 'IDE', 3);
  const packed = packTo4Words(lattice.cells1d);
  assert.equal(packed.length, 4);
  assert.deepEqual(unpackFrom4Words(packed), lattice.cells1d);

  const check = verifyLosslessBijection(lattice);
  assert.equal(check.passed, true);
  assert.equal(check.checkedCells, 64);
  assert.equal(check.checkedBits, 128);
  assert.equal(check.coordMismatches, 0);
  assert.equal(check.wordMismatch, false);
});

test('quadbit transforms and single-cell edits remain invertible and update Merkle seal', () => {
  const base = createQuadbitLattice('checker', 'TEST', 0);
  const m0 = computeLatticeMetrics(base);

  const invertedTwice = applyQuadbitTransform(applyQuadbitTransform(base, 'invert'), 'invert');
  assert.deepEqual(invertedTwice.cells1d, base.cells1d);

  const mirroredTwice = applyQuadbitTransform(applyQuadbitTransform(base, 'mirror_x'), 'mirror_x');
  assert.deepEqual(mirroredTwice.cells1d, base.cells1d);

  const rotatedBack = applyQuadbitTransform(applyQuadbitTransform(base, 'rotate_left'), 'rotate_right');
  assert.deepEqual(rotatedBack.cells1d, base.cells1d);

  const mutated = cycleCellAt1D(base, 17);
  const m1 = computeLatticeMetrics(mutated);
  assert.notEqual(m0.merkle64, m1.merkle64);
});

test('emitQuadbit5dArtifacts emits valid C++17 header, Lisp, and ASM for ESP32* targets', () => {
  const lattice = createQuadbitLattice('app_live', 'SensorHUD', 1);
  const out = emitQuadbit5dArtifacts(lattice, applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c6'));

  assert.ok(out.cppHeader.includes('CONFIG_IDF_TARGET_ESP32C6'));
  assert.ok(out.cppHeader.includes('kWords128[4]'));
  assert.ok(out.cppHeader.includes('fold5to1'));
  assert.ok(!out.cppHeader.includes('Q_OBJECT'));
  assert.ok(!/\bslots\s*:/.test(out.cppHeader));
  assert.ok(out.lisp.includes('(emit fold_ok)'));
  assert.ok(out.asm.includes('HALT'));
});
