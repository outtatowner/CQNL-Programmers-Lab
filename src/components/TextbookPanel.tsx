import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Play,
} from 'lucide-react';
import { TEXTBOOK_CHAPTERS, type TextbookDiagramId } from '../engine/textbook';
import { executeLabCode } from '../engine/lab';

interface TextbookPanelProps {
  completedChapterIds: string[];
  onToggleChapterRead: (chapterId: string) => void;
  onOpenLesson: (lessonId: string) => void;
  onOpenUiBuilder: (presetId: string) => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

function TextbookDiagram({ id }: { id: TextbookDiagramId }) {
  const stroke = 'currentColor';
  switch (id) {
    case 'empty-stas':
      return (
        <svg viewBox="0 0 560 110" className="h-auto w-full max-w-[560px] text-slate-700 dark:text-slate-200" role="img" aria-label="Empty slot () lowering to LOADN and STAS">
          <rect x="20" y="30" width="120" height="50" rx="8" fill="none" stroke={stroke} strokeWidth="1.5" opacity="0.7" />
          <text x="80" y="60" textAnchor="middle" className="fill-current font-mono text-sm font-semibold">()</text>
          <path d="M148 55 H208" stroke="#3b82f6" strokeWidth="1.8" markerEnd="url(#arr)" />
          <rect x="218" y="30" width="130" height="50" rx="8" fill="rgba(59,130,246,0.1)" stroke="#3b82f6" strokeWidth="1.5" />
          <text x="283" y="52" textAnchor="middle" className="fill-blue-600 dark:fill-sky-300 font-mono text-xs font-semibold">LOADN</text>
          <text x="283" y="68" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.75">0 heap cells</text>
          <path d="M356 55 H412" stroke="#10b981" strokeWidth="1.8" />
          <rect x="420" y="30" width="120" height="50" rx="8" fill="rgba(16,185,129,0.1)" stroke="#10b981" strokeWidth="1.5" />
          <text x="480" y="52" textAnchor="middle" className="fill-emerald-600 dark:fill-emerald-300 font-mono text-xs font-semibold">STAS 0x00</text>
          <text x="480" y="68" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.75">1 ≡ 1</text>
        </svg>
      );
    case 'cons-spine':
      return (
        <svg viewBox="0 0 560 124" className="h-auto w-full max-w-[560px] text-slate-700 dark:text-slate-200" role="img" aria-label="Cons spine diagram for (. asm (. lisp ()))">
          <text x="100" y="20" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.65">0x1008</text>
          <rect x="40" y="28" width="120" height="52" rx="6" fill="rgba(56,189,248,0.08)" stroke="#0284c7" strokeWidth="1.5" />
          <line x1="100" y1="28" x2="100" y2="80" stroke="#0284c7" strokeWidth="1" opacity="0.6" />
          <text x="70" y="59" textAnchor="middle" className="fill-sky-700 dark:fill-sky-300 font-mono text-xs font-semibold">asm</text>
          <text x="130" y="59" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.75">cdr</text>
          <path d="M160 54 H228" stroke="#10b981" strokeWidth="1.8" />
          <polygon points="228,50 236,54 228,58" fill="#10b981" />

          <text x="300" y="20" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.65">0x1000</text>
          <rect x="240" y="28" width="120" height="52" rx="6" fill="rgba(99,102,241,0.08)" stroke="#6366f1" strokeWidth="1.5" />
          <line x1="300" y1="28" x2="300" y2="80" stroke="#6366f1" strokeWidth="1" opacity="0.6" />
          <text x="270" y="59" textAnchor="middle" className="fill-indigo-700 dark:fill-indigo-300 font-mono text-xs font-semibold">lisp</text>
          <text x="330" y="59" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.75">cdr</text>
          <path d="M360 54 H428" stroke="#10b981" strokeWidth="1.8" />
          <polygon points="428,50 436,54 428,58" fill="#10b981" />

          <rect x="440" y="34" width="80" height="40" rx="6" fill="none" stroke={stroke} strokeWidth="1.4" strokeDasharray="4 3" opacity="0.7" />
          <text x="480" y="59" textAnchor="middle" className="fill-current font-mono text-xs font-semibold">()</text>
          <text x="280" y="108" textAnchor="middle" className="fill-current font-mono text-[11px]" opacity="0.7">Prints as (asm lisp) · allocated inside-out</text>
        </svg>
      );
    case 'q16-rails':
      return (
        <svg viewBox="0 0 560 116" className="h-auto w-full max-w-[560px] text-slate-700 dark:text-slate-200" role="img" aria-label="Q16.16 BAN3 sanctuary rails diagram">
          <line x1="40" y1="56" x2="520" y2="56" stroke={stroke} strokeWidth="1.4" opacity="0.4" />
          <rect x="175" y="34" width="210" height="44" rx="6" fill="rgba(16,185,129,0.12)" stroke="#10b981" strokeWidth="1.5" />
          <line x1="280" y1="24" x2="280" y2="88" stroke={stroke} strokeDasharray="3 3" opacity="0.5" />
          <text x="40" y="98" className="fill-rose-500 font-mono text-[10px]">−1.0 (−0x10000)</text>
          <text x="175" y="24" textAnchor="middle" className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-semibold">−BAN3 (−0x7000)</text>
          <text x="280" y="60" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 font-mono text-xs font-semibold">Sanctuary ±0.4375</text>
          <text x="385" y="24" textAnchor="middle" className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-semibold">+BAN3 (+0x7000)</text>
          <text x="520" y="98" textAnchor="end" className="fill-rose-500 font-mono text-[10px]">+1.0 (+0x10000)</text>
        </svg>
      );
    case 'hwa-qt-spine':
      return (
        <svg viewBox="0 0 560 128" className="h-auto w-full max-w-[560px] text-slate-700 dark:text-slate-200" role="img" aria-label="HWA := (. asm (. Qt<T> (. lisp ()))) 3-cell spine diagram">
          <rect x="20" y="28" width="110" height="54" rx="7" fill="rgba(56,189,248,0.1)" stroke="#0284c7" strokeWidth="1.5" />
          <text x="75" y="51" textAnchor="middle" className="fill-sky-700 dark:fill-sky-300 font-mono text-xs font-semibold">asm</text>
          <text x="75" y="67" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.7">car · 4dOS</text>
          <path d="M130 55 H162" stroke="#10b981" strokeWidth="1.8" />
          <polygon points="162,51 170,55 162,59" fill="#10b981" />

          <rect x="172" y="20" width="136" height="70" rx="8" fill="rgba(139,92,246,0.12)" stroke="#7c3aed" strokeWidth="1.8" />
          <text x="240" y="45" textAnchor="middle" className="fill-violet-700 dark:fill-violet-300 font-mono text-sm font-semibold">Qt&lt;T&gt;</text>
          <text x="240" y="61" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.8">cadr · HQ6T 0xA1C0</text>
          <text x="240" y="76" textAnchor="middle" className="fill-current font-mono text-[9px]" opacity="0.65">HolonMesh.hwa ↔ fb0</text>
          <path d="M308 55 H340" stroke="#10b981" strokeWidth="1.8" />
          <polygon points="340,51 348,55 340,59" fill="#10b981" />

          <rect x="350" y="28" width="110" height="54" rx="7" fill="rgba(6,182,212,0.1)" stroke="#0891b2" strokeWidth="1.5" />
          <text x="405" y="51" textAnchor="middle" className="fill-cyan-700 dark:fill-cyan-300 font-mono text-xs font-semibold">lisp</text>
          <text x="405" y="67" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.7">caddr · eval</text>
          <path d="M460 55 H486" stroke="#10b981" strokeWidth="1.8" />
          <polygon points="486,51 494,55 486,59" fill="#10b981" />

          <rect x="496" y="37" width="46" height="36" rx="6" fill="none" stroke={stroke} strokeDasharray="3 3" opacity="0.7" />
          <text x="519" y="60" textAnchor="middle" className="fill-current font-mono text-xs font-semibold">()</text>
          <text x="280" y="114" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.7">Qt&lt;T&gt; mediates UI events without running Qt moc</text>
        </svg>
      );
    case 'asp-lowering':
      return (
        <svg viewBox="0 0 560 108" className="h-auto w-full max-w-[560px] text-slate-700 dark:text-slate-200" role="img" aria-label="ASP to C to C++ to Lisp lowering chain">
          {[
            { x: 18, t: 'ASP', s: 'spec / MMIO', c: '#0284c7' },
            { x: 156, t: 'C ABI', s: 'int32 / BAN3', c: '#0891b2' },
            { x: 294, t: 'C++17', s: 'QtHost<T>', c: '#7c3aed' },
            { x: 432, t: 'Lisp ()', s: '(. lisp Qt<T>)', c: '#10b981' },
          ].map((b, i) => (
            <g key={b.t}>
              <rect x={b.x} y="24" width="110" height="58" rx="8" fill={`${b.c}14`} stroke={b.c} strokeWidth="1.5" />
              <text x={b.x + 55} y="49" textAnchor="middle" fill={b.c} className="font-mono text-xs font-semibold">{b.t}</text>
              <text x={b.x + 55} y="66" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.75">{b.s}</text>
              {i < 3 && (
                <>
                  <path d={`M${b.x + 110} 53 H${b.x + 132}`} stroke={b.c} strokeWidth="1.6" />
                  <polygon points={`${b.x + 131},49 ${b.x + 138},53 ${b.x + 131},57`} fill={b.c} />
                </>
              )}
            </g>
          ))}
        </svg>
      );
    case 'calculator-loop':
      return (
        <svg viewBox="0 0 560 118" className="h-auto w-full max-w-[560px] text-slate-700 dark:text-slate-200" role="img" aria-label="Simple Calculator UI event to Lisp VM dispatch loop">
          {[
            { x: 18, t: 'Button "="', s: '6 × 7', c: '#7c3aed' },
            { x: 158, t: 'Lisp Expr', s: '(* 6 7)', c: '#0891b2' },
            { x: 298, t: 'ASM VM', s: 'MUL R0,R0,R1', c: '#0284c7' },
            { x: 438, t: 'Display', s: '42', c: '#10b981' },
          ].map((b, i) => (
            <g key={b.t}>
              <rect x={b.x} y="24" width="106" height="54" rx="8" fill={`${b.c}14`} stroke={b.c} strokeWidth="1.5" />
              <text x={b.x + 53} y="47" textAnchor="middle" fill={b.c} className="font-mono text-xs font-semibold">{b.t}</text>
              <text x={b.x + 53} y="63" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.8">{b.s}</text>
              {i < 3 && (
                <>
                  <path d={`M${b.x + 106} 51 H${b.x + 132}`} stroke={b.c} strokeWidth="1.6" />
                  <polygon points={`${b.x + 131},47 ${b.x + 138},51 ${b.x + 131},55`} fill={b.c} />
                </>
              )}
            </g>
          ))}
          <path d="M491 78 V96 H71 V84" fill="none" stroke="#64748b" strokeWidth="1.3" strokeDasharray="4 3" />
          <text x="280" y="110" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.7">onChanged updates QtHost&lt;T&gt; state deterministically</text>
        </svg>
      );
    case 'self-manifold':
      return (
        <svg viewBox="0 0 560 112" className="h-auto w-full max-w-[560px] text-slate-700 dark:text-slate-200" role="img" aria-label="User query () projecting through self[256] across 5D to 1D HWA">
          <rect x="18" y="32" width="100" height="48" rx="8" fill="rgba(56,189,248,0.1)" stroke="#0284c7" strokeWidth="1.5" />
          <text x="68" y="53" textAnchor="middle" className="fill-sky-700 dark:fill-sky-300 font-mono text-xs font-semibold">query ()</text>
          <text x="68" y="68" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.7">FNV-1a seed</text>
          <path d="M118 56 H156" stroke="#0284c7" strokeWidth="1.6" />
          <polygon points="155,52 162,56 155,60" fill="#0284c7" />
          <rect x="164" y="26" width="128" height="60" rx="8" fill="rgba(139,92,246,0.12)" stroke="#7c3aed" strokeWidth="1.5" />
          <text x="228" y="51" textAnchor="middle" className="fill-violet-700 dark:fill-violet-300 font-mono text-xs font-semibold">self[256]</text>
          <text x="228" y="68" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.75">Kleene 0 | 1 | U</text>
          <path d="M292 56 H328" stroke="#7c3aed" strokeWidth="1.6" />
          <polygon points="327,52 334,56 327,60" fill="#7c3aed" />
          <rect x="336" y="22" width="206" height="68" rx="8" fill="rgba(16,185,129,0.08)" stroke="#10b981" strokeWidth="1.5" />
          <text x="439" y="45" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 font-mono text-xs font-semibold">5D · 4D · 3D · 2D · 1D</text>
          <text x="439" y="63" textAnchor="middle" className="fill-current font-mono text-[10px]" opacity="0.75">HWA + /dev/fb0 (8×8)</text>
          <text x="439" y="79" textAnchor="middle" className="fill-current font-mono text-[9px]" opacity="0.65">self := (. self (. * ()))</text>
        </svg>
      );
  }
}

export function TextbookPanel({
  completedChapterIds,
  onToggleChapterRead,
  onOpenLesson,
  onOpenUiBuilder,
  onLoadInWorkbench,
}: TextbookPanelProps) {
  const [activeId, setActiveId] = useState<string>(TEXTBOOK_CHAPTERS[0].id);
  const [copied, setCopied] = useState(false);
  const [runResult, setRunResult] = useState<{ chapterId: string; output: string[]; cycles: number; heapCells: number } | null>(null);

  const idx = Math.max(0, TEXTBOOK_CHAPTERS.findIndex((c) => c.id === activeId));
  const chapter = TEXTBOOK_CHAPTERS[idx];
  const isRead = completedChapterIds.includes(chapter.id);

  const activeRun = useMemo(
    () => (runResult?.chapterId === chapter.id ? runResult : null),
    [runResult, chapter.id]
  );

  const handleRunExample = () => {
    const res = executeLabCode(chapter.example.code, chapter.example.mode);
    setRunResult({
      chapterId: chapter.id,
      output: res.output,
      cycles: res.cycles,
      heapCells: res.heapCells,
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(chapter.example.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be blocked in sandboxed iframes
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[268px_minmax(0,1fr)]">
      {/* Chapter Rail */}
      <nav
        aria-label="Textbook chapters"
        className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0F141F]"
      >
        <div className="flex items-center justify-between px-2.5 pb-2 pt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
            Companion Book
          </span>
          <span className="tabular-nums">
            {completedChapterIds.length}/{TEXTBOOK_CHAPTERS.length}
          </span>
        </div>

        {TEXTBOOK_CHAPTERS.map((ch) => {
          const active = ch.id === chapter.id;
          const read = completedChapterIds.includes(ch.id);
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                setActiveId(ch.id);
                setCopied(false);
              }}
              className={`flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors ${
                active
                  ? 'bg-blue-50 text-slate-900 dark:bg-blue-500/12 dark:text-slate-50'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-slate-100'
              }`}
            >
              <span className="mt-0.5 shrink-0">
                {read ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Circle
                    className={`h-4 w-4 ${
                      active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  <span>Ch. {ch.number}</span>
                  <span>{ch.readTime}</span>
                </span>
                <span className="mt-0.5 block text-[12.5px] font-medium leading-snug text-slate-900 dark:text-slate-100">
                  {ch.title}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {/* Chapter Content */}
      <article className="min-w-0 rounded-lg border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-[#0F141F]">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
              Chapter {chapter.number} · {chapter.readTime} read
            </div>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {chapter.title}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{chapter.subtitle}</p>
          </div>

          <code className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-sky-300">
            {chapter.formula}
          </code>
        </header>

        {/* Inline SVG Concept Diagram */}
        <figure className="mt-5 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="flex justify-center overflow-x-auto">
            <TextbookDiagram id={chapter.diagram} />
          </div>
          <figcaption className="mt-2.5 text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Figure {chapter.number}.1 — {chapter.diagramCaption}
          </figcaption>
        </figure>

        {/* Narrative Body */}
        <div className="mt-6 max-w-[72ch] space-y-4 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
          {chapter.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>

        {/* Key Takeaways */}
        <section className="mt-6 max-w-[72ch] rounded-lg border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-[#0B0F17]/70">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Key Takeaways
          </h3>
          <ul className="mt-2.5 space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            {chapter.keyTakeaways.map((t, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-sky-400" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Runnable Code Example */}
        <section className="mt-6 max-w-[72ch] overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
            <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-200">
              {chapter.example.title} ({chapter.example.mode.toUpperCase()})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-300"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleRunExample}
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-blue-600 px-2.5 py-1 font-mono text-[11px] font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
              >
                <Play className="h-3 w-3" />
                <span>Run</span>
              </button>
            </div>
          </div>

          <pre className="overflow-x-auto bg-white p-4 font-mono text-xs leading-relaxed text-slate-800 select-text dark:bg-[#05070E] dark:text-slate-200">
            {chapter.example.code}
          </pre>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
            <span>{chapter.example.caption}</span>
            <button
              type="button"
              onClick={() => onLoadInWorkbench(chapter.example.code, chapter.example.mode)}
              className="whitespace-nowrap shrink-0 font-mono text-[11px] font-medium text-blue-600 hover:underline dark:text-sky-300"
            >
              Open in Workbench →
            </button>
          </div>

          {activeRun && (
            <div className="border-t border-emerald-200 bg-emerald-50/70 px-4 py-2.5 font-mono text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
              Output: <strong>{activeRun.output.join(' / ')}</strong>{' '}
              <span className="ml-2 text-[11px] opacity-75 tabular-nums">
                ({activeRun.cycles} cycles · {activeRun.heapCells} heap cells)
              </span>
            </div>
          )}
        </section>

        {/* Action & Chapter Navigation Footer */}
        <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleChapterRead(chapter.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                isRead
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {isRead ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
              <span>{isRead ? 'Read' : 'Mark Read'}</span>
            </button>

            {chapter.openUiBuilderPreset && (
              <button
                type="button"
                onClick={() => onOpenUiBuilder(chapter.openUiBuilderPreset!)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200"
              >
                <span>Open Simple Calculator</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}

            {chapter.tryLabLessonId && (
              <button
                type="button"
                onClick={() => onOpenLesson(chapter.tryLabLessonId!)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-sky-200"
              >
                <span>Practice Lesson</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => setActiveId(TEXTBOOK_CHAPTERS[idx - 1].id)}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>

            <button
              type="button"
              disabled={idx >= TEXTBOOK_CHAPTERS.length - 1}
              onClick={() => setActiveId(TEXTBOOK_CHAPTERS[idx + 1].id)}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 hover:bg-blue-700 dark:bg-blue-500"
            >
              <span>Next</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </footer>
      </article>
    </div>
  );
}


