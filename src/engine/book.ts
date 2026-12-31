/**
 * CQNL Era Textbook: Programming with Studio 5D (the TOOL) & Everyday Dev Tools
 *
 * A clean, student-ready 22-chapter how-to organized into 5 congruent parts:
 *   Part I   — Core CQNL Model & Everyday Workflow
 *   Part II  — Studio 5D (TOOL) & Multi-Dimensional Projection
 *   Part III — Typed UI, Hardware Bindings & 6NF State
 *   Part IV  — Verification, Firmware & Day-to-Day Shipping
 *   Part V   — CQNL_NET A|B Walkthrough (From Untitled ())
 *
 * Every chapter connects the Studio 5D TOOL and its interactive teaching lenses
 * directly to standard day-to-day engineering tools (Git, VS Code, PlatformIO,
 * C++17, browser DevTools, curl, serial monitors, and CI pipelines).
 *
 * Single source of truth for the entire CQNL Era Textbook (all legacy
 * companion and calculator chapter IDs are preserved in `legacyIds`).
 */

export type BookPartId = 'part-1' | 'part-2' | 'part-3' | 'part-4' | 'part-5';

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
  | 'calc-flash-pkg'
  | 'cqnlnet-overview'
  | 'cqnlnet-node-a-ui'
  | 'cqnlnet-fsm'
  | 'cqnlnet-node-b-http'
  | 'cqnlnet-frame-64'
  | 'cqnlnet-dual-export';

