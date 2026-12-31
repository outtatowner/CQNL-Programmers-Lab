import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  GraduationCap,
  Play,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  BOOK_CHAPTERS,
  BOOK_PARTS,
  getBookChaptersByPart,
  isBookChapterRead,
  type BookChapter,
  type BookDiagramId,
  type BookPartMeta,
  type BookTargetLink,
} from '../engine/book';
import { executeLabCode } from '../engine/lab';
import type { GuideIdeTab } from '../engine/esp32_guide';
import { CodeHighlight } from './CodeHighlight';

interface BookViewProps {
  completedChapterIds: string[];
  legacyCalcReadIds: string[];
  initialChapterId?: string;
  onToggleChapterRead: (chapterId: string) => void;
  onOpenIdeAtTab: (
    ideTab:
      | 'studio'
      | 'oscilloscope'
      | 'epoc'
      | 'uml'
      | 'quadbit5d'
      | 'narrative'
      | 'cqnlnet'
      | GuideIdeTab
      | 'guide'
  ) => void;
  onLoadCqnlNetPreset?: (mode: 'node_a' | 'node_b' | 'workbench') => void;
  onOpenWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
  onOpenLab: () => void;
  onOpenFb0: () => void;
}

function partAccentClasses(accent: BookPartMeta['accent']): {
  badge: string;
  activeRow: string;
} {
  switch (accent) {
    case 'violet':
      return {
        badge: 'text-violet-700 bg-violet-50 border-violet-200 dark:text-violet-300 dark:bg-violet-500/12 dark:border-violet-500/30',
        activeRow: 'bg-violet-50 text-slate-950 border-violet-200 dark:bg-violet-500/12 dark:text-white dark:border-violet-500/35',
      };
    case 'emerald':
      return {
        badge: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/12 dark:border-emerald-500/30',
        activeRow: 'bg-emerald-50 text-slate-950 border-emerald-200 dark:bg-emerald-500/12 dark:text-white dark:border-emerald-500/35',
      };
    case 'amber':
      return {
        badge: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-500/12 dark:border-amber-500/30',
        activeRow: 'bg-amber-50 text-slate-950 border-amber-200 dark:bg-amber-500/12 dark:text-white dark:border-amber-500/35',
      };
    default:
      return {
        badge: 'text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-500/12 dark:border-sky-500/30',
        activeRow: 'bg-sky-50 text-slate-950 border-sky-200 dark:bg-sky-500/12 dark:text-white dark:border-sky-500/35',
      };
  }
}

