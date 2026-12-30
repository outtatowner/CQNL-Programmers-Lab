/**
 * Pure-logic Holon Toolbox Engine
 *
 * Unifies:
 *   1. Hardware Sensors, Displays, Actuators, ICs & Network objects (CQNL_NATIVE_BINDINGS)
 *   2. Qt<T> UI Elements (QT_ELEMENT_CATALOG)
 *   3. Lisp Standard Functions (real builtins supported by src/engine/lisp.ts)
 *
 * Every item can be dragged & dropped from the Toolbox Drawer directly onto the
 * 3D block stage. Each block owns an automatic `onChange` handler that compiles
 * and runs its Lisp snippet through the real VM to generate a unique `self.state`
 * painted directly onto the block face — naming the holon, identifying its exact
 * purpose, and visually distinguishing it from surrounding holons.
 *
 * Blocks may morph into 9 procedural shapes strictly bounded within <= 0.94
 * units on every axis so they never exceed the 1.0 x 1.0 x 1.0 voxel footprint.
 */

import { CQNL_NATIVE_BINDINGS, type CqnlHardwareKind } from './cqnl_native';
import { fnv1a64Hex } from './hwa_cons';
import { compileLispToAsm, formatValue } from './lisp';
import type { QtLispHandler } from './lisp_handlers';
import { QT_ELEMENT_CATALOG, type QtAccentColor, type QtElementClass } from './qt_wysiwyg';
import { assemble, createInitialVMState, runVM } from './vm';
import {
  type HolonBlockMeta,
  type HolonGroup,
  type HolonMorphShape,
  type HolonSelfState,
  type VoxelBlockId,
} from './voxel_world';

export const HOLON_DRAG_MIME = 'application/x-holon-item';

/** Strict upper bound on any axis so a morphed holon never exceeds its 1x1x1 voxel cell. */
export const HOLON_BLOCK_MAX_EXTENT = 0.94;

export interface HolonShapeSpec {
  id: HolonMorphShape;
  label: string;
  shortLabel: string;
  bounds: [number, number, number]; // [width, height, depth], each <= HOLON_BLOCK_MAX_EXTENT
  description: string;
}

export const HOLON_MORPH_SHAPES: ReadonlyArray<HolonShapeSpec> = [
  { id: 'cube', label: 'Bevel Cube', shortLabel: 'Cube', bounds: [0.94, 0.94, 0.94], description: 'Full-volume framed holon block.' },
  { id: 'dome', label: 'Sensor Dome', shortLabel: 'Dome', bounds: [0.90, 0.88, 0.90], description: 'Grounded plinth crowned with optical/radar dome.' },
  { id: 'cylinder', label: 'Dial Drum', shortLabel: 'Drum', bounds: [0.88, 0.90, 0.88], description: 'Cylindrical drum gauge / rotary dial housing.' },
  { id: 'hex_prism', label: 'Hex Core', shortLabel: 'Hex', bounds: [0.90, 0.92, 0.90], description: 'Six-sided compute / Lisp function core prism.' },
  { id: 'octa_crystal', label: 'Logic Crystal', shortLabel: 'Crystal', bounds: [0.84, 0.94, 0.84], description: 'Faceted octahedron beacon mounted on a pad.' },
  { id: 'capsule_pill', label: 'Capsule Rail', shortLabel: 'Capsule', bounds: [0.92, 0.78, 0.72], description: 'Compact rounded actuator / slider / switch pill.' },
  { id: 'wedge_console', label: 'Readout Wedge', shortLabel: 'Wedge', bounds: [0.92, 0.86, 0.90], description: 'Sloped display console angled toward viewer.' },
  { id: 'stacked_plates', label: 'Data Plates', shortLabel: 'Plates', bounds: [0.92, 0.88, 0.92], description: 'Tiered memory / sequence / list plates.' },
  { id: 'torus_ring', label: 'Link Ring', shortLabel: 'Ring', bounds: [0.90, 0.88, 0.90], description: 'Network / loop / lambda ring seated on base.' },
];

