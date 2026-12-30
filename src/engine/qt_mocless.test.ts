import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QT_MOCLESS_COMPAT_MATRIX,
  QT_PLATFORM_TARGETS,
  estimateMoclessRamBytes,
  generateMoclessHeader,
} from './qt_mocless';
import { QT_ELEMENT_CATALOG } from './qt_wysiwyg';

test('every QT_ELEMENT_CATALOG element has a matching cross-platform mocless entry', () => {
  assert.equal(QT_MOCLESS_COMPAT_MATRIX.length, QT_ELEMENT_CATALOG.length);
  const matrixMap = new Map(QT_MOCLESS_COMPAT_MATRIX.map((e) => [e.qtClass, e]));
  for (const item of QT_ELEMENT_CATALOG) {
    const entry = matrixMap.get(item.qtClass);
    assert.ok(entry, `missing compat entry for ${item.qtClass}`);
    assert.equal(entry.esp32Ready, true);
    assert.equal(entry.desktopReady, true);
    assert.equal(entry.mobileReady, true);
    assert.equal(entry.wasmReady, true);
    assert.ok(entry.byteFootprint > 0);
  }
});

test('all platform targets require zero moc', () => {
  assert.ok(QT_PLATFORM_TARGETS.length >= 6);
  for (const target of QT_PLATFORM_TARGETS) {
    assert.equal(target.requiresMoc, false);
  }
});

test('generateMoclessHeader emits valid header-only C++17 with hwa dispatch and no slots macro', () => {
  const hdr = generateMoclessHeader('Thermostat', ['QLCDNumber', 'QDial', 'QComboBox', 'QStatusBar']);
  assert.ok(hdr.includes('HEADER_ONLY_MOCLESS_C++17'));
  assert.ok(hdr.includes('QT6_MOCLESS_PARITY_C++17'));
  assert.ok(hdr.includes('hwa_connect'));
  assert.ok(hdr.includes('struct QDialT'));
  assert.ok(hdr.includes('struct QTableWidgetT'));
  assert.ok(hdr.includes('struct QMessageBoxT'));
  assert.ok(!/\bslots\s*:/.test(hdr), 'must never emit Qt slots macro');
  assert.ok(!/\bQ_OBJECT\b/.test(hdr.replace(/zero Q_OBJECT/g, '')), 'must never use Q_OBJECT macro');

  const ram = estimateMoclessRamBytes(['QLCDNumber', 'QDial']);
  assert.ok(ram > 0 && ram < 512);
});

