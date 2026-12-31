import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { runRecursiveAppPipeline } from './recursive_pipeline';
import {
  applyLlmSpecQueryRewrite,
  buildExistingSpecContextSummary,
  runSingleAiActionWithModal,
  synthesizeDeterministicCqnlRewrite,
  type AiActionTarget,
} from './spec_query_rewrite';
import { approveContractByAi, approveContractByHuman } from './uml_spec_doc';

async function buildSampleSpec() {
  const res = await runRecursiveAppPipeline({
    idea: 'Tic-Tac-Toe 3x3 game board with turn indicator and reset button',
    config: DEFAULT_ESP32_CONFIG,
    useLlm: false,
    streamThinking: false,
    debugLog: false,
  });
  return res;
}

test('synthesizeDeterministicCqnlRewrite handles no-spec direct routing for all 5 targets', () => {
  const targets: AiActionTarget[] = ['idea', 'handler', 'lisp_loop', '6nf', 'pipeline'];
  for (const action of targets) {
    const out = synthesizeDeterministicCqnlRewrite({
      action,
      humanQuery: 'Add status buzzer',
      spec: null,
      config: DEFAULT_ESP32_CONFIG,
    });
    assert.equal(out.source, 'no_spec');
    assert.equal(out.hasExistingSpec, false);
    assert.match(out.cqnlQuery, /Add status buzzer/);
    assert.ok(out.targetSpecialist.length > 0);
  }
});

test('synthesizeDeterministicCqnlRewrite tailors CQNL queries to each specialist when spec exists', async () => {
  const first = await buildSampleSpec();
  const spec = first.spec;
  const widgets = first.bundle.widgets;

  const summary = buildExistingSpecContextSummary(spec);
  assert.match(summary, new RegExp(`v${spec.version}`));
  assert.match(summary, /EXISTING SPEC/);

  const buildRw = synthesizeDeterministicCqnlRewrite({
    action: 'idea',
    humanQuery: 'Make buttons larger',
    spec,
    config: DEFAULT_ESP32_CONFIG,
    widgets,
  });
  assert.equal(buildRw.targetSpecialist, 'ui_ux_sensors');
  assert.equal(buildRw.source, 'deterministic');
  assert.match(buildRw.cqnlQuery, /UI\/UX\/SENSORS/);

  const handlerRw = synthesizeDeterministicCqnlRewrite({
    action: 'handler',
    humanQuery: 'Reset board on hold',
    spec,
    config: DEFAULT_ESP32_CONFIG,
    widgets,
  });
  assert.equal(handlerRw.targetSpecialist, 'logic_handlers');
  assert.match(handlerRw.cqnlQuery, /LOGIC\+HANDLERS/);

  const lispRw = synthesizeDeterministicCqnlRewrite({
    action: 'lisp_loop',
    humanQuery: 'Prevent playing after win',
    spec,
    config: DEFAULT_ESP32_CONFIG,
    widgets,
  });
  assert.equal(lispRw.targetSpecialist, 'core_logic_control');
  assert.match(lispRw.cqnlQuery, /CORE_LOGIC\+CTRL_STATE/);

  const dataRw = synthesizeDeterministicCqnlRewrite({
    action: '6nf',
    humanQuery: 'Store initial game boot defaults',
    spec,
    config: DEFAULT_ESP32_CONFIG,
    widgets,
    atomCount: 2,
  });
  assert.equal(dataRw.targetSpecialist, 'datastore_virgin_boot');
  assert.match(dataRw.cqnlQuery, /6NF_DATASTORE\+VIRGIN_BOOT/);
  assert.match(dataRw.cqnlQuery, /virgin_boot_setup/);

  const pipeRw = synthesizeDeterministicCqnlRewrite({
    action: 'pipeline',
    humanQuery: 'Add AI minimax opponent mode',
    spec,
    config: DEFAULT_ESP32_CONFIG,
    widgets,
  });
  assert.equal(pipeRw.targetSpecialist, 'full_pipeline_revision');
  assert.match(pipeRw.cqnlQuery, /FULL_SPEC_REVISION/);
  assert.match(pipeRw.cqnlQuery, /preserve_rounds=/);
});

