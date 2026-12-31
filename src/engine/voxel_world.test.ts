import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { createQuadbitLattice, verifyLosslessBijection } from './quadbit_5d';
import {
  applyPhysicalSupport,
  applyTautologySeal,
  computeVoxelFlowEdges,
  createVoxelWorld,
  emitVoxelWorldHeader,
  evaluateFlowLayout,
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
  exportEpochToQuadbitLattice,
  getVoxel,
  resolveBothPhysicalAndTautological,
  setVoxel,
} from './voxel_world';

test('default () Sanctuary world resolves both physically PASS and tautologically TAUT', () => {
  const world = createVoxelWorld('sanctuary');
  const phys = evaluatePhysicalResolution(world, DEFAULT_ESP32_CONFIG);
  const taut = evaluateTautologicalResolution(world);

  assert.equal(phys.status, 'PASS', phys.summary);
  assert.equal(phys.floatingCoords.length, 0);
  assert.equal(taut.status, 'TAUT', taut.summary);
  assert.equal(taut.bijectionPassed, true);
  assert.equal(taut.conflictPairs.length, 0);
});

test('floating_bug world detects both physical & tautological defects and resolveBoth fixes both', () => {
  const broken = createVoxelWorld('floating_bug');
  const physBefore = evaluatePhysicalResolution(broken, DEFAULT_ESP32_CONFIG);
  const tautBefore = evaluateTautologicalResolution(broken);

  assert.ok(physBefore.floatingCoords.length > 0);
  assert.notEqual(physBefore.status, 'PASS');
  assert.ok(tautBefore.conflictPairs.length > 0);
  assert.equal(tautBefore.status, 'CONFLICT');

  const fixed = resolveBothPhysicalAndTautological(broken, DEFAULT_ESP32_CONFIG);
  const physAfter = evaluatePhysicalResolution(fixed, DEFAULT_ESP32_CONFIG);
  const tautAfter = evaluateTautologicalResolution(fixed);

  assert.equal(physAfter.status, 'PASS', physAfter.summary);
  assert.equal(tautAfter.status, 'TAUT', tautAfter.summary);
  assert.equal(tautAfter.conflictPairs.length, 0);
});

test('individual place, break, physical support, and tautology seal mutate world deterministically', () => {
  let world = createVoxelWorld('flat_world');
  world = setVoxel(world, 0, 2, 2, 2, 2); // floating Qt<T> block
  assert.equal(getVoxel(world, 0, 2, 2, 2), 2);
  assert.ok(evaluatePhysicalResolution(world, DEFAULT_ESP32_CONFIG).floatingCoords.length === 1);

  world = applyPhysicalSupport(world, DEFAULT_ESP32_CONFIG);
  assert.equal(getVoxel(world, 0, 2, 1, 2), 1);
  assert.equal(getVoxel(world, 0, 2, 0, 2), 1);
  assert.equal(evaluatePhysicalResolution(world, DEFAULT_ESP32_CONFIG).status, 'PASS');

  // Remove the block cleanly
  world = setVoxel(world, 0, 2, 2, 2, 0);
  assert.equal(getVoxel(world, 0, 2, 2, 2), 0);

  // Add unmediated conflict and seal
  world = setVoxel(world, 1, 0, 0, 0, 2);
  world = setVoxel(world, 1, 1, 0, 0, 3);
  assert.equal(evaluateTautologicalResolution(world).status, 'CONFLICT');
  world = applyTautologySeal(world);
  assert.equal(evaluateTautologicalResolution(world).status, 'TAUT');
});

