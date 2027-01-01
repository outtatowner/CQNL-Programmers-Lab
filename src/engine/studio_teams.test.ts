import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import {
  DEFAULT_ACTION_TEAM_MAP,
  DEFAULT_STUDIO_TEAMS,
  STEP_NOTES_MAX_CHARS,
  cloneDefaultStudioTeams,
  expandStepsByIterations,
  getStudioTeamById,
  getTeamDisplayLabel,
  loadOllamaConfig,
  normalizeActionTeamMap,
  normalizePipelineSteps,
  normalizePipelineTeamSelection,
  normalizeStudioTeams,
  resolveTeamPipelineSteps,
  saveOllamaConfig,
  type StudioTeam,
} from './ollama_config';
import { runRecursiveAppPipeline } from './recursive_pipeline';
import { runSingleAiActionWithModal } from './spec_query_rewrite';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
  });
  return store;
}

test('default studio teams define Research, UX, and Development / Testing with expected attachments', () => {
  assert.equal(DEFAULT_STUDIO_TEAMS.length, 3);
  assert.deepEqual(
    DEFAULT_STUDIO_TEAMS.map((t) => t.id),
    ['research', 'ux', 'dev_test']
  );
  assert.equal(DEFAULT_ACTION_TEAM_MAP.idea, 'ux');
  assert.equal(DEFAULT_ACTION_TEAM_MAP.handler, 'dev_test');
  assert.equal(DEFAULT_ACTION_TEAM_MAP.lisp_loop, 'dev_test');
  assert.equal(DEFAULT_ACTION_TEAM_MAP['6nf'], 'dev_test');
});

test('normalizePipelineSteps preserves llm model, clamps iterations 1-5, and trims notes', () => {
  const longNotes = 'x'.repeat(STEP_NOTES_MAX_CHARS + 50);
  const steps = normalizePipelineSteps([
    {
      id: 's1',
      stage: 'ui_synthesize',
      model: '  qwen2.5-coder:14b  ',
      label: 'Grid Pass',
      notes: `  ${longNotes}  `,
      iterations: 9,
      enabled: true,
    },
    {
      id: 's2',
      stage: 'uml_critique',
      iterations: 0,
      enabled: false,
    },
  ]);

  assert.equal(steps.length, 2);
  assert.equal(steps[0].model, 'qwen2.5-coder:14b');
  assert.equal(steps[0].iterations, 5);
  assert.equal(steps[0].notes?.length, STEP_NOTES_MAX_CHARS);
  assert.equal(steps[1].enabled, false);
  assert.equal(steps[1].iterations, undefined);
});

test('expandStepsByIterations expands iterations > 1 into sequential slots preserving model & notes', () => {
  const expanded = expandStepsByIterations([
    {
      id: 'ux_pass',
      stage: 'ux_post_tidy',
      label: 'UX Audit',
      model: 'gemma3:12b',
      notes: 'Keep 48px touch targets.',
      iterations: 3,
      enabled: true,
    },
    {
      id: 'disabled_slot',
      stage: 'data_synthesize',
      enabled: false,
      iterations: 2,
    },
  ]);

  assert.equal(expanded.length, 3);
  assert.deepEqual(
    expanded.map((s) => s.label),
    ['UX Audit (1/3)', 'UX Audit (2/3)', 'UX Audit (3/3)']
  );
  for (const s of expanded) {
    assert.equal(s.model, 'gemma3:12b');
    assert.equal(s.notes, 'Keep 48px touch targets.');
    assert.equal(s.iterations, 1);
  }
});

test('resolveTeamPipelineSteps supports all 3 teams and individual teams', () => {
  const teams = cloneDefaultStudioTeams();
  const allSteps = resolveTeamPipelineSteps(teams, 'all');
  const researchSteps = resolveTeamPipelineSteps(teams, 'research');
  const uxSteps = resolveTeamPipelineSteps(teams, 'ux');
  const devSteps = resolveTeamPipelineSteps(teams, 'dev_test');

  assert.equal(allSteps.length, researchSteps.length + uxSteps.length + devSteps.length);
  assert.equal(getTeamDisplayLabel(teams, 'all'), 'All 3 Teams (Research → UX → Dev/Test)');
  assert.equal(getTeamDisplayLabel(teams, 'ux'), 'UX');
  assert.equal(normalizePipelineTeamSelection('invalid'), 'all');
  assert.deepEqual(
    normalizeActionTeamMap({ idea: 'research', handler: 'ux' }),
    { idea: 'research', handler: 'ux', lisp_loop: 'dev_test', '6nf': 'dev_test' }
  );
});

