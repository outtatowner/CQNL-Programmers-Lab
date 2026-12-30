import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAYER_N_KEYS,
  MAX_CONTAINER_CAPACITY,
  Q16_BAN3,
  Q16_E,
  Q16_ONE,
  Q16_PI,
  buildSelfContainer,
  createInitialWildcardCycle,
  evaluateInvariant2nn,
  mortonDecode2d,
  mortonDecode3d,
  mortonEncode2d,
  mortonEncode3d,
  presentSelfAsHwa,
  stepFiveOrdersJet,
  stepWildcardCycle,
} from './manifold';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';

test('morton 2D and 3D encode/decode round-trip exactly', () => {
  const c2 = mortonEncode2d(12345, 54321);
  assert.deepEqual(mortonDecode2d(c2), { x: 12345, y: 54321 });

  const c3 = mortonEncode3d(19, 412, 987);
  assert.deepEqual(mortonDecode3d(c3), { x: 19, y: 412, z: 987 });
});

test('2-NN continuum invariant satisfies snap and partition of unity', () => {
  const vals = [0x1000, 0x2000, 0x3000, 0x4000, 0x5000, 0x6000];
  const snap = evaluateInvariant2nn(LAYER_N_KEYS, vals, Q16_E);
  assert.equal(snap.snapIndex, 2);
  assert.equal(snap.hQ16, 0x3000);

  const mid = Math.trunc((Q16_E + Q16_PI) / 2);
  const lerp = evaluateInvariant2nn(LAYER_N_KEYS, vals, mid);
  assert.equal(lerp.snapIndex, -1);
  const sumW = lerp.weightsQ16.reduce((a, b) => a + b, 0);
  assert.equal(sumW, Q16_ONE);
  assert.ok(lerp.hQ16 >= 0x3000 && lerp.hQ16 <= 0x4000);
});

test('5-order kinematic jet stays BAN3-clamped', () => {
  const res = stepFiveOrdersJet([0x00030000, 0x00020000, 0x00010000, 0, 0], 0);
  assert.ok(Math.abs(res.u) <= Q16_BAN3);
  assert.equal(res.next[4], res.u);
});

test('builds self[] to MAX_CONTAINER_CAPACITY (256) deterministically from user query ()', () => {
  const a = buildSelfContainer('ottawa helix');
  const b = buildSelfContainer('ottawa helix');
  const c = buildSelfContainer('penrose cat');

  assert.equal(a.capacity, MAX_CONTAINER_CAPACITY);
  assert.equal(a.count, 256);
  assert.equal(a.slots.length, 256);
  assert.equal(a.congruent, true);
  assert.equal(a.containerSeal, b.containerSeal);
  assert.notEqual(a.containerSeal, c.containerSeal);
  assert.equal(a.morton2dOrder.length, 256);
  assert.equal(a.morton3dOrder.length, 256);

  // All 1D values and 4D Q16 components must stay within ±BAN3
  for (const s of a.slots) {
    assert.ok(Math.abs(s.d1.hQ16) <= Q16_BAN3);
    assert.ok(Math.abs(s.d4.xQ16) <= Q16_BAN3);
    assert.ok(Math.abs(s.d4.wQ16) <= Q16_BAN3);
  }
});

test('presents all 5 dimensions (5d/4d/3d/2d/1d) as non-empty HWA across C++/TS/Lisp/ASM', () => {
  const container = buildSelfContainer('klein');
  for (const dim of ['5d', '4d', '3d', '2d', '1d'] as const) {
    for (const lang of ['cpp', 'ts', 'lisp', 'asm'] as const) {
      const code = presentSelfAsHwa(container, dim, lang);
      assert.ok(code.length > 60, `Expected non-empty HWA stub for ${dim}/${lang}`);
    }
  }

  // Emitted Lisp HWA projection executes cleanly in the workbench VM
  const lisp = presentSelfAsHwa(container, '5d', 'lisp');
  const compiled = compileLispToAsm(lisp);
  assert.equal(compiled.errors.length, 0, compiled.errors.map((e) => e.message).join('; '));
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0);
  const vm = runVM(createInitialVMState(), program);
  assert.equal(vm.error, null, vm.error?.message);
  assert.equal(vm.output[0], '256');
  assert.equal(vm.output[1], '5d');
});

test('compiles and executes *->self->* wildcard self-loop in the VM', () => {
  const src = `*->self->*
emit *
*:=self
self:=(. self (. * ()))
(emit self)`;
  const compiled = compileLispToAsm(src);
  assert.equal(compiled.errors.length, 0, compiled.errors.map((e) => e.message).join('; '));
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0, program.errors.map((e) => e.message).join('; '));
  const vm = runVM(createInitialVMState(), program);
  assert.equal(vm.error, null, vm.error?.message);
  assert.equal(vm.output[0], '(* self *)');
  assert.equal(vm.output[1], '(self self)');
});

test('stepWildcardCycle evolves self[256] deterministically under *->self->*', () => {
  const c0 = buildSelfContainer('klein');
  const cy0 = createInitialWildcardCycle(c0);
  const s1 = stepWildcardCycle(cy0, 'klein');
  const s1b = stepWildcardCycle(cy0, 'klein');
  const s2 = stepWildcardCycle(s1.cycle, 'klein');

  assert.equal(s1.cycle.depth, 1);
  assert.equal(s2.cycle.depth, 2);
  assert.equal(s1.container.count, 256);
  assert.equal(s1.container.congruent, true);
  assert.equal(s1.cycle.starSeal, s1b.cycle.starSeal);
  assert.notEqual(s1.cycle.starSeal, s2.cycle.starSeal);
  assert.notEqual(s1.container.containerSeal, c0.containerSeal);
  assert.ok(s1.cycle.selfExpr.includes('(. self (.'));
  assert.equal(s2.cycle.emitted.length, 2);
});