test('voxel world syncs losslessly to 5D->1D quadbit lattice and emits packed C++17 header', () => {
  const seed = createQuadbitLattice('mesh_wave', 'test', 0);
  const world = createVoxelWorld('sync_quadbit', seed);
  const exported = exportEpochToQuadbitLattice(world, 0);
  const bij = verifyLosslessBijection(exported);
  assert.equal(bij.passed, true);

  const header = emitVoxelWorldHeader(world, DEFAULT_ESP32_CONFIG);
  assert.match(header, /kWorldPacked\[128\]/);
  assert.match(header, /namespace cqnl::voxel4d/);
  assert.match(header, /Physical Proof:/);
  assert.match(header, /Tautological Proof:/);
});

test('app_flow preset routes tubes strictly between non-touching blocks and scores FLOW_OK', () => {
  const flowWorld = createVoxelWorld('app_flow');
  const phys = evaluatePhysicalResolution(flowWorld, DEFAULT_ESP32_CONFIG);
  const taut = evaluateTautologicalResolution(flowWorld);
  const edges = computeVoxelFlowEdges(flowWorld);
  const layout = evaluateFlowLayout(flowWorld);

  assert.equal(phys.status, 'PASS', phys.summary);
  assert.equal(taut.status, 'TAUT', taut.summary);
  assert.ok(edges.length >= 8, `expected >= 8 flow tubes, got ${edges.length}`);
  for (const e of edges) {
    assert.ok(e.manhattanDist > 1, `tube ${e.id} must only connect non-touching blocks`);
  }
  assert.equal(layout.status, 'FLOW_OK', layout.issues.join(', '));
  assert.equal(layout.score, 100);

  // Reversed pipeline order (Qt<T> placed to the right of Lisp/ASM/6NF) lowers flow score
  let reversed = createVoxelWorld('flat_world');
  reversed = setVoxel(reversed, 0, 3, 0, 0, 2); // Qt<T> on far right
  reversed = setVoxel(reversed, 0, 2, 0, 2, 3); // Lisp left of Qt<T>
  reversed = setVoxel(reversed, 0, 1, 0, 0, 4); // ASM left of Lisp
  reversed = setVoxel(reversed, 0, 0, 0, 2, 5); // 6NF far left
  const revReport = evaluateFlowLayout(reversed);
  assert.equal(revReport.status, 'ORDER_WARN');
  assert.ok(revReport.score < 60, `expected reversed layout score < 60, got ${revReport.score}`);
});

test('complex 5D overhangs, diagonal cantilevers, and cross-epoch bridges resolve PASS when connected to ground', () => {
  let world = createVoxelWorld('flat_world');
  // Cantilever beam rooted at (0,0,0) -> (0,1,0) -> (1,1,0) -> (2,1,0) -> (3,1,0)
  world = setVoxel(world, 0, 0, 0, 0, 1);
  world = setVoxel(world, 0, 0, 1, 0, 2);
  world = setVoxel(world, 0, 1, 1, 0, 3);
  world = setVoxel(world, 0, 2, 1, 0, 4);
  world = setVoxel(world, 0, 3, 1, 0, 5);
  // Diagonal overhang up to y=3
  world = setVoxel(world, 0, 3, 2, 1, 6);
  world = setVoxel(world, 0, 2, 3, 2, 2);
  // Cross-epoch 5D bridge floating at y=3 in t=1 linked through t=0 at (2,3,2)
  world = setVoxel(world, 1, 2, 3, 2, 3);
  world = setVoxel(world, 1, 3, 3, 3, 4);

  const phys = evaluatePhysicalResolution(world, DEFAULT_ESP32_CONFIG);
  assert.equal(phys.status, 'PASS', phys.summary);
  assert.equal(phys.floatingCoords.length, 0);

  // Completely detached block in t=3 (no 3D or t±1 neighbor) still fails grounding
  world = setVoxel(world, 3, 3, 3, 3, 5);
  const physDetached = evaluatePhysicalResolution(world, DEFAULT_ESP32_CONFIG);
  assert.equal(physDetached.floatingCoords.length, 1);
  assert.deepEqual(physDetached.floatingCoords[0], { t: 3, x: 3, y: 3, z: 3 });
});
