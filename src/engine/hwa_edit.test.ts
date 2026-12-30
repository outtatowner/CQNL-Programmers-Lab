import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HWA_STAGE_ORDER,
  clampNibble,
  computeHwaCascade,
  describeQuadbit,
  emitQuadbitLispSeed,
  parseQuadbitHex,
  toggleQuadbitBit,
} from './hwa_edit.ts';
import { createDiskFromDataset } from './datastore_6nf.ts';
import { DEFAULT_ESP32_CONFIG } from './esp32s3.ts';
import { createHardwareQtWidget } from './cqnl_native.ts';

test('HWA stage order matches 5d -> 4d -> 3d -> 2d -> 1d -> quadbit', () => {
  assert.deepEqual(HWA_STAGE_ORDER, ['5d', '4d', '3d', '2d', '1d', 'quadbit']);
});

test('describeQuadbit handles empty unit () and active nibble with BAN3 clamp', () => {
  const unit = describeQuadbit(0xf, true, true);
  assert.equal(unit.isUnitEmpty, true);
  assert.equal(unit.nibble, 0);
  assert.equal(unit.hexLabel, '()');
  assert.equal(unit.binLabel, '()');
  assert.equal(unit.q16Value, 0);
  assert.equal(unit.kleene, 0);

  const clamped = describeQuadbit(0xf, false, true);
  assert.equal(clamped.isUnitEmpty, false);
  assert.equal(clamped.nibble, 15);
  assert.equal(clamped.hexLabel, '0xF');
  assert.equal(clamped.binLabel, '1111');
  assert.equal(clamped.q16Value, 0x00007000);
  assert.equal(clamped.kleene, 2); // high bit set -> U

  const raw = describeQuadbit(0xf, false, false);
  assert.equal(raw.q16Value, 0x0000ffff);

  const mid = describeQuadbit(0x5, false, true);
  assert.deepEqual(mid.bits, [0, 1, 0, 1]);
  assert.equal(mid.kleene, 1);
});

test('toggleQuadbitBit, clampNibble, and parseQuadbitHex are deterministic', () => {
  assert.equal(clampNibble(-3), 0);
  assert.equal(clampNibble(42), 15);
  assert.equal(clampNibble(Number.NaN), 0);

  assert.equal(toggleQuadbitBit(0b0000, 0), 0b1000);
  assert.equal(toggleQuadbitBit(0b1010, 2), 0b1000);
  assert.equal(toggleQuadbitBit(0b1000, 3), 0b1001);

  assert.deepEqual(parseQuadbitHex('()'), { ok: true, nibble: 0, isUnitEmpty: true });
  assert.deepEqual(parseQuadbitHex('0xA'), { ok: true, nibble: 10, isUnitEmpty: false });
  assert.deepEqual(parseQuadbitHex('7'), { ok: true, nibble: 7, isUnitEmpty: false });
  assert.deepEqual(parseQuadbitHex('zz'), { ok: false });
});

test('computeHwaCascade models empty app cleanly and detects live edits & unsafe pins', () => {
  const emptyModel = computeHwaCascade({
    appName: 'Empty () App',
    ideaPrompt: '',
    config: { ...DEFAULT_ESP32_CONFIG, pins: { ...DEFAULT_ESP32_CONFIG.pins } },
    widgets: [],
    handlers: [],
    lispCode: '(emit 0)',
    asmLines: ['LOADI R0, 0', 'HALT'],
    cycles: 2,
    heapCells: 0,
    vmOutput: ['0'],
    disk: createDiskFromDataset('empty'),
    fsmStateId: 'BOOT',
    checksumHex: '0x00000001',
    quadbitNibble: 0,
    isUnitEmpty: true,
    ban3Clamped: true,
    cycleDepth: 0,
  });

  assert.equal(emptyModel.isEmptyApp, true);
  assert.equal(emptyModel.stages.length, 6);
  assert.equal(emptyModel.unsafePinWidgetIds.length, 0);
  assert.equal(emptyModel.quadbit.hexLabel, '()');

  const ntc = createHardwareQtWidget('thermistor_ntc', [], DEFAULT_ESP32_CONFIG.profile);
  const badHw = { ...ntc, pins: [26] }; // GPIO26 reserved for flash/PSRAM on ESP32-S3

  const populatedModel = computeHwaCascade({
    appName: 'Thermal Probe',
    ideaPrompt: 'read NTC thermistor',
    config: { ...DEFAULT_ESP32_CONFIG, pins: { ...DEFAULT_ESP32_CONFIG.pins } },
    widgets: [badHw],
    handlers: [],
    lispCode: emitQuadbitLispSeed(describeQuadbit(0x7, false, true), 'Thermal Probe'),
    asmLines: ['LOADI R0, 7', 'PRINT R0', 'HALT'],
    cycles: 3,
    heapCells: 1,
    vmOutput: ['7'],
    disk: createDiskFromDataset('empty'),
    fsmStateId: 'SENSE',
    checksumHex: '0x00ABCDEF',
    quadbitNibble: 0x7,
    isUnitEmpty: false,
    ban3Clamped: true,
    cycleDepth: 1,
  });

  assert.equal(populatedModel.isEmptyApp, false);
  assert.equal(populatedModel.hardwareWidgets.length, 1);
  assert.deepEqual(populatedModel.unsafePinWidgetIds, [badHw.id]);
  assert.equal(populatedModel.stages.find((s) => s.id === '3d')?.hasWarning, true);
  assert.notEqual(populatedModel.cascadeSealHex, emptyModel.cascadeSealHex);
});
