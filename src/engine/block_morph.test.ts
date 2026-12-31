import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildBlockSexprLines,
  clearBlockMorph,
  createForcedMorphMeta,
  resolveBlockFaceMode,
  resolveMorphShapeForBlock,
} from './block_morph';
import { createVoxelWorld, getHolonAt, getVoxel, setVoxel, setVoxelWithHolon } from './voxel_world';

describe('Block Force Morph & Front-Face Descriptor Engine', () => {
  it('assigns semantic 3D morphism shapes per block type and Qt<T> widget class', () => {
    assert.equal(resolveMorphShapeForBlock(1), 'stacked_plates');
    assert.equal(resolveMorphShapeForBlock(2), 'wedge_console');
    assert.equal(resolveMorphShapeForBlock(3), 'capsule_pill');
    assert.equal(resolveMorphShapeForBlock(4), 'hex_prism');
    assert.equal(resolveMorphShapeForBlock(5), 'cylinder');
    assert.equal(resolveMorphShapeForBlock(6), 'octa_crystal');

    const btnShape = resolveMorphShapeForBlock(2, undefined, {
      id: 'b1',
      qtClass: 'QPushButton',
      label: 'Boost',
      x: 0,
      y: 0,
      w: 80,
      h: 32,
      value: 'OFF',
      action: '(emit 1)',
      color: 'sky',
    });
    assert.equal(btnShape, 'capsule_pill');
  });

  it('builds structured () S-expression face lines for code blocks', () => {
    const lispFace = buildBlockSexprLines(3, { lispSnippet: '(+ temp 2)' });
    assert.equal(lispFace.headline, '(. lisp (expr))');
    assert.ok(lispFace.lines.some((l) => l.includes('(+ temp 2)')));

    const originFace = buildBlockSexprLines(1, { label: 'Thermo', epochT: 2 });
    assert.ok(originFace.lines[0].includes('(. ()'));
    assert.equal(originFace.footerLeft, 'ORIGIN · 00');

    const tautFace = buildBlockSexprLines(6, {});
    assert.ok(tautFace.headline.includes('T*'));
  });

  it('force-morphs any plain voxel and cleanly resets it back to a cube without deleting the block', () => {
    let world = createVoxelWorld('flat_world');
    world = setVoxel(world, 0, 1, 1, 1, 2); // plain Qt<T> voxel
    const meta = createForcedMorphMeta(world, 0, 1, 1, 1, 2, {
      linkedWidget: {
        id: 'btn_run',
        qtClass: 'QPushButton',
        label: 'Run',
        x: 0,
        y: 0,
        w: 80,
        h: 32,
        value: 'READY',
        action: '(emit 1)',
        color: 'sky',
      },
    });
    world = setVoxelWithHolon(world, 0, 1, 1, 1, 2, meta);

    const saved = getHolonAt(world, 0, 1, 1, 1);
    assert.ok(saved);
    assert.equal(saved.morphShape, 'capsule_pill');
    assert.equal(saved.linkedQtClass, 'QPushButton');
    assert.equal(resolveBlockFaceMode(2, saved), 'widget_live');

    world = clearBlockMorph(world, 0, 1, 1, 1);
    assert.equal(getHolonAt(world, 0, 1, 1, 1), undefined);
    assert.equal(getVoxel(world, 0, 1, 1, 1), 2); // solid block preserved!
  });
});
