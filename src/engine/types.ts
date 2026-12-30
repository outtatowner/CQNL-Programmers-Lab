export type RegisterName = 'R0' | 'R1' | 'R2' | 'R3' | 'SP' | 'FP' | 'HP' | 'IP';

export type Value =
  | { kind: 'nil' }
  | { kind: 'number'; value: number }
  | { kind: 'symbol'; name: string }
  | { kind: 'string'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'pair'; addr: number }
  | { kind: 'closure'; label: string; arity: number; name?: string; env?: Record<string, Value> }
  | { kind: 'ret'; addr: number; savedEnv?: Record<string, Value> }
  | { kind: 'fp'; addr: number };

export interface ConsCell {
  addr: number;
  car: Value;
  cdr: Value;
  bornCycle: number;
}

export type SExpr =
  | { kind: 'number'; value: number; line: number }
  | { kind: 'symbol'; name: string; line: number }
  | { kind: 'string'; value: string; line: number }
  | { kind: 'nil'; line: number }
  | { kind: 'list'; items: SExpr[]; dot?: SExpr; line: number };

export type Opcode =
  | 'NOP'
  | 'MOV'
  | 'LOADI'
  | 'LOADS'
  | 'LOADN'
  | 'LOADB'
  | 'LOADG'
  | 'STOREG'
  | 'LOADL'
  | 'STOREL'
  | 'LOADC'
  | 'PUSH'
  | 'POP'
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'DIV'
  | 'MOD'
  | 'CMP'
  | 'JMP'
  | 'JZ'
  | 'JNZ'
  | 'JLT'
  | 'JGT'
  | 'JLE'
  | 'JGE'
  | 'CALL'
  | 'CALLR'
  | 'RET'
  | 'MKCLOS'
  | 'CONS'
  | 'CAR'
  | 'CDR'
  | 'NULLP'
  | 'PAIRP'
  | 'ATOMP'
  | 'EQ'
  | 'PRINT'
  | 'HALT';

export interface AsmInstruction {
  index: number;
  addr: number;
  word: number;
  opcode: Opcode;
  operands: string[];
  raw: string;
  comment?: string;
  sourceLine?: number;
  label?: string;
}

export interface AssembledProgram {
  instructions: AsmInstruction[];
  labels: Record<string, number>;
  sourceText: string;
  errors: CompileError[];
}

export interface CompileError {
  line: number;
  message: string;
  phase: 'read' | 'compile' | 'assemble' | 'runtime';
}

export interface OpcodeSpec {
  opcode: Opcode;
  hex: number;
  operands: string;
  cycles: number;
  category: 'data' | 'alu' | 'control' | 'lisp' | 'io';
  description: string;
}

export interface VMFlags {
  zero: boolean;
  negative: boolean;
  halted: boolean;
}

export interface StackFrameInfo {
  fp: number;
  retAddr: number;
  depth: number;
}

export interface VMSnapshot {
  registers: Record<RegisterName, number>;
  regValues: {
    R0: Value;
    R1: Value;
    R2: Value;
    R3: Value;
  };
  flags: VMFlags;
  stack: Value[];
  heap: ConsCell[];
  globals: Record<string, Value>;
  currentEnv: Record<string, Value>;
  output: string[];
  cycles: number;
  error: CompileError | null;
  changedRegs: RegisterName[];
  lastLine?: number;
  lastIp: number;
}

export interface VMState {
  registers: Record<RegisterName, number>;
  regValues: {
    R0: Value;
    R1: Value;
    R2: Value;
    R3: Value;
  };
  flags: VMFlags;
  stack: Value[];
  heap: ConsCell[];
  globals: Record<string, Value>;
  currentEnv: Record<string, Value>;
  output: string[];
  cycles: number;
  error: CompileError | null;
  changedRegs: RegisterName[];
  history: VMSnapshot[];
  lastIp: number;
  lastLine?: number;
}

export interface ExampleProgram {
  id: string;
  title: string;
  mode: 'lisp' | 'asm';
  category: string;
  summary: string;
  expected: string;
  code: string;
}

export interface ReplEntry {
  id: string;
  input: string;
  result?: string;
  error?: string;
  asmLines: number;
  cycles: number;
}


