import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { buildFlashPackageFiles } from './esp32_ide';
import { clonePreset } from './ui_hwa';
import {
  BUS_FRAME_BYTES,
  computeSpecialistMessages,
  createEpocPlanet,
  createPlanetForGeneratedApp,
  deriveEpocPlanetSpec,
  emitEpocPlanetSpecMarkdown,
  injectSpecialistFault,
  projectPlanetToVoxelCells,
  updateEpocSpecialist,
} from './epoc_planet';
import {
  createVoxelWorld,
  resolveBothPhysicalAndTautological,
  setVoxel,
  type VoxelWorld,
} from './voxel_world';
import { validateLiveProject } from './live_validation';
import type { QtCanvasWidget } from './qt_wysiwyg';

function countNonZeroCells(cells: ReadonlyArray<number>): number {
  let n = 0;
  for (const c of cells) {
    if (c !== 0) n += 1;
  }
  return n;
}

function occupiedRowsZ(cells: ReadonlyArray<number>): Set<number> {
  const rows = new Set<number>();
  for (let t = 0; t < 4; t += 1) {
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          if (cells[((t & 3) << 6) | ((z & 3) << 4) | ((y & 3) << 2) | (x & 3)] !== 0) {
            rows.add(z);
          }
        }
      }
    }
  }
  return rows;
}

test('projectPlanetToVoxelCells visibly reshapes 5D space and isolates specialist lanes', () => {
  const quad = createEpocPlanet('quad_planet', 'LaneTest');
  const fullCells = projectPlanetToVoxelCells(quad);
  assert.equal(fullCells.length, 256);
  const fullCount = countNonZeroCells(fullCells);
  assert.deepEqual([...occupiedRowsZ(fullCells)].sort(), [0, 1, 2, 3]);

  // Disable 3 specialists -> only slot 0 remains occupied
  let oneBound = quad;
  for (const sp of quad.specialists.slice(1)) {
    oneBound = updateEpocSpecialist(oneBound, sp.id, { enabled: false }, DEFAULT_ESP32_CONFIG);
  }
  const singleCells = projectPlanetToVoxelCells(oneBound);
  const singleCount = countNonZeroCells(singleCells);
  assert.ok(singleCount > 0 && singleCount < fullCount);
  assert.deepEqual([...occupiedRowsZ(singleCells)], [0]);

  // Disabling all specialists clears the projected planet space
  const zeroBound = updateEpocSpecialist(
    oneBound,
    oneBound.specialists[0].id,
    { enabled: false },
    DEFAULT_ESP32_CONFIG
  );
  assert.equal(countNonZeroCells(projectPlanetToVoxelCells(zeroBound)), 0);
});

test('computeSpecialistMessages creates ring + diagonal 44:16:4 bus tubes and fault alerts', () => {
  const quad = createEpocPlanet('quad_planet', 'MsgTest');
  // 4 enabled -> 4 ring edges + 2 diagonal cross-links = 6 edges
  const edges4 = computeSpecialistMessages(quad);
  assert.equal(edges4.length, 6);

  // 3 enabled -> 3 ring edges
  const three = updateEpocSpecialist(quad, quad.specialists[3].id, { enabled: false });
  assert.equal(computeSpecialistMessages(three).length, 3);

  // 2 enabled -> 1 link edge
  const two = updateEpocSpecialist(three, three.specialists[2].id, { enabled: false });
  assert.equal(computeSpecialistMessages(two).length, 1);

  // 1 enabled -> no inter-specialist edges
  const one = updateEpocSpecialist(two, two.specialists[1].id, { enabled: false });
  assert.equal(computeSpecialistMessages(one).length, 0);

  // Injecting FAULT marks connected edges as fault_alert
  const faulted = injectSpecialistFault(quad, quad.specialists[0].id);
  const faultEdges = computeSpecialistMessages(faulted);
  assert.ok(faultEdges.some((e) => e.lane === 'fault_alert'));
});

test('deriveEpocPlanetSpec and emitEpocPlanetSpecMarkdown reflect scope, capabilities, and 44:16:4 bytes', () => {
  const quad = createEpocPlanet('quad_planet', 'SpecTest');
  const spec = deriveEpocPlanetSpec(quad, DEFAULT_ESP32_CONFIG, {
    widgetCount: 2,
    handlerCount: 1,
    atomCount: 3,
  });
  assert.equal(spec.scope, 'planet');
  assert.equal(spec.enabledCount, 4);
  assert.equal(spec.totalBusBytes, 4 * BUS_FRAME_BYTES);
  assert.ok(spec.aggregatedCapabilities.includes('ui.qt_widgets'));
  assert.ok(spec.aggregatedCapabilities.includes('fsm.handlers'));
  assert.ok(spec.aggregatedCapabilities.includes('store.6nf_atoms'));

  const md = emitEpocPlanetSpecMarkdown(spec, quad);
  assert.match(md, /44:16:4/);
  assert.match(md, /SpecTest Planet/);
  assert.match(md, /sense_core/);
  assert.match(md, /net_core/);
});

