import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG, type Esp32DisplayProfile, getEsp32Profile } from './esp32s3';
import {
  CQNL_NATIVE_BINDINGS,
  computeCqnlNativeManifest,
  createHardwareQtWidget,
  generateCqnlNativeAsmStubs,
  generateCqnlNativeHeader,
  generateCqnlNativeLispBindings,
  parsePinList,
  validateWidgetPins,
} from './cqnl_native';
import { ESP32S3_RESERVED_PINS } from './freenove_kit';
import { QT_ELEMENT_CATALOG } from './qt_wysiwyg';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';

test('every CQNL_NATIVE_BINDINGS entry uses safe non-reserved ESP32-S3 GPIOs and valid Qt<T> class', () => {
  const validClasses = new Set(QT_ELEMENT_CATALOG.map((c) => c.qtClass));
  assert.ok(CQNL_NATIVE_BINDINGS.length >= 20);
  for (const b of CQNL_NATIVE_BINDINGS) {
    assert.ok(validClasses.has(b.qtClass), `${b.partId} maps to unknown Qt class ${b.qtClass}`);
    for (const p of b.defaultPins) {
      assert.equal(ESP32S3_RESERVED_PINS.has(p), false, `${b.partId} uses reserved pin GPIO ${p}`);
      assert.ok(p >= 0 && p <= 48, `${b.partId} pin out of range: ${p}`);
    }
    const audit = validateWidgetPins(b.defaultPins);
    assert.equal(audit.isSafe, true, `${b.partId} failed pin audit`);
  }
});

test('validateWidgetPins catches USB, Flash, PSRAM, and out-of-range GPIOs', () => {
  assert.deepEqual(parsePinList('14, 21, 47'), [14, 21, 47]);
  const bad = validateWidgetPins([14, 19, 26, 35, 99]);
  assert.equal(bad.isSafe, false);
  assert.deepEqual(bad.validPins, [14]);
  assert.deepEqual(bad.reservedConflicts, [19, 26, 35]);
  assert.deepEqual(bad.outOfRange, [99]);
});

test('createHardwareQtWidget clamps widgets inside every display profile', () => {
  const profiles: Esp32DisplayProfile[] = [
    'st7789_240',
    'ili9341_320',
    'ssd1306_128',
    'gc9a01_240',
    'sh8601_466',
  ];
  for (const profile of profiles) {
    const meta = getEsp32Profile(profile);
    for (const pid of [
      'ultrasonic_hcsr04',
      'lcd1602_i2c',
      'seg7_display',
      'servo_sg90',
      'st7789_240',
      'gc9a01_240',
      'wifi_client',
    ]) {
      const w = createHardwareQtWidget(pid, [], profile);
      assert.ok(w.x >= 0 && w.y >= 0);
      assert.ok(w.x + w.w <= meta.width, `${profile}/${pid} exceeded width`);
      assert.ok(w.y + w.h <= meta.height, `${profile}/${pid} exceeded height`);
      if (pid === 'wifi_client') {
        assert.deepEqual(w.pins, []);
      } else {
        assert.ok(w.pins && w.pins.length > 0, `${profile}/${pid} expected pins`);
      }
    }
  }
});

test('generateCqnlNativeHeader emits zero-moc C++17 native runtime with manifest seal', () => {
  const w1 = createHardwareQtWidget('ultrasonic_hcsr04', [], 'st7789_240');
  const w2 = createHardwareQtWidget('lcd1602_i2c', [w1], 'st7789_240');
  const w3 = createHardwareQtWidget('servo_sg90', [w1, w2], 'st7789_240');
  const widgets = [w1, w2, w3];

  const manifest = computeCqnlNativeManifest('Sonar Lab', widgets, DEFAULT_ESP32_CONFIG);
  assert.equal(manifest.activeBindingCount, 3);
  assert.equal(manifest.reservedPinConflicts, 0);
  assert.match(manifest.sealHex, /^0x[0-9A-F]{8}$/);

  const hdr = generateCqnlNativeHeader('Sonar Lab', widgets, DEFAULT_ESP32_CONFIG);
  assert.ok(hdr.includes('cqnl::native'));
  assert.ok(hdr.includes('HcSr04Driver'));
  assert.ok(hdr.includes('Lcd1602I2cDriver'));
  assert.ok(hdr.includes('ServoSg90Driver'));
  assert.ok(hdr.includes('CQNL_ACTIVE_BINDINGS'));
  assert.ok(hdr.includes('cqnl_native_init'));
  assert.ok(!/\bslots\s*:/.test(hdr));
  assert.ok(!/\bQ_OBJECT\b/.test(hdr.replace(/Zero Q_OBJECT/g, '')));
});

test('generateCqnlNativeLispBindings compiles and executes cleanly on the VM', () => {
  const w1 = createHardwareQtWidget('ultrasonic_hcsr04', [], 'st7789_240');
  const w2 = createHardwareQtWidget('thermistor_ntc', [w1], 'st7789_240');
  const lisp = generateCqnlNativeLispBindings('Env Node', [w1, w2]);
  const compiled = compileLispToAsm(lisp);
  assert.equal(compiled.errors.length, 0, compiled.errors.map((e) => e.message).join('; '));
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0);
  const vm = runVM(createInitialVMState(), program, 4000);
  assert.equal(vm.flags.halted, true);
  assert.equal(vm.error, null);
  assert.deepEqual(vm.output, ['2', '2']);

  const asmStub = generateCqnlNativeAsmStubs([w1, w2]);
  assert.ok(asmStub.includes('HWA_US_PING'));
  assert.ok(asmStub.includes('HWA_ADC_NTC'));
});