function BookDiagram({ id }: { id: BookDiagramId }) {
  const frame =
    'w-full max-w-[640px] mx-auto block text-slate-700 dark:text-slate-200';
  const box = 'fill-white dark:fill-[#111827] stroke-slate-300 dark:stroke-slate-700';
  const skyBox = 'fill-sky-50 dark:fill-sky-950/60 stroke-sky-500 dark:stroke-sky-400';
  const violetBox = 'fill-violet-50 dark:fill-violet-950/60 stroke-violet-500 dark:stroke-violet-400';
  const emBox = 'fill-emerald-50 dark:fill-emerald-950/60 stroke-emerald-500 dark:stroke-emerald-400';
  const amberBox = 'fill-amber-50 dark:fill-amber-950/60 stroke-amber-500 dark:stroke-amber-400';
  const mono = 'font-mono text-[11px] fill-current';
  const muted = 'font-mono text-[9.5px] fill-slate-500 dark:fill-slate-400';

  switch (id) {
    case 'empty-stas':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Empty unit stasis diagram">
          <rect x="30" y="34" width="120" height="62" rx="8" className={box} strokeWidth="1.5" />
          <text x="90" y="62" textAnchor="middle" className="font-mono text-[16px] font-bold fill-sky-600 dark:fill-sky-400">()</text>
          <text x="90" y="81" textAnchor="middle" className={muted}>0 heap · 0 err</text>
          <line x1="150" y1="65" x2="215" y2="65" className="stroke-slate-400" strokeWidth="1.5" />
          <polygon points="215,65 207,60 207,70" className="fill-slate-400" />
          <rect x="215" y="28" width="165" height="74" rx="8" className={skyBox} strokeWidth="1.5" />
          <text x="297" y="57" textAnchor="middle" className={mono} fontWeight="600">STAS (0x00)</text>
          <text x="297" y="74" textAnchor="middle" className={muted}>CQNL 1.0 rest floor</text>
          <text x="297" y="90" textAnchor="middle" className={muted}>QNL1 · 0x314C4E51</text>
          <line x1="380" y1="65" x2="445" y2="65" className="stroke-slate-400" strokeWidth="1.5" />
          <polygon points="445,65 437,60 437,70" className="fill-slate-400" />
          <rect x="445" y="34" width="125" height="62" rx="8" className={emBox} strokeWidth="1.5" />
          <text x="507" y="61" textAnchor="middle" className={mono} fontWeight="600">Ready Boot</text>
          <text x="507" y="79" textAnchor="middle" className={muted}>BAN3 0x7000</text>
        </svg>
      );

    case 'cons-spine':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Cons pair spine diagram">
          <rect x="28" y="34" width="150" height="62" rx="8" className={skyBox} strokeWidth="1.5" />
          <line x1="103" y1="34" x2="103" y2="96" className="stroke-sky-400" strokeWidth="1" />
          <text x="65" y="64" textAnchor="middle" className={mono} fontWeight="600">asm</text>
          <text x="141" y="64" textAnchor="middle" className={mono}>ptr →</text>
          <text x="103" y="84" textAnchor="middle" className={muted}>car / cdr</text>
          <line x1="178" y1="65" x2="225" y2="65" className="stroke-sky-500" strokeWidth="1.5" />
          <polygon points="225,65 217,60 217,70" className="fill-sky-500" />
          <rect x="225" y="34" width="150" height="62" rx="8" className={violetBox} strokeWidth="1.5" />
          <line x1="300" y1="34" x2="300" y2="96" className="stroke-violet-400" strokeWidth="1" />
          <text x="262" y="64" textAnchor="middle" className={mono} fontWeight="600">lisp</text>
          <text x="338" y="64" textAnchor="middle" className={mono}>ptr →</text>
          <text x="300" y="84" textAnchor="middle" className={muted}>code = data</text>
          <line x1="375" y1="65" x2="425" y2="65" className="stroke-violet-500" strokeWidth="1.5" />
          <polygon points="425,65 417,60 417,70" className="fill-violet-500" />
          <rect x="425" y="34" width="145" height="62" rx="8" className={box} strokeWidth="1.5" />
          <text x="497" y="62" textAnchor="middle" className="font-mono text-[15px] font-bold fill-emerald-600 dark:fill-emerald-400">()</text>
          <text x="497" y="81" textAnchor="middle" className={muted}>(. asm (. lisp ()))</text>
        </svg>
      );

    case 'q16-rails':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Q16.16 fixed-point word layout">
          <rect x="40" y="28" width="260" height="46" rx="6" className={skyBox} strokeWidth="1.5" />
          <text x="170" y="49" textAnchor="middle" className={mono} fontWeight="600">Signed Integer (bits 31..16)</text>
          <text x="170" y="64" textAnchor="middle" className={muted}>-32768 .. +32767</text>
          <rect x="304" y="28" width="256" height="46" rx="6" className={emBox} strokeWidth="1.5" />
          <text x="432" y="49" textAnchor="middle" className={mono} fontWeight="600">Fraction (bits 15..0)</text>
          <text x="432" y="64" textAnchor="middle" className={muted}>1.0 = 0x00010000 (65536)</text>
          <rect x="40" y="88" width="520" height="26" rx="6" className={amberBox} strokeWidth="1.2" />
          <text x="300" y="105" textAnchor="middle" className={mono}>BAN3 Sanctuary Rails · [-0x7000, +0x7000] · No FPU Drift</text>
        </svg>
      );

    case 'asp-lowering':
      return (
        <svg viewBox="0 0 600 120" className={frame} aria-label="ASP four-stage lowering pipeline">
          {[
            ['1. (. lisp ())', 'S-Expr AST', 20, skyBox],
            ['2. Lowered ASM', 'Stack / Reg', 165, violetBox],
            ['3. C11 / C++17', 'q16_t ABI', 310, emBox],
            ['4. ESP32-S3', 'Xtensa / SPI', 455, amberBox],
          ].map(([title, sub, x, cls], i) => (
            <g key={String(title)}>
              <rect x={Number(x)} y="30" width="125" height="62" rx="7" className={String(cls)} strokeWidth="1.5" />
              <text x={Number(x) + 62} y="56" textAnchor="middle" className={mono} fontWeight="600">{String(title)}</text>
              <text x={Number(x) + 62} y="75" textAnchor="middle" className={muted}>{String(sub)}</text>
              {i < 3 && (
                <>
                  <line x1={Number(x) + 125} y1="61" x2={Number(x) + 145} y2="61" className="stroke-slate-400" strokeWidth="1.5" />
                  <polygon points={`${Number(x) + 145},61 ${Number(x) + 138},56 ${Number(x) + 138},66`} className="fill-slate-400" />
                </>
              )}
            </g>
          ))}
        </svg>
      );

    case 'hwa-qt-spine':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="HWA Qt<T> interposer spine">
          <rect x="20" y="34" width="115" height="62" rx="8" className={box} strokeWidth="1.5" />
          <text x="77" y="61" textAnchor="middle" className={mono} fontWeight="600">asm</text>
          <text x="77" y="79" textAnchor="middle" className={muted}>car(HWA)</text>
          <line x1="135" y1="65" x2="170" y2="65" className="stroke-sky-500" strokeWidth="1.5" />
          <rect x="170" y="24" width="150" height="82" rx="8" className={violetBox} strokeWidth="2" />
          <text x="245" y="54" textAnchor="middle" className="font-mono text-[13px] font-bold fill-violet-700 dark:fill-violet-300">Qt&lt;T&gt;</text>
          <text x="245" y="72" textAnchor="middle" className={muted}>cadr(HWA) interposer</text>
          <text x="245" y="89" textAnchor="middle" className={muted}>zero-moc · no Q_OBJECT</text>
          <line x1="320" y1="65" x2="355" y2="65" className="stroke-sky-500" strokeWidth="1.5" />
          <rect x="355" y="34" width="115" height="62" rx="8" className={skyBox} strokeWidth="1.5" />
          <text x="412" y="61" textAnchor="middle" className={mono} fontWeight="600">lisp</text>
          <text x="412" y="79" textAnchor="middle" className={muted}>caddr(HWA)</text>
          <line x1="470" y1="65" x2="500" y2="65" className="stroke-emerald-500" strokeWidth="1.5" />
          <rect x="500" y="34" width="80" height="62" rx="8" className={emBox} strokeWidth="1.5" />
          <text x="540" y="62" textAnchor="middle" className={mono} fontWeight="600">fb0/1</text>
          <text x="540" y="79" textAnchor="middle" className={muted}>()</text>
        </svg>
      );

    case 'hwa-cascade':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="6-stage 5D to quadbit projection cascade">
          {[
            ['5D', 'App & ()', 12, violetBox],
            ['4D', '6NF Time', 110, skyBox],
            ['3D', 'HW & GPIO', 208, emBox],
            ['2D', 'Qt<T> UI', 306, skyBox],
            ['1D', 'Lisp/ASM', 404, amberBox],
            ['qb||()', '4-bit Seal', 502, violetBox],
          ].map(([dim, sub, x, cls], i) => (
            <g key={String(dim)}>
              <rect x={Number(x)} y="26" width="84" height="72" rx="8" className={String(cls)} strokeWidth="1.5" />
              <text x={Number(x) + 42} y="56" textAnchor="middle" className="font-mono text-[13px] font-bold fill-current">{String(dim)}</text>
              <text x={Number(x) + 42} y="75" textAnchor="middle" className={muted}>{String(sub)}</text>
              {i < 5 && (
                <>
                  <line x1={Number(x) + 84} y1="62" x2={Number(x) + 98} y2="62" className="stroke-slate-400" strokeWidth="1.4" />
                  <polygon points={`${Number(x) + 98},62 ${Number(x) + 92},58 ${Number(x) + 92},66`} className="fill-slate-400" />
                </>
              )}
            </g>
          ))}
          <text x="300" y="116" textAnchor="middle" className={muted}>One deterministic edit cascades live across every projection layer</text>
        </svg>
      );

    case 'tensor-5d':
      return (
        <svg viewBox="0 0 600 135" className={frame} aria-label="5D code-path tensor from Idea to Flash ZIP">
          <path d="M 55 85 C 150 20, 260 115, 360 40 C 440 10, 500 90, 550 55" fill="none" className="stroke-sky-500/60" strokeWidth="2.5" />
          <path d="M 55 50 C 160 110, 280 20, 390 85 C 460 115, 510 40, 550 55" fill="none" className="stroke-violet-500/60" strokeWidth="2" strokeDasharray="5 4" />
          {[
            ['Idea', 55, 68, amberBox],
            ['Qt<T>', 175, 54, violetBox],
            ['Lisp/ASM', 300, 68, skyBox],
            ['6NF', 425, 54, emBox],
            ['ZIP', 545, 55, amberBox],
          ].map(([label, cx, cy, cls]) => (
            <g key={String(label)}>
              <circle cx={Number(cx)} cy={Number(cy)} r="24" className={String(cls)} strokeWidth="1.6" />
              <text x={Number(cx)} y={Number(cy) + 4} textAnchor="middle" className={mono} fontWeight="600">{String(label)}</text>
            </g>
          ))}
          <text x="175" y="108" textAnchor="middle" className={muted}>Open Datum (active)</text>
          <text x="425" y="108" textAnchor="middle" className={muted}>Closed Factum (retracted)</text>
        </svg>
      );

    case 'self-manifold':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="256-slot self[] manifold container">
          <rect x="35" y="24" width="530" height="82" rx="10" className={box} strokeWidth="1.5" />
          {Array.from({ length: 16 }).map((_, i) => {
            const x = 52 + i * 31;
            const h = 16 + ((i * 19 + 11) % 34);
            const cls = i % 3 === 0 ? 'fill-sky-500/75' : i % 3 === 1 ? 'fill-violet-500/70' : 'fill-emerald-500/65';
            return <rect key={i} x={x} y={88 - h} width="20" height={h} rx="3" className={cls} />;
          })}
          <text x="300" y="42" textAnchor="middle" className={mono} fontWeight="600">self&amp;&amp;self[256] · Tri-State (0 | 1 | U) · * → self → *</text>
          <text x="300" y="100" textAnchor="middle" className={muted}>Same 256-slot ring powers Landing Canvas, HWA Edit, and fb0/fb1</text>
        </svg>
      );

    case 'cqnl-native':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="56 Qt<T> widgets and 33 CQNL native hardware bindings">
          <rect x="28" y="26" width="165" height="78" rx="8" className={violetBox} strokeWidth="1.5" />
          <text x="110" y="54" textAnchor="middle" className="font-mono text-[14px] font-bold fill-violet-700 dark:fill-violet-300">56 Qt&lt;T&gt;</text>
          <text x="110" y="72" textAnchor="middle" className={muted}>Display · Input · Gauge</text>
          <text x="110" y="88" textAnchor="middle" className={muted}>Header-only C++17</text>
          <line x1="193" y1="65" x2="225" y2="65" className="stroke-slate-400" strokeWidth="1.5" />
          <rect x="225" y="26" width="155" height="78" rx="8" className={emBox} strokeWidth="1.5" />
          <text x="302" y="54" textAnchor="middle" className="font-mono text-[14px] font-bold fill-emerald-700 dark:fill-emerald-300">33 CQNL</text>
          <text x="302" y="72" textAnchor="middle" className={muted}>Sensors · Actuators</text>
          <text x="302" y="88" textAnchor="middle" className={muted}>Displays · Buses</text>
          <line x1="380" y1="65" x2="412" y2="65" className="stroke-slate-400" strokeWidth="1.5" />
          <rect x="412" y="26" width="160" height="78" rx="8" className={amberBox} strokeWidth="1.5" />
          <text x="492" y="54" textAnchor="middle" className={mono} fontWeight="600">cqnl_native.h</text>
          <text x="492" y="72" textAnchor="middle" className={muted}>GPIO collision check</text>
          <text x="492" y="88" textAnchor="middle" className={muted}>ESP32-S3 safe pins</text>
        </svg>
      );

    case 'virtual-handlers':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Virtual sensor handler dispatch loop">
          <rect x="22" y="26" width="130" height="78" rx="8" className={skyBox} strokeWidth="1.5" />
          <text x="87" y="52" textAnchor="middle" className={mono} fontWeight="600">Qt&lt;T&gt; UI</text>
          <text x="87" y="70" textAnchor="middle" className={muted}>read · move · press</text>
          <text x="87" y="85" textAnchor="middle" className={muted}>display · tone</text>
          <line x1="152" y1="65" x2="188" y2="65" className="stroke-sky-500" strokeWidth="1.5" />
          <polygon points="188,65 180,60 180,70" className="fill-sky-500" />
          <rect x="188" y="26" width="188" height="78" rx="8" className={violetBox} strokeWidth="1.5" />
          <text x="282" y="52" textAnchor="middle" className={mono} fontWeight="600">VH Handler (Lisp→VM)</text>
          <text x="282" y="70" textAnchor="middle" className={muted}>BAN3 clamp · deterministic</text>
          <text x="282" y="85" textAnchor="middle" className={muted}>cqnl::virtual_hw dispatch</text>
          <line x1="376" y1="65" x2="412" y2="65" className="stroke-emerald-500" strokeWidth="1.5" />
          <polygon points="412,65 404,60 404,70" className="fill-emerald-500" />
          <rect x="412" y="26" width="166" height="78" rx="8" className={emBox} strokeWidth="1.5" />
          <text x="495" y="52" textAnchor="middle" className={mono} fontWeight="600">Sensor / 6NF / LCD</text>
          <text x="495" y="70" textAnchor="middle" className={muted}>shift · capture · sync</text>
          <text x="495" y="85" textAnchor="middle" className={muted}>No wiring required</text>
        </svg>
      );

    case 'datastore-6nf':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="6NF temporal datum and factum tuple">
          <rect x="28" y="26" width="544" height="52" rx="8" className={emBox} strokeWidth="1.5" />
          {[
            ['entity', 82],
            ['attr', 180],
            ['value', 290],
            ['tx', 402],
            ['active?', 506],
          ].map(([label, x], i) => (
            <g key={String(label)}>
              {i > 0 && <line x1={Number(x) - 48} y1="26" x2={Number(x) - 48} y2="78" className="stroke-emerald-400" strokeWidth="1" />}
              <text x={Number(x)} y="57" textAnchor="middle" className={mono} fontWeight="600">{String(label)}</text>
            </g>
          ))}
          <rect x="28" y="88" width="262" height="28" rx="6" className={skyBox} strokeWidth="1.2" />
          <text x="159" y="106" textAnchor="middle" className={muted}>active = true → Current Datum</text>
          <rect x="310" y="88" width="262" height="28" rx="6" className={box} strokeWidth="1.2" />
          <text x="441" y="106" textAnchor="middle" className={muted}>active = false → Retracted Factum</text>
        </svg>
      );

    case 'calc-pinout':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="ESP32-S3 pin safety zones">
          <rect x="24" y="28" width="175" height="74" rx="8" className={emBox} strokeWidth="1.5" />
          <text x="111" y="55" textAnchor="middle" className={mono} fontWeight="600">Safe GPIO</text>
          <text x="111" y="73" textAnchor="middle" className={muted}>1–18 · 21 · 38–42</text>
          <text x="111" y="89" textAnchor="middle" className={muted}>SPI / I2C / PWM</text>
          <rect x="214" y="28" width="175" height="74" rx="8" className={amberBox} strokeWidth="1.5" />
          <text x="301" y="55" textAnchor="middle" className={mono} fontWeight="600">USB / Flash</text>
          <text x="301" y="73" textAnchor="middle" className={muted}>GPIO 19–20 (USB)</text>
          <text x="301" y="89" textAnchor="middle" className={muted}>GPIO 26–32 (Flash)</text>
          <rect x="404" y="28" width="172" height="74" rx="8" className="fill-rose-50 dark:fill-rose-950/60 stroke-rose-500 dark:stroke-rose-400" strokeWidth="1.5" />
          <text x="490" y="55" textAnchor="middle" className={mono} fontWeight="600">Octal PSRAM</text>
          <text x="490" y="73" textAnchor="middle" className={muted}>GPIO 33–37</text>
          <text x="490" y="89" textAnchor="middle" className={muted}>Reserved on N16R8</text>
        </svg>
      );

    case 'calculator-loop':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Calculator key to pixel loop">
          {[
            ['Keypad / UI', 'Event', 22, skyBox],
            ['Lisp → VM', 'Op Eval', 166, violetBox],
            ['/dev/fb1', 'Qt<T> Draw', 310, emBox],
            ['SPI DMA', 'ST7789', 454, amberBox],
          ].map(([t, s, x, cls], i) => (
            <g key={String(t)}>
              <rect x={Number(x)} y="34" width="124" height="62" rx="8" className={String(cls)} strokeWidth="1.5" />
              <text x={Number(x) + 62} y="61" textAnchor="middle" className={mono} fontWeight="600">{String(t)}</text>
              <text x={Number(x) + 62} y="79" textAnchor="middle" className={muted}>{String(s)}</text>
              {i < 3 && (
                <>
                  <line x1={Number(x) + 124} y1="65" x2={Number(x) + 144} y2="65" className="stroke-slate-400" strokeWidth="1.5" />
                  <polygon points={`${Number(x) + 144},65 ${Number(x) + 137},60 ${Number(x) + 137},70`} className="fill-slate-400" />
                </>
              )}
            </g>
          ))}
        </svg>
      );

    case 'calc-spi-wave':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="SPI MOSI SCLK CS DC waveform">
          {[
            ['CS', 'M90 34 H150 V52 H490 V34 H560', 'stroke-amber-500'],
            ['DC', 'M90 66 H200 V54 H330 V66 H560', 'stroke-violet-500'],
            ['SCLK', 'M90 98 H160 V82 H180 V98 H200 V82 H220 V98 H240 V82 H260 V98 H280 V82 H300 V98 H320 V82 H340 V98 H560', 'stroke-sky-500'],
          ].map(([label, d, col], idx) => (
            <g key={String(label)}>
              <text x="56" y={46 + idx * 31} textAnchor="end" className={mono} fontWeight="600">{String(label)}</text>
              <path d={String(d)} fill="none" className={String(col)} strokeWidth="1.8" />
            </g>
          ))}
          <text x="325" y="118" textAnchor="middle" className={muted}>Command (DC=0) → RGB565 Strip Pixels (DC=1) at 20 / 40 / 80 MHz</text>
        </svg>
      );

    case 'calc-dma-ram':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Full framebuffer vs strip DMA SRAM comparison">
          <text x="34" y="42" className={mono} fontWeight="600">Full FB (240×240)</text>
          <rect x="200" y="26" width="320" height="24" rx="5" className={amberBox} strokeWidth="1.4" />
          <text x="360" y="42" textAnchor="middle" className={muted}>115.2 KB static SRAM</text>
          <text x="34" y="84" className={mono} fontWeight="600">Strip DMA (16 rows)</text>
          <rect x="200" y="68" width="60" height="24" rx="5" className={emBox} strokeWidth="1.4" />
          <text x="275" y="84" className={muted}>15.3 KB ping-pong (saves ~87%)</text>
          <text x="300" y="116" textAnchor="middle" className={muted}>Leaves generous headroom for 6NF datastore, Wi-Fi HTTP, and Lisp heap</text>
        </svg>
      );

    case 'calc-flash-pkg':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="18-file PlatformIO Flash ZIP package">
          {[
            ['platformio.ini', 'Build flags', 22, amberBox],
            ['src/main.cpp', 'Zero-moc app', 166, skyBox],
            ['cqnl_native.h', '33 HW drivers', 310, emBox],
            ['trace + 6NF', 'Audit JSON', 454, violetBox],
          ].map(([t, s, x, cls], i) => (
            <g key={String(t)}>
              <rect x={Number(x)} y="30" width="124" height="66" rx="8" className={String(cls)} strokeWidth="1.5" />
              <text x={Number(x) + 62} y="57" textAnchor="middle" className={mono} fontWeight="600">{String(t)}</text>
              <text x={Number(x) + 62} y="76" textAnchor="middle" className={muted}>{String(s)}</text>
              {i < 3 && (
                <line x1={Number(x) + 124} y1="63" x2={Number(x) + 144} y2="63" className="stroke-slate-400" strokeWidth="1.3" strokeDasharray="3 3" />
              )}
            </g>
          ))}
          <text x="300" y="116" textAnchor="middle" className={muted}>18 deterministic files packed in-browser · pio run -t upload</text>
        </svg>
      );

    case 'cqnlnet-overview':
      return (
        <svg viewBox="0 0 600 132" className={frame} aria-label="CQNL_NET A and B dual-node architecture">
          <rect x="20" y="24" width="160" height="80" rx="8" className={skyBox} strokeWidth="1.6" />
          <text x="100" y="48" textAnchor="middle" className={mono} fontWeight="700">Node A · Display Hub</text>
          <text x="100" y="66" textAnchor="middle" className={muted}>ESP32-S3 + ST7789 240×240</text>
          <text x="100" y="82" textAnchor="middle" className={muted}>/dev/fb1 HUD · 6NF Store</text>
          <text x="100" y="96" textAnchor="middle" className={muted}>4 EPOC lanes · node_id 26</text>

          <line x1="180" y1="54" x2="245" y2="54" className="stroke-emerald-500" strokeWidth="1.6" />
          <polygon points="180,54 188,49 188,59" className="fill-emerald-500" />
          <line x1="355" y1="54" x2="420" y2="54" className="stroke-emerald-500" strokeWidth="1.6" />
          <polygon points="420,54 412,49 412,59" className="fill-emerald-500" />

          <rect x="245" y="30" width="110" height="68" rx="8" className={violetBox} strokeWidth="1.6" />
          <text x="300" y="53" textAnchor="middle" className={mono} fontWeight="700">cqnl_net</text>
          <text x="300" y="69" textAnchor="middle" className={muted}>Wi-Fi CH6 + BLE 37</text>
          <text x="300" y="85" textAnchor="middle" className={muted}>64B (44:16:4)</text>

          <rect x="420" y="24" width="160" height="80" rx="8" className={emBox} strokeWidth="1.6" />
          <text x="500" y="48" textAnchor="middle" className={mono} fontWeight="700">Node B · Headless Edge</text>
          <text x="500" y="66" textAnchor="middle" className={muted}>ESP32-S3 · profile: headless</text>
          <text x="500" y="82" textAnchor="middle" className={muted}>/dev/fb0 · HTTP :80 /status</text>
          <text x="500" y="96" textAnchor="middle" className={muted}>4 EPOC lanes · node_id 43</text>

          <text x="300" y="122" textAnchor="middle" className={muted}>Both projects start cleanly from Untitled () inside Studio 5D</text>
        </svg>
      );

    case 'cqnlnet-node-a-ui':
      return (
        <svg viewBox="0 0 600 136" className={frame} aria-label="Node A nested ST7789 240x240 Qt<T> layout">
          <rect x="190" y="8" width="220" height="118" rx="10" className={box} strokeWidth="1.8" />
          <rect x="202" y="18" width="196" height="22" rx="4" className={violetBox} strokeWidth="1.2" />
          <text x="275" y="33" textAnchor="middle" className={muted}>QLabel · NM2 · CQNL_NET_A</text>
          <circle cx="384" cy="29" r="5" className="fill-emerald-500" />

          <rect x="202" y="46" width="95" height="22" rx="4" className={skyBox} strokeWidth="1.1" />
          <text x="249" y="61" textAnchor="middle" className={muted}>Wi-Fi CH6</text>
          <rect x="303" y="46" width="95" height="22" rx="4" className={violetBox} strokeWidth="1.1" />
          <text x="350" y="61" textAnchor="middle" className={muted}>BLE 0x4351</text>

          <rect x="202" y="72" width="95" height="22" rx="4" className={emBox} strokeWidth="1.1" />
          <text x="249" y="87" textAnchor="middle" className={muted}>SNR · 94%</text>
          <rect x="303" y="72" width="95" height="22" rx="4" className={amberBox} strokeWidth="1.1" />
          <text x="350" y="87" textAnchor="middle" className={muted}>Frags 0005</text>

          <rect x="202" y="99" width="95" height="19" rx="4" className={skyBox} strokeWidth="1.2" />
          <text x="249" y="112" textAnchor="middle" className={muted}>[Beacon]</text>
          <rect x="303" y="99" width="95" height="19" rx="4" className={emBox} strokeWidth="1.2" />
          <text x="350" y="112" textAnchor="middle" className={muted}>[Sync 6NF]</text>

          <text x="102" y="34" textAnchor="middle" className={muted}>nm2_hdr (QHBoxLayout)</text>
          <text x="102" y="70" textAnchor="middle" className={muted}>nm2_stats_grid (2×2)</text>
          <text x="102" y="111" textAnchor="middle" className={muted}>nm2_btn_row (QHBoxLayout)</text>
          <text x="502" y="64" textAnchor="middle" className={mono} fontWeight="600">240×240</text>
          <text x="502" y="80" textAnchor="middle" className={muted}>/dev/fb1 · RGB565</text>
        </svg>
      );

    case 'cqnlnet-fsm':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="CQNL_NET FSM transitions and 6NF writes">
          <rect x="24" y="36" width="128" height="58" rx="8" className={box} strokeWidth="1.5" />
          <text x="88" y="62" textAnchor="middle" className={mono} fontWeight="700">BOOT</text>
          <text x="88" y="80" textAnchor="middle" className={muted}>0 faults · () ready</text>

          <line x1="152" y1="65" x2="220" y2="65" className="stroke-sky-500" strokeWidth="1.6" />
          <polygon points="220,65 212,60 212,70" className="fill-sky-500" />
          <text x="186" y="55" textAnchor="middle" className={muted}>Beacon</text>
          <text x="186" y="82" textAnchor="middle" className={muted}>emit 64</text>

          <rect x="220" y="32" width="165" height="66" rx="8" className={skyBox} strokeWidth="1.6" />
          <text x="302" y="60" textAnchor="middle" className={mono} fontWeight="700">JOINED_CQNL_NET</text>
          <text x="302" y="79" textAnchor="middle" className={muted}>db_put link_state</text>

          <line x1="385" y1="65" x2="452" y2="65" className="stroke-emerald-500" strokeWidth="1.6" />
          <polygon points="452,65 444,60 444,70" className="fill-emerald-500" />
          <text x="418" y="55" textAnchor="middle" className={muted}>Sync 6NF</text>
          <text x="418" y="82" textAnchor="middle" className={muted}>emit 168</text>

          <rect x="452" y="36" width="126" height="58" rx="8" className={emBox} strokeWidth="1.5" />
          <text x="515" y="62" textAnchor="middle" className={mono} fontWeight="700">REPORT_RX</text>
          <text x="515" y="80" textAnchor="middle" className={muted}>CRC_OK_168B</text>
        </svg>
      );

    case 'cqnlnet-node-b-http':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Node B headless edge architecture">
          <rect x="24" y="28" width="150" height="74" rx="8" className={emBox} strokeWidth="1.6" />
          <text x="99" y="54" textAnchor="middle" className={mono} fontWeight="700">Headless ESP32-S3</text>
          <text x="99" y="72" textAnchor="middle" className={muted}>No SPI LCD pins used</text>
          <text x="99" y="88" textAnchor="middle" className={muted}>node_id 43 · 0 heap</text>

          <line x1="174" y1="45" x2="232" y2="45" className="stroke-sky-500" strokeWidth="1.5" />
          <line x1="174" y1="84" x2="232" y2="84" className="stroke-violet-500" strokeWidth="1.5" />

          <rect x="232" y="20" width="155" height="44" rx="7" className={skyBox} strokeWidth="1.4" />
          <text x="309" y="40" textAnchor="middle" className={mono} fontWeight="600">/dev/fb0 Heartbeat</text>
          <text x="309" y="55" textAnchor="middle" className={muted}>State provenance pixels</text>

          <rect x="232" y="70" width="155" height="44" rx="7" className={violetBox} strokeWidth="1.4" />
          <text x="309" y="90" textAnchor="middle" className={mono} fontWeight="600">HTTP :80 /status</text>
          <text x="309" y="105" textAnchor="middle" className={muted}>Browser · curl · LAN JSON</text>

          <line x1="387" y1="65" x2="430" y2="65" className="stroke-amber-500" strokeWidth="1.5" />
          <polygon points="430,65 422,60 422,70" className="fill-amber-500" />

          <rect x="430" y="28" width="146" height="74" rx="8" className={amberBox} strokeWidth="1.5" />
          <text x="503" y="54" textAnchor="middle" className={mono} fontWeight="700">44:16:4 TX Slicer</text>
          <text x="503" y="72" textAnchor="middle" className={muted}>168B → 5 × 64B frames</text>
          <text x="503" y="88" textAnchor="middle" className={muted}>Wi-Fi CH6 + BLE CH37</text>
        </svg>
      );

    case 'cqnlnet-frame-64':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="64-byte EPOC 44:16:4 frame layout">
          <rect x="24" y="26" width="90" height="58" rx="6" className={amberBox} strokeWidth="1.5" />
          <text x="69" y="51" textAnchor="middle" className={mono} fontWeight="700">4B Hdr</text>
          <text x="69" y="68" textAnchor="middle" className={muted}>id/idx/tot/len</text>

          <rect x="118" y="26" width="236" height="58" rx="6" className={skyBox} strokeWidth="1.5" />
          <text x="236" y="51" textAnchor="middle" className={mono} fontWeight="700">40B UTF-8 Chunk</text>
          <text x="236" y="68" textAnchor="middle" className={muted}>44B Workspace Total (chunkUtf8[40])</text>

          <rect x="358" y="26" width="144" height="58" rx="6" className={violetBox} strokeWidth="1.5" />
          <text x="430" y="51" textAnchor="middle" className={mono} fontWeight="700">16B Quorum</text>
          <text x="430" y="68" textAnchor="middle" className={muted}>selfState16[16]</text>

          <rect x="506" y="26" width="70" height="58" rx="6" className={emBox} strokeWidth="1.5" />
          <text x="541" y="51" textAnchor="middle" className={mono} fontWeight="700">4B</text>
          <text x="541" y="68" textAnchor="middle" className={muted}>bind4[4]</text>

          <rect x="24" y="92" width="552" height="26" rx="6" className={box} strokeWidth="1.2" />
          <text x="300" y="109" textAnchor="middle" className={mono}>static_assert(sizeof(CqnlNetFrame64) == 64) · 168B report = 5 × 64B (320B on wire) · CCITT CRC-16</text>
        </svg>
      );

    case 'cqnlnet-dual-export':
      return (
        <svg viewBox="0 0 600 130" className={frame} aria-label="Dual-node ZIP export and flashing flow">
          {[
            ['1. Dual Proof', 'RF ≤ 35m · CRC16', 20, violetBox],
            ['2. Node A ZIP', 'src/cqnl_net_ab.h', 165, skyBox],
            ['3. Node B ZIP', 'HTTP + wire bridge', 310, emBox],
            ['4. 2× ESP32-S3', 'pio run -t upload', 455, amberBox],
          ].map(([t, s, x, cls], i) => (
            <g key={String(t)}>
              <rect x={Number(x)} y="30" width="125" height="66" rx="8" className={String(cls)} strokeWidth="1.5" />
              <text x={Number(x) + 62} y="57" textAnchor="middle" className={mono} fontWeight="600">{String(t)}</text>
              <text x={Number(x) + 62} y="76" textAnchor="middle" className={muted}>{String(s)}</text>
              {i < 3 && (
                <>
                  <line x1={Number(x) + 125} y1="63" x2={Number(x) + 145} y2="63" className="stroke-slate-400" strokeWidth="1.5" />
                  <polygon points={`${Number(x) + 145},63 ${Number(x) + 138},58 ${Number(x) + 138},68`} className="fill-slate-400" />
                </>
              )}
            </g>
          ))}
          <text x="300" y="116" textAnchor="middle" className={muted}>Flash Node B first so CH6/CH37 beacons are live when Node A joins</text>
        </svg>
      );
  }
}

