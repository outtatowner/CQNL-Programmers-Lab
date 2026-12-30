import test from 'node:test';
import assert from 'node:assert/strict';
import { LAB_LESSONS, buildUniversalPair, checkLesson } from './lab';

test('every 4dOS/CQNL lab lesson fails starter code and passes reference solution cleanly', () => {
  assert.equal(LAB_LESSONS.length, 10);
  for (const lesson of LAB_LESSONS) {
    assert.ok(lesson.sourceRef.length > 0, `Lesson ${lesson.id} missing sourceRef`);
    const solved = checkLesson(lesson, lesson.solutionCode);
    assert.equal(solved.passed, true, `Lesson ${lesson.id} solution failed: ${solved.message}`);
    assert.equal(solved.errors.length, 0, `Lesson ${lesson.id} solution had errors`);

    const starter = checkLesson(lesson, lesson.starterCode);
    assert.equal(starter.passed, false, `Lesson ${lesson.id} starter should not auto-pass`);
  }

  // Anti-cheat check for Lesson 07 (quadbit involution must actually invert 2 → 1 → 2)
  const invLesson = LAB_LESSONS.find((l) => l.id === 'quadbit-involution-taut');
  assert.ok(invLesson);
  const fake = checkLesson(
    invLesson,
    '(define (qb-inv q) q)\n(emit (qb-inv 2))\n(emit (qb-inv (qb-inv 2)))\n(emit (= 1 1))'
  );
  assert.equal(fake.passed, false);

  // Explicit check for Lesson 09: HWA := (. asm (. Qt<T> (. lisp ())))
  const hwaLesson = LAB_LESSONS.find((l) => l.id === 'hwa-asm-qt-lisp');
  assert.ok(hwaLesson);
  const hwaRes = checkLesson(hwaLesson, hwaLesson.solutionCode);
  assert.equal(hwaRes.passed, true);
  assert.deepEqual(hwaRes.output, ['(asm Qt<T> lisp)', 'Qt<T>', '(lisp)']);
  assert.equal(hwaRes.heapCells, 3);
});

test('buildUniversalPair constructs valid (. lisp ()) and (. asm ()) for any ()', () => {
  const cases: Array<{ input: string; expectedAsm: string }> = [
    { input: '()', expectedAsm: '(asm ())' },
    { input: '42', expectedAsm: '(asm 42)' },
    { input: '(+ 20 22)', expectedAsm: '(asm 42)' },
    { input: 'klein', expectedAsm: '(asm klein)' },
    { input: '(1 2 3)', expectedAsm: '(asm (1 2 3))' },
  ];

  for (const c of cases) {
    const res = buildUniversalPair(c.input);
    assert.equal(res.errors.length, 0, `Unexpected error for ${c.input}: ${res.errors[0]?.message}`);
    assert.equal(res.output[0], c.expectedAsm, `Mismatch for ${c.input}`);
    assert.ok(res.asmCode.includes('CONS'), `Expected CONS instruction for ${c.input}`);
    assert.ok(res.heapCells >= 2, `Expected at least 2 heap cons cells for ${c.input}`);
  }

  // Plain multi-word text safely wraps as a string literal without crashing
  const prose = buildUniversalPair('hello world');
  assert.equal(prose.errors.length, 0);
  assert.equal(prose.output[0], '(asm "hello world")');
});


