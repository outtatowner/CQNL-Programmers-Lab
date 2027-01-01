import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { createDiskFromDataset } from './datastore_6nf';
import { lowerWidgetsToEmitSpine } from './emit_t_spine';
import { buildEsp32CqnlQtLibraryFiles } from './esp32_cqnl_qt_lib';
import { createHwaConsStore } from './hwa_cons';
import { createQuadbitLattice } from './quadbit_5d';
import { buildFb1FrameData, validateFramebufferSurface } from './qt_fb1';
import { QT_MOCLESS_COMPAT_MATRIX, generateMoclessHeader } from './qt_mocless';
import { applyWidgetToQuadbitCell, upsertWidgetNf6Atom } from './qt_t_nf6_quadbit';
import { CQNL_PRIMITIVE_T, QT_T_MAP, qtClassToT, qtWidgetTypeChain } from './qt_t_typemap';
import { QT_ELEMENT_CATALOG, type QtCanvasWidget } from './qt_wysiwyg';

const CLOSED_T_SET = new Set<string>(CQNL_PRIMITIVE_T);

const ALL_WIDGETS: QtCanvasWidget[] = QT_ELEMENT_CATALOG.map((item, idx) => ({
  id: `w_${idx}_${item.qtClass.slice(1, 5).toLowerCase()}`,
  qtClass: item.qtClass,
  label: item.shortLabel,
  x: (idx % 4) * 56,
  y: Math.floor(idx / 4) * 28,
  w: Math.min(200, item.defaultW),
  h: Math.min(80, item.defaultH),
  action: item.defaultAction,
  value: item.defaultValue,
  color: item.defaultColor,
}));

test('every QtElementClass maps strictly into closed CqnlPrimitiveT with zero unmapped fallbacks', () => {
  assert.equal(QT_ELEMENT_CATALOG.length, 109);
  assert.equal(Object.keys(QT_T_MAP).length, QT_ELEMENT_CATALOG.length);
  assert.equal(QT_MOCLESS_COMPAT_MATRIX.length, QT_ELEMENT_CATALOG.length);

  for (const item of QT_ELEMENT_CATALOG) {
    assert.ok(Object.prototype.hasOwnProperty.call(QT_T_MAP, item.qtClass), `QT_T_MAP missing ${item.qtClass}`);
    const t = qtClassToT(item.qtClass);
    assert.ok(CLOSED_T_SET.has(t), `${item.qtClass} mapped outside closed T: ${t}`);
  }
});

test('every QtElementClass projects cleanly through qtWidgetTypeChain, 6NF, Quadbit, and Emit Spine', () => {
  let disk = createDiskFromDataset('empty');
  let lattice = createQuadbitLattice();

  for (let i = 0; i < ALL_WIDGETS.length; i += 1) {
    const w = ALL_WIDGETS[i];
    const chain = qtWidgetTypeChain(w.qtClass, w.value);
    assert.equal(chain.t, qtClassToT(w.qtClass));
    assert.ok(CLOSED_T_SET.has(chain.t), `invalid T for ${w.qtClass}`);
    disk = upsertWidgetNf6Atom(disk, w, i + 1);
    lattice = applyWidgetToQuadbitCell(lattice, w, i);
  }

  assert.ok(disk.atoms.length > 0, '6NF disk should hold atoms for non-nil widgets');
  const spine = lowerWidgetsToEmitSpine(ALL_WIDGETS);
  assert.equal(spine.projections.length, ALL_WIDGETS.length, 'every widget must project through emit spine');
  assert.ok(spine.lisp.includes('Qt<q16>'), 'emit spine lisp must include QChartView/QSparkline q16 tag');
  assert.ok(spine.asm.includes('HALT'), 'emit spine asm must terminate with HALT');
  assert.ok(spine.projections.every((p) => CLOSED_T_SET.has(p.t)), 'every spine projection must stay within closed T');
});

test('every QtElementClass produces deterministic /dev/fb1 frames and skips overlap warnings for layout/spacer anchors', () => {
  for (const w of ALL_WIDGETS) {
    const f1 = buildFb1FrameData(DEFAULT_ESP32_CONFIG, [w], '42', 1);
    const f2 = buildFb1FrameData(DEFAULT_ESP32_CONFIG, [w], '42', 1);
    assert.equal(f1.checksumHex, f2.checksumHex, `non-deterministic fb1 checksum for ${w.qtClass}`);
    assert.deepEqual(f1.packetHexRows, f2.packetHexRows, `non-deterministic fb1 bytes for ${w.qtClass}`);
  }

  const spacer: QtCanvasWidget = {
    id: 'sp_1',
    qtClass: 'QSpacerItem',
    label: 'Spacer',
    x: 0,
    y: 0,
    w: 120,
    h: 30,
    action: '',
    value: '',
    color: 'slate',
  };
  const btn: QtCanvasWidget = {
    id: 'btn_1',
    qtClass: 'QPushButton',
    label: 'Run',
    x: 4,
    y: 4,
    w: 60,
    h: 24,
    action: '(emit 1)',
    value: '',
    color: 'sky',
  };
  const frame = buildFb1FrameData(DEFAULT_ESP32_CONFIG, [spacer, btn], '0', 1);
  const report = validateFramebufferSurface(DEFAULT_ESP32_CONFIG, [spacer, btn], frame);
  assert.ok(
    !report.checks.some((c) => c.id.startsWith('ov_')),
    'QSpacerItem must not trigger spurious overlap warning'
  );
});

test('mocless C++17 headers emit descriptors, full widget table, and zero Q_OBJECT / slots:', () => {
  const hdr = generateMoclessHeader('Full Catalog Test', ALL_WIDGETS.map((w) => w.qtClass));
  const hdrCodeOnly = hdr.replace(/\/\/.*$/gm, '');
  assert.equal(/Q_OBJECT\b/.test(hdrCodeOnly), false, 'header code must never emit Q_OBJECT');
  assert.equal(/\bslots\s*:/.test(hdrCodeOnly), false, 'header code must never emit slots:');
  assert.ok(hdr.includes('kCatalogDescriptors[]'), 'missing constexpr kCatalogDescriptors');
  assert.ok(hdr.includes('dispatch_widget_event'), 'missing event dispatch helper');

  for (const item of QT_ELEMENT_CATALOG) {
    assert.ok(hdr.includes(`"${item.qtClass}"`), `kCatalogDescriptors missing ${item.qtClass}`);
  }

  const store = createHwaConsStore(64);
  const libFiles = buildEsp32CqnlQtLibraryFiles(DEFAULT_ESP32_CONFIG, store, 'Full Catalog', ALL_WIDGETS);
  const face = libFiles.find((f) => f.path.endsWith('esp32_cqnl_qt_face.hpp'));
  assert.ok(face, 'esp32_cqnl_qt_face.hpp must be emitted');
  const faceCodeOnly = face.content.replace(/\/\/.*$/gm, '');
  assert.equal(/Q_OBJECT\b/.test(faceCodeOnly), false, 'face header code must never emit Q_OBJECT');
  assert.equal(/\bslots\s*:/.test(faceCodeOnly), false, 'face header code must never emit slots:');
  assert.ok(face.content.includes('enum class CqnlPrimitiveTag'));
  assert.ok(face.content.includes('dispatch_ide_widget_event'));
  // Ensure we removed the 24-widget truncation cap
  assert.ok(face.content.includes(`"${ALL_WIDGETS[ALL_WIDGETS.length - 1].id}"`), 'last widget must not be truncated');
});
