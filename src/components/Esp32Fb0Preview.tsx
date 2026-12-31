import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Grid3X3, Monitor, Play, Terminal } from 'lucide-react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import type { Fb0FrameData, LiveLogicSummary } from '../engine/esp32_ide';
import {
  computeFb0QuadGeometry,
  decodeQuadQ16ToRgba,
  encodeRgbaToQuadQ16,
  generateQuadPixelQ16CHeader,
  renderArgb8888RawScanoutRgba,
  type QuadPixelColorFormat,
  type QuadPixelPackingMode,
} from '../engine/fb_q16_quad';
import type { FbBindTarget, Fb1FrameData } from '../engine/qt_fb1';
import type { QtAccentColor, QtCanvasWidget } from '../engine/qt_wysiwyg';

interface Esp32Fb0PreviewProps {
  config: Esp32BoardConfig;
  frame: Fb0FrameData;
  fb1Frame?: Fb1FrameData;
  widgets?: QtCanvasWidget[];
  bindTarget?: FbBindTarget;
  onChangeBindTarget?: (next: FbBindTarget) => void;
  summary: LiveLogicSummary;
  displayValue: string;
  compact?: boolean;
  onStepEpoch: () => void;
}

const ACCENT_HEX: Record<QtAccentColor, string> = {
  sky: '#0284c7',
  emerald: '#059669',
  violet: '#7c3aed',
  amber: '#f59e0b',
  rose: '#e11d48',
  slate: '#1e293b',
};

function quantizeRgb565(r: number, g: number, b: number): [number, number, number] {
  const r5 = (Math.max(0, Math.min(255, r)) >> 3) << 3;
  const g6 = (Math.max(0, Math.min(255, g)) >> 2) << 2;
  const b5 = (Math.max(0, Math.min(255, b)) >> 3) << 3;
  return [r5, g6, b5];
}

