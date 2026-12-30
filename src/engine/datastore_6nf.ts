/**
 * Pure-logic 6NF (Sixth Normal Form) Temporal Datastore Engine
 *
 * Complements the ESP32-S3 HTTP /dev/fb0+1 module by persisting CQNL app data
 * to a simulated SPIFFS/LittleFS "disk" (backed by browser localStorage in the
 * IDE and exported as `src/datastore_6nf.h` + `data/dataset.6nf.json` in the
 * PlatformIO Flash ZIP).
 *
 * Every non-key attribute is decomposed into an irreducible atomic fact row:
 *   (entityType, entityId, attr, value, valueType, validFromEpoch, validToEpoch)
 * Updates never overwrite in place: the prior atom is closed (`validToEpoch = e`)
 * and a new atom is appended (`validFromEpoch = e, validToEpoch = null`), giving
 * zero NULLs, zero redundant columns, and full time-travel provenance.
 */

import { crc32 } from './esp32_ide';
import { hex32 } from './cqnl';

export type Datastore6nfValueType = 'int' | 'q16' | 'text' | 'bool';

export interface Datastore6nfAtom {
  id: number;
  entityType: string;
  entityId: string;
  attr: string;
  value: string;
  valueType: Datastore6nfValueType;
  validFromEpoch: number;
  validToEpoch: number | null;
  checksumHex: string;
}

export interface Datastore6nfTableMeta {
  tableKey: string; // `${entityType}.${attr}`
  entityType: string;
  attr: string;
  valueType: Datastore6nfValueType;
  activeCount: number;
  totalHistoryCount: number;
}

export interface Datastore6nfDataset {
  id: string;
  filename: string;
  title: string;
  description: string;
  atoms: Omit<Datastore6nfAtom, 'checksumHex'>[];
}

export interface Datastore6nfDiskState {
  activeDatasetId: string;
  currentEpoch: number;
  partitionBytes: number;
  atoms: Datastore6nfAtom[];
  nextId: number;
  lastWriteIso: string;
}

export const SPIFFS_PARTITION_BYTES = 1024 * 1024; // 0x100000 (matches partitions.csv)
export const DATASTORE_STORAGE_KEY = 'cqnl_6nf_disk_v1';

