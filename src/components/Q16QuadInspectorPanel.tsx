import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, Copy, ShieldAlert, XCircle } from 'lucide-react';
import type { Esp32BoardConfig } from '../engine/esp32s3';
import type { Fb0FrameData, LiveLogicSummary } from '../engine/esp32_ide';
import {
  fixedPointMulQuadSafe,
  formatQuadPacketHexRows,
  generateQuadPixelQ16CHeader,
  packQuadQ16,
  renderArgb8888RawScanoutRgba,
  verifyQuadExecutableRoundTrip,
  type QuadPixelColorFormat,
  type QuadPixelPackingMode,
} from '../engine/fb_q16_quad';
import type { Fb1FrameData } from '../engine/qt_fb1';

interface Q16QuadInspectorPanelProps {
  config: Esp32BoardConfig;
  fb0Frame: Fb0FrameData;
  fb1Frame: Fb1FrameData;
  summary: LiveLogicSummary;
  displayValue: string;
}

const FORMAT_OPTS: ReadonlyArray<{ id: QuadPixelColorFormat; label: string }> = [
  { id: 'rgb332', label: 'RGB332' },
  { id: 'y8', label: 'Y8' },
  { id: 'palette', label: 'Palette' },
];

export function Q16QuadInspectorPanel({
  config,
  fb0Frame,
  fb1Frame,
  summary,
  displayValue,
}: Q16QuadInspectorPanelProps) {
  const [packing, setPacking] = useState<QuadPixelPackingMode>('2x2');
  const [format, setFormat] = useState<QuadPixelColorFormat>('rgb332');
  const [copiedHeader, setCopiedHeader] = useState(false);
  const [showHeader, setShowHeader] = useState(false);

  const imgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rawCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const targetW = Math.max(16, fb1Frame.width);
  const targetH = Math.max(16, fb1Frame.height);

  // Build deterministic executable payload directly from live ASM/VM state
  const execBytes = useMemo(() => {
    const text = [
      `; CQNL_EXEC_Q16B app=${summary.appName} chip=${config.chip}`,
      `; val=${displayValue} cycles=${summary.cycles} heap=${summary.heapCells}`,
      ...summary.asmLines,
    ].join('\n');
    return new TextEncoder().encode(text);
  }, [summary, config.chip, displayValue]);

  const roundTrip = useMemo(
    () => verifyQuadExecutableRoundTrip(execBytes, targetW, targetH, packing, format),
    [execBytes, targetW, targetH, packing, format]
  );

  const rawScanout = useMemo(
    () => renderArgb8888RawScanoutRgba(roundTrip.words, targetW, targetH, packing),
    [roundTrip.words, targetW, targetH, packing]
  );

  // Find a negative word (p0 >= 128) to demonstrate bit-31 sign safety
  const signDemo = useMemo(() => {
    let negWord = packQuadQ16(0xe5, 0x7c, 0xa1, 0x0f);
    for (let i = 0; i < roundTrip.words.length; i += 1) {
      if ((roundTrip.words[i] | 0) < 0) {
        negWord = roundTrip.words[i];
        break;
      }
    }
    return fixedPointMulQuadSafe(negWord, 0x00018000); // 1.5x Q16.16
  }, [roundTrip.words]);

  const cHeader = useMemo(
    () => generateQuadPixelQ16CHeader(targetW, targetH, packing, format),
    [targetW, targetH, packing, format]
  );

  const fb0SampleRows = useMemo(
    () => fb0Frame.quadQ16?.quadHexRows ?? formatQuadPacketHexRows(roundTrip.words, 4),
    [fb0Frame.quadQ16, roundTrip.words]
  );

  useEffect(() => {
    const imgCanvas = imgCanvasRef.current;
    if (imgCanvas) {
      imgCanvas.width = targetW;
      imgCanvas.height = targetH;
      const ctx = imgCanvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(targetW, targetH);
        img.data.set(roundTrip.rgbaPreview);
        ctx.putImageData(img, 0, 0);
      }
    }
    const rawCanvas = rawCanvasRef.current;
    if (rawCanvas) {
      rawCanvas.width = rawScanout.width;
      rawCanvas.height = rawScanout.height;
      const ctx = rawCanvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(rawScanout.width, rawScanout.height);
        img.data.set(rawScanout.rgba);
        ctx.putImageData(img, 0, 0);
      }
    }
  }, [roundTrip.rgbaPreview, rawScanout, targetW, targetH]);

  const handleCopyHeader = async () => {
    try {
      await navigator.clipboard.writeText(cHeader);
      setCopiedHeader(true);
      window.setTimeout(() => setCopiedHeader(false), 1500);
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar: packing + pixel format + C header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#0B0F17]">
            {(['2x2', '1x4'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPacking(m)}
                className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                  packing === m
                    ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#0B0F17]">
            {FORMAT_OPTS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id)}
                className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                  format === opt.id
                    ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowHeader((v) => !v)}
            className="rounded border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {showHeader ? 'Hide .h' : 'View .h'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyHeader()}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedHeader ? (
              <Check className="h-3 w-3 text-emerald-500" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copiedHeader ? 'Copied' : 'Copy .h'}</span>
          </button>
        </div>
      </div>

      {/* Round-Trip Verification Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 font-mono text-[10.5px] ${
          roundTrip.bitExact
            ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200'
            : 'border-rose-300 bg-rose-50/70 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200'
        }`}
      >
        <div className="flex items-center gap-1.5 font-bold">
          {roundTrip.bitExact ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <span>
            {roundTrip.bitExact ? 'BIT-EXACT PASS' : 'ROUND-TRIP FAIL'} · Exec ↔ Q16.16 Image Direct Blit
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums opacity-90">
          <span>{roundTrip.inputBytes} B → {roundTrip.packedWords} words → {roundTrip.recoveredBytes} B</span>
          <span>CRC {roundTrip.crc32Hex.slice(2, 10)}</span>
          <span>{roundTrip.negativeWordCount} neg (p0≥128)</span>
        </div>
      </div>

      {/* Side-by-side: Unpacked Exec-as-Image vs Raw /dev/fb0 1/4-width ARGB8888 */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between font-mono text-[10px]">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              Unpacked Q16.16 Image ({packing})
            </span>
            <span className="text-slate-500 tabular-nums dark:text-slate-400">
              {targetW}×{targetH} · {format.toUpperCase()}
            </span>
          </div>
          <div className="flex aspect-square max-h-[220px] items-center justify-center overflow-hidden rounded border border-slate-800 bg-[#05080F] p-2">
            <canvas
              ref={imgCanvasRef}
              aria-label="Unpacked Q16.16 executable direct-blit image"
              className="max-h-full max-w-full [image-rendering:pixelated]"
            />
          </div>
          <p className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
            Self-framed with Q16B magic + length + CRC-32 inside words[0..2]; reverse-blits verbatim to bytes.
          </p>
        </div>

        <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between font-mono text-[10px]">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              Raw /dev/fb0 1/4w ARGB8888
            </span>
            <span className="text-amber-700 tabular-nums dark:text-amber-300">
              {rawScanout.width}×{rawScanout.height} · 4.0× BW
            </span>
          </div>
          <div className="flex aspect-square max-h-[220px] items-center justify-center overflow-hidden rounded border border-slate-800 bg-[#05080F] p-2">
            <canvas
              ref={rawCanvasRef}
              aria-label="Raw quarter-width ARGB8888 direct memcpy scanout"
              className="h-full w-full object-contain [image-rendering:pixelated]"
            />
          </div>
          <p className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
            Direct memcpy outputs each 32-bit word as one wide pixel (A=p0, R=p1, G=p2, B=p3) until unpacked.
          </p>
        </div>
      </div>

      {/* Signed Overflow Safety Check */}
      <div className="rounded-md border border-amber-300/80 bg-amber-50/60 px-3 py-2 font-mono text-[10px] text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
        <div className="flex items-center gap-1.5 font-bold">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Bit-31 Signed Overflow Guard (q16_16_t → uint32_t)</span>
        </div>
        <div className="mt-1 grid gap-1 tabular-nums sm:grid-cols-2">
          <span>
            word = 0x{signDemo.rawQuadUnsigned.toString(16).toUpperCase().padStart(8, '0')} ({signDemo.signBitSet ? 'NEG int32' : 'POS'})
          </span>
          <span>
            signed &gt;&gt; 8 = 0x{signDemo.signedArithmeticShift8.toString(16).toUpperCase().padStart(8, '0')}
            {signDemo.shiftCorruptedWhenSigned ? ' (CORRUPT)' : ''}
          </span>
          <span>
            uint32_t &gt;&gt; 8 = 0x{signDemo.unsignedSafeShift8.toString(16).toUpperCase().padStart(8, '0')} (SAFE)
          </span>
          <span>
            safe ×1.5 = 0x{signDemo.scaledProductQ16Unsigned.toString(16).toUpperCase().padStart(8, '0')}
          </span>
        </div>
      </div>

      {/* Packed Q16.16 Word Inspector */}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-1 text-[10px] font-bold text-slate-700 dark:text-slate-200">
            Exec Q16B Words (int_part | frac_part | p0..p3)
          </div>
          <pre className="max-h-36 overflow-auto rounded bg-slate-950 p-2 text-[9.5px] leading-relaxed text-emerald-300">
            {roundTrip.sampleRows.join('\n')}
          </pre>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-1 text-[10px] font-bold text-slate-700 dark:text-slate-200">
            /dev/fb0 Patch Q16.16 Words (epoch #{fb1Frame.epoch})
          </div>
          <pre className="max-h-36 overflow-auto rounded bg-slate-950 p-2 text-[9.5px] leading-relaxed text-sky-300">
            {fb0SampleRows.join('\n')}
          </pre>
        </div>
      </div>

      {showHeader && (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-1 text-[10px] font-bold text-slate-700 dark:text-slate-200">
            q16_16_quad_pixel.h (drop-in C header)
          </div>
          <pre className="max-h-56 overflow-auto rounded bg-slate-950 p-2.5 text-[9.5px] leading-relaxed text-slate-200">
            {cHeader}
          </pre>
        </div>
      )}
    </div>
  );
}
