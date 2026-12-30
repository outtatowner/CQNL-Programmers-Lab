/**
 * Companion Textbook Curriculum:
 * Guides students chapter by chapter through (), (. lisp ()), (. asm ()),
 * Q16.16 fixed point, HWA := (. asm (. Qt<T> (. lisp ()))), (. ASP (. C (. C++ ()))),
 * UI-based HWAs (Simple Calculator), and self&&self[] continuum mechanics.
 */

export type TextbookDiagramId =
  | 'empty-stas'
  | 'cons-spine'
  | 'q16-rails'
  | 'hwa-qt-spine'
  | 'asp-lowering'
  | 'calculator-loop'
  | 'self-manifold';

export interface TextbookExample {
  title: string;
  mode: 'lisp' | 'asm';
  code: string;
  caption: string;
  expectedOutput: string[];
}

export interface TextbookChapter {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  readTime: string;
  formula: string;
  diagram: TextbookDiagramId;
  diagramCaption: string;
  paragraphs: string[];
  keyTakeaways: string[];
  example: TextbookExample;
  tryLabLessonId?: string;
  openUiBuilderPreset?: string;
}

export const TEXTBOOK_CHAPTERS: ReadonlyArray<TextbookChapter> = [
  {
    id: 'ch01-empty-stas',
    number: '01',
    title: 'Foundations: () & STAS Identity',
    subtitle: 'Why every 4dOS computation begins and ends with the empty slot.',
    readTime: '3 min',
    formula: '() → LOADN · STAS (1 ≡ 1)',
    diagram: 'empty-stas',
    diagramCaption: 'NIL terminates right-nested cons spines with zero heap allocation.',
    paragraphs: [
      'Before allocating a single data structure or rendering a pixel to /dev/fb0, a deterministic machine must prove its own baseline. In Lisp that baseline is the empty list (), which lowers to a single LOADN instruction and allocates 0 bytes on the heap.',
      'In the CQNL 1.0 normative kernel, the matching opcode is STAS (wire 0x00). Every admitted .qco bytecode bundle opens by asserting stasis (1 ≡ 1), establishing a clean floor before any mutation or state transition is allowed.',
      'Thinking from () upward keeps programs minimal: data structures are always finite chains that terminate in (), and absence of value never triggers null-pointer crashes.',
    ],
    keyTakeaways: [
      '() costs 0 heap cells and compiles directly to LOADN.',
      'STAS (0x00) verifies identity before execution begins.',
      'Every proper list in the VM terminates in () rather than an unguarded pointer.',
    ],
    example: {
      title: 'Verify zero-allocation ()',
      mode: 'lisp',
      code: `; Chapter 01 — stasis base
(emit ())`,
      caption: 'Runs LOADN, prints (), and leaves heap usage at 0 cells.',
      expectedOutput: ['()'],
    },
    tryLabLessonId: 'empty-unit-stas',
  },
  {
    id: 'ch02-cons-spines',
    number: '02',
    title: 'Homoiconic Cons Spines',
    subtitle: 'Composing (. lisp ()) and (. asm ()) into linked memory cells.',
    readTime: '4 min',
    formula: 'Be <> := (. asm (. lisp ()))',
    diagram: 'cons-spine',
    diagramCaption: 'Inside-out allocation builds (lisp) at 0x1000, then conses asm at 0x1008.',
    paragraphs: [
      'A dotted pair (. a b) constructs one 2-slot cell in memory: car holds the head value a, and cdr holds the tail b. When you nest pairs right-to-left ending in (), you form a proper linked list spine.',
      'Because Lisp evaluates arguments inside-out, (. asm (. lisp ())) first creates cell 0x1000 holding (lisp . ()), then allocates cell 0x1008 holding (asm . 0x1000). The printed form simplifies to (asm lisp).',
      'This single pair mechanic unifies code, ASTs, UI layouts, and machine bindings — the same CONS instruction builds all of them.',
    ],
    keyTakeaways: [
      'car extracts the head; cdr follows the tail pointer to the next cell or ().',
      'Nesting N items creates exactly N linked cons cells.',
      'The notation (. a b) is identical to (cons a b) in this workbench.',
    ],
    example: {
      title: 'Inspect head and tail of (. asm (. lisp ()))',
      mode: 'lisp',
      code: `; Chapter 02 — cons spine decomposition
Be <> := (. asm (. lisp ()))
(emit <>)
(emit (car <>))
(emit (cdr <>))`,
      caption: 'Allocates 2 linked cells and decomposes the head and tail.',
      expectedOutput: ['(asm lisp)', 'asm', '(lisp)'],
    },
    tryLabLessonId: 'compose-bridge',
  },
  {
    id: 'ch03-asm-q16',
    number: '03',
    title: 'Register Machine & Q16.16 Fixed Point',
    subtitle: 'Deterministic arithmetic with zero floating-point drift.',
    readTime: '5 min',
    formula: 'UNITY = 0x10000 · BAN3 = ±0x7000',
    diagram: 'q16-rails',
    diagramCaption: 'All dynamic signals remain clamped inside the symmetric BAN3 sanctuary (±0.4375).',
    paragraphs: [
      'High-level Lisp compiles down to a small register machine with explicit instructions: LOADN, LOADS, LOADI, MOV, ADD, SUB, MUL, DIV, CONS, PRINT, and HALT. Hand-assembling a pair reveals there is no hidden magic behind cons.',
      'For continuous signals in 4dOS, IEEE-754 floats are replaced by signed Q16.16 integers where 1.0 = 65536 (0x00010000) and 0.5 = 32768 (0x00008000). Every step stays bit-identical across hardware.',
      'The BAN3 clamp caps energy and wave amplitudes inside ±0x7000 (±28672, or ±0.4375), preventing runaway oscillation in both the standing-wave kernel and /dev/fb0 transposer.',
    ],
    keyTakeaways: [
      'Q16.16 multiply scales two values and divides by 65536 (arithmetic shift right 16).',
      'Applying 0.5 three times to 1.0 gives exact golden damp.qcnl output: 8192 (0x2000).',
      'BAN3 (±0x7000) acts as a hard hardware safety rail.',
    ],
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
      caption: 'Directly emits one heap cell containing (asm) without the Lisp compiler.',
      expectedOutput: ['(asm)'],
    },
    tryLabLessonId: 'build-asm-pair',
  },
  {
    id: 'ch04-hwa-qt',
    number: '04',
    title: 'Interposing Qt<T> Between ASM & Lisp',
    subtitle: 'Adding zero-moc UI capability to HWA without breaking determinism.',
    readTime: '5 min',
    formula: 'HWA := (. asm (. Qt<T> (. lisp ())))',
    diagram: 'hwa-qt-spine',
    diagramCaption: 'Qt<T> sits at cadr, mediating typed onChanged events between ASM and Lisp.',
    paragraphs: [
      'When you want a Lisp program to drive a real graphical interface, coupling symbolic code directly to raw framebuffer bytes creates brittle state. Instead, interpose a typed Qt<T> cell at cadr between asm and lisp.',
      'In the attached qt_mocless headers, QtHost<T> provides typed value storage and onChanged callbacks with zero Qt meta-object compiler (moc) overhead. HolonMesh<T, 256> stores its backing array as hwa (never slots, because slots is defined as a no-op macro).',
      'Tagged with MAGIC_HQ6T (0x48513654) and TAG_HOLON_QT6_T (0xA1C0), this middle cell maps self[] slots to an 8×8 = 64 patch /dev/fb0 carrier while keeping Lisp homoiconic and inspectable.',
    ],
    keyTakeaways: [
      'HWA := (. asm (. Qt<T> (. lisp ()))) allocates 3 linked cells: asm → Qt<T> → lisp → ().',
      'car (cdr HWA) always extracts the interposed Qt<T> layer.',
      'QtHost<T> keeps the exact same widget semantics whether compiled header-only or with HAS_REAL_QT6.',
    ],
    example: {
      title: 'Interpose Qt<T> inside HWA',
      mode: 'lisp',
      code: `; Chapter 04 — 3-cell HWA with Qt<T>
HWA := (. asm (. Qt<T> (. lisp ())))
(emit HWA)
(emit (car (cdr HWA)))
(emit (cdr (cdr HWA)))`,
      caption: 'Prints the full spine, isolates Qt<T> at cadr, and inspects (lisp).',
      expectedOutput: ['(asm Qt<T> lisp)', 'Qt<T>', '(lisp)'],
    },
    tryLabLessonId: 'hwa-asm-qt-lisp',
  },
  {
    id: 'ch05-asp-lowering',
    number: '05',
    title: 'The Lowering Chain: ASP → C → C++',
    subtitle: 'How high-level intent descends cleanly to bare-metal 4dOS structs.',
    readTime: '4 min',
    formula: '(. ASP (. C (. C++ ())))',
    diagram: 'asp-lowering',
    diagramCaption: 'Each stage preserves magic headers, BAN3 clamps, and deterministic memory layout.',
    paragraphs: [
      'Not every part of a 4dOS workstation runs inside the Lisp VM. Performance-critical drivers and hardware bridges follow a four-stage lowering chain: (. ASP (. C (. C++ ()))).',
      'Stage 0 (ASP) declares constants and MMIO bases (0x4000E000 control window, 0x4000E400 spec gate). Stage 1 (C ABI) lowers those declarations into fixed-width int32_t structs and ban3_clamp(). Stage 2 (C++17) wraps the structs inside header-only QtHost<T> and HolonMesh<T, 256>.',
      'Finally, Stage 3 binds the lowered chain back into Lisp so students can inspect, execute, and verify the entire vertical slice from one screen.',
    ],
    keyTakeaways: [
      'Every lowering stage preserves identical constants (HQ6T, 0xA1C0, 4dOS, MMIO 0x4000E000).',
      'C stays freestanding with fixed-width integer structs and no heap allocator.',
      'C++17 provides typed UI reactivity via QtHost<T> without running moc.',
    ],
    example: {
      title: 'Bind lowering chain & /dev/fb0 surface',
      mode: 'lisp',
      code: `; Chapter 05 — vertical lowering slice
chain := (. ASP (. C (. C++ ())))
surface := (. Qt<T> (. /dev/fb0 ()))
(emit chain)
(emit surface)`,
      caption: 'Verifies both the lowering spine and the Qt<T>-wrapped /dev/fb0 target.',
      expectedOutput: ['(ASP C C++)', '(Qt<T> /dev/fb0)'],
    },
    tryLabLessonId: 'hwa-asp-qt-fb0',
  },
  {
    id: 'ch06-ui-calculator',
    number: '06',
    title: 'Case Study: UI-Based HWA Calculator',
    subtitle: 'Turning user button presses into live Lisp → ASM VM evaluations.',
    readTime: '5 min',
    formula: 'Click → Lisp (op a b) → ASM → Qt<T> Display',
    diagram: 'calculator-loop',
    diagramCaption: 'Every = press runs a real Lisp program through compileLispToAsm, assemble, and runVM.',
    paragraphs: [
      'A UI-based HWA declares a widget tree (display, buttons, sliders, toggles) alongside its symbolic HWA spine. Each interactive event emits a concise Lisp action expression that flows through the exact same compiler and register machine you studied in Chapters 2 and 3.',
      'In the Simple Calculator preset, tapping 6, ×, 7, = builds (* 6 7), wraps it inside HWA := (. asm (. Qt<T> (. lisp ()))), compiles it to ASM, runs it on the VM, and writes the returned result (42) back into the Qt<T> display slot.',
      'Division by zero is explicitly guarded and surfaces ERR: /0 cleanly instead of crashing the runtime. Try customizing widgets or exporting C++/C/ASP code directly inside the UI Builder tab.',
    ],
    keyTakeaways: [
      'UI widgets are declarative data — just another Lisp list bound inside HWA.',
      'Every button press compiles cleanly down to register-machine ops with cycle counts.',
      'Students can export any custom UI HWA straight to Lisp, ASM, C++17, C ABI, or ASP.',
    ],
    example: {
      title: 'Calculator expression inside HWA',
      mode: 'lisp',
      code: `; Chapter 06 — calculator VM dispatch
HWA := (. asm (. Qt<T> (. lisp ())))
(define result (+ (* 6 7) 0))
(emit HWA)
(emit result)`,
      caption: 'Evaluates (* 6 7) and emits both the HWA spine and 42.',
      expectedOutput: ['(asm Qt<T> lisp)', '42'],
    },
    openUiBuilderPreset: 'calculator',
  },
  {
    id: 'ch07-self-manifold',
    number: '07',
    title: 'Self-Reference: self&&self[] & Next Steps',
    subtitle: 'Folding user queries () through 256 slots and 5D→1D HWA projections.',
    readTime: '4 min',
    formula: '*→self→* · self := (. self (. * ()))',
    diagram: 'self-manifold',
    diagramCaption: 'Any query () fills self[256] and projects coherently across 5D, 4D, 3D, 2D, and 1D.',
    paragraphs: [
      'The landing screen ties every concept together: any user query () deterministically populates a 256-slot self[] container, computes tri-state (0|1|U) atomics and palindromic seals, and renders pure-vector projections from aperiodic 5D lattices down to 1D continuum curves.',
      'Stepping *→self→* emits a wildcard token, assigns * := self, and folds self := (. self (. * ())) — demonstrating bounded self-reference with zero runaway allocation.',
      'Open the Qt<T> UI drawer on self&&self[] to inspect the live 8×8 /dev/fb0 patch surface, adjust Phase Δ and Permeability sliders, and watch the standing wave ψ- = ban3(bwd - (fwd >> 1)) respond in real time.',
    ],
    keyTakeaways: [
      'self[256] is deterministic from any query () — the same seed always reproduces the same manifold.',
      'Tri-state 3-valued logic (0, 1, U) preserves explicit uncertainty instead of silent coercion.',
      'Next step: build your own UI HWA in the Studio 5D TOOL and complete the guided labs.',
    ],
    example: {
      title: 'Bounded *→self→* wildcard fold',
      mode: 'lisp',
      code: `; Chapter 07 — self-referential fold
*->self->*
emit *
*:=self
self:=(. self (. * ()))
(emit self)`,
      caption: 'Executes the wildcard echo loop and emits (* self *) followed by (self self).',
      expectedOutput: ['(* self *)', '(self self)'],
    },
    tryLabLessonId: 'wildcard-continuum-loop',
  },
];