function drawHeartbeatFb0(
  ctx: CanvasRenderingContext2D,
  frame: Fb0FrameData,
  config: Esp32BoardConfig,
  summary: LiveLogicSummary,
  displayValue: string,
  showOverlays: boolean,
  subtleBackground: boolean
): void {
  const { width, height, bpp, patches64, wave64, dmaRowStart } = frame;

  ctx.fillStyle = bpp === 1 ? '#031117' : '#050b14';
  ctx.fillRect(0, 0, width, height);

  if (config.profile === 'st7789_240' || config.profile === 'gc9a01_240' || config.profile === 'sh8601_466') {
    const tileW = width / 8;
    const tileH = height / 8;
    for (let gy = 0; gy < 8; gy += 1) {
      for (let gx = 0; gx < 8; gx += 1) {
        const v = patches64[gy * 8 + gx];
        const [r, g, b] = quantizeRgb565(
          Math.round(8 + v * (subtleBackground ? 20 : 36)),
          Math.round(28 + v * (subtleBackground ? 70 : 155)),
          Math.round(52 + v * (subtleBackground ? 95 : 195))
        );
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(gx * tileW, gy * tileH, tileW, tileH);
      }
    }

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, subtleBackground ? 'rgba(5,11,20,0.68)' : 'rgba(5,11,20,0.78)');
    grad.addColorStop(0.5, subtleBackground ? 'rgba(5,11,20,0.60)' : 'rgba(5,11,20,0.52)');
    grad.addColorStop(1, subtleBackground ? 'rgba(5,11,20,0.74)' : 'rgba(5,11,20,0.82)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    if (config.profile === 'gc9a01_240' || config.profile === 'sh8601_466') {
      const cx = width / 2;
      const cy = height / 2;
      const ringR = width * 0.43;
      ctx.strokeStyle = 'rgba(56,189,248,0.35)';
      ctx.lineWidth = Math.max(1.5, width / 160);
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = subtleBackground ? 'rgba(125,211,252,0.45)' : '#7dd3fc';
      ctx.lineWidth = Math.max(2, width / 120);
      ctx.beginPath();
      wave64.forEach((s, i) => {
        const ang = (i / wave64.length) * Math.PI * 2 - Math.PI / 2;
        const r = ringR - 10 + s * (width * 0.06);
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();

      if (!subtleBackground) {
        const fs = Math.round(width * 0.16);
        ctx.fillStyle = '#38bdf8';
        ctx.font = `600 ${Math.round(width * 0.04)}px ui-monospace, SFMono-Regular, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`fb0 · ${config.profile === 'sh8601_466' ? 'AMOLED' : 'GC9A01'}`, cx, height * 0.28);

        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${fs}px ui-monospace, SFMono-Regular, monospace`;
        ctx.fillText(displayValue.slice(0, 9), cx, height * 0.54);

        ctx.fillStyle = '#a7f3d0';
        ctx.font = `500 ${Math.round(width * 0.042)}px ui-monospace, SFMono-Regular, monospace`;
        ctx.fillText(`${summary.asmLines.length} ops · ${summary.checksumHex.slice(2, 8)}`, cx, height * 0.72);
      }
    } else {
      ctx.strokeStyle = subtleBackground ? 'rgba(125,211,252,0.45)' : '#7dd3fc';
      ctx.lineWidth = subtleBackground ? 1.5 : 2;
      ctx.beginPath();
      wave64.forEach((s, i) => {
        const x = (i / (wave64.length - 1)) * width;
        const y = height * 0.72 - s * 28;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      if (!subtleBackground) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`fb0 · ${summary.appName.slice(0, 12)}`, 8, 17);

        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'right';
        ctx.fillText(`CRC ${summary.checksumHex.slice(2, 8)}`, width - 8, 17);

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 42px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(displayValue.slice(0, 9), width / 2, height * 0.44);

        ctx.fillStyle = '#a7f3d0';
        ctx.font = '500 10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(
          summary.hasErrors
            ? 'ERR: check logic editor'
            : `${summary.asmLines.length} ops · ${summary.cycles} cyc · ${summary.heapCells} cells`,
          width / 2,
          height - 16
        );
      }
    }
  } else if (config.profile === 'ili9341_320') {
    const mapSize = 96;
    const mapX = width - mapSize - 12;
    const mapY = 38;
    const tile = mapSize / 8;

    ctx.fillStyle = '#0c192b';
    ctx.fillRect(0, 0, width, 28);
    if (!subtleBackground) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`fb0 BEAT · ${summary.appName.slice(0, 16)}`, 10, 18);
      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'right';
      ctx.fillText(`RGB565`, width - 10, 18);

      ctx.fillStyle = '#0a1628';
      ctx.fillRect(12, 38, 188, 66);
      ctx.strokeStyle = '#1e3a5f';
      ctx.lineWidth = 1;
      ctx.strokeRect(12.5, 38.5, 187, 65);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 36px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(displayValue.slice(0, 8), 190, 82);
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '500 9px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`OUT: ${(summary.output.join(' ') || displayValue).slice(0, 22)}`, 18, 52);
    }

    ctx.fillStyle = subtleBackground ? 'rgba(6,17,31,0.55)' : '#06111f';
    ctx.fillRect(12, 114, width - 24, 92);
    ctx.strokeStyle = subtleBackground ? 'rgba(56,189,248,0.4)' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    wave64.forEach((s, i) => {
      const x = 16 + (i / (wave64.length - 1)) * (width - 32);
      const y = 160 - s * 34;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    for (let gy = 0; gy < 8; gy += 1) {
      for (let gx = 0; gx < 8; gx += 1) {
        const v = patches64[gy * 8 + gx];
        const [r, g, b] = quantizeRgb565(
          Math.round(12 + v * 48),
          Math.round(42 + v * 175),
          Math.round(64 + v * 190)
        );
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(mapX + gx * tile, mapY + gy * tile, tile, tile);
      }
    }
    if (!subtleBackground) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 9.5px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(
        `OPS:${summary.asmLines.length}  CYC:${summary.cycles}  HEAP:${summary.heapCells}  CRC:${summary.checksumHex.slice(2, 8)}`,
        12,
        height - 12
      );
    }
  } else {
    // SSD1306 128x64 1bpp OLED heartbeat provenance
    const on = '#a5f3fc';
    ctx.fillStyle = on;
    if (!subtleBackground) {
      ctx.font = '700 8px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`FB0:${summary.appName.slice(0, 10)}`, 3, 9);
      ctx.textAlign = 'right';
      ctx.fillText(`${summary.asmLines.length}op`, width - 3, 9);
      ctx.fillRect(0, 12, width, 1);

      ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(displayValue.slice(0, 7), 4, 34);
    }

    for (let x = 0; x < width; x += 2) {
      const idx = Math.min(wave64.length - 1, Math.floor((x / (width - 1)) * wave64.length));
      const py = Math.round(50 - wave64[idx] * 9);
      ctx.fillRect(x, py, 2, 2);
    }
  }

  if (showOverlays && bpp > 1) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    if (config.profile === 'st7789_240') {
      for (let i = 1; i < 8; i += 1) {
        const pos = Math.round((i * width) / 8) + 0.5;
        ctx.beginPath();
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, height);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, pos);
        ctx.lineTo(width, pos);
        ctx.stroke();
      }
    }
    if (config.stripDma) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(0, dmaRowStart, width, 16);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, dmaRowStart + 0.5, width - 1, 15);
    }
  } else if (showOverlays && bpp === 1) {
    ctx.fillStyle = 'rgba(165, 243, 252, 0.22)';
    for (let py = 8; py < height; py += 8) {
      ctx.fillRect(0, py, width, 1);
    }
  }
}

