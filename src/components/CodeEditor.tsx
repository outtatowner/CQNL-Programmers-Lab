import { Fragment, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  analyzeSource,
  findMatchingParen,
  tokenizeCodeLine,
  type CodeLang,
  type DiagnosticItem,
  type TokenKind,
} from '../engine/diagnostics';

interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  lang: CodeLang;
  ariaLabel: string;
  placeholder?: string;
  activeLine?: number;
  externalDiagnostics?: DiagnosticItem[];
  knownGlobals?: string[];
  onRunShortcut?: () => void;
  heightClass?: string;
  variant?: 'adaptive' | 'dark';
  showDiagnosticsBar?: boolean;
  readOnly?: boolean;
}

const ADAPTIVE_TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: 'text-slate-900 dark:text-slate-100',
  comment: 'text-slate-400 italic dark:text-slate-500',
  string: 'text-emerald-700 dark:text-emerald-300',
  number: 'text-amber-700 dark:text-amber-300',
  keyword: 'text-blue-700 font-semibold dark:text-sky-300',
  type: 'text-violet-700 dark:text-violet-300',
  operator: 'text-cyan-700 dark:text-cyan-300',
  punct: 'text-slate-500 dark:text-slate-400',
  tag: 'text-rose-700 dark:text-rose-300',
  label: 'text-amber-800 font-semibold dark:text-yellow-300',
  bool: 'text-pink-700 font-semibold dark:text-pink-300',
};

