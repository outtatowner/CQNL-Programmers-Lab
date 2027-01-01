import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Cpu,
  Download,
  Play,
  Terminal,
} from 'lucide-react';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_CHALLENGES,
  ESP32_INTERNAL_SRAM_BYTES,
  ESP32_PROFILES,
  estimateEsp32Budget,
  generateEsp32Bundle,
  getEsp32Profile,
  runEsp32SerialCommand,
  validateEsp32Pins,
  type Esp32BoardConfig,
  type Esp32Pins,
} from '../engine/esp32s3';
import { BAN3, PATCH_GRID, WAVE_N } from '../engine/qt_bridge';

interface Esp32ChallengePanelProps {
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

type ExportTab = 'cpp' | 'ini' | 'wiring' | 'lisp';

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function drawSpiScreen(
  canvas: HTMLCanvasElement,
  config: Esp32BoardConfig,
  epoch: number
) {
  const meta = getEsp32Profile(config.profile);
  const ctx = canvas.getContext('2d');
  if (!ctx || !meta.hasScreen) return;

  const w = meta.width;
  const h = meta.height;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const isMono = meta.bpp === 1;
  ctx.fillStyle = isMono ? '#04080F' : '#05070E';
  ctx.fillRect(0, 0, w, h);

  if (isMono) {
    // SSD1306 128x64 monochrome OLED simulation
    ctx.fillStyle = '#38BDF8';
    ctx.font = 'bold 8px monospace';
    ctx.fillText('CQNL 1.0  STAS OK', 4, 9);
    ctx.fillRect(4, 12, 120, 1);

    // Mini 8x8 patch grid (left side)
    for (let gy = 0; gy < PATCH_GRID; gy += 1) {
      for (let gx = 0; gx < PATCH_GRID; gx += 1) {
        const idx = gy * PATCH_GRID + gx;
        const energy = Math.sin(idx * 0.45 + epoch * 0.6);
        if (energy > 0.1) {
          ctx.fillRect(4 + gx * 5, 16 + gy * 5, 4, 4);
        } else {
          ctx.strokeStyle = 'rgba(56,189,248,0.28)';
          ctx.strokeRect(4.5 + gx * 5, 16.5 + gy * 5, 3, 3);
        }
      }
    }

    // Monochrome standing-wave plot (right side)
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 64; i += 1) {
      const px = 50 + i * 1.15;
      const py = 36 - Math.sin(i * 0.28 + epoch * 0.5) * Math.cos(i * 0.09) * 14;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = '#38BDF8';
    ctx.font = '7px monospace';
    ctx.fillText(`BAN3 +-0x7000  e=${epoch}`, 4, 59);
    return;
  }

  // Color RGB565 SPI TFT (ST7789 240x240 or ILI9341 320x240)
  const headerH = 22;
  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, 0, w, headerH);
  ctx.fillStyle = '#7DD3FC';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(`CQNL · ${meta.driver} ${config.spiMhz}MHz`, 8, 14);
  ctx.fillStyle = '#94A3B8';
  ctx.textAlign = 'right';
  ctx.fillText(`e=${epoch}`, w - 8, 14);
  ctx.textAlign = 'left';

  const pad = 10;
  const gridSize = meta.width === 320 ? 136 : 128;
  const cell = gridSize / PATCH_GRID;
  const gx0 = pad;
  const gy0 = headerH + 10;

  for (let gy = 0; gy < PATCH_GRID; gy += 1) {
    for (let gx = 0; gx < PATCH_GRID; gx += 1) {
      const idx = gy * PATCH_GRID + gx;
      const v = Math.sin(idx * 0.37 + epoch * 0.55) * Math.cos((gx - gy) * 0.4 + epoch * 0.2);
      const q16 = Math.max(-BAN3, Math.min(BAN3, Math.round(v * BAN3)));
      const norm = q16 / BAN3;
      const r = norm >= 0 ? Math.round(14 + norm * 48) : Math.round(32 + -norm * 130);
      const g = norm >= 0 ? Math.round(38 + norm * 165) : Math.round(24 + -norm * 60);
      const b = norm >= 0 ? Math.round(74 + norm * 175) : Math.round(78 + -norm * 160);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(gx0 + gx * cell, gy0 + gy * cell, cell - 1, cell - 1);
    }
  }

  // Standing-wave oscilloscope panel
  const waveX = meta.width === 320 ? gx0 + gridSize + 12 : pad;
  const waveY = meta.width === 320 ? gy0 : gy0 + gridSize + 10;
  const waveW = meta.width === 320 ? w - waveX - pad : w - pad * 2;
  const waveH = meta.width === 320 ? gridSize : 46;

