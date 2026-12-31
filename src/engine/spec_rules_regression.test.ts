import assert from 'node:assert/strict';
import test from 'node:test';
import { getCqnlStageSpec } from './cqnl_llm_spec.ts';
import { buildLiveLogicSummary } from './esp32_ide.ts';
import { DEFAULT_ESP32_CONFIG } from './esp32s3.ts';
import { generateDeploymentGuide } from './project_docs.ts';
import { applyLlmUmlCritique, synthesizeUmlDraftFromIdea } from './uml_spec_doc.ts';
import { compileUmlToScheme, materializeUmlToStudio5d } from './uml_to_scheme.ts';
import {
  aggregateUmlUserStories,
  applyEnrichedBundleToMaterialized,
  parseStoryIntoDatumFactumQualia,
  synthesizeFallbackFromStories,
  truncateWordSafe,
} from './uml_user_stories.ts';

test('truncateWordSafe cuts on word boundaries and drops unbalanced quotes', () => {
  const long = 'As a player, I want "Build a simple tic-tac-toe game" to feel responsive on screen';
  const cut = truncateWordSafe(long, 34);
  assert.ok(cut.length <= 34);
  assert.equal((cut.match(/"/g) ?? []).length % 2, 0, `Unbalanced quote in: ${cut}`);
  assert.doesNotMatch(cut, /\s$/);
  assert.doesNotMatch(cut, /\bsimp$/i);
});

test('parseStoryIntoDatumFactumQualia keeps datum/factum/qualia snippets word-safe with balanced quotes', () => {
  const parsed = parseStoryIntoDatumFactumQualia({
    id: 'us1',
    text: 'As a student, when I click Place X on the board cell dial, the game updates turn state and highlights the winning row smoothly so the board feels snappy.',
  });
  assert.ok(parsed.datum.length > 0);
  assert.ok(parsed.factum.length > 0);
  for (const d of parsed.datum) {
    assert.equal((d.match(/"/g) ?? []).length % 2, 0, `Unbalanced quote in datum: ${d}`);
  }
  for (const f of parsed.factum) {
    assert.equal((f.match(/"/g) ?? []).length % 2, 0, `Unbalanced quote in factum: ${f}`);
  }
});

test('tic-tac-toe UML draft and fallback synthesize real board-game models instead of SensorInput/rgb_led', () => {
  const model = synthesizeUmlDraftFromIdea('Build a simple tic-tac-toe game', DEFAULT_ESP32_CONFIG);
  const classNames = model.classes.map((c) => c.name);
  assert.ok(classNames.includes('BoardCellInput'), `Expected BoardCellInput, got: ${classNames.join(', ')}`);
  assert.ok(!classNames.includes('SensorInput'), 'Should not synthesize generic SensorInput for tic-tac-toe');

  const allTransitions = model.classes.flatMap((c) =>
    (c.states ?? []).map((s) => `${s.from}:${s.event}->${s.to}`)
  );
  assert.ok(
    allTransitions.some((s) => s.includes('PLAYER_X') && s.includes('PLAYER_O')),
    `Expected PLAYER_X/PLAYER_O game transitions, got: ${allTransitions.join(', ')}`
  );
  assert.ok(
    allTransitions.some((s) => s.includes('GAME_OVER')),
    `Expected GAME_OVER transition, got: ${allTransitions.join(', ')}`
  );

  const compiled = compileUmlToScheme(model, DEFAULT_ESP32_CONFIG);
  const base = materializeUmlToStudio5d(model, DEFAULT_ESP32_CONFIG);
  const agg = aggregateUmlUserStories(model.userStories ?? []);
  const fallback = synthesizeFallbackFromStories(model, base, agg, DEFAULT_ESP32_CONFIG);

  assert.equal(fallback.appName, model.name);
  assert.ok(fallback.widgets.some((w) => w.qtClass === 'QDial'), 'Expected QDial cell selector widget');
  assert.ok(fallback.widgets.every((w) => w.partId !== 'rgb_led'), 'Should not attach rgb_led to tic-tac-toe');

  const headerCount = (fallback.lispCode.match(/; --- User Story Superset/g) ?? []).length;
  assert.equal(headerCount, 1, 'Provenance header must appear exactly once');
  const baseSnippet = base.lispCode.trim().split('\n').slice(0, 2).join('\n');
  assert.ok(baseSnippet.length > 0);
  const firstIdx = fallback.lispCode.indexOf(baseSnippet);
  assert.ok(firstIdx >= 0, 'Base Lisp program must be present');
  assert.equal(fallback.lispCode.indexOf(baseSnippet, firstIdx + 1), -1, 'Base Lisp program must not be duplicated');
});

test('applyEnrichedBundleToMaterialized never double-embeds base lispCode', () => {
  const model = synthesizeUmlDraftFromIdea('Build a simple tic-tac-toe game', DEFAULT_ESP32_CONFIG);
  const base = materializeUmlToStudio5d(model, DEFAULT_ESP32_CONFIG);
  const agg = aggregateUmlUserStories(model.userStories ?? []);
  const merged = applyEnrichedBundleToMaterialized(
    base,
    {
      appName: model.name,
      summary: 'dup test',
      widgets: base.widgets,
      handlers: [],
      atoms6nf: [],
      lispLoop: base.lispCode,
    },
    agg,
    'fallback',
    'unit-test'
  );
  const baseTrim = base.lispCode.trim();
  const firstIdx = merged.lispCode.indexOf(baseTrim);
  assert.ok(firstIdx >= 0, 'Base Lisp program must be present once');
  assert.equal(merged.lispCode.indexOf(baseTrim, firstIdx + 1), -1, 'Base Lisp program must not be duplicated');
});

test('applyLlmUmlCritique deduplicates state edges and blocks ratification when openQuestions remain', () => {
  const model = synthesizeUmlDraftFromIdea('Build a simple tic-tac-toe game', DEFAULT_ESP32_CONFIG);
  const compiled = compileUmlToScheme(model, DEFAULT_ESP32_CONFIG);
  const fsmClass = model.classes.find((c) => c.stereotype === 'state-machine') ?? model.classes[0];
  const { model: next, roundLog } = applyLlmUmlCritique(
    {
      score: 95,
      ratified: true,
      critique: 'Looks solid except one edge case.',
      openQuestions: ['How should ties be highlighted?'],
      statesToAdd: [
        { className: fsmClass.name, from: 'ACTIVE', event: 'onFault', guard: '1', to: 'FAULT_SAFE' },
        { className: fsmClass.name, from: 'ACTIVE', event: 'onFault', guard: '1', to: 'FAULT_SAFE' },
      ],
    },
    model,
    compiled,
    1,
    'test-model'
  );
  const faultEdges = next.classes
    .flatMap((c) => c.states ?? [])
    .filter((s) => s.from === 'ACTIVE' && s.event === 'onFault' && s.to === 'FAULT_SAFE');
  assert.equal(faultEdges.length, 1, 'Duplicate ACTIVE --[onFault]--> FAULT_SAFE edges must be deduplicated');
  assert.equal(roundLog.ratified, false, 'Must refuse ratification while openQuestions is non-empty');
});

test('buildLiveLogicSummary honors overrideAppName and overrideWidgets while ignoring Untitled', () => {
  const summary = buildLiveLogicSummary({
    mode: 'lisp',
    lispSource: '(define moves 0)\n(emit moves)',
    asmSource: 'MOVI r0 0',
    output: ['0'],
    cycles: 2,
    heapCells: 0,
    errors: [],
    fallbackName: 'Untitled ()',
    overrideAppName: 'BuildASimple',
    overrideWidgets: [{ label: 'Cell' }, { label: 'Place X' }, { label: 'Reset' }, { label: 'Board' }],
  });
  assert.equal(summary.appName, 'BuildASimple');
  assert.equal(summary.widgetCount, 4);
  assert.deepEqual(summary.widgetLabels, ['Cell', 'Place X', 'Reset', 'Board']);
});

test('generateDeploymentGuide uses normative MAGIC_4DOS (0x34644F53)', () => {
  const md = generateDeploymentGuide(DEFAULT_ESP32_CONFIG, [], {
    appName: 'BuildASimple',
    mode: 'lisp',
    asmOps: 8,
    checksumHex: '0x12345678',
    outputPreview: '0',
  });
  assert.match(md, /MAGIC=0x34644F53/);
  assert.doesNotMatch(md, /0x4D414749/);
});

test('tightened CQNL stage specs include anti-truncation, deduplication, and 4dOS wire magic rules', () => {
  const draft = getCqnlStageSpec('uml_draft').text;
  assert.match(draft, /0x34644F53/);
  assert.match(draft, /NEVER truncate tokens mid-word/);
  assert.match(draft, /BoardCellInput/);

  const logic = getCqnlStageSpec('logic_synthesize').text;
  assert.match(logic, /NEVER echo or duplicate the existing base Lisp/);
  assert.match(logic, /Never emit duplicate \(fromState, event, targetState\) edges/);
});
