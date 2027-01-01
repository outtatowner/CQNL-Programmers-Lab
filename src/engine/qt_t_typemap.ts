/**
 * Qt<T> as primitive typemap → 6NF → Quadbit
 *
 *   T is a first-class CQNL type parameter.
 *   Qt<T> is the surface morphism: UI widget class  ↦  T
 *   6NF carries T as (value, valueType) under temporal identity.
 *   Quadbit folds T into the 2-bit lattice {00,01,10,11}.
 *
 * Chain:
 *   Qt<T>  →  nf6(T)  →  quadbit(T)  →  5D→1D Morton cell
 *
 * self := student still owns seals; T is the typed carrier of value.
 */

import type { Datastore6nfValueType } from './datastore_6nf';
import type { QtElementClass } from './qt_wysiwyg';
import {
  QUADBIT_MESH_TAUT,
  QUADBIT_MINUS_U,
  QUADBIT_PLUS_T,
  QUADBIT_ZERO_F,
  type QuadbitVal,
} from './hwa_cons';

// ---------------------------------------------------------------------------
// Primitive T
// ---------------------------------------------------------------------------

/** Closed set of primitive T for CQNL surface + store + lattice. */
export type CqnlPrimitiveT =
  | 'nil' // ()
  | 'bool'
  | 'int'
  | 'q16'
  | 'text'
  | 'event' // button / discrete edge
  | 'ratio' // continuous 0..1 from pot/slider
  | 'enum'; // discrete multi-state (combo, radio)

export const CQNL_PRIMITIVE_T: ReadonlyArray<CqnlPrimitiveT> = [
  'nil',
  'bool',
  'int',
  'q16',
  'text',
  'event',
  'ratio',
  'enum',
] as const;

export interface TypeWitness<T extends CqnlPrimitiveT = CqnlPrimitiveT> {
  /** Type parameter T */
  t: T;
  /** Human-readable form */
  label: string;
  /** 6NF valueType projection (nil/event/ratio/enum map into store types) */
  nf6: Datastore6nfValueType | 'nil';
  /** Default quadbit when value is "empty / zero / false" */
  qbZero: QuadbitVal;
  /** Default quadbit when value is "present / true / non-zero" */
  qbOne: QuadbitVal;
  /** Lisp emit form template */
  lispHint: string;
}

export const TYPE_WITNESS: Record<CqnlPrimitiveT, TypeWitness> = {
  nil: {
    t: 'nil',
    label: '()',
    nf6: 'nil',
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_ZERO_F,
    lispHint: '(emit ())',
  },
  bool: {
    t: 'bool',
    label: 'bool',
    nf6: 'bool',
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_PLUS_T,
    lispHint: '(emit 0|1)',
  },
  int: {
    t: 'int',
    label: 'int',
    nf6: 'int',
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_PLUS_T,
    lispHint: '(emit n)',
  },
  q16: {
    t: 'q16',
    label: 'q16',
    nf6: 'q16',
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_MESH_TAUT,
    lispHint: '(emit q16)',
  },
  text: {
    t: 'text',
    label: 'text',
    nf6: 'text',
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_MINUS_U,
    lispHint: '(emit "…")',
  },
  event: {
    t: 'event',
    label: 'event',
    nf6: 'int', // edge count / 0|1 in store
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_PLUS_T,
    lispHint: '(emit 1)',
  },
  ratio: {
    t: 'ratio',
    label: 'ratio',
    nf6: 'int', // often stored as 0..100 or ADC
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_MESH_TAUT,
    lispHint: '(emit r)',
  },
  enum: {
    t: 'enum',
    label: 'enum',
    nf6: 'text',
    qbZero: QUADBIT_ZERO_F,
    qbOne: QUADBIT_MINUS_U,
    lispHint: '(emit tag)',
  },
};

// ---------------------------------------------------------------------------
// Qt<T> — widget class ↦ T
// ---------------------------------------------------------------------------

/**
 * Primitive typemap: each Qt class carries exactly one T.
 * This is the start of the chain (Qt<T>).
 */
