/**
 * Pure-logic UI-Based HWA Generator.
 *
 * Allows students to compose declarative UI widgets (displays, buttons, sliders, toggles, labels),
 * bind them inside `HWA := (. asm (. Qt<T> (. lisp ())))`, evaluate actions (including a full
 * simple calculator) on the real register-machine VM, and emit runnable artifacts across:
 *   Lisp -> ASM -> C ABI (4dOS MMIO) -> C++17 moc-less QtHost<T> -> ASP
 */

import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import {
  BAN3,
  MAGIC_4DOS,
  MAGIC_HQ6T,
  MMIO_BASE,
  MMIO_SPEC_GATE,
  PATCH_GRID,
  TAG_HOLON_QT6_T,
  WAVE_N,
} from './qt_bridge';
import { hex16, hex32 } from './cqnl';
import type { CompileError } from './types';

export type UiWidgetKind = 'display' | 'button' | 'slider' | 'toggle' | 'label';
export type UiHwaTarget = 'lisp' | 'asm' | 'cpp' | 'c' | 'asp';

export interface UiWidgetNode {
  id: string;
  kind: UiWidgetKind;
  label: string;
  role: string;
  /** Optional Lisp action emitted when interacted with (e.g. "(+ a b)" or "(+ acc 1)") */
  action?: string;
  /** Optional grid group for button pads */
  group?: 'keypad' | 'controls';
  /** Optional styling tone for action buttons */
  tone?: 'default' | 'accent' | 'danger';
  /** Optional initial value for sliders/toggles/displays */
  initialValue?: string;
}

export interface UiHwaSpec {
  id: string;
  name: string;
  summary: string;
  wrapWithQt: boolean;
  includeFb0: boolean;
  columns: number;
  widgets: UiWidgetNode[];
}

export interface UiHwaBundle {
  spec: UiHwaSpec;
  lisp: string;
  asm: string;
  cpp: string;
  c: string;
  asp: string;
  output: string[];
  cycles: number;
  heapCells: number;
  errors: CompileError[];
}

function sanitizeSym(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_]/g, '_');
  return cleaned || 'ui_hwa';
}

export const UI_HWA_PRESETS: ReadonlyArray<UiHwaSpec> = [
  {
    id: 'calculator',
    name: 'Simple Calculator',
    summary: '4-function integer calculator whose = press compiles and executes (+, -, *, /) through (. asm (. Qt<T> (. lisp ()))) on the VM.',
    wrapWithQt: true,
    includeFb0: false,
    columns: 4,
    widgets: [
      { id: 'disp', kind: 'display', label: 'Display', role: 'QLineEdit', initialValue: '0' },
      { id: 'b7', kind: 'button', label: '7', role: 'QPushButton', group: 'keypad', action: '(push 7)' },
      { id: 'b8', kind: 'button', label: '8', role: 'QPushButton', group: 'keypad', action: '(push 8)' },
      { id: 'b9', kind: 'button', label: '9', role: 'QPushButton', group: 'keypad', action: '(push 9)' },
      { id: 'bdiv', kind: 'button', label: '÷', role: 'QPushButton', group: 'keypad', tone: 'accent', action: '(/ a b)' },
      { id: 'b4', kind: 'button', label: '4', role: 'QPushButton', group: 'keypad', action: '(push 4)' },
      { id: 'b5', kind: 'button', label: '5', role: 'QPushButton', group: 'keypad', action: '(push 5)' },
      { id: 'b6', kind: 'button', label: '6', role: 'QPushButton', group: 'keypad', action: '(push 6)' },
      { id: 'bmul', kind: 'button', label: '×', role: 'QPushButton', group: 'keypad', tone: 'accent', action: '(* a b)' },
      { id: 'b1', kind: 'button', label: '1', role: 'QPushButton', group: 'keypad', action: '(push 1)' },
      { id: 'b2', kind: 'button', label: '2', role: 'QPushButton', group: 'keypad', action: '(push 2)' },
      { id: 'b3', kind: 'button', label: '3', role: 'QPushButton', group: 'keypad', action: '(push 3)' },
      { id: 'bsub', kind: 'button', label: '−', role: 'QPushButton', group: 'keypad', tone: 'accent', action: '(- a b)' },
      { id: 'bclr', kind: 'button', label: 'C', role: 'QPushButton', group: 'keypad', tone: 'danger', action: '(reset 0)' },
      { id: 'b0', kind: 'button', label: '0', role: 'QPushButton', group: 'keypad', action: '(push 0)' },
      { id: 'bneg', kind: 'button', label: '±', role: 'QPushButton', group: 'keypad', action: '(- 0 cur)' },
      { id: 'badd', kind: 'button', label: '+', role: 'QPushButton', group: 'keypad', tone: 'accent', action: '(+ a b)' },
      { id: 'beq', kind: 'button', label: '=', role: 'QPushButton', group: 'controls', tone: 'accent', action: '(eval expr)' },
    ],
  },
  {
    id: 'counter',
    name: 'State Counter',
    summary: 'Minimal single-register counter demonstrating typed QtHost<T>::onChanged updates backed by Lisp arithmetic.',
    wrapWithQt: true,
    includeFb0: false,
    columns: 3,
    widgets: [
      { id: 'val', kind: 'display', label: 'Count', role: 'QLCDNumber', initialValue: '0' },
      { id: 'dec', kind: 'button', label: '−1', role: 'QPushButton', group: 'keypad', action: '(- cur 1)' },
      { id: 'rst', kind: 'button', label: 'Reset', role: 'QPushButton', group: 'keypad', tone: 'danger', action: '(reset 0)' },
      { id: 'inc', kind: 'button', label: '+1', role: 'QPushButton', group: 'keypad', tone: 'accent', action: '(+ cur 1)' },
    ],
  },
  {
    id: 'fb0-tuner',
    name: 'fb0 Gain Tuner',
    summary: 'Hardware framebuffer tuner binding a BAN3-bounded gain slider and interpose toggle to /dev/fb0.',
    wrapWithQt: true,
    includeFb0: true,
    columns: 2,
    widgets: [
      { id: 'hdr', kind: 'label', label: '8×8 /dev/fb0 Carrier', role: 'QLabel' },
      { id: 'gain', kind: 'slider', label: 'Gain (BAN3)', role: 'QSlider', initialValue: '64' },
      { id: 'guard', kind: 'toggle', label: 'BAN3 Guard', role: 'QCheckBox', initialValue: 'true' },
      { id: 'emit', kind: 'button', label: 'Step Frame', role: 'QPushButton', group: 'controls', tone: 'accent', action: '(tick-fb0)' },
    ],
  },
];

