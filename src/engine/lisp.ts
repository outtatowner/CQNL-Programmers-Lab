import type { CompileError, SExpr, Value, ConsCell } from './types';

interface Token {
  type: 'lparen' | 'rparen' | 'quote' | 'dot' | 'number' | 'string' | 'symbol';
  value: string;
  line: number;
}

export function tokenize(source: string): { tokens: Token[]; error: CompileError | null } {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;

  while (i < source.length) {
    const ch = source[i];

    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === ';') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(', line });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')', line });
      i += 1;
      continue;
    }

    if (ch === "'") {
      tokens.push({ type: 'quote', value: "'", line });
      i += 1;
      continue;
    }

    if (ch === '"') {
      const startLine = line;
      let str = '';
      i += 1;
      let closed = false;
      while (i < source.length) {
        const c = source[i];
        if (c === '\\' && i + 1 < source.length) {
          const next = source[i + 1];
          if (next === 'n') str += '\n';
          else if (next === 't') str += '\t';
          else str += next;
          i += 2;
          continue;
        }
        if (c === '"') {
          i += 1;
          closed = true;
          break;
        }
        if (c === '\n') line += 1;
        str += c;
        i += 1;
      }
      if (!closed) {
        return {
          tokens,
          error: { line: startLine, phase: 'read', message: 'Unterminated string literal.' },
        };
      }
      tokens.push({ type: 'string', value: str, line: startLine });
      continue;
    }

    // Read atom / symbol / number
    const startLine = line;
    let atom = '';
    while (i < source.length && !/[\s();'"]/.test(source[i])) {
      atom += source[i];
      i += 1;
    }

    if (atom === '.') {
      tokens.push({ type: 'dot', value: '.', line: startLine });
    } else if (/^-?\d+(\.\d+)?$/.test(atom)) {
      tokens.push({ type: 'number', value: atom, line: startLine });
    } else {
      tokens.push({ type: 'symbol', value: atom, line: startLine });
    }
  }

  return { tokens, error: null };
}

export function parseLisp(source: string): { forms: SExpr[]; errors: CompileError[] } {
  const { tokens, error } = tokenize(source);
  if (error) return { forms: [], errors: [error] };

  let pos = 0;
  const errors: CompileError[] = [];

  function readForm(): SExpr | null {
    if (pos >= tokens.length) {
      errors.push({
        line: tokens.length ? tokens[tokens.length - 1].line : 1,
        phase: 'read',
        message: 'Unexpected end of input.',
      });
      return null;
    }

    const tok = tokens[pos++];

    if (tok.type === 'quote') {
      const inner = readForm();
      if (!inner) return null;
      return {
        kind: 'list',
        items: [{ kind: 'symbol', name: 'quote', line: tok.line }, inner],
        line: tok.line,
      };
    }

    if (tok.type === 'number') {
      return { kind: 'number', value: Number(tok.value), line: tok.line };
    }

    if (tok.type === 'string') {
      return { kind: 'string', value: tok.value, line: tok.line };
    }

    if (tok.type === 'symbol') {
      if (tok.value === 'nil') return { kind: 'nil', line: tok.line };
      return { kind: 'symbol', name: tok.value, line: tok.line };
    }

    if (tok.type === 'dot') {
      // Allow standalone `.` as a symbol in prefix position (e.g., `(. asm (.lisp ()))`)
      return { kind: 'symbol', name: '.', line: tok.line };
    }

    if (tok.type === 'rparen') {
      errors.push({
        line: tok.line,
        phase: 'read',
        message: 'Unexpected closing parenthesis ")".',
      });
      return null;
    }

    // tok.type === 'lparen'
    const items: SExpr[] = [];
    let dot: SExpr | undefined;

    while (pos < tokens.length && tokens[pos].type !== 'rparen') {
      if (tokens[pos].type === 'dot' && items.length > 0) {
        pos += 1; // consume '.'
        const tail = readForm();
        if (!tail) return null;
        dot = tail;
        if (pos >= tokens.length || tokens[pos].type !== 'rparen') {
          errors.push({
            line: tok.line,
            phase: 'read',
            message: 'Expected ")" after dotted pair tail.',
          });
          return null;
        }
        break;
      }

      const item = readForm();
      if (!item) return null;
      items.push(item);
    }

    if (pos >= tokens.length) {
      errors.push({
        line: tok.line,
        phase: 'read',
        message: 'Unclosed parenthesis "(".',
      });
      return null;
    }

    pos += 1; // consume ')'

    if (items.length === 0 && !dot) {
      return { kind: 'nil', line: tok.line };
    }

    return { kind: 'list', items, dot, line: tok.line };
  }

  const forms: SExpr[] = [];
  while (pos < tokens.length) {
    const form = readForm();
    if (!form) break;
    forms.push(form);
  }

  return { forms, errors };
}

