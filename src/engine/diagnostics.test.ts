import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSource, findMatchingParen, tokenizeCodeLine } from './diagnostics';

test('tokenizeCodeLine classifies Lisp, ASM, and C++ tokens accurately', () => {
  const lispToks = tokenizeCodeLine('(define HWA (. asm (. Qt<T> (. lisp ()))))', 'lisp');
  assert.ok(lispToks.some((t) => t.kind === 'keyword' && t.text === 'define'));
  assert.ok(lispToks.some((t) => t.kind === 'keyword' && t.text === 'HWA'));
  assert.ok(lispToks.some((t) => t.kind === 'type' && t.text === 'Qt<T>'));

  const asmToks = tokenizeCodeLine('loop: LOADI R0, 42 ; init', 'asm');
  assert.ok(asmToks.some((t) => t.kind === 'label' && t.text.startsWith('loop:')));
  assert.ok(asmToks.some((t) => t.kind === 'keyword' && t.text === 'LOADI'));
  assert.ok(asmToks.some((t) => t.kind === 'type' && t.text === 'R0'));
  assert.ok(asmToks.some((t) => t.kind === 'number' && t.text === '42'));
  assert.ok(asmToks.some((t) => t.kind === 'comment'));

  const cppToks = tokenizeCodeLine('struct QDialT : WidgetBase {};', 'cpp');
  assert.ok(cppToks.some((t) => t.kind === 'keyword' && t.text === 'struct'));
  assert.ok(cppToks.some((t) => t.kind === 'type' && t.text === 'QDialT'));
});

test('analyzeSource detects unclosed parens, unexpected parens, and unterminated strings in Lisp', () => {
  const unclosed = analyzeSource('(emit (+ 1 2)', 'lisp');
  assert.equal(unclosed.isValid, false);
  assert.ok(unclosed.errorCount >= 1);
  assert.match(unclosed.diagnostics[0].message, /Unclosed/i);

  const extra = analyzeSource('(emit 42))', 'lisp');
  assert.equal(extra.isValid, false);
  assert.match(extra.diagnostics[0].message, /Unexpected closing/i);

  const badStr = analyzeSource('(emit "hello)', 'lisp');
  assert.equal(badStr.isValid, false);
  assert.ok(badStr.diagnostics.some((d) => /Unterminated string/i.test(d.message)));
});

test('analyzeSource reports warnings for division by zero and bad arity without false positives on ()', () => {
  const cleanUnit = analyzeSource('(define x ())\n(emit (+ 20 22))', 'lisp');
  assert.equal(cleanUnit.isValid, true);
  assert.equal(cleanUnit.warningCount, 0);

  const divZero = analyzeSource('(emit (/ 10 0))', 'lisp');
  assert.ok(divZero.warningCount >= 1);
  assert.ok(divZero.diagnostics.some((d) => /division by zero/i.test(d.message)));

  const badArity = analyzeSource('(emit (car 1 2))', 'lisp');
  assert.ok(badArity.diagnostics.some((d) => /expects 1 argument/i.test(d.message)));
});

test('analyzeSource validates ASM opcodes, duplicate labels, and undefined jump targets', () => {
  const badAsm = 'start:\nLOADI R0, 1\nstart:\nBOGUS R0\nJMP missing_lbl\nHALT';
  const res = analyzeSource(badAsm, 'asm');
  assert.equal(res.isValid, false);
  assert.ok(res.diagnostics.some((d) => /Duplicate label/i.test(d.message)));
  assert.ok(res.diagnostics.some((d) => /Unknown opcode/i.test(d.message)));
  assert.ok(res.diagnostics.some((d) => /Undefined jump\/call label/i.test(d.message)));

  const goodAsm = 'start:\nLOADI R0, 42\nPRINT R0\nHALT';
  const goodRes = analyzeSource(goodAsm, 'asm');
  assert.equal(goodRes.isValid, true);
  assert.equal(goodRes.errorCount, 0);
});

test('findMatchingParen returns the matching pair at cursor', () => {
  const src = '(+ 1 (* 2 3))';
  const res = analyzeSource(src, 'lisp');
  assert.equal(res.parenPairs.length, 2);
  const outer = findMatchingParen(res.parenPairs, 0);
  assert.ok(outer);
  assert.equal(outer.openIndex, 0);
  assert.equal(outer.closeIndex, src.length - 1);
});

