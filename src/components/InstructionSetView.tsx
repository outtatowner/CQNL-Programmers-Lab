import { useState } from 'react';
import { Search } from 'lucide-react';
import { toHex } from '../engine/lisp';
import { OPCODE_TABLE } from '../engine/vm';
import type { OpcodeSpec } from '../engine/types';

type FilterCat = 'all' | OpcodeSpec['category'];

const CATEGORIES: Array<{ id: FilterCat; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'data', label: 'Data' },
  { id: 'alu', label: 'ALU' },
  { id: 'control', label: 'Control' },
  { id: 'lisp', label: 'Lisp' },
  { id: 'io', label: 'I/O' },
];

const LISP_FORMS = [
  { syntax: 'Be <> := (. asm (.lisp ()))', desc: 'Top-level infix binding shorthand normalized to prefix :=.' },
  { syntax: '(define name expr) / (:= name expr)', desc: 'Binds a value or named recursive function in the global table.' },
  { syntax: '(lambda (x y) body)', desc: 'Creates a callable closure value capturing its enclosing environment.' },
  { syntax: '(let ((x e1) (y e2)) body)', desc: 'Evaluates local bindings in a fresh stack frame.' },
  { syntax: '(if test then else)', desc: 'Branches on truthiness (anything except #f, nil, and 0).' },
  { syntax: '(cons a b) · (car p) · (cdr p)', desc: 'Allocates and inspects 8-byte cons cells on the heap.' },
  { syntax: "'(a b c) · (list 1 2 3)", desc: 'Constructs quoted or evaluated linked-list spines terminated by ().' },
  { syntax: '(. a (.b ()))', desc: 'Minimalist dot-pair shorthand constructing tagged cons cells.' },
];

export function InstructionSetView() {
  const [cat, setCat] = useState<FilterCat>('all');
  const [query, setQuery] = useState('');

  const filtered = OPCODE_TABLE.filter((spec) => {
    if (cat !== 'all' && spec.category !== cat) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      spec.opcode.toLowerCase().includes(q) ||
      spec.description.toLowerCase().includes(q) ||
      spec.operands.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-[1160px] space-y-8 px-4 py-6 sm:px-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Instruction Set & Language Guide
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Every S-expression compiles down to this {OPCODE_TABLE.length}-opcode register machine with fixed 32-bit encoded words and a dedicated cons-cell heap.
        </p>
      </div>

      {/* 4-stage pipeline summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { step: '01. Read', title: 'S-Expression Reader', body: 'Tokenizes symbols, numbers, dotted pairs, quotes, and infix Be <> := bindings.' },
          { step: '02. Compile', title: 'Register Codegen', body: 'Lowers special forms, recursion, and cons operations into labeled assembly.' },
          { step: '03. Assemble', title: '32-Bit Words', body: 'Resolves labels and packs each instruction into an opcode byte plus operand fields.' },
          { step: '04. Execute', title: 'Live Heap VM', body: 'Steps deterministically through R0–R3, SP, FP, HP, IP with full step-back history.' },
        ].map((item) => (
          <div
            key={item.step}
            className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]"
          >
            <p className="font-mono text-[11px] text-slate-400 dark:text-slate-500">{item.step}</p>
            <h2 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{item.body}</p>
          </div>
        ))}
      </section>

      {/* Opcode table with search + filter */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/70">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  cat === c.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter opcodes..."
              aria-label="Filter instruction set"
              className="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17]/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Hex</th>
                  <th className="px-4 py-2.5 font-medium">Mnemonic</th>
                  <th className="px-4 py-2.5 font-medium">Operands</th>
                  <th className="px-4 py-2.5 font-medium">Category</th>
                  <th className="px-4 py-2.5 text-right font-medium">Cycles</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filtered.map((spec) => (
                  <tr key={spec.opcode} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-2 font-mono text-slate-400 tabular-nums">{toHex(spec.hex, 2)}</td>
                    <td className="px-4 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {spec.opcode}
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-600 dark:text-slate-300">
                      {spec.operands || '—'}
                    </td>
                    <td className="px-4 py-2 text-slate-500 dark:text-slate-400">{spec.category}</td>
                    <td className="px-4 py-2 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                      {spec.cycles}
                    </td>
                    <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{spec.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              No instructions match "{query}".
            </p>
          )}
        </div>
      </section>

      {/* Lisp special forms */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Core Lisp Forms</h2>
        <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0F141F]">
          {LISP_FORMS.map((f) => (
            <div key={f.syntax} className="grid gap-1 px-4 py-3 sm:grid-cols-[290px_1fr] sm:items-baseline sm:gap-4">
              <code className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400">{f.syntax}</code>
              <span className="text-xs text-slate-600 dark:text-slate-300">{f.desc}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}


