import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHolonOnChangeHandler,
  createHolonBlockMeta,
  evaluateHolonOnChange,
  filterHolonToolbox,
  getHolonToolboxCatalog,
  HOLON_BLOCK_MAX_EXTENT,
  HOLON_MORPH_SHAPES,
  validateMorphBounds,
} from './holon_toolbox';
import { compileAndTestHandler } from './lisp_handlers';
import {
  createVoxelWorld,
  getHolonAt,
  setVoxel,
  setVoxelWithHolon,
  updateHolonMeta,
} from './voxel_world';

describe('Holon Toolbox & onChange self.state', () => {
  it('populates unique sensor, Qt<T> UI, and Lisp standard function items', () => {
    const catalog = getHolonToolboxCatalog();
    assert.ok(catalog.length >= 50, `Expected >= 50 toolbox items, got ${catalog.length}`);

    const ids = new Set(catalog.map((i) => i.id));
    assert.equal(ids.size, catalog.length, 'All toolbox IDs must be unique');

    const sensors = filterHolonToolbox('sensor');
    const uis = filterHolonToolbox('ui');
    const lisps = filterHolonToolbox('lisp');
    assert.ok(sensors.length >= 10, 'Expected >= 10 sensor/hardware/network items');
    assert.ok(uis.length >= 15, 'Expected >= 15 Qt<T> UI items');
    assert.ok(lisps.length >= 15, 'Expected >= 15 Lisp standard function items');

    assert.ok(filterHolonToolbox('lisp', 'lambda').length >= 1);
    assert.ok(filterHolonToolbox('sensor', 'hc-sr04').length >= 1);
    assert.ok(filterHolonToolbox('ui', 'qslider').length >= 1);
  });

  it('bounds every morph shape strictly within the 1x1x1 voxel block size', () => {
    assert.ok(HOLON_MORPH_SHAPES.length >= 9);
    for (const shape of HOLON_MORPH_SHAPES) {
      assert.equal(validateMorphBounds(shape.id), true, `Shape ${shape.id} exceeds bounded voxel size`);
      for (const dim of shape.bounds) {
        assert.ok(dim > 0 && dim <= HOLON_BLOCK_MAX_EXTENT && dim <= 1.0);
      }
    }
  });

  it('compiles and runs every Lisp standard function onChange expression without VM error', () => {
    const lisps = filterHolonToolbox('lisp');
    for (const item of lisps) {
      const meta = createHolonBlockMeta(item, '0:1:0:1');
      assert.notEqual(
        meta.selfState.status,
        'ALERT',
        `Lisp item ${item.id} (${item.onChangeExpr}) raised ALERT: ${meta.selfState.lastOutput}`
      );
      assert.equal(meta.selfState.holonName, item.holonName);
      assert.equal(meta.selfState.purpose, item.purpose);
      assert.match(meta.selfState.signature, /^0x[0-9A-F]{4}$/);
    }
  });

  it('updates self.state and generates distinct signatures via onChange and shape morphing', () => {
    const sensorItem = filterHolonToolbox('sensor', 'ultrasonic')[0];
    const uiItem = filterHolonToolbox('ui', 'qslider')[0];
    assert.ok(sensorItem && uiItem);

    const sMeta = createHolonBlockMeta(sensorItem, '0:0:0:0');
    const uMeta = createHolonBlockMeta(uiItem, '0:1:0:0');
    assert.notEqual(
      sMeta.selfState.signature,
      uMeta.selfState.signature,
      'Surrounding holons must carry visually distinct signatures'
    );

    const changed = evaluateHolonOnChange(sMeta, '999', {
      morphShape: 'hex_prism',
      coordTag: '0:0:0:0',
    });
    assert.equal(changed.morphShape, 'hex_prism');
    assert.equal(changed.selfState.onChangeCount, sMeta.selfState.onChangeCount + 1);
    assert.equal(changed.selfState.prevValue, sMeta.selfState.value);
    assert.equal(changed.selfState.value, '999');
    // Ultrasonic HC-SR04 clamps to max 400 cm
    assert.equal(changed.selfState.status, 'CLAMPED');
    assert.ok(changed.selfState.lastOutput.startsWith('400'));
    assert.notEqual(changed.selfState.signature, sMeta.selfState.signature);
  });

  it('stores, updates, and clears holon metadata cleanly inside VoxelWorld and compiles a QtLispHandler', () => {
    const lispMul = filterHolonToolbox('lisp').find((i) => i.id === 'lisp:mul');
    assert.ok(lispMul);
    const meta = createHolonBlockMeta(lispMul, '0:2:1:2');
    const h = buildHolonOnChangeHandler(meta, '0:2:1:2');
    assert.equal(h.event, 'onChange');

    const compiled = compileAndTestHandler(h);
    assert.equal(compiled.errors.length, 0, `Handler compile errors: ${compiled.errors.join('; ')}`);

    let world = createVoxelWorld('flat_world');
    world = setVoxelWithHolon(world, 0, 2, 1, 2, lispMul.voxelBlockId, meta);
    assert.equal(getHolonAt(world, 0, 2, 1, 2)?.holonName, lispMul.holonName);

    const nextMeta = evaluateHolonOnChange(meta, '8', { morphShape: 'octa_crystal', coordTag: '0:2:1:2' });
    world = updateHolonMeta(world, 0, 2, 1, 2, nextMeta);
    assert.equal(getHolonAt(world, 0, 2, 1, 2)?.morphShape, 'octa_crystal');
    assert.equal(getHolonAt(world, 0, 2, 1, 2)?.selfState.lastOutput, '56');

    world = setVoxel(world, 0, 2, 1, 2, 0);
    assert.equal(getHolonAt(world, 0, 2, 1, 2), undefined, 'Breaking a block must clear its holon metadata');
  });
});
