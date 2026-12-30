import { Fragment } from 'react';
import { tokenizeCodeLine, type CodeLang, type TokenKind } from '../engine/diagnostics';

export type { CodeLang };

interface CodeHighlightProps {
  code: string;
  lang: CodeLang;
  className?: string;
}

const DARK_TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: 'text-slate-200',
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
 * Zero-dependency, XSS-safe React token syntax highlighter sharing its tokenizer
 * with the live editable <CodeEditor /> component.
 */
export function CodeHighlight({ code, lang, className = '' }: CodeHighlightProps) {
  const lines = code.split(/\r?\n/);

  return (
    <pre className={`overflow-auto bg-slate-950 font-mono text-xs leading-relaxed ${className}`}>
      <code>
        {lines.map((line, lineIdx) => (
          <Fragment key={lineIdx}>
            {tokenizeCodeLine(line, lang).map((tok, tokIdx) => (
              <span key={tokIdx} className={DARK_TOKEN_CLASSES[tok.kind]}>
                {tok.text}
              </span>
            ))}
            {lineIdx < lines.length - 1 ? '\n' : null}
          </Fragment>
        ))}
      </code>
    </pre>
  );
}

