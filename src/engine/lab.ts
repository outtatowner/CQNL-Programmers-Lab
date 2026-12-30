import { compileLispToAsm, formatValue, parseLisp } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import type { AssembledProgram, CompileError, ConsCell, VMState } from './types';

export type LabTrack = 'core' | 'lisp' | 'asm' | 'q16' | 'os' | 'mesh' | 'qt';

export interface LabCheckResult {
  passed: boolean;
  message: string;
  output: string[];
  asm: string;
  cycles: number;
  heapCells: number;
  heap: ConsCell[];
  errors: CompileError[];
  program: AssembledProgram;
  vm: VMState;
}

export interface LabLesson {
  id: string;
  number: string;
  title: string;
  track: LabTrack;
  sourceRef: string;
  formula: string;
  summary: string;
  concept: string;
  goal: string;
  mode: 'lisp' | 'asm';
  starterCode: string;
  solutionCode: string;
  hint: string;
  expectedPreview: string;
  grade: (result: Omit<LabCheckResult, 'passed' | 'message'>) => { passed: boolean; message: string };
}

export function executeLabCode(code: string, mode: 'lisp' | 'asm'): Omit<LabCheckResult, 'passed' | 'message'> {
  const emptyProgram: AssembledProgram = { instructions: [], labels: {}, sourceText: '', errors: [] };
  const initialVm = createInitialVMState();

  if (mode === 'lisp') {
    const compiled = compileLispToAsm(code);
    if (compiled.errors.length > 0) {
      return {
        output: [],
        asm: '',
        cycles: 0,
        heapCells: 0,
        heap: [],
        errors: compiled.errors,
        program: emptyProgram,
        vm: initialVm,
      };
    }
    const program = assemble(compiled.asm, compiled.lineMap);
    if (program.errors.length > 0) {
      return {
        output: [],
        asm: compiled.asm,
        cycles: 0,
        heapCells: 0,
        heap: [],
        errors: program.errors,
        program,
        vm: initialVm,
      };
    }
    const vm = runVM(createInitialVMState(), program, 4000);
    return {
      output: vm.output,
      asm: compiled.asm,
      cycles: vm.cycles,
      heapCells: vm.heap.length,
      heap: vm.heap,
      errors: vm.error ? [vm.error] : [],
      program,
      vm,
    };
  }

  const program = assemble(code);
  if (program.errors.length > 0) {
    return {
      output: [],
      asm: code,
      cycles: 0,
      heapCells: 0,
      heap: [],
      errors: program.errors,
      program,
      vm: initialVm,
    };
  }
  const vm = runVM(createInitialVMState(), program, 4000);
  return {
    output: vm.output,
    asm: code,
    cycles: vm.cycles,
    heapCells: vm.heap.length,
    heap: vm.heap,
    errors: vm.error ? [vm.error] : [],
    program,
    vm,
  };
}

export function checkLesson(lesson: LabLesson, code: string): LabCheckResult {
  const exec = executeLabCode(code, lesson.mode);
  if (exec.errors.length > 0) {
    const first = exec.errors[0];
    return {
      ...exec,
      passed: false,
      message: `${first.phase} error (line ${first.line}): ${first.message}`,
    };
  }
  const verdict = lesson.grade(exec);
  return {
    ...exec,
    passed: verdict.passed,
    message: verdict.message,
  };
}

