import { formatValue } from './lisp';
import type {
  AssembledProgram,
  AsmInstruction,
  CompileError,
  Opcode,
  OpcodeSpec,
  RegisterName,
  Value,
  VMSnapshot,
  VMState,
} from './types';

export const HEAP_BASE = 0x1000;
export const CELL_SIZE = 8; // 4 bytes car + 4 bytes cdr

export const OPCODE_TABLE: OpcodeSpec[] = [
  { opcode: 'NOP', hex: 0x00, operands: '', cycles: 1, category: 'control', description: 'No operation; advance IP.' },
  { opcode: 'MOV', hex: 0x01, operands: 'dst, src', cycles: 1, category: 'data', description: 'Copy register value from src to dst.' },
  { opcode: 'LOADI', hex: 0x02, operands: 'dst, imm', cycles: 1, category: 'data', description: 'Load immediate integer into dst.' },
  { opcode: 'LOADS', hex: 0x03, operands: 'dst, "str"', cycles: 1, category: 'data', description: 'Load string or quoted symbol (sym:"x") into dst.' },
  { opcode: 'LOADN', hex: 0x04, operands: '', cycles: 1, category: 'lisp', description: 'Load empty list nil () into R0.' },
  { opcode: 'LOADB', hex: 0x05, operands: 'dst, 0|1', cycles: 1, category: 'data', description: 'Load boolean (#f or #t) into dst.' },
  { opcode: 'LOADG', hex: 0x06, operands: 'dst, "sym"', cycles: 2, category: 'data', description: 'Read global binding from symbol table.' },
  { opcode: 'STOREG', hex: 0x07, operands: 'src, "sym"', cycles: 2, category: 'data', description: 'Write src value into global symbol table.' },
  { opcode: 'LOADL', hex: 0x08, operands: 'dst, offset', cycles: 2, category: 'data', description: 'Read stack local/arg relative to frame pointer FP.' },
  { opcode: 'STOREL', hex: 0x09, operands: 'src, offset', cycles: 2, category: 'data', description: 'Write stack local/arg relative to FP.' },
  { opcode: 'LOADC', hex: 0x0a, operands: 'dst, "sym"', cycles: 2, category: 'lisp', description: 'Read captured variable from closure environment.' },
  { opcode: 'PUSH', hex: 0x10, operands: 'src', cycles: 2, category: 'data', description: 'Push register value onto top of stack and increment SP.' },
  { opcode: 'POP', hex: 0x11, operands: 'dst', cycles: 2, category: 'data', description: 'Pop top value from stack into dst and decrement SP.' },
  { opcode: 'ADD', hex: 0x20, operands: 'dst, a, b', cycles: 1, category: 'alu', description: 'Integer addition: dst = a + b; updates flags.' },
  { opcode: 'SUB', hex: 0x21, operands: 'dst, a, b', cycles: 1, category: 'alu', description: 'Integer subtraction: dst = a - b; updates flags.' },
  { opcode: 'MUL', hex: 0x22, operands: 'dst, a, b', cycles: 3, category: 'alu', description: 'Integer multiplication: dst = a * b; updates flags.' },
  { opcode: 'DIV', hex: 0x23, operands: 'dst, a, b', cycles: 4, category: 'alu', description: 'Integer division: dst = a / b; traps on zero.' },
  { opcode: 'MOD', hex: 0x24, operands: 'dst, a, b', cycles: 4, category: 'alu', description: 'Modulo remainder: dst = a % b.' },
  { opcode: 'CMP', hex: 0x25, operands: 'a, b', cycles: 1, category: 'alu', description: 'Compare a and b, setting ZERO and NEG flags.' },
  { opcode: 'JMP', hex: 0x30, operands: 'label', cycles: 1, category: 'control', description: 'Unconditional jump to label.' },
  { opcode: 'JZ', hex: 0x31, operands: 'src|FLAGS, label', cycles: 1, category: 'control', description: 'Jump if ZERO flag set or src is false/nil/0.' },
  { opcode: 'JNZ', hex: 0x32, operands: 'src|FLAGS, label', cycles: 1, category: 'control', description: 'Jump if ZERO flag clear and src is truthy.' },
  { opcode: 'JLT', hex: 0x33, operands: 'FLAGS, label', cycles: 1, category: 'control', description: 'Jump if NEG flag is set (a < b).' },
  { opcode: 'JGT', hex: 0x34, operands: 'FLAGS, label', cycles: 1, category: 'control', description: 'Jump if neither ZERO nor NEG (a > b).' },
  { opcode: 'JLE', hex: 0x35, operands: 'FLAGS, label', cycles: 1, category: 'control', description: 'Jump if ZERO or NEG (a <= b).' },
  { opcode: 'JGE', hex: 0x36, operands: 'FLAGS, label', cycles: 1, category: 'control', description: 'Jump if NEG is clear (a >= b).' },
  { opcode: 'CALL', hex: 0x40, operands: 'label', cycles: 3, category: 'control', description: 'Push return address and FP, then jump to label.' },
  { opcode: 'CALLR', hex: 0x41, operands: 'reg, arity', cycles: 3, category: 'lisp', description: 'Invoke closure stored in reg, establishing new frame.' },
  { opcode: 'RET', hex: 0x42, operands: 'arity', cycles: 3, category: 'control', description: 'Restore FP, env, and IP; pop arity arguments.' },
  { opcode: 'MKCLOS', hex: 0x43, operands: 'dst, label, arity, "name"', cycles: 3, category: 'lisp', description: 'Allocate closure value binding code label and current env.' },
  { opcode: 'CONS', hex: 0x50, operands: 'dst, car, cdr', cycles: 4, category: 'lisp', description: 'Allocate 8-byte cons cell at HP and return pair pointer.' },
  { opcode: 'CAR', hex: 0x51, operands: 'dst, pair', cycles: 2, category: 'lisp', description: 'Read first slot (car) of cons cell.' },
  { opcode: 'CDR', hex: 0x52, operands: 'dst, pair', cycles: 2, category: 'lisp', description: 'Read second slot (cdr) of cons cell.' },
  { opcode: 'NULLP', hex: 0x53, operands: 'dst, src', cycles: 1, category: 'lisp', description: 'Set dst to #t if src is nil (), else #f.' },
  { opcode: 'PAIRP', hex: 0x54, operands: 'dst, src', cycles: 1, category: 'lisp', description: 'Set dst to #t if src is a cons pair, else #f.' },
  { opcode: 'ATOMP', hex: 0x55, operands: 'dst, src', cycles: 1, category: 'lisp', description: 'Set dst to #t if src is not a pair, else #f.' },
  { opcode: 'EQ', hex: 0x56, operands: 'dst, a, b', cycles: 1, category: 'lisp', description: 'Compare identity/equality of two Lisp values.' },
  { opcode: 'PRINT', hex: 0x60, operands: 'src', cycles: 2, category: 'io', description: 'Format and emit value in src to machine output.' },
  { opcode: 'HALT', hex: 0x7f, operands: '', cycles: 1, category: 'control', description: 'Stop execution and assert HALTED flag.' },
];