function drawQtUiFb1(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bpp: number,
  widgets: ReadonlyArray<QtCanvasWidget>,
  displayValue: string,
  transparentBg: boolean
): void {
  const isMono = bpp === 1;
  if (!transparentBg) {
    ctx.fillStyle = isMono ? '#031117' : '#060E1A';
    ctx.fillRect(0, 0, width, height);
  }

  if (widgets.length === 0) {
    ctx.fillStyle = isMono ? '#a5f3fc' : '#94a3b8';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('() empty /dev/fb1', width / 2, height / 2);
    return;
  }

  for (const w of widgets) {
    const x = Math.round(w.x);
    const y = Math.round(w.y);
    const bw = Math.round(w.w);
    const bh = Math.round(w.h);
    const alpha = transparentBg ? 0.78 : 1;
    ctx.save();
    ctx.globalAlpha = alpha;

    if (w.qtClass === 'QLabel') {
      ctx.fillStyle = isMono ? '#a5f3fc' : '#bae6fd';
      ctx.font = `600 ${Math.max(8, Math.min(12, bh - 4))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText((w.value || w.label).slice(0, 26), x + 2, y + bh / 2);
    } else if (w.qtClass === 'QLineEdit' || w.qtClass === 'QLCDNumber') {
      ctx.fillStyle = isMono ? '#031117' : '#040911';
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = isMono ? '#a5f3fc' : '#1e3a5f';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);

      const fontSize = Math.max(10, Math.min(isMono ? 16 : 24, Math.round(bh * 0.58)));
      ctx.fillStyle = isMono ? '#a5f3fc' : w.qtClass === 'QLCDNumber' ? '#6ee7b7' : '#f8fafc';
      ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayValue.slice(0, 10), x + bw - 6, y + bh / 2 + 1);
    } else if (w.qtClass === 'QPushButton') {
      ctx.fillStyle = isMono ? '#031117' : ACCENT_HEX[w.color];
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = isMono ? '#a5f3fc' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);

      ctx.fillStyle = isMono ? '#a5f3fc' : w.color === 'amber' ? '#020617' : '#ffffff';
      ctx.font = `700 ${Math.max(8, Math.min(12, Math.round(bh * 0.45)))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(w.label.slice(0, 20), x + bw / 2, y + bh / 2 + 0.5);
    } else if (w.qtClass === 'QSlider') {
      const pct = Math.max(0, Math.min(100, Number.parseInt(w.value, 10) || 40));
      ctx.fillStyle = isMono ? '#031117' : '#0f172a';
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = isMono ? '#155e75' : '#334155';
      const barX = x + 6;
      const barW = Math.max(10, bw - 12);
      const barY = y + Math.round(bh / 2) - 2;
      ctx.fillRect(barX, barY, barW, 4);
      ctx.fillStyle = isMono ? '#a5f3fc' : ACCENT_HEX[w.color];
      ctx.fillRect(barX, barY, Math.round((barW * pct) / 100), 4);
    } else if (w.qtClass === 'QCheckBox') {
      const on = w.value !== 'false' && w.value !== '0';
      ctx.fillStyle = isMono ? '#a5f3fc' : on ? '#10b981' : '#334155';
      ctx.fillRect(x + 2, y + Math.round((bh - 10) / 2), 10, 10);
      ctx.fillStyle = isMono ? '#a5f3fc' : '#e2e8f0';
      ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(w.label.slice(0, 16), x + 16, y + bh / 2);
    } else if (w.qtClass === 'QProgressBar') {
      const pct = Math.max(0, Math.min(100, Number.parseInt(w.value, 10) || 40));
      ctx.fillStyle = isMono ? '#031117' : '#0f172a';
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = isMono ? '#a5f3fc' : '#334155';
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = isMono ? '#a5f3fc' : ACCENT_HEX[w.color];
      ctx.fillRect(x + 2, y + 2, Math.max(0, Math.round(((bw - 4) * pct) / 100)), Math.max(1, bh - 4));
    } else if (w.qtClass === 'QDial') {
      const pct = Math.max(0, Math.min(100, Number.parseInt(w.value, 10) || 50));
      const cx = x + bw / 2;
      const cy = y + bh / 2;
      const r = Math.max(6, Math.min(bw, bh) / 2 - 4);
      ctx.strokeStyle = isMono ? '#a5f3fc' : '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      const ang = ((-135 + (pct / 100) * 270 - 90) * Math.PI) / 180;
      ctx.strokeStyle = isMono ? '#a5f3fc' : ACCENT_HEX[w.color];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
      ctx.stroke();
    } else if (w.qtClass === 'QGroupBox' || w.qtClass === 'QFrame') {
      ctx.strokeStyle = isMono ? '#a5f3fc' : '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);
      if (w.label) {
        ctx.fillStyle = isMono ? '#a5f3fc' : '#94a3b8';
        ctx.font = '600 8px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(w.label.slice(0, 18), x + 4, y + 3);
      }
    } else if (w.qtClass === 'QStatusBar' || w.qtClass === 'QMenuBar' || w.qtClass === 'QToolBar') {
      ctx.fillStyle = isMono ? '#031117' : '#0f172a';
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = isMono ? '#a5f3fc' : '#334155';
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = isMono ? '#a5f3fc' : '#cbd5e1';
      ctx.font = '600 8px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText((w.value || w.label).slice(0, 28), x + 4, y + bh / 2);
    } else {
      // Generic crisp rendering for all other mocless Qt<T> widgets (QComboBox, QSpinBox, QListWidget, QTableWidget, QTabWidget, etc.)
      ctx.fillStyle = isMono ? '#031117' : '#0f172a';
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = isMono ? '#a5f3fc' : ACCENT_HEX[w.color];
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = isMono ? '#a5f3fc' : '#e2e8f0';
      ctx.font = `600 ${Math.max(8, Math.min(10, Math.round(bh * 0.4)))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((w.value || w.label || w.qtClass).slice(0, 20), x + bw / 2, y + bh / 2);
    }

    ctx.restore();
  }
}

export function Esp32Fb0Preview({
  config,
  frame,
  fb1Frame,
  widgets = [],
  bindTarget,
  onChangeBindTarget,
  summary,
  displayValue,
  compact = false,
  onStepEpoch,
}: Esp32Fb0PreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showOverlays, setShowOverlays] = useState(true);
  const [internalBind, setInternalBind] = useState<FbBindTarget>('fb1');
  const [quadMode, setQuadMode] = useState<QuadPixelPackingMode>('2x2');
  const [quadFormat, setQuadFormat] = useState<QuadPixelColorFormat>('rgb332');
  const [scanoutMode, setScanoutMode] = useState<'linear' | 'q16_unpacked' | 'raw_argb'>('linear');
  const [quadNegCount, setQuadNegCount] = useState(0);
  const [copiedQuadHeader, setCopiedQuadHeader] = useState(false);
  const activeBind = bindTarget ?? internalBind;
  const setBind = onChangeBindTarget ?? setInternalBind;

  const meta = getEsp32Profile(config.profile);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !meta.hasScreen) return;
    canvas.width = meta.width;
    canvas.height = meta.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (activeBind === 'fb0') {
      drawHeartbeatFb0(ctx, frame, config, summary, displayValue, showOverlays, false);
    } else if (activeBind === 'fb1') {
      drawQtUiFb1(ctx, meta.width, meta.height, meta.bpp, widgets, displayValue, false);
      if (showOverlays && meta.bpp > 1 && config.stripDma) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, frame.dmaRowStart + 0.5, meta.width - 1, 15);
      }
    } else {
      // Composite Mix: /dev/fb0 heartbeat provenance carrier underneath /dev/fb1 Qt<T> UI
      drawHeartbeatFb0(ctx, frame, config, summary, displayValue, showOverlays, true);
      drawQtUiFb1(ctx, meta.width, meta.height, meta.bpp, widgets, displayValue, true);
    }

    // Encode current framebuffer through Q16_16_QUAD_PIXEL for live sign-bit count & scanout preview
    const srcImg = ctx.getImageData(0, 0, meta.width, meta.height);
    const enc = encodeRgbaToQuadQ16(srcImg.data, meta.width, meta.height, quadFormat, quadMode);
    setQuadNegCount(enc.negativeWordCount);

    if (scanoutMode === 'q16_unpacked') {
      const dec = decodeQuadQ16ToRgba(enc.words, meta.width, meta.height, quadFormat, quadMode);
      const outImg = ctx.createImageData(meta.width, meta.height);
      outImg.data.set(dec);
      ctx.putImageData(outImg, 0, 0);
    } else if (scanoutMode === 'raw_argb') {
      const raw = renderArgb8888RawScanoutRgba(enc.words, meta.width, meta.height, quadMode);
      canvas.width = raw.width;
      canvas.height = raw.height;
      const rawImg = ctx.createImageData(raw.width, raw.height);
      rawImg.data.set(raw.rgba);
      ctx.putImageData(rawImg, 0, 0);
    }
  }, [frame, config, summary, displayValue, showOverlays, meta, activeBind, widgets, quadMode, quadFormat, scanoutMode]);

  const activeBytes = activeBind === 'fb0' ? frame.bufferBytes : (fb1Frame?.bufferBytes ?? frame.bufferBytes);
  const activeCrc = activeBind === 'fb0' ? frame.checksumHex : (fb1Frame?.checksumHex ?? frame.checksumHex);

  return (
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          {meta.hasScreen ? (
            <Monitor className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          ) : (
            <Terminal className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          )}
          <span className="truncate">
            {meta.hasScreen
              ? `${meta.short} ${meta.width}×${meta.height}`
              : 'Headless USB CDC'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {meta.hasScreen && (
            <button
              type="button"
              onClick={() => setShowOverlays((v) => !v)}
              title="Toggle DMA scanline & grid overlay"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                showOverlays
                  ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Grid3X3 className="h-3 w-3" />
              <span>{config.profile === 'ssd1306_128' ? 'Pages' : 'DMA'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onStepEpoch}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Play className="h-2.5 w-2.5 fill-current" />
            <span>Step</span>
          </button>
        </div>
      </div>

      {/* Surface binding selector: /dev/fb1 (Qt<T> UI) vs /dev/fb0 (Heartbeat) vs Mix */}
      {meta.hasScreen && (
        <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
          {(
            [
              { id: 'fb1', label: '/dev/fb1 UI' },
              { id: 'fb0', label: '/dev/fb0 Beat' },
              { id: 'mix', label: 'Mix' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setBind(opt.id)}
              className={`flex-1 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10px] font-medium transition-colors ${
                activeBind === opt.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col items-center gap-2 bg-slate-50/70 p-3 dark:bg-[#090D14]">
        {meta.hasScreen ? (
          <div
            className={`border-2 border-slate-700 bg-slate-950 p-2 shadow-sm ${
              meta.shape === 'round' ? 'rounded-full' : 'rounded-lg'
            }`}
          >
            <canvas
              ref={canvasRef}
              aria-label={`Embedded ${activeBind} framebuffer preview for ${meta.label}`}
              className={`block ${meta.shape === 'round' ? 'rounded-full' : 'rounded-xs'} ${
                config.profile === 'ssd1306_128'
                  ? 'h-auto w-[256px] max-w-full sm:w-[300px] [image-rendering:pixelated]'
                  : compact
                    ? config.profile === 'ili9341_320'
                      ? 'h-auto w-[260px] max-w-full'
                      : 'h-auto w-[220px] max-w-full'
                    : config.profile === 'ili9341_320'
                      ? 'h-auto w-[320px] max-w-full'
                      : 'h-auto w-[240px] max-w-full'
              }`}
            />
          </div>
        ) : (
          <div className="w-full rounded-md border border-slate-800 bg-[#05080F] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
            <div className="text-emerald-400">USB CDC @ {config.serialBaud} baud · 0.0 KB Display RAM</div>
            <div className="mt-1 text-slate-400">
              APP={summary.appName} · FB1={widgets.length} widgets · OPS={summary.asmLines.length}
            </div>
            <div className="text-sky-300">VM_OUT=&gt; {summary.output.join(' · ') || displayValue}</div>
            <div className="text-amber-300">FB0_BEAT=&gt; {frame.checksumHex} · FB1_UI=&gt; {activeCrc}</div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
          <span>
            {activeBind === 'fb0' ? 'Heartbeat Provenance' : activeBind === 'fb1' ? 'Qt<T> App Surface' : 'Composite fb0+fb1'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{(activeBytes / 1024).toFixed(1)} KB</span>
          <span aria-hidden="true">·</span>
          <span>CRC {activeCrc.slice(2, 8)}</span>
        </div>

        {/* Q16_16_QUAD_PIXEL Direct-Blit Strip */}
        {(() => {
          const geom = computeFb0QuadGeometry(
            meta.hasScreen ? meta.width : 240,
            meta.hasScreen ? meta.height : 240,
            quadMode
          );
          const handleCopyQuadHeader = async () => {
            try {
              await navigator.clipboard.writeText(
                generateQuadPixelQ16CHeader(geom.linearWidth, geom.linearHeight, quadMode, quadFormat)
              );
              setCopiedQuadHeader(true);
              window.setTimeout(() => setCopiedQuadHeader(false), 1500);
            } catch {
              /* ignore clipboard restriction */
            }
          };
          const fmtLabel = quadFormat === 'rgb332' ? '332' : quadFormat === 'y8' ? 'Y8' : 'PAL';
          const nextFormat = () =>
            setQuadFormat((f) => (f === 'rgb332' ? 'y8' : f === 'y8' ? 'palette' : 'rgb332'));
          const nextScanout = () =>
            setScanoutMode((s) => (s === 'linear' ? 'q16_unpacked' : s === 'q16_unpacked' ? 'raw_argb' : 'linear'));
          return (
            <div className="flex w-full flex-col gap-1 rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-[9.5px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Q16.16 Quad
                  </span>
                  <span>
                    {geom.argbPackedWidth}×{geom.argbPackedHeight} ARGB
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {(geom.packedQ16Bytes / 1024).toFixed(1)} KB ({geom.bandwidthReductionVsArgb.toFixed(1)}×)
                  </span>
                </div>
                <span className="text-[9px] text-amber-700 tabular-nums dark:text-amber-300">
                  {quadNegCount} neg
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setQuadMode((m) => (m === '2x2' ? '1x4' : '2x2'))}
                  title="Toggle Q16.16 quad-pixel packing mode (2x2 tile vs 1x4 horizontal span)"
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
                >
                  {quadMode}
                </button>
                <button
                  type="button"
                  onClick={nextFormat}
                  title="Cycle 8-bit pixel format (RGB332 / Y8 grayscale / Palette Index)"
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
                >
                  {fmtLabel}
                </button>
                <button
                  type="button"
                  onClick={nextScanout}
                  title="Toggle scanout mode: Linear vs Q16.16 Unpacked vs Raw 1/4w ARGB8888 direct memcpy"
                  className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                    scanoutMode === 'raw_argb'
                      ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-200'
                      : scanoutMode === 'q16_unpacked'
                        ? 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200'
                  }`}
                >
                  {scanoutMode === 'linear' ? 'Linear' : scanoutMode === 'q16_unpacked' ? 'Q16 Unpack' : '1/4w ARGB'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyQuadHeader()}
                  title="Copy Q16_16_QUAD_PIXEL C header (QuadPixelQ16_t, pack_quad_q16, unpack_pixel_q16)"
                  className="ml-auto inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
                >
                  {copiedQuadHeader ? (
                    <Check className="h-2.5 w-2.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-2.5 w-2.5" />
                  )}
                  <span>.h</span>
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </section>
  );
}
