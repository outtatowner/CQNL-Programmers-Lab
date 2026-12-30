import assert from 'node:assert/strict';
import test from 'node:test';
import { CQNL_NATIVE_BINDINGS, createHardwareQtWidget } from './cqnl_native';
import { compileAndTestHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  buildAllVirtualSensorHandlers,
  buildVirtualHandlersForWidget,
  findBestUiTargetWidget,
  generateVirtualHandlersHeader,
  getVirtualProfileForPart,
  getVirtualProfileForWidget,
  isVirtualSensorHandler,
  simulateVirtualSensorStep,
} from './sensor_handlers';

test('every CQNL_NATIVE_BINDINGS entry has a valid virtual sensor profile with verbs and samples', () => {
  assert.equal(CQNL_NATIVE_BINDINGS.length, 33);
  for (const binding of CQNL_NATIVE_BINDINGS) {
    const profile = getVirtualProfileForPart(binding.partId);
    assert.ok(profile, `Missing virtual sensor profile for partId=${binding.partId}`);
    assert.ok(profile.verbs.length >= 1, `No verbs for partId=${binding.partId}`);
    assert.ok(
      profile.verbs.includes(profile.defaultVerb),
      `defaultVerb not in verbs for ${binding.partId}`
    );
    for (const verb of profile.verbs) {
      const samples = profile.samplesByVerb[verb];
      assert.ok(
        samples && samples.length >= 2,
        `Need >=2 deterministic samples for ${binding.partId}.${verb}`
      );
    }
  }
});

test('all generated virtual handlers for every hardware part compile and run with 0 VM errors', () => {
  const lcdTarget: QtCanvasWidget = {
    id: 'ui_lcd',
    qtClass: 'QLCDNumber',
    label: 'LCD',
    x: 4,
    y: 4,
    w: 120,
    h: 36,
    value: '0',
    color: 'sky',
    action: '',
  };

  for (const binding of CQNL_NATIVE_BINDINGS) {
    const hw = createHardwareQtWidget(binding.partId, [lcdTarget], 'st7789_240');
    const handlers = buildVirtualHandlersForWidget(hw, [lcdTarget, hw]);
    assert.ok(handlers.length >= 1, `Expected handlers for ${binding.partId}`);
    for (const h of handlers) {
      assert.ok(isVirtualSensorHandler(h));
      const res = compileAndTestHandler(h);
      assert.deepEqual(
        res.errors,
        [],
        `Handler ${h.id} for ${binding.partId} failed VM compile: ${res.errors.join('; ')}`
      );
      assert.ok(res.asmLines.length > 0, `Expected non-empty ASM for ${h.id}`);
      assert.ok(res.dbWrites.length >= 1, `Expected 6NF write for ${h.id}`);
    }
  }
});

test('buildAllVirtualSensorHandlers is idempotent and links compatible UI widgets', () => {
  const lcd: QtCanvasWidget = {
    id: 'disp_lcd',
    qtClass: 'QLCDNumber',
    label: 'Temp',
    x: 4,
    y: 4,
    w: 100,
    h: 36,
    value: '0',
    color: 'sky',
    action: '',
  };
  const bar: QtCanvasWidget = {
    id: 'lux_bar',
    qtClass: 'QProgressBar',
    label: 'Lux',
    x: 4,
    y: 48,
    w: 120,
    h: 20,
    value: '0',
    color: 'amber',
    action: '',
  };
  const ntc = createHardwareQtWidget('thermistor_ntc', [lcd, bar], 'st7789_240');
  const ldr = createHardwareQtWidget('photoresistor_ldr', [lcd, bar, ntc], 'st7789_240');
  const joy = createHardwareQtWidget('joystick', [lcd, bar, ntc, ldr], 'st7789_240');

  const ntcTarget = findBestUiTargetWidget(
    ntc,
    [lcd, bar, ntc, ldr, joy],
    getVirtualProfileForWidget(ntc)!.uiTargetClasses
  );
  assert.equal(ntcTarget?.id, 'disp_lcd');

  const ldrTarget = findBestUiTargetWidget(
    ldr,
    [lcd, bar, ntc, ldr, joy],
    getVirtualProfileForWidget(ldr)!.uiTargetClasses
  );
  assert.equal(ldrTarget?.id, 'lux_bar');

  const widgets = [lcd, bar, ntc, ldr, joy];
  const first = buildAllVirtualSensorHandlers(widgets, []);
  const second = buildAllVirtualSensorHandlers(widgets, first);
  assert.equal(first.length, 4); // ntc(read) + ldr(read) + joy(move, press)
  assert.equal(second.length, first.length);
});

test('simulateVirtualSensorStep cycles deterministically through sample values with valid VM run', () => {
  const lcd: QtCanvasWidget = {
    id: 'lcd_main',
    qtClass: 'QLCDNumber',
    label: 'Dist',
    x: 4,
    y: 4,
    w: 110,
    h: 36,
    value: '0',
    color: 'sky',
    action: '',
  };
  const sr04 = createHardwareQtWidget('ultrasonic_hcsr04', [lcd], 'st7789_240');
  const s0 = simulateVirtualSensorStep(sr04, 'read', 0, [lcd, sr04]);
  const s1 = simulateVirtualSensorStep(sr04, 'read', 1, [lcd, sr04]);
  const s4 = simulateVirtualSensorStep(sr04, 'read', 4, [lcd, sr04]);

  assert.ok(s0 && s1 && s4);
  assert.deepEqual(s0.compiled.errors, []);
  assert.notEqual(s0.nextValue, s1.nextValue);
  assert.equal(s0.nextValue, s4.nextValue); // wraps cleanly
  assert.equal(s0.targetWidgetUpdates[0]?.targetWidgetId, 'lcd_main');
  assert.equal(s0.targetWidgetUpdates[0]?.value, s0.nextValue);
});

test('generateVirtualHandlersHeader emits zero-moc C++17 without Q_OBJECT or slots:', () => {
  const servo = createHardwareQtWidget('servo_sg90', [], 'st7789_240');
  const joy = createHardwareQtWidget('joystick', [servo], 'st7789_240');
  const hdr = generateVirtualHandlersHeader([servo, joy], 'BenchTest');
  assert.match(hdr, /cqnl::virtual_hw/);
  assert.match(hdr, /VIRTUAL_CONN_COUNT = 3u/); // servo(move) + joy(move, press)
  assert.doesNotMatch(hdr, /Q_OBJECT/);
  assert.doesNotMatch(hdr, /\bslots:/);
});
