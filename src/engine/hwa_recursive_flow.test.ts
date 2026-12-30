import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { createSeededHwaStore } from './hwa_cons';
import type { QtLispHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';
import { createVoxelWorld } from './voxel_world';
import {
  buildRecursiveHwaFlow,
  getFlowChildCount,
  resolveFlowNodeForVoxel,
  resolveFlowPath,
} from './hwa_recursive_flow';

test('buildRecursiveHwaFlow builds nested tree that always terminates at ()', () => {
  const widgets: QtCanvasWidget[] = [
    {
      id: 'btn_1',
      qtClass: 'QPushButton',
      label: 'Start',
      x: 10,
      y: 20,
      w: 88,
      h: 36,
      action: '(emit 1)',
      value: 'OFF',
      color: 'sky',
    },
    {
      id: 'sns_1',
      qtClass: 'QThermistorSensor',
      label: 'Temp',
      x: 110,
      y: 20,
      w: 96,
      h: 40,
      action: '(+ 10 12)',
      value: '22°C',
      color: 'rose',
      partId: 'thermistor_ntc',
      pins: [1],
      unit: '°C',
    },
  ];
  const handlers: QtLispHandler[] = [
    {
      id: 'hdl_1',
      widgetId: 'btn_1',
      event: 'onClick',
      label: 'Pulse',
      fromState: 'BOOT',
      targetState: 'RUN',
      guardExpr: '1',
      blocks: [{ id: 'b1', kind: 'raw_lisp', rawExpr: '(emit (+ 20 22))' }],
    },
  ];

  const root = buildRecursiveHwaFlow({
    appName: 'Demo',
    world: createVoxelWorld('sanctuary'),
    config: DEFAULT_ESP32_CONFIG,
    widgets,
    handlers,
    hwaStore: createSeededHwaStore(),
  });

  assert.equal(root.id, 'HWA');
  assert.equal(root.isTerminalOrigin, false);
  assert.ok(root.children.some((c) => c.id === 'HWA::qt_group'));
  assert.ok(root.children.some((c) => c.id === 'HWA::sensor_group'));
  assert.ok(root.children.some((c) => c.id === 'HWA::handler_group'));
  assert.ok(root.children.some((c) => c.isTerminalOrigin));

  // Recursively drill all the way down Qt<T> -> btn_1 -> hdl_1 -> block -> ()
  const qtGroup = root.children.find((c) => c.id === 'HWA::qt_group')!;
  const btn = qtGroup.children.find((c) => c.shortLabel === 'Start')!;
  const hdl = btn.children.find((c) => c.kind === 'handler')!;
  const blk = hdl.children.find((c) => c.kind === 'handler')!;
  const origin = blk.children.find((c) => c.isTerminalOrigin)!;

  assert.equal(origin.shortLabel, '()');
  assert.equal(origin.children.length, 0);
  assert.ok(origin.asmLines.some((l) => l.includes('HALT')));

  const resolved = resolveFlowPath(root, [qtGroup.id, btn.id, hdl.id, blk.id, origin.id]);
  assert.equal(resolved.trail.length, 6);
  assert.equal(resolved.active.isTerminalOrigin, true);
});

test('resolveFlowPath safely truncates deleted child ids back to last valid parent', () => {
  const root = buildRecursiveHwaFlow({
    appName: '()',
    world: createVoxelWorld('flat_world'),
    config: DEFAULT_ESP32_CONFIG,
    widgets: [],
    handlers: [],
  });
  const res = resolveFlowPath(root, ['HWA::t_1', 'missing_child']);
  assert.equal(res.trail.length, 2);
  assert.equal(res.active.id, 'HWA::t_1');
});

test('resolveFlowNodeForVoxel maps holon and block types to expandable child nodes', () => {
  const widgets: QtCanvasWidget[] = [
    {
      id: 'btn_ok',
      qtClass: 'QPushButton',
      label: 'OK',
      x: 10,
      y: 10,
      w: 80,
      h: 36,
      action: '(emit 1)',
      value: '1',
      color: 'emerald',
    },
  ];
  const root = buildRecursiveHwaFlow({
    appName: 'ExplodeDemo',
    world: createVoxelWorld('sanctuary'),
    config: DEFAULT_ESP32_CONFIG,
    widgets,
    handlers: [],
  });

  const qtMatch = resolveFlowNodeForVoxel(
    root,
    { t: 1, x: 1, y: 1, z: 1, blockId: 2 },
    { linkedWidgetId: 'btn_ok', group: 'ui' }
  );
  assert.ok(qtMatch);
  assert.equal(qtMatch.node.id, 'HWA::qt_group::w_btn_ok');
  assert.ok(getFlowChildCount(qtMatch.node) >= 1);

  const epochMatch = resolveFlowNodeForVoxel(root, { t: 2, x: 0, y: 0, z: 0, blockId: 4 });
  assert.ok(epochMatch);
  assert.equal(epochMatch.node.id, 'HWA::t_2');
});
