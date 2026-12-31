import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  qtClassToT,
  projectWidgetValueToNf6,
  tValueToQuadbit,
  qtWidgetTypeChain,
} from './qt_t_typemap';
import { QUADBIT_PLUS_T, QUADBIT_ZERO_F } from './hwa_cons';

describe('Qt<T> typemap', () => {
  it('QDial is ratio', () => {
    assert.equal(qtClassToT('QDial'), 'ratio');
  });

  it('QPushButton is event', () => {
    assert.equal(qtClassToT('QPushButton'), 'event');
  });

  it('QLCDNumber projects int to nf6', () => {
    const p = projectWidgetValueToNf6('QLCDNumber', '4');
    assert.equal(p?.valueType, 'int');
    assert.equal(p?.value, '4');
  });

  it('bool false → ZERO_F', () => {
    assert.equal(tValueToQuadbit('bool', 'false'), QUADBIT_ZERO_F);
  });

  it('bool true → PLUS_T', () => {
    assert.equal(tValueToQuadbit('bool', 'true'), QUADBIT_PLUS_T);
  });

  it('chain QDial', () => {
    const c = qtWidgetTypeChain('QDial', '50');
    assert.equal(c.t, 'ratio');
    assert.equal(c.nf6?.valueType, 'int');
  });
});
