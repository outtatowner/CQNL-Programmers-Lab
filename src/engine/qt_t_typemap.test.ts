import { describe, expect, it } from 'vitest';
import {
  qtClassToT,
  projectWidgetValueToNf6,
  tValueToQuadbit,
  qtWidgetTypeChain,
} from './qt_t_typemap';
import { QUADBIT_PLUS_T, QUADBIT_ZERO_F } from './hwa_cons';

describe('Qt<T> typemap', () => {
  it('QDial is ratio', () => {
    expect(qtClassToT('QDial')).toBe('ratio');
  });

  it('QPushButton is event', () => {
    expect(qtClassToT('QPushButton')).toBe('event');
  });

  it('QLCDNumber projects int to nf6', () => {
    const p = projectWidgetValueToNf6('QLCDNumber', '4');
    expect(p?.valueType).toBe('int');
    expect(p?.value).toBe('4');
  });

  it('bool false → ZERO_F', () => {
    expect(tValueToQuadbit('bool', 'false')).toBe(QUADBIT_ZERO_F);
  });

  it('bool true → PLUS_T', () => {
    expect(tValueToQuadbit('bool', 'true')).toBe(QUADBIT_PLUS_T);
  });

  it('chain QDial', () => {
    const c = qtWidgetTypeChain('QDial', '50');
    expect(c.t).toBe('ratio');
    expect(c.nf6?.valueType).toBe('int');
  });
});