export const OPCODE_MAP = new Map<string, OpcodeSpec>(OPCODE_TABLE.map((s) => [s.opcode, s]));

const REG_NAMES: RegisterName[] = ['R0', 'R1', 'R2', 'R3', 'SP', 'FP', 'HP', 'IP'];
const REG_CODE: Record<string, number> = {
  R0: 0,
  R1: 1,
  R2: 2,
  R3: 3,
  SP: 4,
  FP: 5,
  HP: 6,
  IP: 7,
  FLAGS: 8,
};

function splitOperands(rest: string): string[] {
  const ops: string[] = [];
  let cur = '';
  let inQuote = false;
  let escape = false;
  for (let i = 0; i < rest.length; i += 1) {
    const ch = rest[i];
    if (escape) {
      cur += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && inQuote) {
      cur += ch;
      escape = true;
      continue;
    }
    if (ch === '"') {
      inQuote = !inQuote;
      cur += ch;
      continue;
    }
    if (ch === ',' && !inQuote) {
      if (cur.trim()) ops.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) ops.push(cur.trim());
  return ops;
}

function encodeWord(spec: OpcodeSpec, operands: string[]): number {
  const opByte = (spec.hex & 0xff) << 24;
  const r1 = operands[0] && operands[0] in REG_CODE ? (REG_CODE[operands[0]] & 0x0f) << 20 : 0;
  const r2 = operands[1] && operands[1] in REG_CODE ? (REG_CODE[operands[1]] & 0x0f) << 16 : 0;
  let imm = 0;
  const last = operands[operands.length - 1];
  if (last && /^-?\d+$/.test(last)) {
    imm = Number(last) & 0xffff;
  } else if (last) {
    // Deterministic compact hash for symbol/label operand
    let h = 0;
    for (let i = 0; i < last.length; i += 1) {
      h = (h * 31 + last.charCodeAt(i)) & 0xffff;
    }
    imm = h;
  }
  return (opByte | r1 | r2 | imm) >>> 0;
}

export function assemble(source: string, sourceLineMap?: Array<number | undefined>): AssembledProgram {
  const lines = source.split('\n');
  const labels: Record<string, number> = {};
  const errors: CompileError[] = [];
  const rawInstrs: Array<{
    opcode: Opcode;
    operands: string[];
    raw: string;
    comment?: string;
    sourceLine?: number;
    asmLine: number;
    label?: string;
  }> = [];

  let pendingLabel: string | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const full = lines[i];
    // Strip comment outside quotes
    let code = '';
    let comment = '';
    let inQuote = false;
    let esc = false;
    for (let j = 0; j < full.length; j += 1) {
      const ch = full[j];
      if (esc) {
        code += ch;
        esc = false;
        continue;
      }
      if (ch === '\\' && inQuote) {
        code += ch;
        esc = true;
        continue;
      }
      if (ch === '"') {
        inQuote = !inQuote;
        code += ch;
        continue;
      }
      if (ch === ';' && !inQuote) {
        comment = full.slice(j + 1).trim();
        break;
      }
      code += ch;
    }

    let trimmed = code.trim();
    if (!trimmed) continue;

    // Leading label
    const lblMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_]*):\s*(.*)$/);
    if (lblMatch) {
      const lbl = lblMatch[1];
      labels[lbl] = rawInstrs.length;
      pendingLabel = lbl;
      trimmed = lblMatch[2].trim();
      if (!trimmed) continue;
    }

    const spaceIdx = trimmed.search(/\s/);
    const opStr = (spaceIdx >= 0 ? trimmed.slice(0, spaceIdx) : trimmed).toUpperCase();
    const rest = spaceIdx >= 0 ? trimmed.slice(spaceIdx + 1).trim() : '';

    const spec = OPCODE_MAP.get(opStr);
    if (!spec) {
      errors.push({
        line: i + 1,
        phase: 'assemble',
        message: `Unknown instruction mnemonic "${opStr}".`,
      });
      continue;
    }

    const operands = rest ? splitOperands(rest) : [];
    rawInstrs.push({
      opcode: spec.opcode,
      operands,
      raw: operands.length ? `${spec.opcode} ${operands.join(', ')}` : spec.opcode,
      comment: comment || undefined,
      sourceLine: sourceLineMap ? sourceLineMap[i] : i + 1,
      asmLine: i + 1,
      label: pendingLabel,
    });
    pendingLabel = undefined;
  }

  // If a trailing label was declared with no instruction after it, map it to end
  if (pendingLabel && !(pendingLabel in labels)) {
    labels[pendingLabel] = rawInstrs.length;
  }

  // Resolve jump/call label targets
  const instructions: AsmInstruction[] = rawInstrs.map((item, idx) => {
    const spec = OPCODE_MAP.get(item.opcode)!;
    if (['JMP', 'CALL'].includes(item.opcode) && item.operands[0]) {
      const target = item.operands[0];
      if (!/^\d+$/.test(target) && !(target in labels)) {
        errors.push({
          line: item.asmLine,
          phase: 'assemble',
          message: `Unknown label "${target}".`,
        });
      }
    }
    if (['JZ', 'JNZ', 'JLT', 'JGT', 'JLE', 'JGE', 'MKCLOS'].includes(item.opcode) && item.operands[1]) {
      const target = item.operands[1];
      if (!/^\d+$/.test(target) && !(target in labels)) {
        errors.push({
          line: item.asmLine,
          phase: 'assemble',
          message: `Unknown label "${target}".`,
        });
      }
    }
    return {
      index: idx,
      addr: idx * 4,
      word: encodeWord(spec, item.operands),
      opcode: item.opcode,
      operands: item.operands,
      raw: item.raw,
      comment: item.comment,
      sourceLine: item.sourceLine,
      label: item.label,
    };
  });

  return { instructions, labels, sourceText: source, errors };
}