export const HOLON_SHAPE_MAP: Record<HolonMorphShape, HolonShapeSpec> = HOLON_MORPH_SHAPES.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<HolonMorphShape, HolonShapeSpec>
);

export interface HolonToolboxItem {
  id: string;
  group: HolonGroup;
  subgroup: string;
  holonName: string;
  purpose: string;
  voxelBlockId: VoxelBlockId;
  morphShape: HolonMorphShape;
  accentHex: string;
  glyph: string;
  defaultValue: string;
  onChangeExpr: string;
  linkedQtClass?: QtElementClass;
  linkedPartId?: string;
  numericMin?: number;
  numericMax?: number;
  unit?: string;
}

const QT_ACCENT_HEX: Record<QtAccentColor, string> = {
  sky: '#0EA5E9',
  emerald: '#10B981',
  violet: '#8B5CF6',
  amber: '#F59E0B',
  rose: '#F43F5E',
  slate: '#64748B',
};

const HW_SHAPE_BY_KIND: Record<CqnlHardwareKind, HolonMorphShape> = {
  sensor: 'dome',
  display: 'wedge_console',
  actuator: 'capsule_pill',
  audio: 'cylinder',
  ic: 'hex_prism',
  board: 'stacked_plates',
  network: 'torus_ring',
};

const HW_GLYPH_BY_KIND: Record<CqnlHardwareKind, string> = {
  sensor: 'SNS',
  display: 'DSP',
  actuator: 'ACT',
  audio: 'AUD',
  ic: 'IC',
  board: 'BRD',
  network: 'NET',
};

const HW_COLOR_OVERRIDE: Record<CqnlHardwareKind, string> = {
  sensor: '#06B6D4',
  display: '#38BDF8',
  actuator: '#F97316',
  audio: '#EAB308',
  ic: '#6366F1',
  board: '#64748B',
  network: '#A855F7',
};

const HARDWARE_QT_CLASSES = new Set<string>(CQNL_NATIVE_BINDINGS.map((b) => b.qtClass));

function buildSensorToolboxItems(): HolonToolboxItem[] {
  return CQNL_NATIVE_BINDINGS.map((b) => {
    const isStoreLike = b.hwKind === 'board' || b.partId.includes('7seg') || b.partId.includes('eeprom');
    const voxelBlockId: VoxelBlockId = isStoreLike
      ? 5
      : b.hwKind === 'ic'
        ? 4
        : 2;
    const baseNum = Number.parseFloat(String(b.defaultValue).split(',')[0]);
    const numericInit = Number.isFinite(baseNum) ? Math.round(baseNum) : 0;
    const onChangeExpr = `(begin (define v val) (if (< v ${b.minValue}) ${b.minValue} (if (> v ${b.maxValue}) ${b.maxValue} v)))`;
    const color =
      b.hwKind === 'sensor' && b.defaultColor !== 'sky'
        ? QT_ACCENT_HEX[b.defaultColor]
        : HW_COLOR_OVERRIDE[b.hwKind];

    return {
      id: `sensor:${b.partId}`,
      group: 'sensor',
      subgroup: b.hwKind,
      holonName: b.defaultLabel || b.name.split(' ')[0],
      purpose: b.description.length > 64 ? `${b.description.slice(0, 61)}…` : b.description,
      voxelBlockId,
      morphShape: HW_SHAPE_BY_KIND[b.hwKind],
      accentHex: color,
      glyph: HW_GLYPH_BY_KIND[b.hwKind],
      defaultValue: b.defaultValue || String(numericInit),
      onChangeExpr,
      linkedQtClass: b.qtClass,
      linkedPartId: b.partId,
      numericMin: b.minValue,
      numericMax: b.maxValue,
      unit: b.unit,
    };
  });
}

