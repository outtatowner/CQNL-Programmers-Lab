import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { createEpocPlanet } from './epoc_planet';
import { compileUmlToScheme } from './uml_to_scheme';
import {
  DEFAULT_SPEC_THRESHOLD,
  applyLlmUmlCritique,
  applyLlmUmlDraft,
  buildSpecGroundingDigest,
  buildSpecificationDocument,
  deterministicCritiqueAndRefine,
  formatBlockContextPrompt,
  renderSpecificationMarkdown,
  synthesizeUmlDraftFromIdea,
} from './uml_spec_doc';
import { runRecursiveAppPipeline, runSpecRefinementRound } from './recursive_pipeline';

test('synthesizeUmlDraftFromIdea creates grounded classes, invariants, states, and Datum/Factum/Qualia stories', () => {
  const thermostat = synthesizeUmlDraftFromIdea(
    'Smart thermostat with rotary dial, buzzer alarm, and warm RGB glow',
    DEFAULT_ESP32_CONFIG
  );
  assert.ok(thermostat.classes.length >= 3);
  assert.ok(thermostat.relations.length >= 2);
  assert.ok(thermostat.userStories && thermostat.userStories.length >= 3);
  assert.equal(thermostat.classes[0].name, 'DialInput');
  assert.ok(thermostat.classes.some((c) => c.stereotype === 'state-machine' && (c.states?.length ?? 0) >= 2));

  const game = synthesizeUmlDraftFromIdea(
    'Tic tac toe game with circular dial button control',
    DEFAULT_ESP32_CONFIG
  );
  assert.ok(game.classes.length >= 3);
  assert.ok(game.userStories?.some((s) => /button/i.test(s.text)));
  assert.ok(game.classes.every((c) => c.invariants.length >= 1));
});

