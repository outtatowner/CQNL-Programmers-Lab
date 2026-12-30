import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEsp32CqnlQtLibraryFiles } from './esp32_cqnl_qt_lib';
import { DEFAULT_ESP32_CONFIG, applyChipDefaultPins, type Esp32ChipVariantId } from './esp32s3';
import { createSeededHwaStore, prependHwaHolon } from './hwa_cons';
import { buildStoreZip } from './esp32_ide';

test('ESP32_CQNL_QT<T> library generates 13 freestanding zero-moc files for any ESP32*', () => {
  const hwa = prependHwaHolon(createSeededHwaStore(64), {
    tag: 'HWA||DEMO',
    layer: 'L7',
    payload: 'sketch_root',
  });
  const cfg = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c5');
  const files = buildEsp32CqnlQtLibraryFiles(cfg, hwa, 'DualBand Node', []);

  assert.equal(files.length, 13);
  const paths = new Set(files.map((f) => f.path));
  for (const required of [
    'library.json',
    'library.properties',
    'CMakeLists.txt',
    'include/esp32_cqnl_qt.hpp',
    'include/esp32_cqnl_target_max.hpp',
    'include/esp32_cqnl_a01u_barrier.hpp',
    'include/esp32_cqnl_hwa_cons.hpp',
    'include/esp32_cqnl_q16_organelle.hpp',
    'include/esp32_cqnl_qt_face.hpp',
    'include/esp32_cqnl_transport.hpp',
    'examples/esp32_any_target/esp32_any_target.ino',
    'test/test_esp32_cqnl_qt_host.cpp',
    'README.md',
  ]) {
    assert.ok(paths.has(required), `Missing library file: ${required}`);
  }

  for (const file of files) {
    assert.ok(!file.content.includes('Q_OBJECT'), `Forbidden Q_OBJECT in ${file.path}`);
    assert.ok(!/\bslots\s*:/.test(file.content), `Forbidden slots: label in ${file.path}`);
  }

  const targetHdr = files.find((f) => f.path === 'include/esp32_cqnl_target_max.hpp')!;
  for (const macro of [
    'CONFIG_IDF_TARGET_ESP32',
    'CONFIG_IDF_TARGET_ESP32S2',
    'CONFIG_IDF_TARGET_ESP32S3',
    'CONFIG_IDF_TARGET_ESP32C2',
    'CONFIG_IDF_TARGET_ESP32C3',
    'CONFIG_IDF_TARGET_ESP32C5',
    'CONFIG_IDF_TARGET_ESP32C6',
    'CONFIG_IDF_TARGET_ESP32C61',
    'CONFIG_IDF_TARGET_ESP32H2',
    'CONFIG_IDF_TARGET_ESP32P4',
  ]) {
    assert.ok(targetHdr.content.includes(macro), `Missing target dispatch macro ${macro}`);
  }

  const barrierHdr = files.find((f) => f.path === 'include/esp32_cqnl_a01u_barrier.hpp')!;
  assert.ok(barrierHdr.content.includes('memw'));
  assert.ok(barrierHdr.content.includes('fence rw, rw'));

  const transportHdr = files.find((f) => f.path === 'include/esp32_cqnl_transport.hpp')!;
  assert.ok(transportHdr.content.includes('0x50534D52u'));
  assert.ok(transportHdr.content.includes('sizeof(PsmrNetcast44) == 44'));

  const zip = buildStoreZip(files);
  assert.equal(zip[0], 0x50); // 'P'
  assert.equal(zip[1], 0x4b); // 'K'
});

test('ESP32_CQNL_QT<T> library adapts cleanly for esp32_c2, esp32_p4, and esp32_auto', () => {
  const hwa = createSeededHwaStore(32);
  const ids: Esp32ChipVariantId[] = ['esp32_c2', 'esp32_p4', 'esp32_auto'];
  for (const id of ids) {
    const cfg = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, id);
    const files = buildEsp32CqnlQtLibraryFiles(cfg, hwa, `App ${id}`);
    const umbrella = files.find((f) => f.path === 'include/esp32_cqnl_qt.hpp')!;
    assert.ok(umbrella.content.includes(`(. ${id} (. max ()))`));
  }
});