function unquoteString(token: string): { isSym: boolean; text: string } {
  let isSym = false;
  let raw = token.trim();
  if (raw.startsWith('sym:')) {
    isSym = true;
    raw = raw.slice(4).trim();
  }
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return { isSym, text: JSON.parse(raw) };
    } catch {
      return { isSym, text: raw.slice(1, -1) };
    }
  }
  return { isSym, text: raw };
}

export function valueToNumber(v: Value): number {
  switch (v.kind) {
    case 'number':
      return v.value;
    case 'bool':
      return v.value ? 1 : 0;
    case 'pair':
      return v.addr;
    case 'ret':
      return v.addr;
    case 'fp':
      return v.addr;
    default:
      return 0;
  }
}

export function isTruthy(v: Value): boolean {
  if (v.kind === 'nil') return false;
  if (v.kind === 'bool') return v.value;
  if (v.kind === 'number') return v.value !== 0;
  return true;
}

export function createInitialVMState(): VMState {
  const nil: Value = { kind: 'nil' };
  return {
    registers: {
      R0: 0,
      R1: 0,
      R2: 0,
      R3: 0,
      SP: 0,
      FP: 0,
      HP: HEAP_BASE,
      IP: 0,
    },
    regValues: {
      R0: nil,
      R1: nil,
      R2: nil,
      R3: nil,
    },
    flags: {
      zero: true,
      negative: false,
      halted: false,
    },
    stack: [],
    heap: [],
    globals: {},
    currentEnv: {},
    output: [],
    cycles: 0,
    error: null,
    changedRegs: [],
    history: [],
    lastIp: -1,
    lastLine: undefined,
  };
}

