import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CQNL_NATIVE_BINDINGS } from './cqnl_native';
import { DEFAULT_ESP32_CONFIG, getEsp32Profile } from './esp32s3';
import { compileLispToAsm } from './lisp';
import { compileAndTestHandler } from './lisp_handlers';
import { normalizeAiAppBundle } from './mc5d_block_modal';
import {
  createUmlPreset,
  exportUmlToTextDsl,
  materializeUmlToStudio5d,
  parseUmlTextDsl,
} from './uml_to_scheme';
import {
  aggregateUmlUserStories,
  applyEnrichedBundleToMaterialized,
  buildUserStoryLlmPrompt,
  parseStoryIntoDatumFactumQualia,
  synthesizeFallbackFromStories,
  type UmlUserStoryAnnotation,
} from './uml_user_stories';

describe('UML User Story Annotation Superset (Datum / Factum / Qualia)', () => {
  it('separates datum, factum, and qualia and flags compounded datum+factum clauses', () => {
    const story: UmlUserStoryAnnotation = {
      id: 'st_1',
      text: 'As a player, when the dial passes 50 it locks my move and glows warm so that feedback feels tactile and calm.',
    };

    const parsed = parseStoryIntoDatumFactumQualia(story);
    assert.ok(parsed.datum.length > 0, 'expected observable datum signals');
    assert.ok(parsed.factum.length > 0, 'expected committed factum signals');
    assert.ok(parsed.qualia.length > 0, 'expected humanist qualia signals');
    assert.ok(parsed.compounded.length > 0, 'expected compounded datum+factum clause detection');
    assert.ok(
      parsed.compounded[0].datumHint.toLowerCase().includes('dial') ||
        parsed.compounded[0].datumHint.toLowerCase().includes('passes'),
      'expected datumHint to capture input measurement'
    );
    assert.ok(
      parsed.compounded[0].factumHint.toLowerCase().includes('lock'),
      'expected factumHint to capture committed rule'
    );

    const validParts = new Set(CQNL_NATIVE_BINDINGS.map((b) => b.partId));
    assert.ok(parsed.suggestedPartIds.includes('potentiometer'), 'expected potentiometer binding from dial cue');
    for (const pid of parsed.suggestedPartIds) {
      assert.ok(validParts.has(pid), `unexpected non-native partId: ${pid}`);
    }
  });

  it('infers actor from standard user story framing and aggregates cleanly across stories', () => {
    const stories: UmlUserStoryAnnotation[] = [
      {
        id: 's1',
        text: 'As an operator, if temperature rises above 45C trigger cutoff and save the event to 6NF.',
      },
      {
        id: 's2',
        actor: 'gardener',
        text: 'Keep the RGB indicator gentle and glanceable so night checks feel calm.',
      },
    ];

    const agg = aggregateUmlUserStories(stories);
    assert.equal(agg.storyCount, 2);
    assert.equal(agg.perStory[0].actor, 'operator');
    assert.equal(agg.perStory[1].actor, 'gardener');
    assert.ok(agg.compoundedCount >= 1);
    assert.ok(agg.suggestedPartIds.includes('thermistor_ntc'));
    assert.ok(agg.suggestedPartIds.includes('rgb_led'));
  });

  it('round-trips user stories through UML text DSL including scopes, actors, and empty models', () => {
    const model = createUmlPreset('sat_net');
    const annotated = {
      ...model,
      userStories: [
        {
          id: 'u1',
          text: 'Keep the "quorum" display calm and glanceable.',
        },
        {
          id: 'u2',
          targetClassId: 'cls_modem',
          actor: 'operator',
          text: 'When SNR drops below 12 trigger alert and persist history.',
        },
        {
          id: 'u3',
          targetRelationId: 'rel_s1',
          text: 'Make frame handoff feel crisp and reassuring.',
        },
      ],
    };

    const dsl = exportUmlToTextDsl(annotated);
    assert.match(dsl, /story "Keep the \\"quorum\\" display calm and glanceable\."/);
    assert.match(dsl, /story @SatLinkModem \[actor="operator"\] /);
    assert.match(dsl, /story ->rel_s1 /);

    const parsed = parseUmlTextDsl(dsl, annotated);
    assert.equal(parsed.errors.length, 0, `unexpected DSL errors: ${parsed.errors.join('; ')}`);
    assert.equal(parsed.model.userStories?.length, 3);
    assert.equal(parsed.model.userStories?.[0].text, 'Keep the "quorum" display calm and glanceable.');
    assert.equal(parsed.model.userStories?.[1].targetClassId, 'cls_modem');
    assert.equal(parsed.model.userStories?.[1].actor, 'operator');
    assert.equal(parsed.model.userStories?.[2].targetRelationId, 'rel_s1');

    // Empty model with only a story must also round-trip cleanly
    const emptyWithStory = {
      ...createUmlPreset('empty'),
      userStories: [{ id: 'e1', text: 'As a maker, press button to start calmly.' }],
    };
    const emptyDsl = exportUmlToTextDsl(emptyWithStory);
    const parsedEmpty = parseUmlTextDsl(emptyDsl, emptyWithStory);
    assert.equal(parsedEmpty.errors.length, 0);
    assert.equal(parsedEmpty.model.classes.length, 0);
    assert.equal(parsedEmpty.model.userStories?.length, 1);
  });

  it('builds a structured LLM prompt separating DATUM, FACTUM, QUALIA, and COMPOUNDED CLAUSES', () => {
    const model = createUmlPreset('reactor_fsm');
    const stories: UmlUserStoryAnnotation[] = [
      {
        id: 'r1',
        targetClassId: 'cls_ntc',
        text: 'As a technician, when temperature rises above 85C trigger cutoff and log the trip so the lab stays safe.',
      },
    ];
    const agg = aggregateUmlUserStories(stories);
    const prompt = buildUserStoryLlmPrompt(model, stories, agg);

    assert.match(prompt, /DATUM \(raw observable inputs/);
    assert.match(prompt, /FACTUM \(committed rules\/invariants/);
    assert.match(prompt, /QUALIA \(humanist feel/);
    assert.match(prompt, /COMPOUNDED CLAUSES/);
    assert.match(prompt, /ThermalSensor/);
    assert.match(prompt, /thermistor_ntc/);
  });

  it('merges normalized LLM payloads onto MaterializedUmlBundle while keeping EPOC specialists and runnable Lisp', () => {
    const model = createUmlPreset('sat_net');
    const base = materializeUmlToStudio5d(model, DEFAULT_ESP32_CONFIG);
    const stories: UmlUserStoryAnnotation[] = [
      {
        id: 'm1',
        text: 'As a pilot, turn the dial and press button to lock beacon with calm glowing feedback.',
      },
    ];
    const agg = aggregateUmlUserStories(stories);
    const ai = normalizeAiAppBundle(
      {
        appName: 'Beacon Calm Lock',
        summary: 'Tactile dial + reassuring status glow.',
        lispLoop: '(emit (+ 12 30))',
        widgets: [
          { qtClass: 'QDial', label: 'Channel', partId: 'potentiometer', x: 10, y: 20, w: 96, h: 64 },
          { qtClass: 'QPushButton', label: 'Lock', partId: 'push_button', x: 120, y: 20, w: 96, h: 40 },
        ],
        handlers: [
          {
            widgetIndex: 1,
            event: 'onClick',
            label: 'Lock Beacon',
            fromState: 'IDLE',
            targetState: 'LOCKED',
            rawExpr: '(emit 1)',
          },
        ],
        atoms6nf: [
          { entityType: 'beacon', entityId: 'node_1', attr: 'locked', value: 'true', valueType: 'bool' },
        ],
      },
      DEFAULT_ESP32_CONFIG.profile
    );

    const merged = applyEnrichedBundleToMaterialized(base, ai, agg, 'llm', 'llama3.2');
    assert.equal(merged.enrichmentSource, 'llm');
    assert.equal(merged.enrichmentModel, 'llama3.2');
    assert.equal(merged.appName, 'Beacon Calm Lock');
    assert.equal(merged.epocPlanet.specialists.length, 4);
    assert.equal(merged.widgets.length, 2);
    assert.equal(merged.handlers?.length, 1);
    assert.equal(merged.atoms6nf?.length, 1);
    assert.match(merged.lispCode, /; QUALIA:/);

    const compiledCheck = compileLispToAsm(merged.lispCode);
    assert.equal(
      compiledCheck.errors.length,
      0,
      `enriched lisp should compile cleanly: ${compiledCheck.errors[0]?.message}`
    );
  });

  it('synthesizes a deterministic, compilable fallback bundle when LLM is offline', () => {
    const model = createUmlPreset('reactor_fsm');
    const base = materializeUmlToStudio5d(model, DEFAULT_ESP32_CONFIG);
    const stories: UmlUserStoryAnnotation[] = [
      {
        id: 'f1',
        text: 'As an operator, when temp exceeds 75C sound buzzer and persist cutoff event with calm readable status.',
      },
    ];
    const agg = aggregateUmlUserStories(stories);
    const fallback = synthesizeFallbackFromStories(model, base, agg, DEFAULT_ESP32_CONFIG);

    assert.equal(fallback.enrichmentSource, 'fallback');
    assert.ok(fallback.widgets.length >= 2);
    assert.ok(fallback.widgets.some((w) => w.partId === 'thermistor_ntc'));
    assert.ok(fallback.widgets.some((w) => w.partId === 'active_buzzer'));
    assert.ok((fallback.handlers?.length ?? 0) >= 1);
    assert.ok((fallback.atoms6nf?.length ?? 0) >= 3);
    assert.ok(fallback.atoms6nf?.some((a) => a.entityType === 'datum'));
    assert.ok(fallback.atoms6nf?.some((a) => a.entityType === 'factum'));
    assert.ok(fallback.atoms6nf?.some((a) => a.entityType === 'qualia'));

    // Widgets must stay in bounds for profile
    const meta = getEsp32Profile(DEFAULT_ESP32_CONFIG.profile);
    for (const w of fallback.widgets) {
      assert.ok(w.x >= 0 && w.y >= 0, `${w.id} negative origin`);
      assert.ok(w.x + w.w <= meta.width, `${w.id} exceeds width`);
      assert.ok(w.y + w.h <= meta.height, `${w.id} exceeds height`);
    }

    // All synthesized handlers & Lisp must compile cleanly
    for (const h of fallback.handlers ?? []) {
      const check = compileAndTestHandler(h);
      assert.equal(check.errors.length, 0, `handler ${h.id} compile error: ${check.errors.join('; ')}`);
    }
    const lispCheck = compileLispToAsm(fallback.lispCode);
    assert.equal(lispCheck.errors.length, 0, `fallback lisp error: ${lispCheck.errors[0]?.message}`);
  });

  it('preserves long (>64 char) datum, factum, and qualia clauses without start/end mid-word truncation', async () => {
    const { buildSpecificationDocument, buildSpecGroundingDigest, renderSpecificationMarkdown } =
      await import('./uml_spec_doc');
    const longDatumClause =
      'when the calibrated thermistor reading climbs steadily past eighty five degrees Celsius inside the sealed enclosure';
    const longFactumClause =
      'commit the thermal cutoff transition immediately and record an immutable fault ledger entry into persistent 6NF storage';
    const longQualiaClause =
      'the status indicator should remain reassuringly calm, softly luminous, clearly glanceable, and unmistakably readable across dim workshop lighting';
    const story: UmlUserStoryAnnotation = {
      id: 'long_1',
      text: `As a facility engineer, ${longDatumClause}, ${longFactumClause} so that ${longQualiaClause}.`,
    };

    const parsed = parseStoryIntoDatumFactumQualia(story);
    assert.equal(parsed.compounded.length, 1);
    const comp = parsed.compounded[0];
    assert.equal(comp.datumHint, longDatumClause);
    assert.equal(comp.factumHint, longFactumClause);
    assert.ok(comp.datumHint.length > 64, 'datumHint must not be capped below 64 chars');
    assert.ok(comp.factumHint.length > 64, 'factumHint must not be capped below 64 chars');
    assert.ok(
      parsed.qualia.includes(longQualiaClause),
      'qualia must include the full experiential clause'
    );
    assert.ok(
      parsed.qualia.every((q) => q.length > 64),
      'all extracted qualia clauses must remain full length (>64 chars)'
    );

    const model = {
      ...createUmlPreset('reactor_fsm'),
      userStories: [story],
    };
    const base = materializeUmlToStudio5d(model, DEFAULT_ESP32_CONFIG);
    const agg = aggregateUmlUserStories([story]);
    const fallback = synthesizeFallbackFromStories(model, base, agg, DEFAULT_ESP32_CONFIG);

    // Provenance header must keep full text past the old 120-char slice
    assert.ok(
      fallback.lispCode.includes(longDatumClause),
      'Lisp DATUM provenance header should contain full datum clause'
    );
    assert.ok(
      fallback.lispCode.includes(longFactumClause),
      'Lisp FACTUM provenance header should contain full factum clause'
    );
    assert.ok(
      fallback.lispCode.includes(longQualiaClause),
      'Lisp QUALIA provenance header should contain full qualia clause'
    );

    // Fallback 6NF atoms and normalizeAiAppBundle must preserve >64-char values
    const datumAtom = fallback.atoms6nf?.find((a) => a.entityType === 'datum');
    const factumAtom = fallback.atoms6nf?.find((a) => a.entityType === 'factum');
    assert.equal(datumAtom?.value, longDatumClause);
    assert.equal(factumAtom?.value, longFactumClause);
    assert.ok(
      fallback.atoms6nf?.some((a) => a.entityType === 'qualia' && a.value === longQualiaClause),
      '6NF qualia atoms should preserve full qualia clause'
    );

    const renormalized = normalizeAiAppBundle(
      {
        appName: 'Long Clause Check',
        summary: 'Ensure long atom values survive normalization.',
        lispLoop: '(emit 1)',
        widgets: [],
        handlers: [],
        atoms6nf: fallback.atoms6nf,
      },
      DEFAULT_ESP32_CONFIG.profile
    );
    assert.equal(
      renormalized.atoms6nf.find((a) => a.entityType === 'datum')?.value,
      longDatumClause
    );

    // Spec Markdown matrix and grounding digest must preserve full datum/factum/qualia
    const spec = buildSpecificationDocument(model, base.compiled, DEFAULT_ESP32_CONFIG, {
      ideaPrompt: 'Thermal cutoff monitor',
      rounds: [],
    });
    const md = renderSpecificationMarkdown(spec);
    assert.ok(md.includes(longDatumClause), 'Markdown should preserve full datumSource without 48-char cut');
    const digest = buildSpecGroundingDigest(spec);
    assert.ok(digest.includes(longDatumClause), 'Spec digest should include full datum clause');
    assert.ok(digest.includes(longFactumClause), 'Spec digest should include full factum clause');
    assert.ok(digest.includes(longQualiaClause), 'Spec digest should include full qualia clause');
  });
});
