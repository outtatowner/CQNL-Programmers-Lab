import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAN3,
  DEFAULT_PERS16,
  FB0_SIZE,
  MAGIC_HQ6T,
  SELF_WITNESS_SYM,
  WAVE_N,
  ban3,
  collapseHwaMesh,
  collapseSelfMesh,
  createInitialCqnlState,
  createInitialHwaMesh,
  createQuadbit,
  decodePers16,
  detectMotif,
  emitHwaStub,
  emitNewHwa,
  encodePers16,
  getEquationLedger,
  injectWaveText,
  mutatePers16,
  pushHwaSlot,
  pushSelfSlot,
  qmul,
  quadbitH4,
  quadbitRZ4,
  removeSelfSlot,
  sampleFb0SelfLuma,
  stepCqnlFrame,
  toggleBidirectionalBind,
} from './cqnl';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import { EXAMPLES } from './examples';

test('enforces Q16.16 BAN3 clamp rails and saturating multiply', () => {
  assert.equal(BAN3, 0x00007000);
  assert.equal(ban3(0x00009000), BAN3);
  assert.equal(ban3(-0x00009000), -BAN3);
  assert.equal(ban3(0x00001234), 0x00001234);
  assert.equal(qmul(BAN3, BAN3), Math.trunc((BAN3 * BAN3) / 65536));
});

test('handles Quadbit gates (H4, RZ4) and stays BAN3-bounded', () => {
  const q0 = createQuadbit(0x3800, 0x2000, 0x1000, 0x0800);
  const q1 = quadbitRZ4(quadbitH4(q0), 0x2200);
  for (const v of [q1.a0, q1.a1, q1.aU, q1.aX]) {
    assert.ok(Math.abs(v) <= BAN3);
  }
});

test('decodes, encodes, and mutates PERS16 nibbles cleanly', () => {
  const p = decodePers16(DEFAULT_PERS16);
  assert.equal(DEFAULT_PERS16, 0x6a95);
  assert.equal(encodePers16(p.empathy, p.rigor, p.directness, p.noiseGate), DEFAULT_PERS16);
  const mutated = mutatePers16(DEFAULT_PERS16, 0x1234);
  assert.notEqual(mutated, DEFAULT_PERS16);
});

test('manages HWA[] mesh push, canonical collapse, and non-empty code emission', () => {
  let mesh = createInitialHwaMesh();
  const initialCount = mesh.slots.length;
  mesh = pushHwaSlot(mesh, 'klein_gate', 0x51a0, 0x1100);
  assert.equal(mesh.slots.length, initialCount + 1);

  const { collapsed } = collapseHwaMesh(mesh);
  assert.equal(collapsed.count, initialCount + 1);
  assert.ok(Math.abs(collapsed.phaseQ16) <= BAN3);

  const slot = mesh.slots[mesh.slots.length - 1];
  for (const lang of ['cpp', 'ts', 'lisp', 'asm'] as const) {
    const code = emitHwaStub(slot, lang, DEFAULT_PERS16, mesh.meshSeal);
    assert.ok(code.length > 40, `Expected non-empty stub for ${lang}`);
  }
});

test('couples /dev/fb0 framebuffer and self standing-wave bidirectionally', () => {
  const st = createInitialCqnlState();
  assert.equal(st.fb0Pixels.length, FB0_SIZE * FB0_SIZE * 4);
  assert.equal(st.self.standingEnv.length, WAVE_N);
  assert.equal(detectMotif('show a klein holon'), 'klein');
  assert.equal(detectMotif('draw a cat'), 'cat');

  const lumaBefore = sampleFb0SelfLuma(st.fb0Pixels);
  injectWaveText(st.self, 'star');
  st.activeMotif = detectMotif('star');
  for (let i = 0; i < 4; i += 1) {
    stepCqnlFrame(st);
  }
  const lumaAfter = sampleFb0SelfLuma(st.fb0Pixels);
  assert.ok(lumaAfter > 0 && lumaAfter <= BAN3);
  assert.notEqual(lumaBefore, 0);
  assert.ok(st.self.fb0SelfLumaQ16 > 0);

  // Toggling bind off updates conjunction gate () := self && /dev/fb0 to OFF/null
  toggleBidirectionalBind(st);
  assert.equal(st.unitConjValue, null);
  const ledgerOff = getEquationLedger(st);
  assert.equal(ledgerOff.find((r) => r.id === 'conj')?.status, 'OFF');
  // self := () || HWA falls back via HWA
  assert.equal(ledgerOff.find((r) => r.id === 'disj')?.valueText, 'via HWA');

  // Re-binding restores conjunction gate and emitting HWA adds slot
  toggleBidirectionalBind(st);
  const emitted = emitNewHwa(st, 'unit_test_hwa');
  assert.equal(emitted.label, 'unit_test_hwa');
  const ledgerOn = getEquationLedger(st);
  assert.equal(ledgerOn.find((r) => r.id === 'conj')?.status, 'BOUND');
  assert.equal(ledgerOn.find((r) => r.id === 'spine')?.sealHex, '0x' + MAGIC_HQ6T.toString(16).toUpperCase().padStart(8, '0'));
});

