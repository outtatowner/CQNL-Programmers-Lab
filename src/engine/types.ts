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

/* ── Co-author surface (human ↔ si) ─────────────────────────────────────── */

export type Author = 'human' | 'si';

export type HoleStatus = 'open' | 'provisional' | 'sealed';

/** Shared incomplete form — the joint stasis that both authors can fill. */
export interface Hole {
  id: string;
  /** Location in source, e.g. line or path expression */
  locus: string;
  intent: string;
  status: HoleStatus;
  openedBy: Author;
  filledBy?: Author;
  fill?: string;           // provisional or sealed content
  sealedAt?: number;       // epoch / timestamp
  reason?: string;         // why still open, or why rejected
}

/** Machine (or human) emission of lived state — not just telemetry. */
export interface Qualia {
  id: string;
  author: Author;
  intensity: number;       // 0..1
  modality: 'visual' | 'structural' | 'temporal' | 'affect' | 'intent' | 'other';
  focus: string;           // e.g. "(fb1 . cell-4)" or "join-snr"
  affect?: string;         // surprise | stable | tension | ...
  form: string;            // free or structured Lisp-like description
  timestamp: number;
  responseTo?: string;     // id of prior qualia or hole
}

export type JournalEntryKind = 'statement' | 'proposal' | 'accept' | 'reject' | 'request-qualia' | 'seal' | 'open-hole';

/** Shared journal written in the same language both authors speak. */
export interface JournalEntry {
  id: string;
  author: Author;
  kind: JournalEntryKind;
  body: string;            // often a Lisp form or natural language
  relatedHoleId?: string;
  relatedQualiaId?: string;
  timestamp: number;
}

/** Live mirror of how much of the program is jointly owned. */
export interface CongruenceSnapshot {
  totalHoles: number;
  openHoles: number;
  sealedHoles: number;
  provisionalHoles: number;
  humanAuthoredRegions: number;
  siAuthoredRegions: number;
  jointSealedRegions: number;
  lastMachineProposalAccepted: boolean | null;
  score: number;           // 0..1 simple shared-understanding score
  updatedAt: number;
}

export interface CoAuthorState {
  holes: Hole[];
  qualia: Qualia[];
  journal: JournalEntry[];
  congruence: CongruenceSnapshot;
  machineCursorLocus?: string;
  machineIntent?: string;
}