function shapeForQtClass(qtClass: QtElementClass, category: string): HolonMorphShape {
  if (qtClass === 'QDial' || qtClass === 'QSpinBox' || qtClass === 'QDoubleSpinBox') return 'cylinder';
  if (qtClass === 'QSlider' || qtClass === 'QPushButton' || qtClass === 'QToolButton' || qtClass === 'QCheckBox' || qtClass === 'QRadioButton') {
    return 'capsule_pill';
  }
  if (qtClass === 'QLCDNumber' || qtClass === 'QLineEdit' || qtClass === 'QPixmap' || qtClass === 'QTextEdit') {
    return 'wedge_console';
  }
  if (qtClass === 'QTableWidget' || qtClass === 'QListWidget' || qtClass === 'QStackedWidget' || qtClass === 'QTabWidget') {
    return 'stacked_plates';
  }
  if (category === 'container') return 'cube';
  return 'cube';
}

function buildUiToolboxItems(): HolonToolboxItem[] {
  return QT_ELEMENT_CATALOG.filter((item) => !HARDWARE_QT_CLASSES.has(item.qtClass)).map((item) => {
    const isInput = item.category === 'input';
    const isDisplay = item.category === 'display';
    const onChangeExpr = isInput
      ? '(begin (define v val) (emit v))'
      : isDisplay
        ? '(begin (define disp val) disp)'
        : '(emit val)';
    return {
      id: `ui:${item.qtClass}`,
      group: 'ui',
      subgroup: item.category,
      holonName: item.shortLabel,
      purpose: item.description,
      voxelBlockId: item.category === 'container' ? 1 : 2,
      morphShape: shapeForQtClass(item.qtClass, item.category),
      accentHex: QT_ACCENT_HEX[item.defaultColor] ?? '#0EA5E9',
      glyph: item.category === 'input' ? 'IN' : item.category === 'display' ? 'UI' : item.category === 'container' ? 'BOX' : 'CHR',
      defaultValue: item.defaultValue || (isInput ? '50' : item.defaultLabel),
      onChangeExpr,
      linkedQtClass: item.qtClass,
    };
  });
}

