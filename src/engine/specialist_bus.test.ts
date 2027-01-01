import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import {
  appendDebugLog,
  buildDebugLogFilename,
  countDebugLogByLevel,
  filterDebugLog,
  formatDebugLogText,
  type PipelineDebugLogEntry,
} from './pipeline_debug_log';
import { runRecursiveAppPipeline } from './recursive_pipeline';
import {
  composePeerContext,
  createSpecialistBlackboard,
  getAllSpecialistIds,
  getPeerChannel,
  markArtifactsProduced,
  recordHandoff,
  validateFullSpecialistMesh,
} from './specialist_bus';

test('specialist mesh defines a dedicated interface for every 10x9 peer pair', () => {
  const validation = validateFullSpecialistMesh();
  assert.equal(validation.ok, true, `Missing interfaces: ${validation.missing.join(', ')}`);

  const ids = getAllSpecialistIds();
  assert.equal(ids.length, 10);
  let channelCount = 0;
  for (const from of ids) {
    for (const to of ids) {
      if (from === to) {
        assert.equal(getPeerChannel(from, to), undefined);
        continue;
      }
      const ch = getPeerChannel(from, to);
      assert.ok(ch, `Expected channel ${from} -> ${to}`);
      assert.ok(ch.purpose.length > 10);
      assert.ok(ch.artifactsFromPeer.length >= 1);
      channelCount += 1;
    }
  }
  assert.equal(channelCount, 90);
});

test('composePeerContext passes right peer artifacts in arbitrary looping order', () => {
  const board = createSpecialistBlackboard('Tic-Tac-Toe 3x3 board game', DEFAULT_ESP32_CONFIG);
  board.widgets = [
    {
      id: 'cell_0',
      label: ' ',
      qtClass: 'QPushButton',
      x: 10,
      y: 40,
      w: 50,
      h: 50,
      action: 'cell_0_click',
      value: ' ',
      color: 'emerald',
      partId: 'tactile_button',
    },
  ];
  board.critiqueNotes = {
    score: 82,
    ratified: false,
    summary: 'Needs explicit win/draw reset transition.',
    openQuestions: ['Should Draw auto-reset?'],
    resolvedIssues: ['Split datum/factum story'],
  };
  board.uxTidyReport = {
    widgets: board.widgets,
    scoreBefore: 72,
    scoreAfter: 90,
    overlapFixes: 1,
    boundsFixes: 0,
    touchFixes: 0,
    labelFixes: 0,
    accentFixes: 0,
    fontFixes: 0,
    changedCount: 1,
    danglingHandlerIds: ['ghost_btn'],
    unwiredInteractiveIds: ['cell_0'],
    actions: [{ widgetId: 'cell_0', kind: 'overlap', message: 'Tightened spacing' }],
    summary: 'Tidied grid spacing',
    source: 'deterministic',
  };
  board.visualReport = {
    verdict: 'warn',
    score: 78,
    summary: 'Reset label clipped at right bezel',
    issues: [{ severity: 'warn', message: 'btn_reset clipped' }],
    fixes: [{ widgetId: 'cell_0', x: 12, y: 42, w: 48, h: 48 }],
    source: 'deterministic',
    checkedAt: '2026-12-31T00:00:00.000Z',
  };

  markArtifactsProduced(board, 'uml_critique', ['critique_notes']);
  markArtifactsProduced(board, 'ui_synthesize', ['widgets']);
  markArtifactsProduced(board, 'ux_post_tidy', ['ux_tidy']);
  markArtifactsProduced(board, 'visual_verify', ['visual_report']);

  // Loop back: logic_synthesize should see critique openQuestions, unwired cell_0, and visual warning
  const forLogic = composePeerContext('logic_synthesize', board);
  assert.ok(forLogic.promptBlock.includes('from uml_critique'));
  assert.ok(forLogic.promptBlock.includes('Should Draw auto-reset?'));
  assert.ok(forLogic.promptBlock.includes('from ux_post_tidy'));
  assert.ok(forLogic.promptBlock.includes('cell_0'));
  assert.ok(forLogic.promptBlock.includes('from visual_verify'));
  assert.ok(forLogic.promptBlock.includes('btn_reset clipped'));

  // Loop back: ui_synthesize should see ux_tidy unwired/dangling and visual fixes
  const forUi = composePeerContext('ui_synthesize', board);
  assert.ok(forUi.promptBlock.includes('from ux_post_tidy'));
  assert.ok(forUi.promptBlock.includes('from visual_verify'));
  assert.ok(forUi.promptBlock.includes('fixes=1'));

  // Loop back: uml_draft should receive critique, ux_tidy, ui, and visual feedback
  const forDraft = composePeerContext('uml_draft', board);
  const peers = forDraft.activePeers.map((p) => p.from);
  assert.ok(peers.includes('uml_critique'));
  assert.ok(peers.includes('ux_post_tidy'));
  assert.ok(peers.includes('visual_verify'));

  const h = recordHandoff(board, 'visual_verify', 'ux_post_tidy', ['visual_report'], 'Send fix', 'slot_9');
  assert.equal(h.seq, 1);
  assert.equal(board.handoffs.length, 1);
});