  ctx.fillStyle = '#090E19';
  ctx.fillRect(waveX, waveY, waveW, waveH);
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.strokeRect(waveX + 0.5, waveY + 0.5, waveW - 1, waveH - 1);

  ctx.strokeStyle = 'rgba(56,189,248,0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < WAVE_N; i += 1) {
    const px = waveX + (i / (WAVE_N - 1)) * (waveW - 6) + 3;
    const py = waveY + waveH / 2 - Math.sin(i * 0.25 + epoch * 0.45) * (waveH * 0.36);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  if (meta.width === 240) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '9px monospace';
    ctx.fillText('HQ6T 0xA1C0', gridSize + 18, gy0 + 16);
    ctx.fillText('BAN3 ±0x7000', gridSize + 18, gy0 + 29);
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('damp3:', gridSize + 18, gy0 + 50);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText('0x00002000', gridSize + 18, gy0 + 63);
    ctx.fillStyle = '#A78BFA';
    ctx.fillText(config.stripDma ? 'Strip DMA' : 'Full Frame', gridSize + 18, gy0 + 84);
  }

  // Status footer bar
  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, h - 20, w, 20);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '9px monospace';
  ctx.fillText(`STAS..BAN3 · ${config.stripDma ? '16-row DMA' : 'Full FB'} · damp=0x2000`, 8, h - 7);
}

