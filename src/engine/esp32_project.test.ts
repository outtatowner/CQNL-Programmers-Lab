import assert from 'node:assert/strict';
import test from 'node:test';
import { createDiskFromDataset } from './datastore_6nf';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import {
  createProjectId,
  deleteProjectFromStore,
  duplicateProjectInStore,
  listSavedProjects,
  parseProjectFile,
  saveProjectToStore,
  serializeProjectFile,
  type Esp32ProjectSnapshot,
  type StorageLike,
} from './esp32_project';
import { NAPKIN_PRESETS, cloneNapkinDoc } from './napkin_sketch';

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

function makeSnapshot(name: string): Esp32ProjectSnapshot {
  return {
    schema: 'cqnl-esp32-project-v1',
    id: createProjectId(name),
    name,
    updatedAt: new Date().toISOString(),
    config: { ...DEFAULT_ESP32_CONFIG, pins: { ...DEFAULT_ESP32_CONFIG.pins } },
    appName: name,
    ideaPrompt: 'Test prompt',
    logicMode: 'lisp',
    lispCode: '(emit 42)',
    asmCode: 'PUSH 42\nEMIT\nHALT',
    qtLayoutCpp: '// test',
    widgets: [],
    handlers: [],
    disk6nf: createDiskFromDataset('empty'),
    napkinDoc: cloneNapkinDoc(NAPKIN_PRESETS[0].doc),
    activeKitProjectId: null,
  };
}

test('stand-alone project store saves, lists, duplicates, and deletes projects', () => {
  const mem = makeMemoryStorage();
  assert.equal(listSavedProjects(mem).length, 0);

  const p1 = makeSnapshot('Bench Thermostat');
  const saved = saveProjectToStore(p1, mem);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Bench Thermostat');

  const dup = duplicateProjectInStore(p1.id, mem);
  assert.equal(dup.projects.length, 2);
  assert.ok(dup.copy);
  assert.notEqual(dup.copy.id, p1.id);

  const afterDel = deleteProjectFromStore(p1.id, mem);
  assert.equal(afterDel.length, 1);
  assert.equal(afterDel[0].id, dup.copy.id);
});

test('serializeProjectFile and parseProjectFile round-trip cleanly and reject invalid input', () => {
  const snap = makeSnapshot('Sonar Meter');
  const json = serializeProjectFile(snap);
  const parsed = parseProjectFile(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.project.name, 'Sonar Meter');
    assert.equal(parsed.project.napkinDoc.title, snap.napkinDoc.title);
  }

  const bad = parseProjectFile('{"hello":"world"}');
  assert.equal(bad.ok, false);
  const broken = parseProjectFile('{not json');
  assert.equal(broken.ok, false);
});