test('appendDebugLog is strictly append-only and formats error/info/out cleanly', () => {
  let log: PipelineDebugLogEntry[] = [];
  const snap0 = log;
  log = appendDebugLog(log, 'info', 'init', 'Started pipeline');
  const snap1 = log;
  log = appendDebugLog(log, 'out', 'ui_synthesize', 'Bound 13 widgets', { slotId: 'slot_ui', model: 'coder:7b' });
  log = appendDebugLog(log, 'error', 'visual_verify', 'Ollama unreachable (503)', { detail: 'Using deterministic fallback' });

  assert.equal(snap0.length, 0);
  assert.equal(snap1.length, 1);
  assert.equal(log.length, 3);
  assert.deepEqual(
    log.map((e) => e.seq),
    [1, 2, 3]
  );
  assert.deepEqual(countDebugLogByLevel(log), { all: 3, info: 1, out: 1, error: 1 });
  assert.equal(filterDebugLog(log, 'error').length, 1);
  assert.equal(filterDebugLog(log, 'out').length, 1);
  assert.equal(filterDebugLog(log, 'info').length, 1);

  const text = formatDebugLogText(log, {
    idea: 'Tic-Tac-Toe 3x3',
    chip: 'esp32_s3',
    profile: 'st7789_240',
    modelLabel: 'coder:7b',
  });
  assert.match(text, /# Entries: 3 \(INFO=1, OUT=1, ERROR=1\)/);
  assert.match(text, /\[INFO \]/);
  assert.match(text, /\[OUT  \]/);
  assert.match(text, /\[ERROR\]/);
  assert.match(text, /ui_synthesize#slot_ui\] \(coder:7b\)/);
  assert.match(text, /\| Using deterministic fallback/);

  const fname = buildDebugLogFilename('Tic-Tac-Toe 3x3!');
  assert.match(fname, /^cqnl-debug-tic-tac-toe-3x3-.*\.log$/);
});

test('runRecursiveAppPipeline records handoffs and gates debug log on debugLog flag', async () => {
  const customSteps = [
    { id: 's1', stage: 'uml_draft' as const, enabled: true },
    { id: 's2', stage: 'ui_synthesize' as const, enabled: true },
    { id: 's3', stage: 'visual_verify' as const, enabled: true },
    { id: 's4', stage: 'ux_post_tidy' as const, enabled: true },
  ];

  const streamed: PipelineDebugLogEntry[] = [];
  const resOn = await runRecursiveAppPipeline({
    idea: 'Tic-Tac-Toe 3x3 game board',
    config: DEFAULT_ESP32_CONFIG,
    pipelineSteps: customSteps,
    useLlm: false,
    debugLog: true,
    onDebugLog: (e) => streamed.push(e),
  });

  assert.equal(resOn.debugLogEnabled, true);
  assert.equal(resOn.debugLogEntries.length, streamed.length);
  assert.ok(resOn.debugLogEntries.length >= 10);
  assert.ok(resOn.debugLogEntries.some((e) => e.level === 'info'));
  assert.ok(resOn.debugLogEntries.some((e) => e.level === 'out'));
  // Every slot + final materialize handoff recorded
  assert.equal(resOn.handoffs.length, customSteps.length + 1);
  assert.equal(resOn.handoffs[resOn.handoffs.length - 1].to, 'materialize');
  // ux_post_tidy received visual_report from visual_verify before materializing
  const tidyHandoff = resOn.handoffs.find((h) => h.to === 'ux_post_tidy');
  assert.ok(tidyHandoff?.artifacts.includes('visual_report'));

  const resOff = await runRecursiveAppPipeline({
    idea: 'Tic-Tac-Toe 3x3 game board',
    config: DEFAULT_ESP32_CONFIG,
    pipelineSteps: customSteps,
    useLlm: false,
    debugLog: false,
  });
  assert.equal(resOff.debugLogEnabled, false);
  assert.equal(resOff.debugLogEntries.length, 0);
  assert.equal(resOff.handoffs.length, customSteps.length + 1);
});

test('composePeerContext injects ESP32-P4 capabilities and multimedia/edge-compute artifacts', () => {
  const board = createSpecialistBlackboard('1080p camera dash with PIE SIMD detection', {
    ...DEFAULT_ESP32_CONFIG,
    chip: 'esp32_p4',
    profile: 'mipi_dsi_1024x600',
    psramMb: 32,
    flashMb: 32,
    fullQtMode: true,
    companionC6: true,
    stripDma: false,
  });
  board.mediaPipelineSummary = 'MIPI-CSI -> ISP -> H.264 + double-buffered PSRAM /dev/fb1';
  board.edgeComputeSummary = 'HP0=CSI/H.264, HP1=Full Qt<T>/PIE, LP0=C6 SDIO bridge';
  markArtifactsProduced(board, 'multimedia_architect', ['media_pipeline']);
  markArtifactsProduced(board, 'edge_compute_architect', ['edge_compute_plan']);

  const ctx = composePeerContext('ui_synthesize', board);
  assert.ok(ctx.promptBlock.includes('32MB PSRAM'));
  assert.ok(ctx.promptBlock.includes('MIPI-DSI'));
  assert.ok(ctx.promptBlock.includes('PPA 2D-DMA'));
  assert.ok(ctx.promptBlock.includes('Full Qt<T>'));
  assert.ok(ctx.promptBlock.includes('8-slot EPOC Planet'));
  assert.ok(ctx.promptBlock.includes('C6 companion SDIO'));
  assert.ok(ctx.promptBlock.includes('from multimedia_architect'));
  assert.ok(ctx.promptBlock.includes('from edge_compute_architect'));
});