export const LAB_LESSONS: LabLesson[] = [
  {
    id: 'empty-unit-stas',
    number: '01',
    title: 'The Empty Slot () & STAS',
    track: 'core',
    sourceRef: 'A_normative/src/qcnl10_core.c',
    formula: '() → LOADN · STAS (1 ≡ 1)',
    summary: 'Every 4dOS program opens with a stasis identity check and terminates lists in ().',
    concept:
      'In the register machine, () lowers to a single LOADN instruction with zero heap allocations. In CQNL 1.0, every canonical .qco image starts with STAS (wire 0x00) to confirm the substrate identity 1 ≡ 1 before running any state transition.',
    goal: 'Emit the empty value () using (emit ()).',
    mode: 'lisp',
    starterCode: `; Lesson 01: emit the empty slot () (STAS zero-alloc base)
(emit )`,
    solutionCode: `; Lesson 01: emit the empty slot () (STAS zero-alloc base)
(emit ())`,
    hint: 'Pass () into emit: (emit ()).',
    expectedPreview: '()',
    grade: (res) => {
      if (res.output.includes('()') && res.heapCells === 0) {
        return { passed: true, message: 'Clean! () lowered to LOADN with 0 heap cells — stasis base verified.' };
      }
      if (res.output.includes('()')) {
        return { passed: true, message: 'Passed — emitted (). Notice () itself needs 0 heap cells.' };
      }
      return { passed: false, message: 'Expected output "()", got: ' + (res.output.join(', ') || 'nothing') };
    },
  },
  {
    id: 'build-lisp-kleene-u',
    number: '02',
    title: 'Build (. lisp ()) & Kleene U',
    track: 'lisp',
    sourceRef: 'A_normative/include/cqnl_atomic_01u.h',
    formula: '(. lisp (. U ())) → (lisp U)',
    summary: 'Encode the 3-valued atomic state U (0b10) inside a linked Lisp cons spine.',
    concept:
      'CQNL defines three atomic logic states: 0 (0b00), 1 (0b01), and U (0b10, unknown/unsettled; illegal 0b11 collapses to U). Wrapping U inside (. lisp (. U ())) allocates two linked heap cells so the runtime distinguishes settled values from unknown boundary inputs.',
    goal: 'Construct and emit (. lisp (. U ())) so the output is (lisp U).',
    mode: 'lisp',
    starterCode: `; Lesson 02: tag Kleene unknown state U (0b10) in a lisp cell
(define cell (. lisp ()))
(emit cell)`,
    solutionCode: `; Lesson 02: tag Kleene unknown state U (0b10) in a lisp cell
(define cell (. lisp (. U ())))
(emit cell)`,
    hint: 'Replace the inner () with (. U ()) so the cell becomes (. lisp (. U ())).',
    expectedPreview: '(lisp U)',
    grade: (res) => {
      if (res.output.includes('(lisp U)') && res.heapCells >= 2) {
        return {
          passed: true,
          message: `Passed! Allocated ${res.heapCells} linked cons cells encoding (lisp U).`,
        };
      }
      return {
        passed: false,
        message: 'Expected output "(lisp U)" with at least 2 heap cells, got: ' + (res.output.join(', ') || 'nothing'),
      };
    },
  },
  {
    id: 'build-asm-pair',
    number: '03',
    title: 'Hand-Assemble (. asm ())',
    track: 'asm',
    sourceRef: 'A_normative/include/qcnl10.h',
    formula: 'LOADN · LOADS · CONS · PRINT',
    summary: 'Drop below Lisp and emit a heap-allocated (. asm ()) pair directly in register assembly.',
    concept:
      'Just as CQNL defines a frozen opcode bijection (STAS=0x00 .. BAN3=0x0F) in qcnl10.h, every Lisp pair compiles down to exact register operations: load () into R1, load sym:"asm" into R0, pair them via CONS R0, R0, R1, then PRINT R0 and HALT.',
    goal: 'Assemble raw instructions that construct and print (asm).',
    mode: 'asm',
    starterCode: `; Lesson 03: hand-assemble (. asm ())
      LOADN              ; R0 := ()
      MOV R1, R0         ; R1 := () (cdr)
      ; Load sym:"asm" into R0, then CONS R0, R0, R1
      PRINT R0
      HALT`,
    solutionCode: `; Lesson 03: hand-assemble (. asm ())
      LOADN              ; R0 := ()
      MOV R1, R0         ; R1 := () (cdr)
      LOADS R0, sym:"asm" ; R0 := 'asm (car)
      CONS R0, R0, R1    ; R0 := (asm . ())
      PRINT R0
      HALT`,
    hint: 'Add LOADS R0, sym:"asm" followed by CONS R0, R0, R1 before PRINT R0.',
    expectedPreview: '(asm)',
    grade: (res) => {
      if (res.output.includes('(asm)') && res.heapCells >= 1) {
        return { passed: true, message: 'Passed! You hand-assembled (. asm ()) straight into a heap cell.' };
      }
      return {
        passed: false,
        message: 'Expected output "(asm)" built with CONS, got: ' + (res.output.join(', ') || 'nothing'),
      };
    },
  },
  {
    id: 'compose-bridge',
    number: '04',
    title: 'Compose (. asm (. lisp ()))',
    track: 'core',
    sourceRef: 'B_toolchain/c_freestanding/cqnl_c_only.h',
    formula: 'Be <> := (. asm (. lisp ()))',
    summary: 'Bridge symbolic Lisp and register assembly inside one deterministic freestanding spine.',
    concept:
      'In the freestanding 4dOS core, higher-level expressions compile inside-out down to minimal C/ASM primitives with no hidden heap allocator. Nesting (. asm (. lisp ())) creates (lisp) first, then conses asm onto the front, yielding (asm lisp) in 2 linked cells.',
    goal: 'Bind <> to (. asm (. lisp ())) and emit <>, (car <>), and (cdr <>).',
    mode: 'lisp',
    starterCode: `; Lesson 04: nest asm over lisp over ()
Be <> := (. asm (. lisp ()))
(emit <>)
; Also emit (car <>) and (cdr <>)`,
    solutionCode: `; Lesson 04: nest asm over lisp over ()
Be <> := (. asm (. lisp ()))
(emit <>)
(emit (car <>))
(emit (cdr <>))`,
    hint: 'Add (emit (car <>)) and (emit (cdr <>)) to inspect head and tail.',
    expectedPreview: '(asm lisp) / asm / (lisp)',
    grade: (res) => {
      const ok =
        res.output.includes('(asm lisp)') &&
        res.output.includes('asm') &&
        res.output.includes('(lisp)');
      if (ok) {
        return { passed: true, message: 'Passed! Decomposed (asm lisp) into car=asm and cdr=(lisp).' };
      }
      return {
        passed: false,
        message: 'Emit <>, (car <>), and (cdr <>) to see "(asm lisp)", "asm", and "(lisp)".',
      };
    },
  },
  {
    id: 'q16-damp-contraction',
    number: '05',
    title: 'Q16.16 damp.qcnl Contraction',
    track: 'q16',
    sourceRef: 'A_normative/examples/damp.qcnl',
    formula: 'smul(x, 0x8000) × 3 → 0x2000',
    summary: 'Reproduce the exact golden fixed-point contraction of damp.qcnl with zero floats.',
    concept:
      '4dOS forbids IEEE-754 drift in the normative kernel. Numbers use signed Q16.16 fixed point where 1.0 = 65536 (0x00010000) and 0.5 = 32768 (0x00008000). Applying smul(x, 0.5) three times to 1.0 yields 8192 (0x00002000 = 0.125), matching the golden damp.qcnl trace.',
    goal: 'Define (smul x s) as (/ (* x s) 65536), apply it 3 times to 65536 with 32768, and emit 8192.',
    mode: 'lisp',
    starterCode: `; Lesson 05: Q16.16 golden damp.qcnl contraction (UNITY = 65536, 0.5 = 32768)
(define (smul x s) (/ (* x s) 65536))
(define r0 (smul 65536 32768))
; Apply smul two more times with 32768 to reach 8192 (0x00002000)
(emit r0)`,
    solutionCode: `; Lesson 05: Q16.16 golden damp.qcnl contraction (UNITY = 65536, 0.5 = 32768)
(define (smul x s) (/ (* x s) 65536))
(define r0 (smul (smul (smul 65536 32768) 32768) 32768))
(emit r0)`,
    hint: 'Nest three calls: (smul (smul (smul 65536 32768) 32768) 32768) so output is 8192.',
    expectedPreview: '8192 (0x00002000)',
    grade: (res) => {
      if (res.output.includes('8192')) {
        return { passed: true, message: 'Passed! Exact golden damp.qcnl match: 0x00010000 → 0x00002000 (0.125).' };
      }
      return {
        passed: false,
        message: 'Expected Q16.16 output "8192" (0x00002000), got: ' + (res.output.join(', ') || 'nothing'),
      };
    },
  },
  {
    id: 'gamma-pacing-budget',
    number: '06',
    title: 'Gamma Pacing & BAN3 Budget',
    track: 'os',
    sourceRef: 'B_toolchain/covalent_os/include/cqnl_gamma_pacing.h',
    formula: 'E ≥ 0xC000→4 · ≥0x4000→2 · >0→1 · ≤0→0',
    summary: 'Throttle 4dOS organelle execution budget deterministically from Lyapunov energy.',
    concept:
      'Rather than preemptive timers that cause jitter, the Covalent OS paces each organelle by remaining Q16.16 energy: ≥ 0xC000 (49152) grants 4 steps, ≥ 0x4000 (16384) grants 2 steps, positive energy grants 1 step, and depleted energy (≤ 0) halts at 0 steps.',
    goal: 'Implement (gamma-budget e) and emit budgets for 65536, 32768, 8192, and 0 (outputs 4, 2, 1, 0).',
    mode: 'lisp',
    starterCode: `; Lesson 06: Horizon Gamma energy-to-steps budget (HIGH=49152, MID=16384)
(define (gamma-budget e)
  (cond
    ((<= e 0) 0)
    (else 1)))
(emit (gamma-budget 65536))
(emit (gamma-budget 32768))
(emit (gamma-budget 8192))
(emit (gamma-budget 0))`,
    solutionCode: `; Lesson 06: Horizon Gamma energy-to-steps budget (HIGH=49152, MID=16384)
(define (gamma-budget e)
  (cond
    ((<= e 0) 0)
    ((>= e 49152) 4)
    ((>= e 16384) 2)
    (else 1)))
(emit (gamma-budget 65536))
(emit (gamma-budget 32768))
(emit (gamma-budget 8192))
(emit (gamma-budget 0))`,
    hint: 'Add ((>= e 49152) 4) and ((>= e 16384) 2) branches inside cond before else.',
    expectedPreview: '4 / 2 / 1 / 0',
    grade: (res) => {
      const want = ['4', '2', '1', '0'];
      const matches = res.output.length === 4 && want.every((v, idx) => res.output[idx] === v);
      if (matches) {
        return { passed: true, message: 'Passed! Gamma pacing budget verified across all 4 energy bands (4/2/1/0).' };
      }
      return {
        passed: false,
        message: 'Expected outputs "4, 2, 1, 0", got: ' + (res.output.join(', ') || 'nothing'),
      };
    },
  },
  {
    id: 'quadbit-involution-taut',
    number: '07',
    title: 'Quadbit Involution & Tautology',
    track: 'mesh',
    sourceRef: 'B_toolchain/formal/CqnlQuadbitCAsmProofs.lean',
    formula: 'qb_inv(q) = q ⊕ 0x03 · inv(inv(q)) = q',
    summary: 'Verify the 2-bit quadbit involution and mesh==net tautology used across 4dOS links.',
    concept:
      'Every quadbit symbol q ∈ {0, 1, 2, 3} flips under XOR 0x03 (equivalent to 3 - q over {0..3}). Applying it twice returns q exactly — the involution proof target in CqnlQuadbitCAsmProofs.lean (note: Lean/lake compilation is recorded as NOT RUN in attestation).',
    goal: 'Implement (qb-inv q) as (- 3 q) and emit (qb-inv 2), (qb-inv (qb-inv 2)), and (= 1 1).',
    mode: 'lisp',
    starterCode: `; Lesson 07: 2-bit quadbit involution qb_inv(q) = 3 - q (bit-exact with q ^ 0x03 on 0..3)
(define (qb-inv q) q)
(emit (qb-inv 2))
(emit (qb-inv (qb-inv 2)))
(emit (= 1 1))`,
    solutionCode: `; Lesson 07: 2-bit quadbit involution qb_inv(q) = 3 - q (bit-exact with q ^ 0x03 on 0..3)
(define (qb-inv q) (- 3 q))
(emit (qb-inv 2))
(emit (qb-inv (qb-inv 2)))
(emit (= 1 1))`,
    hint: 'Change the body of qb-inv from q to (- 3 q) so 2 flips to 1 and back to 2.',
    expectedPreview: '1 / 2 / #t',
    grade: (res) => {
      const want = ['1', '2', '#t'];
      const matches = res.output.length === 3 && want.every((v, idx) => res.output[idx] === v);
      if (matches) {
        return { passed: true, message: 'Passed! Involution 2 → 1 → 2 and tautology (1 ≡ 1) confirmed.' };
      }
      return {
        passed: false,
        message: 'Expected outputs "1, 2, #t", got: ' + (res.output.join(', ') || 'nothing'),
      };
    },
  },
  {
    id: 'wildcard-continuum-loop',
    number: '08',
    title: 'Self-Loop *->self->* Continuum',
    track: 'os',
    sourceRef: 'I_continuum/cqnl_continuum_core/include/cqnl_continuum_core.h',
    formula: 'self := (. self (. * ()))',
    summary: 'Fold a wildcard * through self and back inside the bounded continuum snapshot model.',
    concept:
      'In the 4dOS continuum core (4096 B static context, 256 B holon slots), self-referential updates snapshot prior bindings before writing the new cell. Executing *->self->* followed by self:=(. self (. * ())) produces a clean 2-cell spine with zero heap growth leaks.',
    goal: 'Run the 4-line *->self->* cycle and emit the final self pair.',
    mode: 'lisp',
    starterCode: `; Lesson 08: close the *->self->* continuum fold
*->self->*
emit *
*:=self
self:=(. self (. * ()))
; emit self to verify the folded pair`,
    solutionCode: `; Lesson 08: close the *->self->* continuum fold
*->self->*
emit *
*:=self
self:=(. self (. * ()))
(emit self)`,
    hint: 'Add (emit self) on the last line to print (self self).',
    expectedPreview: '(* self *) / (self self)',
    grade: (res) => {
      if (res.output.includes('(* self *)') && res.output.includes('(self self)')) {
        return { passed: true, message: 'Curriculum complete! Emitted (* self *) and folded self into (self self).' };
      }
      return {
        passed: false,
        message: 'Expected both "(* self *)" and "(self self)", got: ' + (res.output.join(', ') || 'nothing'),
      };
    },
  },
  {
    id: 'hwa-asm-qt-lisp',
    number: '09',
    title: 'HWA := (. asm (. Qt<T> (. lisp ())))',
    track: 'qt',
    sourceRef: 'cqnl_holon_hwa_qt_identity.hpp · qt6_mocless_T.hpp',
    formula: 'HWA := (. asm (. Qt<T> (. lisp ())))',
    summary: 'Interpose a zero-moc Qt<T> transposer cell directly between raw ASM and symbolic Lisp.',
    concept:
      'Without a UI interposer, (. asm (. lisp ())) binds machine execution directly to symbolic evaluation. Inserting Qt<T> creates a 3-cell right-nested cons spine: car=asm (4dOS substrate), cadr=Qt<T> (HQ6T 0x48513654 / TAG 0xA1C0 transposer backed onto HolonMesh.hwa), caddr=lisp (evaluator), and () (STAS terminator).',
    goal: 'Insert Qt<T> between asm and lisp, bind HWA, and emit HWA, (car (cdr HWA)), and (cdr (cdr HWA)).',
    mode: 'lisp',
    starterCode: `; Lesson 09: interpose Qt<T> between asm and lisp inside HWA
HWA := (. asm (. lisp ()))
(emit HWA)
(emit (car (cdr HWA)))
(emit (cdr (cdr HWA)))`,
    solutionCode: `; Lesson 09: interpose Qt<T> between asm and lisp inside HWA
HWA := (. asm (. Qt<T> (. lisp ())))
(emit HWA)
(emit (car (cdr HWA)))
(emit (cdr (cdr HWA)))`,
    hint: 'Wrap (. lisp ()) inside (. Qt<T> ...) so the binding reads: HWA := (. asm (. Qt<T> (. lisp ())))',
    expectedPreview: '(asm Qt<T> lisp) / Qt<T> / (lisp)',
    grade: (res) => {
      const ok =
        res.output.includes('(asm Qt<T> lisp)') &&
        res.output.includes('Qt<T>') &&
        res.output.includes('(lisp)') &&
        res.heapCells >= 3;
      if (ok) {
        return {
          passed: true,
          message: `Passed! Built 3-cell spine (asm Qt<T> lisp) in ${res.heapCells} heap cells with Qt<T> interposed at cadr.`,
        };
      }
      return {
        passed: false,
        message:
          'Expected "(asm Qt<T> lisp)", "Qt<T>", and "(lisp)" across ≥ 3 heap cells. Got: ' +
          (res.output.join(', ') || 'nothing'),
      };
    },
  },
  {
    id: 'hwa-asp-qt-fb0',
    number: '10',
    title: 'ASP→C→C++ & Qt<T> /dev/fb0',
    track: 'qt',
    sourceRef: 'cqnl_fb0_multimodal_scratchpad.hpp · qt_mocless.hpp',
    formula: '(. ASP (. C (. C++ ()))) · (. Qt<T> (. /dev/fb0 ()))',
    summary: 'Couple the native lowering chain with a typed Qt<T> /dev/fb0 8×8 patch surface.',
    concept:
      'In 4dOS, native lowering follows (. ASP (. C (. C++ ()))) into freestanding C ABI (MMIO 0x4000E000) and header-only C++17 QtHost<T> (member array named hwa, never slots). Wrapping /dev/fb0 inside Qt<T> gives Lisp programs a safe, BAN3-clamped (±0x7000) 8×8 = 64-patch UI carrier.',
    goal: 'Bind chain := (. ASP (. C (. C++ ()))), surface := (. Qt<T> (. /dev/fb0 ())), and HWA := (. asm (. Qt<T> (. lisp ()))), then emit all three.',
    mode: 'lisp',
    starterCode: `; Lesson 10: bind lowering chain, /dev/fb0 surface, and HWA spine
chain := (. ASP (. C (. C++ ())))
surface := (. /dev/fb0 ())
HWA := (. asm (. Qt<T> (. lisp ())))
(emit chain)
(emit surface)
(emit HWA)`,
    solutionCode: `; Lesson 10: bind lowering chain, /dev/fb0 surface, and HWA spine
chain := (. ASP (. C (. C++ ())))
surface := (. Qt<T> (. /dev/fb0 ()))
HWA := (. asm (. Qt<T> (. lisp ())))
(emit chain)
(emit surface)
(emit HWA)`,
    hint: 'Wrap (. /dev/fb0 ()) inside (. Qt<T> ...) so surface emits (Qt<T> /dev/fb0).',
    expectedPreview: '(ASP C C++) / (Qt<T> /dev/fb0) / (asm Qt<T> lisp)',
    grade: (res) => {
      const ok =
        res.output.includes('(ASP C C++)') &&
        res.output.includes('(Qt<T> /dev/fb0)') &&
        res.output.includes('(asm Qt<T> lisp)');
      if (ok) {
        return {
          passed: true,
          message: 'All 10 lessons complete! Lowering chain, Qt<T> /dev/fb0 surface, and HWA spine verified.',
        };
      }
      return {
        passed: false,
        message:
          'Expected "(ASP C C++)", "(Qt<T> /dev/fb0)", and "(asm Qt<T> lisp)". Got: ' +
          (res.output.join(', ') || 'nothing'),
      };
    },
  },
];

