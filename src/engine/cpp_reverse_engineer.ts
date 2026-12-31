/**
 * Pure-logic Bi-Directional C/C++ -> Studio 5D Reverse-Engineering Engine
 *
 * Parses BOTH:
 *   1. Studio 5D generated C++17 headers (`src/qt_ui_layout.h`, `src/qt_handlers.h`,
 *      `src/datastore_6nf.h`, `src/epoc_planet.h`, `src/main.cpp`, `esp32_cqnl_voxel4d.hpp`)
 *      for lossless round-trip editing back into Studio 5D.
 *   2. Old-style / legacy imperative C & C++ (Arduino `.ino`/`.cpp`, classic structs,
 *      globals, `#define`s, `pinMode`/`digitalWrite`/`analogRead`, FreeRTOS tasks,
 *      classic `Q_OBJECT` / `new QPushButton(...)` widgets, `malloc`/`new`, `delay`)
 *      so programmers can reverse-engineer legacy firmware into Qt<T>, 6NF, FSM,
 *      EPOC 44:16:4, executable Lisp, and 3D+t Voxel 5D blocks.
 */

import {
  computeAtomChecksum,
  type Datastore6nfAtom,
  type Datastore6nfValueType,
} from './datastore_6nf';
import {
  BUS_BIND_BYTES,
  BUS_SELF_STATE_BYTES,
  BUS_WORKSPACE_BYTES,
  MAX_EPOC_SPECIALISTS,
  type EpocPlanet,
  type EpocQuorumPolicy,
  type EpocSpecialist,
} from './epoc_planet';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_CHIP_VARIANTS,
  getEsp32Profile,
  type Esp32ChipVariantId,
  type Esp32DisplayProfile,
} from './esp32s3';
import { fnv1a64Hex } from './hwa_cons';
import type { HandlerEventType, LispLogicBlock, QtLispHandler } from './lisp_handlers';
import {
  QT_ELEMENT_CATALOG,
  type QtAccentColor,
  type QtCanvasWidget,
  type QtElementClass,
} from './qt_wysiwyg';
import {
  createVoxelWorld,
  setVoxel,
  VOXEL_CELL_COUNT,
  type VoxelWorld,
} from './voxel_world';

export type ReverseSyncSourceKind =
  | 'main_cpp'
  | 'qt_ui_layout'
  | 'qt_handlers'
  | 'datastore_6nf'
  | 'epoc_planet'
  | 'voxel4d'
  | 'mc5d_self'
  | 'legacy_cpp';

export interface ReverseMigrationFinding {
  line: number;
  severity: 'refactor' | 'warning' | 'info';
  oldPattern: string;
  newPattern: string;
  message: string;
}

export interface ReverseEngineeredAtom {
  entityType: string;
  entityId: string;
  attr: string;
  value: string;
  valueType: Datastore6nfValueType;
  validFromEpoch: number;
}

export interface ReverseEngineeredResult {
  sourceKind: ReverseSyncSourceKind;
  detectedLegacy: boolean;
  appName?: string;
  chip?: Esp32ChipVariantId;
  profile?: Esp32DisplayProfile;
  ledGpio?: number;
  widgets?: QtCanvasWidget[];
  handlers?: QtLispHandler[];
  atoms?: ReverseEngineeredAtom[];
  datasetId?: string;
  atomEpoch?: number;
  epocPlanet?: {
    name?: string;
    quorumPolicy?: EpocQuorumPolicy;
    epoch?: number;
    specialists: EpocSpecialist[];
  };
  voxelWorld?: VoxelWorld;
  lispCode?: string;
  findings: ReverseMigrationFinding[];
  summary: string;
}

export interface LegacyCppSample {
  id: string;
  label: string;
  filename: string;
  description: string;
  code: string;
}

export const LEGACY_CPP_SAMPLES: ReadonlyArray<LegacyCppSample> = [
  {
    id: 'arduino_thermostat',
    label: 'Legacy Arduino Thermostat',
    filename: 'src/legacy_thermostat.ino',
    description: 'Old-style struct, GPIO polling, malloc buffer, delay(500) -> Qt<T> + 6NF + FSM + Lisp.',
    code: `// Old-style imperative Arduino Thermostat (.ino)
#include <Arduino.h>
#include <stdlib.h>

#define LED_RELAY_PIN 48
#define SENSOR_PIN 4
#define BUTTON_PIN 0
#define TARGET_TEMP_C 22
#define HYSTERESIS_C 2

struct ThermostatState {
  int temp_c;
  int setpoint_c;
  bool relay_on;
  const char* mode;
};

int g_temp_c = 21;
int g_setpoint_c = 22;
bool g_relay_on = false;
char* g_scratch = nullptr;

void setup() {
  Serial.begin(115200);
  pinMode(LED_RELAY_PIN, OUTPUT);
  pinMode(SENSOR_PIN, INPUT);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  g_scratch = (char*)malloc(128);
}

void on_button_press() {
  g_setpoint_c = g_setpoint_c + 1;
  Serial.println("Setpoint bumped");
}

void loop() {
  int raw = analogRead(SENSOR_PIN);
  g_temp_c = raw / 16;
  if (g_temp_c < g_setpoint_c - HYSTERESIS_C) {
    g_relay_on = true;
    digitalWrite(LED_RELAY_PIN, HIGH);
  } else {
    g_relay_on = false;
    digitalWrite(LED_RELAY_PIN, LOW);
  }
  if (digitalRead(BUTTON_PIN) == LOW) {
    on_button_press();
  }
  delay(500);
}
`,
  },
  {
    id: 'freertos_dual_core',
    label: 'FreeRTOS Dual-Core Node',
    filename: 'src/legacy_rtos_node.cpp',
    description: 'Two pinned xTaskCreatePinnedToCore tasks + shared struct -> EPOC 44:16:4 + 6NF.',
    code: `// Old-style ESP-IDF / FreeRTOS dual-core firmware
#include <Arduino.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>

#define SAMPLE_RATE_HZ 20
#define STATUS_LED_PIN 2

struct TelemetryFrame {
  int rssi_dbm;
  int battery_mv;
  bool alarm_active;
};

int g_alarm_count = 0;

void sensor_task(void* pv) {
  while (1) {
    int reading = analogRead(1);
    if (reading > 2048) {
      g_alarm_count = g_alarm_count + 1;
      digitalWrite(STATUS_LED_PIN, HIGH);
    }
    vTaskDelay(50);
  }
}

void net_task(void* pv) {
  while (1) {
    Serial.printf("alarms=%d\\n", g_alarm_count);
    vTaskDelay(1000);
  }
}

void setup() {
  pinMode(STATUS_LED_PIN, OUTPUT);
  xTaskCreatePinnedToCore(sensor_task, "SensorTask", 4096, nullptr, 2, nullptr, 0);
  xTaskCreatePinnedToCore(net_task, "NetTask", 4096, nullptr, 1, nullptr, 1);
}

void loop() {
  delay(1000);
}
`,
  },
  {
    id: 'classic_qt_moc',
    label: 'Classic Qt (Q_OBJECT/moc)',
    filename: 'src/legacy_qt_panel.cpp',
    description: 'Heap-allocated QWidget + Q_OBJECT/slots -> zero-moc static Qt<T> table.',
    code: `// Classic heap-allocated Qt widget controller (requires moc)
#include <QWidget>
#include <QLabel>
#include <QPushButton>
#include <QLCDNumber>
#include <QSlider>

#define MAX_GAIN 100

class PumpPanel : public QWidget {
  Q_OBJECT
public:
  int gain = 42;
  bool pump_enabled = false;

  void buildUi() {
    auto* title = new QLabel("Pump Control");
    auto* readout = new QLCDNumber(42);
    auto* startBtn = new QPushButton("Start Pump");
    auto* gainSlider = new QSlider(42);
    (void)title; (void)readout; (void)startBtn; (void)gainSlider;
  }

public slots:
  void on_start_clicked() {
    pump_enabled = true;
  }
};
`,
  },
];