export function formatValue(val: Value, heap: ConsCell[], depth = 0): string {
  if (depth > 24) return '...';
  switch (val.kind) {
    case 'nil':
      return '()';
    case 'number':
      return String(val.value);
    case 'symbol':
      return val.name;
    case 'string':
      return `"${val.value}"`;
    case 'bool':
      return val.value ? '#t' : '#f';
    case 'closure':
      return val.name ? `<fn:${val.name}/${val.arity}>` : `<lambda/${val.arity}>`;
    case 'ret':
      return `ret@${toHex(val.addr, 4)}`;
    case 'fp':
      return `fp@${val.addr}`;
    case 'pair': {
      const parts: string[] = [];
      let addr: number | null = val.addr;
      let tail: Value = { kind: 'nil' };
      let steps = 0;
      while (addr !== null && steps < 64) {
        const currentAddr: number = addr;
        const cell: ConsCell | undefined = heap.find((c) => c.addr === currentAddr);
        if (!cell) {
          parts.push(`?@${toHex(currentAddr, 4)}`);
          tail = { kind: 'nil' };
          addr = null;
          break;
        }
        parts.push(formatValue(cell.car, heap, depth + 1));
        if (cell.cdr.kind === 'pair') {
          addr = cell.cdr.addr;
        } else {
          tail = cell.cdr;
          addr = null;
        }
        steps += 1;
      }
      if (tail.kind === 'nil') {
        return `(${parts.join(' ')})`;
      }
      return `(${parts.join(' ')} . ${formatValue(tail, heap, depth + 1)})`;
    }
  }
}

export function toHex(n: number, digits = 4): string {
  const unsigned = n >>> 0;
  return '0x' + unsigned.toString(16).toUpperCase().padStart(digits, '0');
}

interface EmittedLine {
  text: string;
  sourceLine?: number;
}

interface CompileContext {
  lines: EmittedLine[];
  fnBlocks: EmittedLine[][];
  labelCounter: number;
  knownGlobals: Set<string>;
  errors: CompileError[];
}

function nextLabel(ctx: CompileContext, prefix: string): string {
  ctx.labelCounter += 1;
  return `${prefix}_${ctx.labelCounter}`;
}

function emit(ctx: CompileContext, target: EmittedLine[], text: string, sourceLine?: number) {
  target.push({ text, sourceLine });
}

function isDefineHead(name: string): boolean {
  return name === 'define' || name === ':=';
}

function isLambdaHead(name: string): boolean {
  return name === 'lambda' || name === 'fn';
}

function sanitizeLabel(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, '_');
  return cleaned || 'sym';
}

function quoteStringLiteral(s: string): string {
  return JSON.stringify(s);
}

function compileQuote(ctx: CompileContext, out: EmittedLine[], expr: SExpr): void {
  switch (expr.kind) {
    case 'nil':
      emit(ctx, out, 'LOADN ; ()', expr.line);
      return;
    case 'number':
      emit(ctx, out, `LOADI R0, ${expr.value}`, expr.line);
      return;
    case 'string':
      emit(ctx, out, `LOADS R0, ${quoteStringLiteral(expr.value)}`, expr.line);
      return;
    case 'symbol':
      if (expr.name === '#t') {
        emit(ctx, out, 'LOADB R0, 1', expr.line);
      } else if (expr.name === '#f') {
        emit(ctx, out, 'LOADB R0, 0', expr.line);
      } else {
        emit(ctx, out, `LOADS R0, sym:${quoteStringLiteral(expr.name)}`, expr.line);
      }
      return;
    case 'list': {
      // Build list from right to left using CONS
      if (expr.dot) {
        compileQuote(ctx, out, expr.dot);
      } else {
        emit(ctx, out, 'LOADN ; list terminator ()', expr.line);
      }
      for (let i = expr.items.length - 1; i >= 0; i -= 1) {
        emit(ctx, out, 'PUSH R0 ; save cdr', expr.line);
        compileQuote(ctx, out, expr.items[i]);
        emit(ctx, out, 'POP R1 ; restore cdr', expr.line);
        emit(ctx, out, 'CONS R0, R0, R1', expr.line);
      }
      return;
    }
  }
}

