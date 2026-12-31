import { Fragment, useMemo, useRef } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { tokenizeCodeLine, type CodeLang, type TokenKind } from '../engine/diagnostics';
import { compileLispToAsm } from '../engine/lisp';
import { getContextualHints } from '../engine/mc5d_flow_studio';

interface StudioCodePaneProps {
  mode: 'lisp' | 'asm' | '6nf';
  code: string;
  compiledAsm: string;
  theme: 'light' | 'dark';
  vmStatusText: string;
  vmHasError: boolean;
  onChangeMode: (mode: 'lisp' | 'asm' | '6nf') => void;
  onChangeCode: (next: string) => void;
  onRunNow: () => void;
  onAiSuggest?: () => void;
  onInsertAtom?: (jsonSnippet: string) => void;
  hideModeSwitch?: boolean;
  dense?: boolean;
}

const DARK_TOK: Record<TokenKind, string> = {
  plain: 'text-slate-100',
  comment: 'text-slate-500 italic',
  string: 'text-emerald-300',
  number: 'text-amber-300',
  keyword: 'text-sky-300 font-semibold',
  type: 'text-violet-300',
  operator: 'text-cyan-300',
  punct: 'text-slate-400',
  tag: 'text-rose-300',
  label: 'text-yellow-300 font-semibold',
  bool: 'text-pink-300 font-semibold',
};

const LIGHT_TOK: Record<TokenKind, string> = {
  plain: 'text-slate-900',
  comment: 'text-slate-400 italic',
  string: 'text-emerald-700',
  number: 'text-amber-700',
  keyword: 'text-sky-700 font-semibold',
  type: 'text-violet-700',
  operator: 'text-cyan-700',
  punct: 'text-slate-500',
  tag: 'text-rose-700',
  label: 'text-amber-800 font-semibold',
  bool: 'text-pink-700 font-semibold',
};

/**
 * Context-sensitive syntax-highlighted editor with inline clickable hints
 * and live compilation feedback for Lisp, ASM, and 6NF tuples.
 */
