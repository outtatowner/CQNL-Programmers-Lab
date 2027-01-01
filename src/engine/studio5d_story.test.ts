import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addStoryBeat,
  applyStoryEasing,
  autoGenerateStoryFromScene,
  createEmptyStory,
  deleteStoryBeat,
  duplicateStoryBeat,
  exportStoryJson,
  exportStoryMarkdown,
  getStoryTotalDurationMs,
  importStoryJson,
  makeStoryBeatId,
  reorderStoryBeat,
  sampleStoryAtElapsed,
  updateStoryBeat,
} from './studio5d_story';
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
