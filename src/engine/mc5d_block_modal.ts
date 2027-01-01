/**
 * Pure-logic Block Classification & AI Payload Normalization for Minecraft 5D IDE
 *
 * Core invariant:
 *   Block = HWA or ()
 *
 * Double-clicking any block explodes it to the main view modal tuned to its type:
 *   1 — ()    : STAS Origin bedrock, HWA[] cons root & *->self->* fixed-point
 *   2 — Qt<T> : Visual UI widgets & native sensor bindings (HWA)
 *   3 — Lisp  : Reactive CQNL S-expr logic loop & VM runner (HWA)
 *   4 — ASM   : Target ESP32* opcode lowering & budget (HWA)
 *   5 — 6NF   : Temporal atomic datastore on SPIFFS/LittleFS (HWA)
 *   6 — T*    : Physical + tautological verifier & Merkle seal (HWA)
 */

import { CQNL_NATIVE_BINDINGS, type CqnlNativeBinding } from './cqnl_native';
import type { Datastore6nfValueType } from './datastore_6nf';
import { getEsp32Profile, type Esp32BoardConfig, type Esp32DisplayProfile } from './esp32s3';
import { compileLispToAsm } from './lisp';
import {
  compileAndTestHandler,
  type HandlerEventType,
  type QtLispHandler,
} from './lisp_handlers';
import {
  clampWidgetToCircle,
  clampWidgetToScreen,
  getCatalogItem,
  type QtCanvasWidget,
  type QtElementClass,
} from './qt_wysiwyg';
import {
  createVoxelWorld,
  resolveBothPhysicalAndTautological,
  setVoxel,
  VOXEL_PALETTE,
  type VoxelBlockId,
  type VoxelWorld,
} from './voxel_world';

export type BlockOntologicalKind = '()' | 'HWA';

export type BlockModalKind =
  | 'origin'
  | 'qt'
  | 'lisp'
  | 'asm'
  | 'datastore'
  | 'verify';

export interface BlockClassification {
  blockId: VoxelBlockId;
  kind: BlockOntologicalKind;
  equation: string;
  modalKind: BlockModalKind;
  modalTitle: string;
  modalSubtitle: string;
  accentHex: string;
  linkedIdeTab: 'voxel' | 'wysiwyg' | 'handlers' | 'logic' | 'datastore' | 'quadbit5d';
}

export interface ExplodedBlockCoord {
  t: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  z: number;
  blockId: VoxelBlockId;
}

export function classifyVoxelBlock(blockId: VoxelBlockId): BlockClassification {
  const meta = VOXEL_PALETTE[blockId] ?? VOXEL_PALETTE[1];
  if (blockId === 1 || blockId === 0) {
    return {
      blockId: blockId === 0 ? 0 : 1,
      kind: '()',
      equation: 'Block = ()',
      modalKind: 'origin',
      modalTitle: '() Origin Bedrock · Grounded STAS Root',
      modalSubtitle: 'Irreducible empty-list anchor holding HWA[] cons-chain and *->self->* fixed-point.',
      accentHex: '#64748B',
      linkedIdeTab: 'voxel',
    };
  }
  if (blockId === 2) {
    return {
      blockId,
      kind: 'HWA',
      equation: 'Block = HWA (Qt<T>)',
      modalKind: 'qt',
      modalTitle: 'HWA · Qt<T> Surface & Sensor Internals',
      modalSubtitle: 'Create, edit, or delete mocless Qt<T> widgets, native sensors, and UI bindings.',
      accentHex: meta.colorHex,
      linkedIdeTab: 'wysiwyg',
    };
  }
  if (blockId === 3) {
    return {
      blockId,
      kind: 'HWA',
      equation: 'Block = HWA (Lisp)',
      modalKind: 'lisp',
      modalTitle: 'HWA · CQNL Lisp Logic Loop & Handlers',
      modalSubtitle: 'Edit S-expression loops, run live on the CQNL VM, and generate AI-assisted handlers.',
      accentHex: meta.colorHex,
      linkedIdeTab: 'handlers',
    };
  }
  if (blockId === 4) {
    return {
      blockId,
      kind: 'HWA',
      equation: 'Block = HWA (ASM)',
      modalKind: 'asm',
      modalTitle: 'HWA · Target ASM Lowering & ESP32* Budget',
      modalSubtitle: 'Inspect compiled opcodes, byte footprint, SRAM/GPIO budget, and C++17 header emission.',
      accentHex: '#6366F1',
      linkedIdeTab: 'logic',
    };
  }
  if (blockId === 5) {
    return {
      blockId,
      kind: 'HWA',
      equation: 'Block = HWA (6NF)',
      modalKind: 'datastore',
      modalTitle: 'HWA · 6NF Temporal Atomic Datastore',
      modalSubtitle: 'Manage irreducible time-travel tuples for SPIFFS/LittleFS with AI schema generation.',
      accentHex: meta.colorHex,
      linkedIdeTab: 'datastore',
    };
  }
  return {
    blockId: 6,
    kind: 'HWA',
    equation: 'Block = HWA (T*)',
    modalKind: 'verify',
    modalTitle: 'HWA · T* Physical & Tautological Verifier',
    modalSubtitle: 'Audit 5D↔1D bijection, Merkle64 seal, gravity grounding, and one-click resolution.',
    accentHex: meta.colorHex,
    linkedIdeTab: 'quadbit5d',
  };
}