export function BookView({
  completedChapterIds,
  legacyCalcReadIds,
  initialChapterId,
  onToggleChapterRead,
  onOpenIdeAtTab,
  onLoadCqnlNetPreset,
  onOpenWorkbench,
  onOpenLab,
  onOpenFb0,
}: BookViewProps) {
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialChapterId && BOOK_CHAPTERS.some((c) => c.id === initialChapterId)) {
      return initialChapterId;
    }
    return BOOK_CHAPTERS[0].id;
  });
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [checkedWalkSteps, setCheckedWalkSteps] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem('cqnl_book_walkthrough_checks_v1');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [runResult, setRunResult] = useState<{
    chapterId: string;
    output: string[];
    error: string | null;
    cycles: number;
    passed: boolean;
  } | null>(null);

  const toggleWalkStep = (key: string) => {
    setCheckedWalkSteps((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem('cqnl_book_walkthrough_checks_v1', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (initialChapterId && BOOK_CHAPTERS.some((c) => c.id === initialChapterId)) {
      setSelectedId(initialChapterId);
    }
  }, [initialChapterId]);

  const combinedReadIds = useMemo(
    () => [...completedChapterIds, ...legacyCalcReadIds],
    [completedChapterIds, legacyCalcReadIds]
  );

  const readCount = useMemo(
    () => BOOK_CHAPTERS.filter((ch) => isBookChapterRead(ch, combinedReadIds)).length,
    [combinedReadIds]
  );

  const filteredIds = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      BOOK_CHAPTERS.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.subtitle.toLowerCase().includes(q) ||
          c.formula.toLowerCase().includes(q) ||
          c.sections.some((s) => s.heading.toLowerCase().includes(q) || s.body.toLowerCase().includes(q))
      ).map((c) => c.id)
    );
  }, [query]);

  const chapterIndex = Math.max(
    0,
    BOOK_CHAPTERS.findIndex((c) => c.id === selectedId)
  );
  const chapter: BookChapter = BOOK_CHAPTERS[chapterIndex];
  const partMeta = BOOK_PARTS.find((p) => p.id === chapter.partId) ?? BOOK_PARTS[0];
  const isRead = isBookChapterRead(chapter, combinedReadIds);
  const accent = partAccentClasses(partMeta.accent);
  const pct = Math.round((readCount / BOOK_CHAPTERS.length) * 100);

  const handleRunExample = () => {
    const res = executeLabCode(chapter.example.code, chapter.example.mode);
    const error = res.errors[0]?.message ?? null;
    const passed =
      !error &&
      chapter.example.expectedOutput.every((exp, idx) => res.output[idx] === exp);
    setRunResult({
      chapterId: chapter.id,
      output: res.output,
      error,
      cycles: res.cycles,
      passed,
    });
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(chapter.example.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore iframe clipboard restriction
    }
  };

  const handleFollowLink = (link: BookTargetLink) => {
    if (link.kind === 'ide') onOpenIdeAtTab(link.ideTab);
    else if (link.kind === 'cqnlnet') {
      if (onLoadCqnlNetPreset) onLoadCqnlNetPreset(link.mode);
      else onOpenIdeAtTab(link.mode === 'workbench' ? 'cqnlnet' : 'studio');
    } else if (link.kind === 'workbench') onOpenWorkbench(chapter.example.code, chapter.example.mode);
    else if (link.kind === 'lab') onOpenLab();
    else onOpenFb0();
  };

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 px-4 py-4 sm:px-6">
      {/* Header Band */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-3.5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            <BookOpen className="h-3.5 w-3.5" />
            <span>CQNL ERA TEXTBOOK · TEACHINGS ON STUDIO 5D (TOOL)</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
            Programming in the CQNL Era
          </h1>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            A student how-to for designing deterministic systems with <strong className="font-semibold text-slate-800 dark:text-slate-200">Studio 5D (the TOOL)</strong> while keeping everyday engineering workflows (Git, VS Code, C++17, PlatformIO, DevTools, and CI).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0F141F]">
            <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
              {readCount}/{BOOK_CHAPTERS.length} read ({pct}%)
            </span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenIdeAtTab('studio')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Open Studio 5D (TOOL)</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenIdeAtTab('guide')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            <span>Hands-On Labs</span>
          </button>
        </div>
      </header>

      {/* Main Split: Chapter Rail + Reader */}
      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
        {/* Part I-IV Navigation Rail */}
        <aside className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <label htmlFor="book-search" className="sr-only">
              Search chapters
            </label>
            <input
              id="book-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Filter ${BOOK_CHAPTERS.length} chapters...`}
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </div>

          <nav aria-label="Book chapters" className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-0.5">
            {BOOK_PARTS.map((part) => {
              const list = getBookChaptersByPart(part.id).filter(
                (c) => !filteredIds || filteredIds.has(c.id)
              );
              if (list.length === 0) return null;
              const pAccent = partAccentClasses(part.accent);
              return (
                <div key={part.id} className="space-y-1">
                  <div className="flex items-center justify-between px-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Part {part.roman} · {part.title}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {list.filter((c) => isBookChapterRead(c, combinedReadIds)).length}/{list.length}
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {list.map((ch) => {
                      const active = ch.id === chapter.id;
                      const done = isBookChapterRead(ch, combinedReadIds);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(ch.id);
                            setRunResult(null);
                          }}
                          className={`flex w-full items-start gap-2 rounded-md border px-2 py-1.5 text-left transition-colors ${
                            active
                              ? pAccent.activeRow
                              : 'border-transparent text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {done ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-1.5">
                              <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                                {ch.number}
                              </span>
                              <span className="truncate text-xs font-medium">{ch.title}</span>
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {filteredIds && filteredIds.size === 0 && (
              <p className="px-2 py-6 text-center text-xs text-slate-400">
                No chapters match &ldquo;{query}&rdquo;.
              </p>
            )}
          </nav>
        </aside>

        {/* Chapter Reading Pane */}
        <article className="flex min-w-0 flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${accent.badge}`}>
                  Part {partMeta.roman} · Ch. {chapter.number}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {chapter.readTime}
                </span>
              </div>
              <h2 className="mt-2 font-display text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl dark:text-white">
                {chapter.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{chapter.subtitle}</p>
              <div className="mt-2.5 inline-block rounded bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-800 dark:bg-[#0B0F17] dark:text-sky-300">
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
              {isRead ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
              <span>{isRead ? 'Read' : 'Mark Read'}</span>
            </button>
          </div>

          {/* Crisp Inline Diagram */}
          <figure className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0B0F17]">
            <BookDiagram id={chapter.diagram} />
            <figcaption className="mt-2 text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {chapter.diagramCaption}
            </figcaption>
          </figure>

          {/* Sections */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {chapter.sections.map((sec) => (
              <section key={sec.heading} className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sec.heading}
                </h3>
                <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {sec.body}
                </p>
              </section>
            ))}
          </div>

          {/* Key Takeaways + Day-to-Day Tools Bridge */}
          <div className="grid gap-3 xl:grid-cols-2">
            <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-[#0B0F17]/70">
              <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                <span>Key Takeaways</span>
              </h3>
              <ul className="mt-2 space-y-1.5">
                {chapter.keyTakeaways.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/5">
              <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                <Wrench className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Day-to-Day Engineering Tools Bridge</span>
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chapter.dailyTools.map((tool) => (
                  <span
                    key={tool}
                    className="rounded border border-emerald-300/70 bg-white px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-900 dark:border-emerald-500/35 dark:bg-[#0B0F17] dark:text-emerald-200"
                  >
                    {tool}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {chapter.dailyWorkflowTip}
              </p>
            </section>
          </div>

          {/* Optional Hands-On Studio 5D Walkthrough Checklist */}
          {chapter.walkthroughSteps && chapter.walkthroughSteps.length > 0 && (() => {
            const steps = chapter.walkthroughSteps;
            const doneCount = steps.filter((_, idx) => Boolean(checkedWalkSteps[`${chapter.id}:${idx}`])).length;
            return (
              <section className="rounded-lg border border-sky-200/80 bg-sky-50/40 p-3.5 dark:border-sky-500/30 dark:bg-sky-500/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-sky-900 dark:text-sky-300">
                    <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Studio 5D Step-by-Step Walkthrough</span>
                  </h3>
                  <span className="font-mono text-[10.5px] font-semibold text-sky-700 tabular-nums dark:text-sky-300">
                    {doneCount}/{steps.length} complete
                  </span>
                </div>
                <ol className="mt-2.5 space-y-2">
                  {steps.map((step, idx) => {
                    const key = `${chapter.id}:${idx}`;
                    const checked = Boolean(checkedWalkSteps[key]);
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          onClick={() => toggleWalkStep(key)}
                          className={`flex w-full items-start gap-2.5 rounded-md border p-2.5 text-left transition-colors ${
                            checked
                              ? 'border-emerald-300/80 bg-emerald-50/70 dark:border-emerald-500/35 dark:bg-emerald-500/10'
                              : 'border-slate-200 bg-white hover:border-sky-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:hover:border-sky-500/40'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {checked ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="h-4 w-4 text-slate-300 dark:text-slate-600" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1 space-y-0.5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                                Step {idx + 1}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                {step.tool}
                              </span>
                            </span>
                            <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                              {step.action}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              Verify: {step.verify}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })()}

          {/* Runnable Example Card */}
          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                    {chapter.example.title}
                  </span>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {chapter.example.mode}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {chapter.example.caption}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRunExample}
                  className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Run on VM</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWorkbench(chapter.example.code, chapter.example.mode)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span>Open in Workbench</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
            <CodeHighlight
              code={chapter.example.code}
              lang={chapter.example.mode}
              className="max-h-[260px] p-3.5"
            />
            {runResult && runResult.chapterId === chapter.id && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2 font-mono text-xs ${
                  runResult.passed
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                <span>
                  {runResult.error
                    ? `ERR: ${runResult.error}`
                    : `OUT: ${runResult.output.join(' · ')} (${runResult.passed ? 'verified' : 'mismatch'})`}
                </span>
                <span className="tabular-nums opacity-80">{runResult.cycles} cycles</span>
              </div>
            )}
          </section>

          {/* Congruent Cross-Links */}
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3.5 dark:border-slate-800">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Jump directly:
            </span>
            {chapter.links.map((lnk) => (
              <button
                key={lnk.label}
                type="button"
                onClick={() => handleFollowLink(lnk)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:border-sky-400 hover:bg-sky-50 hover:text-sky-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:border-sky-500/60 dark:hover:bg-sky-500/15"
              >
                <span>{lnk.label}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            ))}
            {chapter.guideLabId && (
              <button
                type="button"
                onClick={() => onOpenIdeAtTab('guide')}
                className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-800 transition-colors hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200"
              >
                <GraduationCap className="h-3 w-3" />
                <span>Hands-On Lab</span>
              </button>
            )}
          </div>

          {/* Prev / Next Footer */}
          <footer className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={chapterIndex === 0}
              onClick={() => {
                setSelectedId(BOOK_CHAPTERS[chapterIndex - 1].id);
                setRunResult(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>

            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {chapter.number} / {String(BOOK_CHAPTERS.length).padStart(2, '0')}
            </span>

            <button
              type="button"
              disabled={chapterIndex === BOOK_CHAPTERS.length - 1}
              onClick={() => {
                setSelectedId(BOOK_CHAPTERS[chapterIndex + 1].id);
                setRunResult(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Next Chapter</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </footer>
        </article>
      </div>
    </main>
  );
}