function compileExpr(
  ctx: CompileContext,
  out: EmittedLine[],
  expr: SExpr,
  locals: Map<string, number>,
  inClosure: boolean
): void {
  switch (expr.kind) {
    case 'nil':
      emit(ctx, out, 'LOADN ; ()', expr.line);
      return;
    case 'number':
      emit(ctx, out, `LOADI R0, ${expr.value}`, expr.line);
      return;
    case 'string':
      emit(ctx, out, `LOADS R0, ${quoteStringLiteral(expr.value)}`, expr.line);
      return;
    case 'symbol': {
      if (expr.name === '#t') {
        emit(ctx, out, 'LOADB R0, 1', expr.line);
        return;
      }
      if (expr.name === '#f') {
        emit(ctx, out, 'LOADB R0, 0', expr.line);
        return;
      }
      if (locals.has(expr.name)) {
        const offset = locals.get(expr.name)!;
        emit(ctx, out, `LOADL R0, ${offset} ; ${expr.name}`, expr.line);
        return;
      }
      if (inClosure && !ctx.knownGlobals.has(expr.name)) {
        emit(ctx, out, `LOADC R0, ${quoteStringLiteral(expr.name)} ; captured`, expr.line);
        return;
      }
      emit(ctx, out, `LOADG R0, ${quoteStringLiteral(expr.name)}`, expr.line);
      return;
    }
    case 'list': {
      if (expr.items.length === 0) {
        emit(ctx, out, 'LOADN ; ()', expr.line);
        return;
      }
      const head = expr.items[0];
      const args = expr.items.slice(1);

      if (head.kind === 'symbol') {
        const op = head.name;

        // Special form: quote
        if (op === 'quote') {
          if (args.length !== 1) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: 'quote expects 1 argument.' });
            return;
          }
          compileQuote(ctx, out, args[0]);
          return;
        }

        // Special form: `.` cons constructor shorthand — e.g. `(. asm (.lisp ()))`
        if (op === '.') {
          if (args.length === 0) {
            emit(ctx, out, 'LOADN', expr.line);
            return;
          }
          if (args.length === 1) {
            compileExpr(ctx, out, args[0], locals, inClosure);
            return;
          }
          const last = args[args.length - 1];
          compileExpr(ctx, out, last, locals, inClosure);
          for (let i = args.length - 2; i >= 0; i -= 1) {
            emit(ctx, out, 'PUSH R0 ; save cdr', expr.line);
            const item = args[i];
            if (item.kind === 'symbol' && !locals.has(item.name) && !ctx.knownGlobals.has(item.name) && item.name !== '#t' && item.name !== '#f') {
              emit(ctx, out, `LOADS R0, sym:${quoteStringLiteral(item.name)}`, item.line);
            } else {
              compileExpr(ctx, out, item, locals, inClosure);
            }
            emit(ctx, out, 'POP R1 ; restore cdr', expr.line);
            emit(ctx, out, 'CONS R0, R0, R1', expr.line);
          }
          return;
        }

        // Special form: `.tag` shorthand (e.g. `(.lisp ())` -> `(cons 'lisp ())`)
        if (op.startsWith('.') && op.length > 1 && !locals.has(op) && !ctx.knownGlobals.has(op)) {
          const tag = op.slice(1);
          if (args.length === 0) {
            emit(ctx, out, 'LOADN', expr.line);
          } else {
            compileExpr(ctx, out, args[args.length - 1], locals, inClosure);
            for (let i = args.length - 2; i >= 0; i -= 1) {
              emit(ctx, out, 'PUSH R0 ; save cdr', expr.line);
              compileExpr(ctx, out, args[i], locals, inClosure);
              emit(ctx, out, 'POP R1 ; restore cdr', expr.line);
              emit(ctx, out, 'CONS R0, R0, R1', expr.line);
            }
          }
          emit(ctx, out, 'PUSH R0 ; save cdr', expr.line);
          emit(ctx, out, `LOADS R0, sym:${quoteStringLiteral(tag)}`, expr.line);
          emit(ctx, out, 'POP R1 ; restore cdr', expr.line);
          emit(ctx, out, 'CONS R0, R0, R1', expr.line);
          return;
        }

        // Special form: define / :=
        if (isDefineHead(op)) {
          if (args.length < 2) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: `${op} expects a name and value.` });
            return;
          }
          const target = args[0];
          // Function definition: (define (name p1 p2) body...)
          if (target.kind === 'list' && target.items.length > 0 && target.items[0].kind === 'symbol') {
            const fnName = target.items[0].name;
            const paramExprs = target.items.slice(1);
            const params: string[] = [];
            for (const p of paramExprs) {
              if (p.kind !== 'symbol') {
                ctx.errors.push({ line: p.line, phase: 'compile', message: 'Function parameter must be a symbol.' });
                return;
              }
              params.push(p.name);
            }
            ctx.knownGlobals.add(fnName);
            const label = nextLabel(ctx, `fn_${sanitizeLabel(fnName)}`);
            compileFunctionBlock(ctx, label, fnName, params, args.slice(1), expr.line);
            emit(ctx, out, `MKCLOS R0, ${label}, ${params.length}, ${quoteStringLiteral(fnName)}`, expr.line);
            emit(ctx, out, `STOREG R0, ${quoteStringLiteral(fnName)}`, expr.line);
            return;
          }
          // Variable definition: (define name expr) or (:= name expr)
          if (target.kind !== 'symbol') {
            ctx.errors.push({ line: target.line, phase: 'compile', message: 'Binding target must be a symbol.' });
            return;
          }
          const valExpr = args[1];
          if (valExpr.kind === 'list' && valExpr.items.length >= 3 && valExpr.items[0].kind === 'symbol' && isLambdaHead(valExpr.items[0].name)) {
            const paramList = valExpr.items[1];
            const params = extractParams(paramList, ctx);
            if (!params) return;
            ctx.knownGlobals.add(target.name);
            const label = nextLabel(ctx, `fn_${sanitizeLabel(target.name)}`);
            compileFunctionBlock(ctx, label, target.name, params, valExpr.items.slice(2), expr.line);
            emit(ctx, out, `MKCLOS R0, ${label}, ${params.length}, ${quoteStringLiteral(target.name)}`, expr.line);
            emit(ctx, out, `STOREG R0, ${quoteStringLiteral(target.name)}`, expr.line);
            return;
          }
          compileExpr(ctx, out, valExpr, locals, inClosure);
          ctx.knownGlobals.add(target.name);
          emit(ctx, out, `STOREG R0, ${quoteStringLiteral(target.name)}`, expr.line);
          return;
        }

        // Special form: lambda / fn
        if (isLambdaHead(op)) {
          if (args.length < 2) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: `${op} expects parameter list and body.` });
            return;
          }
          const params = extractParams(args[0], ctx);
          if (!params) return;
          const label = nextLabel(ctx, 'lambda');
          compileFunctionBlock(ctx, label, '', params, args.slice(1), expr.line, true);
          emit(ctx, out, `MKCLOS R0, ${label}, ${params.length}, ""`, expr.line);
          return;
        }

        // Special form: begin / do
        if (op === 'begin' || op === 'do') {
          if (args.length === 0) {
            emit(ctx, out, 'LOADN', expr.line);
            return;
          }
          for (const a of args) {
            compileExpr(ctx, out, a, locals, inClosure);
          }
          return;
        }

        // Special form: if
        if (op === 'if') {
          if (args.length < 2 || args.length > 3) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: 'if expects 2 or 3 expressions.' });
            return;
          }
          const elseLbl = nextLabel(ctx, 'else');
          const endLbl = nextLabel(ctx, 'endif');
          compileExpr(ctx, out, args[0], locals, inClosure);
          emit(ctx, out, `JZ R0, ${elseLbl} ; branch if false/nil`, expr.line);
          compileExpr(ctx, out, args[1], locals, inClosure);
          emit(ctx, out, `JMP ${endLbl}`, expr.line);
          emit(ctx, out, `${elseLbl}:`, expr.line);
          if (args[2]) {
            compileExpr(ctx, out, args[2], locals, inClosure);
          } else {
            emit(ctx, out, 'LOADN', expr.line);
          }
          emit(ctx, out, `${endLbl}:`, expr.line);
          return;
        }

        // Special form: cond
        if (op === 'cond') {
          const endLbl = nextLabel(ctx, 'endcond');
          for (const clause of args) {
            if (clause.kind !== 'list' || clause.items.length < 2) {
              ctx.errors.push({ line: clause.line, phase: 'compile', message: 'cond clause must be (test expr).' });
              return;
            }
            const [test, ...body] = clause.items;
            if (test.kind === 'symbol' && test.name === 'else') {
              for (const b of body) compileExpr(ctx, out, b, locals, inClosure);
              emit(ctx, out, `JMP ${endLbl}`, clause.line);
            } else {
              const nextLbl = nextLabel(ctx, 'condnext');
              compileExpr(ctx, out, test, locals, inClosure);
              emit(ctx, out, `JZ R0, ${nextLbl}`, clause.line);
              for (const b of body) compileExpr(ctx, out, b, locals, inClosure);
              emit(ctx, out, `JMP ${endLbl}`, clause.line);
              emit(ctx, out, `${nextLbl}:`, clause.line);
            }
          }
          emit(ctx, out, 'LOADN', expr.line);
          emit(ctx, out, `${endLbl}:`, expr.line);
          return;
        }

        // Special form: let ((x e1) (y e2)) body...
        if (op === 'let') {
          if (args.length < 2 || (args[0].kind !== 'list' && args[0].kind !== 'nil')) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: 'let expects a binding list and body.' });
            return;
          }
          const bindings = args[0].kind === 'list' ? args[0].items : [];
          const body = args.slice(1);
          const paramNames: string[] = [];
          const initExprs: SExpr[] = [];
          for (const b of bindings) {
            if (b.kind !== 'list' || b.items.length !== 2 || b.items[0].kind !== 'symbol') {
              ctx.errors.push({ line: b.line, phase: 'compile', message: 'let binding must be (symbol value).' });
              return;
            }
            paramNames.push(b.items[0].name);
            initExprs.push(b.items[1]);
          }
          // Compile let as immediate lambda call for clean frame semantics
          const label = nextLabel(ctx, 'letfn');
          compileFunctionBlock(ctx, label, 'let', paramNames, body, expr.line, true);
          for (const init of initExprs) {
            compileExpr(ctx, out, init, locals, inClosure);
            emit(ctx, out, 'PUSH R0', init.line);
          }
          emit(ctx, out, `MKCLOS R1, ${label}, ${paramNames.length}, "let"`, expr.line);
          emit(ctx, out, `CALLR R1, ${paramNames.length}`, expr.line);
          return;
        }

        // Built-in: arithmetic
        if (op === '+' || op === '-' || op === '*' || op === '/' || op === 'mod') {
          const instr = op === '+' ? 'ADD' : op === '-' ? 'SUB' : op === '*' ? 'MUL' : op === '/' ? 'DIV' : 'MOD';
          if (args.length === 0) {
            emit(ctx, out, `LOADI R0, ${op === '*' ? 1 : 0}`, expr.line);
            return;
          }
          if (args.length === 1 && op === '-') {
            emit(ctx, out, 'LOADI R1, 0', expr.line);
            compileExpr(ctx, out, args[0], locals, inClosure);
            emit(ctx, out, 'SUB R0, R1, R0', expr.line);
            return;
          }
          compileExpr(ctx, out, args[0], locals, inClosure);
          for (let i = 1; i < args.length; i += 1) {
            emit(ctx, out, 'PUSH R0 ; save lhs', args[i].line);
            compileExpr(ctx, out, args[i], locals, inClosure);
            emit(ctx, out, 'POP R1 ; restore lhs', args[i].line);
            emit(ctx, out, `${instr} R0, R1, R0`, args[i].line);
          }
          return;
        }

        // Built-in: comparisons
        if (op === '=' || op === '<' || op === '>' || op === '<=' || op === '>=' || op === 'eq?') {
          if (args.length !== 2) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: `${op} expects 2 arguments.` });
            return;
          }
          compileExpr(ctx, out, args[0], locals, inClosure);
          emit(ctx, out, 'PUSH R0 ; save lhs', expr.line);
          compileExpr(ctx, out, args[1], locals, inClosure);
          emit(ctx, out, 'POP R1 ; restore lhs', expr.line);
          if (op === 'eq?') {
            emit(ctx, out, 'EQ R0, R1, R0', expr.line);
          } else {
            emit(ctx, out, 'CMP R1, R0', expr.line);
            const tLbl = nextLabel(ctx, 'cmp_t');
            const endLbl = nextLabel(ctx, 'cmp_e');
            const jmp = op === '=' ? 'JZ' : op === '<' ? 'JLT' : op === '>' ? 'JGT' : op === '<=' ? 'JLE' : 'JGE';
            emit(ctx, out, `${jmp} FLAGS, ${tLbl}`, expr.line);
            emit(ctx, out, 'LOADB R0, 0', expr.line);
            emit(ctx, out, `JMP ${endLbl}`, expr.line);
            emit(ctx, out, `${tLbl}:`, expr.line);
            emit(ctx, out, 'LOADB R0, 1', expr.line);
            emit(ctx, out, `${endLbl}:`, expr.line);
          }
          return;
        }

        // Built-in: cons / car / cdr / predicates
        if (op === 'cons') {
          if (args.length !== 2) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: 'cons expects 2 arguments.' });
            return;
          }
          compileExpr(ctx, out, args[0], locals, inClosure);
          emit(ctx, out, 'PUSH R0 ; save car', expr.line);
          compileExpr(ctx, out, args[1], locals, inClosure);
          emit(ctx, out, 'POP R1 ; restore car', expr.line);
          emit(ctx, out, 'CONS R0, R1, R0', expr.line);
          return;
        }

        if (op === 'car' || op === 'cdr' || op === 'null?' || op === 'pair?' || op === 'atom?') {
          if (args.length !== 1) {
            ctx.errors.push({ line: expr.line, phase: 'compile', message: `${op} expects 1 argument.` });
            return;
          }
          compileExpr(ctx, out, args[0], locals, inClosure);
          const instr =
            op === 'car' ? 'CAR' : op === 'cdr' ? 'CDR' : op === 'null?' ? 'NULLP' : op === 'pair?' ? 'PAIRP' : 'ATOMP';
          emit(ctx, out, `${instr} R0, R0`, expr.line);
          return;
        }

        if (op === 'list') {
          emit(ctx, out, 'LOADN ; empty list ()', expr.line);
          for (let i = args.length - 1; i >= 0; i -= 1) {
            emit(ctx, out, 'PUSH R0 ; save tail', args[i].line);
            compileExpr(ctx, out, args[i], locals, inClosure);
            emit(ctx, out, 'POP R1 ; restore tail', args[i].line);
            emit(ctx, out, 'CONS R0, R0, R1', args[i].line);
          }
          return;
        }

        if (op === 'print' || op === 'emit') {
          for (const a of args) {
            compileExpr(ctx, out, a, locals, inClosure);
            emit(ctx, out, 'PRINT R0', a.line);
          }
          return;
        }

        // Special form: and (short-circuiting, returns last truthy or first falsy/nil)
        if (op === 'and') {
          if (args.length === 0) {
            emit(ctx, out, 'LOADB R0, 1', expr.line);
            return;
          }
          const endLbl = nextLabel(ctx, 'and_end');
          for (let i = 0; i < args.length; i += 1) {
            compileExpr(ctx, out, args[i], locals, inClosure);
            if (i < args.length - 1) {
              emit(ctx, out, `JZ R0, ${endLbl}`, args[i].line);
            }
          }
          emit(ctx, out, `${endLbl}:`, expr.line);
          return;
        }

        // Special form: or (short-circuiting, returns first truthy or last value)
        if (op === 'or') {
          if (args.length === 0) {
            emit(ctx, out, 'LOADN', expr.line);
            return;
          }
          const endLbl = nextLabel(ctx, 'or_end');
          for (let i = 0; i < args.length; i += 1) {
            compileExpr(ctx, out, args[i], locals, inClosure);
            if (i < args.length - 1) {
              emit(ctx, out, `JNZ R0, ${endLbl}`, args[i].line);
            }
          }
          emit(ctx, out, `${endLbl}:`, expr.line);
          return;
        }
      }

      // General function call: push args left-to-right, evaluate callee into R1, CALLR
      for (const a of args) {
        compileExpr(ctx, out, a, locals, inClosure);
        emit(ctx, out, 'PUSH R0 ; push arg', a.line);
      }
      compileExpr(ctx, out, head, locals, inClosure);
      emit(ctx, out, 'MOV R1, R0', expr.line);
      emit(ctx, out, `CALLR R1, ${args.length}`, expr.line);
    }
  }
}