export const QT_T_MAP: Record<QtElementClass, CqnlPrimitiveT> = {
  // Classic core
  QLabel: 'text',
  QLineEdit: 'text',
  QPushButton: 'event',
  QSlider: 'ratio',
  QCheckBox: 'bool',
  QLCDNumber: 'int',
  QProgressBar: 'ratio',
  // Extended display
  QFrame: 'nil',
  QPixmap: 'text',
  // Extended input
  QToolButton: 'event',
  QRadioButton: 'bool',
  QDial: 'ratio',
  QSpinBox: 'int',
  QDoubleSpinBox: 'q16',
  QComboBox: 'enum',
  QTextEdit: 'text',
  QDateTimeEdit: 'text',
  // Containers — structure, not value
  QGroupBox: 'nil',
  QTabWidget: 'enum',
  QScrollArea: 'nil',
  QSplitter: 'nil',
  QStackedWidget: 'enum',
  QListWidget: 'enum',
  QTableWidget: 'text',
  QVBoxLayout: 'nil',
  QHBoxLayout: 'nil',
  QGridLayout: 'nil',
  // Chrome
  QStatusBar: 'text',
  QMenuBar: 'nil',
  QToolBar: 'nil',
  QDialog: 'nil',
  QMessageBox: 'text',
  // Hardware
  QUltrasonicSensor: 'int',
  QThermistorSensor: 'int',
  QPhotoresistorSensor: 'int',
  QJoystickInput: 'int',
  QPotentiometerDial: 'ratio',
  QHardwareButton: 'event',
  QLcd1602Display: 'text',
  QSevenSegDisplay: 'int',
  QLedBarGraph: 'ratio',
  QRgbLedIndicator: 'int',
  QStatusLed: 'bool',
  QSpiTftDisplay: 'nil',
  QOled128x64Display: 'text',
  QServoGauge: 'ratio',
  QDcMotorDrive: 'ratio',
  QBuzzerOutput: 'event',
  QShiftReg74hc595: 'int',
  QCameraModule: 'nil',
  // Networking
  QWiFiClient: 'bool',
  QHttpRequest: 'text',
  QWebSocket: 'text',
  QMqttClient: 'text',
  QBleGatt: 'text',
  QMeshPeer: 'bool',
  // Extended ESP32 Ecosystem
  QDhtSensor: 'text',
  QEnvI2cSensor: 'text',
  QAirQualitySensor: 'int',
  QGasAnalogSensor: 'int',
  QSoilMoistureSensor: 'ratio',
  QImuSensor: 'text',
  QTofRangeSensor: 'int',
  QPresenceSensor: 'bool',
  QRotaryEncoder: 'int',
  QTouchPadSensor: 'event',
  QHallSensor: 'int',
  QGpsGnssSensor: 'text',
  QLuxI2cSensor: 'int',
  QColorSensor: 'text',
  QPowerMonitor: 'text',
  QAdc16Sensor: 'int',
  QLoadCellSensor: 'int',
  QEPaperDisplay: 'text',
  QNeoPixelMatrix: 'text',
  QMax7219Matrix: 'int',
  QTm1637Display: 'text',
  QTouchController: 'text',
  // Extended Qt-Compatible Inputs (15)
  QCommandLinkButton: 'event',
  QDialogButtonBox: 'enum',
  QButtonGroup: 'enum',
  QToggleSwitch: 'bool',
  QPlainTextEdit: 'text',
  QFontComboBox: 'enum',
  QKeySequenceEdit: 'text',
  QScrollBar: 'ratio',
  QTimeEdit: 'text',
  QDateEdit: 'text',
  QCalendarWidget: 'text',
  QColorPicker: 'int',
  QInputDialog: 'text',
  QFileDialog: 'text',
  QTouchArea: 'int',
  // Extended Qt-Compatible Displays, Chrome, Views & Layouts (16)
  QTextBrowser: 'text',
  QGraphicsView: 'nil',
  QChartView: 'q16',
  QSparkline: 'q16',
  QFramebufferView: 'nil',
  QSplashScreen: 'text',
  QProgressDialog: 'ratio',
  QToolTip: 'text',
  QTreeWidget: 'enum',
  QColumnView: 'enum',
  QHeaderView: 'text',
  QToolBox: 'enum',
  QDockWidget: 'nil',
  QMdiArea: 'nil',
  QFormLayout: 'nil',
  QSpacerItem: 'nil',
};

export function qtClassToT(qtClass: QtElementClass): CqnlPrimitiveT {
  return QT_T_MAP[qtClass] ?? 'nil';
}

export function qtClassWitness(qtClass: QtElementClass): TypeWitness {
  return TYPE_WITNESS[qtClassToT(qtClass)];
}

// ---------------------------------------------------------------------------
// T → 6NF
// ---------------------------------------------------------------------------

export interface Nf6TypeProjection {
  t: CqnlPrimitiveT;
  valueType: Datastore6nfValueType | null; // null = do not store (nil)
  /** Suggested attr name suffix for this T */
  attrHint: string;
}

export function tToNf6(t: CqnlPrimitiveT): Nf6TypeProjection {
  const w = TYPE_WITNESS[t];
  if (w.nf6 === 'nil') {
    return { t, valueType: null, attrHint: 'unit' };
  }
  return {
    t,
    valueType: w.nf6,
    attrHint:
      t === 'event' ? 'edge' : t === 'ratio' ? 'level' : t === 'enum' ? 'tag' : t,
  };
}

