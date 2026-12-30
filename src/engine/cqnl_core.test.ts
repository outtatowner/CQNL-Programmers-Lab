import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QCNL10_SANCTUARY,
  QCNL10_UNITY,
  buildAndRunQco,
  gammaStepBudget,
  parseQ16Strict,
  q16MulAsr,
  simulateBaremetalOsmosis,
} from './cqnl_core';

test('q16MulAsr matches Part A oracle freeze vectors (ASR, not trunc)', () => {
  assert.equal(q16MulAsr(-1, 1), -1);
  assert.equal(q16MulAsr(-65535, 1), -1);
  assert.equal(q16MulAsr(0x00002000, 0x00002000), 0x00000400);
  assert.equal(q16MulAsr(0x00008000, QCNL10_UNITY), 0x00008000);
});

test('parseQ16Strict enforces [1, 65535] and rejects unity/zero/negative/hex', () => {
  const half = parseQ16Strict('0.5');
  assert.equal(half.ok, true);
  if (half.ok) assert.equal(half.valueQ16, 0x8000);

  const exactEighth = parseQ16Strict('0.125');
  assert.equal(exactEighth.ok, true);
  if (exactEighth.ok) assert.equal(exactEighth.valueQ16, 0x2000);

  assert.equal(parseQ16Strict('0.999999').ok, false);
  assert.equal(parseQ16Strict('1.0').ok, false);
  assert.equal(parseQ16Strict('0').ok, false);
  assert.equal(parseQ16Strict('-0.5').ok, false);
  assert.equal(parseQ16Strict('0x8000').ok, false);
  assert.equal(parseQ16Strict('nan').ok, false);
});

test('buildAndRunQco reproduces golden damp.qcnl (3 steps: 0.5→0.125, 0.25→0.015625)', () => {
  const res = buildAndRunQco('0.5, 0.25', 3, 'LYAP');
  assert.equal(res.admitted, true);
  assert.equal(res.registers[0], 0x00002000); // 0.125
  assert.equal(res.registers[1], 0x00000400); // 0.015625
  assert.equal(res.energyQ16, QCNL10_UNITY - 6 * 0x0100);
  // Check LE magic bytes "QNL1" = 51 4E 4C 31
  assert.equal(res.wireBytes[0], 0x51);
  assert.equal(res.wireBytes[1], 0x4e);
  assert.equal(res.wireBytes[2], 0x4c);
  assert.equal(res.wireBytes[3], 0x31);
  assert.equal(res.halted, true);

  // BAN3 mode clamps state & energy to ±0x7000
  const b = buildAndRunQco('0.5, 0.25', 1, 'BAN3');
  assert.equal(b.admitted, true);
  assert.ok(Math.abs(b.energyQ16) <= QCNL10_SANCTUARY);

  // Reject non-contractive scale
  const bad = buildAndRunQco('0.5, 1.0', 3, 'LYAP');
  assert.equal(bad.admitted, false);
});

test('gammaStepBudget and bare-metal osmosis HAL match CQNL specs', () => {
  assert.equal(gammaStepBudget(0x00010000), 4);
  assert.equal(gammaStepBudget(0x0000c000), 4);
  assert.equal(gammaStepBudget(0x00008000), 2);
  assert.equal(gammaStepBudget(0x00004000), 2);
  assert.equal(gammaStepBudget(0x00002000), 1);
  assert.equal(gammaStepBudget(0), 0);

  const mid = simulateBaremetalOsmosis(2048);
  assert.equal(mid.banachViolation, false);
  assert.ok(mid.dampedQ16 < QCNL10_UNITY);
  assert.ok(mid.pwmDuty > 0 && mid.pwmDuty <= 1000);

  const spike = simulateBaremetalOsmosis(4095);
  assert.equal(spike.banachViolation, true);
  assert.equal(spike.dampedQ16, QCNL10_SANCTUARY);
});


