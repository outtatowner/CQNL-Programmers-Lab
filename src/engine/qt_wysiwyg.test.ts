import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG, getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';
import {
  buildFb1FrameData,
  evaluateQtButtonAction,
  nextUniqueWidgetId,
} from './qt_fb1';
import {
  QT_ELEMENT_CATALOG,
  clampWidgetToScreen,
  defaultWysiwygWidgets,
  generateWysiwygCode,
  type QtCanvasWidget,
} from './qt_wysiwyg';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';

test('QT_ELEMENT_CATALOG defines all 109 typed mocless Qt<T> elements including core UI, views, network, and hardware bindings', () => {
  assert.equal(QT_ELEMENT_CATALOG.length, 109);
  const classes = new Set(QT_ELEMENT_CATALOG.map((item) => item.qtClass));
  for (const core of [
    'QLabel',
    'QLineEdit',
    'QLCDNumber',
    'QPushButton',
    'QSlider',
    'QCheckBox',
    'QProgressBar',
    'QDial',
    'QComboBox',
    'QTabWidget',
    'QTableWidget',
    'QStatusBar',
    'QMessageBox',
    'QWiFiClient',
    'QHttpRequest',
    'QWebSocket',
    'QMqttClient',
    'QBleGatt',
    'QMeshPeer',
  ] as const) {
    assert.ok(classes.has(core), `missing ${core}`);
  }
});

test('nextUniqueWidgetId never collides after deletion or starting from () Blank', () => {
  const empty: QtCanvasWidget[] = [];
  assert.equal(nextUniqueWidgetId(empty, 'QPushButton'), 'push_1');

  const withGap = [{ id: 'push_2' }, { id: 'push_3' }];
  assert.equal(nextUniqueWidgetId(withGap, 'QPushButton'), 'push_1');

  const full = [{ id: 'push_1' }, { id: 'push_2' }, { id: 'push_3' }];
  assert.equal(nextUniqueWidgetId(full, 'QPushButton'), 'push_4');
});

test('clampWidgetToScreen keeps widgets strictly inside display bounds', () => {
  const oversized: QtCanvasWidget = {
    id: 'w_big',
    qtClass: 'QPushButton',
    label: 'Too Big',
    x: 200,
    y: 190,
    w: 180,
    h: 120,
    action: '(+ 1 2)',
    value: '0',
    color: 'sky',
  };
  const clamped = clampWidgetToScreen(oversized, 128, 64);
  assert.ok(clamped.x >= 0);
  assert.ok(clamped.y >= 0);
  assert.ok(clamped.x + clamped.w <= 128);
  assert.ok(clamped.y + clamped.h <= 64);

  const negative: QtCanvasWidget = {
    ...oversized,
    id: 'w_neg',
    x: -40,
    y: -15,
    w: 48,
    h: 24,
  };
  const clampedNeg = clampWidgetToScreen(negative, 240, 240);
  assert.equal(clampedNeg.x, 0);
  assert.equal(clampedNeg.y, 0);
});

test('defaultWysiwygWidgets fits every screen profile cleanly', () => {
  const profiles: Esp32DisplayProfile[] = [
    'st7789_240',
    'ili9341_320',
    'ssd1306_128',
    'gc9a01_240',
    'sh8601_466',
  ];
  for (const profile of profiles) {
    const meta = getEsp32Profile(profile);
    const widgets = defaultWysiwygWidgets(profile, 'calculator');
    assert.ok(widgets.length >= 3);
    for (const w of widgets) {
      assert.ok(w.x >= 0 && w.y >= 0, `${profile}/${w.id} negative origin`);
      assert.ok(w.x + w.w <= meta.width, `${profile}/${w.id} exceeds width ${meta.width}`);
      assert.ok(w.y + w.h <= meta.height, `${profile}/${w.id} exceeds height ${meta.height}`);
    }
  }
});

test('generateWysiwygCode produces /dev/fb1 Qt<T> layout for both Calculator and () Blank', () => {
  const widgets = defaultWysiwygWidgets('st7789_240', 'calculator');
  const code = generateWysiwygCode(widgets, 'Lab Qt Calc', 'st7789_240');

  assert.ok(code.lisp.includes('define ui_name'));
  assert.ok(code.cpp.includes('QtFb1Widget'));
  assert.ok(code.cpp.includes('cqnl_render_qt_fb1'));
  assert.ok(code.html.includes('<canvas'));
  assert.ok(code.html.includes('/fb1.bin'));
  assert.ok(code.html.includes('/fb0.bin'));

  const compiled = compileLispToAsm(code.lisp);
  assert.equal(compiled.errors.length, 0);
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0);
  const vm = runVM(createInitialVMState(), program, 4000);
  assert.equal(vm.flags.halted, true);
  assert.equal(vm.error, null);

  // Also test empty () Blank app compiles cleanly on VM
  const blankCode = generateWysiwygCode([], 'Blank App', 'st7789_240');
  const blankCompiled = compileLispToAsm(blankCode.lisp);
  assert.equal(blankCompiled.errors.length, 0);
  const blankVm = runVM(createInitialVMState(), assemble(blankCompiled.asm, blankCompiled.lineMap), 2000);
  assert.equal(blankVm.flags.halted, true);
  assert.equal(blankVm.error, null);
});

test('buildFb1FrameData tracks widget changes and formats binary packet hex', () => {
  const calcWidgets = defaultWysiwygWidgets('st7789_240', 'calculator');
  const sensorWidgets = defaultWysiwygWidgets('st7789_240', 'sensor');

  const fb1Calc = buildFb1FrameData(DEFAULT_ESP32_CONFIG, calcWidgets, '42', 0);
  const fb1Sensor = buildFb1FrameData(DEFAULT_ESP32_CONFIG, sensorWidgets, '42', 0);

  assert.equal(fb1Calc.width, 240);
  assert.equal(fb1Calc.height, 240);
  assert.equal(fb1Calc.bufferBytes, 240 * 16 * 2);
  assert.equal(fb1Calc.packetHexRows.length, 4);
  assert.notEqual(fb1Calc.checksumHex, fb1Sensor.checksumHex);

  const oledFb1 = buildFb1FrameData(
    { ...DEFAULT_ESP32_CONFIG, profile: 'ssd1306_128' },
    defaultWysiwygWidgets('ssd1306_128', 'calculator'),
    '42',
    0
  );
  assert.equal(oledFb1.bpp, 1);
  assert.equal(oledFb1.bufferBytes, 1024);
});

test('evaluateQtButtonAction dispatches calculator keys and runs custom Lisp actions on VM', () => {
  assert.deepEqual(evaluateQtButtonAction('(push 7)', '7'), { kind: 'digit', digit: '7' });
  assert.deepEqual(evaluateQtButtonAction('(+ a b)', '+'), { kind: 'op', op: '+' });
  assert.deepEqual(evaluateQtButtonAction('(reset 0)', 'C'), { kind: 'clear' });
  assert.deepEqual(evaluateQtButtonAction('(* 6 7)', '='), { kind: 'equals' });

  const custom = evaluateQtButtonAction('(+ 100 23)', 'Add123');
  assert.equal(custom.kind, 'lisp');
  if (custom.kind === 'lisp') {
    assert.equal(custom.error, null);
    assert.deepEqual(custom.output, ['123']);
  }
});