function extractParams(expr: SExpr, ctx: CompileContext): string[] | null {
  if (expr.kind === 'nil') return [];
  if (expr.kind !== 'list') {
    ctx.errors.push({ line: expr.line, phase: 'compile', message: 'Expected parameter list.' });
    return null;
  }
  const params: string[] = [];
  for (const item of expr.items) {
    if (item.kind !== 'symbol') {
      ctx.errors.push({ line: item.line, phase: 'compile', message: 'Parameter name must be a symbol.' });
      return null;
    }
    params.push(item.name);
  }
  return params;
}

function compileFunctionBlock(
  ctx: CompileContext,
  label: string,
  name: string,
  params: string[],
  body: SExpr[],
  sourceLine: number,
  isClosure = false
) {
  const fnOut: EmittedLine[] = [];
  const fnLocals = new Map<string, number>();
  // Calling convention: [arg_0, ..., arg_{k-1}, saved_ret, saved_fp] <- FP points right after saved_fp
  // Therefore arg_i sits at offset: -(params.length + 2) + i
  for (let i = 0; i < params.length; i += 1) {
    fnLocals.set(params[i], -(params.length + 2) + i);
  }

  emit(ctx, fnOut, `${label}: ; ${name ? `fn ${name}` : 'lambda'}(${params.join(' ')})`, sourceLine);
  for (const b of body) {
    compileExpr(ctx, fnOut, b, fnLocals, isClosure);
  }
  emit(ctx, fnOut, `RET ${params.length}`, sourceLine);
  ctx.fnBlocks.push(fnOut);
}