const KNOWN_QT_CLASSES = new Set<string>(QT_ELEMENT_CATALOG.map((c) => c.qtClass));
const KNOWN_ACCENTS = new Set<string>(['sky', 'emerald', 'violet', 'amber', 'rose', 'slate']);
const KNOWN_EVENTS = new Set<string>([
  'onClick',
  'onChange',
  'onToggle',
  'onTick',
  'onBoot',
  'onDbCommit',
]);
const KNOWN_CHIPS = new Set<string>(ESP32_CHIP_VARIANTS.map((c) => c.id));

const C_RESERVED_WORDS = new Set([
  'if', 'else', 'for', 'while', 'switch', 'case', 'return', 'do', 'break', 'continue',
  'sizeof', 'alignas', 'alignof', 'static_assert', 'const', 'constexpr', 'static',
  'inline', 'void', 'int', 'char', 'float', 'double', 'bool', 'auto', 'long', 'short',
  'unsigned', 'signed', 'struct', 'class', 'enum', 'typedef', 'namespace', 'using',
]);

function sanitizeIdent(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function unescapeCppString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function stripCppComments(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < source.length) {
        out += source[i];
        if (source[i] === '\\' && i + 1 < source.length) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Parse comma-separated C++ initializer list items respecting quotes. */
function parseCppInitializerArgs(tupleBody: string): string[] {
  const args: string[] = [];
  let cur = '';
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < tupleBody.length; i += 1) {
    const ch = tupleBody[i];
    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && inStr) {
      cur += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      cur += ch;
      continue;
    }
    if (ch === ',' && !inStr) {
      args.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim().length > 0) args.push(cur.trim());
  return args;
}

function unquoteCppArg(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return unescapeCppString(trimmed.slice(1, -1));
  }
  return trimmed;
}

function extractBraceBlock(source: string, openBraceIndex: number): string {
  if (openBraceIndex < 0 || source[openBraceIndex] !== '{') return '';
  let depth = 0;
  let inStr = false;
  let quote = '"';
  let escaped = false;
  for (let i = openBraceIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inStr) {
      if (ch === '\\') escaped = true;
      else if (ch === quote) inStr = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openBraceIndex + 1, i);
    }
  }
  return source.slice(openBraceIndex + 1);
}

function inferValueType(raw: string): Datastore6nfValueType {
  const t = raw.trim();
  if (t === 'true' || t === 'false') return 'bool';
  if (/^-?\d+$/.test(t)) return 'int';
  if (/^-?\d+\.\d+f?$/i.test(t)) return 'q16';
  return 'text';
}

function inferValueTypeFromCppType(cppType: string): Datastore6nfValueType {
  const t = cppType.toLowerCase();
  if (t.includes('bool')) return 'bool';
  if (t.includes('float') || t.includes('double')) return 'q16';
  if (t.includes('char') || t.includes('string')) return 'text';
  return 'int';
}

function buildNormalizedAtomRows(
  rows: ReadonlyArray<ReverseEngineeredAtom>,
  startId = 1
): Datastore6nfAtom[] {
  return rows.map((row, idx) => {
    const base = {
      id: startId + idx,
      entityType: sanitizeIdent(row.entityType, 'app'),
      entityId: sanitizeIdent(row.entityId, 's0'),
      attr: sanitizeIdent(row.attr, 'value'),
      value: row.value,
      valueType: row.valueType,
      validFromEpoch: row.validFromEpoch || 1,
      validToEpoch: null as number | null,
    };
    return {
      ...base,
      checksumHex: computeAtomChecksum(base),
    };
  });
}

export function detectCppSourceKind(filePath: string, source: string): ReverseSyncSourceKind {
  const p = filePath.toLowerCase();
  if (p.endsWith('qt_ui_layout.h') || source.includes('CQNL_UI_WIDGETS[]')) return 'qt_ui_layout';
  if (p.endsWith('qt_handlers.h') || source.includes('CQNL_HANDLER_EDGES[]')) return 'qt_handlers';
  if (p.endsWith('datastore_6nf.h') || source.includes('CQNL_6NF_SEED[]')) return 'datastore_6nf';
  if (p.endsWith('epoc_planet.h') || source.includes('EPOC_SPECIALISTS[')) return 'epoc_planet';
  if (p.endsWith('voxel4d.hpp') || source.includes('kWorldPacked[128]')) return 'voxel4d';
  if (p.endsWith('mc5d_self.hpp') || source.includes('namespace cqnl::mc5d_self')) return 'mc5d_self';
  if (p.endsWith('main.cpp') && source.includes('CQNL_CHIP_VARIANT')) return 'main_cpp';
  return 'legacy_cpp';
}

