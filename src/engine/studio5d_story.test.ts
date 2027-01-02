import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addStoryBeat,
  applyStoryEasing,
  autoGenerateStoryFromScene,
  buildExplainContextDigest,
  createEmptyStory,
  deleteStoryBeat,
  duplicateStoryBeat,
  exportStoryJson,
  exportStoryMarkdown,
  getStoryTotalDurationMs,
  importStoryJson,
  makeStoryBeatId,
  normalizeAiExplainStory,
  removeVisualStoryFromUmlModel,
  reorderStoryBeat,
  sampleStoryAtElapsed,
  synthesizeExplainStoryDeterministic,
  updateStoryBeat,
  upsertVisualStoryOnUmlModel,
} from './studio5d_story';
import { createUmlPreset } from './uml_to_scheme';
import { mergeUmlModelAdditive } from './pipeline_state';
import { createVoxelWorld, setVoxel } from './voxel_world';

test('story beat CRUD, duplicate, reorder, and total duration', () => {
  let story = createEmptyStory('Thermostat');
  const b1 = {
    id: makeStoryBeatId(story),
    title: 'Origin',
    caption: 'Start here',
    durationMs: 2000,
    easing: 'smoothstep' as const,
    cameraPos: [0, 5, 10] as [number, number, number],
    cameraTarget: [0, 0, 0] as [number, number, number],
    epochT: 0 as const,
    focusBlockKeys: ['0:0:0:0'],
    focusTubeIds: [],
  };
  story = addStoryBeat(story, b1);
  story = addStoryBeat(story, {
    ...b1,
    id: makeStoryBeatId(story),
    title: 'Sensor',
    durationMs: 3000,
    cameraPos: [10, 5, 10],
  });
  assert.equal(story.beats.length, 2);
  assert.equal(getStoryTotalDurationMs(story), 5000);

  story = updateStoryBeat(story, b1.id, { title: 'Origin Updated' });
  assert.equal(story.beats[0].title, 'Origin Updated');

  story = reorderStoryBeat(story, b1.id, 'down');
  assert.equal(story.beats[1].id, b1.id);

  story = duplicateStoryBeat(story, b1.id);
  assert.equal(story.beats.length, 3);
  assert.match(story.beats[2].title, /\(copy\)$/);

  story = deleteStoryBeat(story, b1.id);
  assert.equal(story.beats.length, 2);
});

test('easing and deterministic camera interpolation across beats', () => {
  assert.equal(applyStoryEasing(0, 'smoothstep'), 0);
  assert.equal(applyStoryEasing(1, 'smoothstep'), 1);
  assert.equal(applyStoryEasing(0.5, 'linear'), 0.5);
  assert.equal(applyStoryEasing(0.5, 'easeInOutCubic'), 0.5);

  let story = createEmptyStory('CamTest');
  story = addStoryBeat(story, {
    id: 'beat_1',
    title: 'A',
    caption: '',
    durationMs: 2000,
    easing: 'linear',
    cameraPos: [0, 0, 0],
    cameraTarget: [0, 0, 0],
    epochT: 0,
    focusBlockKeys: [],
    focusTubeIds: [],
  });
  story = addStoryBeat(story, {
    id: 'beat_2',
    title: 'B',
    caption: '',
    durationMs: 2000,
    easing: 'linear',
    cameraPos: [10, 20, 30],
    cameraTarget: [2, 4, 6],
    epochT: 1,
    focusBlockKeys: [],
    focusTubeIds: [],
  });

  const mid = sampleStoryAtElapsed(story, 1000);
  assert.equal(mid.beatIndex, 0);
  assert.deepEqual(mid.cameraPos, [5, 10, 15]);
  assert.deepEqual(mid.cameraTarget, [1, 2, 3]);
});