test('applyLlmSpecQueryRewrite merges valid LLM fields and preserves fallback invariants when empty', async () => {
  const first = await buildSampleSpec();
  const baseline = synthesizeDeterministicCqnlRewrite({
    action: 'lisp_loop',
    humanQuery: 'Check draw detection',
    spec: first.spec,
    config: DEFAULT_ESP32_CONFIG,
  });
  const merged = applyLlmSpecQueryRewrite(
    {
      cqnlQuery: '(CORE_LOGIC+CTRL_STATE goal="Check draw state with 9 filled cells")',
      invariantsToHonor: [],
      rationale: 'Scoped strictly to integer control loop.',
    },
    baseline,
    'coder:7b'
  );
  assert.equal(merged.source, 'llm');
  assert.equal(merged.model, 'coder:7b');
  assert.match(merged.cqnlQuery, /Check draw state/);
  assert.deepEqual(merged.invariantsToHonor, baseline.invariantsToHonor);
});

test('runSingleAiActionWithModal emits staged modal telemetry, CQNL rewrite, handoffs, and debug log for all 4 buttons', async () => {
  const first = await buildSampleSpec();
  const spec = first.spec;
  const widgets = first.bundle.widgets;
  const handlers = first.bundle.handlers ?? [];

  for (const action of ['idea', 'handler', 'lisp_loop', '6nf'] as const) {
    const res = await runSingleAiActionWithModal({
      action,
      humanQuery: action === 'idea' ? 'Tic-Tac-Toe 3x3 board' : `Refine ${action}`,
      config: DEFAULT_ESP32_CONFIG,
      appName: spec.title,
      spec,
      widgets,
      handlers,
      lispCode: first.bundle.lispCode,
      atomCount: first.bundle.atoms6nf?.length ?? 0,
      useLlm: false,
      streamThinking: false,
      debugLog: true,
    });
    assert.equal(res.rewrite.hasExistingSpec, true);
    assert.equal(res.rewrite.source, 'deterministic');
    assert.deepEqual(
      res.stages.map((s) => s.stage),
      ['init', 'spec_review', action === 'idea' ? 'ui_synthesize' : action === '6nf' ? 'data_synthesize' : 'logic_synthesize', 'materialize']
    );
    assert.ok(res.handoffs.length >= 2);
    assert.equal(res.debugLogEnabled, true);
    assert.ok(res.debugLogEntries.length >= 3);

    if (action === 'idea') {
      assert.ok(res.bundle && res.bundle.widgets.length >= 9);
      assert.ok(res.visualReport);
    } else if (action === 'handler') {
      assert.ok(res.handler && res.handler.widgetId.length > 0);
    } else if (action === 'lisp_loop') {
      assert.ok(res.lispCode && res.lispCode.includes('('));
    } else if (action === '6nf') {
      assert.ok(res.atoms && res.atoms.some((a) => a.entityType === 'boot_state' && a.entityId === 'virgin'));
    }
  }
});

test('runRecursiveAppPipeline preserves rounds, increments version, records reopenHistory, and runs spec_review when existingSpec is passed', async () => {
  const first = await buildSampleSpec();
  const sealed = approveContractByAi(
    approveContractByHuman(first.spec, 'student'),
    'cqnl-verifier'
  );
  assert.equal(sealed.status, 'contract_sealed');
  const priorRounds = sealed.rounds.length;

  const second = await runRecursiveAppPipeline({
    idea: 'Add score counter and rematch button',
    config: DEFAULT_ESP32_CONFIG,
    existingModel: first.model,
    existingSpec: sealed,
    useLlm: false,
    streamThinking: false,
    debugLog: true,
  });

  assert.ok(second.specReview);
  assert.equal(second.specReview.targetSpecialist, 'full_pipeline_revision');
  assert.equal(second.specReview.hasExistingSpec, true);
  assert.ok(second.stages.some((s) => s.stage === 'spec_review'));
  assert.equal(second.spec.version, sealed.version + 1);
  assert.ok(second.spec.rounds.length >= priorRounds);
  assert.ok((second.spec.reopenHistory ?? []).length >= 1);
  assert.equal(second.spec.reopenHistory?.[0].fromVersion, sealed.version);
});
