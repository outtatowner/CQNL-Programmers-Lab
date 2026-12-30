import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_CHALLENGES,
  estimateEsp32Budget,
  generateEsp32Bundle,
  runEsp32SerialCommand,
  validateEsp32Pins,
} from './esp32s3';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';

test('default ESP32-S3 ST7789 config has zero pin errors and fits comfortably with Strip DMA', () => {
  const issues = validateEsp32Pins(DEFAULT_ESP32_CONFIG);
  assert.equal(issues.filter((i) => i.severity === 'error').length, 0);

  const budget = estimateEsp32Budget(DEFAULT_ESP32_CONFIG);
  assert.equal(budget.usesStripDma, true);
  assert.ok(budget.displayBufferBytes < budget.fullFrameBytes);
  assert.ok(budget.sramPercent <= 20);
});

test('validateEsp32Pins catches USB, Flash, Octal PSRAM, duplicate, and strapping pin issues', () => {
  const bad = {
    ...DEFAULT_ESP32_CONFIG,
    psramOctal: true,
    pins: {
      ...DEFAULT_ESP32_CONFIG.pins,
      mosi: 19, // USB D-
      sclk: 26, // Flash
      cs: 35, // Octal PSRAM
      dc: 35, // Duplicate!
      rst: 0, // Strapping warning
    },
  };

  const issues = validateEsp32Pins(bad);
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  assert.ok(errors.length >= 4);
  assert.ok(warnings.some((w) => w.gpio === 0));
});

test('generateEsp32Bundle emits valid headless and SPI firmware bundles plus runnable Lisp test', () => {
  for (const profile of ['headless', 'st7789_240', 'ili9341_320', 'ssd1306_128'] as const) {
    const cfg = { ...DEFAULT_ESP32_CONFIG, profile };
    const bundle = generateEsp32Bundle(cfg);
    assert.ok(bundle.mainCpp.includes(`CQNL_HAS_SPI_DISPLAY ${profile === 'headless' ? 0 : 1}`));
    assert.ok(bundle.platformioIni.includes('esp32-s3-devkitc-1'));
    assert.ok(bundle.wiringTable.length > 0);

    const compiled = compileLispToAsm(bundle.lispTest);
    assert.equal(compiled.errors.length, 0, compiled.errors.map((e) => e.message).join('; '));
    const program = assemble(compiled.asm, compiled.lineMap);
    assert.equal(program.errors.length, 0);
    const vm = runVM(createInitialVMState(), program, 4000);
    assert.equal(vm.flags.halted, true);
    assert.equal(vm.error, null);
    assert.ok(vm.output.includes('8192'));
  }
});

test('ESP32-S3 serial damp command matches exact Part A golden oracle vectors', () => {
  const res = runEsp32SerialCommand('damp', 0);
  assert.deepEqual(res.dampSteps, [0x10000, 0x8000, 0x4000, 0x2000]);
  assert.ok(res.lines.some((l) => l.includes('0x00002000')));
});

test('all 5 ESP32-S3 challenges pass with their target configs', () => {
  assert.equal(ESP32_CHALLENGES.length, 5);
  assert.equal(ESP32_CHALLENGES[0].check({ ...DEFAULT_ESP32_CONFIG, profile: 'headless' }).passed, true);
  assert.equal(ESP32_CHALLENGES[1].check({ ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' }).passed, true);
  assert.equal(ESP32_CHALLENGES[2].check({ ...DEFAULT_ESP32_CONFIG, profile: 'ili9341_320', stripDma: true }).passed, true);
  assert.equal(ESP32_CHALLENGES[3].check({ ...DEFAULT_ESP32_CONFIG, profile: 'ssd1306_128' }).passed, true);
  assert.equal(ESP32_CHALLENGES[4].check({ ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240', spiMhz: 80, stripDma: true }).passed, true);
});


