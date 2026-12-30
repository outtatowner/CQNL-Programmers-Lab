/**
 * CQNL Era Textbook: Programming with Studio 5D (the TOOL) & Everyday Dev Tools
 *
 * A clean, student-ready 16-chapter how-to organized into 4 congruent parts:
 *   Part I   — Core CQNL Model & Everyday Workflow
 *   Part II  — Studio 5D (TOOL) & Multi-Dimensional Projection
 *   Part III — Typed UI, Hardware Bindings & 6NF State
 *   Part IV  — Verification, Firmware & Day-to-Day Shipping
 *
 * Every chapter connects the Studio 5D TOOL and its interactive teaching lenses
 * directly to standard day-to-day engineering tools (Git, VS Code, PlatformIO,
 * C++17, browser DevTools, curl, serial monitors, and CI pipelines).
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
  | {
      label: string;
      kind: 'ide';
      ideTab:
        | 'studio'
        | 'oscilloscope'
        | 'hwa'
        | 'tensor'
        | 'idea'
        | 'wysiwyg'
        | 'handlers'
        | 'logic'
        | 'debug'
        | 'trace'
        | 'kit'
        | 'http'
        | 'datastore'
        | 'package'
        | 'guide';
    }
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
  /** Standard everyday developer tools that pair directly with this chapter. */
  dailyTools: string[];
  /** Practical guidance for using this CQNL pattern inside normal day-to-day workflows. */
  dailyWorkflowTip: string;
  example: BookChapterExample;
  links: BookTargetLink[];
  /** Optional legacy chapter ID preserved for reading-progress continuity. */
  legacyIds?: string[];
  /** Optional linked hands-on Lab ID. */
  guideLabId?: string;
}

export const BOOK_PARTS: ReadonlyArray<BookPartMeta> = [
  {
    id: 'part-1',
    roman: 'I',
    title: 'CQNL Foundations',
    subtitle: 'Starting from empty (), cons spines, Q16.16 fixed-point, and clean lowering into C++17.',
    accent: 'sky',
  },
  {
    id: 'part-2',
    roman: 'II',
    title: 'Studio 5D (TOOL)',
    subtitle: 'Using Studio 5D alongside its Scope, HWA Edit, 5D Tensor, and self[256] teaching lenses.',
    accent: 'violet',
  },
  {
    id: 'part-3',
    roman: 'III',
    title: 'UI, Hardware & 6NF',
    subtitle: 'Header-only Qt<T> widgets, safe hardware bindings, virtual handlers, and atomic 6NF state.',
    accent: 'emerald',
  },
  {
    id: 'part-4',
    roman: 'IV',
    title: 'Daily Shipping',
    subtitle: 'End-to-end app slices, SPI/DMA inspection, Git-friendly exports, and flashing real boards.',
    accent: 'amber',
  },
];

const t0 = TEXTBOOK_CHAPTERS[0];
const t1 = TEXTBOOK_CHAPTERS[1];
const t2 = TEXTBOOK_CHAPTERS[2];
const t3 = TEXTBOOK_CHAPTERS[3];
const t4 = TEXTBOOK_CHAPTERS[4];
const t5 = TEXTBOOK_CHAPTERS[5];
const t6 = TEXTBOOK_CHAPTERS[6];

const c4 = CALC_TEXTBOOK_CHAPTERS[4];
const c5 = CALC_TEXTBOOK_CHAPTERS[5];
const c6 = CALC_TEXTBOOK_CHAPTERS[6];
const c7 = CALC_TEXTBOOK_CHAPTERS[7];