export type BookTargetLink =
  | {
      label: string;
      kind: 'ide';
      ideTab:
        | 'studio'
        | 'oscilloscope'
        | 'epoc'
        | 'uml'
        | 'quadbit5d'
        | 'narrative'
        | 'cqnlnet'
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
  | { label: string; kind: 'cqnlnet'; mode: 'node_a' | 'node_b' | 'workbench' }
  | { label: string; kind: 'lab'; lessonId: string }
  | { label: string; kind: 'workbench' }
  | { label: string; kind: 'fb0' };

export interface BookWalkthroughStep {
  /** Short Studio 5D control or panel label where this step happens. */
  tool: string;
  /** Exact action the student performs in Studio 5D or a teaching lens. */
  action: string;
  /** Observable state proving the step succeeded before moving on. */
  verify: string;
}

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
  /** Optional ordered hands-on checklist walking students through Studio 5D. */
  walkthroughSteps?: ReadonlyArray<BookWalkthroughStep>;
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
  {
    id: 'part-5',
    roman: 'V',
    title: 'CQNL_NET A|B Walkthrough',
    subtitle: 'Step-by-step Studio 5D build of both Node A (Display Hub) and Node B (Headless Edge) from Untitled ().',
    accent: 'emerald',
  },
];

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
      title: 'Verify zero-allocation ()',
      mode: 'lisp',
      code: `; Chapter 01 — stasis base
(emit ())`,
      expectedOutput: ['()'],
      caption: 'Runs LOADN, prints (), and leaves heap usage at 0 cells.',
    },
    links: [
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Practice Lesson 01', kind: 'lab', lessonId: 'empty-unit-stas' },
    ],
    legacyIds: ['ch01-empty-stas'],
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
      title: 'Inspect head and tail of (. asm (. lisp ()))',
      mode: 'lisp',
      code: `; Chapter 02 — cons spine decomposition
Be <> := (. asm (. lisp ()))
(emit <>)
(emit (car <>))
(emit (cdr <>))`,
      expectedOutput: ['(asm lisp)', 'asm', '(lisp)'],
      caption: 'Allocates 2 linked cells and decomposes the head and tail.',
    },
    links: [
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Inspect in Workbench', kind: 'workbench' },
    ],
    legacyIds: ['ch02-cons-spines'],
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
      title: 'Hand-assemble (. asm ())',
      mode: 'asm',
      code: `; Chapter 03 — raw register assembly
      LOADN
      MOV R1, R0
      LOADS R0, sym:"asm"
      CONS R0, R0, R1
      PRINT R0
      HALT`,
      expectedOutput: ['(asm)'],
      caption: 'Directly emits one heap cell containing (asm) without the Lisp compiler.',
    },
    links: [
      { label: 'Open ASM Debugger', kind: 'ide', ideTab: 'debug' },
      { label: 'Practice Lesson 03', kind: 'lab', lessonId: 'build-asm-pair' },
    ],
    legacyIds: ['ch03-asm-q16'],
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
      title: 'Bind lowering chain & /dev/fb0 surface',
      mode: 'lisp',
      code: `; Chapter 05 — vertical lowering slice
chain := (. ASP (. C (. C++ ())))
surface := (. Qt<T> (. /dev/fb0 ()))
(emit chain)
(emit surface)`,
      expectedOutput: ['(ASP C C++)', '(Qt<T> /dev/fb0)'],
      caption: 'Verifies both the lowering spine and the Qt<T>-wrapped /dev/fb0 target.',
    },
    links: [
      { label: 'Inspect Code Lens', kind: 'ide', ideTab: 'logic' },
      { label: 'Inspect /dev/fb0', kind: 'fb0' },
    ],
    legacyIds: ['ch05-asp-lowering'],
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
      title: 'Interpose Qt<T> inside HWA',
      mode: 'lisp',
      code: `; Chapter 04 — 3-cell HWA with Qt<T>
HWA := (. asm (. Qt<T> (. lisp ())))
(emit HWA)
(emit (car (cdr HWA)))
(emit (cdr (cdr HWA)))`,
      expectedOutput: ['(asm Qt<T> lisp)', 'Qt<T>', '(lisp)'],
      caption: 'Prints the full spine, isolates Qt<T> at cadr, and inspects (lisp).',
    },
    links: [
      { label: 'Open Qt<T> Designer', kind: 'ide', ideTab: 'wysiwyg' },
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
    ],
    legacyIds: ['ch04-hwa-qt'],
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
      title: 'Bounded *→self→* wildcard fold',
      mode: 'lisp',
      code: `; Chapter 07 — self-referential fold
*->self->*
emit *
*:=self
self:=(. self (. * ()))
(emit self)`,
      expectedOutput: ['(* self *)', '(self self)'],
      caption: 'Executes the wildcard echo loop and emits (* self *) followed by (self self).',
    },
    links: [
      { label: 'Practice Wildcard Lesson', kind: 'lab', lessonId: 'wildcard-continuum-loop' },
      { label: 'Open /dev/fb0 View', kind: 'fb0' },
    ],
    legacyIds: ['ch07-self-manifold'],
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
    title: 'ESP32-S3 Pinout & Safe SPI Wiring',
    subtitle: 'Choosing collision-free GPIOs for ST7789, ILI9341, SSD1306, or Headless.',
    readTime: '5 min',
    formula: 'FSPI: MOSI=11 · SCLK=12 · CS=10 · DC=9 · RST=8 · BL=7',
    diagram: 'calc-pinout',
    diagramCaption: 'Default ESP32-S3 FSPI pins keep USB CDC, Flash, PSRAM, and boot strapping lines untouched.',
    sections: [
      {
        heading: 'Pins you must never hijack on ESP32-S3',
        body: 'GPIO19 and GPIO20 carry native USB D-/D+ (breaking Serial flashing if overridden). GPIO26–32 wire to internal SPI Flash, and GPIO33–37 are reserved for Octal PSRAM on N16R8 boards. Strapping pins (0, 3, 45, 46) affect boot mode and should be avoided.',
      },
      {
        heading: 'Going screen-free with Headless mode',
        body: 'Students without an SPI screen simply select Headless mode: zero SPI pins are claimed, display RAM drops to 0.0 KB, and the calculator transmits results over USB CDC Serial at 115200 baud while blinking GPIO48.',
      },
    ],
    keyTakeaways: [
      'Always power SPI logic displays from 3V3 and share common GND.',
      'Use the IDE pinout validator before wiring physical jumpers.',
      'Default FSPI pins 7–12 are safe on standard ESP32-S3-DevKitC-1 boards.',
    ],
    dailyTools: ['ESP32-S3 Pinout Chart', 'Multimeter', 'Sim Pinout Tracer', 'platformio.ini'],
    dailyWorkflowTip:
      'Lock your board variant and pin assignments in Studio 5D before soldering or wiring; double-check that GPIO 19–20 (USB) and GPIO 33–37 (Octal PSRAM) stay free.',
    example: {
      title: 'Check headless vs display target binding',
      mode: 'lisp',
      code: `; Ch.05 — bind display target
(define board 'ESP32_S3)
(define display 'ST7789_240x240)
(emit (. board (. display ())))`,
      expectedOutput: ['(ESP32_S3 ST7789_240x240)'],
      caption: 'Encodes the selected board and SPI display pair as a Lisp spine.',
    },
    links: [
      { label: 'Open Sim Pinout Tracer', kind: 'ide', ideTab: 'trace' },
      { label: 'Open Hands-On Labs', kind: 'ide', ideTab: 'guide' },
    ],
    legacyIds: ['calc-ch05-pinout'],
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
      {
        heading: 'Declarative Input Data',
        body: 'A UI-based HWA declares a widget tree (display, buttons, sliders, toggles) alongside its symbolic HWA spine. Each interactive event emits a concise Lisp action expression that flows through the exact same compiler and register machine you studied in Chapters 2 and 3.',
      },
      {
        heading: 'Live VM Dispatch Loop',
        body: 'In the Simple Calculator preset, tapping 6, ×, 7, = builds (* 6 7), wraps it inside HWA := (. asm (. Qt<T> (. lisp ()))), compiles it to ASM, runs it on the VM, and writes the returned result (42) back into the Qt<T> display slot.',
      },
      {
        heading: 'Explicit Fault Guards',
        body: 'Division by zero is explicitly guarded and surfaces ERR: /0 cleanly instead of crashing the runtime. Try customizing widgets or exporting C++/C/ASP code directly inside the UI Builder tab.',
      },
    ],
    keyTakeaways: [
      'UI widgets are declarative data — just another Lisp list bound inside HWA.',
      'Every button press compiles cleanly down to register-machine ops with cycle counts.',
      'Students can export any custom UI HWA straight to Lisp, ASM, C++17, C ABI, or ASP.',
    ],
    dailyTools: ['Studio 5D (TOOL)', 'Code Lens', 'Qt<T> Designer', 'Browser DevTools'],
    dailyWorkflowTip:
      'Build every new project as a thin vertical slice first: one input widget, one Lisp handler, one 6NF atom, and one output display verified end-to-end before expanding scope.',
    example: {
      title: 'Calculator expression inside HWA',
      mode: 'lisp',
      code: `; Chapter 06 — calculator VM dispatch
HWA := (. asm (. Qt<T> (. lisp ())))
(define result (+ (* 6 7) 0))
(emit HWA)
(emit result)`,
      expectedOutput: ['(asm Qt<T> lisp)', '42'],
      caption: 'Evaluates (* 6 7) and emits both the HWA spine and 42.',
    },
    links: [
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Inspect Code Lens', kind: 'ide', ideTab: 'logic' },
    ],
    legacyIds: ['ch06-ui-calculator', 'calc-ch01-arch', 'calc-ch02-lisp', 'calc-ch03-asm', 'calc-ch04-qt-hwa'],
  },
  {
    id: 'book-14-spi-tracing',
    partId: 'part-4',
    number: '14',
    title: 'Deep Debugging with Signal & Data Tracing',
    subtitle: 'Reading CS, SCLK, MOSI, DC, and hex packets without touching hardware.',
    readTime: '6 min',
    formula: 'CS=0 → DC=0 (0x2A/0x2C) → DC=1 (DMA pixels) → CS=1',
    diagram: 'calc-spi-wave',
    diagramCaption: 'Interactive timing waveforms separate 0x2A/0x2C commands (DC=0) from DMA pixel payloads (DC=1).',
    sections: [
      {
        heading: 'How an SPI display knows commands from pixels',
        body: 'SPI displays use a dedicated Data/Command (DC) wire. After pulling CS LOW, the ESP32-S3 pulls DC=0 to send window commands like CASET (0x2A) and RAMWR (0x2C). It then pulls DC=1 and clocks RGB565 pixel bytes across MOSI before returning CS HIGH.',
      },
      {
        heading: 'Using the IDE Logic Analyzer & Wire Tracer',
        body: 'Click any step in the IDE Data Trace table to freeze time: the matching jumper wire illuminates on the SVG board-to-screen diagram while the timing strip displays exact high/low logic levels across CS, SCLK, MOSI, DC, and LED.',
      },
    ],
    keyTakeaways: [
      'CS is active-low: LOW means the display is actively listening.',
      'DC=0 means command byte (e.g., 0x2C RAMWR); DC=1 means pixel data.',
      'Headless mode replaces SPI packets with USB CDC ASCII bytes + 0x0A.',
    ],
    dailyTools: ['Logic Analyzer', 'curl / HTTP Client', 'Browser Network Tab', 'HTTP / fb1 Lens'],
    dailyWorkflowTip:
      'Use the built-in HTTP /dev/fb0 & /dev/fb1 server with `curl` or a browser tab on your LAN to inspect live screens remotely—even on headless boards with no physical LCD attached.',
    example: {
      title: 'Encode SPI command constants',
      mode: 'lisp',
      code: `; Ch.06 — SPI RAMWR packet trace
(define caset 42)   ; 0x2A
(define ramwr 44)   ; 0x2C
(emit (. caset (. ramwr ())))`,
      expectedOutput: ['(42 44)'],
      caption: 'Stores decimal equivalents of CASET (0x2A) and RAMWR (0x2C).',
    },
    links: [
      { label: 'Open Sim Logic Analyzer', kind: 'ide', ideTab: 'trace' },
      { label: 'Open HTTP / fb1', kind: 'ide', ideTab: 'http' },
    ],
    legacyIds: ['calc-ch06-tracing'],
    guideLabId: 'lab-07-sim-trace',
  },
  {
    id: 'book-15-sram-dma',
    partId: 'part-4',
    number: '15',
    title: 'SRAM Budgets, Strip DMA & Q16.16 Parity',
    subtitle: 'Fitting smooth UI rendering comfortably inside 512 KB internal SRAM.',
    readTime: '5 min',
    formula: '240×16×2 B = 7.5 KB (vs 115.2 KB full frame)',
    diagram: 'calc-dma-ram',
    diagramCaption: '16-row Strip DMA reduces display SRAM usage by over 85% while keeping frame rendering smooth.',
    sections: [
      {
        heading: 'Why full RGB565 framebuffers hurt SRAM',
        body: 'A full 320×240 RGB565 framebuffer consumes 153.6 KB — nearly a third of the ESP32-S3 internal 512 KB SRAM before Wi-Fi or stacks. Streaming in 16-row DMA strips cuts RAM to just 10.0 KB (7.5 KB for ST7789 240×240) with zero visual tearing.',
      },
      {
        heading: 'Bit-identical math with Q16.16 ASR',
        body: 'For scaled calculations and standing waves, `q16_mul_asr` uses arithmetic shift right (`>> 16`). Repeating `0.5` three times on `1.0` produces exact golden `0x00002000` (8192 = 0.125) on both the browser VM and ESP32-S3 silicon.',
      },
    ],
    keyTakeaways: [
      '16-row Strip DMA cuts display SRAM usage by over 93%.',
      'SSD1306 monochrome OLED needs only 1.0 KB for the entire 128×64 screen.',
      'Q16.16 arithmetic eliminates cross-platform floating-point drift.',
    ],
    dailyTools: ['pio run -t size', 'ESP32 Heap Tracer', 'HWA Edit Lens', 'Workbench'],
    dailyWorkflowTip:
      'Always check the SRAM budget bar in Studio 5D alongside `pio run -t size` in your terminal so Wi-Fi, 6NF storage, and DMA strips leave at least 25% safety headroom.',
    example: {
      title: 'Verify damp.qcnl golden contraction',
      mode: 'lisp',
      code: `; Ch.07 — exact 0x10000 -> 0x2000 check
(define (smul x s) (/ (* x s) 65536))
(emit (smul (smul (smul 65536 32768) 32768) 32768))`,
      expectedOutput: ['8192'],
      caption: 'Produces 8192 (0x00002000), matching the ESP32-S3 serial oracle.',
    },
    links: [
      { label: 'Open HWA Edit Lens', kind: 'ide', ideTab: 'hwa' },
      { label: 'Run in Workbench', kind: 'workbench' },
    ],
    legacyIds: ['calc-ch07-dma'],
  },
  {
    id: 'book-16-flash-zip',
    partId: 'part-4',
    number: '16',
    title: 'Shipping Daily: Export ZIP, Git, CI & USB Flashing',
    subtitle: 'Handing off a clean Studio 5D build to PlatformIO, VS Code, Git, and physical ESP32-S3 hardware.',
    readTime: '4 min',
    formula: 'Studio 5D ZIP → unzip → git commit → pio run -t upload → pio device monitor',
    diagram: 'calc-flash-pkg',
    diagramCaption: 'One click packs a deterministic PlatformIO project with C++17 firmware, Lisp/ASM, 6NF data, and 5D trace.',
    sections: [
      {
        heading: 'What goes inside the flash ZIP',
        body: 'Clicking Download Flash Package (.zip) in the IDE builds a real PKZIP archive containing src/main.cpp, platformio.ini, CMakeLists.txt, partitions.csv, logic/app.lisp, logic/app.asm, docs/wiring.txt, and README.md.',
      },
      {
        heading: 'Going from browser simulator to silicon',
        body: 'Unzip the archive, connect your ESP32-S3 over USB, run `pio run -t upload`, and open the serial monitor at 115200 baud. Type `damp` or `status` to verify bit-exact parity with everything you just traced in the browser.',
      },
      {
        heading: 'Closing the loop with everyday engineering tools',
        body: 'Unzip the exported bundle into your Git workspace, open it in VS Code with the PlatformIO extension, run `pio run -t upload`, and watch boot telemetry on `pio device monitor` (115200 baud) or the built-in Web Serial dialog. When requirements evolve, update the design in Studio 5D and re-export cleanly.',
      },
    ],
    keyTakeaways: [
      'Always double-check GPIO assignments in docs/wiring.txt before applying power.',
      'Use USB CDC baud 115200 to inspect STAS, HQ6T, and BAN3 boot messages.',
      'Iterate safely in the IDE trace view first, then re-export and flash.',
      'Studio 5D complements—rather than replaces—Git, VS Code, PlatformIO, and CI.',
    ],
    dailyTools: ['VS Code', 'PlatformIO CLI', 'Git & CI', 'USB Serial Monitor (115200)'],
    dailyWorkflowTip:
      'Run `pio run -t upload && pio device monitor -b 115200` right after unzipping your Studio 5D package, and verify that the serial boot checksum matches Studio 5D.',
    example: {
      title: 'Final calculator parity check',
      mode: 'lisp',
      code: `; Ch.08 — ready-to-flash sanity check
HWA := (. asm (. Qt<T> (. lisp ())))
(emit HWA)
(emit (* 6 7))
(emit 8192)`,
      expectedOutput: ['(asm Qt<T> lisp)', '42', '8192'],
      caption: 'Confirms HWA spine, calculator math, and golden Q16.16 contraction.',
    },
    links: [
      { label: 'Open Flash ZIP Inspector', kind: 'ide', ideTab: 'package' },
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Complete Lab 08', kind: 'ide', ideTab: 'guide' },
    ],
    legacyIds: ['calc-ch08-flash'],
    guideLabId: 'lab-08-kit-flash',
  },

  // ── PART V: CQNL_NET A|B Walkthrough (From Untitled ()) ────────────────
  {
    id: 'book-17-cqnlnet-boot',
    partId: 'part-5',
    number: '17',
    title: 'Start at Untitled (): Planning the CQNL_NET A|B Split',
    subtitle: 'Reset Studio 5D to empty () stasis and map out two cooperating ESP32-S3 projects.',
    readTime: '5 min',
    formula: 'Untitled ()  →  Node A (Display Hub · fb1)  ↔  Node B (Headless Edge · fb0 + HTTP)',
    diagram: 'cqnlnet-overview',
    diagramCaption: 'Two independent Studio 5D projects communicate over Wi-Fi CH6 + BLE CH37 using fixed 64-byte EPOC 44:16:4 frames.',
    sections: [
      {
        heading: 'Why two small projects beat one monolith',
        body: 'In a traditional networked lab, one box carries a heavy OS, relational database, scripting runtime, and web server. With CQNL_NET A|B, you build two separate zero-heap Studio 5D projects starting from the exact same Untitled () floor: Node A handles the ST7789 240×240 operator HUD and 6NF store, while Node B runs headless with an HTTP /status console and variable status reporter.',
      },
      {
        heading: 'Always establish a clean () baseline first',
        body: 'Before placing a single Qt<T> widget or Lisp definition, click New () in the Studio 5D header. Confirm the left rail reports 0 Qt<T>, 0 Sensors, 0 Handlers, and 0 6NF Atoms, and verify the chip selector is set to S3. Starting clean ensures every pin, atom, and byte in your final PlatformIO ZIP exists on purpose.',
      },
    ],
    keyTakeaways: [
      'Both CQNL_NET_A and CQNL_NET_B begin from the exact same Untitled () zero-allocation baseline.',
      'Node A targets the ST7789 240×240 display (/dev/fb1); Node B targets Headless (/dev/fb0 + HTTP).',
      'Both nodes share one strict 64-byte EPOC 44:16:4 frame contract over Wi-Fi CH6 and BLE CH37.',
    ],
    dailyTools: ['Studio 5D (TOOL)', 'Git Branches', 'VS Code Workspace', 'Projects Modal'],
    dailyWorkflowTip:
      'Keep both nodes inside one Git monorepo as `nodes/cqnl_net_a/` and `nodes/cqnl_net_b/` so a single pull request can update the shared 64-byte frame header and verify both firmware builds together.',
    walkthroughSteps: [
      {
        tool: 'Studio 5D Header',
        action: 'Click "New ()" to reset the workspace to Untitled () stasis.',
        verify: 'Left rail counts show Qt<T>: 0, Sensors: 0, Handlers: 0, and 6NF Atoms: 0.',
      },
      {
        tool: 'Header Selectors',
        action: 'Confirm the chip dropdown reads "S3" and the display dropdown reads "ST7789" (for Node A).',
        verify: 'Right dock fb1 preview shows a clean 240×240 empty surface with no pin warnings.',
      },
      {
        tool: 'Block Palette',
        action: 'Select "Select (S / 0)" so clicking blocks in the 3D stage inspects them instead of placing voxels.',
        verify: 'The Select button is highlighted blue and clicking the floor never adds unwanted blocks.',
      },
      {
        tool: 'Header Expression',
        action: 'Click inside (. asm (. lisp (. idea "Untitled ()"))) and rename it to "CQNL_NET_A · Display Hub".',
        verify: 'The top expression updates live to reflect Node A’s app identity.',
      },
    ],
    example: {
      title: 'Verify baseline () and 64-byte frame budget',
      mode: 'lisp',
      code: `; Ch.17 — Baseline () and 64-byte frame budget
(define frame_b (+ 44 (+ 16 4)))
(emit ())
(emit frame_b)`,
      expectedOutput: ['()', '64'],
      caption: 'Confirms empty () emits cleanly and the EPOC 44:16:4 frame sums to exactly 64 bytes.',
    },
    links: [
      { label: 'Open Studio 5D (TOOL)', kind: 'ide', ideTab: 'studio' },
      { label: 'Open CQNL_NET A|B Proof', kind: 'cqnlnet', mode: 'workbench' },
    ],
  },
  {
    id: 'book-18-cqnlnet-node-a-ui',
    partId: 'part-5',
    number: '18',
    title: 'Node A UI: Nested Qt<T> Layout & Live Block Faces',
    subtitle: 'Compose the ST7789 240×240 Display Hub screen with radio widgets, gauges, and action buttons.',
    readTime: '6 min',
    formula: 'QVBoxLayout(228×228) → [QHBoxLayout hdr · QGridLayout 2×2 stats · QHBoxLayout actions]',
    diagram: 'cqnlnet-node-a-ui',
    diagramCaption: 'Every container and widget in Node A maps 1:1 to zero-moc C++17 layout structs and /dev/fb1 pixels.',
    sections: [
      {
        heading: 'Nest static containers instead of magic pixel coordinates',
        body: 'In the Qt<T>. lens, start with a root QVBoxLayout (`nm2_root`, 228×228). Nest three clean bands inside it: a top QHBoxLayout header (`QLabel` title + `QStatusLed` link indicator), a 2×2 QGridLayout (`QWiFiClient` CH6, `QBleGatt` CH37 `0x4351`, `QProgressBar` link SNR, `QLCDNumber` 64B fragment counter), and a bottom QHBoxLayout button row (`Beacon`, `Sync 6NF`).',
      },
      {
        heading: 'Validate live on Studio 5D block faces and /dev/fb1',
        body: 'Return to Studio 5D and notice every Qt<T> and sensor block renders a live preview card right on its 3D face. Double-click a container block to step into its internal 5D floor, or click `/dev/fb*` in the header to compare the `/dev/fb0` provenance heartbeat side by side against your `/dev/fb1` Display Hub screen.',
      },
    ],
    keyTakeaways: [
      'A 3-band nested layout fits 240×240 ST7789 screens cleanly with zero clipping or manual overlap.',
      'Binding `hw_wifi_sta` and `hw_ble_gatt` directly to Qt<T> widgets enables automatic pin-safety checks.',
      'Strip DMA (16 rows of RGB565) uses only 7,680 bytes per buffer, preserving SRAM for Wi-Fi and 6NF.',
    ],
    dailyTools: ['Qt<T>. Lens', 'Studio 5D Block Faces', '/dev/fb* Modal', 'Browser DevTools'],
    dailyWorkflowTip:
      'Keep your container hierarchy shallow (2–3 levels max) so both the generated `src/qt_layout.h` header and the physical ST7789 redraw pass stay fast and easy to read.',
    walkthroughSteps: [
      {
        tool: 'Qt<T>. Lens',
        action: 'Add root QVBoxLayout "Display Hub Root" (id: nm2_root, 228×228, pad: 4, gap: 4) on ST7789.',
        verify: 'The 240×240 canvas frames the root container neatly inside the screen bezel.',
      },
      {
        tool: 'Qt<T>. Lens',
        action: 'Nest QHBoxLayout "NM2 Header" with QLabel "NM2 · CQNL_NET_A" and QStatusLed "CQNL OK".',
        verify: 'Header bar renders cleanly at the top with a green link LED.',
      },
      {
        tool: 'Qt<T>. Lens',
        action: 'Nest 2×2 QGridLayout "RF & Puddle Stats" with QWiFiClient (CH6), QBleGatt (CH37), QProgressBar (94), and QLCDNumber (0005).',
        verify: 'All four tiles align in a crisp 2×2 grid with zero overlapping labels.',
      },
      {
        tool: 'Qt<T>. Lens',
        action: 'Nest QHBoxLayout "Beacon Actions" with two QPushButtons: "Beacon" (id: nm2_btn_beacon) and "Sync 6NF" (id: nm2_btn_sync).',
        verify: 'Applying to IDE updates the live App View in Studio 5D’s right-hand "fb1" dock tab.',
      },
      {
        tool: '/dev/fb* Modal',
        action: 'Click "/dev/fb*" in the Studio 5D header to validate both /dev/fb0 (state heartbeat) and /dev/fb1 (Display Hub UI).',
        verify: 'Both framebuffers render cleanly with zero clipped widgets or reserved-pin errors.',
      },
    ],
    example: {
      title: 'Compute ST7789 pixel area & 16-row DMA strip size',
      mode: 'lisp',
      code: `; Ch.18 — ST7789 240x240 display & 16-row DMA strip (RGB565)
(define w 240)
(define h 240)
(define strip_rows 16)
(define strip_bytes (* (* w strip_rows) 2))
(emit (* w h))
(emit strip_bytes)`,
      expectedOutput: ['57600', '7680'],
      caption: '57,600 total pixels rendered through compact 7,680-byte RGB565 DMA strips.',
    },
    links: [
      { label: 'Load Node A in Studio 5D', kind: 'cqnlnet', mode: 'node_a' },
      { label: 'Open Qt<T>. Lens', kind: 'ide', ideTab: 'wysiwyg' },
    ],
  },
  {
    id: 'book-19-cqnlnet-node-a-logic',
    partId: 'part-5',
    number: '19',
    title: 'Node A Logic, FSM Handlers & 6NF Atom Store',
    subtitle: 'Wire Beacon/Sync buttons to compiled Lisp handlers and seed zero-NULL temporal telemetry.',
    readTime: '6 min',
    formula: 'BOOT --[Beacon]--> JOINED_CQNL_NET --[Sync 6NF]--> REPORT_RX  ⇒  8 × 6NF atoms',
    diagram: 'cqnlnet-fsm',
    diagramCaption: 'Every Node A button click runs compiled VM bytecode, advances the FSM, and writes an atomic 6NF fact.',
    sections: [
      {
        heading: 'Write deterministic Node A logic right inside Studio 5D',
        body: 'In Studio 5D’s resizable right-hand Code dock (Lisp tab), enter Node A’s identity (`node_id 26`), radio channels (`wifi_ch 6`, `ble_ch 37`), SNR (`snr_db 26`), and frame math (`frame_bytes 64`, `frags_rx 5`, `report_bytes 168`). Clicking Run compiles the code live into ASM and updates the `fb0` checksum immediately.',
      },
      {
        heading: 'Attach two FSM transitions and seed 8 atomic 6NF facts',
        body: 'Open the FSM lens to wire `Beacon` (`BOOT → JOINED_CQNL_NET`, emits `64`, logs `cqnl_peer.link_state`) and `Sync 6NF` (`JOINED_CQNL_NET → REPORT_RX`, emits `168`, logs `nm2_report.crc_status = CRC_OK_168B`). Then seed the 8 baseline 6NF atoms (`cqnl_node`, `cqnl_link`, `cqnl_report`) so every attribute lives in its own irreducible tuple with zero NULL columns.',
      },
    ],
    keyTakeaways: [
      'One Lisp program drives both the browser VM trace and Node A’s exported firmware logic.',
      'FSM handlers connect UI buttons directly to state transitions and 6NF writes with zero boilerplate.',
      'Seeding 8 atomic 6NF tuples replaces wide relational tables and keeps history replayable.',
    ],
    dailyTools: ['Studio 5D Code Dock', 'FSM Lens', '6NF Lens', 'Git Diff'],
    dailyWorkflowTip:
      'Test both FSM transitions in the browser (`Beacon` then `Sync 6NF`) and verify the 6NF atom count climbs before exporting `data/dataset.6nf.json` to your repo.',
    walkthroughSteps: [
      {
        tool: 'Studio 5D · Code Dock',
        action: 'Open the right-hand "Code" → "Lisp" tab, paste the Node A Lisp snippet below, and click "Run".',
        verify: 'Console prints OUT 26 · 64 · 320 · 168 · (cqnl_net hub joined) with 0 errors.',
      },
      {
        tool: 'FSM Lens',
        action: 'Add handler "Wi-Fi/BLE Beacon Join" on `nm2_btn_beacon` (onClick): BOOT → JOINED_CQNL_NET, emit 64, db_put `cqnl_peer / CQNL_NET_B / link_state`.',
        verify: 'State diagram shows BOOT transitioning cleanly into JOINED_CQNL_NET.',
      },
      {
        tool: 'FSM Lens',
        action: 'Add handler "Sync 6NF Report" on `nm2_btn_sync` (onClick): JOINED_CQNL_NET → REPORT_RX, emit 168, db_put `nm2_report / msg_101 / crc_status`.',
        verify: 'Clicking Fire advances FSM to REPORT_RX and writes `CRC_OK_168B` to 6NF.',
      },
      {
        tool: '6NF Lens',
        action: 'Verify/add the 8 atoms for `cqnl_node` (role, wifi_ch, ble_adv_ch), `cqnl_link` (protocol, rssi_dbm, snr_db), and `cqnl_report` (bytes, crc_ok).',
        verify: '6NF table shows 8 active datums with validToEpoch = null and 0 NULL cells.',
      },
    ],
    example: {
      title: 'CQNL_NET_A · Display Hub Lisp program',
      mode: 'lisp',
      code: `; Ch.19 — CQNL_NET_A · Display Hub (ESP32-S3 + ST7789)
(define node_id 26)
(define wifi_ch 6)
(define ble_ch 37)
(define snr_db 26)
(define frame_bytes (+ 44 (+ 16 4)))
(define frags_rx 5)
(define report_bytes 168)
(emit node_id)
(emit frame_bytes)
(emit (* frags_rx frame_bytes))
(emit report_bytes)
(emit (if (>= snr_db 12) (list 'cqnl_net 'hub 'joined) (list 'adv 'scan)))`,
      expectedOutput: ['26', '64', '320', '168', '(cqnl_net hub joined)'],
      caption: 'Exact Node A Lisp logic matching buildCqnlNetProjectBundle("node_a").',
    },
    links: [
      { label: 'Load Node A in Studio 5D', kind: 'cqnlnet', mode: 'node_a' },
      { label: 'Open FSM Lens', kind: 'ide', ideTab: 'handlers' },
      { label: 'Open 6NF Lens', kind: 'ide', ideTab: 'datastore' },
    ],
  },
  {
    id: 'book-20-cqnlnet-node-b-headless',
    partId: 'part-5',
    number: '20',
    title: 'Node B (Headless Edge): Building Without a Screen',
    subtitle: 'Create a second clean Untitled () project configured for Headless + HTTP /status telemetry.',
    readTime: '6 min',
    formula: 'New ()  →  profile: headless  →  /dev/fb0 provenance + HTTP :80 /status + 44:16:4 TX',
    diagram: 'cqnlnet-node-b-http',
    diagramCaption: 'With no physical LCD attached, Node B stays visible via /dev/fb0 heartbeat provenance and its HTTP /status console.',
    sections: [
      {
        heading: 'Save Node A, then start fresh at New () for Node B',
        body: 'Open Projects in the top bar and save your finished Node A snapshot as `CQNL_NET_A · Display Hub`. Next, click `New ()`, switch the display profile selector from `ST7789` to **`Headless`**, and rename the header expression to `CQNL_NET_B · Headless Edge`. Notice Studio 5D automatically re-binds display output to `/dev/fb0` provenance so nothing expects SPI display pins.',
      },
      {
        heading: 'Three headless bindings replace an entire rack stack',
        body: 'Node B only needs three virtual/network widgets: `QWiFiClient` (`sra_wifi_ap`, CH6), `QBleGatt` (`sra_ble_adv`, CH37 `0x4351`), and `QHttpRequest` (`sra_webmin_http`, `/status` on port 80). Pair them with Node B’s Lisp reporter (`node_id 43`, `http_port 80`, `payload_bytes 168`, `chunk_cap 40`, `frags_tx 5`) and FSM transitions `BOOT → JOINED_CQNL_NET → REPORT_TX`.',
      },
    ],
    keyTakeaways: [
      'Switching to the `headless` profile saves full display SRAM and frees SPI pins safely.',
      '`/dev/fb0` stays active even on headless boards as a live cryptographic heartbeat mirror.',
      'Any browser or `curl http://<node-b>/status` call inspects Node B without an attached LCD.',
    ],
    dailyTools: ['Projects Modal', 'HTTP / fb1 Lens', 'curl', 'Browser Network Tab'],
    dailyWorkflowTip:
      'On real bench setups, keep `curl -s http://<node-b-ip>/status | jq` open in a terminal while you walk Node A around the room to watch RSSI and packet counts respond live.',
    walkthroughSteps: [
      {
        tool: 'Projects Modal',
        action: 'Save Node A first, then click "New ()" to return to a clean Untitled () canvas.',
        verify: 'Node A appears in Saved Projects; active workspace is empty again.',
      },
      {
        tool: 'Header Selectors',
        action: 'Change display profile to "Headless" and rename the header expression to "CQNL_NET_B · Headless Edge".',
        verify: 'Header status changes to headless and bind target shifts to /dev/fb0.',
      },
      {
        tool: 'Qt<T>. Lens',
        action: 'Add three bindings: QWiFiClient ("Edge Wi-Fi CH6"), QBleGatt ("Edge BLE CH37"), and QHttpRequest ("HTTP /status").',
        verify: 'All three appear in the widget list with zero SPI display pin warnings.',
      },
      {
        tool: 'Studio 5D · Code Dock',
        action: 'Paste the Node B Lisp program below into the Code → Lisp tab and click "Run".',
        verify: 'Console prints OUT 43 · 80 · 64 · 5 · (edge http cqnl_net_tx).',
      },
      {
        tool: 'FSM Lens',
        action: 'Wire `sra_wifi_ap` (BOOT → JOINED_CQNL_NET) and `sra_webmin_http` (JOINED_CQNL_NET → REPORT_TX, emit 200).',
        verify: 'Firing both transitions logs `tx_frames = 5x64B` into the 6NF store.',
      },
    ],
    example: {
      title: 'CQNL_NET_B · Headless Edge Lisp program',
      mode: 'lisp',
      code: `; Ch.20 — CQNL_NET_B · Headless Edge + HTTP
(define node_id 43)
(define http_port 80)
(define payload_bytes 168)
(define chunk_cap 40)
(define frame_bytes (+ 44 (+ 16 4)))
(define frags_tx (+ (/ payload_bytes chunk_cap) 1))
(emit node_id)
(emit http_port)
(emit frame_bytes)
(emit frags_tx)
(emit (list 'edge 'http 'cqnl_net_tx))`,
      expectedOutput: ['43', '80', '64', '5', '(edge http cqnl_net_tx)'],
      caption: 'Exact Node B Lisp logic matching buildCqnlNetProjectBundle("node_b").',
    },
    links: [
      { label: 'Load Node B in Studio 5D', kind: 'cqnlnet', mode: 'node_b' },
      { label: 'Open HTTP / fb1 Lens', kind: 'ide', ideTab: 'http' },
    ],
  },
  {
    id: 'book-21-cqnlnet-epoc-frame',
    partId: 'part-5',
    number: '21',
    title: 'EPOC 44:16:4 Wire Frame & Dual-Core Specialists',
    subtitle: 'Promote both nodes from single () scope to Planet (4/4) and seal the exact 64-byte packet layout.',
    readTime: '6 min',
    formula: 'sizeof(CqnlNetFrame64) == 44B (4B hdr + 40B UTF-8) + 16B selfState + 4B bind  =  64B',
    diagram: 'cqnlnet-frame-64',
    diagramCaption: 'Every byte of the 64-byte EPOC frame has a fixed role, verified at compile time with static_assert.',
    sections: [
      {
        heading: 'Map each node onto 4 parallel EPOC specialists',
        body: 'Switch the Scope dropdown in the IDE bar from `()` to **`Planet (4/4)`** and open the **`EPOC`** lens. Node A splits work across Core 0 (`Hub_WifiBle`, `Hub_44_16_4`) and Core 1 (`Hub_6nfDB`, `Hub_BeaconUI`). Node B mirrors it cleanly with Core 0 (`Edge_WifiBle`, `Edge_ReportGen`) and Core 1 (`Edge_44_16_4`, `Edge_HttpUI`).',
      },
      {
        heading: 'Why fixed 44:16:4 fragmentation stays zero-heap',
        body: 'Variable-length status reports (up to 320 bytes) never allocate with `malloc`. Node B slices the UTF-8 payload into 40-byte chunks prefixed by a 4-byte fragmentation header (`msgIdLo`, `fragIdx`, `fragTotal`, `chunkLen`) inside the 44-byte workspace lane. Adding the 16-byte quorum state lane and 4-byte thread-bind mask produces an exact 64-byte cache-aligned frame.',
      },
    ],
    keyTakeaways: [
      'A 168-byte report slices into 4 full 40-byte chunks plus an 8-byte tail: 5 frames × 64B = 320B.',
      'EPOC isolates radio, framing, storage, and UI tasks into 4 clear dual-core lanes.',
      '`static_assert(sizeof(CqnlNetFrame64) == 64)` catches ABI drift at C++17 compile time.',
    ],
    dailyTools: ['EPOC Lens', 'UML→Scheme Lens', 'C++17 static_assert', 'Unit Tests'],
    dailyWorkflowTip:
      'Whenever you change a frame field in either node, re-run your unit tests and verify `static_assert(sizeof(CqnlNetFrame64) == 64)` passes for both ESP32-S3 targets.',
    walkthroughSteps: [
      {
        tool: 'IDE Scope Bar',
        action: 'Switch the Scope selector from "()" to "Planet (4/4)" so EPOC schedules all four specialist lanes.',
        verify: 'The badge reads Planet (4/4) with quorum policy set to majority.',
      },
      {
        tool: 'EPOC Lens',
        action: 'Configure Core 0 (Radio + Framer/ReportGen) and Core 1 (6NF/Bridge + Display/HTTP) specialist slots.',
        verify: 'All 4 specialist lanes compile green and display their assigned core/slot indices.',
      },
      {
        tool: 'UML→Scheme Lens',
        action: 'Inspect the 4-class model (WifiBleRadio, CqnlNetFramer, Store/ReportGen, Surface/HTTP) and verify the invariant `(== (+ wsBytes (+ stateBytes bindBytes)) 64)`.',
        verify: 'Contract checks report all invariants passing with zero violations.',
      },
      {
        tool: 'Scope 5D→() Lens',
        action: 'Step one frame pulse downward from 5D Planet through 3D radio, 2D UI, 1D Lisp, down to the 64B seal.',
        verify: 'Oscilloscope trace stays locked and confirms deterministic propagation.',
      },
    ],
    example: {
      title: 'Verify 168B → 5 × 64B fragmentation math',
      mode: 'lisp',
      code: `; Ch.21 — EPOC 44:16:4 fragmentation math
(define payload 168)
(define chunk_cap 40)
(define full_chunks (/ payload chunk_cap))
(define tail_bytes (- payload (* full_chunks chunk_cap)))
(define frags (+ full_chunks (if (> tail_bytes 0) 1 0)))
(emit full_chunks)
(emit tail_bytes)
(emit frags)
(emit (* frags 64))`,
      expectedOutput: ['4', '8', '5', '320'],
      caption: '168 bytes split cleanly into 4 full chunks + 8-byte tail = 5 wire frames (320 bytes total).',
    },
    links: [
      { label: 'Open EPOC Lens', kind: 'ide', ideTab: 'epoc' },
      { label: 'Open UML→Scheme Lens', kind: 'ide', ideTab: 'uml' },
      { label: 'Open Scope 5D→()', kind: 'ide', ideTab: 'oscilloscope' },
    ],
  },
  {
    id: 'book-22-cqnlnet-proof-export',
    partId: 'part-5',
    number: '22',
    title: 'Dual-Node Proof, Export ZIPs & Flashing Two Boards',
    subtitle: 'Prove Node A and Node B together under RF distance and CRC tests, then export and flash both.',
    readTime: '6 min',
    formula: 'Proof (RF ≤ 35m · CRC16 OK)  →  2× PlatformIO ZIP  →  pio run -t upload',
    diagram: 'cqnlnet-dual-export',
    diagramCaption: 'Validate both nodes side by side in CQNL_NET A|B Proof before flashing two physical ESP32-S3 boards.',
    sections: [
      {
        heading: 'Exercise the live dual-node proof before touching hardware',
        body: 'Open **`More ▾ → CQNL_NET A|B`** to run Node A and Node B side by side in the same view. Drag the RF distance slider from `2m` to `60m` (auto-join engages at `≤ 35m`), switch report verbosity between `short`, `standard`, and `diagnostic`, fire a **Stress Burst ×5**, and test CRC tamper rejection. Every report is fragmented into 64-byte 44:16:4 frames, reassembled on Node A, and verified byte-for-byte.',
      },
      {
        heading: 'Export both PlatformIO bundles and flash side by side',
        body: 'When both projects are named `CQNL_NET_*`, clicking **`ZIP`** automatically appends `src/cqnl_net_ab.h` (the shared zero-heap framing header) and `scripts/sra_cqnl_bridge.pl` (a compact 64-byte host relay bridge) alongside `src/main.cpp`, `logic/app.lisp`, `data/dataset.6nf.json`, and `docs/trace_5d.json`. Unzip each archive into its own folder and flash both ESP32-S3 boards over USB.',
      },
    ],
    keyTakeaways: [
      'Both nodes share identical wire framing (`src/cqnl_net_ab.h`) generated directly from Studio 5D.',
      'RF range gating (`<= 35m`), variable fragmentation, and CRC-16 checks are testable before hardware arrives.',
      'Standard `pio run -t upload && pio device monitor -b 115200` closes the loop on physical boards.',
    ],
    dailyTools: ['CQNL_NET A|B Proof', 'PlatformIO CLI', 'Git Monorepo', 'USB Serial Monitor'],
    dailyWorkflowTip:
      'Flash Node B first so its HTTP `/status` console is already advertising on CH6/CH37 when Node A powers on; watch Node A’s ST7789 beacon LED turn green as soon as the handshake seals.',
    walkthroughSteps: [
      {
        tool: 'More ▾ → CQNL_NET A|B',
        action: 'Open the dual-node proof panel and confirm Node A (Display Hub) and Node B (Headless Edge) are both online.',
        verify: 'Phase badge shows JOINED_CQNL_NET at 16m with green CRC-16 verification.',
      },
      {
        tool: 'RF Range & Burst',
        action: 'Drag distance past 35m to watch nodes drop to ADVERTISING, return to 16m, and click "Stress Burst ×5".',
        verify: 'TX and RX frame/byte counters match exactly across all 5 variable-length reports.',
      },
      {
        tool: 'ZIP Export (Both Nodes)',
        action: 'Load Node A in Studio 5D → click "ZIP". Repeat for Node B → click "ZIP".',
        verify: 'Both archives contain `src/cqnl_net_ab.h`, `scripts/sra_cqnl_bridge.pl`, and `docs/trace_5d.json`.',
      },
      {
        tool: 'Terminal / PlatformIO',
        action: 'Unzip each bundle and run `pio run -t upload && pio device monitor -b 115200` on each ESP32-S3.',
        verify: 'Both boards advertise Wi-Fi CH6 + BLE CH37 and match the browser simulation checksums.',
      },
    ],
    example: {
      title: 'Verify RF range join gate (<= 35m, SNR >= 12 dB)',
      mode: 'lisp',
      code: `; Ch.22 — RF range join gate (<= 35m, SNR >= 12dB)
(define dist_m 16)
(define max_range 35)
(define snr_db 26)
(define joined (if (<= dist_m max_range) (if (>= snr_db 12) 'JOINED_CQNL_NET 'ADVERTISING) 'ADVERTISING))
(emit dist_m)
(emit joined)`,
      expectedOutput: ['16', 'JOINED_CQNL_NET'],
      caption: 'Matches estimateRadioMetrics() inside src/engine/cqnl_net_ab.ts.',
    },
    links: [
      { label: 'Open CQNL_NET A|B Proof', kind: 'cqnlnet', mode: 'workbench' },
      { label: 'Load Node A in Studio 5D', kind: 'cqnlnet', mode: 'node_a' },
      { label: 'Load Node B in Studio 5D', kind: 'cqnlnet', mode: 'node_b' },
      { label: 'Inspect ZIP Bundle', kind: 'ide', ideTab: 'package' },
    ],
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
