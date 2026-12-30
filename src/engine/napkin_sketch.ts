/**
 * Pure-logic Napkin Sketch → ESP32 Reality Compiler
 *
 * Deterministically transforms hand-drawn freehand strokes, stamped UI/hardware
 * blocks, and connecting event arrows from a normalized [0..1] napkin canvas into:
 *   - Pixel-clamped mocless Qt<T> widgets (rect & round ESP32 display profiles)
 *   - Safe-GPIO CQNL native hardware bindings (33 drivers)
 *   - Arrow-derived Qt<T> Lisp event handlers & virtual sensor handlers
 *   - Live Lisp, ASM, and C++17 layout headers
 *   - Bill of Materials (BOM) rows & standalone docs/napkin_sketch.svg blueprint
 */

import {
  CQNL_NATIVE_BINDINGS,
  checkNetworkRadioCompat,
  createHardwareQtWidget,
  getNativeBindingForPart,
  type CqnlNativeBinding,
} from './cqnl_native';
import { getEsp32Chip, getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import {
  buildDefaultHandlersForWidgets,
  type HandlerEventType,
  type QtLispHandler,
} from './lisp_handlers';
import {
  clampWidgetToCircle,
  clampWidgetToScreen,
  generateWysiwygCode,
  getCatalogItem,
  type QtAccentColor,
  type QtCanvasWidget,
  type QtElementClass,
} from './qt_wysiwyg';
import { buildAllVirtualSensorHandlers } from './sensor_handlers';

export type NapkinTool =
  | 'pen'
  | 'wire'
  | 'select'
  | 'lcd'
  | 'button'
  | 'slider'
  | 'dial'
  | 'bar'
  | 'toggle'
  | 'label'
  | 'sensor'
  | 'actuator'
  | 'net'
  | 'erase';

export type NapkinStampKind =
  | 'lcd'
  | 'button'
  | 'slider'
  | 'dial'
  | 'bar'
  | 'toggle'
  | 'label'
  | 'sensor'
  | 'actuator'
  | 'net';

export interface NapkinPoint {
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
}

export interface NapkinStroke {
  id: string;
  points: NapkinPoint[];
  label?: string;
}

export interface NapkinStamp {
  id: string;
  kind: NapkinStampKind;
  x: number; // normalized top-left [0..1]
  y: number;
  w: number;
  h: number;
  label: string;
  partId?: string;
}

export interface NapkinWire {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

export interface NapkinSketchDoc {
  title: string;
  note?: string;
  strokes: NapkinStroke[];
  stamps: NapkinStamp[];
  wires: NapkinWire[];
  backdropDataUrl?: string;
  backdropOpacity?: number;
}

export type RecognizedStrokeKind =
  | 'circle_dial'
  | 'circle_button'
  | 'rect_lcd'
  | 'rect_button'
  | 'rect_group'
  | 'line_slider'
  | 'line_bar'
  | 'wave_sensor'
  | 'wire_arrow';

export interface RecognizedStroke {
  strokeId: string;
  kind: RecognizedStrokeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  qtClass: QtElementClass;
  label: string;
  partId?: string;
  confidence: number;
}

export interface NapkinWireLink {
  wireId: string;
  fromWidgetId: string;
  fromLabel: string;
  toWidgetId: string;
  toLabel: string;
  event: HandlerEventType;
  label: string;
}

export interface NapkinBomRow {
  partId: string;
  name: string;
  hwKind: CqnlNativeBinding['hwKind'];
  hwInterface: string;
  pins: number[];
  unit: string;
  radioWarning: string | null;
}

export interface NapkinCompiledReality {
  appName: string;
  datasetId: 'thermostat_log' | 'sensor_telemetry' | 'calc_history' | 'habit_tracker' | 'synth_patches' | 'empty';
  recognizedStrokes: RecognizedStroke[];
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  wireLinks: NapkinWireLink[];
  bom: NapkinBomRow[];
  lispCode: string;
  asmCode: string;
  cppLayout: string;
  napkinSvg: string;
  radioWarnings: string[];
  summary: string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function sanitizeId(raw: string, fallback: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return clean || fallback;
}

function uniqueId(base: string, used: Set<string>): string {
  let candidate = sanitizeId(base, 'el');
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  let n = 2;
  while (used.has(`${candidate}_${n}`)) n += 1;
  const finalId = `${candidate}_${n}`;
  used.add(finalId);
  return finalId;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PART_KEYWORD_RULES: ReadonlyArray<{ patterns: string[]; partId: string }> = [
  { patterns: ['hc-sr04', 'hcsr04', 'ultrasonic', 'sonar', 'distance', 'range', 'radar', 'dist', 'cm'], partId: 'ultrasonic_hcsr04' },
  { patterns: ['thermistor', 'ntc', 'temp', 'thermo', 'heat', 'climate', '°c', 'celsius'], partId: 'thermistor_ntc' },
  { patterns: ['photoresistor', 'ldr', 'lux', 'light', 'solar', 'ambient', 'sun'], partId: 'photoresistor_ldr' },
  { patterns: ['joystick', 'thumbstick', 'joy'], partId: 'joystick' },
  { patterns: ['potentiometer', 'pot ', 'trim', '10k'], partId: 'potentiometer' },
  { patterns: ['servo', 'sg90', 'vent', 'valve', 'angle', 'arm'], partId: 'servo_sg90' },
  { patterns: ['l293d', 'h-bridge'], partId: 'motor_driver_l293d' },
  { patterns: ['motor', 'fan', 'pump', 'wheel', 'drive'], partId: 'dc_motor' },
  { patterns: ['active buzzer', 'beeper'], partId: 'active_buzzer' },
  { patterns: ['buzzer', 'passive', 'alarm', 'chime', 'beep', 'tone', 'siren'], partId: 'passive_buzzer' },
  { patterns: ['speaker', 'audio', 'synth', 'sound', 'music'], partId: 'speaker' },
  { patterns: ['lcd1602', '16x2', '16×2', 'i2c lcd'], partId: 'lcd1602_i2c' },
  { patterns: ['ssd1306', 'oled', '128x64'], partId: 'oled_ssd1306'.replace('oled_ssd1306', 'ssd1306_128') },
  { patterns: ['7-seg', '7seg', 'seven seg', 'digit led'], partId: 'seg7_display' },
  { patterns: ['led bar', 'bar graph', 'vu meter', 'vu ', '10-seg', 'meter'], partId: 'led_bar' },
  { patterns: ['rgb led', 'rgb', 'neopixel', 'color led'], partId: 'rgb_led' },
  { patterns: ['green led', 'ok led'], partId: 'green_led' },
  { patterns: ['blue led', 'bt led'], partId: 'blue_led' },
  { patterns: ['red led', 'status led', 'alert led', 'led'], partId: 'red_led' },
  { patterns: ['74hc595', 'shift reg', 'latch'], partId: 'shift_74hc595' },
  { patterns: ['ov2640', 'camera', 'cam', 'snap', 'photo'], partId: 'camera_ov2640' },
  { patterns: ['microsd', 'sd card', 'sdcard', 'sdmmc'], partId: 'microsd_1gb' },
  { patterns: ['websocket', 'ws://', 'ws '], partId: 'ws_client' },
  { patterns: ['mqtt', 'broker', 'pub/sub', 'topic'], partId: 'mqtt_client' },
  { patterns: ['http', 'rest', 'webhook', 'api', 'post', 'get'], partId: 'http_client' },
  { patterns: ['ble', 'gatt', 'bluetooth', 'bt '], partId: 'ble_gatt' },
  { patterns: ['thread', 'esp-now', 'espnow', 'mesh', 'zigbee', 'peer'], partId: 'mesh_peer' },
  { patterns: ['wi-fi', 'wifi', 'wlan', 'net', 'radio', 'cloud'], partId: 'wifi_client' },
];

export function inferPartFromLabel(label: string): string | undefined {
  const hay = label.trim().toLowerCase();
  if (!hay) return undefined;
  for (const rule of PART_KEYWORD_RULES) {
    const hit = rule.patterns.some((p) => {
      const trimmed = p.trim();
      if (trimmed.length <= 3 || /^[a-z0-9 ]+$/.test(trimmed)) {
        const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(hay);
      }
      return hay.includes(p);
    });
    if (hit) {
      const binding = getNativeBindingForPart(rule.partId);
      if (binding) return binding.partId;
    }
  }
  return undefined;
}

export function defaultPartForStampKind(kind: NapkinStampKind): string | undefined {
  if (kind === 'sensor') return 'thermistor_ntc';
  if (kind === 'actuator') return 'servo_sg90';
  if (kind === 'net') return 'wifi_client';
  return undefined;
}

export function defaultQtClassForStampKind(kind: NapkinStampKind): QtElementClass {
  switch (kind) {
    case 'lcd': return 'QLCDNumber';
    case 'button': return 'QPushButton';
    case 'slider': return 'QSlider';
    case 'dial': return 'QDial';
    case 'bar': return 'QProgressBar';
    case 'toggle': return 'QCheckBox';
    case 'label': return 'QLabel';
    case 'sensor': return 'QThermistorSensor';
    case 'actuator': return 'QServoGauge';
    case 'net': return 'QWiFiClient';
  }
}

export function defaultStampSize(kind: NapkinStampKind): { w: number; h: number } {
  switch (kind) {
    case 'lcd': return { w: 0.34, h: 0.14 };
    case 'button': return { w: 0.18, h: 0.10 };
    case 'slider': return { w: 0.34, h: 0.08 };
    case 'dial': return { w: 0.18, h: 0.22 };
    case 'bar': return { w: 0.34, h: 0.07 };
    case 'toggle': return { w: 0.24, h: 0.08 };
    case 'label': return { w: 0.32, h: 0.07 };
    case 'sensor': return { w: 0.26, h: 0.14 };
    case 'actuator': return { w: 0.26, h: 0.14 };
    case 'net': return { w: 0.25, h: 0.12 };
  }
}

export function classifyStroke(stroke: NapkinStroke): RecognizedStroke | null {
  const pts = stroke.points;
  if (pts.length < 2) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLen = 0;

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    }
  }

  const w = Math.max(0.02, maxX - minX);
  const h = Math.max(0.02, maxY - minY);
  const diag = Math.hypot(w, h);
  if (pathLen < 0.03 || diag < 0.025) return null;

  const start = pts[0];
  const end = pts[pts.length - 1];
  const closeDist = Math.hypot(end.x - start.x, end.y - start.y);
  const isClosed = closeDist <= Math.max(0.08, diag * 0.38);
  const aspect = w / h;
  const labelHint = stroke.label?.trim() ?? '';
  const inferredPart = labelHint ? inferPartFromLabel(labelHint) : undefined;

  if (isClosed) {
    // Measure radial uniformity to distinguish circles from rectangles
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = w / 2;
    const ry = h / 2;
    let radErr = 0;
    for (const p of pts) {
      const nx = (p.x - cx) / Math.max(0.01, rx);
      const ny = (p.y - cy) / Math.max(0.01, ry);
      radErr += Math.abs(Math.hypot(nx, ny) - 1);
    }
    const meanRadErr = radErr / pts.length;
    const isRound = meanRadErr < 0.22 && aspect >= 0.65 && aspect <= 1.5;

    if (isRound) {
      if (Math.max(w, h) >= 0.14) {
        return {
          strokeId: stroke.id,
          kind: 'circle_dial',
          x: clamp01(minX),
          y: clamp01(minY),
          w: Math.min(0.45, w),
          h: Math.min(0.45, h),
          qtClass: inferredPart ? getNativeBindingForPart(inferredPart)!.qtClass : 'QDial',
          label: labelHint || 'Dial',
          partId: inferredPart,
          confidence: 0.88,
        };
      }
      return {
        strokeId: stroke.id,
        kind: 'circle_button',
        x: clamp01(minX),
        y: clamp01(minY),
        w: Math.max(0.10, w),
        h: Math.max(0.09, h),
        qtClass: inferredPart ? getNativeBindingForPart(inferredPart)!.qtClass : 'QPushButton',
        label: labelHint || 'Tap',
        partId: inferredPart,
        confidence: 0.84,
      };
    }

    // Closed rectangle: large box = group, wide top = LCD, compact = Button
    if (w * h >= 0.18) {
      return {
        strokeId: stroke.id,
        kind: 'rect_group',
        x: clamp01(minX),
        y: clamp01(minY),
        w: Math.min(0.92, w),
        h: Math.min(0.85, h),
        qtClass: inferredPart ? getNativeBindingForPart(inferredPart)!.qtClass : 'QGroupBox',
        label: labelHint || 'Panel',
        partId: inferredPart,
        confidence: 0.78,
      };
    }

    if (aspect >= 1.9 && w >= 0.2) {
      return {
        strokeId: stroke.id,
        kind: 'rect_lcd',
        x: clamp01(minX),
        y: clamp01(minY),
        w: Math.min(0.85, w),
        h: Math.max(0.09, Math.min(0.28, h)),
        qtClass: inferredPart ? getNativeBindingForPart(inferredPart)!.qtClass : 'QLCDNumber',
        label: labelHint || 'Readout',
        partId: inferredPart,
        confidence: 0.85,
      };
    }

    return {
      strokeId: stroke.id,
      kind: 'rect_button',
      x: clamp01(minX),
      y: clamp01(minY),
      w: Math.max(0.12, Math.min(0.5, w)),
      h: Math.max(0.08, Math.min(0.22, h)),
      qtClass: inferredPart ? getNativeBindingForPart(inferredPart)!.qtClass : 'QPushButton',
      label: labelHint || 'Action',
      partId: inferredPart,
      confidence: 0.82,
    };
  }

  // Open stroke: count vertical direction reversals for wave/sensor zigzag
  let flips = 0;
  let lastDir = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const dy = pts[i].y - pts[i - 1].y;
    if (Math.abs(dy) < 0.008) continue;
    const dir = dy > 0 ? 1 : -1;
    if (lastDir !== 0 && dir !== lastDir) flips += 1;
    lastDir = dir;
  }

  if (flips >= 3 && pathLen > diag * 1.25) {
    const sensorPart = inferredPart ?? 'ultrasonic_hcsr04';
    return {
      strokeId: stroke.id,
      kind: 'wave_sensor',
      x: clamp01(minX),
      y: clamp01(minY),
      w: Math.max(0.2, Math.min(0.45, w)),
      h: Math.max(0.12, Math.min(0.24, h)),
      qtClass: getNativeBindingForPart(sensorPart)?.qtClass ?? 'QUltrasonicSensor',
      label: labelHint || 'Sensor',
      partId: sensorPart,
      confidence: 0.79,
    };
  }

  // Mostly horizontal open line → Slider
  if (w > h * 2.4 && Math.abs(end.x - start.x) > 0.12) {
    return {
      strokeId: stroke.id,
      kind: 'line_slider',
      x: clamp01(minX),
      y: clamp01(minY - 0.03),
      w: Math.min(0.85, w),
      h: 0.09,
      qtClass: inferredPart ? getNativeBindingForPart(inferredPart)!.qtClass : 'QSlider',
      label: labelHint || 'Level',
      partId: inferredPart,
      confidence: 0.83,
    };
  }

  // Mostly vertical open line → Progress bar
  if (h > w * 2.2 && Math.abs(end.y - start.y) > 0.12) {
    return {
      strokeId: stroke.id,
      kind: 'line_bar',
      x: clamp01(minX - 0.03),
      y: clamp01(minY),
      w: 0.18,
      h: Math.min(0.7, h),
      qtClass: inferredPart ? getNativeBindingForPart(inferredPart)!.qtClass : 'QProgressBar',
      label: labelHint || 'Meter',
      partId: inferredPart,
      confidence: 0.74,
    };
  }

  // Otherwise treat open diagonal stroke as a wiring arrow connecting nodes
  return {
    strokeId: stroke.id,
    kind: 'wire_arrow',
    x: clamp01(minX),
    y: clamp01(minY),
    w,
    h,
    qtClass: 'QFrame',
    label: labelHint || 'Link',
    confidence: 0.65,
  };
}

function defaultActionForClass(qtClass: QtElementClass, index: number): string {
  switch (qtClass) {
    case 'QLCDNumber':
    case 'QLineEdit':
      return index === 0 ? '(emit 42)' : '(emit val)';
    case 'QPushButton':
    case 'QToolButton':
      return '(* 6 7)';
    case 'QSlider':
    case 'QDial':
      return '(clamp v ban3)';
    case 'QCheckBox':
    case 'QRadioButton':
      return '(toggle state)';
    default:
      return getCatalogItem(qtClass).defaultAction;
  }
}

function inferDatasetId(
  title: string,
  widgets: ReadonlyArray<QtCanvasWidget>
): NapkinCompiledReality['datasetId'] {
  if (widgets.length === 0) return 'empty';
  const hay = `${title} ${widgets.map((w) => `${w.label} ${w.partId ?? ''}`).join(' ')}`.toLowerCase();
  if (hay.includes('temp') || hay.includes('therm') || hay.includes('heat') || hay.includes('ntc')) return 'thermostat_log';
  if (hay.includes('calc') || hay.includes('sum') || hay.includes('math')) return 'calc_history';
  if (hay.includes('synth') || hay.includes('tone') || hay.includes('audio') || hay.includes('speaker')) return 'synth_patches';
  if (hay.includes('habit') || hay.includes('track') || hay.includes('watch') || hay.includes('step')) return 'habit_tracker';
  return 'sensor_telemetry';
}

function findNearestWidget(
  nx: number,
  ny: number,
  widgets: ReadonlyArray<{ id: string; nx: number; ny: number; nw: number; nh: number; label: string }>
) {
  let best = widgets[0] ?? null;
  let bestDist = Infinity;
  for (const w of widgets) {
    const cx = w.nx + w.nw / 2;
    const cy = w.ny + w.nh / 2;
    const dist = Math.hypot(nx - cx, ny - cy);
    if (dist < bestDist) {
      bestDist = dist;
      best = w;
    }
  }
  return best;
}

export function renderNapkinSvg(doc: NapkinSketchDoc, recognized: ReadonlyArray<RecognizedStroke>): string {
  const W = 640;
  const H = 400;
  const strokePaths = doc.strokes
    .map((s) => {
      if (s.points.length < 2) return '';
      const d = s.points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x * W).toFixed(1)},${(p.y * H).toFixed(1)}`)
        .join(' ');
      return `<path d="${d}" fill="none" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .filter(Boolean)
    .join('\n  ');

  const stampBoxes = doc.stamps
    .map((st) => {
      const x = (st.x * W).toFixed(1);
      const y = (st.y * H).toFixed(1);
      const w = (st.w * W).toFixed(1);
      const h = (st.h * H).toFixed(1);
      const cx = ((st.x + st.w / 2) * W).toFixed(1);
      const cy = ((st.y + st.h / 2) * H).toFixed(1);
      const isRound = st.kind === 'dial';
      const fill =
        st.kind === 'lcd'
          ? '#e0f2fe'
          : st.kind === 'sensor'
            ? '#ffe4e6'
            : st.kind === 'actuator'
              ? '#ede9fe'
              : st.kind === 'net'
                ? '#dcfce7'
                : '#f8fafc';
      const shape = isRound
        ? `<ellipse cx="${cx}" cy="${cy}" rx="${((st.w * W) / 2).toFixed(1)}" ry="${((st.h * H) / 2).toFixed(1)}" fill="${fill}" stroke="#0f172a" stroke-width="1.8" />`
        : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${fill}" stroke="#0f172a" stroke-width="1.8" />`;
      return `${shape}<text x="${cx}" y="${(Number(cy) + 4).toFixed(1)}" text-anchor="middle" font-family="monospace" font-size="11" fill="#0f172a">${escapeXml(st.label)}</text>`;
    })
    .join('\n  ');

  const wireLines = doc.wires
    .map((wr) => {
      const x1 = (wr.x1 * W).toFixed(1);
      const y1 = (wr.y1 * H).toFixed(1);
      const x2 = (wr.x2 * W).toFixed(1);
      const y2 = (wr.y2 * H).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0284c7" stroke-width="2" stroke-dasharray="5 3" marker-end="url(#arrow)" />`;
    })
    .join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <pattern id="napkinGrid" width="20" height="20" patternUnits="userSpaceOnUse">
      <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" stroke-width="1" />
    </pattern>
    <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M 0 0 L 8 4 L 0 8 z" fill="#0284c7" />
    </marker>
  </defs>
  <rect width="${W}" height="${H}" fill="#fffdf7" />
  <rect width="${W}" height="${H}" fill="url(#napkinGrid)" />
  <text x="16" y="22" font-family="monospace" font-size="12" font-weight="bold" fill="#334155">${escapeXml(doc.title)} · ${doc.stamps.length} stamps · ${recognized.length} strokes · ${doc.wires.length} wires</text>
  ${strokePaths}
  ${stampBoxes}
  ${wireLines}
</svg>`;
}

export function compileNapkinToReality(
  doc: NapkinSketchDoc,
  config: Esp32BoardConfig
): NapkinCompiledReality {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;
  const isRound = meta.shape === 'round';
  const appName = doc.title.trim() || 'Napkin ESP32 App';

  const clampFn = (w: QtCanvasWidget): QtCanvasWidget =>
    isRound ? clampWidgetToCircle(w, screenW) : clampWidgetToScreen(w, screenW, screenH);

  const usedIds = new Set<string>();
  const widgets: QtCanvasWidget[] = [];
  const normBoxes: Array<{ id: string; nx: number; ny: number; nw: number; nh: number; label: string }> = [];
  const recognizedStrokes: RecognizedStroke[] = [];
  const impliedWires: NapkinWire[] = [...doc.wires];

  const pushWidgetFromSpec = (spec: {
    baseId: string;
    qtClass: QtElementClass;
    label: string;
    nx: number;
    ny: number;
    nw: number;
    nh: number;
    partId?: string;
    color?: QtAccentColor;
  }) => {
    const px = Math.round(spec.nx * screenW);
    const py = Math.round(spec.ny * screenH);
    const pw = Math.max(28, Math.round(spec.nw * screenW));
    const ph = Math.max(18, Math.round(spec.nh * screenH));

    let widget: QtCanvasWidget;
    const binding = spec.partId ? getNativeBindingForPart(spec.partId) : undefined;
    if (binding) {
      const hw = createHardwareQtWidget(binding.partId, widgets, config.profile);
      widget = clampFn({
        ...hw,
        id: uniqueId(spec.baseId || binding.partId, usedIds),
        label: spec.label || binding.defaultLabel,
        x: px,
        y: py,
        w: pw,
        h: ph,
        color: spec.color ?? binding.defaultColor,
      });
    } else {
      const cat = getCatalogItem(spec.qtClass);
      widget = clampFn({
        id: uniqueId(spec.baseId || spec.label, usedIds),
        qtClass: spec.qtClass,
        label: spec.label || cat.defaultLabel,
        x: px,
        y: py,
        w: pw,
        h: ph,
        action: defaultActionForClass(spec.qtClass, widgets.length),
        value: cat.defaultValue,
        color: spec.color ?? cat.defaultColor,
      });
    }
    widgets.push(widget);
    normBoxes.push({
      id: widget.id,
      nx: spec.nx,
      ny: spec.ny,
      nw: spec.nw,
      nh: spec.nh,
      label: widget.label,
    });
  };

  // 1. Convert explicit napkin stamps first
  for (const st of doc.stamps) {
    const isHwKind = st.kind === 'sensor' || st.kind === 'actuator' || st.kind === 'net';
    const partId = st.partId ?? (isHwKind ? inferPartFromLabel(st.label) ?? defaultPartForStampKind(st.kind) : undefined);
    const binding = partId ? getNativeBindingForPart(partId) : undefined;
    const qtClass = binding ? binding.qtClass : defaultQtClassForStampKind(st.kind);
    pushWidgetFromSpec({
      baseId: st.label || st.kind,
      qtClass,
      label: st.label,
      nx: st.x,
      ny: st.y,
      nw: st.w,
      nh: st.h,
      partId: binding?.partId,
    });
  }

  // 2. Recognize freehand strokes deterministically (closed shapes first, then open lines/connectors)
  const strokeRecs = doc.strokes
    .map((stroke) => ({ stroke, rec: classifyStroke(stroke) }))
    .filter((item): item is { stroke: NapkinStroke; rec: RecognizedStroke } => item.rec !== null);

  for (const { rec } of strokeRecs) {
    if (rec.kind === 'wire_arrow' || rec.kind === 'line_slider' || rec.kind === 'line_bar') continue;
    recognizedStrokes.push(rec);
    pushWidgetFromSpec({
      baseId: rec.label || rec.kind,
      qtClass: rec.qtClass,
      label: rec.label,
      nx: rec.x,
      ny: rec.y,
      nw: rec.w,
      nh: rec.h,
      partId: rec.partId,
    });
  }

  for (const { stroke, rec } of strokeRecs) {
    if (rec.kind !== 'wire_arrow' && rec.kind !== 'line_slider' && rec.kind !== 'line_bar') continue;
    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];
    const nearBox = (pt: NapkinPoint) => {
      let best: (typeof normBoxes)[number] | null = null;
      let bestDist = Infinity;
      for (const b of normBoxes) {
        const dx = Math.max(b.nx - pt.x, 0, pt.x - (b.nx + b.nw));
        const dy = Math.max(b.ny - pt.y, 0, pt.y - (b.ny + b.nh));
        const d = Math.hypot(dx, dy);
        if (d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
      return bestDist <= 0.08 ? best : null;
    };
    const startHit = nearBox(first);
    const endHit = nearBox(last);
    const bridgesTwoWidgets = Boolean(startHit && endHit && startHit.id !== endHit.id);

    if (rec.kind === 'wire_arrow' || bridgesTwoWidgets) {
      const promoted: RecognizedStroke = bridgesTwoWidgets
        ? { ...rec, kind: 'wire_arrow', qtClass: 'QFrame' }
        : rec;
      recognizedStrokes.push(promoted);
      impliedWires.push({
        id: `auto_${stroke.id}`,
        x1: first.x,
        y1: first.y,
        x2: last.x,
        y2: last.y,
        label: rec.label === 'Level' || rec.label === 'Meter' ? undefined : rec.label,
      });
      continue;
    }

    recognizedStrokes.push(rec);
    pushWidgetFromSpec({
      baseId: rec.label || rec.kind,
      qtClass: rec.qtClass,
      label: rec.label,
      nx: rec.x,
      ny: rec.y,
      nw: rec.w,
      nh: rec.h,
      partId: rec.partId,
    });
  }

  // 3. Resolve event wires → real Lisp handlers & FSM edges
  const baseHandlers = buildDefaultHandlersForWidgets(widgets, appName);
  const wireLinks: NapkinWireLink[] = [];
  const wireHandlers: QtLispHandler[] = [];

  if (normBoxes.length >= 2) {
    impliedWires.forEach((wr, idx) => {
      const src = findNearestWidget(wr.x1, wr.y1, normBoxes);
      const dst = findNearestWidget(wr.x2, wr.y2, normBoxes);
      if (!src || !dst || src.id === dst.id) return;
      const srcWidget = widgets.find((w) => w.id === src.id);
      const event: HandlerEventType =
        srcWidget?.qtClass === 'QSlider' || srcWidget?.qtClass === 'QDial'
          ? 'onChange'
          : srcWidget?.qtClass === 'QCheckBox'
            ? 'onToggle'
            : srcWidget?.partId
              ? 'onTick'
              : 'onClick';
      const label = wr.label?.trim() || `${src.label} → ${dst.label}`;
      wireLinks.push({
        wireId: wr.id,
        fromWidgetId: src.id,
        fromLabel: src.label,
        toWidgetId: dst.id,
        toLabel: dst.label,
        event,
        label,
      });
      wireHandlers.push({
        id: `napkin_wire_${idx + 1}`,
        widgetId: src.id,
        event,
        label,
        fromState: 'BOOT',
        targetState: srcWidget?.partId ? 'POLL' : 'RUN',
        guardExpr: '',
        blocks: [
          { id: `nw_${idx}_d`, kind: 'define_var', name: 'sig', value: srcWidget?.value && /^-?\d+$/.test(srcWidget.value) ? srcWidget.value : '42' },
          { id: `nw_${idx}_s`, kind: 'set_widget', targetWidgetId: dst.id, value: 'sig' },
          { id: `nw_${idx}_e`, kind: 'emit', value: 'sig' },
        ],
      });
    });
  }

  const withVirtual = buildAllVirtualSensorHandlers(widgets, [...wireHandlers, ...baseHandlers]);

  // 4. Build Bill of Materials (BOM) & radio compatibility checks
  const seenParts = new Set<string>();
  const bom: NapkinBomRow[] = [];
  const radioWarnings: string[] = [];

  for (const w of widgets) {
    if (!w.partId || seenParts.has(w.partId)) continue;
    const binding = getNativeBindingForPart(w.partId);
    if (!binding) continue;
    seenParts.add(w.partId);
    const compat = checkNetworkRadioCompat(w.qtClass, config);
    if (!compat.ok && compat.warning) {
      radioWarnings.push(compat.warning);
    }
    bom.push({
      partId: binding.partId,
      name: binding.name,
      hwKind: binding.hwKind,
      hwInterface: binding.hwInterface,
      pins: w.pins ?? binding.defaultPins,
      unit: binding.unit,
      radioWarning: compat.ok ? null : compat.warning,
    });
  }

  // 5. Generate live Lisp, ASM, C++17 & standalone SVG
  const code = generateWysiwygCode(widgets, appName, config.profile);
  const datasetId = inferDatasetId(appName, widgets);
  const napkinSvg = renderNapkinSvg(doc, recognizedStrokes);
  const summary =
    widgets.length === 0
      ? `Blank napkin targeting ${chip.short} · ${meta.short}. Stamp widgets or draw freehand shapes.`
      : `${widgets.length} Qt<T> widgets · ${bom.length} HW bindings · ${wireLinks.length} event wires → ${chip.short} ${meta.short}`;

  return {
    appName,
    datasetId,
    recognizedStrokes,
    widgets,
    handlers: withVirtual,
    wireLinks,
    bom,
    lispCode: code.lisp,
    asmCode: code.asm,
    cppLayout: code.cpp,
    napkinSvg,
    radioWarnings,
    summary,
  };
}

export interface NapkinPreset {
  id: 'thermostat' | 'sonar' | 'watch' | 'calc' | 'blank';
  label: string;
  tagline: string;
  recommendedProfile: Esp32BoardConfig['profile'];
  doc: NapkinSketchDoc;
}

export const NAPKIN_PRESETS: ReadonlyArray<NapkinPreset> = [
  {
    id: 'thermostat',
    label: 'Smart Thermostat',
    tagline: 'NTC Temp → LCD + Target Dial + Servo Vent + Wi-Fi',
    recommendedProfile: 'st7789_240',
    doc: {
      title: 'Napkin Thermostat',
      note: 'Hand-drawn climate controller with NTC sensor, setpoint dial, servo damper, and Wi-Fi telemetry.',
      strokes: [],
      stamps: [
        { id: 's_hdr', kind: 'label', x: 0.08, y: 0.06, w: 0.56, h: 0.09, label: 'Climate Node' },
        { id: 's_ntc', kind: 'sensor', x: 0.08, y: 0.20, w: 0.38, h: 0.17, label: 'NTC Temp', partId: 'thermistor_ntc' },
        { id: 's_lcd', kind: 'lcd', x: 0.50, y: 0.20, w: 0.42, h: 0.17, label: 'Target °C' },
        { id: 's_dial', kind: 'dial', x: 0.12, y: 0.44, w: 0.22, h: 0.26, label: 'Setpoint' },
        { id: 's_servo', kind: 'actuator', x: 0.42, y: 0.48, w: 0.30, h: 0.18, label: 'Servo Vent', partId: 'servo_sg90' },
        { id: 's_wifi', kind: 'net', x: 0.62, y: 0.74, w: 0.30, h: 0.16, label: 'Wi-Fi', partId: 'wifi_client' },
        { id: 's_bar', kind: 'bar', x: 0.08, y: 0.78, w: 0.46, h: 0.10, label: 'Heat Duty' },
      ],
      wires: [
        { id: 'w1', x1: 0.46, y1: 0.28, x2: 0.50, y2: 0.28, label: 'read temp' },
        { id: 'w2', x1: 0.34, y1: 0.57, x2: 0.42, y2: 0.57, label: 'set angle' },
        { id: 'w3', x1: 0.57, y1: 0.66, x2: 0.72, y2: 0.74, label: 'telemetry' },
      ],
    },
  },
  {
    id: 'sonar',
    label: 'Sonar Rangefinder',
    tagline: 'HC-SR04 → Distance LCD + 10-LED Bar + Buzzer Alarm',
    recommendedProfile: 'ili9341_320',
    doc: {
      title: 'Napkin Sonar',
      note: 'Ultrasonic bench meter with proximity LED bar and passive buzzer warning.',
      strokes: [],
      stamps: [
        { id: 'sn_hdr', kind: 'label', x: 0.08, y: 0.06, w: 0.54, h: 0.09, label: 'Sonar Gauge' },
        { id: 'sn_us', kind: 'sensor', x: 0.08, y: 0.22, w: 0.36, h: 0.20, label: 'HC-SR04', partId: 'ultrasonic_hcsr04' },
        { id: 'sn_lcd', kind: 'lcd', x: 0.50, y: 0.22, w: 0.42, h: 0.20, label: 'Distance cm' },
        { id: 'sn_bar', kind: 'bar', x: 0.08, y: 0.52, w: 0.56, h: 0.14, label: 'LED Bar', partId: 'led_bar' },
        { id: 'sn_buz', kind: 'actuator', x: 0.68, y: 0.50, w: 0.24, h: 0.18, label: 'Buzzer', partId: 'passive_buzzer' },
        { id: 'sn_btn', kind: 'button', x: 0.32, y: 0.76, w: 0.32, h: 0.14, label: 'Ping Now' },
      ],
      wires: [
        { id: 'sw1', x1: 0.44, y1: 0.32, x2: 0.50, y2: 0.32, label: 'update cm' },
        { id: 'sw2', x1: 0.71, y1: 0.42, x2: 0.64, y2: 0.52, label: 'bar level' },
        { id: 'sw3', x1: 0.48, y1: 0.76, x2: 0.26, y2: 0.42, label: 'trigger' },
      ],
    },
  },
  {
    id: 'watch',
    label: 'Round Watch Dial',
    tagline: 'Circular GC9A01 Ø face · Dial + BLE GATT + Status LED',
    recommendedProfile: 'gc9a01_240',
    doc: {
      title: 'Watch Dial',
      note: 'Circular smart dial sized inside GC9A01 240px bezel.',
      strokes: [],
      stamps: [
        { id: 'wd_lbl', kind: 'label', x: 0.30, y: 0.14, w: 0.40, h: 0.09, label: 'CQNL Watch' },
        { id: 'wd_lcd', kind: 'lcd', x: 0.22, y: 0.27, w: 0.56, h: 0.18, label: '12:42' },
        { id: 'wd_dial', kind: 'dial', x: 0.36, y: 0.49, w: 0.28, h: 0.24, label: 'Pace' },
        { id: 'wd_ble', kind: 'net', x: 0.28, y: 0.76, w: 0.44, h: 0.12, label: 'BLE GATT', partId: 'ble_gatt' },
      ],
      wires: [
        { id: 'ww1', x1: 0.50, y1: 0.73, x2: 0.50, y2: 0.76, label: 'notify' },
      ],
    },
  },
  {
    id: 'calc',
    label: 'Pocket Calc',
    tagline: 'LCD readout + quick ops wired directly to Lisp VM',
    recommendedProfile: 'st7789_240',
    doc: {
      title: 'Napkin Calc',
      note: 'Minimal pocket calculator sketched from boxes and arrows.',
      strokes: [],
      stamps: [
        { id: 'c_lcd', kind: 'lcd', x: 0.12, y: 0.10, w: 0.76, h: 0.20, label: 'Result' },
        { id: 'c_6', kind: 'button', x: 0.12, y: 0.38, w: 0.22, h: 0.18, label: '6' },
        { id: 'c_m', kind: 'button', x: 0.39, y: 0.38, w: 0.22, h: 0.18, label: '×' },
        { id: 'c_7', kind: 'button', x: 0.66, y: 0.38, w: 0.22, h: 0.18, label: '7' },
        { id: 'c_eq', kind: 'button', x: 0.12, y: 0.64, w: 0.49, h: 0.18, label: '=' },
        { id: 'c_cl', kind: 'button', x: 0.66, y: 0.64, w: 0.22, h: 0.18, label: 'C' },
      ],
      wires: [
        { id: 'cw1', x1: 0.36, y1: 0.64, x2: 0.48, y2: 0.30, label: '(* 6 7)' },
      ],
    },
  },
  {
    id: 'blank',
    label: 'Blank Napkin',
    tagline: 'Clean drafting sheet — draw freehand or drop stamps',
    recommendedProfile: 'st7789_240',
    doc: {
      title: 'My ESP32 Sketch',
      note: 'Start sketching with the pen, stamp widgets, or trace over a napkin photo.',
      strokes: [],
      stamps: [],
      wires: [],
    },
  },
];

export function cloneNapkinDoc(doc: NapkinSketchDoc): NapkinSketchDoc {
  return {
    title: doc.title,
    note: doc.note,
    backdropDataUrl: doc.backdropDataUrl,
    backdropOpacity: doc.backdropOpacity,
    strokes: doc.strokes.map((s) => ({
      id: s.id,
      label: s.label,
      points: s.points.map((p) => ({ x: p.x, y: p.y })),
    })),
    stamps: doc.stamps.map((st) => ({ ...st })),
    wires: doc.wires.map((w) => ({ ...w })),
  };
}

export function listAllBindingOptions(): ReadonlyArray<CqnlNativeBinding> {
  return CQNL_NATIVE_BINDINGS;
}