export const BOOK_CHAPTERS: ReadonlyArray<BookChapter> = [
  // ── PART I: CQNL Foundations ───────────────────────────────────────────
  {
    id: 'book-01-empty-stas',
    partId: 'part-1',
    number: '01',
    title: 'Programming in the CQNL Era: Starting from ()',
    subtitle: 'Why clean systems begin in empty STAS stasis before adding UI, code, or hardware.',
    readTime: '4 min',
    formula: '()  ≡  STAS (0x00)  ·  0 heap · 0 faults',
    diagram: 'empty-stas',
    diagramCaption: 'Every Studio 5D project starts from a verified empty () floor rather than bloated scaffolding.',
    sections: [
      {
        heading: 'One mental model, zero hidden boilerplate',
        body: 'Modern software stacks often bury a tiny idea under megabytes of build scripts and opaque runtime glue. In the CQNL era, you begin from the empty unit () — a deterministic zero-allocation state (STAS) that already compiles, renders a clean heartbeat frame, and passes validation before you place a single block.',
      },
      {
        heading: 'Studio 5D is the TOOL; the panels are its teachings',
        body: 'Treat Studio 5D as your primary architectural workbench: place blocks, inspect internals, double-click to drill into sub-spaces, and edit code live. Every other tab in the top bar (Textbook, Scope 5D→(), HWA Edit, Qt<T>, Code, 6NF, FSM) is a focused teaching lens showing one exact slice of the same live model.',
      },
      {
        heading: 'Keep your existing day-to-day toolchain',
        body: 'CQNL does not replace Git, VS Code, C++17 compilers, or CI pipelines. Instead, Studio 5D synthesizes clean, diffable C++17 headers, Lisp logic, JSON manifests, and PlatformIO configs that drop straight into your normal repositories and pull requests.',
      },
    ],
    keyTakeaways: [
      'Start every design from empty () so every byte of SRAM and every line of code is intentional.',
      'Use Studio 5D as the main TOOL and switch to teaching panels whenever you want a focused view.',
      'Export clean plain-text artifacts so Git, code review, and CI continue working as usual.',
    ],
    dailyTools: ['Git', 'VS Code', 'Studio 5D (TOOL)', 'Terminal'],
    dailyWorkflowTip:
      'Initialize a normal Git repo, export your clean () baseline ZIP from Studio 5D as your first commit, and review every subsequent feature as a small, readable diff.',
    example: {
      title: t0.example.title,
      mode: t0.example.mode,
      code: t0.example.code,
      expectedOutput: t0.example.expectedOutput,
      caption: t0.example.caption,
    },
    links: [
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Practice Lesson 01', kind: 'lab', lessonId: 'empty-unit-stas' },
    ],
    legacyIds: [t0.id],
    guideLabId: 'lab-01-empty-hwa',
  },
  {
    id: 'book-02-cons-spines',
    partId: 'part-1',
    number: '02',
    title: 'Homoiconic Spines: (. asm (. lisp ()))',
    subtitle: 'How dotted cons pairs unify program logic, UI structure, and low-level execution.',
    readTime: '5 min',
    formula: '(. asm (. lisp ()))  ·  code = data = structure',
    diagram: 'cons-spine',
    diagramCaption: 'Every nested expression in the app header and block tree reduces to simple two-slot cons pairs.',
    sections: [
      {
        heading: 'Dotted pairs instead of tangled object graphs',
        body: 'A cons pair (. car cdr) is the simplest possible compound node: two pointers, no hidden vtables, and no invisible inheritance hierarchy. Chaining pairs into (. asm (. lisp (. idea "App"))) creates a self-describing spine that both humans and tools can inspect uniformly.',
      },
      {
        heading: 'Inside-out evaluation matches hardware reality',
        body: 'When Studio 5D lowers an idea, it resolves from the inside out: the intent becomes Lisp S-expressions, Lisp compiles into deterministic register assembly, and assembly maps cleanly to C++17 functions and ESP32-S3 instructions.',
      },
      {
        heading: 'Readable diffs in everyday version control',
        body: 'Because every widget tree, handler, and hardware binding serializes to deterministic S-expressions and flat C++17 structs, pull requests stay crisp and easy to audit in GitHub or VS Code.',
      },
    ],
    keyTakeaways: [
      'Cons pairs (. a b) represent code, state, and block hierarchy with one uniform data shape.',
      'The Studio 5D header (. asm (. lisp (. idea "..."))) reflects the live layered architecture.',
      'Uniform tree data makes static analysis, code review, and automated testing straightforward.',
    ],
    dailyTools: ['VS Code', 'Git Diff', 'Lisp / Scheme Linter', 'Workbench REPL'],
    dailyWorkflowTip:
      'Keep your core domain rules as pure S-expressions in logic/app.lisp and run them in the browser VM or CI before compiling C++ firmware.',
    example: {
      title: t1.example.title,
      mode: t1.example.mode,
      code: t1.example.code,
      expectedOutput: t1.example.expectedOutput,
      caption: t1.example.caption,
    },
    links: [
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Inspect in Workbench', kind: 'workbench' },
    ],
    legacyIds: [t1.id],
  },
  {
    id: 'book-03-asm-q16',
    partId: 'part-1',
    number: '03',
    title: 'Deterministic Arithmetic: Registers, Q16.16 & BAN3 Rails',
    subtitle: 'Eliminating floating-point drift and undefined overflow across browser and microcontroller.',
    readTime: '5 min',
    formula: 'q16_t = int32_t (16.16)  ·  BAN3 ∈ [-0x7000, +0x7000]',
    diagram: 'q16-rails',
    diagramCaption: 'Signed Q16.16 fixed-point words and BAN3 rails guarantee identical arithmetic in JS, C++17, and Xtensa.',
    sections: [
      {
        heading: 'Why fixed-point beats ad-hoc floats in control loops',
        body: 'Floating-point rounding varies across compilers, optimization flags, and microcontroller FPUs. Q16.16 encodes numbers in a plain 32-bit signed integer (upper 16 bits integer, lower 16 bits fraction), so 1.0 is always 0x00010000 on your laptop, in unit tests, and on the ESP32-S3.',
      },
      {
        heading: 'BAN3 sanctuary rails prevent silent wrap-around',
        body: 'Before any sensor value or user input reaches an actuator or framebuffer index, CQNL clamps it inside the BAN3 range [-0x7000, +0x7000]. Clamping turns catastrophic integer wrap-around into predictable, testable boundary behavior.',
      },
      {
        heading: 'Stepping registers like a real hardware debugger',
        body: 'Every Lisp expression compiles to explicit register instructions (LOAD, ADD, CMP, EMIT) that you can single-step in Workbench or the VM Debugger before ever plugging in a JTAG probe.',
      },
    ],
    keyTakeaways: [
      'Q16.16 guarantees bit-identical results between browser simulation and ESP32-S3 silicon.',
      'BAN3 rails clamp out-of-range inputs safely before they hit physical actuators.',
      'Single-stepping lowered assembly makes timing and register usage transparent.',
    ],
    dailyTools: ['Unit Tests (node:test / Catch2)', 'Compiler Flags (-Wall -Werror)', 'VM Debugger'],
    dailyWorkflowTip:
      'Write small boundary tests at -0x7000, 0, and +0x7000 in your test suite so fixed-point math regressions are caught locally in milliseconds.',
    example: {
      title: t2.example.title,
      mode: t2.example.mode,
      code: t2.example.code,
      expectedOutput: t2.example.expectedOutput,
      caption: t2.example.caption,
    },
    links: [
      { label: 'Open ASM Debugger', kind: 'ide', ideTab: 'debug' },
      { label: 'Practice Lesson 03', kind: 'lab', lessonId: 'build-asm-pair' },
    ],
    legacyIds: [t2.id],
  },
  {
    id: 'book-04-asp-lowering',
    partId: 'part-1',
    number: '04',
    title: 'Four-Stage Lowering: From Lisp to C++17 & Silicon',
    subtitle: 'How high-level intent becomes standard C++17 code your existing compiler already understands.',
    readTime: '5 min',
    formula: 'Lisp AST → Register ASM → Standard C++17 → ESP32-S3 Firmware',
    diagram: 'asp-lowering',
    diagramCaption: 'Each lowering step stays inspectable and produces ordinary C++17 files with no proprietary runtime.',
    sections: [
      {
        heading: 'No black-box transpilers',
        body: 'Students learn fastest when every abstraction can be peeled back one layer at a time. In CQNL, Stage 1 is concise Lisp logic, Stage 2 is flat register assembly, Stage 3 is portable header-only C++17, and Stage 4 is the compiled ESP32-S3 binary.',
      },
      {
        heading: 'Standard C++17 ABI for everyday teams',
        body: 'Because Stage 3 emits ordinary C++17 structs and constexpr tables, teammates who never touch Lisp can still read, compile, lint, and link your generated headers using GCC, Clang, CMake, or PlatformIO.',
      },
      {
        heading: 'Round-trip verification via /dev/fb0',
        body: 'The lowered runtime stamps its live state checksum into /dev/fb0 on every tick, letting you verify that your simulated logic and flashed board stay in lockstep.',
      },
    ],
    keyTakeaways: [
      'Every stage in the pipeline is readable plain text that you can inspect and diff.',
      'Generated C++17 headers require zero proprietary code generators or reflection preprocessors.',
      'Standard compilers and static analyzers work out of the box on exported firmware.',
    ],
    dailyTools: ['GCC / Clang', 'PlatformIO / ESP-IDF', 'CMake', 'Code Lens'],
    dailyWorkflowTip:
      'Treat Studio 5D exports like generated SDK headers: commit them alongside logic/*.lisp and run `pio run` in CI to verify clean C++17 builds on every push.',
    example: {
      title: t4.example.title,
      mode: t4.example.mode,
      code: t4.example.code,
      expectedOutput: t4.example.expectedOutput,
      caption: t4.example.caption,
    },
    links: [
      { label: 'Inspect Code Lens', kind: 'ide', ideTab: 'logic' },
      { label: 'Inspect /dev/fb0', kind: 'fb0' },
    ],
    legacyIds: [t4.id],
  },

  // ── PART II: Studio 5D (TOOL) ──────────────────────────────────────────
  {
    id: 'book-05-hwa-qt',
    partId: 'part-2',
    number: '05',
    title: 'Zero-Moc Qt<T> Interposition in HWA',
    subtitle: 'Placing typed UI controls directly between Lisp logic and assembly execution.',
    readTime: '5 min',
    formula: 'HWA := (. asm (. Qt<T> (. lisp ())))',
    diagram: 'hwa-qt-spine',
    diagramCaption: 'Qt<T> sits cleanly between low-level assembly and high-level Lisp without a meta-object compiler.',
    sections: [
      {
        heading: 'Typed UI without framework lock-in',
        body: 'Traditional GUI toolkits rely on heavy preprocessors, dynamic heap allocation, and complex build hooks. CQNL models UI controls as header-only C++17 templates — Qt<T> — that bind directly to deterministic Lisp handlers and static memory slots.',
      },
      {
        heading: 'Separate provenance (/dev/fb0) from app pixels (/dev/fb1)',
        body: 'A core discipline of CQNL interfaces is splitting diagnostics from user chrome. /dev/fb0 carries the heartbeat provenance signature of machine state, while /dev/fb1 renders the live Qt<T> application canvas for both browser preview and physical SPI screens.',
      },
      {
        heading: 'Live cards right on Studio 5D block faces',
        body: 'Inside Studio 5D, every Qt<T> widget and sensor block renders a live preview directly on its 3D block face, so you can see both architecture and live interface behavior at the same time.',
      },
    ],
    keyTakeaways: [
      'Qt<T> uses standard C++17 templates with zero meta-object compiler (moc) step.',
      '/dev/fb0 tracks deterministic state provenance; /dev/fb1 draws the interactive Qt<T> surface.',
      'Editing a widget in Qt<T> updates Studio 5D, C++ headers, and /dev/fb1 simultaneously.',
    ],
    dailyTools: ['Browser DevTools', 'C++17 Templates', 'Qt<T> Designer', '/dev/fb* Preview'],
    dailyWorkflowTip:
      'Design and click-test your screen layout in Qt<T> and /dev/fb1 inside the browser first, then flash the exact generated C++ layout header to your SPI display.',
    example: {
      title: t3.example.title,
      mode: t3.example.mode,
      code: t3.example.code,
      expectedOutput: t3.example.expectedOutput,
      caption: t3.example.caption,
    },
    links: [
      { label: 'Open Qt<T> Designer', kind: 'ide', ideTab: 'wysiwyg' },
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
    ],
    legacyIds: [t3.id],
  },
  {
    id: 'book-06-hwa-cascade',
    partId: 'part-2',
    number: '06',
    title: 'Mastering Studio 5D & the 5D→1D→() Cascade',
    subtitle: 'How to navigate blocks, drill into sub-spaces, and watch one edit ripple across all 6 layers.',
    readTime: '6 min',
    formula: '5D(App) → 4D(6NF/FSM) → 3D(HW/GPIO) → 2D(Qt<T>) → 1D(Lisp/ASM) → ()||HWA',
    diagram: 'hwa-cascade',
    diagramCaption: 'One edit in Studio 5D cascades deterministically through Scope 5D→() and HWA Edit.',
    sections: [
      {
        heading: 'Operating Studio 5D as your everyday TOOL',
        body: 'In Studio 5D, switch to Select mode to inspect any block in the resizable right-hand tabbed drawer (Block, Code, FSM, 6NF, App). Double-click any container block with children to step inside its internal 5D floor; double-click a leaf/sealed block to open its complete internals modal.',
      },
      {
        heading: 'Six dimensions of the same program',
        body: '5D holds app architecture and board profiles; 4D tracks temporal 6NF history and FSM transitions; 3D binds physical sensors and GPIOs; 2D paints Qt<T> layouts; 1D compiles Lisp to ASM; and () || HWA seals the base floor.',
      },
      {
        heading: 'Visual debugging with Scope 5D→()',
        body: 'When something behaves unexpectedly, open the Scope 5D→() oscilloscope lens to watch signals propagate downward from 5D intent to 1D execution and framebuffer output in real time.',
      },
    ],
    keyTakeaways: [
      'Use Select mode in Studio 5D to inspect blocks without placing new voxels.',
      'Double-click parent blocks to descend into their internal 5D space; use the breadcrumb to ascend.',
      'Use Scope 5D→() and HWA Edit to verify how one edit ripples across every layer.',
    ],
    dailyTools: ['Studio 5D (TOOL)', 'Scope 5D→() Lens', 'HWA Edit Lens', 'Git Branches'],
    dailyWorkflowTip:
      'Use Studio 5D for high-level system wiring and visual sanity checks, then drop into the Code tab (or VS Code) whenever you want to fine-tune individual Lisp or C++ lines.',
    example: {
      title: 'Project the 6-stage cascade spine',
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
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Open Scope 5D→()', kind: 'ide', ideTab: 'oscilloscope' },
      { label: 'Open HWA Edit', kind: 'ide', ideTab: 'hwa' },
    ],
    guideLabId: 'lab-01-empty-hwa',
  },
  {
    id: 'book-07-tensor-5d',
    partId: 'part-2',
    number: '07',
    title: '5D Code-Paths & Datum vs Factum Provenance',
    subtitle: 'Tracing every fact from user idea through Qt<T>, Lisp, ASM, 6NF storage, and Flash ZIP.',
    readTime: '5 min',
    formula: 'Idea → Qt<T> → Lisp/Handler → ASM → 6NF (Datum | Factum) → ZIP',
    diagram: 'tensor-5d',
    diagramCaption: 'Active datums remain open (validToEpoch = null); closed factums preserve immutable history.',
    sections: [
      {
        heading: 'Seeing whole-system flow instead of isolated files',
        body: 'In large repos, bugs hide at the seams between UI, business logic, database schema, and firmware config. The 5D Code-Path view connects those seams into one navigable graph so students can follow a button press all the way to its exported C++ file.',
      },
      {
        heading: 'Datum vs Factum auditability',
        body: 'A datum is a currently true fact (validToEpoch = null). When a sensor value or setting changes, the old record is closed into an immutable factum and a new datum opens. Nothing is silently overwritten.',
      },
      {
        heading: 'Machine-readable provenance in CI',
        body: 'Every Flash ZIP export bundles docs/trace_5d.json alongside src/main.cpp, giving your everyday CI pipeline a crisp JSON manifest of every widget, handler, pin, and atom in the release.',
      },
    ],
    keyTakeaways: [
      'Trace every UI or sensor action end-to-end across all five architectural dimensions.',
      'Datum = currently active fact; Factum = closed historical fact.',
      'docs/trace_5d.json makes firmware releases auditable in standard CI and code review.',
    ],
    dailyTools: ['JSON / jq', 'CI Artifact Checks', 'GitHub Pull Requests', '5D Tensor Lens'],
    dailyWorkflowTip:
      'Diff docs/trace_5d.json in pull requests to spot unintended pin changes, orphaned UI handlers, or missing schema attributes before merging.',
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
      { label: 'Open 5D Tensor Lens', kind: 'ide', ideTab: 'tensor' },
      { label: 'Inspect 6NF Store', kind: 'ide', ideTab: 'datastore' },
    ],
    guideLabId: 'lab-02-tensor-idea',
  },
  {
    id: 'book-08-self-manifold',
    partId: 'part-2',
    number: '08',
    title: 'The Bounded self[256] Manifold & Tri-State Logic',
    subtitle: 'Fixed-size 256-slot state rings with explicit True (1), False (0), and Unknown (U) states.',
    readTime: '5 min',
    formula: 'self&&self[256]  ·  Tri-State (0 | 1 | U)  ·  * → self → *',
    diagram: 'self-manifold',
    diagramCaption: 'One bounded 256-slot array drives deterministic state projection without dynamic heap growth.',
    sections: [
      {
        heading: 'Fixed-capacity rings prevent memory leaks',
        body: 'Long-running embedded and browser apps fail when unbounded arrays or logs slowly exhaust RAM. CQNL anchors live manifold state in a fixed 256-slot ring buffer (self[256]) whose memory footprint never grows at runtime.',
      },
      {
        heading: 'Why tri-state (0 | 1 | U) beats bare booleans',
        body: 'In real systems, a sensor before its first reading or a network peer during handshaking is neither true nor false — it is Unknown (U). Modeling U explicitly prevents cold-boot glitches and phantom false alarms.',
      },
      {
        heading: 'Visual heartbeat on /dev/fb0',
        body: 'Each tick projects the 256-slot ring deterministically onto /dev/fb0, giving engineers an instant visual heartbeat of system health without attaching a heavy profiler.',
      },
    ],
    keyTakeaways: [
      'A fixed 256-slot ring guarantees constant SRAM usage for days or years of uptime.',
      'Tri-state logic (0 | 1 | U) cleanly separates uninitialized sensors from genuine zero readings.',
      'The exact same ring state drives both the browser simulation and embedded diagnostics.',
    ],
    dailyTools: ['Static Memory Map (.map)', 'Browser Performance Tab', '/dev/fb0 Monitor'],
    dailyWorkflowTip:
      'Whenever you add a new external input (sensor, HTTP response, or user event), initialize its state to U (Unknown) rather than 0 so your UI clearly shows "awaiting data".',
    example: {
      title: t6.example.title,
      mode: t6.example.mode,
      code: t6.example.code,
      expectedOutput: t6.example.expectedOutput,
      caption: t6.example.caption,
    },
    links: [
      { label: 'Practice Wildcard Lesson', kind: 'lab', lessonId: 'wildcard-continuum-loop' },
      { label: 'Open /dev/fb0 View', kind: 'fb0' },
    ],
    legacyIds: [t6.id],
  },

  // ── PART III: UI, Hardware & 6NF ───────────────────────────────────────
  {
    id: 'book-09-cqnl-native',
    partId: 'part-3',
    number: '09',
    title: 'Typed Qt<T> Catalog & Safe Hardware Bindings',
    subtitle: 'Composing 56 UI controls and 33 ESP32-S3 hardware parts with automatic pin safety checks.',
    readTime: '6 min',
    formula: 'cqnl_native.h · 56 Qt<T> · 33 HW Parts · 0 moc',
    diagram: 'cqnl-native',
    diagramCaption: 'Sensors, actuators, displays, and UI controls share one consistent Qt<T> and C++17 contract.',
    sections: [
      {
        heading: 'Hardware peripherals as first-class blocks',
        body: 'In Studio 5D and the Qt<T> Designer, an ultrasonic rangefinder, NTC thermistor, photoresistor, joystick, servo, shift register, or 16×2 I2C LCD is placed and configured with the exact same workflow as a button or numeric display.',
      },
      {
        heading: 'Header-only C++17 generation',
        body: 'Every placed hardware part emits clean constexpr driver definitions into src/cqnl_native.h and matching bindings into logic/cqnl_native.lisp. You get strongly typed C++17 code with zero runtime reflection overhead.',
      },
      {
        heading: 'Catching bad wiring before touching a breadboard',
        body: 'validateWidgetPins() automatically flags conflicts with USB CDC (GPIO 19–20), internal SPI Flash (GPIO 26–32), and Octal PSRAM (GPIO 33–37) while you are still designing in the browser.',
      },
    ],
    keyTakeaways: [
      '56 typed Qt<T> widgets and 33 hardware bindings share one consistent configuration model.',
      'Exported src/cqnl_native.h compiles cleanly under standard PlatformIO and ESP-IDF toolchains.',
      'Pin safety validation prevents board-resetting GPIO conflicts before wiring begins.',
    ],
    dailyTools: ['PlatformIO', 'ESP-IDF', 'Hardware Datasheets', 'Lab Kit Catalog'],
    dailyWorkflowTip:
      'Prototype your full sensor + display bill of materials in the Lab Kit and Qt<T> lenses first, export the pinout table, and keep it open beside your breadboard while wiring.',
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
      { label: 'Browse Lab Kit Parts', kind: 'ide', ideTab: 'kit' },
    ],
    guideLabId: 'lab-04-cqnl-hardware',
  },
  {
    id: 'book-10-virtual-handlers',
    partId: 'part-3',
    number: '10',
    title: 'Virtual Hardware Handlers & Deterministic FSMs',
    subtitle: 'Simulating read, move, press, display, tone, shift, capture, and sync live before flashing.',
    readTime: '6 min',
    formula: 'vh_<id>_<verb> → define_var → clamp_ban3 → set_widget → db_put → emit',
    diagram: 'virtual-handlers',
    diagramCaption: 'Virtual hardware verbs run real compiled Lisp→ASM bytecode, update linked UI, and log 6NF facts.',
    sections: [
      {
        heading: 'Test hardware behavior without waiting for parts',
        body: 'Virtual handlers bind deterministic interaction verbs (read, move, press, display, tone, shift, capture, sync) to every hardware widget. Students can trigger realistic sensor sequences in the browser even when away from the electronics bench.',
      },
      {
        heading: 'Real compiled VM code, never fake stubs',
        body: 'Clicking a virtual hardware action compiles and executes the actual Lisp handler through the register VM, clamps values with BAN3 rails, updates linked UI displays, writes a 6NF datum, and advances the finite state machine.',
      },
      {
        heading: 'Clean C++17 dispatch tables for production firmware',
        body: 'Exporting generates src/qt_handlers.h containing a static constexpr dispatch table that maps each widget event and hardware verb directly to its safe clamp range and linked UI target.',
      },
    ],
    keyTakeaways: [
      'All 33 hardware bindings support live virtual simulation in the browser.',
      'Virtual handlers execute real compiled bytecode and drive the same FSM used on hardware.',
      'Decoupling hardware stimulus from logic makes automated testing effortless.',
    ],
    dailyTools: ['Automated Unit Tests', 'FSM Lens', 'Sim View', 'GitHub Actions CI'],
    dailyWorkflowTip:
      'Use virtual handler test cases in CI to verify every FSM edge transition (normal reading, min clamp, max clamp, fault recovery) before flashing a physical board.',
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
      { label: 'Open FSM & Handlers', kind: 'ide', ideTab: 'handlers' },
      { label: 'Test in Sim View', kind: 'ide', ideTab: 'trace' },
    ],
    guideLabId: 'lab-05-virtual-handlers',
  },
  {
    id: 'book-11-datastore-6nf',
    partId: 'part-3',
    number: '11',
    title: '6NF Temporal Datastore on Flash & Disk',
    subtitle: 'Zero-NULL atomic facts with full epoch replay on LittleFS, SPIFFS, and modern SQL/JSON tools.',
    readTime: '5 min',
    formula: '(entityType, entityId, attr, value, valueType, validFromEpoch, validToEpoch)',
    diagram: 'datastore-6nf',
    diagramCaption: 'Updating any attribute closes the prior atom (factum) and appends a new open atom (datum).',
    sections: [
      {
        heading: 'Why Sixth Normal Form stays tiny and bug-free',
        body: 'Wide relational tables accumulate sparse NULL columns and destructively overwrite previous values. In 6NF, each attribute is stored as a single irreducible fact tuple. Empty apps begin with zero rows and only store attributes that actually exist.',
      },
      {
        heading: 'Built-in time-travel debugging',
        body: 'Because updates close validToEpoch on the prior fact instead of erasing it, you can scrub backward across epochs in the 6NF lens to see the exact state of every sensor and UI control at any past moment.',
      },
      {
        heading: 'Interoperating with everyday databases and scripts',
        body: 'Studio 5D exports both src/datastore_6nf.h for microcontroller Flash and standard data/dataset.6nf.json, which loads effortlessly into Python, DuckDB, SQLite, PostgreSQL, or Node.js analytics scripts.',
      },
    ],
    keyTakeaways: [
      'Zero NULL columns and zero destructive overwrites.',
      'Open tuples represent current state (datums); closed tuples preserve audit history (factums).',
      'Standard JSON export bridges embedded Flash storage directly to desktop analytics tools.',
    ],
    dailyTools: ['JSON / jq', 'SQLite / PostgreSQL', 'Python / Node.js', '6NF Lens'],
    dailyWorkflowTip:
      'Pull data/dataset.6nf.json off your device or browser export and query it with jq, Python, or SQLite whenever you need charts, anomaly reports, or lab write-ups.',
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
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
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
    dailyTools: ['ESP32-S3 Pinout Chart', 'Multimeter', 'Sim Pinout Tracer', 'platformio.ini'],
    dailyWorkflowTip:
      'Lock your board variant and pin assignments in Studio 5D before soldering or wiring; double-check that GPIO 19–20 (USB) and GPIO 33–37 (Octal PSRAM) stay free.',
    example: {
      title: c4.example.title,
      mode: c4.example.mode,
      code: c4.example.code,
      expectedOutput: c4.example.expectedOutput,
      caption: c4.example.explanation,
    },
    links: [
      { label: 'Open Sim Pinout Tracer', kind: 'ide', ideTab: 'trace' },
      { label: 'Open Hands-On Labs', kind: 'ide', ideTab: 'guide' },
    ],
    legacyIds: [c4.id],
    guideLabId: 'lab-07-sim-trace',
  },

  // ── PART IV: Daily Shipping ────────────────────────────────────────────
  {
    id: 'book-13-calculator-slice',
    partId: 'part-4',
    number: '13',
    title: 'Building a Complete Vertical Slice: App View & Logic',
    subtitle: 'Connecting keypad input, Lisp VM dispatch, explicit error guards, and /dev/fb1 output.',
    readTime: '6 min',
    formula: 'Qt<T> Input → Lisp Handler → VM Eval → /dev/fb1 → SPI Display',
    diagram: 'calculator-loop',
    diagramCaption: 'A complete interactive app stays small enough to read, trace, and verify in one sitting.',
    sections: [
      ...t5.paragraphs.map((body, i) => ({
        heading: ['Declarative Input Data', 'Live VM Dispatch Loop', 'Explicit Fault Guards'][i] ?? `Step ${i + 1}`,
        body,
      })),
    ],
    keyTakeaways: t5.keyTakeaways,
    dailyTools: ['Studio 5D (TOOL)', 'Code Lens', 'Qt<T> Designer', 'Browser DevTools'],
    dailyWorkflowTip:
      'Build every new project as a thin vertical slice first: one input widget, one Lisp handler, one 6NF atom, and one output display verified end-to-end before expanding scope.',
    example: {
      title: t5.example.title,
      mode: t5.example.mode,
      code: t5.example.code,
      expectedOutput: t5.example.expectedOutput,
      caption: t5.example.caption,
    },
    links: [
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Inspect Code Lens', kind: 'ide', ideTab: 'logic' },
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
    dailyTools: ['Logic Analyzer', 'curl / HTTP Client', 'Browser Network Tab', 'HTTP / fb1 Lens'],
    dailyWorkflowTip:
      'Use the built-in HTTP /dev/fb0 & /dev/fb1 server with `curl` or a browser tab on your LAN to inspect live screens remotely—even on headless boards with no physical LCD attached.',
    example: {
      title: c5.example.title,
      mode: c5.example.mode,
      code: c5.example.code,
      expectedOutput: c5.example.expectedOutput,
      caption: c5.example.explanation,
    },
    links: [
      { label: 'Open Sim Logic Analyzer', kind: 'ide', ideTab: 'trace' },
      { label: 'Open HTTP / fb1', kind: 'ide', ideTab: 'http' },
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
    diagramCaption: '16-row Strip DMA reduces display SRAM usage by over 85% while keeping frame rendering smooth.',
    sections: c6.sections,
    keyTakeaways: c6.keyPoints,
    dailyTools: ['pio run -t size', 'ESP32 Heap Tracer', 'HWA Edit Lens', 'Workbench'],
    dailyWorkflowTip:
      'Always check the SRAM budget bar in Studio 5D alongside `pio run -t size` in your terminal so Wi-Fi, 6NF storage, and DMA strips leave at least 25% safety headroom.',
    example: {
      title: c6.example.title,
      mode: c6.example.mode,
      code: c6.example.code,
      expectedOutput: c6.example.expectedOutput,
      caption: c6.example.explanation,
    },
    links: [
      { label: 'Open HWA Edit Lens', kind: 'ide', ideTab: 'hwa' },
      { label: 'Run in Workbench', kind: 'workbench' },
    ],
    legacyIds: [c6.id],
  },
  {
    id: 'book-16-flash-zip',
    partId: 'part-4',
    number: '16',
    title: 'Shipping Daily: Export ZIP, Git, CI & USB Flashing',
    subtitle: 'Handing off a clean Studio 5D build to PlatformIO, VS Code, Git, and physical ESP32-S3 hardware.',
    readTime: c7.readTime,
    formula: 'Studio 5D ZIP → unzip → git commit → pio run -t upload → pio device monitor',
    diagram: 'calc-flash-pkg',
    diagramCaption: 'One click packs a deterministic PlatformIO project with C++17 firmware, Lisp/ASM, 6NF data, and 5D trace.',
    sections: [
      ...c7.sections,
      {
        heading: 'Closing the loop with everyday engineering tools',
        body: 'Unzip the exported bundle into your Git workspace, open it in VS Code with the PlatformIO extension, run `pio run -t upload`, and watch boot telemetry on `pio device monitor` (115200 baud) or the built-in Web Serial dialog. When requirements evolve, update the design in Studio 5D and re-export cleanly.',
      },
    ],
    keyTakeaways: [
      ...c7.keyPoints,
      'Studio 5D complements—rather than replaces—Git, VS Code, PlatformIO, and CI.',
    ],
    dailyTools: ['VS Code', 'PlatformIO CLI', 'Git & CI', 'USB Serial Monitor (115200)'],
    dailyWorkflowTip:
      'Run `pio run -t upload && pio device monitor -b 115200` right after unzipping your Studio 5D package, and verify that the serial boot checksum matches Studio 5D.',
    example: {
      title: c7.example.title,
      mode: c7.example.mode,
      code: c7.example.code,
      expectedOutput: c7.example.expectedOutput,
      caption: c7.example.explanation,
    },
    links: [
      { label: 'Open Flash ZIP Inspector', kind: 'ide', ideTab: 'package' },
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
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
