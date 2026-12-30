import assert from 'node:assert/strict';
import test from 'node:test';
import { createDiskFromDataset, putAtom6nf } from './datastore_6nf.ts';
import {
  CLEAN_STUDIO_APP_NAME,
  CLEAN_STUDIO_LISP,
  computeFlowStageStatuses,
  FLOW_STAGES,
  getContextualHints,
  isCleanProject,
} from './mc5d_flow_studio.ts';
import { createVoxelWorld } from './voxel_world.ts';

test('FLOW_STAGES defines the 6-stage progression from () Empty to TEST Publish', () => {
  assert.deepEqual(
    FLOW_STAGES.map((s) => s.id),
    ['empty', 'ai', 'layout', 'handlers', 'logic', 'test']
  );
});

test('isCleanProject detects untouched empty studio state and flips on edits', () => {
  const emptyDisk = createDiskFromDataset('empty');
  assert.equal(
    isCleanProject({
      appName: CLEAN_STUDIO_APP_NAME,
      widgets: [],
      handlers: [],
      lispCode: CLEAN_STUDIO_LISP,
      disk6nf: emptyDisk,
    }),
    true
  );

  const populatedDisk = putAtom6nf(emptyDisk, {
    entityType: 'sensor',
    entityId: 's1',
    attr: 'temp',
    value: '25',
    valueType: 'int',
  });

  assert.equal(
    isCleanProject({
      appName: CLEAN_STUDIO_APP_NAME,
      widgets: [],
      handlers: [],
      lispCode: CLEAN_STUDIO_LISP,
      disk6nf: populatedDisk,
    }),
    false
  );
});

test('computeFlowStageStatuses reflects live widgets, handlers, lisp, and 6NF state', () => {
  const world = createVoxelWorld('flat_world');
  const emptyDisk = createDiskFromDataset('empty');

  const initial = computeFlowStageStatuses({
    appName: CLEAN_STUDIO_APP_NAME,
    world,
    widgets: [],
    handlers: [],
    lispCode: '()',
    disk6nf: emptyDisk,
    vmOk: true,
  });

  assert.equal(initial.find((s) => s.id === 'empty')?.done, true);
  assert.equal(initial.find((s) => s.id === 'layout')?.done, false);
  assert.equal(initial.find((s) => s.id === 'handlers')?.done, false);
  assert.equal(initial.find((s) => s.id === 'logic')?.done, false);

  const active = computeFlowStageStatuses({
    appName: 'Greenhouse',
    world,
    widgets: [
      {
        id: 'b1',
        qtClass: 'QPushButton',
        label: 'Fan',
        x: 10,
        y: 10,
        w: 80,
        h: 32,
        action: '(emit 1)',
        value: 'ON',
        color: 'sky',
      },
    ],
    handlers: [
      {
        id: 'h1',
        widgetId: 'b1',
        event: 'onClick',
        label: 'Toggle Fan',
        fromState: 'BOOT',
        targetState: 'RUN',
        guardExpr: '1',
        blocks: [{ id: 'b0', kind: 'raw_lisp', rawExpr: '(emit 1)' }],
      },
    ],
    lispCode: '(emit 1)',
    disk6nf: emptyDisk,
    vmOk: true,
  });

  assert.equal(active.find((s) => s.id === 'ai')?.done, true);
  assert.equal(active.find((s) => s.id === 'layout')?.count, 1);
  assert.equal(active.find((s) => s.id === 'handlers')?.count, 1);
  assert.equal(active.find((s) => s.id === 'logic')?.done, true);
  assert.equal(active.find((s) => s.id === 'test')?.done, true);
});

test('getContextualHints adapts to Lisp, ASM, and 6NF JSON context', () => {
  const ifHints = getContextualHints('(if ', 'lisp');
  assert.ok(ifHints.some((h) => h.label === '>'));

  const asmHints = getContextualHints('EMIT R0', 'asm');
  assert.ok(asmHints.some((h) => h.label === 'LOADN'));

  const jsonHints = getContextualHints('{}', 'json');
  assert.ok(jsonHints.some((h) => h.label === 'int'));
});
