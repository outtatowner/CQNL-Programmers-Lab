import { Fragment } from 'react';

export type CodeLang = 'lisp' | 'asm' | 'cpp' | 'html' | 'ini' | 'json' | 'plain';

interface CodeHighlightProps {
  code: string;
  lang: CodeLang;
  className?: string;
}

type TokenKind = 'plain' | 'comment' | 'string' | 'number' | 'keyword' | 'type' | 'punct' | 'tag';

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: 'text-slate-200',
  comment: 'text-slate-500 italic',
  string: 'text-emerald-300',
  number: 'text-amber-300',
  keyword: 'text-sky-300 font-semibold',
  type: 'text-violet-300',
  punct: 'text-slate-400',
  tag: 'text-rose-300',
};

const LISP_KEYWORDS = new Set([
  'define', 'lambda', 'let', 'if', 'cond', 'emit', 'list', 'car', 'cdr', 'cons', 'HWA', 'quote',
]);

const CPP_KEYWORDS = new Set([
  'include', 'pragma', 'once', 'define', 'static', 'constexpr', 'const', 'inline', 'struct',
  'template', 'typename', 'void', 'return', 'for', 'if', 'else', 'int', 'char', 'auto', 'true', 'false',
]);

const CPP_TYPES = new Set([
  'int8_t', 'uint8_t', 'int16_t', 'uint16_t', 'int32_t', 'uint32_t', 'int64_t', 'bool',
  'String', 'WiFiClient', 'WebServer', 'DrawFn', 'QtFb0Widget',
]);

const ASM_OPCODES = new Set([
  'LOADI', 'LOADS', 'LOADN', 'LOADG', 'STOREG', 'PUSH', 'POP', 'CONS', 'CAR', 'CDR',
  'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'PRINT', 'HALT', 'JMP', 'JZ', 'JNZ', 'CALL', 'RET', 'MOV', 'CMP',
]);

interface Token {
  kind: TokenKind;
  text: string;
}

function tokenizeLine(line: string, lang: CodeLang): Token[] {
  if (lang === 'plain') return [{ kind: 'plain', text: line }];

  const tokens: Token[] = [];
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

    // Identifiers & keywords
    const idMatch = rest.match(/^[A-Za-z_][A-Za-z0-9_<>.]*/);
    if (idMatch) {
      const word = idMatch[0];
      let kind: TokenKind = 'plain';
      if (lang === 'lisp' && LISP_KEYWORDS.has(word)) kind = 'keyword';
      else if (lang === 'lisp' && word.startsWith('Qt')) kind = 'type';
      else if (lang === 'asm' && ASM_OPCODES.has(word.toUpperCase())) kind = 'keyword';
      else if (lang === 'asm' && /^R\d+$/.test(word)) kind = 'type';
      else if (lang === 'cpp' && CPP_KEYWORDS.has(word)) kind = 'keyword';
      else if (lang === 'cpp' && (CPP_TYPES.has(word) || /^CQNL_/.test(word))) kind = 'type';
      else if (lang === 'json' && (word === 'true' || word === 'false' || word === 'null')) kind = 'keyword';
      else if (lang === 'ini' && line.includes('=') && i < line.indexOf('=')) kind = 'keyword';
      tokens.push({ kind, text: word });
      i += word.length;
      continue;
    }

    // Preprocessor # or brackets
    if (line[i] === '#' && lang === 'cpp') {
      tokens.push({ kind: 'keyword', text: '#' });
      i += 1;
      continue;
    }
    if ('()[]:{},;=+-*/'.includes(line[i])) {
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
 * Zero-dependency, XSS-safe React token syntax highlighter for Lisp, ASM, C++, HTML, INI, and JSON.
 */
export function CodeHighlight({ code, lang, className = '' }: CodeHighlightProps) {
  const lines = code.split(/\r?\n/);

  return (
    <pre className={`overflow-auto bg-slate-950 font-mono text-xs leading-relaxed ${className}`}>
      <code>
        {lines.map((line, lineIdx) => (
          <Fragment key={lineIdx}>
            {tokenizeLine(line, lang).map((tok, tokIdx) => (
              <span key={tokIdx} className={TOKEN_CLASSES[tok.kind]}>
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
