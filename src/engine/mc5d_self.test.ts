import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { createSeededHwaStore } from './hwa_cons';
import { createVoxelWorld, setVoxel } from './voxel_world';
import {
  buildHwaMc5dArray,
  emitMc5dAsm,
  emitMc5dLisp,
  emitMc5dSelfHeader,
  MC5D_CANONICAL_DEFS,
  parseMc5dSelfToWorld,
  verifySelfFixedPoint,
} from './mc5d_self';

test('sanctuary closes exact *->self->* fixed point via (. asm (. lisp ())))', () => {
  const cfg = DEFAULT_ESP32_CONFIG;
  const world = createVoxelWorld('sanctuary');
  const v = verifySelfFixedPoint(world, cfg);

  assert.equal(v.fixedPointOk, true);
  assert.equal(v.matchingCells, 256);
  assert.equal(v.totalCells, 256);
  assert.equal(v.sourceMerkle, v.rebuiltMerkle);
  assert.equal(v.physicalStable, true);
  assert.equal(v.tautologyStable, true);
  assert.equal(v.stages.length, 5);
  assert.ok(v.stages.every((s) => s.ok));
  assert.ok(v.lispExpr.includes('(. asm'));
  assert.ok(v.lispExpr.includes('(. lisp'));
  assert.ok(v.lispExpr.includes('())))'));
});

test('ASM lowering VPUT round-trips identically to source voxel world', () => {
  const cfg = DEFAULT_ESP32_CONFIG;
  const world = createVoxelWorld('floating_bug');
  const asm = emitMc5dAsm(world, cfg);
  const parsed = parseMc5dSelfToWorld(asm.lines.join('\n'), world.name, world.revision);

  assert.equal(parsed.error, null);
  assert.deepEqual(parsed.world.cells, world.cells);
  assert.ok(asm.lines.some((l) => l.includes('VPUT')));
  assert.ok(asm.lines.some((l) => l.includes('SELF_LOOP')));
});

test('mutated world re-derives new Merkle64 and still closes *->self->*', () => {
  const cfg = DEFAULT_ESP32_CONFIG;
  const base = createVoxelWorld('flat_world');
  const edited = setVoxel(base, 2, 0, 1, 3, 6); // place T* beacon in epoch 2

  const v1 = verifySelfFixedPoint(base, cfg);
  const v2 = verifySelfFixedPoint(edited, cfg);

  assert.equal(v1.fixedPointOk, true);
  assert.equal(v2.fixedPointOk, true);
  assert.notEqual(v1.sourceMerkle, v2.sourceMerkle);
  assert.equal(v2.sourceMerkle, v2.rebuiltMerkle);
});

test('parseMc5dSelfToWorld reports error on invalid non-holon source', () => {
  const res = parseMc5dSelfToWorld('random garbage text');
  assert.ok(res.error !== null);
  assert.equal(res.parsedCells, 0);
});

test('buildHwaMc5dArray binds HWA[0..3] to epochs and HWA[] to self closure', () => {
  const cfg = DEFAULT_ESP32_CONFIG;
  const world = createVoxelWorld('sanctuary');
  const store = createSeededHwaStore();
  const slots = buildHwaMc5dArray(world, cfg, store);

  assert.equal(slots.length, 5);
  assert.equal(slots[0].slot, 'HWA[0]');
  assert.equal(slots[3].slot, 'HWA[3]');
  assert.equal(slots[4].slot, 'HWA[]');
  assert.equal(slots[4].holonExpr, '(. HWA (. Minecraft 5d HWA[]))');
  assert.equal(
    slots[0].blocks + slots[1].blocks + slots[2].blocks + slots[3].blocks,
    slots[4].blocks
  );
});

test('emitMc5dSelfHeader emits C++17 static_assert fixed-point closure', () => {
  const cfg = DEFAULT_ESP32_CONFIG;
  const world = createVoxelWorld('sanctuary');
  const hpp = emitMc5dSelfHeader(world, cfg);

  assert.ok(hpp.includes(MC5D_CANONICAL_DEFS.minecraft5d));
  assert.ok(hpp.includes(MC5D_CANONICAL_DEFS.hwa));
  assert.ok(hpp.includes(MC5D_CANONICAL_DEFS.selfLoop));
  assert.ok(hpp.includes('static_assert(kSourceMerkle64 == kRebuiltMerkle64'));
  assert.ok(hpp.includes('kHwaMc5d[5]'));
  assert.ok(hpp.includes('(. asm'));

  const lisp = emitMc5dLisp(world, cfg);
  assert.ok(hpp.includes(lisp.split('\n')[2]));
});