function lowerInfixLogic(rhs: string): string {
  // Handle simple top-level infix `a || b` and `a && b` inside `:=` RHS
  if (rhs.includes('||')) {
    const parts = rhs.split('||').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return `(or ${parts.map(lowerInfixLogic).join(' ')})`;
    }
  }
  if (rhs.includes('&&')) {
    const parts = rhs.split('&&').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return `(and ${parts.map(lowerInfixLogic).join(' ')})`;
    }
  }
  return rhs;
}

/**
 * Supports parsing prompt shorthand lines:
 * - `Be <> := (. asm (.lisp ()))`
 * - `bind /dev/fb0 to self and self to /dev/fb0`
 * - `emit HWA`
 * - `() := self && /dev/fb0`
 * - `() := (. HWA HWA[])`
 * - `self := () || HWA`
 * while leaving all standard S-expressions untouched and keeping paren checks strict.
 */
function preprocessSource(source: string): string {
  const lines = source.split('\n');
  return lines
    .map((line) => {
      const commentIdx = line.indexOf(';');
      const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
      const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';
      const trimmed = codePart.trim();
      const suffix = commentPart ? ' ' + commentPart : '';

      // Bidirectional bind shorthand: `bind A to B and B to A`
      const bindMatch = trimmed.match(/^bind\s+([^\s()]+)\s+to\s+([^\s()]+)\s+and\s+([^\s()]+)\s+to\s+([^\s()]+)$/i);
      if (bindMatch) {
        const [, a, b] = bindMatch;
        return `(begin (:= ${a} (cons '${b} 'bound)) (:= ${b} (cons '${a} ${a})))${suffix}`;
      }

      // Arrow cycle shorthand: `*->self->*`
      const cycleMatch = trimmed.match(/^([^\s()]+)->([^\s()]+)->([^\s()]+)$/);
      if (cycleMatch && !trimmed.startsWith('(')) {
        const [, a, b, c] = cycleMatch;
        return `(begin (:= ${b} '${b}) (:= ${a} '${a}) (:= ${c} (list '${a} ${b} '${c})))${suffix}`;
      }

      // Single-line emit shorthand: `emit HWA`
      const emitMatch = trimmed.match(/^emit\s+([^\s()]+)$/i);
      if (emitMatch && !trimmed.startsWith('(')) {
        return `(emit ${emitMatch[1]})${suffix}`;
      }

      // Witness-qualified binding shorthand: `&*==*& as self := (. self self[])`
      const asMatch = trimmed.match(/^([^\s()]+)\s+as\s+(\(\)|[^\s()]+)\s*:=\s*(.+)$/);
      if (asMatch && !trimmed.startsWith('(')) {
        const witnessSym = asMatch[1];
        const targetRaw = asMatch[2] === '()' ? 'unit' : asMatch[2];
        const target = targetRaw
          .replace(/\bHWA\[\]/g, 'HWA_MESH')
          .replace(/\bself\[\]/g, 'SELF_MESH');
        const rhs = lowerInfixLogic(asMatch[3].trim())
          .replace(/\bHWA\[\]/g, 'HWA_MESH')
          .replace(/\bself\[\]/g, 'SELF_MESH');
        return `(begin (:= SELF_WITNESS '${witnessSym}) (:= ${target} (cons SELF_WITNESS ${rhs})))${suffix}`;
      }

      // Infix binding shorthand including `()` unit symbol and `&&` / `||`
      const infixMatch = trimmed.match(/^(?:Be\s+)?(\(\)|[^\s()]+)\s*:=\s*(.+)$/);
      if (infixMatch && (!trimmed.startsWith('(') || infixMatch[1] === '()')) {
        const targetRaw = infixMatch[1] === '()' ? 'unit' : infixMatch[1];
        const target = targetRaw
          .replace(/\bHWA\[\]/g, 'HWA_MESH')
          .replace(/\bself\[\]/g, 'SELF_MESH');
        const rhs = lowerInfixLogic(infixMatch[2].trim())
          .replace(/\bHWA\[\]/g, 'HWA_MESH')
          .replace(/\bself\[\]/g, 'SELF_MESH');
        return `(:= ${target} ${rhs})${suffix}`;
      }

      return line;
    })
    .join('\n');
}