const DARK_TOKEN_CLASSES: Record<TokenKind, string> = {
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

/**
 * Editable syntax-highlighted code editor with real-time error detection,
 * inline underline markers, bracket matching, line-number gutter, and
 * clickable diagnostics tray.
 */
export function CodeEditor({
  value,
  onChange,
  lang,
  ariaLabel,
  placeholder,
  activeLine,
  externalDiagnostics = [],
  knownGlobals = [],
  onRunShortcut,
  heightClass = 'min-h-[220px] flex-1',
  variant = 'adaptive',
  showDiagnosticsBar = true,
  readOnly = false,
}: CodeEditorProps) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [cursorIndex, setCursorIndex] = useState(0);
  const [showAllDiags, setShowAllDiags] = useState(false);

  const lines = useMemo(() => value.split('\n'), [value]);

  const analysis = useMemo(() => {
    if (lang === 'lisp' || lang === 'asm') {
      return analyzeSource(value, lang, knownGlobals);
    }
    return {
      diagnostics: [],
      parenPairs: [],
      errorCount: 0,
      warningCount: 0,
      isValid: true,
      compiledAsm: '',
      lineMap: [],
    };
  }, [value, lang, knownGlobals]);

  const allDiagnostics = useMemo(() => {
    if (externalDiagnostics.length === 0) return analysis.diagnostics;
    const seen = new Set(analysis.diagnostics.map((d) => `${d.line}:${d.message}`));
    const merged = [...analysis.diagnostics];
    for (const ext of externalDiagnostics) {
      if (!seen.has(`${ext.line}:${ext.message}`)) {
        merged.push(ext);
      }
    }
    return merged.sort((a, b) => a.line - b.line || a.col - b.col);
  }, [analysis.diagnostics, externalDiagnostics]);

  const errorCount = allDiagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = allDiagnostics.filter((d) => d.severity === 'warning').length;

  const lineSeverityMap = useMemo(() => {
    const map = new Map<number, 'error' | 'warning'>();
    for (const d of allDiagnostics) {
      const prev = map.get(d.line);
      if (d.severity === 'error') map.set(d.line, 'error');
      else if (d.severity === 'warning' && prev !== 'error') map.set(d.line, 'warning');
    }
    return map;
  }, [allDiagnostics]);

  const matchedParen = useMemo(
    () => (lang === 'lisp' ? findMatchingParen(analysis.parenPairs, cursorIndex) : null),
    [lang, analysis.parenPairs, cursorIndex]
  );

  const tokenClasses = variant === 'dark' ? DARK_TOKEN_CLASSES : ADAPTIVE_TOKEN_CLASSES;

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && onRunShortcut) {
      e.preventDefault();
      onRunShortcut();
      return;
    }
    if (e.key === 'Tab' && !readOnly) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = value.slice(0, start) + '  ' + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
        setCursorIndex(start + 2);
      });
    }
  };

  const jumpToLine = (line: number, col = 1) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const parts = value.split('\n');
    let offset = 0;
    for (let i = 0; i < Math.min(line - 1, parts.length); i += 1) {
      offset += parts[i].length + 1;
    }
    offset += Math.max(0, col - 1);
    ta.focus();
    ta.setSelectionRange(offset, offset);
    setCursorIndex(offset);
  };

  const surfaceBg =
    variant === 'dark'
      ? 'bg-slate-950'
      : 'bg-white dark:bg-[#0F141F]';

  const gutterBg =
    variant === 'dark'
      ? 'border-slate-800/80 bg-[#070B12] text-slate-600'
      : 'border-slate-100 bg-slate-50/80 text-slate-400 dark:border-slate-800/80 dark:bg-[#0B0F17]/70 dark:text-slate-600';

  const caretClass =
    variant === 'dark'
      ? 'caret-sky-300'
      : 'caret-slate-900 dark:caret-sky-300';

  // Render highlighted lines with optional matched-paren & wavy error underline overlays
  const renderHighlightedLine = (lineText: string, lineIdx: number) => {
    const ln = lineIdx + 1;
    const sev = lineSeverityMap.get(ln);
    const tokens = tokenizeCodeLine(lineText, lang);
    const isParenLine =
      matchedParen && (matchedParen.openLine === ln || matchedParen.closeLine === ln);

    let colCursor = 1;
    const content = tokens.map((tok, tokIdx) => {
      const tokStartCol = colCursor;
      colCursor += tok.text.length;

      // Highlight individual matched parentheses cleanly
      if (isParenLine && tok.kind === 'punct' && (tok.text === '(' || tok.text === ')')) {
        const hitOpen = matchedParen.openLine === ln && matchedParen.openCol === tokStartCol;
        const hitClose = matchedParen.closeLine === ln && matchedParen.closeCol === tokStartCol;
        if (hitOpen || hitClose) {
          return (
            <span
              key={tokIdx}
              className="rounded-xs bg-sky-500/25 font-semibold text-sky-600 ring-1 ring-sky-400/60 dark:bg-sky-400/25 dark:text-sky-200"
            >
              {tok.text}
            </span>
          );
        }
      }

      return (
        <span key={tokIdx} className={tokenClasses[tok.kind]}>
          {tok.text}
        </span>
      );
    });

    const lineHighlight =
      sev === 'error'
        ? variant === 'dark'
          ? 'bg-rose-500/12 decoration-rose-400 underline decoration-wavy decoration-1 underline-offset-4'
          : 'bg-rose-50/75 decoration-rose-500 underline decoration-wavy decoration-1 underline-offset-4 dark:bg-rose-500/12 dark:decoration-rose-400'
        : sev === 'warning'
          ? variant === 'dark'
            ? 'bg-amber-500/10 decoration-amber-400 underline decoration-wavy decoration-1 underline-offset-4'
            : 'bg-amber-50/75 decoration-amber-500 underline decoration-wavy decoration-1 underline-offset-4 dark:bg-amber-500/10 dark:decoration-amber-400'
          : activeLine === ln
            ? variant === 'dark'
              ? 'bg-sky-500/15'
              : 'bg-blue-50/80 dark:bg-sky-500/12'
            : '';

    return (
      <div key={ln} className={`min-h-[1.5rem] px-3.5 ${lineHighlight}`}>
        {lineText.length === 0 ? '\u200b' : content}
      </div>
    );
  };

  return (
    <div className={`flex min-w-0 flex-col overflow-hidden ${heightClass} ${surfaceBg}`}>
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Line number gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className={`w-[44px] shrink-0 select-none overflow-hidden border-r py-3 text-right font-mono text-[12px] leading-6 tabular-nums ${gutterBg}`}
        >
          {lines.map((_, idx) => {
            const ln = idx + 1;
            const sev = lineSeverityMap.get(ln);
            const isActive = activeLine === ln;
            return (
              <div
                key={ln}
                className={`h-6 pr-2.5 ${
                  sev === 'error'
                    ? variant === 'dark'
                      ? 'bg-rose-500/20 font-semibold text-rose-400'
                      : 'bg-rose-50 font-semibold text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                    : sev === 'warning'
                      ? variant === 'dark'
                        ? 'bg-amber-500/15 font-semibold text-amber-400'
                        : 'bg-amber-50 font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-400'
                      : isActive
                        ? variant === 'dark'
                          ? 'bg-sky-500/20 font-semibold text-sky-300'
                          : 'bg-blue-50 font-semibold text-blue-600 dark:bg-blue-950/50 dark:text-blue-400'
                        : ''
                }`}
              >
                {ln}
              </div>
            );
          })}
        </div>

        {/* Synchronized highlight layer + transparent editable textarea */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre py-3 font-mono text-[12.5px] leading-6"
          >
            {lines.map((lnText, idx) => (
              <Fragment key={idx}>{renderHighlightedLine(lnText, idx)}</Fragment>
            ))}
          </pre>

          <textarea
            ref={textareaRef}
            value={value}
            readOnly={readOnly}
            onChange={(e) => {
              onChange(e.target.value);
              setCursorIndex(e.target.selectionStart);
            }}
            onClick={(e) => setCursorIndex(e.currentTarget.selectionStart)}
            onKeyUp={(e) => setCursorIndex(e.currentTarget.selectionStart)}
            onSelect={(e) => setCursorIndex(e.currentTarget.selectionStart)}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label={ariaLabel}
            placeholder={placeholder}
            className={`relative z-10 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent px-3.5 py-3 font-mono text-[12.5px] leading-6 text-transparent selection:bg-sky-500/30 focus:outline-none ${caretClass}`}
          />
        </div>
      </div>

      {/* Live Diagnostics Tray */}
      {showDiagnosticsBar && (
        <div
          className={`border-t text-xs ${
            errorCount > 0
              ? variant === 'dark'
                ? 'border-rose-500/40 bg-rose-950/50 text-rose-200'
                : 'border-rose-200 bg-rose-50/90 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              : warningCount > 0
                ? variant === 'dark'
                  ? 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                  : 'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
                : variant === 'dark'
                  ? 'border-slate-800 bg-[#070B12] text-emerald-300'
                  : 'border-slate-200 bg-slate-50/70 text-emerald-700 dark:border-slate-800 dark:bg-[#0B0F17]/70 dark:text-emerald-400'
          }`}
        >
          {allDiagnostics.length === 0 ? (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>0 errors · 0 warnings</span>
              </span>
              <span className="opacity-70 tabular-nums">
                {lines.length} {lines.length === 1 ? 'line' : 'lines'}
              </span>
            </div>
          ) : (
            <div className="flex flex-col">
              <button
                type="button"
                role="alert"
                onClick={() =>
                  allDiagnostics.length > 1
                    ? setShowAllDiags((v) => !v)
                    : jumpToLine(allDiagnostics[0].line, allDiagnostics[0].col)
                }
                className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left transition-colors hover:opacity-90"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {allDiagnostics[0].severity === 'error' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    <span className="font-mono font-semibold">
                      Ln {allDiagnostics[0].line}:{allDiagnostics[0].col}
                    </span>{' '}
                    ({allDiagnostics[0].phase}) {allDiagnostics[0].message}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[10px] opacity-80 tabular-nums">
                  {errorCount}E · {warningCount}W{allDiagnostics.length > 1 ? (showAllDiags ? ' ▴' : ' ▾') : ''}
                </span>
              </button>

              {showAllDiags && allDiagnostics.length > 1 && (
                <ul className="max-h-28 overflow-y-auto border-t border-current/15 px-2 py-1">
                  {allDiagnostics.map((d, idx) => (
                    <li key={`${d.line}-${d.col}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => jumpToLine(d.line, d.col)}
                        className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left font-mono text-[11px] hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <span className="shrink-0 font-semibold tabular-nums">
                          {d.line}:{d.col}
                        </span>
                        <span className="truncate">{d.message}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