test('autoGenerateStoryFromScene and JSON / Markdown round-trip', () => {
  let world = createVoxelWorld('flat_world');
  world = setVoxel(world, 0, 0, 0, 0, 1);
  world = setVoxel(world, 0, 3, 0, 0, 2);
  world = setVoxel(world, 0, 0, 0, 3, 4);

  const story = autoGenerateStoryFromScene(world, 'LabDemo', {
    epochT: 0,
    lispSnippet: '(emit 42)',
    asmSnippet: 'LOADN R0, 42\nHALT',
  });
  assert.ok(story.beats.length >= 2);
  assert.equal(story.schema, 'cqnl.studio5d.story.v1');

  const json = exportStoryJson(story);
  const restored = importStoryJson(json);
  assert.ok(restored);
  assert.equal(restored!.beats.length, story.beats.length);
  assert.equal(restored!.title, story.title);

  const md = exportStoryMarkdown(story);
  assert.match(md, /# LabDemo — 5D Visual Story/);
  assert.match(md, /## 1\./);
  assert.equal(importStoryJson('not json'), null);
});

test('synthesizeExplainStoryDeterministic builds scope- and question-aware walk with sensor & timing notes', () => {
  let world = createVoxelWorld('flat_world');
  world = setVoxel(world, 0, 0, 0, 0, 1);
  world = setVoxel(world, 0, 3, 0, 0, 2);
  world = setVoxel(world, 0, 0, 0, 3, 5);

  const uml = createUmlPreset('empty');
  const digest = buildExplainContextDigest(world, 'ThermalGuard', {
    question: 'How does the NTC sensor debounce into 6NF?',
    scopeLabel: 'ThermalGuard · Epoch t=0',
    epochT: 0,
    widgets: [
      {
        id: 'w_ntc',
        qtClass: 'QLCDNumber',
        label: 'Temp C',
        value: '24',
        x: 10,
        y: 10,
        w: 100,
        h: 40,
        partId: 'thermistor_ntc',
        action: '(emit 24)',
        color: 'sky',
      },
    ],
    umlModel: uml,
  });
  assert.equal(digest.appName, 'ThermalGuard');
  assert.equal(digest.epochT, 0);
  assert.ok(Array.isArray(digest.blocks) && digest.blocks.length >= 3);

  const story = synthesizeExplainStoryDeterministic(world, 'ThermalGuard', {
    question: 'How does the NTC sensor debounce into 6NF?',
    scopeLabel: 'ThermalGuard · Epoch t=0',
    epochT: 0,
    widgets: [
      {
        id: 'w_ntc',
        qtClass: 'QLCDNumber',
        label: 'Temp C',
        value: '24',
        x: 10,
        y: 10,
        w: 100,
        h: 40,
        partId: 'thermistor_ntc',
        action: '(emit 24)',
        color: 'sky',
      },
    ],
    lispSnippet: '(define threshold 40)\n(emit threshold)',
    umlModel: uml,
  });

  assert.equal(story.source, 'deterministic_explain');
  assert.equal(story.question, 'How does the NTC sensor debounce into 6NF?');
  assert.ok(story.beats.length >= 3);
  assert.ok(story.beats.some((b) => (b.sensorNote ?? '').includes('thermistor_ntc')));
  assert.ok(story.beats.some((b) => Boolean(b.timingNote)));

  const restored = importStoryJson(exportStoryJson(story));
  assert.ok(restored);
  assert.equal(restored!.question, story.question);
  assert.equal(restored!.scopeLabel, story.scopeLabel);
  assert.equal(restored!.source, 'deterministic_explain');
  assert.equal(restored!.beats[0].sensorNote, story.beats[0].sensorNote);
  assert.equal(restored!.beats[0].timingNote, story.beats[0].timingNote);

  const md = exportStoryMarkdown(story);
  assert.match(md, /Sensor \/ Hardware:/);
  assert.match(md, /Timing \/ Schedule:/);
});

test('normalizeAiExplainStory validates LLM output and falls back cleanly on empty payload', () => {
  let world = createVoxelWorld('flat_world');
  world = setVoxel(world, 0, 0, 0, 0, 1);
  world = setVoxel(world, 0, 2, 0, 0, 3);

  const fallback = normalizeAiExplainStory({}, world, 'Demo', {
    question: 'Explain timing',
    epochT: 0,
  });
  assert.equal(fallback.source, 'deterministic_explain');
  assert.ok(fallback.beats.length >= 2);

  const normalized = normalizeAiExplainStory(
    {
      title: 'Debounced Sensor Timing Walk',
      beats: [
        {
          title: 'Capture Sample',
          caption: 'Reads thermistor_ntc at 10 Hz into Q16.16 register.',
          durationMs: 3500,
          epochT: 0,
          focusBlockKeys: ['0:0:0:0', 'bogus:9:9:9'],
          sensorNote: 'ADC1_CH0 · thermistor_ntc',
          timingNote: '100 ms sample period',
          codePeek: { kind: 'lisp', snippet: '(emit adc_raw)' },
        },
      ],
    },
    world,
    'Demo',
    { question: 'Explain timing', epochT: 0 }
  );
  assert.equal(normalized.source, 'ai_explain');
  assert.equal(normalized.title, 'Debounced Sensor Timing Walk');
  assert.equal(normalized.beats.length, 1);
  assert.equal(normalized.beats[0].sensorNote, 'ADC1_CH0 · thermistor_ntc');
  assert.equal(normalized.beats[0].timingNote, '100 ms sample period');
  assert.deepEqual(normalized.beats[0].focusBlockKeys, ['0:0:0:0']);
});

test('UML model stores, updates, removes, and additively preserves visualStories', () => {
  let world = createVoxelWorld('flat_world');
  world = setVoxel(world, 0, 0, 0, 0, 1);

  const story = synthesizeExplainStoryDeterministic(world, 'SensorNode', {
    question: 'Trace boot sequence timing',
    epochT: 0,
  });

  let model = createUmlPreset('empty');
  model = upsertVisualStoryOnUmlModel(model, story);
  assert.equal(model.visualStories?.length, 1);
  assert.equal(model.visualStories![0].id, story.id);

  // Upsert with same id replaces in place rather than duplicating
  const updatedStory = { ...story, title: 'Updated Boot Walk' };
  model = upsertVisualStoryOnUmlModel(model, updatedStory);
  assert.equal(model.visualStories?.length, 1);
  assert.equal(model.visualStories![0].title, 'Updated Boot Walk');

  // Additive merge preserves visualStories even when incoming UML model has none
  const incoming = createUmlPreset('empty');
  const merged = mergeUmlModelAdditive(model, incoming);
  assert.equal(merged.visualStories?.length, 1);
  assert.equal(merged.visualStories![0].title, 'Updated Boot Walk');

  const removed = removeVisualStoryFromUmlModel(merged, story.id);
  assert.equal(removed.visualStories?.length, 0);
});
