import type { ExampleProgram } from './types';

export const EXAMPLES: ExampleProgram[] = [
  {
    id: 'identity',
    title: 'Identity · Be <>',
    mode: 'lisp',
    category: 'Symbolic Core',
    summary: 'Binds the empty slot <> to the primordial cons spine (. asm (.lisp ())) and inspects its car and cdr.',
    expected: '(asm lisp) / asm / (lisp)',
    code: `; Bind <> to a Lisp-in-ASM cons spine
Be <> := (. asm (.lisp ()))

(emit <>)
(emit (car <>))
(emit (cdr <>))`,
  },
  {
    id: 'fb0-hwa-bind',
    title: 'fb0 ↔ self · HWA',
    mode: 'lisp',
    category: 'Symbolic Core',
    summary: 'Executes bidirectional /dev/fb0 <-> self binding, HWA emission, mesh collapse, and disjunction fallback.',
    expected: '(asm lisp) / (self bound) / (asm lisp)',
    code: `; Bidirectional /dev/fb0 <-> self & HWA equations
HWA := (. asm (. lisp ()))
HWA[] := (cons 'HWA_root (cons 'fb0_carrier '()))
bind /dev/fb0 to self and self to /dev/fb0
emit HWA
() := self && /dev/fb0
(emit unit)
() := (. HWA HWA[])
self := () || HWA
(emit self)`,
  },
  {
    id: 'self-palindrome',
    title: '&*==*& · self[]',
    mode: 'lisp',
    category: 'Symbolic Core',
    summary: 'Binds the palindromic equivalence witness &*==*& and folds the recursive self[] mesh back into self.',
    expected: '&*==*& / (&*==*& self_root self_mirror)',
    code: `; Palindromic witness & recursive self[] fold
self := 'self_root
self[] := (cons 'self_mirror '())
&*==*& as self := (. self self[])
(emit SELF_WITNESS)
(emit self)`,
  },
  {
    id: 'wildcard-self-cycle',
    title: '*->self->* · emit *',
    mode: 'lisp',
    category: 'Symbolic Core',
    summary: 'Routes the wildcard * through self and back to *, emits *, binds * := self, and folds self := (. self (. * ())).',
    expected: '(* self *) / (self self)',
    code: `; Recursive wildcard emission & self-folding spine
*->self->*
emit *
*:=self
self:=(. self (. * ()))
(emit self)`,
  },
  {
    id: 'asp-c-cpp-qt',
    title: 'ASP · C · C++ · Qt<T>',
    mode: 'lisp',
    category: 'Symbolic Core',
    summary: 'Constructs the (. ASP (. C (. C++ ()))) lowering chain and binds Lisp to a moc-less Qt<T> /dev/fb0 interposer.',
    expected: '(ASP_primitive C_abi_4dOS Cpp17_mocless) / (lisp . HQ6T_fb0_interposer)',
    code: `; (. ASP (. C (. C++ ()))) lowering chain + Qt<T> /dev/fb0 interposer
(define ASP 'ASP_primitive)
(define C 'C_abi_4dOS)
(define C++ 'Cpp17_mocless)
(define Qt<T> 'HQ6T_fb0_interposer)

(define chain (. ASP (. C (. C++ ()))))
(define ui_surface (. lisp Qt<T>))

(emit chain)
(emit ui_surface)`,
  },
  {
    id: 'factorial',
    title: 'Factorial (6)',
    mode: 'lisp',
    category: 'Recursion',
    summary: 'Recursive factorial demonstrating real CALLR/RET stack frames winding up and unwinding to 720.',
    expected: '720',
    code: `(define (fact n)
  (if (<= n 1)
      1
      (* n (fact (- n 1)))))

(emit (fact 6))`,
  },
  {
    id: 'fibonacci',
    title: 'Fibonacci (8)',
    mode: 'lisp',
    category: 'Recursion',
    summary: 'Classic double-recursive Fibonacci sequence exercising branching, stack depth, and ALU ops.',
    expected: '21',
    code: `(define (fib n)
  (if (< n 2)
      n
      (+ (fib (- n 1))
         (fib (- n 2)))))

(emit (fib 8))`,
  },
  {
    id: 'cons-spine',
    title: 'Cons Spine',
    mode: 'lisp',
    category: 'Heap Memory',
    summary: 'Allocates a linked list of cons cells on the heap so you can trace pointers in the Memory graph.',
    expected: '(1 2 3 4)',
    code: `(define spine (cons 1 (cons 2 (cons 3 (cons 4 '())))))

(emit spine)
(emit (car spine))
(emit (car (cdr (cdr spine))))`,
  },
  {
    id: 'map-double',
    title: 'Map Double',
    mode: 'lisp',
    category: 'List Recursion',
    summary: 'Transforms a quoted list recursively by doubling each element and allocating a fresh cons spine.',
    expected: '(4 8 16 32)',
    code: `(define (map-double xs)
  (if (null? xs)
      '()
      (cons (* 2 (car xs))
            (map-double (cdr xs)))))

(emit (map-double '(2 4 8 16)))`,
  },
  {
    id: 'raw-asm-sum',
    title: 'Raw ASM Sum (1..10)',
    mode: 'asm',
    category: 'Assembly',
    summary: 'Hand-written register-machine loop summing integers 1 through 10 using MOV, ADD, SUB, CMP, and JNZ.',
    expected: '55',
    code: `; Sum integers 1..10 directly in register-machine assembly
      LOADI R0, 0      ; accumulator
      LOADI R1, 10     ; loop counter
      LOADI R2, 1      ; step decrement
      LOADI R3, 0      ; zero reference
loop: ADD R0, R0, R1   ; acc += counter
      SUB R1, R1, R2   ; counter -= 1
      CMP R1, R3       ; compare counter with 0
      JNZ FLAGS, loop  ; continue while counter != 0
      PRINT R0         ; emit 55
      HALT`,
  },
];