export function compileLispToAsm(source: string, existingGlobals: string[] = []): {
  asm: string;
  lineMap: Array<number | undefined>;
  errors: CompileError[];
} {
  const normalized = preprocessSource(source);
  const { forms, errors: parseErrors } = parseLisp(normalized);
  if (parseErrors.length > 0) {
    return { asm: '', lineMap: [], errors: parseErrors };
  }

  const ctx: CompileContext = {
    lines: [],
    fnBlocks: [],
    labelCounter: 0,
    knownGlobals: new Set(existingGlobals),
    errors: [],
  };

  // Pre-scan top-level defines so forward references and recursion compile cleanly
  for (const form of forms) {
    if (form.kind === 'list' && form.items.length >= 2 && form.items[0].kind === 'symbol' && isDefineHead(form.items[0].name)) {
      const target = form.items[1];
      if (target.kind === 'symbol') {
        ctx.knownGlobals.add(target.name);
      } else if (target.kind === 'list' && target.items[0]?.kind === 'symbol') {
        ctx.knownGlobals.add(target.items[0].name);
      }
    }
  }

  for (const form of forms) {
    compileExpr(ctx, ctx.lines, form, new Map(), false);
  }

  emit(ctx, ctx.lines, 'HALT', forms.length ? forms[forms.length - 1].line : 1);

  const combined: EmittedLine[] = [...ctx.lines];
  for (const block of ctx.fnBlocks) {
    combined.push({ text: '' });
    combined.push(...block);
  }

  return {
    asm: combined.map((l) => l.text).join('\n'),
    lineMap: combined.map((l) => l.sourceLine),
    errors: ctx.errors,
  };
}