export function StudioCodePane({
  mode,
  code,
  compiledAsm,
  theme,
  vmStatusText,
  vmHasError,
  onChangeMode,
  onChangeCode,
  onRunNow,
  onAiSuggest,
  onInsertAtom,
  hideModeSwitch = false,
  dense = false,
}: StudioCodePaneProps) {
  const preRef = useRef<HTMLPreElement | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  const lang: CodeLang = mode === 'asm' ? 'asm' : mode === '6nf' ? 'json' : 'lisp';
  const activeText = mode === 'asm' ? compiledAsm : code;
  const lines = activeText.split(/\r?\n/);
  const palette = theme === 'dark' ? DARK_TOK : LIGHT_TOK;

  const compileErrors = useMemo(() => {
    if (mode !== 'lisp') return [];
    const res = compileLispToAsm(code || '()');
    return res.errors;
  }, [code, mode]);

  const hints = useMemo(() => getContextualHints(code, lang), [code, lang]);

  const handleHintClick = (insert: string) => {
    if (mode === '6nf' && onInsertAtom) {
      onInsertAtom(insert);
      return;
    }
    if (mode === 'asm') return;
    const base = code.trim() === '()' ? '' : code.trimEnd();
    const next = base ? `${base}\n${insert}` : insert;
    onChangeCode(next);
    taRef.current?.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {/* Mode + Actions */}
      <div
        className={`flex items-center gap-1.5 ${hideModeSwitch ? 'justify-end' : 'justify-between'}`}
      >
        {!hideModeSwitch && (
          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-slate-800/80">
            {(
              [
                { id: 'lisp', label: 'Lisp' },
                { id: 'asm', label: 'ASM' },
                { id: '6nf', label: '6NF' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                className={`rounded px-2 py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                  mode === m.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1">
          {onAiSuggest && (
            <button
              type="button"
              onClick={onAiSuggest}
              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300"
            >
              <Sparkles className="h-3 w-3" />
              <span>AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRunNow}
            className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-sky-700"
          >
            <Play className="h-3 w-3" />
            <span>Run</span>
          </button>
        </div>
      </div>

      {/* Contextual Hint Chips */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
          Hints
        </span>
        {hints.map((h) => (
          <button
            key={h.label}
            type="button"
            onClick={() => handleHintClick(h.insert)}
            title={h.insert}
            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 hover:border-sky-500 hover:bg-sky-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:border-sky-400 dark:hover:bg-sky-500/10"
          >
            {h.label}
          </button>
        ))}
      </div>

      {/* Syntax-Highlighted Editor Overlay (side-by-side Lisp ↔ ASM when dense/expanded) */}
      <div
        className={
          dense && mode === 'lisp'
            ? 'grid min-h-[180px] flex-1 grid-cols-2 gap-1.5 overflow-hidden'
            : 'flex min-h-[180px] flex-1 overflow-hidden'
        }
      >
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B0F17]">
          {dense && mode === 'lisp' && (
            <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              <span>Lisp Source</span>
              <span>{lines.length} ln</span>
            </div>
          )}
          <div className={`relative ${dense && mode === 'lisp' ? 'h-[calc(100%-20px)]' : 'h-full'} w-full`}>
            <pre
              ref={preRef}
              aria-hidden="true"
              className={`pointer-events-none h-full w-full overflow-auto whitespace-pre-wrap break-words font-mono ${
                dense ? 'p-2 text-[10.5px] leading-[1.35]' : 'p-2.5 text-[11.5px] leading-relaxed'
              }`}
            >
              <code>
                {lines.map((line, lineIdx) => (
                  <Fragment key={lineIdx}>
                    {tokenizeCodeLine(line, lang).map((tok, tokIdx) => (
                      <span key={tokIdx} className={palette[tok.kind]}>
                        {tok.text}
                      </span>
                    ))}
                    {lineIdx < lines.length - 1 ? '\n' : null}
                  </Fragment>
                ))}
              </code>
            </pre>

            {mode !== 'asm' && (
              <textarea
                ref={taRef}
                aria-label={mode === 'lisp' ? 'Highlighted Lisp editor' : 'Highlighted 6NF editor'}
                value={code}
                onChange={(e) => onChangeCode(e.target.value)}
                onScroll={(e) => {
                  if (!preRef.current) return;
                  preRef.current.scrollTop = e.currentTarget.scrollTop;
                  preRef.current.scrollLeft = e.currentTarget.scrollLeft;
                }}
                spellCheck={false}
                className={`absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre-wrap break-words bg-transparent font-mono text-transparent caret-sky-500 focus:outline-none ${
                  dense ? 'p-2 text-[10.5px] leading-[1.35]' : 'p-2.5 text-[11.5px] leading-relaxed'
                }`}
              />
            )}
          </div>
        </div>

        {dense && mode === 'lisp' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-100/80 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              <span>Compiled ASM</span>
              <span>{(compiledAsm || '').split(/\r?\n/).length} ln</span>
            </div>
            <pre
              aria-label="Live compiled ASM side-by-side"
              className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-2 font-mono text-[10.5px] leading-[1.35]"
            >
              <code>
                {(compiledAsm || '; empty').split(/\r?\n/).map((line, lineIdx, arr) => (
                  <Fragment key={lineIdx}>
                    {tokenizeCodeLine(line, 'asm').map((tok, tokIdx) => (
                      <span key={tokIdx} className={palette[tok.kind]}>
                        {tok.text}
                      </span>
                    ))}
                    {lineIdx < arr.length - 1 ? '\n' : null}
                  </Fragment>
                ))}
              </code>
            </pre>
          </div>
        )}
      </div>

      {/* Live Inline Compile / VM Status */}
      <div
        className={`rounded border px-2 py-1 font-mono text-[10px] ${
          compileErrors.length > 0 || vmHasError
            ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
            : 'border-emerald-300/70 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/30 dark:text-emerald-200'
        }`}
      >
        {compileErrors.length > 0
          ? `L${compileErrors[0].line}: ${compileErrors[0].message}`
          : vmStatusText}
      </div>
    </div>
  );
}