test('saveOllamaConfig and loadOllamaConfig round-trip teams, notes, iterations, and action attachments', () => {
  installMockLocalStorage();
  const customTeams = cloneDefaultStudioTeams();
  customTeams[1].steps[1].model = 'qwen2.5-coder:32b';
  customTeams[1].steps[1].notes = 'Always emit labeled 3x3 board buttons.';
  customTeams[1].steps[1].iterations = 3;

  const base = loadOllamaConfig();
  saveOllamaConfig({
    ...base,
    teams: customTeams,
    actionTeamMap: { idea: 'ux', handler: 'dev_test', lisp_loop: 'research', '6nf': 'dev_test' },
    activePipelineTeam: 'ux',
  });

  const reloaded = loadOllamaConfig();
  assert.equal(reloaded.activePipelineTeam, 'ux');
  assert.equal(reloaded.actionTeamMap?.lisp_loop, 'research');
  const ux = getStudioTeamById(reloaded.teams, 'ux');
  assert.equal(ux.steps[1].model, 'qwen2.5-coder:32b');
  assert.equal(ux.steps[1].notes, 'Always emit labeled 3x3 board buttons.');
  assert.equal(ux.steps[1].iterations, 3);
  // Active roster reflects expanded UX team passes
  assert.ok((reloaded.pipelineSteps?.length ?? 0) >= 6);
});

test('runRecursiveAppPipeline executes selected team with expanded iterations and logs teamLabel + notes', async () => {
  const customTeams = cloneDefaultStudioTeams();
  const researchTeam = normalizeStudioTeams(customTeams).find((t) => t.id === 'research')!;
  researchTeam.steps = [
    {
      id: 'res_draft',
      stage: 'uml_draft',
      label: 'Draft',
      notes: 'Focus on hardware safety invariants.',
      iterations: 2,
      enabled: true,
    },
    {
      id: 'res_crit',
      stage: 'uml_critique',
      label: 'Critique',
      notes: 'Verify fail-closed transitions.',
      iterations: 2,
      enabled: true,
    },
  ];
  const roster = resolveTeamPipelineSteps([researchTeam], 'research');

  const res = await runRecursiveAppPipeline({
    idea: 'Rotary dial temperature controller',
    config: DEFAULT_ESP32_CONFIG,
    pipelineSteps: roster,
    teamLabel: 'Research',
    useLlm: false,
    debugLog: true,
  });

  assert.equal(res.stages.filter((s) => s.stage === 'uml_draft').length, 2);
  assert.equal(res.stages.filter((s) => s.stage === 'uml_critique').length, 2);
  const initEntry = res.stages.find((s) => s.stage === 'init');
  assert.ok(initEntry?.detail.includes('Team: Research'));
  assert.ok(
    res.debugLogEntries.some((e) => e.detail?.includes('[notes]') || e.message.includes('Team: Research'))
  );
});

test('runSingleAiActionWithModal honors attached team iterations, model, and notes', async () => {
  const customUx: StudioTeam = {
    id: 'ux',
    name: 'UX',
    shortName: 'UX',
    description: 'UX team',
    accent: 'emerald',
    steps: [
      {
        id: 'ux_ui',
        stage: 'ui_synthesize',
        label: 'Board UI',
        model: 'qwen2.5-coder:14b',
        notes: 'High contrast labels.',
        iterations: 3,
        enabled: true,
      },
    ],
  };

  const thinkingNotes: string[] = [];
  const res = await runSingleAiActionWithModal({
    action: 'idea',
    humanQuery: 'Tic tac toe game',
    config: DEFAULT_ESP32_CONFIG,
    appName: 'TTT',
    widgets: [],
    handlers: [],
    lispCode: '()',
    atomCount: 0,
    team: customUx,
    useLlm: false,
    debugLog: true,
    onThinkingNote: (_stage, _step, text) => thinkingNotes.push(text),
  });

  const uiStages = res.stages.filter((s) => s.stage === 'ui_synthesize');
  assert.equal(uiStages.length, 3);
  assert.equal(uiStages[0].totalSteps, 3);
  assert.equal(uiStages[2].step, 3);
  assert.equal(uiStages[0].model, 'qwen2.5-coder:14b');
  assert.ok(thinkingNotes.some((n) => n.includes('High contrast labels.')));
  assert.ok(res.debugLogEntries.some((e) => e.detail?.includes('High contrast labels.')));
});