function parseQtUiLayoutHeader(source: string): ReverseEngineeredResult {
  const cleaned = stripCppComments(source);
  const findings: ReverseMigrationFinding[] = [];
  const arrMatch = /CQNL_UI_WIDGETS\s*\[\s*\]\s*=\s*\{/.exec(cleaned);
  if (!arrMatch) {
    return {
      sourceKind: 'qt_ui_layout',
      detectedLegacy: false,
      widgets: [],
      findings: [
        {
          line: 1,
          severity: 'warning',
          oldPattern: 'CQNL_UI_WIDGETS[]',
          newPattern: 'struct QtFb1Widget CQNL_UI_WIDGETS[]',
          message: 'No CQNL_UI_WIDGETS[] initializer table found in header.',
        },
      ],
      summary: 'No Qt<T> widget rows detected.',
    };
  }

  const openIdx = cleaned.indexOf('{', arrMatch.index);
  const body = extractBraceBlock(cleaned, openIdx);
  const rowRe = /\{([^{}]+)\}/g;
  const widgets: QtCanvasWidget[] = [];
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(body)) !== null) {
    const args = parseCppInitializerArgs(m[1]);
    if (args.length < 7) continue;
    const id = sanitizeIdent(unquoteCppArg(args[0]), `w_${widgets.length + 1}`);
    const rawClass = unquoteCppArg(args[1]);
    const qtClass: QtElementClass = KNOWN_QT_CLASSES.has(rawClass)
      ? (rawClass as QtElementClass)
      : 'QLabel';
    const label = unquoteCppArg(args[2]) || id;
    const x = Number.parseInt(args[3], 10) || 0;
    const y = Number.parseInt(args[4], 10) || 0;
    const w = Math.max(12, Number.parseInt(args[5], 10) || 64);
    const h = Math.max(12, Number.parseInt(args[6], 10) || 24);
    const value = unquoteCppArg(args[7]);
    const action = unquoteCppArg(args[8]);
    const rawColor = unquoteCppArg(args[9]);
    const color: QtAccentColor = KNOWN_ACCENTS.has(rawColor) ? (rawColor as QtAccentColor) : 'sky';
    const partId = unquoteCppArg(args[10]) || undefined;
    const pinsStr = unquoteCppArg(args[11]);
    const pins = pinsStr
      ? pinsStr
          .split(',')
          .map((s) => Number.parseInt(s.trim(), 10))
          .filter((n) => Number.isFinite(n) && n >= 0)
      : undefined;
    const parentId = unquoteCppArg(args[12]) || undefined;

    widgets.push({
      id,
      qtClass,
      label,
      x,
      y,
      w,
      h,
      value,
      action,
      color,
      ...(partId ? { partId } : {}),
      ...(pins && pins.length > 0 ? { pins } : {}),
      ...(parentId ? { parentId } : {}),
    });
  }

  const wMatch = /CQNL_UI_W\s*=\s*(\d+)/.exec(cleaned);
  const hMatch = /CQNL_UI_H\s*=\s*(\d+)/.exec(cleaned);
  const roundMatch = /CQNL_UI_ROUND\s*=\s*(\d+)/.exec(cleaned);
  let profile: Esp32DisplayProfile | undefined;
  if (wMatch && hMatch) {
    const dw = Number.parseInt(wMatch[1], 10);
    const dh = Number.parseInt(hMatch[1], 10);
    const isRound = roundMatch ? Number.parseInt(roundMatch[1], 10) === 1 : false;
    if (dw === 128 && dh === 64) profile = 'ssd1306_128';
    else if (dw === 320 && dh === 240) profile = 'ili9341_320';
    else if (dw === 240 && dh === 240 && isRound) profile = 'gc9a01_240';
    else if (dw === 466 && dh === 466) profile = 'sh8601_466';
    else if (dw === 240 && dh === 240) profile = 'st7789_240';
  }

  findings.push({
    line: 1,
    severity: 'info',
    oldPattern: 'CQNL_UI_WIDGETS[]',
    newPattern: 'Studio 5D Qt<T> Layout',
    message: `Reverse-synced ${widgets.length} zero-moc Qt<T> widget${widgets.length === 1 ? '' : 's'} into Studio 5D.`,
  });

  return {
    sourceKind: 'qt_ui_layout',
    detectedLegacy: false,
    widgets,
    profile,
    findings,
    summary: `Synced ${widgets.length} Qt<T> widgets from qt_ui_layout.h`,
  };
}

function parseQtHandlersHeader(source: string): ReverseEngineeredResult {
  const cleaned = stripCppComments(source);
  const dbWrites: Array<{ entityType: string; entityId: string; attr: string; value: string }> = [];
  const dbMatch = /CQNL_HANDLER_DB_WRITES\s*\[\s*\]\s*=\s*\{/.exec(cleaned);
  if (dbMatch) {
    const body = extractBraceBlock(cleaned, cleaned.indexOf('{', dbMatch.index));
    const re = /\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      const a = parseCppInitializerArgs(m[1]);
      if (a.length >= 4 && unquoteCppArg(a[0])) {
        dbWrites.push({
          entityType: unquoteCppArg(a[0]),
          entityId: unquoteCppArg(a[1]),
          attr: unquoteCppArg(a[2]),
          value: unquoteCppArg(a[3]),
        });
      }
    }
  }

  const uiUpdates: Array<{ targetWidgetId: string; value: string }> = [];
  const uiMatch = /CQNL_HANDLER_UI_UPDATES\s*\[\s*\]\s*=\s*\{/.exec(cleaned);
  if (uiMatch) {
    const body = extractBraceBlock(cleaned, cleaned.indexOf('{', uiMatch.index));
    const re = /\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      const a = parseCppInitializerArgs(m[1]);
      if (a.length >= 2 && unquoteCppArg(a[0])) {
        uiUpdates.push({
          targetWidgetId: unquoteCppArg(a[0]),
          value: unquoteCppArg(a[1]),
        });
      }
    }
  }

  const handlers: QtLispHandler[] = [];
  const edgeMatch = /CQNL_HANDLER_EDGES\s*\[\s*\]\s*=\s*\{/.exec(cleaned);
  if (edgeMatch) {
    const body = extractBraceBlock(cleaned, cleaned.indexOf('{', edgeMatch.index));
    const re = /\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      const a = parseCppInitializerArgs(m[1]);
      if (a.length < 6) continue;
      const id = sanitizeIdent(unquoteCppArg(a[0]), `hdl_${handlers.length + 1}`);
      const widgetId = unquoteCppArg(a[1]) || 'system';
      const rawEv = unquoteCppArg(a[2]);
      const event: HandlerEventType = KNOWN_EVENTS.has(rawEv)
        ? (rawEv as HandlerEventType)
        : 'onClick';
      // Support both 12-field rows from buildHandlersBundleHeader and legacy 14-field rows
      const hasExtendedMeta = a.length >= 14;
      const label = hasExtendedMeta ? unquoteCppArg(a[3]) || id : `${widgetId} ${event}`;
      const fromState = sanitizeIdent(
        unquoteCppArg(a[hasExtendedMeta ? 4 : 3]),
        'BOOT'
      ).toUpperCase();
      const targetState = sanitizeIdent(
        unquoteCppArg(a[hasExtendedMeta ? 5 : 4]),
        fromState
      ).toUpperCase();
      const guardExpr = hasExtendedMeta && a[6] ? unquoteCppArg(a[6]) : '';
      const sampleOut = a[hasExtendedMeta ? 7 : 5] ? unquoteCppArg(a[hasExtendedMeta ? 7 : 5]) : '';
      const dbStart = Number.parseInt(a[hasExtendedMeta ? 10 : 8] ?? '0', 10) || 0;
      const dbCount = Number.parseInt(a[hasExtendedMeta ? 11 : 9] ?? '0', 10) || 0;
      const uiStart = Number.parseInt(a[hasExtendedMeta ? 12 : 10] ?? '0', 10) || 0;
      const uiCount = Number.parseInt(a[hasExtendedMeta ? 13 : 11] ?? '0', 10) || 0;

      const blocks: LispLogicBlock[] = [];
      for (let i = 0; i < dbCount; i += 1) {
        const w = dbWrites[dbStart + i];
        if (w) {
          blocks.push({
            id: `${id}_db_${i}`,
            kind: 'db_put',
            entityType: w.entityType,
            entityId: w.entityId,
            attr: w.attr,
            value: w.value,
          });
        }
      }
      for (let i = 0; i < uiCount; i += 1) {
        const u = uiUpdates[uiStart + i];
        if (u) {
          blocks.push({
            id: `${id}_ui_${i}`,
            kind: 'set_widget',
            targetWidgetId: u.targetWidgetId,
            value: u.value,
          });
        }
      }
      if (sampleOut && sampleOut !== '()') {
        blocks.push({
          id: `${id}_emit`,
          kind: 'emit',
          value: sampleOut,
        });
      } else if (blocks.length === 0) {
        blocks.push({
          id: `${id}_emit`,
          kind: 'emit',
          value: `'${targetState.toLowerCase()}`,
        });
      }
      handlers.push({ id, widgetId, event, label, fromState, targetState, guardExpr, blocks });
    }
  }

  return {
    sourceKind: 'qt_handlers',
    detectedLegacy: false,
    handlers,
    findings: [
      {
        line: 1,
        severity: 'info',
        oldPattern: 'CQNL_HANDLER_EDGES[]',
        newPattern: 'Studio 5D FSM Handlers',
        message: `Reverse-synced ${handlers.length} handler${handlers.length === 1 ? '' : 's'} into Studio 5D FSM.`,
      },
    ],
    summary: `Synced ${handlers.length} handlers from qt_handlers.h`,
  };
}

