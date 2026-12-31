/**
 * Pure-logic Syntax Highlighter Tokenizer & Real-Time Error Detection Engine
 *
 * Shared by both read-only <CodeHighlight /> views and interactive <CodeEditor />
 * panes across Workbench, ESP32-S3 IDE, and Teaching Lab.
 */

import { compileLispToAsm } from './lisp';
import { assemble, OPCODE_MAP } from './vm';

export type CodeLang = 'lisp' | 'asm' | 'cpp' | 'html' | 'ini' | 'json' | 'plain';

export type TokenKind =
  | 'plain'
  | 'comment'
  | 'string'
  | 'number'
  | 'keyword'
  | 'type'
  | 'operator'
  | 'punct'
  | 'tag'
  | 'label'
  | 'bool';

export interface CodeToken {
  kind: TokenKind;
  text: string;
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface DiagnosticItem {
  line: number; // 1-based
  col: number; // 1-based
  endCol: number; // 1-based exclusive
  severity: DiagnosticSeverity;
  phase: 'syntax' | 'compile' | 'assemble' | 'lint' | 'runtime';
  message: string;
}

export interface ParenPair {
  openIndex: number;
  closeIndex: number;
  openLine: number;
  openCol: number;
  closeLine: number;
  closeCol: number;
}

export interface SourceAnalysis {
  diagnostics: DiagnosticItem[];
  parenPairs: ParenPair[];
  errorCount: number;
  warningCount: number;
  isValid: boolean;
  compiledAsm: string;
  lineMap: number[];
}

export const LISP_KEYWORDS = new Set([
  'define', 'lambda', 'let', 'if', 'cond', 'else', 'emit', 'print', 'list',
  'car', 'cdr', 'cons', 'null?', 'pair?', 'atom?', 'eq?', 'and', 'or', 'not',
  'begin', 'quote', 'HWA', 'Be', 'bind', 'to', 'as', 'self',
]);

export const CPP_KEYWORDS = new Set([
  'include', 'pragma', 'once', 'define', 'ifdef', 'ifndef', 'endif', 'elif',
  'static', 'constexpr', 'const', 'inline', 'struct', 'class', 'enum', 'public',
  'private', 'protected', 'template', 'typename', 'void', 'return', 'for', 'while',
  'if', 'else', 'switch', 'case', 'break', 'int', 'char', 'float', 'double', 'auto',
  'bool', 'true', 'false', 'nullptr', 'namespace', 'using', 'noexcept', 'override',
  'virtual', 'explicit', 'operator', 'size_t', 'std', 'alignas', 'static_assert',
  'typedef', 'extern',
]);

export const CPP_TYPES = new Set([
  'int8_t', 'uint8_t', 'int16_t', 'uint16_t', 'int32_t', 'uint32_t', 'int64_t', 'uint64_t',
  'String', 'WiFiClient', 'WebServer', 'DrawFn', 'QtFb1Widget', 'QtFb0Widget',
  'HolonSignal', 'HolonMesh', 'WidgetBounds', 'QtPlatformId',
  'BusFrame44_16_4', 'SpecialistDescriptor', 'QuorumPolicy',
  'StaticConsStore', 'ConsCell', 'CraftGene', 'ReplayWatermark',
  'ContinuumPage4096', 'ContinuumSlot256', 'PsmrNetcast44',
  'SelfEmitRing', 'EmitRecord', 'WidgetRect', 'TargetCaps', 'BarrierIsa',
  'Quadbit', 'QtQuadPlane', 'Coord5D', 'Coord3D', 'Coord2D',
  'ESP32_CQNL_QT', 'NormativeQt', 'Qt6QuadbitFace',
]);

const VALID_REGS = new Set(['R0', 'R1', 'R2', 'R3', 'SP', 'FP', 'HP', 'IP', 'FLAGS']);

const LISP_EXACT_ARITY: Record<string, { min: number; max: number; label: string }> = {
  car: { min: 1, max: 1, label: '(car pair)' },
  cdr: { min: 1, max: 1, label: '(cdr pair)' },
  cons: { min: 2, max: 2, label: '(cons a b)' },
  'null?': { min: 1, max: 1, label: '(null? x)' },
  'pair?': { min: 1, max: 1, label: '(pair? x)' },
  'atom?': { min: 1, max: 1, label: '(atom? x)' },
  'eq?': { min: 2, max: 2, label: '(eq? a b)' },
  not: { min: 1, max: 1, label: '(not x)' },
  emit: { min: 1, max: 1, label: '(emit expr)' },
  print: { min: 1, max: 1, label: '(print expr)' },
  if: { min: 2, max: 3, label: '(if cond then [else])' },
  define: { min: 2, max: 99, label: '(define name value)' },
  lambda: { min: 2, max: 99, label: '(lambda (args...) body...)' },
  let: { min: 2, max: 99, label: '(let ((k v)...) body...)' },
};

const ASM_JUMP_OPCODES = new Set(['JMP', 'JZ', 'JNZ', 'JLT', 'JGT', 'JLE', 'JGE', 'CALL']);

export function tokenizeCodeLine(line: string, lang: CodeLang): CodeToken[] {
  if (lang === 'plain' || line.length === 0) return [{ kind: 'plain', text: line }];

  const tokens: CodeToken[] = [];
  let i = 0;

  while (i < line.length) {
    const rest = line.slice(i);

    // Comments
    if ((lang === 'lisp' || lang === 'asm' || lang === 'ini') && line[i] === ';') {
      tokens.push({ kind: 'comment', text: rest });
      break;
    }
    if ((lang === 'cpp' || lang === 'html') && rest.startsWith('//')) {
      tokens.push({ kind: 'comment', text: rest });
      break;
    }
    if (lang === 'html' && rest.startsWith('<!--')) {
      const end = rest.indexOf('-->');
      const len = end === -1 ? rest.length : end + 3;
      tokens.push({ kind: 'comment', text: rest.slice(0, len) });
      i += len;
      continue;
    }
    if (lang === 'ini' && line[i] === '#') {
      tokens.push({ kind: 'comment', text: rest });
      break;
    }

    // ASM label definition at start of line
    if (lang === 'asm' && i === 0) {
      const lblMatch = rest.match(/^\s*[A-Za-z_][A-Za-z0-9_]*:/);
      if (lblMatch) {
        tokens.push({ kind: 'label', text: lblMatch[0] });
        i += lblMatch[0].length;
        continue;
      }
    }

    // Strings
    if (line[i] === '"') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\' && j + 1 < line.length) {
          j += 2;
          continue;
        }
        if (line[j] === '"') {
          j += 1;
          break;
        }
        j += 1;
      }
      tokens.push({ kind: 'string', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Lisp booleans #t / #f
    if (lang === 'lisp' && line[i] === '#' && (line[i + 1] === 't' || line[i + 1] === 'f')) {
      tokens.push({ kind: 'bool', text: line.slice(i, i + 2) });
      i += 2;
      continue;
    }

    // HTML tags
    if (lang === 'html' && line[i] === '<') {
      const end = line.indexOf('>', i);
      if (end !== -1) {
        tokens.push({ kind: 'tag', text: line.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
    }

    // Numbers & hex
    const numMatch = rest.match(/^(?:0x[0-9A-Fa-f]+u?|-?\d+(?:\.\d+)?)/);
    if (numMatch && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
      tokens.push({ kind: 'number', text: numMatch[0] });
      i += numMatch[0].length;
      continue;
    }

    // Special CQNL / Lisp operators
    if (lang === 'lisp') {
      const cqnlOp = rest.match(/^(?:\*->self->\*|&\*==\*&|:=|<>|&&|\|\||<=|>=|==|!=)/);
      if (cqnlOp) {
        tokens.push({ kind: 'operator', text: cqnlOp[0] });
        i += cqnlOp[0].length;
        continue;
      }
    }

    // Identifiers & keywords
    const idMatch = rest.match(/^[A-Za-z_][A-Za-z0-9_<>.*?!=:-]*/);
    if (idMatch) {
      let word = idMatch[0];
      // Trim trailing punctuation for C++/JSON/ASM
      if (lang !== 'lisp') {
        const clean = rest.match(/^[A-Za-z_][A-Za-z0-9_<>]*/);
        word = clean ? clean[0] : word;
      }
      let kind: TokenKind = 'plain';
      if (lang === 'lisp') {
        if (LISP_KEYWORDS.has(word)) kind = 'keyword';
        else if (/^Q[A-Z][A-Za-z0-9]*(?:<[^>]*>)?$/.test(word) || word === 'Qt<T>') kind = 'type';
        else if (word.endsWith('?')) kind = 'operator';
      } else if (lang === 'asm') {
        const upper = word.toUpperCase();
        if (OPCODE_MAP.has(upper)) kind = 'keyword';
        else if (VALID_REGS.has(upper)) kind = 'type';
      } else if (lang === 'cpp') {
        if (CPP_KEYWORDS.has(word)) kind = 'keyword';
        else if (CPP_TYPES.has(word) || /^Q[A-Z][A-Za-z0-9]*$/.test(word) || /^CQNL_/.test(word) || /^QT_/.test(word)) {
          kind = 'type';
        }
      } else if (lang === 'json') {
        if (word === 'true' || word === 'false' || word === 'null') kind = 'keyword';
      } else if (lang === 'ini') {
        if (line.includes('=') && i < line.indexOf('=')) kind = 'keyword';
      }
      tokens.push({ kind, text: word });
      i += word.length;
      continue;
    }

    // Preprocessor #
    if (line[i] === '#' && lang === 'cpp') {
      tokens.push({ kind: 'keyword', text: '#' });
      i += 1;
      continue;
    }

    // Lisp quote prefix
    if (line[i] === "'" && lang === 'lisp') {
      tokens.push({ kind: 'operator', text: "'" });
      i += 1;
      continue;
    }

    // Arithmetic / structural punct
    if ('+-*/%<>=!'.includes(line[i])) {
      tokens.push({ kind: 'operator', text: line[i] });
      i += 1;
      continue;
    }
    if ('()[]:{},;'.includes(line[i])) {
      tokens.push({ kind: 'punct', text: line[i] });
      i += 1;
      continue;
    }

    tokens.push({ kind: 'plain', text: line[i] });
    i += 1;
  }

  return tokens;
}

/**
 * Scans parentheses across a Lisp source buffer while ignoring comments and strings,
 * producing exact matched pairs and reporting unclosed/unexpected delimiters.
 */
function scanLispStructure(source: string): {
  pairs: ParenPair[];
  errors: DiagnosticItem[];
  warnings: DiagnosticItem[];
} {
  const pairs: ParenPair[] = [];
  const errors: DiagnosticItem[] = [];
  const warnings: DiagnosticItem[] = [];
  const stack: Array<{ index: number; line: number; col: number }> = [];

  let line = 1;
  let col = 1;
  let i = 0;

  // Lightweight S-expr head tracker for arity & div-by-zero checks
  const frameStack: Array<{
    head: string | null;
    args: string[];
    quoted: boolean;
    line: number;
    col: number;
  }> = [];

  const definedNames = new Map<string, number>();

  while (i < source.length) {
    const ch = source[i];

    // Comments
    if (ch === ';') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
        col += 1;
      }
      continue;
    }

    // Strings
    if (ch === '"') {
      const startLine = line;
      const startCol = col;
      i += 1;
      col += 1;
      let closed = false;
      while (i < source.length) {
        const c = source[i];
        if (c === '\\' && i + 1 < source.length) {
          if (source[i + 1] === '\n') {
            line += 1;
            col = 1;
          } else {
            col += 2;
          }
          i += 2;
          continue;
        }
        if (c === '"') {
          i += 1;
          col += 1;
          closed = true;
          break;
        }
        if (c === '\n') {
          line += 1;
          col = 1;
        } else {
          col += 1;
        }
        i += 1;
      }
      if (!closed) {
        errors.push({
          line: startLine,
          col: startCol,
          endCol: startCol + 1,
          severity: 'error',
          phase: 'syntax',
          message: 'Unterminated string literal (missing closing ").',
        });
      } else if (frameStack.length > 0) {
        frameStack[frameStack.length - 1].args.push('"<str>"');
      }
      continue;
    }

    if (ch === '\n') {
      line += 1;
      col = 1;
      i += 1;
      continue;
    }

    if (/\s/.test(ch)) {
      col += 1;
      i += 1;
      continue;
    }

    if (ch === '(') {
      const isQuoted =
        (i > 0 && source[i - 1] === "'") ||
        (frameStack.length > 0 && frameStack[frameStack.length - 1].quoted);
      stack.push({ index: i, line, col });
      frameStack.push({ head: null, args: [], quoted: isQuoted, line, col });
      col += 1;
      i += 1;
      continue;
    }

    if (ch === ')') {
      if (stack.length === 0) {
        errors.push({
          line,
          col,
          endCol: col + 1,
          severity: 'error',
          phase: 'syntax',
          message: 'Unexpected closing parenthesis ")".',
        });
      } else {
        const open = stack.pop()!;
        pairs.push({
          openIndex: open.index,
          closeIndex: i,
          openLine: open.line,
          openCol: open.col,
          closeLine: line,
          closeCol: col,
        });

        const frame = frameStack.pop();
        if (frame && !frame.quoted && frame.head) {
          // Check duplicate top-level define
          if (frame.head === 'define' && frameStack.length === 0 && frame.args.length >= 1) {
            const name = frame.args[0].replace(/^\(/, '');
            if (name && name !== 'HWA' && definedNames.has(name)) {
              warnings.push({
                line: frame.line,
                col: frame.col,
                endCol: frame.col + 7,
                severity: 'warning',
                phase: 'lint',
                message: `Duplicate top-level definition "${name}" (first defined on line ${definedNames.get(name)}).`,
              });
            } else if (name && !name.startsWith('"')) {
              definedNames.set(name, frame.line);
            }
          }

          // Check division or modulo by literal 0
          if ((frame.head === '/' || frame.head === 'mod') && frame.args.length >= 2) {
            const divisor = frame.args[frame.args.length - 1];
            if (/^0(?:\.0+)?$/.test(divisor)) {
              warnings.push({
                line: frame.line,
                col: frame.col,
                endCol: frame.col + frame.head.length + 2,
                severity: 'warning',
                phase: 'lint',
                message: `Potential division by zero in (${frame.head} ... ${divisor}).`,
              });
            }
          }

          // Check arity of core special forms & primitives (when top-level or direct)
          const rule = LISP_EXACT_ARITY[frame.head];
          if (rule && (frame.args.length < rule.min || frame.args.length > rule.max)) {
            const parentHead = frameStack.length > 0 ? frameStack[frameStack.length - 1].head : null;
            // Skip if inside let binding list
            if (parentHead !== 'let') {
              warnings.push({
                line: frame.line,
                col: frame.col,
                endCol: frame.col + frame.head.length + 1,
                severity: 'warning',
                phase: 'lint',
                message: `Form "${frame.head}" expects ${rule.min === rule.max ? rule.min : `${rule.min}–${rule.max}`} argument(s), got ${frame.args.length}: ${rule.label}.`,
              });
            }
          }
        }

        if (frameStack.length > 0) {
          frameStack[frameStack.length - 1].args.push('<expr>');
        }
      }
      col += 1;
      i += 1;
      continue;
    }

    if (ch === "'") {
      col += 1;
      i += 1;
      continue;
    }

    // Atom
    let atom = '';
    while (i < source.length && !/[\s();'"]/.test(source[i])) {
      atom += source[i];
      i += 1;
      col += 1;
    }
    if (frameStack.length > 0) {
      const top = frameStack[frameStack.length - 1];
      if (top.head === null && top.args.length === 0) {
        top.head = atom;
      } else {
        top.args.push(atom);
      }
    }
  }

  for (const unclosed of stack) {
    errors.push({
      line: unclosed.line,
      col: unclosed.col,
      endCol: unclosed.col + 1,
      severity: 'error',
      phase: 'syntax',
      message: 'Unclosed opening parenthesis "(" — add a matching ")".',
    });
  }

  return { pairs, errors, warnings };
}

function analyzeAsm(source: string): SourceAnalysis {
  const diagnostics: DiagnosticItem[] = [];
  const lines = source.split(/\r?\n/);
  const definedLabels = new Map<string, number>();

  // Pass 1: label definitions & duplicates
  lines.forEach((raw, idx) => {
    const ln = idx + 1;
    const stripped = raw.replace(/;.*$/, '').trim();
    if (!stripped) return;
    const labelMatch = stripped.match(/^([A-Za-z_][A-Za-z0-9_]*):/);
    if (labelMatch) {
      const name = labelMatch[1];
      if (definedLabels.has(name)) {
        diagnostics.push({
          line: ln,
          col: 1,
          endCol: name.length + 2,
          severity: 'error',
          phase: 'assemble',
          message: `Duplicate label "${name}" (already defined on line ${definedLabels.get(name)}).`,
        });
      } else {
        definedLabels.set(name, ln);
      }
    }
  });

  // Pass 2: opcode/register/operand checks
  lines.forEach((raw, idx) => {
    const ln = idx + 1;
    const noComment = raw.replace(/;.*$/, '');
    const trimmed = noComment.trim();
    if (!trimmed) return;

    const afterLabel = trimmed.replace(/^[A-Za-z_][A-Za-z0-9_]*:\s*/, '').trim();
    if (!afterLabel) return;

    const parts = afterLabel.match(/^([A-Za-z]+)(?:\s+(.*))?$/);
    if (!parts) return;

    const op = parts[1].toUpperCase();
    const spec = OPCODE_MAP.get(op);
    const colStart = Math.max(1, raw.indexOf(parts[1]) + 1);

    if (!spec) {
      diagnostics.push({
        line: ln,
        col: colStart,
        endCol: colStart + parts[1].length,
        severity: 'error',
        phase: 'assemble',
        message: `Unknown opcode "${op}".`,
      });
      return;
    }

    const rest = parts[2]?.trim() ?? '';
    const args = rest ? rest.split(',').map((a) => a.trim()).filter(Boolean) : [];

    // Jump/call target validation
    if (ASM_JUMP_OPCODES.has(op) && args.length > 0) {
      const target = args[args.length - 1];
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target) && !VALID_REGS.has(target.toUpperCase())) {
        if (!definedLabels.has(target)) {
          diagnostics.push({
            line: ln,
            col: Math.max(1, raw.indexOf(target) + 1),
            endCol: Math.max(1, raw.indexOf(target) + 1) + target.length,
            severity: 'error',
            phase: 'assemble',
            message: `Undefined jump/call label "${target}".`,
          });
        }
      }
    }

    // Division by literal 0 warning
    if ((op === 'DIV' || op === 'MOD') && args.length === 3 && args[2] === '0') {
      diagnostics.push({
        line: ln,
        col: colStart,
        endCol: colStart + op.length,
        severity: 'warning',
        phase: 'lint',
        message: `Immediate zero divisor in ${op} will trap at runtime.`,
      });
    }
  });

  // Also include assembler errors for anything not already reported on that line
  const assembled = assemble(source);
  const existingErrLines = new Set(
    diagnostics.filter((d) => d.severity === 'error').map((d) => d.line)
  );
  for (const err of assembled.errors) {
    if (!existingErrLines.has(err.line)) {
      const lineLen = (lines[err.line - 1] ?? '').length || 1;
      diagnostics.push({
        line: Math.max(1, err.line),
        col: 1,
        endCol: lineLen + 1,
        severity: 'error',
        phase: 'assemble',
        message: err.message,
      });
    }
  }

  diagnostics.sort((a, b) => a.line - b.line || a.col - b.col);
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return {
    diagnostics,
    parenPairs: [],
    errorCount,
    warningCount,
    isValid: errorCount === 0,
    compiledAsm: source,
    lineMap: [],
  };
}

/**
 * Full real-time analysis for Lisp or Assembly source buffers.
 */
export function analyzeSource(
  source: string,
  mode: 'lisp' | 'asm',
  knownGlobals: string[] = []
): SourceAnalysis {
  if (mode === 'asm') {
    return analyzeAsm(source);
  }

  const lines = source.split(/\r?\n/);
  const { pairs, errors: structErrors, warnings } = scanLispStructure(source);
  const diagnostics: DiagnosticItem[] = [...structErrors];

  let compiledAsm = '';
  let lineMap: number[] = [];

  if (structErrors.length === 0) {
    const compiled = compileLispToAsm(source, knownGlobals);
    compiledAsm = compiled.asm;
    lineMap = compiled.lineMap.map((n) => n ?? 0);
    for (const err of compiled.errors) {
      const lineLen = (lines[err.line - 1] ?? '').length || 1;
      diagnostics.push({
        line: Math.max(1, err.line),
        col: 1,
        endCol: lineLen + 1,
        severity: 'error',
        phase: err.phase === 'read' ? 'syntax' : 'compile',
        message: err.message,
      });
    }
    if (compiled.errors.length === 0 && compiled.asm.trim()) {
      const assembled = assemble(compiled.asm, compiled.lineMap);
      for (const err of assembled.errors) {
        diagnostics.push({
          line: Math.max(1, err.line),
          col: 1,
          endCol: ((lines[err.line - 1] ?? '').length || 1) + 1,
          severity: 'error',
          phase: 'assemble',
          message: err.message,
        });
      }
    }
  }

  // Merge non-overlapping warnings
  diagnostics.push(...warnings);
  diagnostics.sort((a, b) => a.line - b.line || a.col - b.col);

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return {
    diagnostics,
    parenPairs: pairs,
    errorCount,
    warningCount,
    isValid: errorCount === 0,
    compiledAsm,
    lineMap,
  };
}

/**
 * Finds the matching parenthesis pair for the cursor offset (if adjacent to '(' or ')').
 */
export function findMatchingParen(pairs: ReadonlyArray<ParenPair>, cursorIndex: number): ParenPair | null {
  for (const p of pairs) {
    if (p.openIndex === cursorIndex || p.openIndex === cursorIndex - 1) return p;
    if (p.closeIndex === cursorIndex || p.closeIndex === cursorIndex - 1) return p;
  }
  return null;
}
