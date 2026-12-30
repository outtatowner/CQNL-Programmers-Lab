/**
 * End-to-end typemap spine:
 *   (. asm (. Qt<T> (. lisp ())))
 *
 * Same primitive T through:
 *   Qt<T> widget class
 *   Lisp (emit …) / (emit-T …) tags
 *   ASM PRINT kinds (PRINT R0 ; T=<t>)
 *   6NF valueType
 *   Quadbit cell
 *
 * self := student still seals; T only types the carrier.
 */

import type { Datastore6nfValueType } from './datastore_6nf';
import type { QuadbitVal } from './hwa_cons';
import {
  CQNL_PRIMITIVE_T,
  TYPE_WITNESS,
  qtClassToT,
  tToNf6,
  tValueToQuadbit,
  type CqnlPrimitiveT,
  type TypeWitness,
} from './qt_t_typemap';
import type { QtElementClass } from './qt_wysiwyg';

// ---------------------------------------------------------------------------
// PRINT kind — ASM-facing tag for T
// ---------------------------------------------------------------------------

/** ASM PRINT kind annotation: PRINT R0 ; T=int */
export type AsmPrintKind = CqnlPrimitiveT;

export interface TypedPrintOp {
  /** Register holding the value (convention: R0) */
  reg: 'R0' | 'R1' | 'R2' | 'R3';
  /** Primitive T */
  t: CqnlPrimitiveT;
  /** Full ASM line */
  asm: string;
  /** Optional source Lisp form */
  lisp?: string;
}

/**
 * Emit a typed PRINT line. VM still executes PRINT R0; the ; T= tag is the
 * typemap witness consumed by nf6/quadbit projectors and the Studio HUD.
 */
export function makeTypedPrint(
  t: CqnlPrimitiveT,
  reg: TypedPrintOp['reg'] = 'R0'
): TypedPrintOp {
  return {
    reg,
    t,
    asm: `PRINT ${reg} ; T=${t}`,
    lisp: `(emit-${t} …)`,
  };
}

export function parsePrintKindTag(asmLine: string): CqnlPrimitiveT | null {
  const m = /;\s*T=([a-z0-9]+)/i.exec(asmLine);
  if (!m) return null;
  const tag = m[1].toLowerCase() as CqnlPrimitiveT;
  return (CQNL_PRIMITIVE_T as readonly string[]).includes(tag) ? tag : null;
}

// ---------------------------------------------------------------------------
// Lisp emit tags — (emit-int 4) / (emit :int 4) / (emit 4) with inferred T
// ---------------------------------------------------------------------------

export type EmitTagForm =
  | { kind: 'tagged'; t: CqnlPrimitiveT; valueExpr: string }
  | { kind: 'bare'; valueExpr: string; inferredT: CqnlPrimitiveT };

const EMIT_PREFIX = /^emit-([a-z0-9]+)$/i;

/** Parse a Lisp call head + args into a typed emit form. */
export function parseEmitHead(
  head: string,
  args: string[]
): EmitTagForm | null {
  const h = head.trim().toLowerCase();

  // (emit-int 4) (emit-bool 1) …
  const pref = EMIT_PREFIX.exec(h);
  if (pref) {
    const t = pref[1].toLowerCase() as CqnlPrimitiveT;
    if (!(CQNL_PRIMITIVE_T as readonly string[]).includes(t)) return null;
    return { kind: 'tagged', t, valueExpr: args[0] ?? '0' };
  }

  if (h !== 'emit' && h !== 'print') return null;

  // (emit :int 4) or (emit int 4) — keyword / symbol type tag
  if (args.length >= 2) {
    const tagRaw = args[0].replace(/^:/, '').toLowerCase();
    if ((CQNL_PRIMITIVE_T as readonly string[]).includes(tagRaw)) {
      return {
        kind: 'tagged',
        t: tagRaw as CqnlPrimitiveT,
        valueExpr: args[1],
      };
    }
  }

  // (emit 4) — infer T from literal shape
  const v = args[0] ?? '()';
  return { kind: 'bare', valueExpr: v, inferredT: inferTFromLiteral(v) };
}

export function inferTFromLiteral(expr: string): CqnlPrimitiveT {
  const s = expr.trim();
  if (s === '()' || s === 'nil') return 'nil';
  if (s === 'true' || s === 'false' || s === '#t' || s === '#f') return 'bool';
  if (/^".*"$/.test(s) || /^sym:/.test(s)) return 'text';
  if (/^0x[0-9a-f]+$/i.test(s)) return 'q16';
  if (/^-?\d+$/.test(s)) return 'int';
  return 'int'; // default numeric carrier
}

/**
 * Compile one typed emit to ASM lines (LOAD* + PRINT ; T=).
 * Handles simple literals; complex exprs fall back to LOADG + PRINT.
 */