export interface NormalizedAtom6nf {
  entityType: string;
  entityId: string;
  attr: string;
  value: string;
  valueType: Datastore6nfValueType;
}

export interface NormalizedAiAppBundle {
  appName: string;
  summary: string;
  lispLoop: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  atoms6nf: NormalizedAtom6nf[];
}

const VALID_EVENTS: HandlerEventType[] = [
  'onClick',
  'onChange',
  'onToggle',
  'onTick',
  'onBoot',
  'onDbCommit',
];

const VALID_VALUE_TYPES: Datastore6nfValueType[] = ['int', 'q16', 'text', 'bool'];

const ALLOWED_QT_CLASSES = new Set<string>([
  'QLabel',
  'QLineEdit',
  'QLCDNumber',
  'QProgressBar',
  'QFrame',
  'QPixmap',
  'QPushButton',
  'QToolButton',
  'QCheckBox',
  'QRadioButton',
  'QSlider',
  'QDial',
  'QSpinBox',
  'QDoubleSpinBox',
  'QComboBox',
]);

function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const num = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeIdent(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/[^A-Za-z0-9_]/g, '_') : '';
  const trimmed = s.replace(/^_+|_+$/g, '').slice(0, 32);
  return trimmed || fallback;
}

function sanitizeSafeLisp(raw: unknown, fallback = '(emit 1)'): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || !s.startsWith('(')) return fallback;
  const check = compileLispToAsm(s);
  return check.errors.length === 0 ? s : fallback;
}

