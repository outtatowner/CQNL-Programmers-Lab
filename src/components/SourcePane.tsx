import { useRef, useState } from 'react';
import { AlertCircle, CornerDownLeft, Trash2 } from 'lucide-react';
import type { CompileError, ReplEntry } from '../engine/types';

interface SourcePaneProps {
  mode: 'lisp' | 'asm';
  code: string;
  onChangeCode: (next: string) => void;
  activeLine?: number;
  errors: CompileError[];
  output: string[];
  replHistory: ReplEntry[];
  onEvalRepl: (expr: string) => void;
  onClearRepl: () => void;
  onRunShortcut: () => void;
}

export function SourcePane({
  mode,
  code,
  onChangeCode,
  activeLine,
  errors,
  output,
  replHistory,
  onEvalRepl,
  onClearRepl,
  onRunShortcut,
}: SourcePaneProps) {
  const [replInput, setReplInput] = useState('');
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const lines = code.split('\n');
  const errorLines = new Set(errors.map((e) => e.line));

  const syncScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onRunShortcut();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + '  ' + code.slice(end);
      onChangeCode(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const handleReplSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replInput.trim();
    if (!trimmed) return;
    onEvalRepl(trimmed);
    setReplInput('');
  };

  return (
    <section className="flex min-h-[380px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F] lg:min-h-0">
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
        <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          {mode === 'lisp' ? 'Lisp Source' : 'Assembly Source'}
        </h2>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
          {lines.length} {lines.length === 1 ? 'line' : 'lines'} · Cmd+Enter to run
        </span>
      </div>

      {/* Line-numbered code editor */}
      <div className="relative flex min-h-[200px] flex-1 overflow-hidden">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="select-none overflow-hidden border-r border-slate-100 bg-slate-50/70 py-3 text-right font-mono text-[12px] leading-6 text-slate-400 tabular-nums dark:border-slate-800/80 dark:bg-[#0B0F17]/60 dark:text-slate-600"
          style={{ width: '42px' }}
        >
          {lines.map((_, idx) => {
            const ln = idx + 1;
            const isActive = activeLine === ln;
            const isErr = errorLines.has(ln);
            return (
              <div
                key={ln}
                className={`pr-2.5 ${
                  isErr
                    ? 'bg-red-50 font-semibold text-red-600 dark:bg-red-950/50 dark:text-red-400'
                    : isActive
                      ? 'bg-blue-50 font-semibold text-blue-600 dark:bg-blue-950/50 dark:text-blue-400'
                      : ''
                }`}
              >
                {ln}
              </div>
            );
          })}
        </div>

        <textarea
          ref={textareaRef}
          value={code}
          onChange={(e) => onChangeCode(e.target.value)}
          onScroll={syncScroll}
          onKeyDown={handleKeyDown}
          wrap="off"
          spellCheck={false}
          aria-label={mode === 'lisp' ? 'Lisp source code editor' : 'Assembly source code editor'}
          className="flex-1 resize-none overflow-x-auto whitespace-pre bg-transparent px-3.5 py-3 font-mono text-[12.5px] leading-6 text-slate-900 placeholder-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder-slate-600"
          placeholder={mode === 'lisp' ? '(emit (+ 19 23))' : 'LOADI R0, 42\nPRINT R0\nHALT'}
        />
      </div>

      {/* Inline diagnostics */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2 border-t border-red-200 bg-red-50/90 px-3.5 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="min-w-0">
            <span className="font-medium">
              Line {errors[0].line} ({errors[0].phase}):
            </span>{' '}
            {errors[0].message}
          </div>
        </div>
      )}

      {/* Program Output + Interactive REPL */}
      <div className="flex flex-col border-t border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-[#0B0F17]/70">
        <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-1.5 dark:border-slate-800/80">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Output & REPL</span>
          {(output.length > 0 || replHistory.length > 0) && (
            <button
              type="button"
              onClick={onClearRepl}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div className="max-h-36 min-h-[76px] overflow-y-auto px-3.5 py-2 font-mono text-[12px] leading-5">
          {output.length === 0 && replHistory.length === 0 ? (
            <p className="text-slate-400 dark:text-slate-500">
              Press Run to execute, or evaluate an expression below.
            </p>
          ) : (
            <div className="space-y-1">
              {output.map((line, i) => (
                <div key={`out-${i}`} className="flex items-baseline gap-2 text-emerald-700 dark:text-emerald-400">
                  <span className="select-none text-[10px] text-slate-400">out</span>
                  <span className="break-all">{line}</span>
                </div>
              ))}
              {replHistory.map((entry) => (
                <div key={entry.id} className="space-y-0.5 border-t border-slate-200/60 pt-1 dark:border-slate-800/70">
                  <div className="flex items-baseline gap-1.5 text-slate-600 dark:text-slate-400">
                    <span className="select-none text-blue-600 dark:text-blue-400">&gt;</span>
                    <span className="break-all">{entry.input}</span>
                  </div>
                  {entry.error ? (
                    <div className="pl-3.5 text-red-600 dark:text-red-400">{entry.error}</div>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2 pl-3.5">
                      <span className="break-all text-slate-900 dark:text-slate-100">{entry.result}</span>
                      <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                        {entry.asmLines} op · {entry.cycles} cyc
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={handleReplSubmit}
          className="flex items-center gap-2 border-t border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]"
        >
          <span aria-hidden="true" className="select-none font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
            &gt;
          </span>
          <input
            type="text"
            value={replInput}
            onChange={(e) => setReplInput(e.target.value)}
            aria-label="Evaluate Lisp expression"
            placeholder="Try (+ 19 23) or (car '(asm lisp))"
            className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-slate-900 placeholder-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder-slate-500"
          />
          <button
            type="submit"
            aria-label="Evaluate expression"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
          >
            <CornerDownLeft className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </section>
  );
}