export function compileTypedEmitToAsm(form: EmitTagForm): string[] {
  const t = form.kind === 'tagged' ? form.t : form.inferredT;
  const v = form.kind === 'tagged' ? form.valueExpr : form.valueExpr;
  const lines: string[] = [];

  switch (t) {
    case 'nil':
      lines.push('LOADN ; ()');
      break;
    case 'bool': {
      const b = /^(1|true|#t)$/i.test(v.trim()) ? 1 : 0;
      lines.push(`LOADB R0, ${b}`);
      break;
    }
    case 'int':
    case 'event':
    case 'ratio': {
      const n = Number(v);
      lines.push(`LOADI R0, ${Number.isFinite(n) ? Math.trunc(n) : 0}`);
      break;
    }
    case 'q16':
      if (/^0x/i.test(v.trim())) {
        lines.push(`LOADI R0, ${parseInt(v.trim(), 16) || 0} ; q16`);
      } else {
        const n = Number(v);
        lines.push(`LOADI R0, ${Number.isFinite(n) ? Math.trunc(n) : 0} ; q16`);
      }
      break;
    case 'text':
    case 'enum': {
      const str = v.replace(/^"|"$/g, '');
      lines.push(`LOADS R0, ${JSON.stringify(str)}`);
      break;
    }
    default:
      lines.push(`LOADG R0, ${JSON.stringify(v)}`);
  }

  lines.push(makeTypedPrint(t).asm);
  return lines;
}

/** Compile a full Lisp source fragment of emit forms into typed ASM. */
export function compileEmitSpineLisp(source: string): {
  asmLines: string[];
  tags: CqnlPrimitiveT[];
  errors: string[];
} {
  const asmLines: string[] = [];
  const tags: CqnlPrimitiveT[] = [];
  const errors: string[] = [];

  // Minimal S-expr scan for (emit…) / (emit-T…) top-level lists
  const re =
    /\(\s*(emit-[a-z0-9]+|emit|print)\s*([^)]*)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const head = m[1];
    const argStr = m[2].trim();
    const args = argStr.length === 0 ? [] : splitArgs(argStr);
    const form = parseEmitHead(head, args);
    if (!form) {
      errors.push(`untyped emit: (${head} ${argStr})`);
      continue;
    }
    const t = form.kind === 'tagged' ? form.t : form.inferredT;
    tags.push(t);
    asmLines.push(...compileTypedEmitToAsm(form));
  }

  if (asmLines.length > 0 && !asmLines.some((l) => l.startsWith('HALT'))) {
    asmLines.push('HALT');
  }
  return { asmLines, tags, errors };
}

function splitArgs(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      inStr = !inStr;
      cur += c;
      continue;
    }
    if (!inStr && /\s/.test(c)) {
      if (cur) out.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------------------------------------------------------------------------
// Full chain: Qt class + value → Lisp emit tag → ASM PRINT → nf6 → quadbit
// ---------------------------------------------------------------------------

export interface SpineProjection {
  t: CqnlPrimitiveT;
  witness: TypeWitness;
  /** Canonical Lisp emit form */
  lispEmit: string;
  /** Typed ASM lines */
  asmLines: string[];
  /** 6NF valueType (null if nil) */
  nf6ValueType: Datastore6nfValueType | null;
  nf6Value: string;
  /** Quadbit */
  quadbit: QuadbitVal;
}

/**
 * One morphism along the full spine for a widget value.
 */
export function projectSpine(
  qtClass: QtElementClass,
  rawValue: string
): SpineProjection {
  const t = qtClassToT(qtClass);
  const witness = TYPE_WITNESS[t];
  const nf6 = tToNf6(t);

  let lispEmit: string;
  switch (t) {
    case 'nil':
      lispEmit = '(emit-nil ())';
      break;
    case 'text':
    case 'enum':
      lispEmit = `(emit-${t} ${JSON.stringify(rawValue)})`;
      break;
    default:
      lispEmit = `(emit-${t} ${rawValue})`;
  }

  const form: EmitTagForm = {
    kind: 'tagged',
    t,
    valueExpr:
      t === 'text' || t === 'enum' ? JSON.stringify(rawValue) : rawValue || '0',
  };

  return {
    t,
    witness,
    lispEmit,
    asmLines: compileTypedEmitToAsm(form),
    nf6ValueType: nf6.valueType,
    nf6Value: rawValue,
    quadbit: tValueToQuadbit(t, rawValue),
  };
}

/**
 * Lower an entire widget list into a joint Lisp + ASM program sharing T tags.
 */
export function lowerWidgetsToEmitSpine(
  widgets: ReadonlyArray<{ qtClass: QtElementClass; value: string; id?: string }>
): {
  lisp: string;
  asm: string;
  projections: SpineProjection[];
} {
  const projections = widgets.map((w) => projectSpine(w.qtClass, w.value));
  const lisp = [
    '; (. asm (. Qt<T> (. lisp ()))) — typed emit spine',
    '(define self student)',
    ...projections.map((p, i) => {
      const id = widgets[i].id ?? `w${i}`;
      return `${p.lispEmit} ; ${id} Qt<${p.t}>`;
    }),
  ].join('\n');

  const asm = [
    '; typed PRINT spine — T tags shared with Lisp/Qt/nf6/quadbit',
    ...projections.flatMap((p) => p.asmLines.filter((l) => !l.startsWith('HALT'))),
    'HALT',
  ].join('\n');

  return { lisp, asm, projections };
}

/** Witness equation as Lisp comment block. */
export const SPINE_EQUATION_LISP = `; (. asm (. Qt<T> (. lisp ())))
; T ∈ {nil,bool,int,q16,text,event,ratio,enum}
; (emit-T v) → PRINT R0 ; T=<t> → nf6(T) → quadbit(T)
; self := student
`;
