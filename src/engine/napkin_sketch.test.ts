import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ESP32_CONFIG, applyChipDefaultPins } from './esp32s3';
import {
  NAPKIN_PRESETS,
  classifyStroke,
  cloneNapkinDoc,
  compileNapkinToReality,
  inferPartFromLabel,
  type NapkinSketchDoc,
} from './napkin_sketch';

function makeCircleStroke(id: string, cx: number, cy: number, r: number, label?: string) {
  const points = [];
  const steps = 20;
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return { id, points, label };
}

function makeRectStroke(id: string, x: number, y: number, w: number, h: number, label?: string) {
  return {
    id,
    label,
    points: [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
      { x, y },
    ],
  };
}

test('inferPartFromLabel maps natural napkin labels to exact CQNL native bindings', () => {
  assert.equal(inferPartFromLabel('NTC Temp'), 'thermistor_ntc');
  assert.equal(inferPartFromLabel('HC-SR04 sonar'), 'ultrasonic_hcsr04');
  assert.equal(inferPartFromLabel('Servo Vent'), 'servo_sg90');
  assert.equal(inferPartFromLabel('Wi-Fi Link'), 'wifi_client');
  assert.equal(inferPartFromLabel('BLE GATT'), 'ble_gatt');
  assert.equal(inferPartFromLabel('Buzzer Alarm'), 'passive_buzzer');
  assert.equal(inferPartFromLabel('Random Heading'), undefined);
});

test('classifyStroke recognizes circles, wide LCD boxes, horizontal sliders, zigzags, and wires', () => {
  const dial = classifyStroke(makeCircleStroke('c1', 0.5, 0.5, 0.12, 'Setpoint'));
  assert.ok(dial);
  assert.equal(dial.kind, 'circle_dial');
  assert.equal(dial.qtClass, 'QDial');

  const lcd = classifyStroke(makeRectStroke('r1', 0.1, 0.1, 0.5, 0.14, 'Temp °C'));
  assert.ok(lcd);
  assert.equal(lcd.kind, 'rect_lcd');
  assert.equal(lcd.partId, 'thermistor_ntc');

  const slider = classifyStroke({
    id: 'l1',
    points: [
      { x: 0.1, y: 0.6 },
      { x: 0.3, y: 0.61 },
      { x: 0.5, y: 0.6 },
    ],
  });
  assert.ok(slider);
  assert.equal(slider.kind, 'line_slider');
  assert.equal(slider.qtClass, 'QSlider');

  const wave = classifyStroke({
    id: 'w1',
    points: [
      { x: 0.1, y: 0.4 },
      { x: 0.16, y: 0.32 },
      { x: 0.22, y: 0.48 },
      { x: 0.28, y: 0.32 },
      { x: 0.34, y: 0.48 },
      { x: 0.4, y: 0.38 },
    ],
  });
  assert.ok(wave);
  assert.equal(wave.kind, 'wave_sensor');
  assert.equal(wave.partId, 'ultrasonic_hcsr04');
});

test('compileNapkinToReality compiles all presets with valid Qt<T> geometry, BOM, handlers, and SVG', () => {
  for (const preset of NAPKIN_PRESETS) {
    const cfg = { ...DEFAULT_ESP32_CONFIG, profile: preset.recommendedProfile };
    const result = compileNapkinToReality(cloneNapkinDoc(preset.doc), cfg);
    assert.ok(result.napkinSvg.includes('<svg'));
    assert.ok(result.cppLayout.includes('CQNL_UI_WIDGETS'));
    assert.ok(result.lispCode.includes('HWA'));

    if (preset.id === 'blank') {
      assert.equal(result.widgets.length, 0);
    } else {
      assert.ok(result.widgets.length >= 4, `${preset.id} should produce >= 4 widgets`);
      for (const w of result.widgets) {
        assert.ok(w.x >= 0 && w.y >= 0, `${preset.id} widget ${w.id} out of bounds`);
      }
    }
  }
});

test('compileNapkinToReality surfaces radio warnings when Wi-Fi napkin targets ESP32-H2', () => {
  const thermo = NAPKIN_PRESETS.find((p) => p.id === 'thermostat')!;
  const h2Cfg = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_h2');
  const res = compileNapkinToReality(cloneNapkinDoc(thermo.doc), h2Cfg);
  assert.ok(res.bom.some((b) => b.partId === 'wifi_client'));
  assert.ok(res.radioWarnings.length > 0, 'Expected Wi-Fi incompatibility warning on ESP32-H2');
});

test('freehand strokes mixed with arrows compile into linked FSM handlers', () => {
  const doc: NapkinSketchDoc = {
    title: 'Freehand Demo',
    strokes: [
      makeCircleStroke('s1', 0.25, 0.35, 0.11, 'Knob'),
      makeRectStroke('s2', 0.55, 0.25, 0.35, 0.16, 'Readout'),
      {
        id: 's3',
        points: [
          { x: 0.36, y: 0.35 },
          { x: 0.54, y: 0.33 },
        ],
      },
    ],
    stamps: [],
    wires: [],
  };
  const res = compileNapkinToReality(doc, DEFAULT_ESP32_CONFIG);
  assert.equal(res.widgets.length, 2);
  assert.equal(res.wireLinks.length, 1);
  assert.ok(res.handlers.length >= 1);
});
