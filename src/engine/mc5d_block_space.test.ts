import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInternal5dWorldForNode,
  clampInspectorWidth,
  findInternalChildAtCoord,
  resolveBlockDoubleClick,
} from './mc5d_block_space';
import { buildRecursiveHwaFlow } from './hwa_recursive_flow';
import { createVoxelWorld, getVoxel } from './voxel_world';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';

function makeTestFlow() {
  const world = createVoxelWorld('flat_world');
  return buildRecursiveHwaFlow({
    appName: 'Demo',
    world,
    config: DEFAULT_ESP32_CONFIG,
    widgets: [
      {
        id: 'lcd_main',
        qtClass: 'QLCDNumber',
        label: 'Value',
        x: 10,
        y: 10,
        w: 120,
        h: 40,
        color: 'sky',
        value: '42',
        action: '(emit 42)',
      },
    ],
    handlers: [
      {
        id: 'h_btn',
        widgetId: 'lcd_main',
        event: 'onClick',
        label: 'Tick',
        guardExpr: '',
        blocks: [{ id: 'b1', kind: 'raw_lisp', rawExpr: '(emit 99)' }],
        fromState: 'IDLE',
        targetState: 'RUN',
      },
    ],
  });
}

test('clampInspectorWidth stays within safe bounds', () => {
  assert.equal(clampInspectorWidth(100, 1440), 280);
  assert.equal(clampInspectorWidth(450, 1440), 450);
  assert.equal(clampInspectorWidth(1400, 1440), 1123);
  assert.equal(clampInspectorWidth(900, 1000), 780);
});

test('double-clicking a block with sub-blocks drills into its internal 5D space', () => {
  const flowRoot = makeTestFlow();
  const res = resolveBlockDoubleClick({
    coord: { t: 1, x: 0, y: 0, z: 0, blockId: 2 },
    flowRoot,
    isInternalView: false,
  });
  assert.equal(res.action, 'drill_in');
  if (res.action === 'drill_in') {
    assert.equal(res.node.id, 'HWA::qt_group');
    assert.ok(res.subBlockCount >= 1);
  }
});

test('double-clicking a sealed T* or () origin block opens modal directly', () => {
  const flowRoot = makeTestFlow();
  const sealRes = resolveBlockDoubleClick({
    coord: { t: 0, x: 0, y: 0, z: 0, blockId: 6 },
    flowRoot,
  });
  assert.equal(sealRes.action, 'open_modal');
  if (sealRes.action === 'open_modal') assert.equal(sealRes.reason, 'sealed');

  const originRes = resolveBlockDoubleClick({
    coord: { t: 0, x: 0, y: 0, z: 0, blockId: 1 },
    flowRoot,
  });
  assert.equal(originRes.action, 'open_modal');
  if (originRes.action === 'open_modal') assert.equal(originRes.reason, 'sealed');
});

test('internal 5D world synthesizes distinct clickable voxel slots for child sub-blocks', () => {
  const flowRoot = makeTestFlow();
  const qtGroup = flowRoot.children.find((c) => c.id === 'HWA::qt_group');
  assert.ok(qtGroup);
  const innerWorld = buildInternal5dWorldForNode(qtGroup);
  assert.equal(getVoxel(innerWorld, 0, 0, 0, 0), 1);

  const firstChild = qtGroup.children[0];
  assert.ok(firstChild);
  let found = false;
  for (let t = 0; t < 4; t += 1) {
    for (let x = 0; x < 4; x += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let z = 0; z < 4; z += 1) {
          const hit = findInternalChildAtCoord(qtGroup, t as 0 | 1 | 2 | 3, x, y, z);
          if (hit?.id === firstChild.id) {
            assert.ok(getVoxel(innerWorld, t as 0 | 1 | 2 | 3, x, y, z) > 0);
            found = true;
          }
        }
      }
    }
  }
  assert.equal(found, true);
});