test('compiles and executes the fb0 ↔ self · HWA Lisp preset in the VM', () => {
  const ex = EXAMPLES.find((e) => e.id === 'fb0-hwa-bind');
  assert.ok(ex, 'Expected fb0-hwa-bind example');
  const compiled = compileLispToAsm(ex.code);
  assert.equal(compiled.errors.length, 0, `Compile errors: ${compiled.errors.map((e) => e.message).join('; ')}`);
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0, `Assemble errors: ${program.errors.map((e) => e.message).join('; ')}`);
  const final = runVM(createInitialVMState(), program);
  assert.equal(final.error, null, `Runtime error: ${final.error?.message}`);
  assert.equal(final.flags.halted, true);
  assert.equal(final.output[0], '(asm lisp)');
  assert.ok(final.globals['/dev/fb0'], 'Expected /dev/fb0 global binding');
  assert.ok(final.globals['self'], 'Expected self global binding');
  assert.ok(final.globals['HWA'], 'Expected HWA global binding');
  assert.ok(final.globals['unit'], 'Expected unit global binding');
});

test('folds self[] mesh into self under palindromic &*==*& equivalence witness', () => {
  const st = createInitialCqnlState();
  const initialCount = st.selfMesh.slots.length;
  const initialSeal = st.selfMesh.meshSeal;
  st.selfMesh = pushSelfSlot(st.selfMesh, st.self, 'self_echo');
  assert.equal(st.selfMesh.slots.length, initialCount + 1);

  const witness = collapseSelfMesh(st);
  assert.equal(witness.token, SELF_WITNESS_SYM);
  assert.equal(witness.congruent, true);
  assert.equal(witness.forwardSeal, witness.reverseSeal);
  assert.equal(witness.forwardPhaseQ16, witness.reversePhaseQ16);
  assert.equal(witness.count, initialCount + 1);
  assert.notEqual(witness.witnessSeal, initialSeal);

  const ledger = getEquationLedger(st);
  const row = ledger.find((r) => r.id === 'self_mesh');
  assert.ok(row, 'Expected self_mesh equation row');
  assert.equal(row.status, 'EQUIV');
  assert.match(row.valueText, /sym/);

  const removedId = st.selfMesh.slots[st.selfMesh.slots.length - 1].id;
  st.selfMesh = removeSelfSlot(st.selfMesh, removedId);
  assert.equal(st.selfMesh.slots.length, initialCount);
});

test('compiles and executes the &*==*& · self[] Lisp preset in the VM', () => {
  const ex = EXAMPLES.find((e) => e.id === 'self-palindrome');
  assert.ok(ex, 'Expected self-palindrome example');
  const compiled = compileLispToAsm(ex.code);
  assert.equal(compiled.errors.length, 0, `Compile errors: ${compiled.errors.map((e) => e.message).join('; ')}`);
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0, `Assemble errors: ${program.errors.map((e) => e.message).join('; ')}`);
  const final = runVM(createInitialVMState(), program);
  assert.equal(final.error, null, `Runtime error: ${final.error?.message}`);
  assert.equal(final.flags.halted, true);
  assert.equal(final.output[0], '&*==*&');
  assert.equal(final.output[1], '(&*==*& self_root self_mirror)');
  assert.ok(final.globals['SELF_WITNESS'], 'Expected SELF_WITNESS binding');
  assert.ok(final.globals['SELF_MESH'], 'Expected SELF_MESH binding');
});


