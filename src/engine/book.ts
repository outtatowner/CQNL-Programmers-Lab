/**
 * Unified Companion Book: (. asm (.lisp ()))
 *
 * Collates the Foundations Textbook (`textbook.ts`) and Calculator Hardware
 * Textbook (`calc_textbook.ts`) with five new chapters covering every subsystem
 * built into the stand-alone ESP32-S3 IDE:
 *   Part I   — Foundations: () → (. asm (.lisp ())) → Q16.16 → ASP/C/C++
 *   Part II  — Surface & Projection: Qt<T>, 5D→1D→quadbit||(), 5D Tensor, self[]
 *   Part III — Hardware & Persistence: CQNL Native, Virtual Handlers, 6NF, GPIO
 *   Part IV  — End-to-End Practice: Calculator, Tracing, Strip DMA, Flash ZIP
 */

import { CALC_TEXTBOOK_CHAPTERS } from './calc_textbook';
import { TEXTBOOK_CHAPTERS } from './textbook';

export type BookPartId = 'part-1' | 'part-2' | 'part-3' | 'part-4';

export type BookDiagramId =
  | 'empty-stas'
  | 'cons-spine'
  | 'q16-rails'
  | 'asp-lowering'
  | 'hwa-qt-spine'
  | 'hwa-cascade'
  | 'tensor-5d'
  | 'self-manifold'
  | 'cqnl-native'
  | 'virtual-handlers'
  | 'datastore-6nf'
  | 'calc-pinout'
  | 'calculator-loop'
  | 'calc-spi-wave'
  | 'calc-dma-ram'
  | 'calc-flash-pkg';

export type BookTargetLink =
  | { label: string; kind: 'ide'; ideTab: 'hwa' | 'tensor' | 'idea' | 'wysiwyg' | 'handlers' | 'logic' | 'debug' | 'trace' | 'kit' | 'http' | 'datastore' | 'package' | 'guide' }
  | { label: string; kind: 'lab'; lessonId: string }
  | { label: string; kind: 'workbench' }
  | { label: string; kind: 'fb0' };

export interface BookPartMeta {
  id: BookPartId;
  roman: string;
  title: string;
  subtitle: string;
  accent: string;
}

export interface BookChapterExample {
  title: string;
  mode: 'lisp' | 'asm';
  code: string;
  expectedOutput: string[];
  caption: string;
}

export interface BookChapter {
  id: string;
  partId: BookPartId;
  number: string;
  title: string;
  subtitle: string;
  readTime: string;
  formula: string;
  diagram: BookDiagramId;
  diagramCaption: string;
  sections: Array<{ heading: string; body: string }>;
  keyTakeaways: string[];
  example: BookChapterExample;
  links: BookTargetLink[];
  /** Optional legacy chapter ID preserved for reading-progress continuity. */
  legacyIds?: string[];
  /** Optional linked ESP32-S3 IDE Teaching Guide lab ID. */
  guideLabId?: string;
}

export const BOOK_PARTS: ReadonlyArray<BookPartMeta> = [
  {
    id: 'part-1',
    roman: 'I',
    title: 'Foundations',
    subtitle: 'From empty () stasis to (. asm (.lisp ())), Q16.16, and C ABI.',
    accent: 'sky',
  },
  {
    id: 'part-2',
    roman: 'II',
    title: 'Projection & Trace',
    subtitle: 'Qt<T> interposition, 5D→quadbit||(), 5D Tensor, and self&&self[].',
    accent: 'violet',
  },
  {
    id: 'part-3',
    roman: 'III',
    title: 'Hardware & 6NF',
    subtitle: '56 Qt<T> widgets, 33 CQNL drivers, virtual handlers, 6NF & GPIO.',
    accent: 'emerald',
  },
  {
    id: 'part-4',
    roman: 'IV',
    title: 'Build & Flash',
    subtitle: 'Calculator vertical slice, SPI tracing, DMA budgets, PlatformIO ZIP.',
    accent: 'amber',
  },
];

function fromTextbook(idx: number) {
  return TEXTBOOK_CHAPTERS[idx];
}

function fromCalc(idx: number) {
  return CALC_TEXTBOOK_CHAPTERS[idx];
}

