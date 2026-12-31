import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPrintableSpecHtml,
  canonicalStringify,
  fnv1a64Hex,
  openCqnlProject,
  sealCqnlProject,
  type CqnlProjectWorkingSet,
} from './cqnl_project_bundle';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import type { UiHwaSpec } from './ui_hwa';
import { createDiskFromDataset } from './datastore_6nf';
import { createSeededHwaStore } from './hwa_cons';
import { createQuadbitLattice } from './quadbit_5d';
import { createVoxelWorld } from './voxel_world';
import { createEpocPlanet } from './epoc_planet';
import { compileUmlToScheme, createUmlPreset } from './uml_to_scheme';
import { buildSpecificationDocument } from './uml_spec_doc';

const EMPTY_TEST_UI_SPEC: UiHwaSpec = {
  id: 'empty',
  name: 'Deterministic Lab Demo',
  summary: 'Test empty UI spec',
  wrapWithQt: true,
  includeFb0: true,
  columns: 2,
  widgets: [],
};

function makeWorkingSet(overrides?: Partial<CqnlProjectWorkingSet>): CqnlProjectWorkingSet {
  const umlModel = createUmlPreset('empty');
  return {
    schema: 'cqnl-working-set-v1',
    projectId: 'proj_test_001',
    name: 'Deterministic Lab Demo',
    config: { ...DEFAULT_ESP32_CONFIG, pins: { ...DEFAULT_ESP32_CONFIG.pins } },
    uiSpec: { ...EMPTY_TEST_UI_SPEC, widgets: [] },
    logicMode: 'lisp',
    displaySource: 'code',
    lispCode: '(define x 42)',
    asmCode: 'MOV R0, 42',
    qtLayoutCpp: '// Qt<T> layout',
    wysiwygAppName: 'Deterministic Lab Demo',
    wysiwygWidgets: [],
    appliedAppName: 'Deterministic Lab Demo',
    appliedWidgets: [],
    ideaPrompt: 'Test deterministic save-state',
    fbBindTarget: 'fb1',
    fileOverrides: { 'src/custom.h': '#pragma once\n' },
    customFiles: [{ path: 'src/extra.hpp', content: 'constexpr int K = 7;\n' }],
    handlers: [],
    fsmStateId: 'BOOT',
    disk6nf: createDiskFromDataset('empty'),
    hwaStore: createSeededHwaStore(8),
    quadbitLattice: createQuadbitLattice('vacuum', 'demo', 0),
    voxelWorld: createVoxelWorld('flat_world'),
    epocPlanet: createEpocPlanet('empty', 'demo'),
    umlModel,
    projectScope: 'single',
    activeKitProjectId: null,
    napkinDoc: { title: 'demo', note: '', strokes: [], stamps: [], wires: [] },
    specDoc: null,
    ...overrides,
  };
}

const sampleDeploymentFiles = [
  { path: 'src/main.cpp', content: 'void setup() {}\nvoid loop() {}\n' },
  { path: 'platformio.ini', content: '[env:esp32s3]\nplatform = espressif32\n' },
];

test('canonicalStringify produces identical output regardless of object key order', () => {
  const a = canonicalStringify({ z: 1, a: { d: 4, c: 3 }, undef: undefined, arr: [1, 2] });
  const b = canonicalStringify({ arr: [1, 2], a: { c: 3, d: 4 }, z: 1 });
  assert.equal(a, b);
  assert.equal(fnv1a64Hex(a), fnv1a64Hex(b));
});

test('sealCqnlProject is byte-for-byte deterministic across different key/file insertion orders', () => {
  const fixedDisk = { ...createDiskFromDataset('empty'), lastWriteIso: '2026-01-01T00:00:00.000Z' };
  const wsA = makeWorkingSet({ disk6nf: fixedDisk, fileOverrides: { b: '2', a: '1' } });
  const wsB = makeWorkingSet({ disk6nf: fixedDisk, fileOverrides: { a: '1', b: '2' } });
  const sealedA = sealCqnlProject(wsA, sampleDeploymentFiles);
  const sealedB = sealCqnlProject(wsB, [...sampleDeploymentFiles].reverse());

  assert.equal(sealedA.text, sealedB.text);
  assert.equal(sealedA.seal.payloadCrc32, sealedB.seal.payloadCrc32);
  assert.equal(sealedA.seal.payloadFnv1a64, sealedB.seal.payloadFnv1a64);
  assert.equal(sealedA.seal.deploymentCrc32, sealedB.seal.deploymentCrc32);
  assert.ok(sealedA.filename.endsWith('.cqnl'));
});