export function clonePreset(id: string): UiHwaSpec {
  const found = UI_HWA_PRESETS.find((p) => p.id === id) ?? UI_HWA_PRESETS[0];
  return {
    ...found,
    widgets: found.widgets.map((w) => ({ ...w })),
  };
}

function buildLispWidgetList(spec: UiHwaSpec): string {
  const lines = spec.widgets.map((w) => {
    const sym = sanitizeSym(w.id);
    const lbl = w.label.replace(/"/g, '\\"');
    return `  '(${sym} ${w.kind} "${lbl}")`;
  });
  return `(list\n${lines.join('\n')})`;
}

export function generateUiHwaBundle(spec: UiHwaSpec): UiHwaBundle {
  const sym = sanitizeSym(spec.name);
  const widgetCount = spec.widgets.length;
  const widgetList = buildLispWidgetList(spec);

  const qtExpr = spec.wrapWithQt
    ? spec.includeFb0
      ? `(. Qt<T> (. /dev/fb0 ()))`
      : `Qt<T>`
    : `()`;

  const hwaExpr = spec.wrapWithQt
    ? `(. asm (. ${qtExpr} (. lisp ())))`
    : `(. asm (. lisp ()))`;

  // Extra runnable calculator demo expression if preset is calculator
  const demoLine =
    spec.id === 'calculator'
      ? `\n; Sample arithmetic executed on the VM\n(define calc_sample (+ (* 6 7) 0))\n(emit calc_sample)`
      : spec.id === 'counter'
        ? `\n; Sample state step\n(define next_count (+ 0 1))\n(emit next_count)`
        : `\n; BAN3 rail bound\n(define ban3_q16 ${BAN3})\n(emit ban3_q16)`;

  const lisp = `; UI-based HWA: ${spec.name}
; Generated for (. asm (. Qt<T> (. lisp ())))
(define ui_name '${sym})
(define ui_widgets ${widgetList})
(define HWA ${hwaExpr})

(emit HWA)
(emit ui_name)
(emit ${widgetCount})${demoLine}`;

  const compiled = compileLispToAsm(lisp);
  const program =
    compiled.errors.length === 0
      ? assemble(compiled.asm, compiled.lineMap)
      : { instructions: [], labels: {}, sourceText: '', errors: [] };

  const vm =
    compiled.errors.length === 0 && program.errors.length === 0
      ? runVM(createInitialVMState(), program, 4000)
      : createInitialVMState();

  const errors: CompileError[] = [
    ...compiled.errors,
    ...program.errors,
    ...(vm.error ? [vm.error] : []),
  ];

  const fieldLines = spec.widgets
    .slice(0, 12)
    .map((w) => `  // ${w.role}: "${w.label}" (${w.kind})`)
    .join('\n');

  const cpp = `// Header-only moc-less C++17 UI HWA: ${spec.name}
// Chain: (. ASP (. C (. C++ ()))) -> QtHost<T>
#define QT_MOCLESS_LINK "QT6_MOCLESS_PARITY_C++17"
#include <array>
#include <cstdint>
#include <functional>

template <typename T>
struct QtHost {
  T value{};
  std::function<void(const T&)> onChanged;
  void set(const T& next) {
    value = next;
    if (onChanged) onChanged(value);
  }
};

// Member array is named \`hwa\` (NOT \`slots\`, which is a no-op macro).
template <typename T, std::size_t N = 256>
struct HolonMesh {
  std::array<T, N> hwa{};
  uint32_t magic = ${hex32(MAGIC_HQ6T)}u;
  uint16_t tag   = ${hex16(TAG_HOLON_QT6_T)}u;
};

struct ${sym}State {
  int32_t  acc     = 0;
  uint32_t widgets = ${widgetCount}u;
  bool     fb0     = ${spec.includeFb0 ? 'true' : 'false'};
  bool     ban3    = true;
${fieldLines}
};

using ${sym}Qt = QtHost<${sym}State>;
using ${sym}Mesh = HolonMesh<int32_t, 256>;`;

  const c = `/* Freestanding C ABI lowered from ASP for UI HWA: ${spec.name} */
#include <stdint.h>

#define MAGIC_4DOS      ${hex32(MAGIC_4DOS)}u
#define MAGIC_HQ6T      ${hex32(MAGIC_HQ6T)}u
#define TAG_HOLON_QT6_T ${hex16(TAG_HOLON_QT6_T)}u
#define MMIO_BASE       ${hex32(MMIO_BASE)}u
#define MMIO_SPEC_GATE  ${hex32(MMIO_SPEC_GATE)}u
#define BAN3_Q16        ${hex32(BAN3)}

typedef struct {
  uint32_t magic;
  uint16_t tag;
  uint16_t widget_count;
  int32_t  display_val;
  int32_t  fb0_patches[${WAVE_N}]; /* ${PATCH_GRID}x${PATCH_GRID} */
} ${sym}_hwa_frame_t;

int32_t ${sym}_eval_op(int32_t op, int32_t a, int32_t b) {
  switch (op) {
    case 0: return a + b;
    case 1: return a - b;
    case 2: return a * b;
    case 3: return b != 0 ? (a / b) : 0;
    default: return a;
  }
}`;

  const asp = `; Declarative ASP spec for UI HWA: ${spec.name}
.asp_ui_hwa "${sym}"
  .magic       ${hex32(MAGIC_HQ6T)}     ; HQ6T
  .tag         ${hex16(TAG_HOLON_QT6_T)}         ; TAG_HOLON_QT6_T
  .mmio_base   ${hex32(MMIO_BASE)}     ; 4dOS control window
  .widgets     ${widgetCount}
  .qt_wrap     ${spec.wrapWithQt ? 'true' : 'false'}
  .fb0_bind    ${spec.includeFb0 ? 'true' : 'false'}
  .lower_to    (. C (. C++ ()))
.end_asp`;

  return {
    spec,
    lisp,
    asm: compiled.asm,
    cpp,
    c,
    asp,
    output: vm.output,
    cycles: vm.cycles,
    heapCells: vm.heap.length,
    errors,
  };
}

export type CalcOp = '+' | '-' | '*' | '/';

export interface CalcVmResult {
  ok: boolean;
  display: string;
  lispExpr: string;
  asm: string;
  cycles: number;
  heapCells: number;
  error?: string;
}

/**
 * Evaluates a binary calculator operation directly on the real Lisp -> ASM VM.
 * Uses integer arithmetic matching the register-machine ISA.
 */
export function evalCalcOnVm(op: CalcOp, a: number, b: number): CalcVmResult {
  const ai = Math.trunc(a);
  const bi = Math.trunc(b);
  const lispExpr = `(${op} ${ai} ${bi})`;

  if (op === '/' && bi === 0) {
    return {
      ok: false,
      display: 'ERR: /0',
      lispExpr,
      asm: `; Division by zero trapped before emit\n; expr: ${lispExpr}`,
      cycles: 0,
      heapCells: 0,
      error: 'Division by zero',
    };
  }

  const programSrc = `; Calculator action executed inside HWA := (. asm (. Qt<T> (. lisp ())))
HWA := (. asm (. Qt<T> (. lisp ())))
(define result ${lispExpr})
(emit result)`;

  const compiled = compileLispToAsm(programSrc);
  if (compiled.errors.length > 0) {
    return {
      ok: false,
      display: 'ERR',
      lispExpr,
      asm: '',
      cycles: 0,
      heapCells: 0,
      error: compiled.errors[0].message,
    };
  }

  const program = assemble(compiled.asm, compiled.lineMap);
  if (program.errors.length > 0) {
    return {
      ok: false,
      display: 'ERR',
      lispExpr,
      asm: compiled.asm,
      cycles: 0,
      heapCells: 0,
      error: program.errors[0].message,
    };
  }

  const vm = runVM(createInitialVMState(), program, 4000);
  if (vm.error) {
    return {
      ok: false,
      display: 'ERR',
      lispExpr,
      asm: compiled.asm,
      cycles: vm.cycles,
      heapCells: vm.heap.length,
      error: vm.error.message,
    };
  }

  return {
    ok: true,
    display: vm.output[0] ?? '0',
    lispExpr,
    asm: compiled.asm,
    cycles: vm.cycles,
    heapCells: vm.heap.length,
  };
}