/**
 * Project a live widget value string into a 6NF-storable pair.
 * Returns null for pure nil/container types.
 */
export function projectWidgetValueToNf6(
  qtClass: QtElementClass,
  rawValue: string
): { valueType: Datastore6nfValueType; value: string; t: CqnlPrimitiveT } | null {
  const t = qtClassToT(qtClass);
  const proj = tToNf6(t);
  if (!proj.valueType) return null;

  let value = rawValue;
  switch (t) {
    case 'bool':
      value = /^(1|true|on|yes)$/i.test(rawValue.trim()) ? 'true' : 'false';
      break;
    case 'event':
      value = rawValue.trim() === '' ? '1' : rawValue;
      break;
    case 'ratio': {
      const n = Number(rawValue);
      value = Number.isFinite(n) ? String(Math.round(n)) : '0';
      break;
    }
    case 'int': {
      const n = Number(rawValue);
      value = Number.isFinite(n) ? String(Math.trunc(n)) : '0';
      break;
    }
    case 'q16':
      // leave hex or decimal as text-form of q16
      value = rawValue.trim() || '0';
      break;
    default:
      value = rawValue;
  }

  return { valueType: proj.valueType, value, t };
}

// ---------------------------------------------------------------------------
// T → Quadbit
// ---------------------------------------------------------------------------

/**
 * Map a typed value into one quadbit for lattice write.
 * Continuous ratio/int use thresholds; bool/event are crisp.
 */
export function tValueToQuadbit(
  t: CqnlPrimitiveT,
  rawValue: string
): QuadbitVal {
  const w = TYPE_WITNESS[t];
  switch (t) {
    case 'nil':
      return QUADBIT_ZERO_F;
    case 'bool':
    case 'event':
      return /^(1|true|on|yes)$/i.test(rawValue.trim()) ? w.qbOne : w.qbZero;
    case 'ratio':
    case 'int':
    case 'q16': {
      const n = Number(String(rawValue).replace(/^0x/i, ''));
      if (!Number.isFinite(n) || n === 0) return QUADBIT_ZERO_F;
      if (t === 'ratio' && n >= 75) return QUADBIT_MESH_TAUT;
      if (t === 'ratio' && n >= 25) return QUADBIT_PLUS_T;
      if (n < 0) return QUADBIT_MINUS_U;
      return QUADBIT_PLUS_T;
    }
    case 'text':
    case 'enum':
      return rawValue.trim() === '' ? QUADBIT_ZERO_F : QUADBIT_MINUS_U;
    default:
      return QUADBIT_ZERO_F;
  }
}

/**
 * Full chain from a Qt widget instance → nf6 projection → quadbit cell value.
 */
export function qtWidgetTypeChain(
  qtClass: QtElementClass,
  rawValue: string
): {
  t: CqnlPrimitiveT;
  witness: TypeWitness;
  nf6: ReturnType<typeof projectWidgetValueToNf6>;
  quadbit: QuadbitVal;
} {
  const t = qtClassToT(qtClass);
  return {
    t,
    witness: TYPE_WITNESS[t],
    nf6: projectWidgetValueToNf6(qtClass, rawValue),
    quadbit: tValueToQuadbit(t, rawValue),
  };
}

// ---------------------------------------------------------------------------
// Dial TTT example: QDial is ratio → cell index uses int projection
// ---------------------------------------------------------------------------

/** Map ratio (0..N) style ADC/dial into discrete int cell for games. */
export function ratioToEnumIndex(rawValue: string, modulus: number): number {
  const n = Number(rawValue);
  if (!Number.isFinite(n) || modulus <= 0) return 0;
  const i = Math.trunc(n) % modulus;
  return i < 0 ? i + modulus : i;
}

/** Lisp witness for the typemap spine. */
export const QT_T_TYPEMAP_LISP = `; Qt<T> → nf6 → quadbit
(define T int)
(define Qt<T> QLCDNumber)
(emit T)
; self := student still seals; T only types the carrier
(define self student)
(emit self)
`;


// Re-export end-to-end spine (Lisp emit + ASM PRINT kinds)
export {
  makeTypedPrint,
  parsePrintKindTag,
  parseEmitHead,
  compileTypedEmitToAsm,
  compileEmitSpineLisp,
  projectSpine,
  lowerWidgetsToEmitSpine,
  SPINE_EQUATION_LISP,
  type AsmPrintKind,
  type TypedPrintOp,
  type EmitTagForm,
  type SpineProjection,
} from './emit_t_spine';
