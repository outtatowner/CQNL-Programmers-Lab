import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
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
    assert.equal(f?.kind, 'tagged');
    if (f?.kind === 'tagged') assert.equal(f.t, 'int');
  });

  it('parses (emit :ratio 50)', () => {
    const f = parseEmitHead('emit', [':ratio', '50']);
    assert.equal(f?.kind, 'tagged');
    if (f?.kind === 'tagged') assert.equal(f.t, 'ratio');
  });

  it('PRINT line carries T tag', () => {
    const lines = compileTypedEmitToAsm({
      kind: 'tagged',
      t: 'event',
      valueExpr: '1',
    });
    assert.equal(
      lines.some((l) => l.includes('PRINT') && l.includes('T=event')),
      true
    );
  });

  it('parsePrintKindTag', () => {
    assert.equal(parsePrintKindTag('PRINT R0 ; T=q16'), 'q16');
  });

  it('compileEmitSpineLisp', () => {
    const r = compileEmitSpineLisp('(emit-int 4)\n(emit-bool 1)');
    assert.deepEqual(r.tags, ['int', 'bool']);
    assert.match(r.asmLines.join('\n'), /T=int/);
    assert.match(r.asmLines.join('\n'), /T=bool/);
  });

  it('projectSpine QDial', () => {
    const p = projectSpine('QDial', '4');
    assert.equal(p.t, 'ratio');
    assert.ok(p.lispEmit.includes('emit-ratio'));
    assert.equal(p.asmLines.some((l) => l.includes('T=ratio')), true);
  });

  it('lowerWidgetsToEmitSpine joint program', () => {
    const { lisp, asm, projections } = lowerWidgetsToEmitSpine([
      { qtClass: 'QDial', value: '4', id: 'dial_1' },
      { qtClass: 'QPushButton', value: '1', id: 'place_1' },
      { qtClass: 'QLCDNumber', value: '4', id: 'cell_1' },
    ]);
    assert.deepEqual(projections.map((p) => p.t), ['ratio', 'event', 'int']);
    assert.match(lisp, /emit-ratio/);
    assert.match(asm, /T=event/);
  });
});