function parseDatastore6nfHeader(source: string): ReverseEngineeredResult {
  const cleaned = stripCppComments(source);
  const dsMatch = /#define\s+CQNL_6NF_DATASET\s+"([^"]*)"/.exec(cleaned);
  const epochMatch = /#define\s+CQNL_6NF_EPOCH\s+(\d+)/.exec(cleaned);
  const atoms: ReverseEngineeredAtom[] = [];
  const seedMatch = /CQNL_6NF_SEED\s*\[\s*\]\s*=\s*\{/.exec(cleaned);
  if (seedMatch) {
    const body = extractBraceBlock(cleaned, cleaned.indexOf('{', seedMatch.index));
    const re = /\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      const a = parseCppInitializerArgs(m[1]);
      if (a.length < 6) continue;
      const entityType = sanitizeIdent(unquoteCppArg(a[1]), 'app');
      const entityId = sanitizeIdent(unquoteCppArg(a[2]), 'e1');
      const attr = sanitizeIdent(unquoteCppArg(a[3]), 'value');
      const value = unquoteCppArg(a[4]);
      const validFromEpoch = Number.parseInt(a[5], 10) || 1;
      atoms.push({
        entityType,
        entityId,
        attr,
        value,
        valueType: inferValueType(value),
        validFromEpoch,
      });
    }
  }

  return {
    sourceKind: 'datastore_6nf',
    detectedLegacy: false,
    datasetId: dsMatch ? dsMatch[1] : undefined,
    atomEpoch: epochMatch ? Number.parseInt(epochMatch[1], 10) : undefined,
    atoms,
    findings: [
      {
        line: 1,
        severity: 'info',
        oldPattern: 'CQNL_6NF_SEED[]',
        newPattern: 'Studio 5D 6NF Disk',
        message: `Reverse-synced ${atoms.length} irreducible 6NF atom${atoms.length === 1 ? '' : 's'}.`,
      },
    ],
    summary: `Synced ${atoms.length} 6NF atoms from datastore_6nf.h`,
  };
}

function makeSpecialistFromMeta(
  id: string,
  name: string,
  entrySymbol: string,
  core: 0 | 1,
  threadSlot: 0 | 1 | 2 | 3,
  enabled: boolean,
  capabilities: string[],
  lispCode: string
): EpocSpecialist {
  const workspace44 = new Array<number>(BUS_WORKSPACE_BYTES).fill(0);
  const selfState16 = new Array<number>(BUS_SELF_STATE_BYTES).fill(0);
  const bind4 = new Array<number>(BUS_BIND_BYTES).fill(0);
  selfState16[0] = enabled ? 1 : 0; // READY / IDLE
  selfState16[2] = core;
  selfState16[3] = threadSlot;
  const sealHex = fnv1a64Hex(`${core}:${threadSlot}:${entrySymbol}:${lispCode}`);
  return {
    id,
    name,
    role: `${capabilities[0] ?? 'specialist'} thread`,
    entrySymbol,
    core,
    threadSlot,
    enabled,
    capabilities,
    lispCode,
    workspace44,
    selfState16,
    bind4,
    sealHex,
    status: enabled ? 'READY' : 'IDLE',
    lastOutput: '()',
    lastAsmOps: 0,
    lastCycles: 0,
    lastError: null,
    tickCount: 0,
  };
}

function parseEpocPlanetHeader(source: string): ReverseEngineeredResult {
  const cleaned = stripCppComments(source);
  const planetNameMatch = /\/\/\s*Planet:\s*([^|\n]+)/.exec(source);
  const policyMatch = /kPlanetPolicy\s*=\s*QuorumPolicy::(\w+)/.exec(cleaned);
  const epochMatch = /kEpochSeed\s*=\s*(\d+)/.exec(cleaned);

  let quorumPolicy: EpocQuorumPolicy | undefined;
  if (policyMatch) {
    const p = policyMatch[1].toLowerCase();
    quorumPolicy =
      p === 'unanimous' ? 'unanimous' : p === 'supermajority' ? 'supermajority' : 'majority';
  }

  const specialists: EpocSpecialist[] = [];
  const specMatch = /EPOC_SPECIALISTS\s*\[[^\]]*\]\s*=\s*\{/.exec(cleaned);
  if (specMatch) {
    const body = extractBraceBlock(cleaned, cleaned.indexOf('{', specMatch.index));
    const re = /\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null && specialists.length < MAX_EPOC_SPECIALISTS) {
      const a = parseCppInitializerArgs(m[1]);
      if (a.length < 6) continue;
      const id = sanitizeIdent(unquoteCppArg(a[0]), `sp_${specialists.length}`);
      const name = unquoteCppArg(a[1]) || id;
      const entrySymbol = sanitizeIdent(unquoteCppArg(a[2]), `ebbe_${id}`);
      const core: 0 | 1 = (Number.parseInt(a[3], 10) || 0) % 2 === 1 ? 1 : 0;
      const threadSlot = (Math.max(0, Math.min(3, Number.parseInt(a[4], 10) || specialists.length))) as
        | 0
        | 1
        | 2
        | 3;
      const enabled = (a[5] ?? 'true').trim() !== 'false';
      const capsRaw = unquoteCppArg(a[7]);
      const capabilities = capsRaw
        ? capsRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : ['general'];
      specialists.push(
        makeSpecialistFromMeta(
          id,
          name,
          entrySymbol,
          core,
          threadSlot,
          enabled,
          capabilities,
          `(define slot ${threadSlot})\n(emit slot)`
        )
      );
    }
  }

  return {
    sourceKind: 'epoc_planet',
    detectedLegacy: false,
    epocPlanet: {
      name: planetNameMatch ? planetNameMatch[1].trim() : undefined,
      quorumPolicy,
      epoch: epochMatch ? Number.parseInt(epochMatch[1], 10) : undefined,
      specialists,
    },
    findings: [
      {
        line: 1,
        severity: 'info',
        oldPattern: 'EPOC_SPECIALISTS[]',
        newPattern: 'Studio 5D EPOC 44:16:4',
        message: `Reverse-synced ${specialists.length} specialist${specialists.length === 1 ? '' : 's'} into EPOC planet.`,
      },
    ],
    summary: `Synced ${specialists.length} EPOC specialists from epoc_planet.h`,
  };
}

