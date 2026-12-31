import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UI_HWA_PRESETS,
  clonePreset,
  evalCalcOnVm,
  generateUiHwaBundle,
} from './ui_hwa';

test('all UI HWA presets generate valid runnable Lisp, ASM, C++, C, and ASP artifacts', () => {
  assert.equal(UI_HWA_PRESETS.length, 3);
  const calc = UI_HWA_PRESETS.find((p) => p.id === 'calculator');
  assert.ok(calc);

  for (const preset of UI_HWA_PRESETS) {
    const spec = clonePreset(preset.id);
    const bundle = generateUiHwaBundle(spec);
    assert.equal(bundle.errors.length, 0, `${preset.id} errors: ${bundle.errors.map((e) => e.message).join('; ')}`);
    assert.ok(bundle.output.length >= 3, `${preset.id} should emit HWA, name, and count`);
    assert.ok(bundle.asm.includes('CONS'));
    assert.ok(bundle.cpp.includes('std::array<T, N> hwa{};'));
    assert.ok(!/std::array<[^>]+>\s+slots\s*[{;]/.test(bundle.cpp));
    assert.ok(bundle.c.includes('0x4000E000'));
    assert.ok(bundle.asp.includes('(. C (. C++ ()))'));
  }

  // Calculator preset specifically emits (asm Qt<T> lisp) and 42
  const calcBundle = generateUiHwaBundle(clonePreset('calculator'));
  assert.equal(calcBundle.output[0], '(asm Qt<T> lisp)');
  assert.ok(calcBundle.output.includes('42'));
});

test('evalCalcOnVm evaluates integer arithmetic on the real Lisp -> ASM VM and traps /0', () => {
  assert.equal(evalCalcOnVm('+', 12, 30).display, '42');
  assert.equal(evalCalcOnVm('-', 10, 15).display, '-5');
  assert.equal(evalCalcOnVm('*', 6, 7).display, '42');
  assert.equal(evalCalcOnVm('/', 20, 4).display, '5');

  const divZero = evalCalcOnVm('/', 9, 0);
  assert.equal(divZero.ok, false);
  assert.equal(divZero.display, 'ERR: /0');
});
