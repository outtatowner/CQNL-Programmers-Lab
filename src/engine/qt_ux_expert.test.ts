import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ESP32_CONFIG } from './esp32s3.ts';
import type { QtLispHandler } from './lisp_handlers.ts';
import type { QtCanvasWidget } from './qt_wysiwyg.ts';
import {
  applyLlmUxPostTidy,
  applyLlmUxPrePlan,
  buildDeterministicUxPrePlan,
  runDeterministicUxPostTidy,
  scoreUxHealth,
} from './qt_ux_expert.ts';

function makeWidget(overrides: Partial<QtCanvasWidget> & { id: string }): QtCanvasWidget {
  return {
    qtClass: 'QPushButton',
    label: 'Btn',
    value: '',
    action: '(emit 1)',
    color: 'sky',
    x: 12,
    y: 12,
    w: 96,
    h: 32,
    ...overrides,
  };
}

test('buildDeterministicUxPrePlan adapts to OLED, round dial, and multi-page TFT displays', () => {
  const oledPlan = buildDeterministicUxPrePlan(
    { ...DEFAULT_ESP32_CONFIG, profile: 'ssd1306_128' },
    'Tiny Temp HUD'
  );
  assert.equal(oledPlan.theme, 'compact_hud');
  assert.equal(oledPlan.density, 'dense');
  assert.equal(oledPlan.useTabs, false);

  const roundPlan = buildDeterministicUxPrePlan(
    { ...DEFAULT_ESP32_CONFIG, profile: 'gc9a01_240' },
    'Round Dial Gauge'
  );
  assert.equal(roundPlan.theme, 'round_dial');
  assert.ok(roundPlan.safeMarginPx >= 24);

  const consolePlan = buildDeterministicUxPrePlan(
    { ...DEFAULT_ESP32_CONFIG, profile: 'ili9341_320' },
    'Network Monitoring Dashboard Console'
  );
  assert.equal(consolePlan.theme, 'multipage_console');
  assert.equal(consolePlan.useTabs, true);
  assert.ok(consolePlan.recommendedTabs.length >= 2);
});

test('runDeterministicUxPostTidy fixes bounds, overlap, touch height, font, verbose labels, accent, and reports wiring', () => {
  const config = { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' as const };
  const widgets: QtCanvasWidget[] = [
    makeWidget({
      id: 'b_apply',
      label: 'Apply Configuration Changes Now',
      color: 'slate',
      x: 10,
      y: 10,
      w: 120,
      h: 18,
      fontSize: 40,
      action: '',
    }),
    makeWidget({
      id: 'b_reset',
      label: 'Reset System',
      color: 'sky',
      x: 15,
      y: 14,
      w: 110,
      h: 22,
    }),
    makeWidget({
      id: 'lcd_oob',
      qtClass: 'QLCDNumber',
      label: 'Temp',
      value: '25',
      action: '',
      color: 'emerald',
      x: 210,
      y: 220,
      w: 80,
      h: 40,
    }),
  ];
  const handlers: QtLispHandler[] = [
    {
      id: 'h_ghost',
      widgetId: 'missing_widget',
      event: 'onClick',
      label: 'Ghost Click',
      fromState: 'IDLE',
      targetState: 'ACTIVE',
      guardExpr: '1',
      blocks: [{ id: 'blk_1', kind: 'emit', value: '1' }],
    },
  ];

  const tidy = runDeterministicUxPostTidy(config, widgets, handlers);
  assert.ok(tidy.boundsFixes >= 1);
  assert.ok(tidy.overlapFixes >= 1);
  assert.ok(tidy.touchFixes >= 1);
  assert.ok(tidy.labelFixes >= 1);
  assert.ok(tidy.fontFixes >= 1);
  assert.ok(tidy.accentFixes >= 1);
  assert.deepEqual(tidy.danglingHandlerIds, ['h_ghost']);
  assert.ok(tidy.unwiredInteractiveIds.includes('b_apply'));
  assert.ok(tidy.scoreAfter > tidy.scoreBefore);

  const resetBtn = tidy.widgets.find((w) => w.id === 'b_reset')!;
  assert.equal(resetBtn.color, 'rose');

  const lcd = tidy.widgets.find((w) => w.id === 'lcd_oob')!;
  assert.ok(lcd.x + lcd.w <= 240);
  assert.ok(lcd.y + lcd.h <= 240);

  const applyBtn = tidy.widgets.find((w) => w.id === 'b_apply')!;
  assert.ok(applyBtn.h >= 28);
  assert.ok((applyBtn.fontSize ?? 10) <= 28);
  assert.ok(applyBtn.label.length <= 16);
});

test('applyLlmUxPrePlan and applyLlmUxPostTidy clamp and sanitize LLM suggestions', () => {
  const config = { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' as const };
  const basePlan = buildDeterministicUxPrePlan(config, 'Sensor');
  const mergedPlan = applyLlmUxPrePlan(
    {
      theme: 'instrument',
      density: 'airy',
      gridUnit: 99,
      baseFontSize: 2,
      rationale: 'Keep KPI bold and legible.',
    },
    basePlan,
    'qwen2.5-coder:7b'
  );
  assert.equal(mergedPlan.source, 'llm');
  assert.equal(mergedPlan.gridUnit, 12);
  assert.equal(mergedPlan.baseFontSize, 7);

  const widgets = [makeWidget({ id: 'w1', x: 8, y: 8, w: 80, h: 32 })];
  const baseTidy = runDeterministicUxPostTidy(config, widgets, []);
  const mergedTidy = applyLlmUxPostTidy(
    {
      summary: 'Aligned primary action button.',
      widgetUpdates: [{ id: 'w1', x: 500, y: 500, w: 120, h: 40, color: 'emerald', label: 'Go Live' }],
    },
    baseTidy,
    config,
    [],
    'qwen2.5-coder:7b'
  );
  assert.equal(mergedTidy.source, 'llm');
  const w1 = mergedTidy.widgets[0];
  assert.ok(w1.x + w1.w <= 240);
  assert.ok(w1.y + w1.h <= 240);
  assert.equal(w1.color, 'emerald');
  assert.equal(w1.label, 'Go Live');
  assert.ok(scoreUxHealth(config, mergedTidy.widgets) >= 80);
});