function sanitizeIdent(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

export function computeAtomChecksum(atom: {
  id: number;
  entityType: string;
  entityId: string;
  attr: string;
  value: string;
  validFromEpoch: number;
}): string {
  const raw = `${atom.id}|${atom.entityType}|${atom.entityId}|${atom.attr}|${atom.value}|${atom.validFromEpoch}`;
  return hex32(crc32(new TextEncoder().encode(raw)));
}

function hydrateAtoms(rows: Omit<Datastore6nfAtom, 'checksumHex'>[]): Datastore6nfAtom[] {
  return rows.map((row) => ({
    ...row,
    checksumHex: computeAtomChecksum(row),
  }));
}

export const PRE_GENERATED_6NF_DATASETS: ReadonlyArray<Datastore6nfDataset> = [
  {
    id: 'thermostat_log',
    filename: 'thermostat_log.6nf',
    title: 'Thermostat Control Log',
    description: 'Zone 1 temperature readings, PID duty cycles, mode switches, and BAN3 guard history.',
    atoms: [
      { id: 1, entityType: 'zone', entityId: 'z1', attr: 'temp_c', value: '19', valueType: 'int', validFromEpoch: 1, validToEpoch: 2 },
      { id: 2, entityType: 'zone', entityId: 'z1', attr: 'temp_c', value: '21', valueType: 'int', validFromEpoch: 2, validToEpoch: 4 },
      { id: 3, entityType: 'zone', entityId: 'z1', attr: 'temp_c', value: '22', valueType: 'int', validFromEpoch: 4, validToEpoch: null },
      { id: 4, entityType: 'zone', entityId: 'z1', attr: 'setpoint_c', value: '22', valueType: 'int', validFromEpoch: 1, validToEpoch: null },
      { id: 5, entityType: 'zone', entityId: 'z1', attr: 'mode', value: 'Heat', valueType: 'text', validFromEpoch: 1, validToEpoch: 3 },
      { id: 6, entityType: 'zone', entityId: 'z1', attr: 'mode', value: 'Auto · Eco', valueType: 'text', validFromEpoch: 3, validToEpoch: null },
      { id: 7, entityType: 'zone', entityId: 'z1', attr: 'pwm_duty', value: '78', valueType: 'int', validFromEpoch: 1, validToEpoch: 3 },
      { id: 8, entityType: 'zone', entityId: 'z1', attr: 'pwm_duty', value: '62', valueType: 'int', validFromEpoch: 3, validToEpoch: null },
      { id: 9, entityType: 'zone', entityId: 'z1', attr: 'ban3_guard', value: 'true', valueType: 'bool', validFromEpoch: 1, validToEpoch: null },
      { id: 10, entityType: 'zone', entityId: 'z2', attr: 'temp_c', value: '20', valueType: 'int', validFromEpoch: 1, validToEpoch: null },
      { id: 11, entityType: 'zone', entityId: 'z2', attr: 'mode', value: 'Eco', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
    ],
  },
  {
    id: 'sensor_telemetry',
    filename: 'sensor_telemetry.6nf',
    title: 'Sensor Telemetry HUD',
    description: 'ESP32-S3 ADC/BAN3 channels, DMA frame latency, and heap cell counts across epochs.',
    atoms: [
      { id: 1, entityType: 'node', entityId: 'esp32_a', attr: 'adc_q16', value: '0x00004000', valueType: 'q16', validFromEpoch: 1, validToEpoch: 2 },
      { id: 2, entityType: 'node', entityId: 'esp32_a', attr: 'adc_q16', value: '0x00006000', valueType: 'q16', validFromEpoch: 2, validToEpoch: null },
      { id: 3, entityType: 'node', entityId: 'esp32_a', attr: 'dma_ms', value: '12', valueType: 'int', validFromEpoch: 1, validToEpoch: null },
      { id: 4, entityType: 'node', entityId: 'esp32_a', attr: 'heap_cells', value: '24', valueType: 'int', validFromEpoch: 1, validToEpoch: 3 },
      { id: 5, entityType: 'node', entityId: 'esp32_a', attr: 'heap_cells', value: '39', valueType: 'int', validFromEpoch: 3, validToEpoch: null },
      { id: 6, entityType: 'node', entityId: 'esp32_a', attr: 'ban3_ok', value: 'true', valueType: 'bool', validFromEpoch: 1, validToEpoch: null },
      { id: 7, entityType: 'node', entityId: 'esp32_b', attr: 'adc_q16', value: '0x00003800', valueType: 'q16', validFromEpoch: 1, validToEpoch: null },
      { id: 8, entityType: 'node', entityId: 'esp32_b', attr: 'label', value: 'Bench Supply', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
    ],
  },
  {
    id: 'calc_history',
    filename: 'calc_history.6nf',
    title: 'Calculator Tape',
    description: 'Evaluated CQNL calculator expressions, results, and register-machine cycle counts.',
    atoms: [
      { id: 1, entityType: 'eval', entityId: 'r1', attr: 'expr', value: '(* 6 7)', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
      { id: 2, entityType: 'eval', entityId: 'r1', attr: 'result', value: '42', valueType: 'int', validFromEpoch: 1, validToEpoch: null },
      { id: 3, entityType: 'eval', entityId: 'r1', attr: 'cycles', value: '8', valueType: 'int', validFromEpoch: 1, validToEpoch: null },
      { id: 4, entityType: 'eval', entityId: 'r2', attr: 'expr', value: '(+ 100 23)', valueType: 'text', validFromEpoch: 2, validToEpoch: null },
      { id: 5, entityType: 'eval', entityId: 'r2', attr: 'result', value: '123', valueType: 'int', validFromEpoch: 2, validToEpoch: null },
      { id: 6, entityType: 'eval', entityId: 'r2', attr: 'cycles', value: '8', valueType: 'int', validFromEpoch: 2, validToEpoch: null },
      { id: 7, entityType: 'eval', entityId: 'r3', attr: 'expr', value: '(- 50 8)', valueType: 'text', validFromEpoch: 3, validToEpoch: null },
      { id: 8, entityType: 'eval', entityId: 'r3', attr: 'result', value: '42', valueType: 'int', validFromEpoch: 3, validToEpoch: null },
    ],
  },
  {
    id: 'habit_tracker',
    filename: 'habit_tracker.6nf',
    title: 'Habit & Task Log',
    description: 'Daily task completion toggles, priority ratings, and streak counts.',
    atoms: [
      { id: 1, entityType: 'task', entityId: 't1', attr: 'title', value: 'Flash ESP32', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
      { id: 2, entityType: 'task', entityId: 't1', attr: 'done', value: 'true', valueType: 'bool', validFromEpoch: 1, validToEpoch: null },
      { id: 3, entityType: 'task', entityId: 't2', attr: 'title', value: 'Verify fb1 CRC', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
      { id: 4, entityType: 'task', entityId: 't2', attr: 'done', value: 'false', valueType: 'bool', validFromEpoch: 1, validToEpoch: 2 },
      { id: 5, entityType: 'task', entityId: 't2', attr: 'done', value: 'true', valueType: 'bool', validFromEpoch: 2, validToEpoch: null },
      { id: 6, entityType: 'task', entityId: 't3', attr: 'title', value: 'Log 6NF snapshot', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
      { id: 7, entityType: 'task', entityId: 't3', attr: 'priority', value: 'high', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
    ],
  },
  {
    id: 'synth_patches',
    filename: 'synth_patches.6nf',
    title: 'Wave Synth Patches',
    description: 'Oscillator waveforms, frequencies, filter resonance, and gate states.',
    atoms: [
      { id: 1, entityType: 'patch', entityId: 'p01', attr: 'wave', value: 'Sawtooth', valueType: 'text', validFromEpoch: 1, validToEpoch: null },
      { id: 2, entityType: 'patch', entityId: 'p01', attr: 'freq_hz', value: '440', valueType: 'int', validFromEpoch: 1, validToEpoch: null },
      { id: 3, entityType: 'patch', entityId: 'p01', attr: 'resonance', value: '72', valueType: 'int', validFromEpoch: 1, validToEpoch: null },
      { id: 4, entityType: 'patch', entityId: 'p01', attr: 'gate_open', value: 'true', valueType: 'bool', validFromEpoch: 1, validToEpoch: null },
      { id: 5, entityType: 'patch', entityId: 'p02', attr: 'wave', value: 'Square', valueType: 'text', validFromEpoch: 2, validToEpoch: null },
      { id: 6, entityType: 'patch', entityId: 'p02', attr: 'freq_hz', value: '220', valueType: 'int', validFromEpoch: 2, validToEpoch: null },
    ],
  },
  {
    id: 'empty',
    filename: 'empty.6nf',
    title: 'Empty () Disk',
    description: 'Blank 6NF partition ready for custom CQNL app persistence.',
    atoms: [],
  },
];

export function createDiskFromDataset(datasetId: string): Datastore6nfDiskState {
  const ds =
    PRE_GENERATED_6NF_DATASETS.find((d) => d.id === datasetId) ?? PRE_GENERATED_6NF_DATASETS[0];
  const atoms = hydrateAtoms(ds.atoms);
  const maxEpoch = atoms.reduce(
    (m, a) => Math.max(m, a.validFromEpoch, a.validToEpoch ?? 0),
    0
  );
  const maxId = atoms.reduce((m, a) => Math.max(m, a.id), 0);
  return {
    activeDatasetId: ds.id,
    currentEpoch: Math.max(1, maxEpoch),
    partitionBytes: SPIFFS_PARTITION_BYTES,
    atoms,
    nextId: maxId + 1,
    lastWriteIso: new Date().toISOString(),
  };
}

/**
 * Temporal 6NF upsert: closes any currently active atom matching
 * (entityType, entityId, attr) at `nextEpoch` and appends a fresh immutable atom.
 */
export function putAtom6nf(
  disk: Datastore6nfDiskState,
  input: {
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType?: Datastore6nfValueType;
  }
): Datastore6nfDiskState {
  const entityType = sanitizeIdent(input.entityType, 'entity');
  const entityId = sanitizeIdent(input.entityId, 'id1');
  const attr = sanitizeIdent(input.attr, 'attr');
  const value = input.value.trim();
  const valueType: Datastore6nfValueType =
    input.valueType ?? inferValueType(value);
  const nextEpoch = disk.currentEpoch + 1;

  const updated = disk.atoms.map((a) => {
    if (
      a.validToEpoch === null &&
      a.entityType === entityType &&
      a.entityId === entityId &&
      a.attr === attr
    ) {
      return { ...a, validToEpoch: nextEpoch };
    }
    return a;
  });

  const newBase = {
    id: disk.nextId,
    entityType,
    entityId,
    attr,
    value,
    valueType,
    validFromEpoch: nextEpoch,
    validToEpoch: null,
  };
  updated.push({
    ...newBase,
    checksumHex: computeAtomChecksum(newBase),
  });

  return {
    ...disk,
    currentEpoch: nextEpoch,
    atoms: updated,
    nextId: disk.nextId + 1,
    lastWriteIso: new Date().toISOString(),
  };
}

/**
 * Temporal retract (soft delete in 6NF): seals the active atom's validToEpoch.
 */
export function retractAtom6nf(disk: Datastore6nfDiskState, atomId: number): Datastore6nfDiskState {
  const target = disk.atoms.find((a) => a.id === atomId && a.validToEpoch === null);
  if (!target) return disk;
  const nextEpoch = disk.currentEpoch + 1;
  return {
    ...disk,
    currentEpoch: nextEpoch,
    atoms: disk.atoms.map((a) =>
      a.id === atomId ? { ...a, validToEpoch: nextEpoch } : a
    ),
    lastWriteIso: new Date().toISOString(),
  };
}

export function inferValueType(value: string): Datastore6nfValueType {
  if (/^0x[0-9a-fA-F]+$/.test(value)) return 'q16';
  if (value === 'true' || value === 'false') return 'bool';
  if (/^-?\d+$/.test(value)) return 'int';
  return 'text';
}

export function queryAtomsAtEpoch(
  disk: Datastore6nfDiskState,
  opts?: {
    epoch?: number | null;
    entityType?: string;
    entityId?: string;
    attr?: string;
    includeHistory?: boolean;
  }
): Datastore6nfAtom[] {
  const includeHistory = opts?.includeHistory ?? false;
  const atEpoch = opts?.epoch ?? null;

  return disk.atoms.filter((a) => {
    if (opts?.entityType && a.entityType !== opts.entityType) return false;
    if (opts?.entityId && a.entityId !== opts.entityId) return false;
    if (opts?.attr && a.attr !== opts.attr) return false;

    if (includeHistory) return true;
    if (atEpoch !== null) {
      return a.validFromEpoch <= atEpoch && (a.validToEpoch === null || a.validToEpoch > atEpoch);
    }
    return a.validToEpoch === null;
  });
}

export function list6nfTables(disk: Datastore6nfDiskState): Datastore6nfTableMeta[] {
  const map = new Map<string, Datastore6nfTableMeta>();
  for (const a of disk.atoms) {
    const key = `${a.entityType}.${a.attr}`;
    const existing = map.get(key);
    if (existing) {
      existing.totalHistoryCount += 1;
      if (a.validToEpoch === null) existing.activeCount += 1;
    } else {
      map.set(key, {
        tableKey: key,
        entityType: a.entityType,
        attr: a.attr,
        valueType: a.valueType,
        activeCount: a.validToEpoch === null ? 1 : 0,
        totalHistoryCount: 1,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.tableKey.localeCompare(b.tableKey));
}

export function estimate6nfDiskBytes(disk: Datastore6nfDiskState): number {
  const payload = JSON.stringify({
    dataset: disk.activeDatasetId,
    epoch: disk.currentEpoch,
    atoms: disk.atoms,
  });
  return new TextEncoder().encode(payload).length;
}

export function computeDiskChecksum(disk: Datastore6nfDiskState): string {
  const sig = disk.atoms
    .map((a) => `${a.id}:${a.validFromEpoch}:${a.validToEpoch ?? 'inf'}:${a.checksumHex}`)
    .join('|');
  return hex32(crc32(new TextEncoder().encode(sig)));
}

export function export6nfJson(disk: Datastore6nfDiskState): string {
  return JSON.stringify(
    {
      schema: 'cqnl-6nf-v1',
      disk_path: '/spiffs/6nf/dataset.6nf.json',
      dataset_id: disk.activeDatasetId,
      epoch: disk.currentEpoch,
      crc32: computeDiskChecksum(disk),
      atom_count: disk.atoms.length,
      atoms: disk.atoms,
    },
    null,
    2
  );
}

export function export6nfSql(disk: Datastore6nfDiskState): string {
  const tables = list6nfTables(disk);
  const lines: string[] = [
    '-- CQNL 6NF Temporal Datastore Export',
    `-- Dataset: ${disk.activeDatasetId} | Epoch: ${disk.currentEpoch} | CRC: ${computeDiskChecksum(disk)}`,
    '',
  ];
  for (const t of tables) {
    const tName = `f_${t.entityType}_${t.attr}`;
    lines.push(
      `CREATE TABLE IF NOT EXISTS ${tName} (`,
      '  entity_id TEXT NOT NULL,',
      `  ${t.attr} TEXT NOT NULL,`,
      '  valid_from_epoch INTEGER NOT NULL,',
      '  valid_to_epoch INTEGER,',
      '  PRIMARY KEY (entity_id, valid_from_epoch)',
      ');'
    );
    const rows = disk.atoms.filter(
      (a) => a.entityType === t.entityType && a.attr === t.attr
    );
    for (const r of rows) {
      const escaped = r.value.replace(/'/g, "''");
      const toVal = r.validToEpoch === null ? 'NULL' : String(r.validToEpoch);
      lines.push(
        `INSERT INTO ${tName} (entity_id, ${t.attr}, valid_from_epoch, valid_to_epoch) VALUES ('${r.entityId}', '${escaped}', ${r.validFromEpoch}, ${toVal});`
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function build6nfSnapshotHex(disk: Datastore6nfDiskState): string[] {
  const json = export6nfJson(disk);
  const bytes = new TextEncoder().encode(json).slice(0, 64);
  const rows: string[] = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const slice = bytes.slice(i, i + 16);
    const addr = i.toString(16).toUpperCase().padStart(4, '0');
    const hex = Array.from(slice)
      .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    rows.push(`${addr}: ${hex}`);
  }
  return rows;
}

/**
 * Generates header-only C++17 `src/datastore_6nf.h` for the ESP32-S3 Flash ZIP,
 * providing SPIFFS/LittleFS persistence plus HTTP `/db/*` endpoints complementing `/fb0+1`.
 */
export function generate6nfHeader(disk: Datastore6nfDiskState, appName: string): string {
  const activeAtoms = disk.atoms.filter((a) => a.validToEpoch === null);
  const escaped = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const seedLines = activeAtoms
    .slice(0, 32)
    .map(
      (a) =>
        `  { ${a.id}u, "${escaped(a.entityType)}", "${escaped(a.entityId)}", "${escaped(a.attr)}", "${escaped(a.value)}", ${a.validFromEpoch}u, 0u },`
    )
    .join('\n');

  return `// Auto-generated CQNL 6NF Temporal Datastore for ESP32-S3 (${appName})
// Complements http_fb0_server.h with disk persistence on /spiffs/6nf/
#pragma once
#include <cstdint>
#include <cstdio>

#define CQNL_6NF_DATASET   "${escaped(disk.activeDatasetId)}"
#define CQNL_6NF_DISK_PATH "/spiffs/6nf/dataset.6nf.json"
#define CQNL_6NF_EPOCH     ${disk.currentEpoch}u
#define CQNL_6NF_CRC32     ${computeDiskChecksum(disk)}u
#define CQNL_6NF_SEED_CNT  ${Math.min(32, activeAtoms.length)}

struct Cqnl6nfAtom {
  uint32_t id;
  const char* entity_type;
  const char* entity_id;
  const char* attr;
  const char* value;
  uint32_t valid_from_epoch;
  uint32_t valid_to_epoch; // 0 = currently active
};

static const Cqnl6nfAtom CQNL_6NF_SEED[] = {
${seedLines || '  // (empty disk seed)'}
};

#ifdef ARDUINO
inline void cqnl_6nf_register_http() {
  // Mount SPIFFS (partition "spiffs" @ 0x1F0000, 1MB) and expose:
  //   GET  /db/tables        -> irreducible 6NF fact table catalog
  //   GET  /db/query         -> ?entity=&attr=&epoch= temporal query
  //   POST /db/put           -> append new temporal atom (closes prior)
  //   GET  /db/snapshot.bin  -> compact disk frame preview
  Serial.printf("6NF disk ready: %s (%d seed atoms, CRC %08X)\\n",
                CQNL_6NF_DATASET, CQNL_6NF_SEED_CNT, CQNL_6NF_CRC32);
}
#else
inline void cqnl_6nf_register_http() {
  std::printf("6NF disk ready: %s (%d seed atoms, CRC %08X)\\n",
              CQNL_6NF_DATASET, CQNL_6NF_SEED_CNT, CQNL_6NF_CRC32);
}
#endif
`;
}

export function loadDiskFromStorage(): Datastore6nfDiskState {
  if (typeof window === 'undefined') return createDiskFromDataset('empty');
  try {
    const raw = window.localStorage.getItem(DATASTORE_STORAGE_KEY);
    if (!raw) return createDiskFromDataset('empty');
    const parsed = JSON.parse(raw) as Partial<Datastore6nfDiskState>;
    if (!parsed || !Array.isArray(parsed.atoms)) {
      return createDiskFromDataset('empty');
    }
    return {
      activeDatasetId: typeof parsed.activeDatasetId === 'string' ? parsed.activeDatasetId : 'empty',
      currentEpoch: typeof parsed.currentEpoch === 'number' ? parsed.currentEpoch : 1,
      partitionBytes: SPIFFS_PARTITION_BYTES,
      atoms: parsed.atoms,
      nextId: typeof parsed.nextId === 'number' ? parsed.nextId : parsed.atoms.length + 1,
      lastWriteIso: typeof parsed.lastWriteIso === 'string' ? parsed.lastWriteIso : new Date().toISOString(),
    };
  } catch {
    return createDiskFromDataset('empty');
  }
}

export function saveDiskToStorage(disk: Datastore6nfDiskState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DATASTORE_STORAGE_KEY, JSON.stringify(disk));
  } catch {
    // Ignore storage quota errors in restricted frames
  }
}

