import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTOSAVE_SCHEMA,
  AUTOSAVE_STORAGE_KEY,
  SESSION_DIRTY_KEY,
  clearProjectAutosave,
  hasMeaningfulProjectState,
  loadProjectAutosave,
  markSessionClean,
  markSessionDirty,
  saveProjectAutosave,
  wasPreviousSessionDirty,
  type AutosaveStorageLike,
} from './project_autosave.ts';
import type { CqnlProjectWorkingSet } from './cqnl_project_bundle.ts';

function createMemoryStorage(failFullAbove?: number): AutosaveStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (typeof failFullAbove === 'number' && v.length > failFullAbove) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeWorkingSet(overrides?: Partial<CqnlProjectWorkingSet>): CqnlProjectWorkingSet {
  return {
    schema: 'cqnl-working-set-v1',
    projectId: 'proj_1',
    name: 'TestApp',
    config: { pins: {} } as CqnlProjectWorkingSet['config'],
    uiSpec: { widgets: [] } as unknown as CqnlProjectWorkingSet['uiSpec'],
    logicMode: 'lisp',
    displaySource: 'code',
    lispCode: '(emit 42)',
    asmCode: 'HALT',
    qtLayoutCpp: '',
    wysiwygAppName: 'TestApp',
    wysiwygWidgets: [],
    appliedAppName: 'TestApp',
    appliedWidgets: [],
    ideaPrompt: 'Build a smart thermostat',
    fbBindTarget: 'fb1',
    fileOverrides: {},
    customFiles: [],
    handlers: [],
    fsmStateId: 'BOOT',
    disk6nf: {
      activeDatasetId: 'empty',
      currentEpoch: 0,
      partitionBytes: 1024,
      atoms: [],
      nextId: 1,
      lastWriteIso: '2027-01-01T00:00:00.000Z',
    },
    hwaStore: {} as CqnlProjectWorkingSet['hwaStore'],
    quadbitLattice: {} as CqnlProjectWorkingSet['quadbitLattice'],
    voxelWorld: {} as CqnlProjectWorkingSet['voxelWorld'],
    epocPlanet: {} as CqnlProjectWorkingSet['epocPlanet'],
    umlModel: {
      id: 'm1',
      preset: 'empty',
      name: 'Empty',
      description: '',
      classes: [],
      relations: [],
    },
    projectScope: 'single',
    activeKitProjectId: null,
    napkinDoc: { title: 'Test', note: '', strokes: [], stamps: [], wires: [] },
    specDoc: null,
    ...overrides,
  };
}

test('round-trips autosave envelope with CRC32 and FNV-1a verification', () => {
  const storage = createMemoryStorage();
  const ws = makeWorkingSet({ ideaPrompt: 'ESP32 ultrasonic rover' });

  const saved = saveProjectAutosave(ws, {
    storage,
    activeTab: 'studio',
    reason: 'before_ai',
    nowIso: '2027-01-01T12:00:00.000Z',
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.compacted, false);
  assert.equal(saved.envelope?.schema, AUTOSAVE_SCHEMA);
  assert.equal(saved.envelope?.reason, 'before_ai');

  const loaded = loadProjectAutosave(storage);
  assert.equal(loaded.found, true);
  assert.equal(loaded.valid, true);
  assert.equal(loaded.envelope?.workingSet.ideaPrompt, 'ESP32 ultrasonic rover');
  assert.equal(loaded.envelope?.crc32, saved.envelope?.crc32);
  assert.equal(loaded.envelope?.fnv1a64, saved.envelope?.fnv1a64);
});

test('detects checksum tampering and corrupted JSON safely', () => {
  const storage = createMemoryStorage();
  const ws = makeWorkingSet();
  saveProjectAutosave(ws, { storage });

  const raw = storage.getItem(AUTOSAVE_STORAGE_KEY)!;
  const tampered = raw.replace('Build a smart thermostat', 'Tampered prompt');
  storage.setItem(AUTOSAVE_STORAGE_KEY, tampered);

  const loaded = loadProjectAutosave(storage);
  assert.equal(loaded.found, true);
  assert.equal(loaded.valid, false);
  assert.match(loaded.error ?? '', /checksum mismatch/i);

  storage.setItem(AUTOSAVE_STORAGE_KEY, '{not-valid-json');
  const badJson = loadProjectAutosave(storage);
  assert.equal(badJson.found, true);
  assert.equal(badJson.valid, false);
});

test('falls back to compacted working set on QuotaExceededError', () => {
  const bigFile = 'A'.repeat(25_000);
  const ws = makeWorkingSet({
    customFiles: [{ path: 'src/huge.cpp', content: bigFile }],
    fileOverrides: { 'src/small.cpp': 'int x = 1;' },
  });
  const storage = createMemoryStorage(5_000);

  const res = saveProjectAutosave(ws, { storage, activeTab: 'logic' });
  assert.equal(res.ok, true);
  assert.equal(res.compacted, true);
  assert.equal(res.envelope?.compacted, true);

  const loaded = loadProjectAutosave(storage);
  assert.equal(loaded.valid, true);
  assert.equal(loaded.envelope?.workingSet.customFiles.length, 0);
  assert.equal(loaded.envelope?.workingSet.fileOverrides['src/small.cpp'], 'int x = 1;');
});

test('tracks dirty-session crash sentinel and clearProjectAutosave', () => {
  const storage = createMemoryStorage();
  assert.equal(wasPreviousSessionDirty(storage), false);

  markSessionDirty(storage);
  assert.equal(storage.getItem(SESSION_DIRTY_KEY), '1');
  assert.equal(wasPreviousSessionDirty(storage), true);

  markSessionClean(storage);
  assert.equal(wasPreviousSessionDirty(storage), false);

  saveProjectAutosave(makeWorkingSet(), { storage });
  assert.equal(loadProjectAutosave(storage).found, true);
  clearProjectAutosave(storage);
  assert.equal(loadProjectAutosave(storage).found, false);
});

test('hasMeaningfulProjectState avoids clobbering with empty initial state', () => {
  assert.equal(
    hasMeaningfulProjectState(
      makeWorkingSet({ name: 'Untitled ()', wysiwygAppName: 'Untitled ()', ideaPrompt: '   ' })
    ),
    false
  );
  assert.equal(
    hasMeaningfulProjectState(
      makeWorkingSet({ name: 'RoverCrashTest', wysiwygAppName: 'RoverCrashTest', ideaPrompt: '' })
    ),
    true
  );
  assert.equal(hasMeaningfulProjectState(makeWorkingSet({ ideaPrompt: 'TicTacToe' })), true);
  assert.equal(
    hasMeaningfulProjectState(
      makeWorkingSet({
        name: 'Untitled ()',
        wysiwygAppName: 'Untitled ()',
        ideaPrompt: '',
        customFiles: [{ path: 'src/a.h', content: '//' }],
      })
    ),
    true
  );
});