export function normalizeAiAtoms(raw: unknown): NormalizedAtom6nf[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: NormalizedAtom6nf[] = [];
  for (let i = 0; i < Math.min(list.length, 16); i += 1) {
    const item = list[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const rawType = String(item.valueType ?? 'text');
    const valueType: Datastore6nfValueType = VALID_VALUE_TYPES.includes(rawType as Datastore6nfValueType)
      ? (rawType as Datastore6nfValueType)
      : 'text';
    out.push({
      entityType: sanitizeIdent(item.entityType, 'device'),
      entityId: sanitizeIdent(item.entityId, `node_${i + 1}`),
      attr: sanitizeIdent(item.attr, `metric_${i + 1}`),
      value: String(item.value ?? '0').slice(0, 240),
      valueType,
    });
  }
  return out;
}

export function normalizeAiSingleHandler(
  raw: unknown,
  widgets: ReadonlyArray<QtCanvasWidget>,
  preferredWidgetId?: string
): QtLispHandler {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawEvent = String(obj.event ?? 'onClick');
  const event: HandlerEventType = VALID_EVENTS.includes(rawEvent as HandlerEventType)
    ? (rawEvent as HandlerEventType)
    : 'onClick';
  const rawId = typeof obj.id === 'string' ? sanitizeIdent(obj.id, '') : '';
  const id = rawId || `ai_hdl_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
  const rawExpr = sanitizeSafeLisp(obj.rawExpr, '(emit (+ 20 22))');
  const requestedWidgetId = typeof obj.widgetId === 'string' ? obj.widgetId.trim() : '';
  const isValidWidgetRef = (wid: string | undefined): wid is string =>
    Boolean(wid && (wid === 'system' || widgets.some((w) => w.id === wid)));
  const targetWidgetId = isValidWidgetRef(preferredWidgetId)
    ? preferredWidgetId
    : isValidWidgetRef(requestedWidgetId)
      ? requestedWidgetId
      : widgets[0]?.id ?? 'system';

  const handler: QtLispHandler = {
    id,
    widgetId: targetWidgetId,
    event,
    label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 64) : 'AI Handler',
    fromState: sanitizeIdent(obj.fromState, 'BOOT').toUpperCase(),
    targetState: sanitizeIdent(obj.targetState, 'RUN').toUpperCase(),
    guardExpr: '1',
    blocks: [{ id: `${id}_b0`, kind: 'raw_lisp', rawExpr }],
  };

  // Validate through compiler; fallback to guaranteed runnable block if needed
  const compiled = compileAndTestHandler(handler);
  if (compiled.errors.length > 0) {
    handler.blocks = [{ id: `${id}_b0`, kind: 'raw_lisp', rawExpr: '(emit 1)' }];
  }
  return handler;
}

const PART_ID_ALIASES: Readonly<Record<string, string>> = {
  dht22: 'thermistor_ntc',
  dht22_temp: 'thermistor_ntc',
  dht11: 'thermistor_ntc',
  bmp280: 'thermistor_ntc',
  bmp280_baro: 'thermistor_ntc',
  bme280: 'thermistor_ntc',
  ds18b20: 'thermistor_ntc',
  temp_sensor: 'thermistor_ntc',
  ldr: 'photoresistor_ldr',
  ldr_adc: 'photoresistor_ldr',
  light_sensor: 'photoresistor_ldr',
  hcsr04: 'ultrasonic_hcsr04',
  hcsr04_dist: 'ultrasonic_hcsr04',
  distance: 'ultrasonic_hcsr04',
  pir: 'push_button',
  pir_motion: 'push_button',
  motion: 'push_button',
  button: 'push_button',
  soil: 'potentiometer',
  soil_cap: 'potentiometer',
  moisture: 'potentiometer',
  pot: 'potentiometer',
  fan: 'dc_motor',
  fan_relay: 'dc_motor',
  relay: 'dc_motor',
  motor: 'dc_motor',
  pump: 'dc_motor',
  servo: 'servo_sg90',
  buzzer: 'active_buzzer',
  led: 'rgb_led',
};

function resolveNativeBinding(rawPartId: string): CqnlNativeBinding | undefined {
  const key = rawPartId.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!key) return undefined;
  const canonical = PART_ID_ALIASES[key] ?? key;
  const exact = CQNL_NATIVE_BINDINGS.find((b) => b.partId === canonical);
  if (exact) return exact;
  return CQNL_NATIVE_BINDINGS.find((b) => canonical.includes(b.partId) || b.partId.includes(canonical));
}

export function normalizeAiAppBundle(
  raw: unknown,
  profile: Esp32DisplayProfile = 'st7789_240'
): NormalizedAiAppBundle {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const appName =
    typeof obj.appName === 'string' && obj.appName.trim()
      ? obj.appName.trim().slice(0, 36)
      : 'AI ESP32 App';
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim().slice(0, 180)
      : 'Generated ESP32 CQNL/EBBE/4dOS application.';

  const metaScreen = getEsp32Profile(profile);
  const screenW = metaScreen.hasScreen ? metaScreen.width : 240;
  const screenH = metaScreen.hasScreen ? metaScreen.height : 240;
  const maxX = Math.max(4, screenW - 30);
  const maxY = Math.max(4, screenH - 34);

  const rawWidgets = Array.isArray(obj.widgets) ? obj.widgets : [];
  const widgets: QtCanvasWidget[] = [];
  const usedWidgetIds = new Set<string>();

  for (let i = 0; i < Math.min(rawWidgets.length, 16); i += 1) {
    const rw = rawWidgets[i] as Record<string, unknown> | null;
    if (!rw || typeof rw !== 'object') continue;
    const rawClass = String(rw.qtClass ?? 'QPushButton');
    const qtClass = (ALLOWED_QT_CLASSES.has(rawClass) ? rawClass : 'QPushButton') as QtElementClass;
    const partIdRaw = typeof rw.partId === 'string' ? rw.partId.trim() : '';
    const binding = partIdRaw ? resolveNativeBinding(partIdRaw) : undefined;
    const meta = getCatalogItem(qtClass);
    const requestedId = typeof rw.id === 'string' ? sanitizeIdent(rw.id, '') : '';
    const fallbackId = binding
      ? binding.hwKind === 'sensor'
        ? `sns_${i + 1}`
        : `hw_${i + 1}`
      : `qt_${i + 1}`;
    let id = requestedId || fallbackId;
    let suffix = 2;
    while (usedWidgetIds.has(id)) {
      id = `${requestedId || fallbackId}_${suffix}`;
      suffix += 1;
    }
    usedWidgetIds.add(id);
    const yDefault = 14 + (i % 4) * 52;
    const xDefault = i < 4 ? 12 : 124;

    const baseWidget: QtCanvasWidget = {
      id,
      qtClass: binding && binding.hwKind === 'sensor' ? binding.qtClass : qtClass,
      label:
        typeof rw.label === 'string' && rw.label.trim()
          ? rw.label.trim().slice(0, 22)
          : binding?.defaultLabel ?? meta.defaultLabel,
      value:
        typeof rw.value === 'string' && rw.value.trim()
          ? rw.value.trim().slice(0, 20)
          : binding?.defaultValue ?? '0',
      x: clampInt(rw.x, 4, maxX, xDefault),
      y: clampInt(rw.y, 4, maxY, yDefault),
      w: clampInt(rw.w, 40, Math.min(232, screenW - 8), 108),
      h: clampInt(rw.h, 24, Math.min(96, screenH - 8), 40),
      action: sanitizeSafeLisp(rw.action, '(emit 1)'),
      color: meta.defaultColor,
      ...(binding
        ? {
            partId: binding.partId,
            hwInterface: binding.hwInterface,
            pins: [...binding.defaultPins],
            unit: binding.unit,
          }
        : {}),
    };

    const fitted =
      metaScreen.hasScreen && profile !== 'st7789_240'
        ? metaScreen.shape === 'round'
          ? clampWidgetToCircle(baseWidget, screenW)
          : clampWidgetToScreen(baseWidget, screenW, screenH)
        : baseWidget;
    widgets.push(fitted);
  }

  const rawHandlers = Array.isArray(obj.handlers) ? obj.handlers : [];
  const handlers: QtLispHandler[] = [];
  const primaryDisplayIdx = widgets.findIndex(
    (w) => w.qtClass === 'QLCDNumber' || w.qtClass === 'QLineEdit' || w.qtClass === 'QLabel'
  );

  for (let i = 0; i < Math.min(rawHandlers.length, 14); i += 1) {
    const rh = rawHandlers[i] as Record<string, unknown> | null;
    if (!rh || typeof rh !== 'object') continue;
    const wIdx = typeof rh.widgetIndex === 'number' ? rh.widgetIndex : -1;
    const sourceWidget = wIdx >= 0 && wIdx < widgets.length ? widgets[wIdx] : undefined;
    const targetWidgetId = sourceWidget?.id ?? widgets[0]?.id ?? 'system';
    const rawEvent = String(rh.event ?? 'onClick');
    const event: HandlerEventType = VALID_EVENTS.includes(rawEvent as HandlerEventType)
      ? (rawEvent as HandlerEventType)
      : 'onClick';
    const hid = `ai_h_${i + 1}`;
    const label =
      typeof rh.label === 'string' && rh.label.trim() ? rh.label.trim().slice(0, 64) : `Rule ${i + 1}`;
    const fromState = sanitizeIdent(rh.fromState, 'BOOT').toUpperCase();
    const targetState = sanitizeIdent(rh.targetState, 'RUN').toUpperCase();

    const blocks: QtLispHandler['blocks'] = [
      { id: `${hid}_b0`, kind: 'raw_lisp', rawExpr: sanitizeSafeLisp(rh.rawExpr, '(emit 1)') },
    ];

    // Explicit or inferred UI widget update link
    const explicitTargetIdx =
      typeof rh.targetWidgetIndex === 'number' &&
      rh.targetWidgetIndex >= 0 &&
      rh.targetWidgetIndex < widgets.length
        ? rh.targetWidgetIndex
        : -1;
    const uiTargetWidget =
      explicitTargetIdx >= 0
        ? widgets[explicitTargetIdx]
        : primaryDisplayIdx >= 0 && primaryDisplayIdx !== wIdx
          ? widgets[primaryDisplayIdx]
          : undefined;
    if (uiTargetWidget) {
      const targetVal =
        typeof rh.targetValue === 'string' && rh.targetValue.trim()
          ? rh.targetValue.trim().slice(0, 24)
          : targetState;
      blocks.push({
        id: `${hid}_ui`,
        kind: 'set_widget',
        targetWidgetId: uiTargetWidget.id,
        value: targetVal,
      });
    }

    // Explicit or inferred 6NF temporal DB write link
    const hasExplicitDb =
      typeof rh.dbEntityType === 'string' &&
      rh.dbEntityType.trim().length > 0 &&
      typeof rh.dbAttr === 'string' &&
      rh.dbAttr.trim().length > 0;
    const dbEntityType = hasExplicitDb
      ? sanitizeIdent(rh.dbEntityType, 'app')
      : sourceWidget?.partId
        ? 'sensor'
        : 'state';
    const dbEntityId = hasExplicitDb
      ? sanitizeIdent(rh.dbEntityId, targetWidgetId)
      : sanitizeIdent(targetWidgetId, 'main');
    const dbAttr = hasExplicitDb
      ? sanitizeIdent(rh.dbAttr, 'value')
      : sourceWidget?.partId
        ? 'reading'
        : 'fsm';
    const dbValue =
      typeof rh.dbValue === 'string' && rh.dbValue.trim()
        ? rh.dbValue.trim().slice(0, 240)
        : targetState;
    blocks.push({
      id: `${hid}_db`,
      kind: 'db_put',
      entityType: dbEntityType,
      entityId: dbEntityId,
      attr: dbAttr,
      value: dbValue,
    });

    const handler: QtLispHandler = {
      id: hid,
      widgetId: targetWidgetId,
      event,
      label,
      fromState,
      targetState,
      guardExpr: '1',
      blocks,
    };
    const check = compileAndTestHandler(handler);
    if (check.errors.length === 0) {
      handlers.push(handler);
    } else {
      // Fallback to raw_lisp + db_put so valid handler links never get silently dropped
      const fallbackHandler: QtLispHandler = {
        ...handler,
        blocks: blocks.filter((b) => b.kind !== 'set_widget'),
      };
      if (compileAndTestHandler(fallbackHandler).errors.length === 0) {
        handlers.push(fallbackHandler);
      }
    }
  }

  const lispLoop = sanitizeSafeLisp(obj.lispLoop, '(emit (+ 20 22))');
  const atoms6nf = normalizeAiAtoms(obj.atoms6nf ?? obj.atoms);

  return { appName, summary, lispLoop, widgets, handlers, atoms6nf };
}

/**
 * Materialize an AI-generated application directly into the 4D Minecraft voxel world
 * across all 4 epochs (t=0 ASM, t=1 Qt<T>, t=2 Lisp, t=3 6NF) and resolve both
 * physical grounding and tautological sealing so Studio 5D stays live and consistent.
 */
export function buildVoxelWorldFromAiApp(
  bundle: NormalizedAiAppBundle,
  config: Esp32BoardConfig
): VoxelWorld {
  let world = createVoxelWorld('flat_world');
  world = { ...world, name: bundle.appName };

  // t=0 (CQNL): ASM core blocks
  world = setVoxel(world, 0, 1, 1, 1, 4);
  if (bundle.handlers.length > 0) {
    world = setVoxel(world, 0, 2, 1, 1, 4);
  }

  // t=1 (EBBE): Qt<T> & bound sensor blocks
  const qtCount = Math.min(4, Math.max(1, bundle.widgets.length));
  for (let i = 0; i < qtCount; i += 1) {
    const x = 1 + (i % 2);
    const z = 1 + Math.floor(i / 2);
    world = setVoxel(world, 1, x, 1, z, 2);
  }

  // t=2 (4dOS): Lisp loop + handler blocks
  const lispCount = Math.min(4, Math.max(1, bundle.handlers.length));
  for (let i = 0; i < lispCount; i += 1) {
    const x = 1 + (i % 2);
    const z = 1 + Math.floor(i / 2);
    world = setVoxel(world, 2, x, 1, z, 3);
  }

  // t=3 (EPOC): 6NF atomic tuple blocks
  const atomBlocks = Math.min(4, Math.max(1, Math.ceil(bundle.atoms6nf.length / 2)));
  for (let i = 0; i < atomBlocks; i += 1) {
    const x = 1 + (i % 2);
    const z = 1 + Math.floor(i / 2);
    world = setVoxel(world, 3, x, 1, z, 5);
  }

  // Ground and seal across physical + tautological proofs
  return resolveBothPhysicalAndTautological(world, config);
}