const t0 = fromTextbook(0);
const t1 = fromTextbook(1);
const t2 = fromTextbook(2);
const t3 = fromTextbook(3);
const t4 = fromTextbook(4);
const t5 = fromTextbook(5);
const t6 = fromTextbook(6);

const c4 = fromCalc(4);
const c5 = fromCalc(5);
const c6 = fromCalc(6);
const c7 = fromCalc(7);

export const BOOK_CHAPTERS: ReadonlyArray<BookChapter> = [
  // ── PART I: Foundations ────────────────────────────────────────────────
  {
    id: 'book-01-empty-stas',
    partId: 'part-1',
    number: '01',
    title: t0.title,
    subtitle: t0.subtitle,
    readTime: t0.readTime,
    formula: t0.formula,
    diagram: 'empty-stas',
    diagramCaption: t0.diagramCaption,
    sections: t0.paragraphs.map((body, i) => ({
      heading: ['The Zero-Allocation Floor', 'STAS (0x00) in CQNL 1.0', 'Why Start Empty?'][i] ?? `Concept ${i + 1}`,
      body,
    })),
    keyTakeaways: t0.keyTakeaways,
    example: {
      title: t0.example.title,
      mode: t0.example.mode,
      code: t0.example.code,
      expectedOutput: t0.example.expectedOutput,
      caption: t0.example.caption,
    },
    links: [
      { label: 'Practice Lesson 01', kind: 'lab', lessonId: 'empty-unit-stas' },
      { label: 'Open Empty () in IDE', kind: 'ide', ideTab: 'hwa' },
    ],
    legacyIds: [t0.id],
    guideLabId: 'lab-01-empty-hwa',
  },
  {
    id: 'book-02-cons-spines',
    partId: 'part-1',
    number: '02',
    title: t1.title,
    subtitle: t1.subtitle,
    readTime: t1.readTime,
    formula: t1.formula,
    diagram: 'cons-spine',
    diagramCaption: t1.diagramCaption,
    sections: t1.paragraphs.map((body, i) => ({
      heading: ['Dotted Pairs (. a b)', 'Inside-Out Allocation', 'Code = Data = UI'][i] ?? `Concept ${i + 1}`,
      body,
    })),
    keyTakeaways: t1.keyTakeaways,
    example: {
      title: t1.example.title,
      mode: t1.example.mode,
      code: t1.example.code,
      expectedOutput: t1.example.expectedOutput,
      caption: t1.example.caption,
    },
    links: [
      { label: 'Practice Lesson 02', kind: 'lab', lessonId: 'compose-bridge' },
      { label: 'Inspect in Workbench', kind: 'workbench' },
    ],
    legacyIds: [t1.id],
  },
  {
    id: 'book-03-asm-q16',
    partId: 'part-1',
    number: '03',
    title: t2.title,
    subtitle: t2.subtitle,
    readTime: t2.readTime,
    formula: t2.formula,
    diagram: 'q16-rails',
    diagramCaption: t2.diagramCaption,
    sections: t2.paragraphs.map((body, i) => ({
      heading: ['The Register Machine', 'Q16.16 Fixed-Point Parity', 'BAN3 Sanctuary Rails'][i] ?? `Concept ${i + 1}`,
      body,
    })),
    keyTakeaways: t2.keyTakeaways,
    example: {
      title: t2.example.title,
      mode: t2.example.mode,
      code: t2.example.code,
      expectedOutput: t2.example.expectedOutput,
      caption: t2.example.caption,
    },
    links: [
      { label: 'Practice Lesson 03', kind: 'lab', lessonId: 'build-asm-pair' },
      { label: 'Open ASM Debugger', kind: 'ide', ideTab: 'debug' },
    ],
    legacyIds: [t2.id],
  },
  {
    id: 'book-04-asp-lowering',
    partId: 'part-1',
    number: '04',
    title: t4.title,
    subtitle: t4.subtitle,
    readTime: t4.readTime,
    formula: t4.formula,
    diagram: 'asp-lowering',
    diagramCaption: t4.diagramCaption,
    sections: t4.paragraphs.map((body, i) => ({
      heading: ['Why Four Lowering Stages?', 'Preserving Magic Constants', 'Binding Back into Lisp'][i] ?? `Concept ${i + 1}`,
      body,
    })),
    keyTakeaways: t4.keyTakeaways,
    example: {
      title: t4.example.title,
      mode: t4.example.mode,
      code: t4.example.code,
      expectedOutput: t4.example.expectedOutput,
      caption: t4.example.caption,
    },
    links: [
      { label: 'Practice Lesson 10', kind: 'lab', lessonId: 'hwa-asp-qt-fb0' },
      { label: 'Inspect fb0 & HWA', kind: 'fb0' },
    ],
    legacyIds: [t4.id],
  },

  // ── PART II: Projection & Trace ────────────────────────────────────────
  {
    id: 'book-05-hwa-qt',
    partId: 'part-2',
    number: '05',
    title: t3.title,
    subtitle: t3.subtitle,
    readTime: t3.readTime,
    formula: t3.formula,
    diagram: 'hwa-qt-spine',
    diagramCaption: t3.diagramCaption,
    sections: t3.paragraphs.map((body, i) => ({
      heading: ['Why Interpose Qt<T>?', 'Zero-Moc QtHost<T> & hwa[]', 'Mapping self[] to /dev/fb0'][i] ?? `Concept ${i + 1}`,
      body,
    })),
    keyTakeaways: t3.keyTakeaways,
    example: {
      title: t3.example.title,
      mode: t3.example.mode,
      code: t3.example.code,
      expectedOutput: t3.example.expectedOutput,
      caption: t3.example.caption,
    },
    links: [
      { label: 'Practice Lesson 09', kind: 'lab', lessonId: 'hwa-asm-qt-lisp' },
      { label: 'Open Qt<T> Designer', kind: 'ide', ideTab: 'wysiwyg' },
    ],
    legacyIds: [t3.id],
  },
  {
    id: 'book-06-hwa-cascade',
    partId: 'part-2',
    number: '06',
    title: 'HWA Edit Mode: 5D → 4D → 3D → 2D → 1D → quadbit || ()',
    subtitle: 'Editing one application simultaneously across six live projection stages.',
    readTime: '5 min',
    formula: '5D(self[256]) → 4D(6NF/FSM) → 3D(HW/GPIO) → 2D(Qt<T>) → 1D(Lisp/ASM) → quadbit||()',
    diagram: 'hwa-cascade',
    diagramCaption: 'Every edit in HWA Edit propagates coherently from 5D intent down to a 4-bit quadbit seed or ().',
    sections: [
      {
        heading: 'Six congruent lenses over one app',
        body: 'HWA Edit Mode places the entire vertical slice on one dense screen: 5D holds the app seed, board profile, and self[256] manifold; 4D manages 6NF temporal atoms and FSM state; 3D binds hardware sensors and safe GPIOs; 2D edits the Qt<T> surface; 1D compiles Lisp to ASM; and quadbit || () collapses the terminal floor to a 4-bit BAN3-checked nibble or empty unit ().',
      },
      {
        heading: 'Why quadbit || () terminates the cascade',
        body: 'A nibble (b3..b0) encodes sixteen compact seed presets without losing deterministic repeatability. Toggling back to () returns the machine to zero-allocation STAS stasis, proving the entire IDE can start empty and grow only what you explicitly bind.',
      },
      {
        heading: 'All 6 matrix vs focused split view',
        body: 'Stay in All 6 view to verify cross-stage ripples at a glance, or click any dimension chip to focus that editor alongside the live sibling cascade deck and pure-vector obsidian preview.',
      },
    ],
    keyTakeaways: [
      'One edit in any dimension recomputes downstream projections deterministically.',
      'quadbit || () unifies minimal 4-bit hardware seeds with the empty () identity.',
      'HWA Edit is the default landing workspace of the stand-alone ESP32-S3 IDE.',
    ],
    example: {
      title: 'Project the 6-stage HWA cascade spine',
      mode: 'lisp',
      code: `; Ch.06 — 6-stage projection cascade
(define cascade (. 5D (. 4D (. 3D (. 2D (. 1D ()))))))
(emit cascade)
(emit (car cascade))
(emit ())`,
      expectedOutput: ['(5D 4D 3D 2D 1D)', '5D', '()'],
      caption: 'Encodes the 5D→1D chain terminating in empty () stasis.',
    },
    links: [
      { label: 'Open HWA Edit Mode', kind: 'ide', ideTab: 'hwa' },
      { label: 'Start Lab 01', kind: 'ide', ideTab: 'guide' },
    ],
    guideLabId: 'lab-01-empty-hwa',
  },
  {
    id: 'book-07-tensor-5d',
    partId: 'part-2',
    number: '07',
    title: '5D Code-Paths Tensor & Datum vs Factum',
    subtitle: 'Tracing every fact from idea inception through Qt<T>, Lisp, ASM, 6NF, and Flash ZIP.',
    readTime: '5 min',
    formula: 'Idea → Qt<T> → Lisp/Handler → ASM → 6NF Datum/Factum → ZIP',
    diagram: 'tensor-5d',
    diagramCaption: 'Active datums remain open (validToEpoch = null); closed factums record immutable history.',
    sections: [
      {
        heading: 'Seeing whole-app flow instead of isolated widgets',
        body: 'Component-level WYSIWYG shows how one button looks, not how pressing it mutates Lisp scope, executes register ops, writes a 6NF row, and ships inside a PlatformIO package. The 5D Tensor renders the entire directed graph of those code-paths in interactive 3D space.',
      },
      {
        heading: 'Datum vs Factum provenance',
        body: 'Inside the tensor and 6NF store, a datum is a currently true fact with validToEpoch = null, while a factum is a closed historical truth whose validity window has ended. Because updates never overwrite in place, every sensor reading and UI commit remains auditable end-to-end.',
      },
      {
        heading: 'Traceable manifest export',
        body: 'When you download the Flash ZIP, docs/trace_5d.json ships right alongside src/main.cpp so your deployed firmware carries its own machine-readable inception-to-deploy lineage.',
      },
    ],
    keyTakeaways: [
      'Every node links directly back to its IDE editor stage.',
      'Datum = active open fact; Factum = closed historical fact.',
      'Even an empty () app forms a valid minimal identity spine across all 5 dimensions.',
    ],
    example: {
      title: 'Separate datum and factum records',
      mode: 'lisp',
      code: `; Ch.07 — minimal datum/factum pair
(define datum (. 'temp_c (. 22 ())))
(define factum (. 'temp_c (. 19 ())))
(emit datum)
(emit factum)`,
      expectedOutput: ['(temp_c 22)', '(temp_c 19)'],
      caption: 'Models current open datum (22) alongside closed historical factum (19).',
    },
    links: [
      { label: 'Open 5D Tensor View', kind: 'ide', ideTab: 'tensor' },
      { label: 'Inspect 6NF Store', kind: 'ide', ideTab: 'datastore' },
    ],
    guideLabId: 'lab-02-tensor-idea',
  },
  {
    id: 'book-08-self-manifold',
    partId: 'part-2',
    number: '08',
    title: t6.title,
    subtitle: t6.subtitle,
    readTime: t6.readTime,
    formula: t6.formula,
    diagram: 'self-manifold',
    diagramCaption: t6.diagramCaption,
    sections: t6.paragraphs.map((body, i) => ({
      heading: ['Deterministic self[256] Seed', 'Bounded *→self→* Wildcard Loop', 'Coupling to /dev/fb0'][i] ?? `Concept ${i + 1}`,
      body,
    })),
    keyTakeaways: t6.keyTakeaways,
    example: {
      title: t6.example.title,
      mode: t6.example.mode,
      code: t6.example.code,
      expectedOutput: t6.example.expectedOutput,
      caption: t6.example.caption,
    },
    links: [
      { label: 'Practice Wildcard Lesson', kind: 'lab', lessonId: 'wildcard-continuum-loop' },
      { label: 'Open fb0 & HWA', kind: 'fb0' },
    ],
    legacyIds: [t6.id],
  },

  // ── PART III: Hardware & 6NF ───────────────────────────────────────────
  {
    id: 'book-09-cqnl-native',
    partId: 'part-3',
    number: '09',
    title: 'WYSIWYG Qt<T> & the CQNL Native Library',
    subtitle: 'Binding 56 mocless Qt<T> elements and 33 ESP32 hardware parts safely.',
    readTime: '6 min',
    formula: 'cqnl_native.h · 56 Qt<T> · 33 HW Parts · 0 moc',
    diagram: 'cqnl-native',
    diagramCaption: 'Hardware sensors, displays, LEDs, audio, and ICs share the exact same Qt<T> canvas contract as UI controls.',
    sections: [
      {
        heading: 'Sensors and displays as first-class Qt<T> widgets',
        body: 'In the stand-alone ESP32-S3 IDE, an HC-SR04 ultrasonic module, NTC thermistor, LDR photoresistor, joystick, SG90 servo, 74HC595 shift register, or 16×2 I2C LCD is placed and inspected just like a QPushButton or QLCDNumber. Each part carries its Qt<T> class, safe default GPIOs, value bounds, Lisp symbol, and C++17 driver struct.',
      },
      {
        heading: 'Zero-moc parity in src/cqnl_native.h',
        body: 'Exporting a Flash ZIP emits src/cqnl_native.h and logic/cqnl_native.lisp directly from the widgets on your canvas. Because every struct uses plain C++17 constexpr tables and callback hooks, there is zero moc build step and zero runtime reflection overhead.',
      },
      {
        heading: 'Automatic GPIO safety validation',
        body: 'Every pin list runs through validateWidgetPins(), flagging reserved USB (19/20), internal SPI Flash (26–32), and Octal PSRAM (33–37) pins before you ever touch a jumper wire.',
      },
    ],
    keyTakeaways: [
      '56 typed Qt<T> catalog elements cover core UI, gauges, sensors, displays, audio, ICs, and networking.',
      '33 CQNL native hardware bindings map directly to ESP32 peripherals and starter kit parts.',
      'Reserved GPIO conflicts trigger immediate visual warnings before flashing.',
    ],
    example: {
      title: 'Bind NTC sensor reading to Lisp',
      mode: 'lisp',
      code: `; Ch.09 — NTC thermistor native stub
(define raw_adc 1536)
(define temp_c (+ 10 (/ raw_adc 128)))
(emit temp_c)`,
      expectedOutput: ['22'],
      caption: 'Evaluates the deterministic integer temperature conversion matching cqnl::native::sensor::NtcThermistorDriver.',
    },
    links: [
      { label: 'Open Qt<T> Designer', kind: 'ide', ideTab: 'wysiwyg' },
      { label: 'Browse Kit Parts', kind: 'ide', ideTab: 'kit' },
    ],
    guideLabId: 'lab-04-cqnl-hardware',
  },
  {
    id: 'book-10-virtual-handlers',
    partId: 'part-3',
    number: '10',
    title: 'Virtual Sensor Handlers & FSM Compilation',
    subtitle: 'Mimicking read, move, press, display, tone, shift, capture, and sync live in the browser.',
    readTime: '6 min',
    formula: 'vh_<id>_<verb> → define_var → clamp_ban3 → set_widget → db_put → emit',
    diagram: 'virtual-handlers',
    diagramCaption: 'Each hardware verb compiles to real VM bytecode, mirrors to linked UI widgets, and logs a 6NF atom.',
    sections: [
      {
        heading: 'Why virtual handlers matter before hardware arrives',
        body: 'Physical sensors require wiring, power, and stimulus. Virtual connection handlers attach deterministic interaction verbs directly to every bound hardware part: read (ultrasonic, NTC, LDR), move (servo, motor, joystick, pot), press (button, joystick SW), display (LCD, 7-seg, LEDs, TFT, OLED), tone (buzzer, speaker), shift (74HC595), capture (OV2640), and sync (microSD).',
      },
      {
        heading: 'Compiled Lisp → ASM, never mocked',
        body: 'When you click Read, Move, or Display in HWA Edit, FSM, or Sim, the IDE executes the generated QtLispHandler through compileAndTestHandler(). It runs BAN3 clamping, updates auto-linked display widgets like QLCDNumber or QProgressBar, writes a 6NF datum atom, and transitions the app state machine.',
      },
      {
        heading: 'Zero-moc C++17 dispatch table',
        body: 'src/qt_handlers.h appends namespace cqnl::virtual_hw listing every widget, partId, verb, event, linked UI target, and safe clamp rail without Q_OBJECT or signal-slot boilerplate.',
      },
    ],
    keyTakeaways: [
      'Every one of the 33 CQNL hardware bindings has a verified virtual handler profile.',
      'Repeated clicks cycle deterministically through realistic sensor readings.',
      'Generated handlers compile with zero VM errors and integrate straight into the FSM graph.',
    ],
    example: {
      title: 'Simulate a clamped ultrasonic read handler',
      mode: 'lisp',
      code: `; Ch.10 — virtual HC-SR04 echo ping handler
(define raw_hw 42)
(define safe_hw (if (< raw_hw 2) 2 (if (> raw_hw 400) 400 raw_hw)))
(emit safe_hw)
(emit 'SENSED)`,
      expectedOutput: ['42', 'SENSED'],
      caption: 'Clamps distance into [2, 400] cm and transitions the FSM to SENSED.',
    },
    links: [
      { label: 'Open FSM & Virtual Bar', kind: 'ide', ideTab: 'handlers' },
      { label: 'Test in Sim View', kind: 'ide', ideTab: 'trace' },
    ],
    guideLabId: 'lab-05-virtual-handlers',
  },
  {
    id: 'book-11-datastore-6nf',
    partId: 'part-3',
    number: '11',
    title: '6NF Temporal Datastore on Flash',
    subtitle: 'Zero-NULL atomic facts with full epoch time-travel on SPIFFS / LittleFS.',
    readTime: '5 min',
    formula: '(entityType, entityId, attr, value, valueType, validFromEpoch, validToEpoch)',
    diagram: 'datastore-6nf',
    diagramCaption: 'Updating an attribute closes the old atom (factum) and appends a new open atom (datum) at epoch e.',
    sections: [
      {
        heading: 'Why Sixth Normal Form fits tiny microcontrollers',
        body: 'Wide SQL rows waste RAM on NULL columns and overwrite history in place. In 6NF, every attribute lives in its own irreducible atomic fact row. An empty app starts with zero rows, and new tables appear automatically only when handlers or sensors commit values.',
      },
      {
        heading: 'Time-travel without destructive updates',
        body: 'When thermistor #ther_1 shifts from 19°C to 22°C, the old row is closed by setting validToEpoch = e, and a fresh row opens with validFromEpoch = e, validToEpoch = null. Students can scrub epochs to replay every sensor reading or UI setpoint change.',
      },
      {
        heading: 'Dual export: C++ header + JSON dataset',
        body: 'The Flash ZIP exports both src/datastore_6nf.h (compiled constexpr seed table) and data/dataset.6nf.json (mountable on LittleFS/SPIFFS).',
      },
    ],
    keyTakeaways: [
      'Zero NULL columns and zero silent overwrites.',
      'Open rows (validToEpoch = null) are active datums; closed rows are immutable factums.',
      'Persists seamlessly in browser localStorage and exports to ESP32-S3 Flash.',
    ],
    example: {
      title: 'Encode an atomic 6NF tuple',
      mode: 'lisp',
      code: `; Ch.11 — atomic 6NF fact row
(define atom (. 'sensor (. 'ther_1 (. 'temp_c (. 22 ())))))
(emit atom)`,
      expectedOutput: ['(sensor ther_1 temp_c 22)'],
      caption: 'Represents a single irreducible 6NF fact without NULL padding.',
    },
    links: [
      { label: 'Open 6NF Datastore', kind: 'ide', ideTab: 'datastore' },
      { label: 'Open 5D Tensor', kind: 'ide', ideTab: 'tensor' },
    ],
    guideLabId: 'lab-06-datastore-6nf',
  },
  {
    id: 'book-12-pinouts',
    partId: 'part-3',
    number: '12',
    title: c4.title,
    subtitle: c4.subtitle,
    readTime: c4.readTime,
    formula: c4.formula,
    diagram: 'calc-pinout',
    diagramCaption: 'Default ESP32-S3 FSPI pins keep USB CDC, Flash, PSRAM, and boot strapping lines untouched.',
    sections: c4.sections,
    keyTakeaways: c4.keyPoints,
    example: {
      title: c4.example.title,
      mode: c4.example.mode,
      code: c4.example.code,
      expectedOutput: c4.example.expectedOutput,
      caption: c4.example.explanation,
    },
    links: [
      { label: 'Open Sim Pinout Tracer', kind: 'ide', ideTab: 'trace' },
      { label: 'Open Teaching Guide', kind: 'ide', ideTab: 'guide' },
    ],
    legacyIds: [c4.id],
    guideLabId: 'lab-07-sim-trace',
  },

  // ── PART IV: Build & Flash ─────────────────────────────────────────────
  {
    id: 'book-13-calculator-slice',
    partId: 'part-4',
    number: '13',
    title: t5.title,
    subtitle: t5.subtitle,
    readTime: t5.readTime,
    formula: t5.formula,
    diagram: 'calculator-loop',
    diagramCaption: t5.diagramCaption,
    sections: [
      ...t5.paragraphs.map((body, i) => ({
        heading: ['Declarative Keypad Data', 'Live VM Dispatch Loop', 'Explicit /0 Safety Guard'][i] ?? `Step ${i + 1}`,
        body,
      })),
    ],
    keyTakeaways: t5.keyTakeaways,
    example: {
      title: t5.example.title,
      mode: t5.example.mode,
      code: t5.example.code,
      expectedOutput: t5.example.expectedOutput,
      caption: t5.example.caption,
    },
    links: [
      { label: 'Seed Calculator in IDE', kind: 'ide', ideTab: 'idea' },
      { label: 'Inspect VM Code', kind: 'ide', ideTab: 'logic' },
    ],
    legacyIds: [t5.id, 'calc-ch01-arch', 'calc-ch02-lisp', 'calc-ch03-asm', 'calc-ch04-qt-hwa'],
  },
  {
    id: 'book-14-spi-tracing',
    partId: 'part-4',
    number: '14',
    title: c5.title,
    subtitle: c5.subtitle,
    readTime: c5.readTime,
    formula: c5.formula,
    diagram: 'calc-spi-wave',
    diagramCaption: 'Interactive timing waveforms separate 0x2A/0x2C commands (DC=0) from DMA pixel payloads (DC=1).',
    sections: c5.sections,
    keyTakeaways: c5.keyPoints,
    example: {
      title: c5.example.title,
      mode: c5.example.mode,
      code: c5.example.code,
      expectedOutput: c5.example.expectedOutput,
      caption: c5.example.explanation,
    },
    links: [
      { label: 'Open Sim Logic Analyzer', kind: 'ide', ideTab: 'trace' },
      { label: 'Open HTTP /dev/fb0', kind: 'ide', ideTab: 'http' },
    ],
    legacyIds: [c5.id],
    guideLabId: 'lab-07-sim-trace',
  },
  {
    id: 'book-15-sram-dma',
    partId: 'part-4',
    number: '15',
    title: c6.title,
    subtitle: c6.subtitle,
    readTime: c6.readTime,
    formula: c6.formula,
    diagram: 'calc-dma-ram',
    diagramCaption: '16-row Strip DMA reduces display SRAM usage by over 93% while preserving tearing-free output.',
    sections: c6.sections,
    keyTakeaways: c6.keyPoints,
    example: {
      title: c6.example.title,
      mode: c6.example.mode,
      code: c6.example.code,
      expectedOutput: c6.example.expectedOutput,
      caption: c6.example.explanation,
    },
    links: [
      { label: 'Check SRAM in IDE', kind: 'ide', ideTab: 'hwa' },
      { label: 'Run in Workbench', kind: 'workbench' },
    ],
    legacyIds: [c6.id],
  },
  {
    id: 'book-16-flash-zip',
    partId: 'part-4',
    number: '16',
    title: c7.title,
    subtitle: c7.subtitle,
    readTime: c7.readTime,
    formula: c7.formula,
    diagram: 'calc-flash-pkg',
    diagramCaption: 'One click builds an 18-file PKZIP containing firmware, Lisp/ASM, 6NF data, CQNL native headers, and 5D trace manifest.',
    sections: c7.sections,
    keyTakeaways: c7.keyPoints,
    example: {
      title: c7.example.title,
      mode: c7.example.mode,
      code: c7.example.code,
      expectedOutput: c7.example.expectedOutput,
      caption: c7.example.explanation,
    },
    links: [
      { label: 'Open Flash ZIP Inspector', kind: 'ide', ideTab: 'package' },
      { label: 'Complete Lab 08', kind: 'ide', ideTab: 'guide' },
    ],
    legacyIds: [c7.id],
    guideLabId: 'lab-08-kit-flash',
  },
];

export function isBookChapterRead(chapter: BookChapter, completedIds: ReadonlyArray<string>): boolean {
  if (completedIds.includes(chapter.id)) return true;
  if (chapter.legacyIds?.some((lid) => completedIds.includes(lid))) return true;
  return false;
}

export function getBookChaptersByPart(partId: BookPartId): ReadonlyArray<BookChapter> {
  return BOOK_CHAPTERS.filter((ch) => ch.partId === partId);
}