test('buildSpecificationDocument, renderSpecificationMarkdown, and buildSpecGroundingDigest include preset, qualia split, bindings, and non-claims', () => {
  const planet = createEpocPlanet('quad_planet', 'DialGame');
  const model = synthesizeUmlDraftFromIdea(
    'Tic tac toe with potentiometer dial, push button, and calm RGB feedback',
    DEFAULT_ESP32_CONFIG
  );
  const compiled = compileUmlToScheme(model, DEFAULT_ESP32_CONFIG);
  const spec = buildSpecificationDocument(model, compiled, DEFAULT_ESP32_CONFIG, {
    ideaPrompt: 'Tic tac toe with potentiometer dial',
    epocPlanet: planet,
  });

  assert.equal(spec.ratificationThreshold, DEFAULT_SPEC_THRESHOLD);
  assert.ok(spec.ratificationScore >= 70);
  assert.equal(spec.hardware.chip, DEFAULT_ESP32_CONFIG.chip ?? 'esp32_s3');
  assert.equal(spec.hardware.epocEnabled, true);
  assert.ok(spec.stories.datum.length > 0);
  assert.ok(spec.stories.factum.length > 0);
  assert.ok(spec.stories.qualia.length > 0);
  assert.ok(spec.bindings.length > 0);
  assert.ok(spec.verification.boundaryChecks.length >= 3);
  assert.ok(spec.verification.nonClaims.length >= 2);

  const md = renderSpecificationMarkdown(spec);
  assert.match(md, /# .*Specification Document/);
  assert.match(md, /## 2\. Target Hardware & EPOC Preset/);
  assert.match(md, /## 3\. Qualia → Datum \/ Factum Decomposition/);
  assert.match(md, /## 5\. Hardware & UI Binding Matrix/);
  assert.match(md, /## 6\. Verification & Non-Claims/);
  assert.equal(spec.markdown, md);

  const digest = buildSpecGroundingDigest(spec);
  assert.match(digest, /SPEC:/);
  assert.match(digest, /TARGET:/);
  assert.match(digest, /CLASSES:/);
  assert.ok(digest.length <= 3000);
});

test('deterministicCritiqueAndRefine adds FAULT_SAFE state and safety invariants toward ratification', () => {
  const base = synthesizeUmlDraftFromIdea('Ambient light lamp with button', DEFAULT_ESP32_CONFIG);
  // Strip one invariant to verify refinement restores it
  const stripped = {
    ...base,
    classes: base.classes.map((c, idx) => (idx === 0 ? { ...c, invariants: [] } : c)),
  };
  const compiled = compileUmlToScheme(stripped, DEFAULT_ESP32_CONFIG);
  const round1 = deterministicCritiqueAndRefine(stripped, compiled, 1);
  assert.equal(round1.roundLog.source, 'fallback');
  assert.ok(round1.roundLog.addedInvariants >= 1);
  assert.ok(round1.roundLog.addedStates >= 1);
  assert.ok(
    round1.model.classes.some((c) => c.states?.some((s) => s.to === 'FAULT_SAFE'))
  );

  const round2 = deterministicCritiqueAndRefine(round1.model, compiled, 2);
  assert.equal(round2.roundLog.ratified, true);
  assert.ok(round2.roundLog.score >= DEFAULT_SPEC_THRESHOLD);
});

test('applyLlmUmlDraft and applyLlmUmlCritique normalize valid JSON and safely fall back on malformed inputs', () => {
  const fallback = synthesizeUmlDraftFromIdea('Range sensor alarm', DEFAULT_ESP32_CONFIG);

  // Empty/malformed payload preserves fallback classes & stories
  const safeEmpty = applyLlmUmlDraft(null, fallback);
  assert.equal(safeEmpty.classes.length, fallback.classes.length);
  assert.ok(safeEmpty.relations.length >= 1);

  // Valid LLM draft payload updates model structure safely
  const llmDraft = applyLlmUmlDraft(
    {
      name: 'SonarAlert',
      description: 'Ultrasonic proximity beacon',
      classes: [
        {
          name: 'SonarProbe',
          stereotype: 'boundary',
          attributes: [{ name: 'distCm', type: 'uint16', initialValue: '45' }],
          operations: [{ name: 'read', schemeExpr: '(+ distCm 1)' }],
          invariants: ['(>= distCm 0)'],
        },
        {
          name: 'AlarmCtrl',
          stereotype: 'state-machine',
          attributes: [{ name: 'limitCm', type: 'uint16', initialValue: '20' }],
          operations: [{ name: 'check', schemeExpr: '(- limitCm 1)' }],
          invariants: ['(>= limitCm 1)'],
          states: [{ from: 'IDLE', event: 'onNear', guard: '1', to: 'ALERT', action: '(emit 2)' }],
        },
      ],
      relations: [{ from: 'SonarProbe', to: 'AlarmCtrl', kind: 'message', label: 'distance' }],
      userStories: ['As a maker, when distance < 20cm trigger buzzer calmly.'],
    },
    fallback
  );
  assert.equal(llmDraft.name, 'SonarAlert');
  assert.equal(llmDraft.classes.length, 2);
  assert.equal(llmDraft.relations[0].label, 'distance');
  assert.equal(llmDraft.userStories?.length, 1);

  const compiled = compileUmlToScheme(llmDraft, DEFAULT_ESP32_CONFIG);
  const critiqued = applyLlmUmlCritique(
    {
      summary: 'Tightened fail-closed alert transition.',
      score: 91,
      ratified: true,
      invariantsToAdd: [{ className: 'SonarProbe', invariant: '(<= distCm 500)' }],
      statesToAdd: [{ className: 'AlarmCtrl', from: 'ALERT', event: 'onFault', guard: '1', to: 'FAULT_SAFE', action: '(emit 0)' }],
      storiesToAdd: [{ actor: 'maker', text: 'Keep buzzer muteable when sensor is stale.' }],
      resolvedIssues: ['Added upper bound invariant'],
      openQuestions: [],
    },
    llmDraft,
    compiled,
    1,
    'qwen2.5-coder:7b'
  );
  assert.equal(critiqued.roundLog.source, 'llm');
  assert.equal(critiqued.roundLog.model, 'qwen2.5-coder:7b');
  assert.equal(critiqued.roundLog.addedInvariants, 1);
  assert.equal(critiqued.roundLog.addedStates, 1);
  assert.equal(critiqued.roundLog.addedStories, 1);
  assert.equal(critiqued.roundLog.ratified, true);

  // Malformed critique stays safe
  const badCrit = applyLlmUmlCritique({ bogus: true }, llmDraft, compiled, 2);
  assert.equal(badCrit.model.classes.length, llmDraft.classes.length);
  assert.equal(badCrit.roundLog.addedInvariants, 0);
});

test('formatBlockContextPrompt formats selected 5D block metadata and handles null', () => {
  assert.equal(formatBlockContextPrompt(null), '');
  const formatted = formatBlockContextPrompt({
    coord: '[t=1,x=2,y=0,z=1]',
    blockId: 2,
    role: 'sensor',
    label: 'PotDial',
    layer: 'SEN',
    linkedPartId: 'potentiometer',
    linkedWidgetId: 'w_dial_1',
    linkedQtClass: 'QDial',
    neighbors: ['HWA', 'Qt'],
    summary: 'Drives cell selector 0..8',
  });
  assert.match(formatted, /\[t=1,x=2,y=0,z=1\]/);
  assert.match(formatted, /PotDial/);
  assert.match(formatted, /LINKED PART: potentiometer/);
  assert.match(formatted, /LINKED WIDGET: w_dial_1 \(QDial\)/);
  assert.match(formatted, /NEIGHBORS: HWA, Qt/);
});

test('runRecursiveAppPipeline runs all staged passes offline and yields a ratified spec + runnable Studio 5D bundle', async () => {
  const seenStages: string[] = [];
  const planet = createEpocPlanet('quad_planet', 'DialTTT');
  const result = await runRecursiveAppPipeline({
    idea: 'Tic tac toe game with rotary dial, push button, and calm RGB indicator',
    config: DEFAULT_ESP32_CONFIG,
    epocPlanet: planet,
    maxRounds: 2,
    useLlm: false,
    onProgress: (st) => {
      if (st.state !== 'running') seenStages.push(st.stage);
    },
  });

  assert.equal(result.usedLlmStages, 0);
  assert.equal(result.modelLabel, 'deterministic-fallback');
  assert.ok(seenStages.includes('init'));
  assert.ok(seenStages.includes('uml_draft'));
  assert.ok(seenStages.includes('uml_critique'));
  assert.ok(seenStages.includes('ui_synthesize'));
  assert.ok(seenStages.includes('logic_synthesize'));
  assert.ok(seenStages.includes('data_synthesize'));
  assert.ok(seenStages.includes('materialize'));

  assert.equal(result.spec.ratified, true);
  assert.ok(result.spec.rounds.length >= 1);
  assert.ok(result.bundle.widgets.length >= 1);
  assert.ok(result.bundle.lispCode.length > 10);
  assert.ok((result.bundle.atoms6nf?.length ?? 0) >= 1);
  assert.ok((result.bundle.handlers?.length ?? 0) >= 1);

  // Follow-up refinement round increments spec version cleanly
  const refined = await runSpecRefinementRound({
    model: result.model,
    config: DEFAULT_ESP32_CONFIG,
    epocPlanet: planet,
    existingSpec: result.spec,
    useLlm: false,
  });
  assert.equal(refined.spec.version, result.spec.version + 1);
  assert.equal(refined.spec.rounds.length, result.spec.rounds.length + 1);
});

test('spec prose preamble and generation logs preserve full provenance across pipeline, refinement, quorum, reopen, legacy load, and printable HTML', async () => {
  const {
    approveContractByAi,
    approveContractByHuman,
    ensureSpecContractFields,
    reopenContractAsWorkingSpec,
    verifySpecEquivalence,
  } = await import('./uml_spec_doc');
  const { buildPrintableSpecHtml } = await import('./cqnl_project_bundle');

  // Even when Ollama debugLog is OFF, spec.generationLogs MUST record full provenance
  const result = await runRecursiveAppPipeline({
    idea: 'Environmental monitor with thermistor, buzzer, and calm readable OLED status',
    config: DEFAULT_ESP32_CONFIG,
    useLlm: false,
    debugLog: false,
    maxRounds: 1,
  });
  assert.equal(result.debugLogEntries.length, 0);
  assert.ok(result.spec.generationLogs.length >= 6, 'expected full pipeline provenance in spec.generationLogs');
  assert.ok(result.spec.generationLogs.some((e) => e.stage === 'init'));
  assert.ok(result.spec.generationLogs.some((e) => e.stage === 'materialize'));

  // Prose preamble must be multi-paragraph and verbose
  const paragraphs = result.spec.prosePreamble.split(/\n\n+/).filter(Boolean);
  assert.ok(paragraphs.length >= 4, 'expected 4-paragraph prose preamble');
  assert.ok(result.spec.prosePreamble.includes(result.spec.ideaPrompt));
  assert.ok(result.spec.markdown.includes('## Preamble'));
  assert.ok(result.spec.markdown.includes('## 8. Generation & Provenance Logs'));
  assert.equal(result.spec.llmSpec.prose_preamble, result.spec.prosePreamble);
  assert.equal(result.spec.llmSpec.provenance_log_count, result.spec.generationLogs.length);
  assert.equal(verifySpecEquivalence(result.spec).equivalent, true);

  // Refinement round appends provenance log
  const refined = await runSpecRefinementRound({
    model: result.model,
    config: DEFAULT_ESP32_CONFIG,
    existingSpec: result.spec,
    useLlm: false,
  });
  assert.ok(refined.spec.generationLogs.length === result.spec.generationLogs.length + 1);
  assert.equal(refined.spec.generationLogs[refined.spec.generationLogs.length - 1].stage, 'uml_critique');

  // Quorum approve & reopen append provenance logs
  const humanSigned = approveContractByHuman(refined.spec, 'melissa');
  assert.ok(humanSigned.generationLogs.some((e) => e.stage === 'quorum_human'));
  const sealed = approveContractByAi(humanSigned, 'cqnl-verifier');
  assert.equal(sealed.status, 'contract_sealed');
  assert.ok(sealed.generationLogs.some((e) => e.stage === 'quorum_ai'));
  const reopened = reopenContractAsWorkingSpec(sealed, 'Add battery gauge pin', 'melissa');
  assert.ok(reopened.generationLogs.some((e) => e.stage === 'contract_reopen'));
  assert.equal(verifySpecEquivalence(reopened).equivalent, true);

  // Printable HTML renders Preamble and Generation & Provenance Logs
  const html = buildPrintableSpecHtml(reopened);
  assert.ok(html.includes('<h2>Preamble</h2>'));
  assert.ok(html.includes('Generation &amp; Provenance Logs'));
  assert.ok(html.includes('contract_reopen'));

  // Legacy spec without prosePreamble/generationLogs upgrades cleanly
  const legacy = {
    ...result.spec,
    prosePreamble: '',
    generationLogs: [],
  };
  const upgraded = ensureSpecContractFields(legacy);
  assert.ok(upgraded.prosePreamble.length > 100);
  assert.ok(upgraded.generationLogs.length >= 1);
  assert.equal(verifySpecEquivalence(upgraded).equivalent, true);
});
