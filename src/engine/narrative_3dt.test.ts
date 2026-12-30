import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { createDiskFromDataset } from './datastore_6nf';
import { createQuadbitLattice } from './quadbit_5d';
import {
  buildNarrative3dtTimeline,
  evaluateNarrativeCompletion,
  exportNarrativeMarkdown,
  sampleNarrativeAtTime,
  type Narrative3dtInput,
} from './narrative_3dt';

function makeBaseInput(): Narrative3dtInput {
  return {
    appName: 'Empty () App',
    ideaPrompt: '',
    config: { ...DEFAULT_ESP32_CONFIG, pins: { ...DEFAULT_ESP32_CONFIG.pins } },
    widgets: [],
    handlers: [],
    lispCode: '(emit ())',
    asmLines: ['PRINT 0', 'HALT'],
    cycles: 2,
    heapCells: 0,
    vmOutput: ['()'],
    disk: createDiskFromDataset('empty'),
    quadbitLattice: createQuadbitLattice('mesh_wave', 'test', 0),
    checksumHex: '0xAABBCCDD',
    flashFileCount: 33,
    fsmStateId: 'BOOT',
  };
}

test('buildNarrative3dtTimeline produces 7 ordered chapters across () from t=0 to t=6', () => {
  const tl = buildNarrative3dtTimeline(makeBaseInput());
  assert.equal(tl.chapters.length, 7);
  assert.equal(tl.isEmptyApp, true);
  assert.equal(tl.chapters[0].t, 0);
  assert.equal(tl.chapters[0].symbol, '()');
  assert.equal(tl.chapters[6].t, 6);
  assert.equal(tl.chapters[6].phase, 'seal');

  for (let i = 1; i < tl.chapters.length; i += 1) {
    assert.ok(tl.chapters[i].worldX > tl.chapters[i - 1].worldX);
  }
});

test('sampleNarrativeAtTime clamps bounds and smoothly interpolates camera & pulse', () => {
  const tl = buildNarrative3dtTimeline(makeBaseInput());
  const start = sampleNarrativeAtTime(tl, -3);
  assert.equal(start.t, 0);
  assert.equal(start.activeIndex, 0);
  assert.equal(start.progressPct, 0);

  const mid = sampleNarrativeAtTime(tl, 2.5);
  assert.equal(mid.floorIndex, 2);
  assert.equal(mid.ceilIndex, 3);
  assert.ok(mid.pulseX > tl.chapters[2].worldX && mid.pulseX < tl.chapters[3].worldX);
  assert.ok(mid.progressPct > 35 && mid.progressPct < 50);

  const end = sampleNarrativeAtTime(tl, 99);
  assert.equal(end.t, 6);
  assert.equal(end.activeIndex, 6);
  assert.equal(end.progressPct, 100);
});

test('populated app projects widgets, handlers, and 6NF atoms onto 3D+t chapters', () => {
  const input = makeBaseInput();
  input.appName = 'Deck Thermostat';
  input.ideaPrompt = 'Track room temperature and toggle heater relay.';
  input.widgets = [
    {
      id: 'temp_lcd',
      qtClass: 'QLCDNumber',
      label: 'Temp',
      value: '22',
      x: 16,
      y: 20,
      w: 120,
      h: 48,
      action: 'read_temp',
      color: 'emerald',
    },
  ];
  input.disk = createDiskFromDataset('thermostat_log');

  const tl = buildNarrative3dtTimeline(input);
  assert.equal(tl.isEmptyApp, false);
  assert.equal(tl.chapters[2].populated, true);
  assert.equal(tl.chapters[2].artifacts[0].label, 'temp_lcd');
  assert.equal(tl.chapters[5].populated, true);
  assert.ok(tl.chapters[5].artifacts.length >= 2);
});

test('evaluateNarrativeCompletion and exportNarrativeMarkdown include checks and notes', () => {
  const tl = buildNarrative3dtTimeline(makeBaseInput());
  const comp = evaluateNarrativeCompletion(tl, ['ch-0-origin', 'ch-2-form', 'unknown']);
  assert.equal(comp.checkedCount, 2);
  assert.equal(comp.totalCount, 7);
  assert.equal(comp.percent, 29);

  const md = exportNarrativeMarkdown(tl, ['ch-0-origin'], {
    'ch-0-origin': {
      chapterId: 'ch-0-origin',
      text: 'Verified ST7789 wiring on breadboard.',
      updatedAtIso: '2026-12-29T00:00:00.000Z',
    },
  });
  assert.match(md, /\[x\] t=0/);
  assert.match(md, /Verified ST7789 wiring/);
  assert.match(md, /0xAABBCCDD/);
});