const LISP_STD_ITEMS: ReadonlyArray<HolonToolboxItem> = [
  {
    id: 'lisp:define',
    group: 'lisp',
    subgroup: 'binding',
    holonName: '(define)',
    purpose: 'Bind a named value or function inside holon scope.',
    voxelBlockId: 3,
    morphShape: 'hex_prism',
    accentHex: '#D97706',
    glyph: 'DEF',
    defaultValue: '42',
    onChangeExpr: '(begin (define self_val val) self_val)',
  },
  {
    id: 'lisp:lambda',
    group: 'lisp',
    subgroup: 'binding',
    holonName: '(lambda)',
    purpose: 'Create a first-class closure transforming input values.',
    voxelBlockId: 3,
    morphShape: 'torus_ring',
    accentHex: '#B45309',
    glyph: 'λ',
    defaultValue: '21',
    onChangeExpr: '(let ((f (lambda (x) (* x 2)))) (f val))',
  },
  {
    id: 'lisp:let',
    group: 'lisp',
    subgroup: 'binding',
    holonName: '(let)',
    purpose: 'Evaluate local temporary bindings in a fresh frame.',
    voxelBlockId: 3,
    morphShape: 'stacked_plates',
    accentHex: '#CA8A04',
    glyph: 'LET',
    defaultValue: '10',
    onChangeExpr: '(let ((a val) (b 5)) (+ a b))',
  },
  {
    id: 'lisp:if',
    group: 'lisp',
    subgroup: 'control',
    holonName: '(if)',
    purpose: 'Branch conditionally between true and false expressions.',
    voxelBlockId: 3,
    morphShape: 'octa_crystal',
    accentHex: '#EA580C',
    glyph: 'IF',
    defaultValue: '1',
    onChangeExpr: '(if (> val 0) val 0)',
  },
  {
    id: 'lisp:cond',
    group: 'lisp',
    subgroup: 'control',
    holonName: '(cond)',
    purpose: 'Multi-way guard ladder selecting the first matching clause.',
    voxelBlockId: 3,
    morphShape: 'octa_crystal',
    accentHex: '#DC2626',
    glyph: 'CND',
    defaultValue: '25',
    onChangeExpr: '(cond ((< val 10) 1) ((< val 50) 2) (else 3))',
  },
  {
    id: 'lisp:begin',
    group: 'lisp',
    subgroup: 'control',
    holonName: '(begin)',
    purpose: 'Sequence multiple forms and return the final value.',
    voxelBlockId: 3,
    morphShape: 'stacked_plates',
    accentHex: '#C2410C',
    glyph: 'SEQ',
    defaultValue: '7',
    onChangeExpr: '(begin (define t (+ val 1)) (+ t 2))',
  },
  {
    id: 'lisp:add',
    group: 'lisp',
    subgroup: 'math',
    holonName: '(+ a b)',
    purpose: 'Sum numeric signals into an accumulated result.',
    voxelBlockId: 4,
    morphShape: 'hex_prism',
    accentHex: '#4F46E5',
    glyph: '+',
    defaultValue: '12',
    onChangeExpr: '(+ val 10)',
  },
  {
    id: 'lisp:sub',
    group: 'lisp',
    subgroup: 'math',
    holonName: '(- a b)',
    purpose: 'Compute difference or delta from baseline.',
    voxelBlockId: 4,
    morphShape: 'hex_prism',
    accentHex: '#4338CA',
    glyph: '−',
    defaultValue: '15',
    onChangeExpr: '(- val 3)',
  },
  {
    id: 'lisp:mul',
    group: 'lisp',
    subgroup: 'math',
    holonName: '(* a b)',
    purpose: 'Scale input reading by gain factor.',
    voxelBlockId: 4,
    morphShape: 'hex_prism',
    accentHex: '#6366F1',
    glyph: '×',
    defaultValue: '6',
    onChangeExpr: '(* val 7)',
  },
  {
    id: 'lisp:div',
    group: 'lisp',
    subgroup: 'math',
    holonName: '(/ a b)',
    purpose: 'Divide input safely for normalization or averaging.',
    voxelBlockId: 4,
    morphShape: 'hex_prism',
    accentHex: '#7C3AED',
    glyph: '÷',
    defaultValue: '100',
    onChangeExpr: '(/ val 4)',
  },
  {
    id: 'lisp:mod',
    group: 'lisp',
    subgroup: 'math',
    holonName: '(mod a b)',
    purpose: 'Wrap cyclic counters or angles within modulus.',
    voxelBlockId: 4,
    morphShape: 'cylinder',
    accentHex: '#6D28D9',
    glyph: '%',
    defaultValue: '13',
    onChangeExpr: '(mod val 8)',
  },
  {
    id: 'lisp:eq',
    group: 'lisp',
    subgroup: 'compare',
    holonName: '(= a b)',
    purpose: 'Test exact numeric equality for guards and seals.',
    voxelBlockId: 6,
    morphShape: 'octa_crystal',
    accentHex: '#059669',
    glyph: '=',
    defaultValue: '42',
    onChangeExpr: '(if (= val 42) 1 0)',
  },
  {
    id: 'lisp:lt',
    group: 'lisp',
    subgroup: 'compare',
    holonName: '(< a b)',
    purpose: 'Check whether value falls below a safe threshold.',
    voxelBlockId: 6,
    morphShape: 'octa_crystal',
    accentHex: '#10B981',
    glyph: '<',
    defaultValue: '18',
    onChangeExpr: '(if (< val 20) 1 0)',
  },
  {
    id: 'lisp:gt',
    group: 'lisp',
    subgroup: 'compare',
    holonName: '(> a b)',
    purpose: 'Detect readings exceeding a trigger threshold.',
    voxelBlockId: 6,
    morphShape: 'octa_crystal',
    accentHex: '#0D9488',
    glyph: '>',
    defaultValue: '65',
    onChangeExpr: '(if (> val 50) 1 0)',
  },
  {
    id: 'lisp:cons',
    group: 'lisp',
    subgroup: 'pair',
    holonName: '(cons a b)',
    purpose: 'Link head and tail into an immutable cons cell.',
    voxelBlockId: 5,
    morphShape: 'torus_ring',
    accentHex: '#E11D48',
    glyph: '∷',
    defaultValue: '9',
    onChangeExpr: '(car (cons val 0))',
  },
  {
    id: 'lisp:car',
    group: 'lisp',
    subgroup: 'pair',
    holonName: '(car p)',
    purpose: 'Extract the head element from a cons pair.',
    voxelBlockId: 5,
    morphShape: 'capsule_pill',
    accentHex: '#BE123C',
    glyph: 'CAR',
    defaultValue: '14',
    onChangeExpr: '(car (cons val 99))',
  },
  {
    id: 'lisp:cdr',
    group: 'lisp',
    subgroup: 'pair',
    holonName: '(cdr p)',
    purpose: 'Extract the tail continuation from a cons pair.',
    voxelBlockId: 5,
    morphShape: 'capsule_pill',
    accentHex: '#9F1239',
    glyph: 'CDR',
    defaultValue: '28',
    onChangeExpr: '(cdr (cons 0 val))',
  },
  {
    id: 'lisp:list',
    group: 'lisp',
    subgroup: 'pair',
    holonName: '(list …)',
    purpose: 'Pack ordered elements into a linked Lisp list.',
    voxelBlockId: 5,
    morphShape: 'stacked_plates',
    accentHex: '#DB2777',
    glyph: 'LST',
    defaultValue: '3',
    onChangeExpr: '(car (list val 1 2))',
  },
  {
    id: 'lisp:nullp',
    group: 'lisp',
    subgroup: 'pair',
    holonName: '(null? x)',
    purpose: 'Check whether expression resolves to empty ().',
    voxelBlockId: 3,
    morphShape: 'dome',
    accentHex: '#0F766E',
    glyph: '()?',
    defaultValue: '0',
    onChangeExpr: '(if (null? ()) 1 val)',
  },
  {
    id: 'lisp:and',
    group: 'lisp',
    subgroup: 'control',
    holonName: '(and a b)',
    purpose: 'Short-circuit logical conjunction across signals.',
    voxelBlockId: 6,
    morphShape: 'octa_crystal',
    accentHex: '#14B8A6',
    glyph: '∧',
    defaultValue: '1',
    onChangeExpr: '(if (and val (> val 0)) 1 0)',
  },
  {
    id: 'lisp:emit',
    group: 'lisp',
    subgroup: 'io',
    holonName: '(emit x)',
    purpose: 'Publish evaluated holon output to UI & /dev/fb1.',
    voxelBlockId: 3,
    morphShape: 'wedge_console',
    accentHex: '#0284C7',
    glyph: 'OUT',
    defaultValue: '42',
    onChangeExpr: '(begin (emit val) val)',
  },
];