// ---------------------------------------------------------------------------
// Universal "for any ()" playground builder: generates both (. lisp ()) and (. asm ())
// ---------------------------------------------------------------------------
export interface UniversalPairResult {
  rawInput: string;
  normalizedExpr: string;
  lispCode: string;
  asmCode: string;
  output: string[];
  cycles: number;
  instructionCount: number;
  heapCells: number;
  heap: ConsCell[];
  errors: CompileError[];
  pairSummary: string;
  program: AssembledProgram;
  vm: VMState;
}

/**
 * Turns any user input `()` into valid runnable `(. lisp ())` and `(. asm ())`
 * programs executed live on the register-machine VM.
 */
export function buildUniversalPair(rawInput: string): UniversalPairResult {
  const trimmed = rawInput.trim() || '()';

  // Decide whether input is already valid Lisp syntax or should be quoted as a symbol
  let normalizedExpr = trimmed;
  const parsed = parseLisp(trimmed);
  if (parsed.errors.length > 0 || parsed.forms.length !== 1) {
    // Wrap plain text/unbalanced queries safely as a string literal
    normalizedExpr = JSON.stringify(trimmed);
  } else {
    const f = parsed.forms[0];
    // Bare non-numeric symbols (like `klein` or `self`) are quoted so they don't fail as unbound
    if (f.kind === 'symbol' && f.name !== '#t' && f.name !== '#f' && f.name !== 'nil') {
      normalizedExpr = `'${f.name}`;
    } else if (f.kind === 'list') {
      // If the head is a known special form / operator, evaluate it; otherwise quote the list
      const head = f.items[0];
      const knownOps = new Set([
        '+', '-', '*', '/', 'mod', '=', '<', '>', '<=', '>=', 'eq?',
        'cons', 'car', 'cdr', 'list', 'null?', 'pair?', 'atom?',
        'quote', '.', 'if', 'let', 'and', 'or', 'cond',
      ]);
      const isCall =
        head?.kind === 'symbol' && (knownOps.has(head.name) || head.name.startsWith('.'));
      normalizedExpr = isCall ? trimmed : `'${trimmed}`;
    }
  }

  const lispCode = `; (. lisp ()) for input: ${trimmed}
(define unit ${normalizedExpr})
(define lisp_pair (. lisp (. unit ())))
(emit lisp_pair)
(emit (car lisp_pair))
(emit (cdr lisp_pair))`;

  const asmPairSource = `; (. asm ()) for input: ${trimmed}
(define unit ${normalizedExpr})
(define asm_pair (. asm (. unit ())))
(emit asm_pair)`;

  const compiledLisp = compileLispToAsm(lispCode);
  const compiledAsm = compileLispToAsm(asmPairSource);
  const errors = [...compiledLisp.errors, ...compiledAsm.errors];

  const program =
    compiledAsm.errors.length === 0
      ? assemble(compiledAsm.asm, compiledAsm.lineMap)
      : { instructions: [], labels: {}, sourceText: '', errors: [] };

  const vm =
    program.errors.length === 0 && errors.length === 0
      ? runVM(createInitialVMState(), program, 4000)
      : createInitialVMState();

  const allErrors = [...errors, ...program.errors, ...(vm.error ? [vm.error] : [])];
  const pairSummary =
    vm.output.length > 0
      ? vm.output[0]
      : vm.regValues.R0
        ? formatValue(vm.regValues.R0, vm.heap)
        : '(asm)';

  return {
    rawInput: trimmed,
    normalizedExpr,
    lispCode,
    asmCode: compiledAsm.asm,
    output: vm.output,
    cycles: vm.cycles,
    instructionCount: program.instructions.length,
    heapCells: vm.heap.length,
    heap: vm.heap,
    errors: allErrors,
    pairSummary,
    program,
    vm,
  };
}


