/**
 * Minimal tests for the co-author surface.
 * Run with: npx tsx --test src/engine/coauthor.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyCoAuthorState,
  openHole,
  fillHole,
  sealHole,
  emitQualia,
  siObserve,
  humanAnswerQualia,
  setMachineFocus,
  recomputeCongruence,
  formatCongruence,
  coAuthorToLispForms,
  findHoleForms,
} from './coauthor';

describe('coauthor holes', () => {
  it('opens, fills, and seals a hole with joint authorship', () => {
    let s = createEmptyCoAuthorState();
    s = openHole(s, 'cell-select', 'continuous dial', 'human');
    assert.equal(s.holes.length, 1);
    assert.equal(s.holes[0].status, 'open');
    assert.equal(s.holes[0].openedBy, 'human');

    const id = s.holes[0].id;
    s = fillHole(s, id, '(define cell (smoothstep pot))', 'si');
    assert.equal(s.holes[0].status, 'provisional');
    assert.equal(s.holes[0].filledBy, 'si');

    s = sealHole(s, id, 'human');
    assert.equal(s.holes[0].status, 'sealed');
    assert.equal(s.congruence.sealedHoles, 1);
    assert.equal(s.congruence.jointSealedRegions, 1);
    assert.ok(s.congruence.score > 0);
  });
});

describe('coauthor qualia', () => {
  it('lets si emit and human answer', () => {
    let s = createEmptyCoAuthorState();
    s = siObserve(s, '(fb1 . cell-4)', 'centre cell selected', 0.65, 'visual');
    assert.equal(s.qualia.length, 1);
    assert.equal(s.qualia[0].author, 'si');

    s = humanAnswerQualia(s, 'yes, that feels like the right focus', s.qualia[0].id);
    assert.equal(s.qualia.length, 2);
    assert.equal(s.qualia[1].author, 'human');
    assert.equal(s.qualia[1].responseTo, s.qualia[0].id);
  });
});

describe('coauthor presence + export', () => {
  it('tracks machine focus and exports lisp forms', () => {
    let s = createEmptyCoAuthorState();
    s = setMachineFocus(s, '(fb1 . board)', 'stabilize-join-snr');
    assert.equal(s.machineCursorLocus, '(fb1 . board)');
    assert.equal(s.machineIntent, 'stabilize-join-snr');

    s = openHole(s, 'join', 'need better snr threshold', 'si');
    const forms = coAuthorToLispForms(s);
    assert.ok(forms.some((f) => f.includes('hole')));
    assert.ok(formatCongruence(s.congruence).includes('congruence'));
  });
});

describe('findHoleForms', () => {
  it('detects hole and ? forms in source', () => {
    const src = `(define x 1)\n(hole :intent "need fusion")\n(? )\n(+ 1 2)`;
    const found = findHoleForms(src);
    assert.equal(found.length, 2);
    assert.equal(found[0].line, 2);
  });
});