test('openCqnlProject round-trips the full working set and deployment package with zero drift', () => {
  const ws = makeWorkingSet();
  const sealed = sealCqnlProject(ws, sampleDeploymentFiles);
  const opened = openCqnlProject(sealed.text);

  assert.equal(opened.ok, true);
  assert.equal(opened.driftDetected, false);
  assert.deepEqual(opened.errors, []);
  assert.equal(opened.workingSet?.name, ws.name);
  assert.equal(opened.workingSet?.lispCode, ws.lispCode);
  assert.equal(opened.workingSet?.fsmStateId, 'BOOT');
  assert.equal(opened.deploymentPackage?.fileCount, 2);
  assert.equal(opened.deploymentPackage?.files[0].path, 'platformio.ini');
  assert.equal(opened.deploymentPackage?.files[1].path, 'src/main.cpp');
  assert.equal(opened.seal?.payloadCrc32, sealed.seal.payloadCrc32);
});

test('openCqnlProject detects single-character drift in code, deployment files, and header seal', () => {
  const ws = makeWorkingSet();
  const sealed = sealCqnlProject(ws, sampleDeploymentFiles);

  // Tamper working-set Lisp code
  const tamperedCode = sealed.text.replace('(define x 42)', '(define x 43)');
  const resCode = openCqnlProject(tamperedCode);
  assert.equal(resCode.ok, false);
  assert.equal(resCode.driftDetected, true);
  assert.ok(resCode.errors.length > 0);

  // Tamper deployment file content
  const tamperedDeploy = sealed.text.replace('void setup() {}', 'void setup() {;}');
  const resDeploy = openCqnlProject(tamperedDeploy);
  assert.equal(resDeploy.ok, false);
  assert.equal(resDeploy.driftDetected, true);

  // Tamper header CRC comment
  const tamperedHeader = sealed.text.replace(/CRC32=0x[0-9a-fA-F]{8}/, 'CRC32=0xdeadbeef');
  const resHeader = openCqnlProject(tamperedHeader);
  assert.equal(resHeader.ok, false);
  assert.equal(resHeader.driftDetected, true);
});

test('buildPrintableSpecHtml renders inline SVG UML diagrams, print CSS, and escapes untrusted strings', () => {
  const model = createUmlPreset('empty');
  model.classes.push(
    {
      id: 'cls_a',
      name: 'Sensor<script>alert(1)</script>',
      stereotype: 'boundary',
      x: 40,
      y: 40,
      core: 0,
      threadSlot: 1,
      attributes: [{ visibility: '+', name: 'pin', type: 'u8', initialValue: '4' }],
      operations: [{ visibility: '+', name: 'read', params: '', returnType: 'int', schemeExpr: '(read-pin 4)' }],
      invariants: ['pin >= 0'],
      states: [{ from: 'IDLE', event: 'tick', guard: 'ready', to: 'SAMPLE', action: '(read)' }],
    },
    {
      id: 'cls_b',
      name: 'Display',
      stereotype: 'entity',
      x: 320,
      y: 40,
      core: 1,
      threadSlot: 2,
      attributes: [{ visibility: '+', name: 'fb', type: 'u16*', initialValue: 'nullptr' }],
      operations: [],
      invariants: [],
      states: [],
    }
  );
  model.relations.push({
    id: 'rel_1',
    fromId: 'cls_a',
    toId: 'cls_b',
    kind: 'association',
    label: 'updates "fb"',
  });

  const compiled = compileUmlToScheme(model, DEFAULT_ESP32_CONFIG);
  const spec = buildSpecificationDocument(model, compiled, DEFAULT_ESP32_CONFIG, {
    ideaPrompt: 'Read <b>sensor</b> & display',
  });
  const html = buildPrintableSpecHtml(spec);

  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('UML Class &amp; Relationship Diagram'));
  assert.ok(html.includes('UML State Machine Diagram'));
  assert.ok(html.includes('<svg'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;b&gt;sensor&lt;/b&gt; &amp; display'));
});
