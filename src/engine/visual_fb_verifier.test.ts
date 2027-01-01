import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { buildHttpFb0ServerHeader, buildLiveLogicSummary } from './esp32_ide';
import { clampStageStep, normalizeStageSteps } from './ollama_config';
import { buildFb1FrameData } from './qt_fb1';
import { generateWysiwygCode, type QtCanvasWidget } from './qt_wysiwyg';
import { runRecursiveAppPipeline } from './recursive_pipeline';
import {
  applyLlmVisualVerification,
  applyVisualWidgetFixes,
  buildDevFbHttpPayload,
  buildDeterministicVisualReport,
} from './visual_fb_verifier';

const SAMPLE_WIDGETS: QtCanvasWidget[] = [
  {
    id: 'w_btn_oob',
    qtClass: 'QPushButton',
    label: 'Go',
    value: '',
    x: 200,
    y: 230,
    w: 90,
    h: 18,
    color: 'sky',
    action: '(emit 1)',
  },
  {
    id: 'w_lbl_ok',
    qtClass: 'QLabel',
    label: 'Status',
    value: 'OK',
    x: 10,
    y: 24,
    w: 100,
    h: 24,
    color: 'emerald',
    action: '',
  },
];

test('normalizeStageSteps clamps per-stage recursion counts safely into 1..5', () => {
  assert.equal(clampStageStep(0), 1);
  assert.equal(clampStageStep(99), 5);
  assert.equal(clampStageStep(3.4), 3);

  const norm = normalizeStageSteps({
    uml_draft: 0,
    uml_critique: 7,
    ui_synthesize: 2,
    logic_synthesize: -4,
    data_synthesize: 3,
    visual_verify: 4,
  });
  assert.deepEqual(norm, {
    uml_draft: 1,
    uml_critique: 5,
    ux_pre_layout: 1,
    ui_synthesize: 2,
    logic_synthesize: 1,
    ux_post_tidy: 1,
    data_synthesize: 3,
    visual_verify: 4,
    multimedia_architect: 1,
    edge_compute_architect: 1,
  });
});

test('visual verifier detects OOB + small tap target and applies clamped widget fixes', () => {
  const fb1 = buildFb1FrameData(DEFAULT_ESP32_CONFIG, SAMPLE_WIDGETS, 'Test', 0);
  const report = buildDeterministicVisualReport(DEFAULT_ESP32_CONFIG, SAMPLE_WIDGETS, fb1);
  assert.equal(report.verdict, 'fail');
  assert.ok(report.issues.length >= 2);
  assert.ok(report.fixes.some((f) => f.widgetId === 'w_btn_oob'));

  const fixed = applyVisualWidgetFixes(SAMPLE_WIDGETS, report.fixes, DEFAULT_ESP32_CONFIG);
  const fixedBtn = fixed.find((w) => w.id === 'w_btn_oob')!;
  assert.ok(fixedBtn.x + fixedBtn.w <= 240);
  assert.ok(fixedBtn.y + fixedBtn.h <= 240);
  assert.ok(fixedBtn.h >= 24);

  const payload = buildDevFbHttpPayload(DEFAULT_ESP32_CONFIG, fixed, fb1, 'DemoApp', '42');
  assert.equal(payload.appName, 'DemoApp');
  assert.equal(payload.widgets.length, 2);

  const llmApplied = applyLlmVisualVerification(
    {
      verdict: 'pass',
      score: 94,
      summary: 'Clean layout after clamping.',
      reasoning: 'No overlap observed.',
      issues: [],
      widgetFixes: [{ widgetId: 'w_lbl_ok', x: 12, y: 26, w: 110, h: 26 }],
    },
    report,
    'qwen2.5vl:7b',
    true
  );
  assert.equal(llmApplied.source, 'llm_vision');
  assert.equal(llmApplied.score, 94);
  assert.equal(llmApplied.model, 'qwen2.5vl:7b');
  assert.equal(llmApplied.fixes[0].widgetId, 'w_lbl_ok');
});

test('HTTP /dev/fb wrappers embed keyboard and mouse handlers plus POST /input', () => {
  const summary = buildLiveLogicSummary({
    mode: 'lisp',
    lispSource: '(define ui_name "DemoApp")\n(emit 1)',
    asmSource: 'LOADI R0 1\nEMIT R0\nHALT',
    output: ['1'],
    cycles: 3,
    heapCells: 0,
    errors: [],
    fallbackName: 'DemoApp',
  });
  const header = buildHttpFb0ServerHeader(DEFAULT_ESP32_CONFIG, summary, 'ap');
  assert.match(header, /cqnl_http\.on\("\/input", HTTP_POST/);
  assert.match(header, /addEventListener\('mousemove'/);
  assert.match(header, /addEventListener\('mousedown'/);
  assert.match(header, /addEventListener\('keydown'/);
  assert.match(header, /addEventListener\('keyup'/);

  const qtOut = generateWysiwygCode(SAMPLE_WIDGETS, 'DemoApp', DEFAULT_ESP32_CONFIG.profile);
  assert.match(qtOut.html, /\/input/);
  assert.match(qtOut.html, /addEventListener\('click'/);
  assert.match(qtOut.html, /addEventListener\('keydown'/);
});

test('runRecursiveAppPipeline honors per-stage recursive steps and produces visualReport offline', async () => {
  const result = await runRecursiveAppPipeline({
    idea: 'Rotary dial temperature controller with push button',
    config: DEFAULT_ESP32_CONFIG,
    stageSteps: {
      uml_draft: 2,
      uml_critique: 2,
      ui_synthesize: 2,
      logic_synthesize: 2,
      data_synthesize: 2,
      visual_verify: 2,
    },
    useLlm: false,
    streamThinking: false,
  });

  assert.equal(result.stageSteps.uml_draft, 2);
  assert.equal(result.stageSteps.visual_verify, 2);
  assert.ok(result.visualReport);
  assert.ok(result.stages.some((s) => s.stage === 'visual_verify'));
  assert.ok(result.stages.filter((s) => s.stage === 'uml_draft').length === 2);
  assert.ok(result.stages.filter((s) => s.stage === 'ui_synthesize').length === 2);
  assert.ok(result.stages.filter((s) => s.stage === 'logic_synthesize').length === 2);
  assert.ok(result.stages.filter((s) => s.stage === 'data_synthesize').length === 2);
  assert.ok(result.stages.filter((s) => s.stage === 'visual_verify').length === 2);
});
