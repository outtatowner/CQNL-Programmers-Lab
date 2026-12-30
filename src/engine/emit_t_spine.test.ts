import { describe, expect, it } from 'vitest';
import {
  parseEmitHead,
  compileTypedEmitToAsm,
  compileEmitSpineLisp,
  projectSpine,
  lowerWidgetsToEmitSpine,
  parsePrintKindTag,
} from './emit_t_spine';

describe('emit T spine', () => {
  it('parses emit-int', () => {
    const f = parseEmitHead('emit-int', ['4']);
    expect(f?.kind).toBe('tagged');
    if (f?.kind === 'tagged') expect(f.t).toBe('int');
  });

  it('parses (emit :ratio 50)', () => {
    const f = parseEmitHead('emit', [':ratio', '50']);
    expect(f?.kind).toBe('tagged');
    if (f?.kind === 'tagged') expect(f.t).toBe('ratio');
  });

  it('PRINT line carries T tag', () => {
    const lines = compileTypedEmitToAsm({
      kind: 'tagged',
      t: 'event',
      valueExpr: '1',
    });
    expect(lines.some((l) => l.includes('PRINT') && l.includes('T=event'))).toBe(
      true
    );
  });

  it('parsePrintKindTag', () => {
    expect(parsePrintKindTag('PRINT R0 ; T=q16')).toBe('q16');
  });

  it('compileEmitSpineLisp', () => {
    const r = compileEmitSpineLisp('(emit-int 4)\n(emit-bool 1)');
    expect(r.tags).toEqual(['int', 'bool']);
    expect(r.asmLines.join('\n')).toMatch(/T=int/);
    expect(r.asmLines.join('\n')).toMatch(/T=bool/);
  });

  it('projectSpine QDial', () => {
    const p = projectSpine('QDial', '4');
    expect(p.t).toBe('ratio');
    expect(p.lispEmit).toContain('emit-ratio');
    expect(p.asmLines.some((l) => l.includes('T=ratio'))).toBe(true);
  });

  it('lowerWidgetsToEmitSpine joint program', () => {
    const { lisp, asm, projections } = lowerWidgetsToEmitSpine([
      { qtClass: 'QDial', value: '4', id: 'dial_1' },
      { qtClass: 'QPushButton', value: '1', id: 'place_1' },
      { qtClass: 'QLCDNumber', value: '4', id: 'cell_1' },
    ]);
    expect(projections.map((p) => p.t)).toEqual(['ratio', 'event', 'int']);
    expect(lisp).toMatch(/emit-ratio/);
    expect(asm).toMatch(/T=event/);
  });
});