export function Esp32ChallengePanel({ onLoadInWorkbench }: Esp32ChallengePanelProps) {
  const [config, setConfig] = useState<Esp32BoardConfig>(DEFAULT_ESP32_CONFIG);
  const [epoch, setEpoch] = useState(0);
  const [exportTab, setExportTab] = useState<ExportTab>('cpp');
  const [copied, setCopied] = useState(false);

  // Headless USB CDC Serial console state
  const [serialInput, setSerialInput] = useState('');
  const [serialLog, setSerialLog] = useState<string[]>([
    'CQNL Headless USB CDC REPL ready (115200 baud).',
    'STAS 0x00 OK · MAGIC=0x34644F53 · HQ6T=0x48513654',
    'Type "damp", "ban3", "status", or "step".',
  ]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const meta = getEsp32Profile(config.profile);
  const pinIssues = useMemo(() => validateEsp32Pins(config), [config]);
  const pinErrors = pinIssues.filter((i) => i.severity === 'error');
  const budget = useMemo(() => estimateEsp32Budget(config), [config]);
  const bundle = useMemo(() => generateEsp32Bundle(config), [config]);

  const challengeResults = useMemo(
    () => ESP32_CHALLENGES.map((c) => ({ ...c, verdict: c.check(config) })),
    [config]
  );
  const clearedCount = challengeResults.filter((c) => c.verdict.passed).length;

  useEffect(() => {
    if (canvasRef.current && meta.hasScreen) {
      drawSpiScreen(canvasRef.current, config, epoch);
    }
  }, [config, epoch, meta.hasScreen]);

  const activeExport =
    exportTab === 'cpp'
      ? bundle.mainCpp
      : exportTab === 'ini'
        ? bundle.platformioIni
        : exportTab === 'wiring'
          ? bundle.wiringTable
          : bundle.lispTest;

  const updatePin = (key: keyof Esp32Pins, value: number) => {
    setConfig((prev) => ({
      ...prev,
      pins: { ...prev.pins, [key]: Number.isFinite(value) ? Math.trunc(value) : 0 },
    }));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeExport);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be blocked in sandboxed iframes
    }
  };

  const handleDownload = () => {
    const filename =
      exportTab === 'cpp'
        ? 'main.cpp'
        : exportTab === 'ini'
          ? 'platformio.ini'
          : exportTab === 'wiring'
            ? 'esp32s3_wiring.txt'
            : 'cqnl_esp32s3.lisp';
    const blob = new Blob([activeExport], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunSerial = (cmdText: string) => {
    const res = runEsp32SerialCommand(cmdText, epoch);
    setSerialLog((prev) => [...prev.slice(-14), ...res.lines]);
    if (cmdText.trim().toLowerCase() === 'step') {
      setEpoch((e) => e + 1);
    }
    setSerialInput('');
  };

  const pinFields: Array<{ key: keyof Esp32Pins; label: string }> = meta.hasScreen
    ? [
        { key: 'mosi', label: 'MOSI' },
        { key: 'sclk', label: 'SCLK' },
        { key: 'cs', label: 'CS' },
        { key: 'dc', label: 'DC' },
        { key: 'rst', label: 'RST' },
        ...(meta.id === 'ssd1306_128' ? [] : [{ key: 'bl' as keyof Esp32Pins, label: 'BL' }]),
        { key: 'led', label: 'LED' },
      ]
    : [{ key: 'led', label: 'LED' }];

  return (
    <div className="space-y-5">
      {/* Header + Target Profile Bar */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              <Cpu className="h-5 w-5 text-blue-600 dark:text-sky-400" />
              <span>Challenge Mode · ESP32-S3</span>
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
              Run CQNL 1.0 directly on ESP32-S3 boards — either headless over USB CDC Serial or driving an SPI display (
              <code className="font-mono text-xs text-slate-800 dark:text-slate-200">ST7789</code>,{' '}
              <code className="font-mono text-xs text-slate-800 dark:text-slate-200">ILI9341</code>,{' '}
              <code className="font-mono text-xs text-slate-800 dark:text-slate-200">SSD1306</code>) on safe FSPI pins.
            </p>
          </div>

          <span className="font-mono text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">
            {clearedCount} / {ESP32_CHALLENGES.length} challenges cleared
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3.5 dark:border-slate-800">
          {ESP32_PROFILES.map((p) => {
            const active = config.profile === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, profile: p.id }))}
                className={`whitespace-nowrap shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* SRAM / PSRAM / Flash Budget Bars */}
        <div className="mt-3.5 flex flex-col gap-2 font-mono text-[11px] tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-600 dark:text-slate-300">
              Internal SRAM: <strong>{formatKb(budget.totalSramBytes)}</strong> /{' '}
              {formatKb(budget.chipSramBytes)} ({budget.sramPercent}%)
            </span>
            <div className="h-2 min-w-[140px] flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-[width] duration-200 ${
                  budget.sramPercent <= 20
                    ? 'bg-emerald-500'
                    : budget.sramPercent <= 45
                      ? 'bg-sky-500'
                      : 'bg-amber-500'
                }`}
                style={{ width: `${Math.min(100, budget.sramPercent)}%` }}
              />
            </div>
            <span className="text-slate-500 dark:text-slate-400">
              Core {formatKb(budget.coreBytes)} · Display {formatKb(budget.displayBufferBytes)}
              {budget.ppa2dDma ? ' (PPA 2D-DMA)' : ''}
            </span>
          </div>

          {budget.psramTotalBytes > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-slate-600 dark:text-slate-300">
                PSRAM: <strong>{(budget.psramUsedBytes / (1024 * 1024)).toFixed(2)} MB</strong> /{' '}
                {(budget.psramTotalBytes / (1024 * 1024)).toFixed(0)} MB ({budget.psramPercent}%)
              </span>
              <div className="h-2 min-w-[140px] flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-violet-500 transition-[width] duration-200"
                  style={{ width: `${Math.min(100, budget.psramPercent)}%` }}
                />
              </div>
              <span className="text-slate-500 dark:text-slate-400">
                Flash {(budget.flashUsedBytes / (1024 * 1024)).toFixed(2)}/
                {(budget.flashTotalBytes / (1024 * 1024)).toFixed(0)} MB ({budget.flashPercent}%)
                {budget.fullQtUnlocked ? ' · Full Qt<T>' : ''}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Main 2-column grid */}
      <div className="grid gap-5 lg:grid-cols-[minmax(320px,0.95fr)_minmax(0,1.15fr)]">
        {/* Left: Live Board Simulator + GPIO Configurator */}
        <div className="min-w-0 space-y-5">
          {/* Simulator */}
          <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Terminal className="h-3.5 w-3.5" />
                {meta.hasScreen ? `${meta.driver} Simulator` : 'USB CDC Serial REPL'}
              </span>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      epoch & 1 ? 'bg-sky-400' : 'bg-slate-400 dark:bg-slate-600'
                    }`}
                  />
                  GPIO{config.pins.led}
                </span>
                <button
                  type="button"
                  onClick={() => setEpoch((e) => e + 1)}
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded bg-blue-600 px-2.5 py-1 font-mono text-[11px] font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
                >
                  <Play className="h-3 w-3" />
                  <span>Step</span>
                </button>
              </div>
            </div>

            {meta.hasScreen ? (
              <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-[#05070E] p-3 dark:border-slate-800">
                <canvas
                  ref={canvasRef}
                  aria-label={`Simulated ${meta.label} display showing CQNL 8x8 patch grid and wave`}
                  className="block h-auto w-full max-w-[320px] rounded border border-white/15"
                />
                <p className="mt-2 font-mono text-[10px] text-slate-400">
                  {meta.width}×{meta.height} · {config.spiMhz} MHz SPI ·{' '}
                  {budget.usesStripDma ? '16-row Strip DMA' : 'Full Framebuffer'}
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#05070E] text-slate-200">
                <pre className="h-[190px] overflow-y-auto p-3 font-mono text-[11px] leading-relaxed text-emerald-300/90">
                  {serialLog.join('\n')}
                </pre>
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 px-3 py-2">
                  {(['damp', 'ban3', 'status', 'step'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => handleRunSerial(c)}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-slate-800"
                    >
                      {c}
                    </button>
                  ))}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleRunSerial(serialInput);
                    }}
                    className="flex min-w-[140px] flex-1 items-center gap-1"
                  >
                    <input
                      type="text"
                      value={serialInput}
                      onChange={(e) => setSerialInput(e.target.value)}
                      placeholder="cmd..."
                      aria-label="ESP32-S3 serial command"
                      className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-white focus:border-sky-400 focus:outline-none"
                    />
                  </form>
                </div>
              </div>
            )}
          </section>

          {/* Pinout & Bus Controls */}
          <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
            <h3 className="mb-3 font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              GPIO Pinout &amp; Bus Config
            </h3>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {pinFields.map((pf) => (
                <label key={pf.key} className="block font-mono text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">{pf.label}</span>
                  <input
                    type="number"
                    min={0}
                    max={48}
                    value={config.pins[pf.key]}
                    onChange={(e) => updatePin(pf.key, Number(e.target.value))}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                </label>
              ))}
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-3 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:text-slate-300">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={config.psramOctal}
                  onChange={(e) => setConfig((prev) => ({ ...prev, psramOctal: e.target.checked }))}
                  className="h-3.5 w-3.5 rounded accent-blue-600"
                />
                <span>Octal PSRAM</span>
              </label>

              {meta.hasScreen && meta.bpp > 1 && (
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={config.stripDma}
                    onChange={(e) => setConfig((prev) => ({ ...prev, stripDma: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded accent-violet-600"
                  />
                  <span>Strip DMA</span>
                </label>
              )}

              {meta.hasScreen && (
                <label className="inline-flex items-center gap-1.5">
                  <span className="text-slate-500 dark:text-slate-400">SPI</span>
                  <select
                    value={config.spiMhz}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        spiMhz: Number(e.target.value) as 20 | 40 | 80,
                      }))
                    }
                    className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  >
                    <option value={20}>20 MHz</option>
                    <option value={40}>40 MHz</option>
                    <option value={80}>80 MHz</option>
                  </select>
                </label>
              )}
            </div>

            {/* Pin Safety Validation Readout */}
            {pinIssues.length === 0 ? (
              <div className="mt-3 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 font-mono text-[11px] text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>All active GPIOs are safe (no USB, Flash, PSRAM, or duplicate conflicts).</span>
              </div>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {pinIssues.map((issue, i) => (
                  <li
                    key={`${issue.pinName}-${issue.gpio}-${i}`}
                    className={`flex items-start gap-2 rounded-md border px-3 py-2 font-mono text-[11px] ${
                      issue.severity === 'error'
                        ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300'
                        : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300'
                    }`}
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="break-words [overflow-wrap:anywhere]">{issue.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right: Challenge Missions + Firmware Bundle Exporter */}
        <div className="min-w-0 space-y-5">
          {/* Challenges Checklist */}
          <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
            <h3 className="mb-3 font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Hardware Missions
            </h3>
            <ul className="space-y-2">
              {challengeResults.map((c) => (
                <li
                  key={c.id}
                  className={`flex items-start gap-2.5 rounded-md border px-3 py-2 ${
                    c.verdict.passed
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/25'
                      : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-[#0B0F17]'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {c.verdict.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="h-4 w-4 text-slate-300 dark:text-slate-600" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {c.code} · {c.title}
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-slate-600 dark:text-slate-400">
                      {c.verdict.passed ? c.verdict.message : c.goal}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Exportable Firmware Bundle */}
          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'cpp', label: 'main.cpp' },
                    { id: 'ini', label: 'platformio.ini' },
                    { id: 'wiring', label: 'Wiring' },
                    { id: 'lisp', label: 'Lisp Test' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setExportTab(t.id)}
                    className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                      exportTab === t.id
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-sky-200'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                {pinErrors.length > 0 ? `${pinErrors.length} pin error(s)` : 'Ready to flash'}
              </span>
            </div>

            <pre className="max-h-[340px] min-h-[260px] overflow-auto bg-slate-50/70 p-4 font-mono text-[11px] leading-relaxed text-slate-800 select-text dark:bg-[#05070E] dark:text-slate-200">
              {activeExport}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onLoadInWorkbench(bundle.lispTest, 'lisp')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
              >
                <span>Run Parity in Workbench</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
