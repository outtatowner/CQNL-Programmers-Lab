import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG, getEsp32Profile } from './esp32s3';
import {
  buildGridBoardWidgets,
  buildDeterministicUxPrePlan,
  isGridBoardIdea,
  runDeterministicUxPostTidy,
  scoreUxHealth,
} from './qt_ux_expert';
import { normalizeAiAppBundle } from './mc5d_block_modal';
import {
  buildPresetPipelineSteps,
  deriveStageStepsFromPipeline,
  movePipelineStep,
  normalizePipelineSteps,
  type PipelineStepSlot,
} from './ollama_config';
import { runRecursiveAppPipeline } from './recursive_pipeline';

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 2 && oy > 2;
}

describe('Tic-Tac-Toe 3x3 grid synthesis & UX tidy', () => {
  it('detects grid/board game prompts and ignores unrelated apps', () => {
    assert.equal(
      isGridBoardIdea('Build a tic-tac-toe game for two players with dial push button controls and a simple grid x/o screen display.'),
      true
    );
    assert.equal(isGridBoardIdea('3x3 board game'), true);
    assert.equal(isGridBoardIdea('greenhouse temperature fan controller'), false);
  });

  it('builds a non-overlapping 3x3 grid inside bounds across ESP32 displays', () => {
    for (const profile of ['st7789_240', 'ili9341_320', 'gc9a01_240'] as const) {
      const cfg = { ...DEFAULT_ESP32_CONFIG, profile };
      const meta = getEsp32Profile(profile);
      const widgets = buildGridBoardWidgets(cfg, 'Tic-Tac-Toe two players dial push button');
      const cells = widgets.filter((w) => w.id.startsWith('qt_cell_'));
      assert.equal(cells.length, 9, `${profile} must emit 9 grid cells`);
      assert.ok(cells.some((c) => c.label === 'X'), `${profile} shows X label`);
      assert.ok(cells.some((c) => c.label === 'O'), `${profile} shows O label`);
      assert.ok(widgets.some((w) => w.qtClass === 'QLabel'), `${profile} shows status header`);
      assert.ok(widgets.some((w) => /reset/i.test(w.label)), `${profile} shows Reset button`);

      for (const w of widgets) {
        assert.ok(w.x >= 0 && w.y >= 0, `${profile} ${w.id} non-negative origin`);
        assert.ok(w.x + w.w <= meta.width, `${profile} ${w.id} fits width`);
        assert.ok(w.y + w.h <= meta.height, `${profile} ${w.id} fits height`);
      }

      for (let i = 0; i < widgets.length; i += 1) {
        for (let j = i + 1; j < widgets.length; j += 1) {
          assert.equal(
            overlaps(widgets[i], widgets[j]),
            false,
            `${profile} ${widgets[i].id} overlaps ${widgets[j].id}`
          );
        }
      }

      const health = scoreUxHealth(cfg, widgets, []);
      assert.ok(health >= 90, `${profile} UX health ${health} should be >= 90`);

      const tidy = runDeterministicUxPostTidy(cfg, widgets, []);
      assert.equal(tidy.overlapFixes, 0, `${profile} should have zero overlaps`);
      assert.equal(tidy.widgets.filter((w) => w.id.startsWith('qt_cell_')).length, 9);
    }
  });

  it('builds a compact 3x3 grid for 128x64 OLED panels', () => {
    const cfg = { ...DEFAULT_ESP32_CONFIG, profile: 'ssd1306_128' as const };
    const widgets = buildGridBoardWidgets(cfg, 'tic-tac-toe');
    assert.equal(widgets.filter((w) => w.id.startsWith('qt_cell_')).length, 9);
    for (const w of widgets) {
      assert.ok(w.x + w.w <= 128 && w.y + w.h <= 64, `${w.id} exceeds 128x64: ${w.x}+${w.w}, ${w.y}+${w.h}`);
    }
  });

  it('plans all 9 grid cells in deterministic UX pre-plan', () => {
    const plan = buildDeterministicUxPrePlan(
      { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' },
      'Build a tic-tac-toe game with grid x/o display',
      []
    );
    assert.equal(plan.useTabs, false);
    assert.ok(plan.elements.length >= 10, 'plan includes HUD + 9 grid cells + controls');
    assert.ok(plan.zones.some((z) => z.label.includes('3×3')));
  });

  it('normalizeAiAppBundle preserves all 13 widgets without truncating at 8', () => {
    const cfg = { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' as const };
    const widgets = buildGridBoardWidgets(cfg, 'tic-tac-toe');
    const normalized = normalizeAiAppBundle(
      {
        appName: 'TicTacToe',
        summary: '3x3 grid',
        lispLoop: '(emit 1)',
        widgets: widgets.map((w) => ({
          qtClass: w.qtClass,
          label: w.label,
          value: w.value,
          x: w.x,
          y: w.y,
          w: w.w,
          h: w.h,
          action: w.action,
          partId: w.partId ?? '',
        })),
        handlers: [],
      },
      'st7789_240'
    );
    assert.equal(normalized.widgets.length, 13);
    assert.equal(
      normalized.widgets.filter((w) => w.qtClass === 'QPushButton' || w.qtClass === 'QHardwareButton').length,
      11
    );
  });
});

describe('Custom drag-and-drop pipeline order & per-step models', () => {
  it('reorders steps immutably via movePipelineStep', () => {
    const roster = buildPresetPipelineSteps('fast_1x');
    const moved = movePipelineStep(roster, 5, 2);
    assert.equal(moved[2].stage, 'ux_post_tidy');
    assert.equal(roster[5].stage, 'ux_post_tidy', 'original array not mutated');
    assert.equal(moved.length, roster.length);
  });

  it('preserves repeated back-and-forth stages and per-step models', () => {
    const custom: PipelineStepSlot[] = [
      { id: 's1', stage: 'uml_draft', model: 'qwen2.5-coder:14b', label: 'Lead Draft' },
      { id: 's2', stage: 'uml_critique', model: 'llama3.2:latest', label: 'Audit #1' },
      { id: 's3', stage: 'ux_pre_layout', model: 'qwen2.5-coder:7b' },
      { id: 's4', stage: 'ui_synthesize', model: 'qwen2.5-coder:7b', label: 'Board UI' },
      { id: 's5', stage: 'ux_post_tidy', model: 'gemma3:12b', label: 'UX Check #1' },
      { id: 's6', stage: 'ui_synthesize', model: 'qwen2.5-coder:7b', label: 'UI Polish' },
      { id: 's7', stage: 'ux_post_tidy', model: 'gemma3:12b', label: 'UX Check #2' },
    ];
    const norm = normalizePipelineSteps(custom);
    assert.equal(norm.length, 7);
    assert.equal(norm[0].model, 'qwen2.5-coder:14b');
    assert.equal(norm[1].model, 'llama3.2:latest');
    assert.equal(norm[4].label, 'UX Check #1');
    assert.equal(norm[6].label, 'UX Check #2');

    const counts = deriveStageStepsFromPipeline(norm);
    assert.equal(counts.ui_synthesize, 2);
    assert.equal(counts.ux_post_tidy, 2);
    assert.equal(counts.uml_draft, 1);
  });

  it('executes custom looping pipelineSteps order and retains 3x3 board in offline mode', async () => {
    const roster: PipelineStepSlot[] = [
      { id: 'a1', stage: 'uml_draft', model: 'coder-a:7b', label: 'Draft #1' },
      { id: 'a2', stage: 'ux_pre_layout', model: 'ux-model:7b', label: 'Grid Plan' },
      { id: 'a3', stage: 'ui_synthesize', model: 'coder-b:7b', label: 'Board UI' },
      { id: 'a4', stage: 'ux_post_tidy', model: 'ux-model:7b', label: 'UX Check #1' },
      { id: 'a5', stage: 'logic_synthesize', model: 'logic-model:14b', label: 'Game Rules' },
      { id: 'a6', stage: 'ux_post_tidy', model: 'ux-model:7b', label: 'UX Check #2' },
    ];

    const res = await runRecursiveAppPipeline({
      idea: 'Build a tic-tac-toe game for two players with dial push button controls and a simple grid x/o screen display.',
      config: { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' },
      pipelineSteps: roster,
      useLlm: false,
      streamThinking: false,
    });

    const executedCustom = res.stages.filter((s) => s.stage !== 'init' && s.stage !== 'materialize');
    assert.deepEqual(
      executedCustom.map((s) => s.slotId),
      roster.map((r) => r.id)
    );
    assert.deepEqual(
      executedCustom.map((s) => s.label),
      roster.map((r) => r.label)
    );
    assert.equal(res.bundle.widgets.filter((w) => w.id.startsWith('qt_cell_')).length, 9);
    assert.ok(res.bundle.widgets.some((w) => w.qtClass === 'QLabel'));
  });
});
