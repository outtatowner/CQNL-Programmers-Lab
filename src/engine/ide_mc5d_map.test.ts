import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import {
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
  voxelIndex,
} from './voxel_world';
import {
  emitIdeMc5dManifestHeader,
  formatPortalCoord,
  getPortalByCoord,
  getPortalByTab,
  getPortalsByEpoch,
  IDE_MC5D_EQUATIONS,
  IDE_VOXEL_PORTALS,
  projectIdeStateToWorld,
} from './ide_mc5d_map';

test('IDE_VOXEL_PORTALS forms a strict 18-module bijection with unique tabs and voxel coords', () => {
  const tabs = new Set<string>();
  const coords = new Set<number>();

  assert.equal(IDE_VOXEL_PORTALS.length, 18);
  for (const p of IDE_VOXEL_PORTALS) {
    assert.ok(!tabs.has(p.tab), `Duplicate tab: ${p.tab}`);
    tabs.add(p.tab);

    const idx = voxelIndex(p.epochT, p.x, p.y, p.z);
    assert.ok(!coords.has(idx), `Duplicate voxel coordinate for ${p.tab}`);
    coords.add(idx);

    assert.equal(getPortalByTab(p.tab).tab, p.tab);
    assert.equal(getPortalByCoord(p.epochT, p.x, p.y, p.z)?.tab, p.tab);
  }
  assert.ok(tabs.has('voxel'));
  assert.ok(formatPortalCoord(getPortalByTab('logic')).includes('4dOS'));
});

test('getPortalsByEpoch covers all 4 epochs t=0..3 with 17 non-root portals', () => {
  const groups = getPortalsByEpoch(false);
  assert.equal(groups.length, 4);
  const total = groups.reduce((acc, g) => acc + g.portals.length, 0);
  assert.equal(total, 17);
});

test('projectIdeStateToWorld always resolves both physically PASS and tautologically TAUT', () => {
  const emptyWorld = projectIdeStateToWorld(
    { appName: '()', widgetCount: 0, handlerCount: 0, asmLines: 0, atomCount: 0, hwaCount: 1 },
    DEFAULT_ESP32_CONFIG
  );
  const emptyPhys = evaluatePhysicalResolution(emptyWorld, DEFAULT_ESP32_CONFIG);
  const emptyTaut = evaluateTautologicalResolution(emptyWorld);
  assert.equal(emptyPhys.status, 'PASS', emptyPhys.summary);
  assert.equal(emptyTaut.status, 'TAUT', emptyTaut.summary);

  const busyWorld = projectIdeStateToWorld(
    { appName: 'Thermostat', widgetCount: 6, handlerCount: 4, asmLines: 48, atomCount: 8, hwaCount: 12 },
    DEFAULT_ESP32_CONFIG
  );
  const busyPhys = evaluatePhysicalResolution(busyWorld, DEFAULT_ESP32_CONFIG);
  const busyTaut = evaluateTautologicalResolution(busyWorld);
  assert.equal(busyPhys.status, 'PASS', busyPhys.summary);
  assert.equal(busyTaut.status, 'TAUT', busyTaut.summary);
  assert.ok(busyPhys.totalBlocks > emptyPhys.totalBlocks);
});

test('emitIdeMc5dManifestHeader emits equations and all 18 portal rows', () => {
  const hpp = emitIdeMc5dManifestHeader(
    { appName: 'Demo', widgetCount: 2, handlerCount: 1, asmLines: 12, atomCount: 3, hwaCount: 8 },
    DEFAULT_ESP32_CONFIG
  );
  assert.ok(hpp.includes(IDE_MC5D_EQUATIONS.forward));
  assert.ok(hpp.includes(IDE_MC5D_EQUATIONS.inverse));
  assert.ok(hpp.includes('kPortalCount = 18u'));
  assert.ok(hpp.includes('{"voxel", "Minecraft 5D"'));
  assert.ok(hpp.includes('{"logic", "Code"'));
});