function parseVoxel4dHeader(source: string, fallbackName = 'Voxel 5D'): ReverseEngineeredResult {
  const cleaned = stripCppComments(source);
  const packedMatch = /kWorldPacked\s*\[\s*128\s*\]\s*=\s*\{/.exec(cleaned);
  if (!packedMatch) {
    return {
      sourceKind: 'voxel4d',
      detectedLegacy: false,
      findings: [
        {
          line: 1,
          severity: 'warning',
          oldPattern: 'kWorldPacked[128]',
          newPattern: 'inline constexpr uint8_t kWorldPacked[128] = { ... }',
          message: 'Could not locate kWorldPacked[128] array in voxel4d.hpp.',
        },
      ],
      summary: 'No kWorldPacked[128] array found.',
    };
  }

  const body = extractBraceBlock(cleaned, cleaned.indexOf('{', packedMatch.index));
  const bytes = body.match(/0x[0-9A-Fa-f]{1,2}|\b\d{1,3}\b/g) ?? [];
  if (bytes.length < 128) {
    return {
      sourceKind: 'voxel4d',
      detectedLegacy: false,
      findings: [
        {
          line: 1,
          severity: 'warning',
          oldPattern: `kWorldPacked (${bytes.length}B)`,
          newPattern: 'kWorldPacked[128]',
          message: `Expected 128 packed bytes, found ${bytes.length}.`,
        },
      ],
      summary: `Incomplete kWorldPacked array (${bytes.length}/128 bytes).`,
    };
  }

  const world = createVoxelWorld('flat_world');
  world.name = fallbackName;
  let placed = 0;
  for (let byteIdx = 0; byteIdx < 128; byteIdx += 1) {
    const token = bytes[byteIdx];
    const val = token.startsWith('0x') || token.startsWith('0X')
      ? Number.parseInt(token.slice(2), 16)
      : Number.parseInt(token, 10);
    const lo = val & 0x0f;
    const hi = (val >> 4) & 0x0f;
    const i0 = byteIdx * 2;
    const i1 = i0 + 1;
    if (i0 < VOXEL_CELL_COUNT) {
      const m0 = Math.min(6, lo) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      world.cells[i0] = m0;
      if (m0 > 0) placed += 1;
    }
    if (i1 < VOXEL_CELL_COUNT) {
      const m1 = Math.min(6, hi) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      world.cells[i1] = m1;
      if (m1 > 0) placed += 1;
    }
  }

  return {
    sourceKind: 'voxel4d',
    detectedLegacy: false,
    voxelWorld: world,
    findings: [
      {
        line: 1,
        severity: 'info',
        oldPattern: 'kWorldPacked[128]',
        newPattern: 'Studio 5D 4×4×4×4 World',
        message: `Decoded 128 packed bytes (${placed} non-air voxels) directly into Studio 5D.`,
      },
    ],
    summary: `Decoded ${placed} voxels from voxel4d.hpp`,
  };
}

function parseMainCppHeader(source: string): ReverseEngineeredResult {
  const cleaned = stripCppComments(source);
  const findings: ReverseMigrationFinding[] = [];
  const appMatch = /#define\s+CQNL_APP_NAME\s+"([^"]*)"/.exec(cleaned);
  const chipMatch = /#define\s+CQNL_CHIP_VARIANT\s+"([^"]*)"/.exec(cleaned);
  const ledMatch = /#define\s+CQNL_LED_GPIO\s+(\d+)/.exec(cleaned);
  const wMatch = /#define\s+CQNL_DISP_W\s+(\d+)/.exec(cleaned);
  const hMatch = /#define\s+CQNL_DISP_H\s+(\d+)/.exec(cleaned);
  const hasSpiMatch = /#define\s+CQNL_HAS_SPI_DISPLAY\s+(\d+)/.exec(cleaned);
  const roundMatch = /#define\s+CQNL_DISP_ROUND\s+(\d+)/.exec(cleaned);

  const appName = appMatch ? unescapeCppString(appMatch[1]) : undefined;
  const rawChip = chipMatch ? chipMatch[1] : undefined;
  const chip = rawChip && KNOWN_CHIPS.has(rawChip) ? (rawChip as Esp32ChipVariantId) : undefined;
  const ledGpio = ledMatch ? Number.parseInt(ledMatch[1], 10) : undefined;

  let profile: Esp32DisplayProfile | undefined;
  if (hasSpiMatch && Number.parseInt(hasSpiMatch[1], 10) === 0) {
    profile = 'headless';
  } else if (wMatch && hMatch) {
    const dw = Number.parseInt(wMatch[1], 10);
    const dh = Number.parseInt(hMatch[1], 10);
    const isRound = roundMatch ? Number.parseInt(roundMatch[1], 10) === 1 : false;
    if (dw === 128 && dh === 64) profile = 'ssd1306_128';
    else if (dw === 320 && dh === 240) profile = 'ili9341_320';
    else if (dw === 240 && dh === 240 && isRound) profile = 'gc9a01_240';
    else if (dw === 466 && dh === 466) profile = 'sh8601_466';
    else if (dw === 240 && dh === 240) profile = 'st7789_240';
  }

  // Also run legacy pattern scan on user edits appended to main.cpp!
  const legacyScan = reverseEngineerLegacyCpp(source, appName || 'main.cpp');
  for (const f of legacyScan.findings) {
    if (f.severity !== 'info') findings.push(f);
  }

  const metaParts: string[] = [];
  if (appName) metaParts.push(`app="${appName}"`);
  if (chip) metaParts.push(`chip=${chip}`);
  if (profile) metaParts.push(`profile=${profile}`);
  if (ledGpio !== undefined) metaParts.push(`led=${ledGpio}`);

  if (metaParts.length > 0) {
    findings.unshift({
      line: 1,
      severity: 'info',
      oldPattern: 'main.cpp #define metadata',
      newPattern: 'Studio 5D Project Config',
      message: `Synced ${metaParts.join(' · ')} from main.cpp.`,
    });
  }

  // Extract any user-added custom widgets/atoms/handlers without wiping generated layout when absent
  return {
    sourceKind: 'main_cpp',
    detectedLegacy: legacyScan.findings.some((f) => f.severity === 'refactor' || f.severity === 'warning'),
    appName,
    chip,
    profile,
    ledGpio,
    atoms: legacyScan.atoms && legacyScan.atoms.length > 0 ? legacyScan.atoms : undefined,
    findings,
    summary: `Synced ${metaParts.join(', ') || 'main.cpp edits'}${findings.length > 1 ? ` (${findings.length - 1} legacy findings)` : ''}`,
  };
}

function makeWidgetAuto(
  widgets: QtCanvasWidget[],
  id: string,
  qtClass: QtElementClass,
  label: string,
  value: string,
  action: string,
  color: QtAccentColor,
  pins?: number[],
  maxW = 240
): QtCanvasWidget {
  const existing = widgets.find((w) => w.id === id);
  if (existing) return existing;
  const catalog = QT_ELEMENT_CATALOG.find((c) => c.qtClass === qtClass);
  const w = Math.min(maxW - 12, catalog?.defaultW ?? 96);
  const h = catalog?.defaultH ?? 26;
  const idx = widgets.length;
  const cols = maxW >= 240 ? 2 : 1;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  const colW = Math.floor((maxW - 12) / cols);
  const item: QtCanvasWidget = {
    id,
    qtClass,
    label,
    x: 6 + col * colW,
    y: 8 + row * 38,
    w: Math.min(w, colW - 4),
    h: Math.min(h, 32),
    value,
    action,
    color,
    ...(pins && pins.length > 0 ? { pins } : {}),
  };
  widgets.push(item);
  return item;
}

/**
 * Reverse-engineers old-style / imperative C or C++ firmware into Studio 5D
 * artifacts (Qt<T> widgets, FSM handlers, 6NF atoms, EPOC 44:16:4 specialists,
 * executable Lisp, 3D+t voxel map, and migration findings).
 */
export function reverseEngineerLegacyCpp(
  source: string,
  filePath = 'src/legacy.cpp',
  profile: Esp32DisplayProfile = DEFAULT_ESP32_CONFIG.profile
): ReverseEngineeredResult {
  const cleaned = stripCppComments(source);
  const lines = source.split(/\r?\n/);
  const cleanedLines = cleaned.split(/\r?\n/);
  const meta = getEsp32Profile(profile);

  const widgets: QtCanvasWidget[] = [];
  const handlers: QtLispHandler[] = [];
  const atoms: ReverseEngineeredAtom[] = [];
  const specialists: EpocSpecialist[] = [];
  const findings: ReverseMigrationFinding[] = [];
  const lispDefines: string[] = [];
  const lispEmits: string[] = [];

  const seenAtoms = new Set<string>();
  const pushAtom = (
    entityType: string,
    entityId: string,
    attr: string,
    value: string,
    valueType: Datastore6nfValueType
  ) => {
    const et = sanitizeIdent(entityType, 'app');
    const ei = sanitizeIdent(entityId, 's0');
    const at = sanitizeIdent(attr, 'value');
    const key = `${et}.${ei}.${at}`;
    if (seenAtoms.has(key)) return;
    seenAtoms.add(key);
    atoms.push({ entityType: et, entityId: ei, attr: at, value, valueType, validFromEpoch: 1 });
  };

  // 1. Scan #define constants (also resolve pin names for pinMode/digitalWrite)
  const defineMap = new Map<string, string>();
  const defRe = /^\s*#\s*define\s+([A-Za-z_]\w*)\s+([^/\n]+)$/gm;
  let dm: RegExpExecArray | null;
  while ((dm = defRe.exec(cleaned)) !== null) {
    const name = dm[1];
    const val = dm[2].trim();
    if (!val || name.endsWith('_H') || name.endsWith('_HPP') || name.startsWith('CONFIG_')) continue;
    defineMap.set(name, val);
    if (/^-?\d+$/.test(val) && !name.startsWith('CQNL_')) {
      const sym = sanitizeIdent(name.toLowerCase(), 'const_val');
      lispDefines.push(`(define ${sym} ${val})`);
      pushAtom('config', 'firmware', sym, val, 'int');
    } else if (/^"([^"]*)"$/.test(val) && !name.startsWith('CQNL_')) {
      const unq = val.slice(1, -1);
      pushAtom('config', 'firmware', name.toLowerCase(), unq, 'text');
    }
  }

  const resolvePin = (tok: string): number[] => {
    const raw = defineMap.get(tok.trim()) ?? tok.trim();
    const num = Number.parseInt(raw, 10);
    return Number.isFinite(num) && num >= 0 && num <= 48 ? [num] : [];
  };

  // 2. Scan struct / typedef struct -> normalize fields into 6NF atoms
  const structRe = /(?:typedef\s+)?struct\s+([A-Za-z_]\w*)\s*\{([^}]*)\}/g;
  let sm: RegExpExecArray | null;
  while ((sm = structRe.exec(cleaned)) !== null) {
    const structName = sm[1];
    if (structName === 'QtFb1Widget' || structName === 'Cqnl6nfAtom' || structName === 'BusFrame44_16_4') continue;
    const body = sm[2];
    const fieldRe = /(?:const\s+)?([A-Za-z_][\w:<>*\s]*?)\s+([A-Za-z_]\w*)(?:\s*\[[^\]]*\])?(?:\s*=\s*([^;]+))?\s*;/g;
    let fm: RegExpExecArray | null;
    let fieldCount = 0;
    while ((fm = fieldRe.exec(body)) !== null) {
      const fType = fm[1].trim();
      const fName = fm[2].trim();
      const fInit = fm[3] ? unquoteCppArg(fm[3].trim()) : fType.includes('bool') ? 'false' : fType.includes('char') || fType.includes('String') ? '""' : '0';
      const vt = inferValueTypeFromCppType(fType);
      pushAtom(structName.toLowerCase(), 'state', fName, fInit.replace(/^"|"$/g, ''), vt);
      fieldCount += 1;
    }
    if (fieldCount > 0) {
      const lineNum = cleaned.slice(0, sm.index).split('\n').length;
      findings.push({
        line: lineNum,
        severity: 'refactor',
        oldPattern: `struct ${structName} { ${fieldCount} fields }`,
        newPattern: `6NF atomic facts (${structName.toLowerCase()}.*)`,
        message: `Normalized ${fieldCount} struct fields into zero-NULL 6NF temporal atoms.`,
      });
    }
  }

  // 3. Scan top-level scalar globals / class fields
  const varRe = /^(?:static\s+|const\s+|constexpr\s+)*(?:int(?:8|16|32|64)?_t|uint(?:8|16|32|64)?_t|int|bool|float|double|String)\s+([A-Za-z_]\w*)\s*=\s*([^;]+);/gm;
  let vm: RegExpExecArray | null;
  while ((vm = varRe.exec(cleaned)) !== null) {
    const varName = vm[1];
    if (varName.startsWith('CQNL_') || varName.startsWith('k')) continue;
    const rawVal = unquoteCppArg(vm[2].trim()).replace(/u$/i, '');
    const vt = inferValueType(rawVal);
    const cleanVal = vt === 'q16' ? rawVal.replace(/f$/i, '') : rawVal;
    const sym = sanitizeIdent(varName.replace(/^g_/, '').toLowerCase(), 'var');
    if (!lispDefines.some((d) => d.startsWith(`(define ${sym} `))) {
      if (vt === 'int') lispDefines.push(`(define ${sym} ${cleanVal})`);
      else if (vt === 'bool') lispDefines.push(`(define ${sym} ${cleanVal === 'true' ? 1 : 0})`);
    }
    pushAtom('global', 'state', sym, cleanVal, vt);
  }

  // 4. Detect classic Qt widget instantiations (`new QPushButton("Label")`, etc.)
  const qtNewRe = /(?:auto\*?|[A-Za-z_]\w*\*)\s+([A-Za-z_]\w*)\s*=\s*new\s+(Q[A-Za-z0-9_]+)\s*\(([^)]*)\)/g;
  let qm: RegExpExecArray | null;
  while ((qm = qtNewRe.exec(cleaned)) !== null) {
    const varId = sanitizeIdent(qm[1], `w_${widgets.length + 1}`);
    const cls = qm[2];
    const firstArg = unquoteCppArg(qm[3].split(',')[0]?.trim());
    if (KNOWN_QT_CLASSES.has(cls)) {
      const qtClass = cls as QtElementClass;
      const isDisplay = qtClass === 'QLCDNumber' || qtClass === 'QLineEdit' || qtClass === 'QProgressBar';
      const color: QtAccentColor =
        qtClass === 'QPushButton' ? 'sky' : isDisplay ? 'emerald' : qtClass === 'QSlider' ? 'violet' : 'slate';
      makeWidgetAuto(
        widgets,
        varId,
        qtClass,
        firstArg || varId,
        isDisplay ? firstArg || '0' : '',
        qtClass === 'QPushButton' ? '(+ 1 1)' : '',
        color,
        undefined,
        meta.width
      );
      const lineNum = cleaned.slice(0, qm.index).split('\n').length;
      findings.push({
        line: lineNum,
        severity: 'refactor',
        oldPattern: `new ${cls}(...)`,
        newPattern: `Static QtFb1Widget (${cls})`,
        message: `Replaced heap-allocated ${cls} with zero-moc static Qt<T> table entry.`,
      });
    }
  }

  // 5. Detect Q_OBJECT / moc macros
  const qobjIdx = cleaned.indexOf('Q_OBJECT');
  if (qobjIdx !== -1) {
    findings.push({
      line: cleaned.slice(0, qobjIdx).split('\n').length,
      severity: 'refactor',
      oldPattern: 'Q_OBJECT / signals / slots',
      newPattern: 'Zero-moc ESP32_CQNL_QT<T>',
      message: 'Removed Qt moc requirement by lifting widgets & slots into static flash tables.',
    });
  }

  // 6. Detect Arduino hardware GPIO calls -> Qt<T> hardware widgets
  const pinModeRe = /pinMode\s*\(\s*([^,]+),\s*(OUTPUT|INPUT_PULLUP|INPUT)\s*\)/g;
  let pm: RegExpExecArray | null;
  while ((pm = pinModeRe.exec(cleaned)) !== null) {
    const pinTok = pm[1].trim();
    const mode = pm[2];
    const pins = resolvePin(pinTok);
    const id = sanitizeIdent(pinTok.toLowerCase().replace(/_pin$/, ''), `gpio_${pins[0] ?? widgets.length}`);
    const label = pinTok.replace(/_PIN$/i, '').replace(/_/g, ' ');
    if (mode === 'OUTPUT') {
      makeWidgetAuto(widgets, id, 'QStatusLed', label, 'LOW', '', 'emerald', pins, meta.width);
    } else if (mode === 'INPUT_PULLUP') {
      makeWidgetAuto(widgets, id, 'QHardwareButton', label, 'READY', '(+ 1 0)', 'sky', pins, meta.width);
    } else {
      makeWidgetAuto(widgets, id, 'QPotentiometerDial', label, '512', '(emit 512)', 'violet', pins, meta.width);
    }
  }

  // Also detect standalone analogRead / digitalRead if pinMode wasn't written
  const analogRe = /analogRead\s*\(\s*([^)]+)\)/g;
  let am: RegExpExecArray | null;
  while ((am = analogRe.exec(cleaned)) !== null) {
    const pinTok = am[1].trim();
    const pins = resolvePin(pinTok);
    const id = sanitizeIdent(pinTok.toLowerCase().replace(/_pin$/, ''), `adc_${pins[0] ?? widgets.length}`);
    makeWidgetAuto(widgets, id, 'QPotentiometerDial', pinTok.replace(/_/g, ' '), '512', '(emit 512)', 'violet', pins, meta.width);
  }

  if (/Serial\.print/i.test(cleaned) && !widgets.some((w) => w.qtClass === 'QLCDNumber' || w.qtClass === 'QLineEdit')) {
    makeWidgetAuto(widgets, 'display', 'QLCDNumber', 'Serial Readout', '0', '(emit 0)', 'emerald', undefined, meta.width);
  }

  // 7. Detect FreeRTOS tasks / std::thread -> EPOC 44:16:4 specialists
  const taskRe = /xTaskCreate(?:PinnedToCore)?\s*\(\s*([A-Za-z_]\w*)\s*,\s*"([^"]*)"[^;]*?(?:,\s*([01])\s*)?\)/g;
  let tm: RegExpExecArray | null;
  while ((tm = taskRe.exec(cleaned)) !== null && specialists.length < MAX_EPOC_SPECIALISTS) {
    const fnSym = sanitizeIdent(tm[1], `task_${specialists.length}`);
    const tName = tm[2] || fnSym;
    const core: 0 | 1 = tm[3] === '1' ? 1 : ((specialists.length % 2) as 0 | 1);
    const slot = specialists.length as 0 | 1 | 2 | 3;
    specialists.push(
      makeSpecialistFromMeta(
        fnSym.toLowerCase(),
        tName,
        `ebbe_${fnSym.toLowerCase()}`,
        core,
        slot,
        true,
        [fnSym.toLowerCase().includes('net') ? 'comms' : 'sensor'],
        `(define core ${core})\n(define slot ${slot})\n(emit (+ core slot))`
      )
    );
    const lineNum = cleaned.slice(0, tm.index).split('\n').length;
    findings.push({
      line: lineNum,
      severity: 'refactor',
      oldPattern: `xTaskCreate(${fnSym}, ...)`,
      newPattern: `EPOC 44:16:4 specialist (core ${core}, slot ${slot})`,
      message: `Mapped FreeRTOS task "${tName}" into isolated 64B EPOC 44:16:4 bus slot.`,
    });
  }

  // 8. Detect event/handler functions -> FSM handlers
  const fnRe = /(?:void|int|bool)\s+(on_[A-Za-z0-9_]+|handle_[A-Za-z0-9_]+|loop|setup)\s*\([^)]*\)\s*\{/g;
  let fnm: RegExpExecArray | null;
  while ((fnm = fnRe.exec(cleaned)) !== null) {
    const fnName = fnm[1];
    if (C_RESERVED_WORDS.has(fnName)) continue;
    const body = extractBraceBlock(cleaned, cleaned.indexOf('{', fnm.index));
    const isSetup = fnName === 'setup';
    const isLoop = fnName === 'loop';
    const event: HandlerEventType = isSetup ? 'onBoot' : isLoop ? 'onTick' : 'onClick';
    const fromState = isSetup ? 'BOOT' : isLoop ? 'READY' : 'READY';
    const targetState = isSetup ? 'READY' : isLoop ? 'ACTIVE' : 'ACTIVE';
    const targetWidget =
      event === 'onClick'
        ? widgets.find((w) => w.qtClass === 'QHardwareButton' || w.qtClass === 'QPushButton')?.id ?? 'system'
        : widgets[0]?.id ?? 'system';

    const blocks: LispLogicBlock[] = [];
    // Detect digitalWrite inside function -> set_widget block
    const dwRe = /digitalWrite\s*\(\s*([^,]+),\s*(HIGH|LOW|1|0)\s*\)/g;
    let dwm: RegExpExecArray | null;
    while ((dwm = dwRe.exec(body)) !== null) {
      const targetId = sanitizeIdent(dwm[1].toLowerCase().replace(/_pin$/, ''), 'led');
      blocks.push({
        id: `${fnName}_set_${blocks.length}`,
        kind: 'set_widget',
        targetWidgetId: widgets.find((w) => w.id === targetId)?.id ?? widgets[0]?.id ?? targetId,
        value: dwm[2] === 'HIGH' || dwm[2] === '1' ? 'ON' : 'OFF',
      });
    }
    if (blocks.length === 0) {
      blocks.push({
        id: `${fnName}_emit`,
        kind: 'emit',
        value: `'${targetState.toLowerCase()}`,
      });
    }
    if (atoms.length > 0 && isLoop) {
      blocks.push({
        id: `${fnName}_db`,
        kind: 'db_put',
        entityType: atoms[0].entityType,
        entityId: atoms[0].entityId,
        attr: atoms[0].attr,
        value: atoms[0].value,
      });
    }

    handlers.push({
      id: sanitizeIdent(fnName, `hdl_${handlers.length + 1}`),
      widgetId: targetWidget,
      event,
      label: fnName,
      fromState,
      targetState,
      guardExpr: '',
      blocks,
    });
  }

  // 9. Scan line-by-line for heap allocation & blocking delay warnings
  for (let i = 0; i < cleanedLines.length; i += 1) {
    const ln = cleanedLines[i];
    if (/\b(malloc|calloc|realloc|free)\s*\(/.test(ln)) {
      findings.push({
        line: i + 1,
        severity: 'warning',
        oldPattern: 'Heap allocation (malloc/free)',
        newPattern: 'Static HWA cons / 44B EPOC workspace',
        message: 'Dynamic heap causes fragmentation on ESP32; replace with fixed static storage.',
      });
    }
    if (/\bdelay\s*\(\s*(\d+)\s*\)/.test(ln)) {
      const ms = /\bdelay\s*\(\s*(\d+)\s*\)/.exec(ln)?.[1] ?? '';
      findings.push({
        line: i + 1,
        severity: 'warning',
        oldPattern: `delay(${ms})`,
        newPattern: 'Non-blocking onTick FSM handler',
        message: `Blocking delay(${ms}ms) stalls UI & radio; move to cqnl_dispatch_tick_handlers().`,
      });
    }
  }

  // 10. Synthesize clean executable Lisp representing the reverse-engineered logic
  const firstNumAtom = atoms.find((a) => a.valueType === 'int');
  if (firstNumAtom) {
    lispEmits.push(`(emit ${sanitizeIdent(firstNumAtom.attr, 'state')})`);
  } else {
    lispEmits.push(`(emit ${Math.max(1, widgets.length)})`);
  }
  const baseName = filePath.split('/').pop()?.replace(/\.[^.]+$/, '') || 'Reverse Engineered App';
  const appName = baseName
    .replace(/^legacy_/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const lispCode = [
    `; Reverse-engineered from ${filePath}`,
    `; ${widgets.length} Qt<T> · ${handlers.length} FSM · ${atoms.length} 6NF · ${specialists.length} EPOC`,
    ...(lispDefines.length > 0 ? lispDefines.slice(0, 8) : ['(define state 0)']),
    ...lispEmits,
  ].join('\n');

  // 11. Populate a 4D Voxel 5D blueprint so the Studio 5D stage reflects the reverse-engineered code!
  const world = createVoxelWorld('flat_world');
  world.name = appName;
  // t=0: Qt<T> widgets (mat=2)
  for (let i = 0; i < Math.min(8, widgets.length); i += 1) {
    setVoxel(world, 0, i % 4, 1, Math.floor(i / 4) + 1, 2);
  }
  // t=1: Lisp & FSM handlers (mat=3 Lisp, mat=4 ASM)
  for (let i = 0; i < Math.min(6, handlers.length); i += 1) {
    setVoxel(world, 1, i % 4, 1, Math.floor(i / 4) + 1, 3);
    setVoxel(world, 1, i % 4, 2, Math.floor(i / 4) + 1, 4);
  }
  // t=2: 6NF normalized atoms (mat=5)
  for (let i = 0; i < Math.min(8, atoms.length); i += 1) {
    setVoxel(world, 2, i % 4, 1, Math.floor(i / 4) + 1, 5);
  }
  // t=3: EPOC specialists (mat=6 T* beacon)
  for (let i = 0; i < Math.min(4, specialists.length); i += 1) {
    setVoxel(world, 3, i, 1, 2, 6);
  }
  if (specialists.length === 0 && widgets.length > 0) {
    setVoxel(world, 3, 1, 1, 1, 6);
  }

  const detectedLegacy =
    findings.some((f) => f.severity === 'refactor' || f.severity === 'warning') ||
    widgets.length > 0 ||
    handlers.length > 0 ||
    atoms.length > 0 ||
    specialists.length > 0;

  return {
    sourceKind: 'legacy_cpp',
    detectedLegacy,
    appName,
    widgets: widgets.length > 0 ? widgets : undefined,
    handlers: handlers.length > 0 ? handlers : undefined,
    atoms: atoms.length > 0 ? atoms : undefined,
    epocPlanet: specialists.length > 0 ? { name: appName, quorumPolicy: 'majority', epoch: 1, specialists } : undefined,
    voxelWorld: world,
    lispCode,
    findings: findings.sort((a, b) => a.line - b.line),
    summary: `Reverse-engineered ${widgets.length} Qt<T>, ${handlers.length} FSM, ${atoms.length} 6NF, ${specialists.length} EPOC`,
  };
}

/**
 * Unified bi-directional C/C++ -> Studio 5D entry point.
 * Dispatches to the exact round-trip parser for generated headers, or to the
 * legacy C/C++ reverse-engineering engine for old-style code.
 */
export function reverseEngineerCppToStudio5d(
  filePath: string,
  source: string,
  options?: { profile?: Esp32DisplayProfile; fallbackAppName?: string }
): ReverseEngineeredResult {
  const kind = detectCppSourceKind(filePath, source);
  switch (kind) {
    case 'qt_ui_layout':
      return parseQtUiLayoutHeader(source);
    case 'qt_handlers':
      return parseQtHandlersHeader(source);
    case 'datastore_6nf':
      return parseDatastore6nfHeader(source);
    case 'epoc_planet':
      return parseEpocPlanetHeader(source);
    case 'voxel4d':
      return parseVoxel4dHeader(source, options?.fallbackAppName || 'Voxel 5D');
    case 'main_cpp':
      return parseMainCppHeader(source);
    case 'mc5d_self':
      return {
        sourceKind: 'mc5d_self',
        detectedLegacy: false,
        findings: [
          {
            line: 1,
            severity: 'info',
            oldPattern: 'mc5d_self.hpp',
            newPattern: 'voxel4d.hpp / MC5D Lisp',
            message: 'mc5d_self.hpp stores proof checksums. Edit voxel4d.hpp or MC5D Lisp to modify voxels bi-directionally.',
          },
        ],
        summary: 'Proof header inspected — edit voxel4d.hpp to mutate blocks.',
      };
    case 'legacy_cpp':
    default:
      return reverseEngineerLegacyCpp(source, filePath, options?.profile ?? DEFAULT_ESP32_CONFIG.profile);
  }
}

/** Convert extracted 6NF atoms into a full hydrated `Datastore6nfAtom[]` slice. */
export function hydrateReverseAtoms(
  atoms: ReadonlyArray<ReverseEngineeredAtom>,
  startId = 1
): Datastore6nfAtom[] {
  return buildNormalizedAtomRows(atoms, startId);
}

/** Build a merged `EpocPlanet` when reverse-engineering specialists from C/C++. */
export function mergeReverseEpocPlanet(
  current: EpocPlanet,
  incoming: NonNullable<ReverseEngineeredResult['epocPlanet']>
): EpocPlanet {
  return {
    name: incoming.name || current.name,
    preset: incoming.specialists.length > 0 ? 'quad_planet' : current.preset,
    epoch: incoming.epoch ?? current.epoch,
    quorumPolicy: incoming.quorumPolicy ?? current.quorumPolicy,
    specialists: incoming.specialists.length > 0 ? incoming.specialists : current.specialists,
  };
}