let cachedCatalog: HolonToolboxItem[] | null = null;

export function getHolonToolboxCatalog(): ReadonlyArray<HolonToolboxItem> {
  if (!cachedCatalog) {
    cachedCatalog = [
      ...buildSensorToolboxItems(),
      ...buildUiToolboxItems(),
      ...LISP_STD_ITEMS,
    ];
  }
  return cachedCatalog;
}

export function getHolonToolboxItemById(id: string): HolonToolboxItem | undefined {
  return getHolonToolboxCatalog().find((item) => item.id === id);
}

export function filterHolonToolbox(
  group: HolonGroup | 'all',
  query = ''
): HolonToolboxItem[] {
  const q = query.trim().toLowerCase();
  return getHolonToolboxCatalog().filter((item) => {
    if (group !== 'all' && item.group !== group) return false;
    if (!q) return true;
    return (
      item.holonName.toLowerCase().includes(q) ||
      item.purpose.toLowerCase().includes(q) ||
      item.subgroup.toLowerCase().includes(q) ||
      item.group.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  });
}

function parseNumericForVm(raw: string): number {
  const first = raw.split(',')[0]?.trim() ?? '';
  if (first === 'true' || first === '#t') return 1;
  if (first === 'false' || first === '#f') return 0;
  const n = Number.parseFloat(first);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/**
 * Deterministic 16-bit hex visual signature distinguishing each holon from
 * surrounding holons based on identity, group, purpose, morph, and live value.
 */
export function computeHolonSignature(
  holonName: string,
  group: HolonGroup,
  morphShape: HolonMorphShape,
  value: string
): string {
  const hash = fnv1a64Hex(`HOLON|${group}|${holonName}|${morphShape}|${value}`);
  return `0x${hash.slice(-4).toUpperCase()}`;
}

function runOnChangeLisp(onChangeExpr: string, rawValue: string): {
  output: string;
  error: string | null;
  clamped: boolean;
} {
  const numericVal = parseNumericForVm(rawValue);
  const src = `(define val ${numericVal})\n(define _holon_res ${onChangeExpr.trim() || 'val'})\n(emit _holon_res)`;
  const compiled = compileLispToAsm(src);
  if (compiled.errors.length > 0) {
    return { output: rawValue, error: compiled.errors[0].message, clamped: false };
  }
  const prog = assemble(compiled.asm, compiled.lineMap);
  if (prog.errors.length > 0) {
    return { output: rawValue, error: prog.errors[0].message, clamped: false };
  }
  const vm = runVM(createInitialVMState(), prog, 1500);
  if (vm.error) {
    return { output: rawValue, error: vm.error.message, clamped: false };
  }
  const evalVal = vm.globals._holon_res;
  const formatted = evalVal
    ? formatValue(evalVal, vm.heap)
    : vm.output[vm.output.length - 1] ?? rawValue;
  const outClean = formatted.replace(/^"|"$/g, '');
  const outNum = Number.parseFloat(outClean);
  const clamped = Number.isFinite(outNum) && Math.round(outNum) !== numericVal && onChangeExpr.includes('if');
  return { output: outClean, error: null, clamped };
}

/**
 * Create a placed holon's initial metadata + evaluated `self.state` when dropped
 * from the Toolbox Drawer onto voxel `(t, x, y, z)`.
 */
export function createHolonBlockMeta(
  item: HolonToolboxItem,
  coordTag: string,
  overrides?: Partial<Pick<HolonBlockMeta, 'linkedWidgetId' | 'linkedHandlerId' | 'morphShape'>>
): HolonBlockMeta {
  const morphShape = overrides?.morphShape ?? item.morphShape;
  const evalRes = runOnChangeLisp(item.onChangeExpr, item.defaultValue);
  const sig = computeHolonSignature(`${item.holonName}@${coordTag}`, item.group, morphShape, evalRes.output);
  const unitSuffix = item.unit && !evalRes.output.includes(item.unit) ? ` ${item.unit}` : '';
  const selfState: HolonSelfState = {
    holonName: item.holonName,
    purpose: item.purpose,
    group: item.group,
    value: item.defaultValue,
    prevValue: item.defaultValue,
    signature: sig,
    status: evalRes.error ? 'ALERT' : evalRes.clamped ? 'CLAMPED' : 'NOMINAL',
    accentHex: item.accentHex,
    morphShape,
    onChangeCount: 1,
    lastOutput: evalRes.error ? `ERR:${evalRes.error.slice(0, 14)}` : `${evalRes.output}${unitSuffix}`,
    summary: `${item.holonName} = ${evalRes.output}${unitSuffix} (${item.group})`,
    updatedAtIso: new Date().toISOString(),
  };

  return {
    toolboxId: item.id,
    group: item.group,
    holonName: item.holonName,
    purpose: item.purpose,
    accentHex: item.accentHex,
    morphShape,
    onChangeExpr: item.onChangeExpr,
    linkedQtClass: item.linkedQtClass,
    linkedPartId: item.linkedPartId,
    linkedWidgetId: overrides?.linkedWidgetId,
    linkedHandlerId: overrides?.linkedHandlerId,
    selfState,
  };
}

/**
 * Execute the holon's `onChange` handler for a new value (and optional shape
 * morph or edited Lisp expression), returning a brand-new `HolonBlockMeta` with
 * refreshed `self.state`.
 */
export function evaluateHolonOnChange(
  meta: HolonBlockMeta,
  newValue: string,
  options?: { morphShape?: HolonMorphShape; onChangeExpr?: string; coordTag?: string }
): HolonBlockMeta {
  const morphShape = options?.morphShape ?? meta.morphShape;
  const onChangeExpr = options?.onChangeExpr ?? meta.onChangeExpr;
  const prevValue = meta.selfState.value;
  const evalRes = runOnChangeLisp(onChangeExpr, newValue);
  const item = getHolonToolboxItemById(meta.toolboxId);
  const unitSuffix = item?.unit && !evalRes.output.includes(item.unit) ? ` ${item.unit}` : '';
  const signature = computeHolonSignature(
    `${meta.holonName}@${options?.coordTag ?? ''}`,
    meta.group,
    morphShape,
    evalRes.output
  );
  const valueChanged = newValue !== prevValue || morphShape !== meta.morphShape;
  const status: HolonSelfState['status'] = evalRes.error
    ? 'ALERT'
    : evalRes.clamped
      ? 'CLAMPED'
      : valueChanged
        ? 'CHANGED'
        : 'NOMINAL';

  return {
    ...meta,
    morphShape,
    onChangeExpr,
    selfState: {
      holonName: meta.holonName,
      purpose: meta.purpose,
      group: meta.group,
      value: newValue,
      prevValue,
      signature,
      status,
      accentHex: meta.accentHex,
      morphShape,
      onChangeCount: meta.selfState.onChangeCount + 1,
      lastOutput: evalRes.error ? `ERR:${evalRes.error.slice(0, 14)}` : `${evalRes.output}${unitSuffix}`,
      summary: `${meta.holonName} = ${evalRes.output}${unitSuffix} (${status})`,
      updatedAtIso: new Date().toISOString(),
    },
  };
}

/**
 * Generates a real runnable `QtLispHandler` (`event: 'onChange'`) linked to a
 * placed holon so the IDE's live FSM and C++17 dispatch bundle stay synchronized.
 */
export function buildHolonOnChangeHandler(
  meta: HolonBlockMeta,
  coordTag: string,
  targetWidgetId?: string
): QtLispHandler {
  const safeCoord = coordTag.replace(/[^0-9A-Za-z_]/g, '_');
  const handlerId = `h_onchg_${safeCoord}`;
  const cleanWidget = targetWidgetId || meta.linkedWidgetId || 'system';
  return {
    id: handlerId,
    widgetId: cleanWidget,
    event: 'onChange',
    label: `${meta.holonName}.onChange → self.state`,
    fromState: 'IDLE',
    targetState: meta.group === 'sensor' ? 'SENSED' : meta.group === 'ui' ? 'SYNCED' : 'COMPUTED',
    guardExpr: '',
    blocks: [
      {
        id: `b_v_${safeCoord}`,
        kind: 'define_var',
        name: 'val',
        value: String(parseNumericForVm(meta.selfState.value)),
      },
      {
        id: `b_l_${safeCoord}`,
        kind: 'raw_lisp',
        rawExpr: `(define self_state ${meta.onChangeExpr})`,
      },
      ...(cleanWidget !== 'system'
        ? [{ id: `b_u_${safeCoord}`, kind: 'set_widget' as const, targetWidgetId: cleanWidget, value: 'self_state' }]
        : []),
      {
        id: `b_e_${safeCoord}`,
        kind: 'emit',
        value: 'self_state',
      },
    ],
  };
}

/**
 * Validate that every morph shape stays strictly within the 1x1x1 voxel block
 * bounding volume (`<= HOLON_BLOCK_MAX_EXTENT` on X, Y, and Z).
 */
export function validateMorphBounds(shape: HolonMorphShape): boolean {
  const spec = HOLON_SHAPE_MAP[shape];
  if (!spec) return false;
  return spec.bounds.every((dim) => dim > 0 && dim <= HOLON_BLOCK_MAX_EXTENT && dim <= 1.0);
}
