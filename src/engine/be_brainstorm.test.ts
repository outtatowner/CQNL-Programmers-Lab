import test from 'node:test';
import assert from 'node:assert/strict';
import { BE_IDEA_TEMPLATES, brainstormFromIdea } from './be_brainstorm';
import { getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';

test('all BE_IDEA_TEMPLATES generate valid, in-bounds, compilable blueprints across all ESP32 profiles', () => {
  const profiles: Esp32DisplayProfile[] = ['st7789_240', 'ili9341_320', 'ssd1306_128', 'headless'];

  for (const tmpl of BE_IDEA_TEMPLATES) {
    for (const profile of profiles) {
      const bp = brainstormFromIdea(tmpl.prompt, profile, tmpl.title);
      const meta = getEsp32Profile(profile);
      const maxW = meta.hasScreen ? meta.width : 240;
      const maxH = meta.hasScreen ? meta.height : 240;

      assert.equal(bp.hasCompileErrors, false, `${tmpl.id}/${profile} compile error`);
      assert.ok(bp.beExpression.includes('Be <> :='));
      assert.ok(bp.asmOpCount > 0);

      for (const w of bp.widgets) {
        assert.ok(w.x >= 0 && w.y >= 0, `${tmpl.id}/${profile}/${w.id} negative pos`);
        assert.ok(w.x + w.w <= maxW, `${tmpl.id}/${profile}/${w.id} exceeds width ${maxW}`);
        assert.ok(w.y + w.h <= maxH, `${tmpl.id}/${profile}/${w.id} exceeds height ${maxH}`);
      }

      const compiled = compileLispToAsm(bp.lispCode);
      assert.equal(compiled.errors.length, 0);
      const prog = assemble(compiled.asm, compiled.lineMap);
      assert.equal(prog.errors.length, 0);
      const vm = runVM(createInitialVMState(), prog, 4000);
      assert.equal(vm.error, null, `${tmpl.id}/${profile} runtime error`);
      assert.equal(vm.flags.halted, true);
    }
  }
});

test('brainstormFromIdea infers domain and title from free-form text', () => {
  const bp = brainstormFromIdea('Build a greenhouse climate thermostat with a dial', 'ili9341_320');
  assert.equal(bp.domain, 'thermostat');
  assert.ok(bp.widgets.some((w) => w.qtClass === 'QDial'));
  assert.ok(bp.widgets.some((w) => w.qtClass === 'QLCDNumber'));
  assert.ok(bp.estimatedRamBytes > 0);
});