test('createPlanetForGeneratedApp sets single vs planet scope and clamps single-core chips', () => {
  const single = createPlanetForGeneratedApp('Thermostat', 'single', DEFAULT_ESP32_CONFIG, {
    hasSensors: true,
    hasDisplay: true,
  });
  assert.equal(single.specialists.length, 1);

  const planetS3 = createPlanetForGeneratedApp('Thermostat', 'planet', DEFAULT_ESP32_CONFIG, {
    hasSensors: true,
    hasDisplay: true,
    hasNetwork: true,
    handlerCount: 2,
  });
  assert.equal(planetS3.specialists.length, 4);
  assert.ok(planetS3.specialists.some((s) => s.core === 1));

  // Single-core ESP32-C3 clamps every specialist to core 0
  const c3Config = { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_c3' as const };
  const planetC3 = createPlanetForGeneratedApp('HeadlessNode', 'planet', c3Config, {
    hasSensors: true,
    hasDisplay: false,
    hasNetwork: true,
  });
  assert.equal(planetC3.specialists.length, 3);
  assert.ok(planetC3.specialists.every((s) => s.core === 0));
});

test('validateLiveProject detects errors across 5D, Qt<T>, GPIO, Code, and EPOC and passes when resolved', () => {
  const cleanPlanet = createEpocPlanet('quad_planet', 'Valid');
  const cleanWorld: VoxelWorld = resolveBothPhysicalAndTautological(
    {
      name: 'Valid',
      revision: 1,
      cells: projectPlanetToVoxelCells(cleanPlanet) as VoxelWorld['cells'],
    },
    DEFAULT_ESP32_CONFIG
  );
  const okReport = validateLiveProject({
    config: DEFAULT_ESP32_CONFIG,
    world: cleanWorld,
    widgets: [],
    epocPlanet: cleanPlanet,
    codeErrors: [],
  });
  assert.equal(okReport.ok, true);
  assert.equal(okReport.errorCount, 0);

  // Floating block (3 blocks at y=2 with no support -> error)
  let floatingWorld = createVoxelWorld('flat_world');
  floatingWorld = setVoxel(floatingWorld, 0, 0, 2, 0, 3);
  floatingWorld = setVoxel(floatingWorld, 0, 1, 2, 0, 3);
  floatingWorld = setVoxel(floatingWorld, 0, 2, 2, 0, 3);
  const floatReport = validateLiveProject({
    config: DEFAULT_ESP32_CONFIG,
    world: floatingWorld,
    widgets: [],
    epocPlanet: cleanPlanet,
    codeErrors: [],
  });
  assert.ok(floatReport.issues.some((i) => i.source === '5D' && i.id.startsWith('voxel-float-')));

  // Duplicate widget IDs + code error + GPIO conflict + 0 bound specialists + core overflow
  const dupWidget: QtCanvasWidget = {
    id: 'w_dup',
    qtClass: 'QLabel',
    label: 'Dup',
    x: 0,
    y: 0,
    w: 40,
    h: 16,
    action: '',
    value: 'Dup',
    color: 'sky',
  };
  let badPlanet = cleanPlanet;
  for (const sp of cleanPlanet.specialists) {
    badPlanet = updateEpocSpecialist(badPlanet, sp.id, { enabled: false });
  }
  const c3Config = {
    ...DEFAULT_ESP32_CONFIG,
    chip: 'esp32_c3' as const,
    pins: { ...DEFAULT_ESP32_CONFIG.pins, sclk: DEFAULT_ESP32_CONFIG.pins.mosi },
  };
  const badReport = validateLiveProject({
    config: c3Config,
    world: cleanWorld,
    widgets: [dupWidget, { ...dupWidget }],
    epocPlanet: badPlanet,
    codeErrors: ['unbalanced parens'],
  });
  assert.equal(badReport.ok, false);
  assert.ok(badReport.issues.some((i) => i.source === 'Qt<T>' && i.id === 'widget-dup-w_dup'));
  assert.ok(badReport.issues.some((i) => i.source === 'Code'));
  assert.ok(badReport.issues.some((i) => i.source === 'GPIO'));
  assert.ok(badReport.issues.some((i) => i.source === 'EPOC' && i.id === 'epoc-no-bound'));

  // Core overflow on single-core chip with 1 enabled specialist pinned to core 1
  const coreOverflowPlanet = updateEpocSpecialist(cleanPlanet, cleanPlanet.specialists[1].id, {
    enabled: true,
    core: 1,
  });
  const coreReport = validateLiveProject({
    config: { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_c3' },
    world: cleanWorld,
    widgets: [],
    epocPlanet: coreOverflowPlanet,
    codeErrors: [],
  });
  assert.ok(coreReport.issues.some((i) => i.source === 'EPOC' && i.id.startsWith('epoc-core-')));
});

test('buildFlashPackageFiles preserves 18-file default and emits docs/PLANET_SPEC.md when provided', () => {
  const uiSpec = clonePreset('calc_mini');
  const defaultFiles = buildFlashPackageFiles(
    DEFAULT_ESP32_CONFIG,
    '(print 1)',
    'PUSH 1\nPRINT\nHALT',
    uiSpec
  );
  assert.equal(defaultFiles.length, 18);
  assert.ok(!defaultFiles.some((f) => f.path === 'docs/PLANET_SPEC.md'));

  const planet = createEpocPlanet('quad_planet', 'ExportTest');
  const spec = deriveEpocPlanetSpec(planet, DEFAULT_ESP32_CONFIG);
  const planetSpecMd = emitEpocPlanetSpecMarkdown(spec, planet);
  const withSpec = buildFlashPackageFiles(
    DEFAULT_ESP32_CONFIG,
    '(print 1)',
    'PUSH 1\nPRINT\nHALT',
    uiSpec,
    undefined,
    undefined,
    { planetSpecMd }
  );
  assert.equal(withSpec.length, 19);
  assert.ok(withSpec.some((f) => f.path === 'docs/PLANET_SPEC.md'));
});
