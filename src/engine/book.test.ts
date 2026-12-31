import assert from 'node:assert/strict';
import test from 'node:test';
import { BOOK_CHAPTERS, BOOK_PARTS, getBookChaptersByPart, isBookChapterRead } from './book';
import { ESP32_GUIDE_LABS, ESP32_QUICK_REF_ROWS, ESP32_SYLLABUS_ROWS } from './esp32_guide';
import { executeLabCode } from './lab';

test('unified Book organizes 22 chapters cleanly across 5 congruent Parts', () => {
  assert.equal(BOOK_PARTS.length, 5);
  assert.equal(BOOK_CHAPTERS.length, 22);

  const ids = new Set<string>();
  for (const ch of BOOK_CHAPTERS) {
    assert.ok(!ids.has(ch.id), `Duplicate chapter id: ${ch.id}`);
    ids.add(ch.id);
    assert.ok(BOOK_PARTS.some((p) => p.id === ch.partId), `Unknown partId for ${ch.id}`);
    assert.ok(ch.sections.length >= 2, `Expected >=2 sections for ${ch.id}`);
    assert.ok(ch.keyTakeaways.length >= 2, `Expected >=2 keyTakeaways for ${ch.id}`);
  }

  for (const part of BOOK_PARTS) {
    assert.ok(getBookChaptersByPart(part.id).length >= 3, `Part ${part.id} should have >=3 chapters`);
  }

  const part5 = getBookChaptersByPart('part-5');
  assert.equal(part5.length, 6);
  for (const ch of part5) {
    assert.ok(
      ch.walkthroughSteps && ch.walkthroughSteps.length >= 4,
      `Expected >=4 Studio 5D walkthrough steps for ${ch.id}`
    );
  }
});

test('every Book chapter runnable example compiles and matches expectedOutput on VM', () => {
  for (const ch of BOOK_CHAPTERS) {
    const res = executeLabCode(ch.example.code, ch.example.mode);
    assert.deepEqual(
      res.errors,
      [],
      `Book chapter ${ch.id} failed compile/run: ${res.errors.map((e) => e.message).join('; ')}`
    );
    assert.deepEqual(
      res.output,
      ch.example.expectedOutput,
      `Book chapter ${ch.id} output mismatch`
    );
  }
});

test('isBookChapterRead respects legacy textbook and calc_textbook IDs', () => {
  const ch1 = BOOK_CHAPTERS[0];
  assert.equal(isBookChapterRead(ch1, ['ch01-empty-stas']), true);
  assert.equal(isBookChapterRead(ch1, [ch1.id]), true);
  assert.equal(isBookChapterRead(ch1, ['unrelated']), false);
});

test('ESP32 IDE Teaching Guide labs all have valid VM verification snippets and syllabus links', () => {
  assert.equal(ESP32_GUIDE_LABS.length, 8);
  assert.equal(ESP32_SYLLABUS_ROWS.length, 8);
  assert.ok(ESP32_QUICK_REF_ROWS.length >= 8);

  const chapterIds = new Set(BOOK_CHAPTERS.map((c) => c.id));
  const labIds = new Set(ESP32_GUIDE_LABS.map((l) => l.id));

  for (const lab of ESP32_GUIDE_LABS) {
    assert.ok(chapterIds.has(lab.bookChapterId), `Missing book chapter for ${lab.id}`);
    assert.ok(lab.steps.length >= 3, `Expected >=3 steps in ${lab.id}`);
    const res = executeLabCode(lab.verifyExample.code, lab.verifyExample.mode);
    assert.deepEqual(res.errors, [], `Guide lab ${lab.id} failed VM run`);
    assert.deepEqual(res.output, lab.verifyExample.expectedOutput, `Guide lab ${lab.id} output mismatch`);
  }

  for (const row of ESP32_SYLLABUS_ROWS) {
    assert.ok(labIds.has(row.labId), `Syllabus references unknown lab ${row.labId}`);
  }
});