function makeSnapshot(state: VMState): VMSnapshot {
  return {
    registers: { ...state.registers },
    regValues: { ...state.regValues },
    flags: { ...state.flags },
    stack: [...state.stack],
    heap: state.heap.map((c) => ({ ...c })),
    globals: { ...state.globals },
    currentEnv: { ...state.currentEnv },
    output: [...state.output],
    cycles: state.cycles,
    error: state.error ? { ...state.error } : null,
    changedRegs: [...state.changedRegs],
    lastLine: state.lastLine,
    lastIp: state.lastIp,
  };
}

function readRegVal(state: VMState, name: string): Value {
  if (name === 'R0' || name === 'R1' || name === 'R2' || name === 'R3') {
    return state.regValues[name];
  }
  if (name in state.registers) {
    return { kind: 'number', value: state.registers[name as RegisterName] };
  }
  const parsed = Number(name);
  if (!Number.isNaN(parsed)) return { kind: 'number', value: parsed };
  return { kind: 'nil' };
}

function writeRegVal(state: VMState, name: string, val: Value) {
  if (name === 'R0' || name === 'R1' || name === 'R2' || name === 'R3') {
    state.regValues[name] = val;
    state.registers[name] = valueToNumber(val);
    return;
  }
  if (name in state.registers) {
    state.registers[name as RegisterName] = valueToNumber(val);
  }
}

