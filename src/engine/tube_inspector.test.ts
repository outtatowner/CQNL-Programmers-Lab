import assert from 'node:assert/strict';
import test from 'node:test';
import {
  executeTubeTestPulse,
  inspectVoxelTube,
  traceTubePath,
} from './tube_inspector';
import {
  computeVoxelFlowEdges,
  createVoxelWorld,
  setVoxel,
} from './voxel_world';

function buildSampleConnectedWorld() {
  let w = createVoxelWorld('flat_world');
  // Create non-touching blocks in epoch 0 so computeVoxelFlowEdges emits tubes
  w = setVoxel(w, 0, 0, 0, 0, 1); // Origin
  w = setVoxel(w, 0, 3, 0, 0, 4); // ASM / logic
  w = setVoxel(w, 0, 3, 0, 3, 2); // Qt<T> UI
  w = setVoxel(w, 0, 0, 0, 3, 5); // 6NF Data
  return w;
}

test('inspectVoxelTube resolves typed metadata, 6NF projection, Gate A verdict, and ASM', () => {
  const world = buildSampleConnectedWorld();
  const edges = computeVoxelFlowEdges(world);
  assert.ok(edges.length > 0, 'expected at least one flow tube edge');

  const report = inspectVoxelTube(world, edges[0].id, {
    fallbackLisp: '(emit 42)',
    seqId: 1,
  });
  assert.ok(report);
  assert.equal(report!.tubeId, edges[0].id);
  assert.equal(report!.boundary.domain, 'SIMULATED_HOST_MODEL');
  assert.ok(['ALLOW', 'DENY', 'DEFER'].includes(report!.boundary.decision));
  assert.ok(report!.nf6.attr.length > 0);
  assert.ok(report!.nf6.valueType.length > 0);
  assert.ok(report!.asmLines.length > 0);
  assert.equal(report!.ban3Min, -0x7000);
  assert.equal(report!.ban3Max, 0x7000);
  assert.equal(inspectVoxelTube(world, 'nonexistent_tube_id'), null);
});

test('traceTubePath discovers connected tubes and block keys deterministically', () => {
  const world = buildSampleConnectedWorld();
  const edges = computeVoxelFlowEdges(world);
  assert.ok(edges.length > 0);

  const trace = traceTubePath(world, edges[0].id);
  assert.equal(trace.selectedTubeId, edges[0].id);
  assert.ok(trace.tubeIds.includes(edges[0].id));
  assert.ok(trace.blockKeys.length >= 2);
});

test('executeTubeTestPulse clamps to BAN3 and executes deterministically on the VM', () => {
  const world = buildSampleConnectedWorld();
  const edges = computeVoxelFlowEdges(world);
  assert.ok(edges.length > 0);

  const report = inspectVoxelTube(world, edges[0].id, {
    fallbackLisp: '(emit 42)',
    seqId: 1,
  })!;

  const res = executeTubeTestPulse(report, '999999', 2);
  assert.equal(res.clampedValue, 0x7000);
  assert.equal(res.vmError, null);
  assert.ok(res.cycles > 0);
  assert.ok(res.vmOutput.length > 0);
  assert.equal(res.targetValue, String(0x7000));

  const neg = executeTubeTestPulse(report, '-999999', 3);
  assert.equal(neg.clampedValue, -0x7000);
  assert.equal(neg.vmError, null);
});
