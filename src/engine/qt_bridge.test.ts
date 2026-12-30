import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSelfContainer } from './manifold';
import {
  BAN3,
  GOLD_MODALS,
  MAGIC_4DOS,
  MAGIC_HQ6T,
  MMIO_BASE,
  QT_ROLE_ATOMS,
  TAG_HOLON_QT6_T,
  WAVE_N,
  buildAspChain,
  createHolonQt6,
  tickHolonQt6,
} from './qt_bridge';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import { EXAMPLES } from './examples';

test('createHolonQt6 initializes HQ6T state with BAN3-clamped rails and 64 fb0 patches', () => {
  const container = buildSelfContainer('klein', 0);
  const state = createHolonQt6(container);

  assert.equal(state.magic, MAGIC_HQ6T);
  assert.equal(state.tag, TAG_HOLON_QT6_T);
  assert.equal(state.epoch, 0);
  assert.equal(state.fb0Patches.length, WAVE_N);
  assert.equal(state.waveFwd.length, WAVE_N);
  assert.equal(state.waveBwd.length, WAVE_N);
  assert.equal(state.wavePure.length, WAVE_N);

  for (const val of [state.rails.a0, state.rails.a1, state.rails.aU, state.rails.aX]) {
    assert.ok(val >= -BAN3 && val <= BAN3, `rail ${val} out of BAN3 bounds`);
  }

  for (const p of state.fb0Patches) {
    assert.ok(p.energyQ16 >= -BAN3 && p.energyQ16 <= BAN3);
    assert.ok(p.r >= 0 && p.r <= 255);
    assert.ok(p.g >= 0 && p.g <= 255);
    assert.ok(p.b >= 0 && p.b <= 255);
  }
});

test('tickHolonQt6 increments epoch, respects BAN3 guard, and toggles fb0 interposer output', () => {
  const container = buildSelfContainer('penrose cat', 0);
  const s0 = createHolonQt6(container, { interposeEnabled: true });
  const s1 = tickHolonQt6(s0, container, { advanceEpoch: true, phaseDeltaQ16: 0x00007fff });

  assert.equal(s1.epoch, 1);
  assert.equal(s1.phaseDeltaQ16, BAN3); // clamped to ±0x7000
  assert.notEqual(s1.collapseSeal, s0.collapseSeal);

  const raw = tickHolonQt6(s1, container, { advanceEpoch: false, interposeEnabled: false });
  assert.equal(raw.epoch, 1);
  const anyColorDiff = raw.fb0Patches.some(
    (p, i) =>
      p.r !== s1.fb0Patches[i].r ||
      p.g !== s1.fb0Patches[i].g ||
      p.b !== s1.fb0Patches[i].b
  );
  assert.equal(anyColorDiff, true);
});

test('buildAspChain emits all four stages faithfully and uses hwa (not slots) in HolonMesh', () => {
  const container = buildSelfContainer('ottawa helix', 0);
  const qtState = createHolonQt6(container);
  const chain = buildAspChain(container, qtState, 'QT6_MOCLESS_PARITY_C++17');

  assert.ok(chain.asp.includes('(. C (. C++ ()))'));
  assert.ok(chain.asp.includes(MAGIC_4DOS.toString(16).toUpperCase()));
  assert.ok(chain.c.includes(MMIO_BASE.toString(16).toUpperCase()));
  assert.ok(chain.c.includes('fourdos_step_wave'));
  assert.ok(chain.cpp.includes('std::array<T, N> hwa{};'));
  assert.ok(!/std::array<[^>]+>\s+slots\s*[{;]/.test(chain.cpp));
  assert.ok(chain.cpp.includes('QT6_MOCLESS_PARITY_C++17'));

  // Compile and execute the emitted Lisp stage on the real VM
  const compiled = compileLispToAsm(chain.lisp);
  assert.equal(compiled.errors.length, 0, compiled.errors.map((e) => e.message).join('; '));
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0, program.errors.map((e) => e.message).join('; '));
  const vm = runVM(createInitialVMState(), program);
  assert.equal(vm.flags.halted, true);
  assert.equal(vm.error, null);
  assert.ok(vm.output.length >= 3);
  assert.ok(vm.output[0].includes('ASP_primitive'));
  assert.ok(vm.output[1].includes('HQ6T_fb0_interposer'));
});

test('asp-c-cpp-qt example preset compiles and executes on the VM', () => {
  const ex = EXAMPLES.find((e) => e.id === 'asp-c-cpp-qt');
  assert.ok(ex);
  const compiled = compileLispToAsm(ex.code);
  assert.equal(compiled.errors.length, 0, compiled.errors.map((e) => e.message).join('; '));
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0, program.errors.map((e) => e.message).join('; '));
  const vm = runVM(createInitialVMState(), program);
  assert.equal(vm.flags.halted, true);
  assert.equal(vm.error, null);
  assert.deepEqual(vm.output, ['(ASP_primitive C_abi_4dOS Cpp17_mocless)', '(lisp . HQ6T_fb0_interposer)']);
});

test('QT_ROLE_ATOMS includes AtomShell inheriting Chrome + Surface + Tick and 4 GOLD modals', () => {
  const shell = QT_ROLE_ATOMS.find((a) => a.id === 'Shell');
  assert.ok(shell);
  assert.deepEqual([...shell.inherits].sort(), ['Chrome', 'Surface', 'Tick']);
  assert.equal(GOLD_MODALS.length, 4);
});