function updateFlagsFromValue(state: VMState, val: Value) {
  if (val.kind === 'number') {
    state.flags.zero = val.value === 0;
    state.flags.negative = val.value < 0;
  } else {
    state.flags.zero = !isTruthy(val);
    state.flags.negative = false;
  }
}

function valuesEqual(a: Value, b: Value): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'nil') return true;
  if (a.kind === 'number' && b.kind === 'number') return a.value === b.value;
  if (a.kind === 'string' && b.kind === 'string') return a.value === b.value;
  if (a.kind === 'symbol' && b.kind === 'symbol') return a.name === b.name;
  if (a.kind === 'bool' && b.kind === 'bool') return a.value === b.value;
  if (a.kind === 'pair' && b.kind === 'pair') return a.addr === b.addr;
  if (a.kind === 'closure' && b.kind === 'closure') return a.label === b.label;
  return false;
}

function resolveTarget(program: AssembledProgram, token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token);
  if (token in program.labels) return program.labels[token];
  return null;
}

export function stepVM(state: VMState, program: AssembledProgram): VMState {
  if (state.flags.halted || state.error) return state;

  const ip = state.registers.IP;
  if (ip < 0 || ip >= program.instructions.length) {
    const next: VMState = {
      ...state,
      flags: { ...state.flags, halted: true },
      changedRegs: [],
    };
    return next;
  }

  const prevRegs = { ...state.registers };
  const snapshot = makeSnapshot(state);
  const history = [...state.history.slice(-199), snapshot];

  const instr = program.instructions[ip];
  const spec = OPCODE_MAP.get(instr.opcode)!;
  const ops = instr.operands;

  const next: VMState = {
    registers: { ...state.registers, IP: ip + 1 },
    regValues: { ...state.regValues },
    flags: { ...state.flags },
    stack: [...state.stack],
    heap: state.heap.slice(),
    globals: { ...state.globals },
    currentEnv: { ...state.currentEnv },
    output: [...state.output],
    cycles: state.cycles + spec.cycles,
    error: null,
    changedRegs: [],
    history,
    lastIp: ip,
    lastLine: instr.sourceLine,
  };

  const fail = (message: string) => {
    next.error = { line: instr.sourceLine ?? instr.index + 1, phase: 'runtime', message };
    next.flags.halted = true;
  };

  switch (instr.opcode) {
    case 'NOP':
      break;
    case 'MOV':
      writeRegVal(next, ops[0], readRegVal(next, ops[1]));
      break;
    case 'LOADI': {
      const val: Value = { kind: 'number', value: Number(ops[1] ?? 0) };
      writeRegVal(next, ops[0], val);
      updateFlagsFromValue(next, val);
      break;
    }
    case 'LOADS': {
      const { isSym, text } = unquoteString(ops[1] ?? '""');
      const val: Value = isSym ? { kind: 'symbol', name: text } : { kind: 'string', value: text };
      writeRegVal(next, ops[0], val);
      updateFlagsFromValue(next, val);
      break;
    }
    case 'LOADN':
      writeRegVal(next, 'R0', { kind: 'nil' });
      updateFlagsFromValue(next, { kind: 'nil' });
      break;
    case 'LOADB': {
      const b = ops[1] === '1' || ops[1] === 'true' || ops[1] === '#t';
      const val: Value = { kind: 'bool', value: b };
      writeRegVal(next, ops[0], val);
      updateFlagsFromValue(next, val);
      break;
    }
    case 'LOADG': {
      const { text } = unquoteString(ops[1] ?? '""');
      if (!(text in next.globals)) {
        fail(`Unbound symbol "${text}".`);
      } else {
        const val = next.globals[text];
        writeRegVal(next, ops[0], val);
        updateFlagsFromValue(next, val);
      }
      break;
    }
    case 'STOREG': {
      const { text } = unquoteString(ops[1] ?? '""');
      next.globals[text] = readRegVal(next, ops[0]);
      break;
    }
    case 'LOADL': {
      const offset = Number(ops[1] ?? 0);
      const idx = next.registers.FP + offset;
      if (idx < 0 || idx >= next.stack.length) {
        fail(`Stack local out of bounds at FP${offset >= 0 ? '+' : ''}${offset}.`);
      } else {
        const val = next.stack[idx];
        writeRegVal(next, ops[0], val);
        updateFlagsFromValue(next, val);
      }
      break;
    }
    case 'STOREL': {
      const offset = Number(ops[1] ?? 0);
      const idx = next.registers.FP + offset;
      if (idx < 0 || idx >= next.stack.length) {
        fail(`Stack local write out of bounds at FP${offset >= 0 ? '+' : ''}${offset}.`);
      } else {
        next.stack[idx] = readRegVal(next, ops[0]);
      }
      break;
    }
    case 'LOADC': {
      const { text } = unquoteString(ops[1] ?? '""');
      if (text in next.currentEnv) {
        writeRegVal(next, ops[0], next.currentEnv[text]);
      } else if (text in next.globals) {
        writeRegVal(next, ops[0], next.globals[text]);
      } else {
        fail(`Unbound captured symbol "${text}".`);
      }
      break;
    }
    case 'PUSH': {
      if (next.stack.length >= 2048) {
        fail('Stack overflow (limit 2048 slots).');
      } else {
        next.stack.push(readRegVal(next, ops[0]));
        next.registers.SP = next.stack.length;
      }
      break;
    }
    case 'POP': {
      if (next.stack.length === 0) {
        fail('Stack underflow.');
      } else {
        const val = next.stack.pop()!;
        next.registers.SP = next.stack.length;
        writeRegVal(next, ops[0], val);
      }
      break;
    }
    case 'ADD':
    case 'SUB':
    case 'MUL':
    case 'DIV':
    case 'MOD': {
      const a = readRegVal(next, ops[1]);
      const b = readRegVal(next, ops[2]);
      if (a.kind !== 'number' || b.kind !== 'number') {
        fail(`${instr.opcode} requires numeric operands.`);
      } else if ((instr.opcode === 'DIV' || instr.opcode === 'MOD') && b.value === 0) {
        fail('Division by zero.');
      } else {
        let res = 0;
        if (instr.opcode === 'ADD') res = a.value + b.value;
        if (instr.opcode === 'SUB') res = a.value - b.value;
        if (instr.opcode === 'MUL') res = a.value * b.value;
        if (instr.opcode === 'DIV') res = Math.trunc(a.value / b.value);
        if (instr.opcode === 'MOD') res = a.value % b.value;
        const val: Value = { kind: 'number', value: res };
        writeRegVal(next, ops[0], val);
        updateFlagsFromValue(next, val);
      }
      break;
    }
    case 'CMP': {
      const a = readRegVal(next, ops[0]);
      const b = readRegVal(next, ops[1]);
      if (a.kind === 'number' && b.kind === 'number') {
        const diff = a.value - b.value;
        next.flags.zero = diff === 0;
        next.flags.negative = diff < 0;
      } else {
        next.flags.zero = valuesEqual(a, b);
        next.flags.negative = false;
      }
      break;
    }
    case 'JMP': {
      const target = resolveTarget(program, ops[0] ?? '');
      if (target === null) fail(`Cannot resolve jump label "${ops[0]}".`);
      else next.registers.IP = target;
      break;
    }
    case 'JZ':
    case 'JNZ':
    case 'JLT':
    case 'JGT':
    case 'JLE':
    case 'JGE': {
      const condTarget = ops[0];
      const lbl = ops[1];
      let take = false;
      if (condTarget === 'FLAGS') {
        if (instr.opcode === 'JZ') take = next.flags.zero;
        if (instr.opcode === 'JNZ') take = !next.flags.zero;
        if (instr.opcode === 'JLT') take = next.flags.negative;
        if (instr.opcode === 'JGT') take = !next.flags.zero && !next.flags.negative;
        if (instr.opcode === 'JLE') take = next.flags.zero || next.flags.negative;
        if (instr.opcode === 'JGE') take = !next.flags.negative;
      } else {
        const v = readRegVal(next, condTarget);
        take = instr.opcode === 'JZ' ? !isTruthy(v) : isTruthy(v);
      }
      if (take) {
        const target = resolveTarget(program, lbl ?? '');
        if (target === null) fail(`Cannot resolve jump label "${lbl}".`);
        else next.registers.IP = target;
      }
      break;
    }
    case 'CALL': {
      const target = resolveTarget(program, ops[0] ?? '');
      if (target === null) {
        fail(`Cannot resolve call label "${ops[0]}".`);
      } else {
        next.stack.push({ kind: 'ret', addr: ip + 1, savedEnv: { ...next.currentEnv } });
        next.stack.push({ kind: 'fp', addr: next.registers.FP });
        next.registers.FP = next.stack.length;
        next.registers.SP = next.stack.length;
        next.registers.IP = target;
      }
      break;
    }
    case 'CALLR': {
      const callee = readRegVal(next, ops[0]);
      const arity = Number(ops[1] ?? 0);
      if (callee.kind !== 'closure') {
        fail(`Attempted to call non-function value ${formatValue(callee, next.heap)}.`);
      } else if (callee.arity !== arity) {
        fail(`Arity mismatch calling ${callee.name || 'lambda'}: expected ${callee.arity}, got ${arity}.`);
      } else {
        const target = resolveTarget(program, callee.label);
        if (target === null) {
          fail(`Closure target label "${callee.label}" not found.`);
        } else {
          next.stack.push({ kind: 'ret', addr: ip + 1, savedEnv: { ...next.currentEnv } });
          next.stack.push({ kind: 'fp', addr: next.registers.FP });
          next.registers.FP = next.stack.length;
          next.registers.SP = next.stack.length;
          next.currentEnv = { ...(callee.env ?? {}) };
          next.registers.IP = target;
        }
      }
      break;
    }
    case 'RET': {
      const arity = Number(ops[0] ?? 0);
      const fp = next.registers.FP;
      if (fp < 2 || fp > next.stack.length) {
        fail('Invalid frame pointer on RET.');
      } else {
        const savedFpVal = next.stack[fp - 1];
        const savedRetVal = next.stack[fp - 2];
        if (savedFpVal.kind !== 'fp' || savedRetVal.kind !== 'ret') {
          fail('Corrupted call frame on RET.');
        } else {
          next.stack = next.stack.slice(0, Math.max(0, fp - 2 - arity));
          next.registers.FP = savedFpVal.addr;
          next.registers.SP = next.stack.length;
          next.registers.IP = savedRetVal.addr;
          next.currentEnv = savedRetVal.savedEnv ?? {};
        }
      }
      break;
    }
    case 'MKCLOS': {
      const dst = ops[0];
      const label = ops[1];
      const arity = Number(ops[2] ?? 0);
      const { text: name } = unquoteString(ops[3] ?? '""');
      const closure: Value = {
        kind: 'closure',
        label,
        arity,
        name: name || undefined,
        env: { ...next.currentEnv },
      };
      writeRegVal(next, dst, closure);
      break;
    }
    case 'CONS': {
      const car = readRegVal(next, ops[1]);
      const cdr = readRegVal(next, ops[2]);
      const addr = next.registers.HP;
      next.heap.push({ addr, car, cdr, bornCycle: next.cycles });
      next.registers.HP = addr + CELL_SIZE;
      const pairVal: Value = { kind: 'pair', addr };
      writeRegVal(next, ops[0], pairVal);
      updateFlagsFromValue(next, pairVal);
      break;
    }
    case 'CAR':
    case 'CDR': {
      const pairVal = readRegVal(next, ops[1]);
      if (pairVal.kind !== 'pair') {
        fail(`${instr.opcode} expected a pair, got ${formatValue(pairVal, next.heap)}.`);
      } else {
        const cell = next.heap.find((c) => c.addr === pairVal.addr);
        if (!cell) {
          fail(`Dangling cons cell pointer 0x${pairVal.addr.toString(16).toUpperCase()}.`);
        } else {
          const outVal = instr.opcode === 'CAR' ? cell.car : cell.cdr;
          writeRegVal(next, ops[0], outVal);
          updateFlagsFromValue(next, outVal);
        }
      }
      break;
    }
    case 'NULLP': {
      const val: Value = { kind: 'bool', value: readRegVal(next, ops[1]).kind === 'nil' };
      writeRegVal(next, ops[0], val);
      updateFlagsFromValue(next, val);
      break;
    }
    case 'PAIRP': {
      const val: Value = { kind: 'bool', value: readRegVal(next, ops[1]).kind === 'pair' };
      writeRegVal(next, ops[0], val);
      updateFlagsFromValue(next, val);
      break;
    }
    case 'ATOMP': {
      const val: Value = { kind: 'bool', value: readRegVal(next, ops[1]).kind !== 'pair' };
      writeRegVal(next, ops[0], val);
      updateFlagsFromValue(next, val);
      break;
    }
    case 'EQ': {
      const val: Value = {
        kind: 'bool',
        value: valuesEqual(readRegVal(next, ops[1]), readRegVal(next, ops[2])),
      };
      writeRegVal(next, ops[0], val);
      updateFlagsFromValue(next, val);
      break;
    }
    case 'PRINT': {
      const val = readRegVal(next, ops[0]);
      next.output.push(formatValue(val, next.heap));
      break;
    }
    case 'HALT': {
      next.flags.halted = true;
      break;
    }
  }

  // Record which registers changed for UI highlighting
  const changed: RegisterName[] = [];
  for (const r of REG_NAMES) {
    if (next.registers[r] !== prevRegs[r]) {
      changed.push(r);
    }
  }
  next.changedRegs = changed;

  return next;
}

