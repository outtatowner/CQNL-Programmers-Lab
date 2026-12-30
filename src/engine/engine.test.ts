import test from 'node:test';
import assert from 'node:assert/strict';
import { compileLispToAsm, formatValue, parseLisp } from './lisp';
import { assemble, createInitialVMState, runVM, stepBackVM, stepVM, HEAP_BASE } from './vm';
import { EXAMPLES } from './examples';

function execLisp(code: string) {
  const compiled = compileLispToAsm(code);
  assert.equal(compiled.errors.length, 0, `Compile errors: ${compiled.errors.map((e) => e.message).join('; ')}`);
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0, `Assemble errors: ${program.errors.map((e) => e.message).join('; ')}`);
  const final = runVM(createInitialVMState(), program);
  assert.equal(final.error, null, `Runtime error: ${final.error?.message}`);
  return { compiled, program, final };
}

test('parses nested S-expressions, quotes, dotted pairs, and comments', () => {
  const res = parseLisp(`; header\n(cons 'a '(1 . 2))`);
  assert.equal(res.errors.length, 0);
  assert.equal(res.forms.length, 1);
  assert.equal(res.forms[0].kind, 'list');
});

test('reports clear error on unclosed parenthesis', () => {
  const res = parseLisp('(+ 1 2');
  assert.equal(res.errors.length, 1);
  assert.equal(res.errors[0].phase, 'read');
  assert.match(res.errors[0].message, /Unclosed parenthesis/);
});

test('executes Identity · Be <> := (. asm (.lisp ()))', () => {
  const ex = EXAMPLES.find((e) => e.id === 'identity')!;
  const { final } = execLisp(ex.code);
  assert.deepEqual(final.output, ['(asm lisp)', 'asm', '(lisp)']);
  assert.equal(final.heap.length, 2);
  assert.equal(final.heap[0].addr, HEAP_BASE);
  assert.equal(final.globals['<>']?.kind, 'pair');
  assert.equal(final.flags.halted, true);
});

test('executes all built-in Lisp examples accurately', () => {
  const fact = EXAMPLES.find((e) => e.id === 'factorial')!;
  assert.deepEqual(execLisp(fact.code).final.output, ['720']);

  const fib = EXAMPLES.find((e) => e.id === 'fibonacci')!;
  assert.deepEqual(execLisp(fib.code).final.output, ['21']);

  const spine = EXAMPLES.find((e) => e.id === 'cons-spine')!;
  const spineRun = execLisp(spine.code).final;
  assert.deepEqual(spineRun.output, ['(1 2 3 4)', '1', '3']);
  assert.equal(spineRun.heap.length, 4);

  const mapD = EXAMPLES.find((e) => e.id === 'map-double')!;
  assert.deepEqual(execLisp(mapD.code).final.output, ['(4 8 16 32)']);
});

test('executes raw assembly sum loop (1..10 = 55)', () => {
  const raw = EXAMPLES.find((e) => e.id === 'raw-asm-sum')!;
  const program = assemble(raw.code);
  assert.equal(program.errors.length, 0);
  const final = runVM(createInitialVMState(), program);
  assert.equal(final.error, null);
  assert.deepEqual(final.output, ['55']);
  assert.equal(final.registers.R0, 55);
  assert.equal(final.flags.halted, true);
});

test('supports single-step execution, step-back reversal, and breakpoints', () => {
  const compiled = compileLispToAsm('(emit (+ 10 32))');
  const program = assemble(compiled.asm, compiled.lineMap);
  const s0 = createInitialVMState();
  const s1 = stepVM(s0, program);
  assert.equal(s1.registers.IP, 1);
  assert.equal(s1.registers.R0, 10);
  assert.ok(s1.changedRegs.includes('R0'));

  const back = stepBackVM(s1);
  assert.equal(back.registers.IP, 0);
  assert.equal(back.cycles, 0);

  const bp = new Set([2]);
  const paused = runVM(s0, program, 100, bp);
  assert.equal(paused.flags.halted, false);
  assert.equal(paused.registers.IP, 2);
});

test('traps division by zero and unknown assembly labels cleanly', () => {
  const compiled = compileLispToAsm('(/ 10 0)');
  const program = assemble(compiled.asm, compiled.lineMap);
  const final = runVM(createInitialVMState(), program);
  assert.ok(final.error);
  assert.match(final.error.message, /Division by zero/);

  const badAsm = assemble('JMP missing_label');
  assert.equal(badAsm.errors.length, 1);
  assert.match(badAsm.errors[0].message, /Unknown label/);
});

test('formats dotted pairs and lists correctly', () => {
  const { final } = execLisp('(emit (cons 1 2))');
  assert.deepEqual(final.output, ['(1 . 2)']);
  assert.equal(formatValue(final.regValues.R0, final.heap), '(1 . 2)');
});

test('supports let expressions and arithmetic comparisons', () => {
  const { final } = execLisp('(emit (let ((x 6) (y 7)) (* x y)))');
  assert.deepEqual(final.output, ['42']);
});


