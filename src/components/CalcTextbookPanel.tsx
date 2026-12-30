import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Play,
} from 'lucide-react';
import { CALC_TEXTBOOK_CHAPTERS, type CalcTextbookChapter } from '../engine/calc_textbook';
import { executeLabCode } from '../engine/lab';

interface CalcTextbookPanelProps {
  completedChapterIds: string[];
  onToggleChapterRead: (id: string) => void;
  onLoadInIde: (code: string, mode: 'lisp' | 'asm') => void;
}

function CalcDiagram({ hint }: { hint: CalcTextbookChapter['diagramHint'] }) {
  if (hint === 'calc-arch') {
    return (
      <svg viewBox="0 0 640 132" className="w-full" role="img" aria-label="Calculator HWA architecture">
        {[
          { x: 14, label: 'Keypad UI', sub: '6 × 7 =', col: '#0ea5e9' },
          { x: 168, label: 'Lisp Source', sub: '(* 6 7)', col: '#8b5cf6' },
          { x: 322, label: 'ASM VM', sub: 'MUL → 42', col: '#f59e0b' },
          { x: 476, label: 'Display / USB', sub: 'ST7789 · CDC', col: '#10b981' },
        ].map((n, i) => (
          <g key={n.label}>
            <rect
              x={n.x}
              y="28"
              width="142"
              height="74"
              rx="8"
              className="fill-slate-50 stroke-slate-300 dark:fill-[#0B0F17] dark:stroke-slate-700"
              strokeWidth="1.2"
            />
            <rect x={n.x} y="28" width="142" height="5" rx="2" fill={n.col} />
            <text x={n.x + 71} y="62" textAnchor="middle" className="fill-slate-900 font-mono text-[11px] font-semibold dark:fill-slate-100">
              {n.label}
            </text>
            <text x={n.x + 71} y="82" textAnchor="middle" className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400">
              {n.sub}
            </text>
            {i < 3 && (
              <path d={`M ${n.x + 144} 65 L ${n.x + 153} 65`} stroke="#64748b" strokeWidth="1.5" markerEnd="url(#arr)" />
            )}
          </g>
        ))}
        <defs>
          <marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M 0 0 L 6 3 L 0 6 z" fill="#64748b" />
          </marker>
        </defs>
      </svg>
    );
  }

  if (hint === 'calc-lisp-tree') {
    return (
      <svg viewBox="0 0 640 132" className="w-full" role="img" aria-label="Homoiconic cons-cell tree">
        <text x="320" y="20" textAnchor="middle" className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400">
          (* 6 7) as linked cons cells
        </text>
        {[
          { x: 112, car: 'MUL (*)', cdr: '→' },
          { x: 262, car: '6', cdr: '→' },
          { x: 412, car: '7', cdr: '()' },
        ].map((c, idx) => (
          <g key={c.car}>
            <rect x={c.x} y="42" width="112" height="52" rx="6" className="fill-white stroke-violet-500/60 dark:fill-[#0B0F17]" strokeWidth="1.4" />
            <line x1={c.x + 68} y1="42" x2={c.x + 68} y2="94" className="stroke-violet-500/40" />
            <text x={c.x + 34} y="73" textAnchor="middle" className="fill-slate-900 font-mono text-[11px] font-semibold dark:fill-slate-100">
              {c.car}
            </text>
            <text x={c.x + 90} y="73" textAnchor="middle" className="fill-violet-600 font-mono text-[11px] dark:fill-violet-400">
              {c.cdr}
            </text>
            {idx < 2 && <line x1={c.x + 112} y1="68" x2={c.x + 150} y2="68" stroke="#8b5cf6" strokeWidth="1.4" />}
          </g>
        ))}
      </svg>
    );
  }

  if (hint === 'calc-asm-trace') {
    return (
      <svg viewBox="0 0 640 128" className="w-full" role="img" aria-label="Register execution pipeline">
        {[
          { x: 24, op: 'LOADI R0, 6', reg: 'R0 = 6' },
          { x: 174, op: 'LOADI R1, 7', reg: 'R1 = 7' },
          { x: 324, op: 'MUL R0,R0,R1', reg: 'R0 = 42' },
          { x: 474, op: 'PRINT R0', reg: 'OUT: 42' },
        ].map((s) => (
          <g key={s.op}>
            <rect x={s.x} y="30" width="136" height="66" rx="7" className="fill-amber-50/70 stroke-amber-400/70 dark:fill-[#14120c] dark:stroke-amber-500/50" strokeWidth="1.2" />
            <text x={s.x + 68} y="56" textAnchor="middle" className="fill-slate-900 font-mono text-[10px] font-semibold dark:fill-amber-200">
              {s.op}
            </text>
            <text x={s.x + 68} y="78" textAnchor="middle" className="fill-amber-700 font-mono text-[10px] dark:fill-amber-400">
              {s.reg}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (hint === 'calc-qt-hwa') {
    return (
      <svg viewBox="0 0 640 128" className="w-full" role="img" aria-label="Qt interposition spine">
        <rect x="64" y="22" width="512" height="84" rx="10" className="fill-slate-50 stroke-slate-300 dark:fill-[#0B0F17] dark:stroke-slate-700" strokeWidth="1.2" />
        {[
          { x: 88, label: 'car · asm', sub: 'VM / GPIO', col: '#f59e0b' },
          { x: 248, label: 'cadr · Qt<T>', sub: 'HQ6T 0xA1C0', col: '#8b5cf6' },
          { x: 408, label: 'caddr · lisp', sub: 'Calc Logic', col: '#0ea5e9' },
        ].map((b) => (
          <g key={b.label}>
            <rect x={b.x} y="38" width="140" height="52" rx="6" className="fill-white stroke-slate-300 dark:fill-[#111827] dark:stroke-slate-600" strokeWidth="1.2" />
            <rect x={b.x} y="38" width="140" height="4" rx="2" fill={b.col} />
            <text x={b.x + 70} y="62" textAnchor="middle" className="fill-slate-900 font-mono text-[10.5px] font-semibold dark:fill-slate-100">
              {b.label}
            </text>
            <text x={b.x + 70} y="79" textAnchor="middle" className="fill-slate-500 font-mono text-[9.5px] dark:fill-slate-400">
              {b.sub}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (hint === 'calc-pinout') {
    return (
      <svg viewBox="0 0 640 132" className="w-full" role="img" aria-label="ESP32-S3 safe SPI pinout">
        <rect x="44" y="20" width="190" height="92" rx="8" className="fill-slate-900 stroke-slate-700" strokeWidth="1.2" />
        <text x="139" y="50" textAnchor="middle" className="fill-white font-mono text-[11px] font-semibold">ESP32-S3 FSPI</text>
        <text x="139" y="70" textAnchor="middle" className="fill-sky-300 font-mono text-[9px]">MOSI 11 · SCLK 12 · CS 10</text>
        <text x="139" y="88" textAnchor="middle" className="fill-emerald-300 font-mono text-[9px]">DC 9 · RST 8 · BL 7 · LED 48</text>
        <rect x="406" y="20" width="190" height="92" rx="8" className="fill-[#0f2b46] stroke-sky-600/60" strokeWidth="1.2" />
        <text x="501" y="58" textAnchor="middle" className="fill-white font-mono text-[11px] font-semibold">ST7789 / ILI9341</text>
        <text x="501" y="78" textAnchor="middle" className="fill-sky-300 font-mono text-[9px]">3.3V Logic · Common GND</text>
        {[40, 58, 76, 94].map((y, idx) => (
          <line key={y} x1="234" y1={y} x2="406" y2={y} stroke={['#0ea5e9', '#f59e0b', '#8b5cf6', '#10b981'][idx]} strokeWidth="2.2" />
        ))}
      </svg>
    );
  }

  if (hint === 'calc-spi-wave') {
    return (
      <svg viewBox="0 0 640 124" className="w-full" role="img" aria-label="SPI CASET RAMWR waveform">
        {[
          { y: 34, label: 'CS', color: '#8b5cf6', d: 'M 70 22 L 130 22 L 130 34 L 540 34 L 540 22 L 590 22' },
          { y: 66, label: 'DC', color: '#10b981', d: 'M 70 54 L 180 54 L 180 66 L 360 66 L 360 54 L 590 54' },
          { y: 98, label: 'MOSI', color: '#0ea5e9', d: 'M 70 98 L 190 98 L 190 86 L 260 86 L 260 98 L 370 98 L 370 86 L 520 86 L 520 98 L 590 98' },
        ].map((r) => (
          <g key={r.label}>
            <text x="58" y={r.y - 2} textAnchor="end" className="fill-slate-600 font-mono text-[10px] font-semibold dark:fill-slate-300">
              {r.label}
            </text>
            <path d={r.d} fill="none" stroke={r.color} strokeWidth="2.2" strokeLinejoin="round" />
          </g>
        ))}
        <text x="270" y="116" textAnchor="middle" className="fill-emerald-600 font-mono text-[9px] dark:fill-emerald-400">
          0x2A / 0x2C Command
        </text>
        <text x="455" y="116" textAnchor="middle" className="fill-sky-600 font-mono text-[9px] dark:fill-sky-400">
          RGB565 Pixels (DMA)
        </text>
      </svg>
    );
  }

  if (hint === 'calc-dma-ram') {
    return (
      <svg viewBox="0 0 640 124" className="w-full" role="img" aria-label="Strip DMA SRAM comparison">
        <text x="30" y="34" className="fill-slate-700 font-mono text-[10px] font-semibold dark:fill-slate-200">
          Full 320×240 RGB565
        </text>
        <rect x="200" y="20" width="380" height="22" rx="4" fill="#f59e0b" opacity="0.85" />
        <text x="590" y="35" className="fill-slate-600 font-mono text-[10px] dark:fill-slate-300">153.6 KB</text>

        <text x="30" y="72" className="fill-slate-700 font-mono text-[10px] font-semibold dark:fill-slate-200">
          16-row Strip DMA
        </text>
        <rect x="200" y="58" width="26" height="22" rx="4" fill="#10b981" />
        <text x="236" y="73" className="fill-emerald-600 font-mono text-[10px] font-semibold dark:fill-emerald-400">10.0 KB (−93%)</text>

        <text x="30" y="108" className="fill-slate-700 font-mono text-[10px] font-semibold dark:fill-slate-200">
          SSD1306 128×64
        </text>
        <rect x="200" y="94" width="6" height="22" rx="2" fill="#0ea5e9" />
        <text x="216" y="109" className="fill-sky-600 font-mono text-[10px] font-semibold dark:fill-sky-400">1.0 KB</text>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 640 124" className="w-full" role="img" aria-label="Flash ZIP archive structure">
      <rect x="44" y="18" width="552" height="88" rx="8" className="fill-slate-50 stroke-slate-300 dark:fill-[#0B0F17] dark:stroke-slate-700" strokeWidth="1.2" />
      {['src/main.cpp', 'platformio.ini', 'CMakeLists.txt', 'partitions.csv', 'logic/app.lisp', 'logic/app.asm', 'docs/wiring.txt', 'README.md'].map(
        (f, i) => {
          const col = i % 4;
          const row = Math.floor(i / 4);
          return (
            <g key={f} transform={`translate(${62 + col * 132}, ${34 + row * 34})`}>
              <rect x="0" y="0" width="122" height="24" rx="4" className="fill-white stroke-slate-200 dark:fill-[#111827] dark:stroke-slate-700" strokeWidth="1" />
              <text x="61" y="15.5" textAnchor="middle" className="fill-slate-700 font-mono text-[9.5px] dark:fill-slate-200">
                {f}
              </text>
            </g>
          );
        }
      )}
    </svg>
  );
}

export function CalcTextbookPanel({
  completedChapterIds,
  onToggleChapterRead,
  onLoadInIde,
}: CalcTextbookPanelProps) {
  const [selectedId, setSelectedId] = useState(CALC_TEXTBOOK_CHAPTERS[0].id);
  const [runResult, setRunResult] = useState<{
    chapterId: string;
    output: string[];
    cycles: number;
    heapCells: number;
    error?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const chapterIdx = Math.max(
    0,
    CALC_TEXTBOOK_CHAPTERS.findIndex((c) => c.id === selectedId)
  );
  const chapter = CALC_TEXTBOOK_CHAPTERS[chapterIdx];
  const isRead = completedChapterIds.includes(chapter.id);
  const readCount = CALC_TEXTBOOK_CHAPTERS.filter((c) => completedChapterIds.includes(c.id)).length;

  const handleRunExample = () => {
    const res = executeLabCode(chapter.example.code, chapter.example.mode);
    setRunResult({
      chapterId: chapter.id,
      output: res.output,
      cycles: res.cycles,
      heapCells: res.heapCells,
      error: res.errors[0]?.message,
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(chapter.example.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard may be blocked inside iframe
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* Chapter navigation rail */}
      <aside className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <BookOpen className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>Calculator Textbook</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {readCount}/{CALC_TEXTBOOK_CHAPTERS.length}
          </span>
        </div>

        <nav aria-label="Calculator textbook chapters" className="flex flex-col gap-1">
          {CALC_TEXTBOOK_CHAPTERS.map((ch) => {
            const active = ch.id === chapter.id;
            const done = completedChapterIds.includes(ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelectedId(ch.id)}
                className={`flex items-start gap-2 rounded-md px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'bg-sky-50 text-sky-900 dark:bg-sky-500/15 dark:text-sky-100'
                    : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-400">
                  {ch.number}
                </span>
                <span className="min-w-0 flex-1 text-xs font-medium leading-snug">
                  {ch.title}
                </span>
                {done && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Chapter content reader */}
      <article className="flex min-w-0 flex-col gap-5 rounded-lg border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-[#0F141F]">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="min-w-0 max-w-[70ch]">
            <div className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">
              Chapter {chapter.number} · {chapter.readTime} read
            </div>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
              {chapter.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{chapter.subtitle}</p>
            <div className="mt-3 inline-block rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-sky-300">
              {chapter.formula}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleChapterRead(chapter.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              isRead
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            <span>{isRead ? 'Read' : 'Mark read'}</span>
          </button>
        </header>

        {/* Companion SVG Diagram */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-[#090D14]">
          <CalcDiagram hint={chapter.diagramHint} />
        </div>

        {/* Narrative sections */}
        <div className="flex max-w-[72ch] flex-col gap-4">
          {chapter.sections.map((sec) => (
            <section key={sec.heading}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {sec.heading}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {sec.body}
              </p>
            </section>
          ))}
        </div>

        {/* Key points */}
        <div className="max-w-[72ch] rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#0B0F17]">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Key Takeaways
          </h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-slate-700 dark:text-slate-300">
            {chapter.keyPoints.map((kp) => (
              <li key={kp}>{kp}</li>
            ))}
          </ul>
        </div>

        {/* Runnable code example */}
        <section className="rounded-lg border border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2">
            <div className="text-xs font-medium text-slate-200">
              {chapter.example.title}{' '}
              <span className="font-mono text-[11px] uppercase text-sky-400">
                ({chapter.example.mode})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRunExample}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Run</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200 transition-colors hover:bg-slate-800"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => onLoadInIde(chapter.example.code, chapter.example.mode)}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200 transition-colors hover:bg-slate-800"
              >
                <span>Open in IDE</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
            {chapter.example.code}
          </pre>

          <div className="border-t border-slate-800 bg-slate-900/80 px-3.5 py-2.5 font-mono text-xs">
            {runResult && runResult.chapterId === chapter.id ? (
              runResult.error ? (
                <span className="text-rose-400">Error: {runResult.error}</span>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-emerald-300">
                    Output: {runResult.output.join(' · ') || '(none)'}
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {runResult.cycles} cycles · {runResult.heapCells} heap cells
                  </span>
                </div>
              )
            ) : (
              <span className="text-slate-400">{chapter.example.explanation}</span>
            )}
          </div>
        </section>

        {/* Chapter footer navigation */}
        <footer className="flex items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            disabled={chapterIdx === 0}
            onClick={() => setSelectedId(CALC_TEXTBOOK_CHAPTERS[chapterIdx - 1].id)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            disabled={chapterIdx >= CALC_TEXTBOOK_CHAPTERS.length - 1}
            onClick={() => setSelectedId(CALC_TEXTBOOK_CHAPTERS[chapterIdx + 1].id)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
          >
            <span>Next chapter</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </footer>
      </article>
    </div>
  );
}