export function stepBackVM(state: VMState): VMState {
  if (state.history.length === 0) return state;
  const prev = state.history[state.history.length - 1];
  return {
    registers: { ...prev.registers },
    regValues: { ...prev.regValues },
    flags: { ...prev.flags },
    stack: [...prev.stack],
    heap: prev.heap.map((c) => ({ ...c })),
    globals: { ...prev.globals },
    currentEnv: { ...prev.currentEnv },
    output: [...prev.output],
    cycles: prev.cycles,
    error: prev.error ? { ...prev.error } : null,
    changedRegs: [...prev.changedRegs],
    lastLine: prev.lastLine,
    lastIp: prev.lastIp,
    history: state.history.slice(0, -1),
  };
}

export function runVM(
  state: VMState,
  program: AssembledProgram,
  maxSteps = 5000,
  breakpoints?: Set<number>
): VMState {
  let cur = state;
  for (let i = 0; i < maxSteps; i += 1) {
    if (cur.flags.halted || cur.error) break;
    if (i > 0 && breakpoints && breakpoints.has(cur.registers.IP)) break;
    cur = stepVM(cur, program);
  }
  if (!cur.flags.halted && !cur.error && !(breakpoints && breakpoints.has(cur.registers.IP))) {
    cur = {
      ...cur,
      error: {
        line: cur.lastLine ?? 1,
        phase: 'runtime',
        message: `Execution limit reached (${maxSteps} steps). Check for infinite recursion or loop.`,
      },
      flags: { ...cur.flags, halted: true },
    };
  }
  return cur;
}


