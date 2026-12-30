import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRE_GENERATED_6NF_DATASETS,
  build6nfSnapshotHex,
  createDiskFromDataset,
  export6nfJson,
  export6nfSql,
  generate6nfHeader,
  list6nfTables,
  putAtom6nf,
  queryAtomsAtEpoch,
  retractAtom6nf,
} from './datastore_6nf';

test('all 6 pre-generated 6NF datasets hydrate with valid checksums and tables', () => {
  assert.equal(PRE_GENERATED_6NF_DATASETS.length, 6);
  for (const ds of PRE_GENERATED_6NF_DATASETS) {
    const disk = createDiskFromDataset(ds.id);
    assert.equal(disk.activeDatasetId, ds.id);
    for (const atom of disk.atoms) {
      assert.match(atom.checksumHex, /^0x[0-9A-F]{8}$/);
    }
    const tables = list6nfTables(disk);
    if (ds.atoms.length > 0) {
      assert.ok(tables.length > 0);
    } else {
      assert.equal(tables.length, 0);
    }
  }
});

test('putAtom6nf performs temporal append-only upsert and supports time-travel queries', () => {
  const disk0 = createDiskFromDataset('thermostat_log');
  const beforeTemp = queryAtomsAtEpoch(disk0, { entityType: 'zone', entityId: 'z1', attr: 'temp_c' });
  assert.equal(beforeTemp.length, 1);
  assert.equal(beforeTemp[0].value, '22');

  const disk1 = putAtom6nf(disk0, {
    entityType: 'zone',
    entityId: 'z1',
    attr: 'temp_c',
    value: '25',
  });
  assert.equal(disk1.currentEpoch, disk0.currentEpoch + 1);
  assert.equal(disk1.atoms.length, disk0.atoms.length + 1);

  const activeNow = queryAtomsAtEpoch(disk1, { entityType: 'zone', entityId: 'z1', attr: 'temp_c' });
  assert.equal(activeNow.length, 1);
  assert.equal(activeNow[0].value, '25');

  const atOldEpoch = queryAtomsAtEpoch(disk1, {
    entityType: 'zone',
    entityId: 'z1',
    attr: 'temp_c',
    epoch: disk0.currentEpoch,
  });
  assert.equal(atOldEpoch.length, 1);
  assert.equal(atOldEpoch[0].value, '22');

  const retracted = retractAtom6nf(disk1, activeNow[0].id);
  const afterRetract = queryAtomsAtEpoch(retracted, { entityType: 'zone', entityId: 'z1', attr: 'temp_c' });
  assert.equal(afterRetract.length, 0);
});

test('exports valid 6NF JSON, SQL DDL, snapshot hex, and C++17 ESP32 header', () => {
  const disk = createDiskFromDataset('calc_history');
  const json = JSON.parse(export6nfJson(disk));
  assert.equal(json.schema, 'cqnl-6nf-v1');
  assert.equal(json.atoms.length, disk.atoms.length);

  const sql = export6nfSql(disk);
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS f_eval_result'));
  assert.ok(sql.includes('INSERT INTO f_eval_result'));

  const hex = build6nfSnapshotHex(disk);
  assert.equal(hex.length, 4);
  assert.match(hex[0], /^0000: /);

  const header = generate6nfHeader(disk, 'CQNL Calculator');
  assert.ok(header.includes('#define CQNL_6NF_DATASET'));
  assert.ok(header.includes('/db/tables'));
  assert.ok(header.includes('/db/query'));
  assert.ok(header.includes('cqnl_6nf_register_http'));
});

