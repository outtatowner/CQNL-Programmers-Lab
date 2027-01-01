import {
  getEffectivePsramMb,
  getEsp32Chip,
  getEsp32Profile,
  isEsp32P4,
  isFullQtUnlocked,
  type Esp32BoardConfig,
} from './esp32s3';
import { crc32 } from './esp32_ide';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import type { QtCanvasWidget, QtElementClass } from './qt_wysiwyg';
import { resolveStaticLayout } from './qt_nested_layout';
import type { CalcOp } from './ui_hwa';
import {
  computeFb0QuadGeometry,
  formatQuadPacketHexRows,
  hasQ16SignBitSet,
  packQuadQ16,
  type QuadPixelColorFormat,
  type QuadPixelPackingMode,
  type QuadQ16SummaryMeta,
} from './fb_q16_quad';

export type FbBindTarget = 'fb1' | 'fb0' | 'mix';

export interface Fb1FrameData {
  width: number;
  height: number;
  bpp: number;
  bufferBytes: number;
  checksumHex: string;
  widgetCount: number;
  epoch: number;
  packetHexRows: string[];
  quadQ16?: QuadQ16SummaryMeta;
  /** Framebuffer memory residency (`sram` vs `psram_double` on ESP32-P4 MIPI-DSI). */
  bufferLocation?: 'sram' | 'psram_double';
  usesPpa2dDma?: boolean;
  fullQtMode?: boolean;
}

export type QtButtonIntent =
  | { kind: 'digit'; digit: string }
  | { kind: 'op'; op: CalcOp }
  | { kind: 'clear' }
  | { kind: 'neg' }
  | { kind: 'equals' }
  | { kind: 'lisp'; expr: string; output: string[]; error: string | null }
  | { kind: 'noop' };

/**
 * Generates a strictly unique widget ID even after deletions or building from () Blank.
 */
export function nextUniqueWidgetId(
  widgets: ReadonlyArray<{ id: string }>,
  qtClass: QtElementClass
): string {
  const existing = new Set(widgets.map((w) => w.id));
  const prefix = qtClass.toLowerCase().slice(1, 5);
  let idx = 1;
  while (existing.has(`${prefix}_${idx}`)) {
    idx += 1;
  }
  return `${prefix}_${idx}`;
}

/**
 * Builds deterministic /dev/fb1 (Qt<T> UI App View) framebuffer metadata and a
 * 32-byte sample packet hex dump encoded in authentic RGB565 or 1bpp OLED format.
 */
export function buildFb1FrameData(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  displayValue: string,
  epoch: number,
  quadOpts?: { packing?: QuadPixelPackingMode; format?: QuadPixelColorFormat }
): Fb1FrameData {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const width = meta.hasScreen ? meta.width : 240;
  const height = meta.hasScreen ? meta.height : 240;
  const bpp = meta.hasScreen ? meta.bpp : 16;
  const psramMb = getEffectivePsramMb(config);
  const isMipiDsi = meta.interface === 'mipi_dsi';
  const usesPsramDouble =
    meta.hasScreen &&
    bpp > 1 &&
    psramMb >= 8 &&
    (isMipiDsi || (!config.stripDma && isEsp32P4(config)));
  const usesPpa2dDma = Boolean(chip.hasPpa2dDma && usesPsramDouble);
  const fullQtMode = isFullQtUnlocked(config);

  const bufferBytes = meta.hasScreen
    ? bpp === 1
      ? Math.ceil((width * height) / 8)
      : usesPsramDouble
        ? width * height * 2 * 2
        : config.stripDma
          ? width * 16 * 2
          : width * height * 2
    : 0;

  const layout = resolveStaticLayout(widgets, width, height);
  const enc = new TextEncoder();
  const payload = `${config.profile}|${width}x${height}|${displayValue}|${epoch}|${layout.resolved
    .map(
      (r) =>
        `${r.widget.id}:${r.widget.qtClass}:${r.absX},${r.absY},${r.absW},${r.absH}:${r.parentId ?? ''}:${r.visible ? 1 : 0}:${r.widget.activeChildIdx ?? 0}:${r.widget.fontSize ?? ''}:${r.widget.fontBold ? 1 : 0}${r.widget.fontItalic ? 1 : 0}:${r.widget.layoutWeight ?? ''}:${r.widget.layoutFixedSize ?? ''}:${r.widget.label}:${r.widget.value}:${r.widget.color}`
    )
    .join(';')}`;
  const hash = crc32(enc.encode(payload));
  const checksumHex = `0x${hash.toString(16).toUpperCase().padStart(8, '0')}`;

  // Produce deterministic 32-byte preview packet matching real pixel format
  const bytes: number[] = [];
  if (bpp === 1) {
    for (let i = 0; i < 32; i += 1) {
      const r = layout.resolved[i % Math.max(1, layout.resolved.length)];
      const seed = r ? r.absX + r.absY + r.absW + hash + i * 17 : hash + i * 13;
      bytes.push((seed ^ (seed >>> 5)) & 0xff);
    }
  } else {
    for (let i = 0; i < 16; i += 1) {
      const r = layout.resolved[i % Math.max(1, layout.resolved.length)];
      const w = r?.widget;
      const rgb565 = !w
        ? 0x0842
        : w.color === 'sky'
          ? 0x0459
          : w.color === 'emerald'
            ? 0x058e
            : w.color === 'rose'
              ? 0xe089
              : w.color === 'amber'
                ? 0xf5e0
                : w.color === 'violet'
                  ? 0x7ae8
                  : 0x18e3;
      const clsSig = w
        ? w.qtClass.split('').reduce((acc, ch) => ((acc * 31) ^ ch.charCodeAt(0)) & 0x07e0, 0)
        : 0;
      const mixed = (rgb565 ^ clsSig ^ ((i * 7 + (epoch & 0xff)) & 0x001f)) & 0xffff;
      bytes.push((mixed >> 8) & 0xff, mixed & 0xff);
    }
  }

  const packetHexRows: string[] = [];
  for (let off = 0; off < bytes.length; off += 8) {
    const addr = off.toString(16).toUpperCase().padStart(4, '0');
    const hex = bytes
      .slice(off, off + 8)
      .map((n) => n.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    packetHexRows.push(`${addr}: ${hex}`);
  }

  // Pack the 32B sample into 8 Q16.16 quad-pixel words for direct-blit inspection
  const packing: QuadPixelPackingMode = quadOpts?.packing ?? '2x2';
  const format: QuadPixelColorFormat = quadOpts?.format ?? 'rgb332';
  const quadWords = new Int32Array(Math.ceil(bytes.length / 4));
  let negativeWordCount = 0;
  for (let i = 0; i < quadWords.length; i += 1) {
    const off = i * 4;
    const w = packQuadQ16(bytes[off] ?? 0, bytes[off + 1] ?? 0, bytes[off + 2] ?? 0, bytes[off + 3] ?? 0);
    quadWords[i] = w;
    if (hasQ16SignBitSet(w)) negativeWordCount += 1;
  }

  return {
    width,
    height,
    bpp,
    bufferBytes,
    checksumHex,
    widgetCount: widgets.length,
    epoch,
    packetHexRows,
    quadQ16: {
      packing,
      format,
      geometry: computeFb0QuadGeometry(width, height, packing),
      negativeWordCount,
      quadHexRows: formatQuadPacketHexRows(quadWords, 8),
    },
    bufferLocation: usesPsramDouble ? 'psram_double' : 'sram',
    usesPpa2dDma,
    fullQtMode,
  };
}

/**
 * Interprets a clicked Qt<T> QPushButton in App View: standard calculator keys
 * drive the live calculator & SPI/USB tracer; custom Lisp actions execute on
 * the real Lisp -> ASM register-machine VM.
 */
export function evaluateQtButtonAction(action: string, label: string): QtButtonIntent {
  const act = action.trim();
  const lbl = label.trim();

  // Standard calculator push/clear/eval patterns
  const pushMatch = act.match(/^\(\s*push\s+([0-9])\s*\)$/i);
  if (pushMatch) return { kind: 'digit', digit: pushMatch[1] };
  if (/^[0-9]$/.test(lbl) && !act) return { kind: 'digit', digit: lbl };

  if (act === '(reset 0)' || (lbl === 'C' && (!act || act.includes('reset')))) {
    return { kind: 'clear' };
  }
  if (lbl === '±' && (!act || act.includes('neg'))) {
    return { kind: 'neg' };
  }
  if (lbl === '÷' || act === '(/ a b)') return { kind: 'op', op: '/' };
  if (lbl === '×' || act === '(* a b)') return { kind: 'op', op: '*' };
  if (lbl === '−' || lbl === '-' || act === '(- a b)') return { kind: 'op', op: '-' };
  if (lbl === '+' || act === '(+ a b)') return { kind: 'op', op: '+' };
  if (lbl === '=') return { kind: 'equals' };

  if (act.startsWith('(') && act.endsWith(')')) {
    const expr = /^\(\s*emit\b/.test(act) ? act : `(emit ${act})`;
    try {
      const compiled = compileLispToAsm(expr);
      if (compiled.errors.length > 0) {
        return { kind: 'lisp', expr, output: [], error: compiled.errors[0].message };
      }
      const prog = assemble(compiled.asm, compiled.lineMap);
      if (prog.errors.length > 0) {
        return { kind: 'lisp', expr, output: [], error: prog.errors[0].message };
      }
      const vm = runVM(createInitialVMState(), prog, 2000);
      return {
        kind: 'lisp',
        expr,
        output: vm.output,
        error: vm.error ? vm.error.message : null,
      };
    } catch (err) {
      return {
        kind: 'lisp',
        expr,
        output: [],
        error: err instanceof Error ? err.message : 'VM evaluation error',
      };
    }
  }

  return { kind: 'noop' };
}

export type FbValidationSeverity = 'ok' | 'warn' | 'error';

export interface FbValidationCheck {
  id: string;
  severity: FbValidationSeverity;
  title: string;
  detail: string;
  widgetId?: string;
}

export interface FbValidationReport {
  overallOk: boolean;
  warningCount: number;
  errorCount: number;
  isCircular: boolean;
  screenWidth: number;
  screenHeight: number;
  bpp: number;
  fb1Bytes: number;
  sramLimitBytes: number;
  dmaMode: string;
  checks: FbValidationCheck[];
}

/**
 * Deterministic UI validation across /dev/fb0 (heartbeat) and /dev/fb1 (Qt<T> app view):
 * checks screen bounds, circular bezel clipping (GC9A01/SH8601), widget overlaps,
 * empty dimensions, and SRAM/strip-DMA budget.
 */
export function validateFramebufferSurface(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  fb1Frame: Fb1FrameData
): FbValidationReport {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const screenWidth = meta.hasScreen ? meta.width : 240;
  const screenHeight = meta.hasScreen ? meta.height : 240;
  const bpp = meta.hasScreen ? meta.bpp : 16;
  const isCircular = config.profile === 'gc9a01_240' || config.profile === 'sh8601_466';
  const isPsramDouble = fb1Frame.bufferLocation === 'psram_double';
  const psramBytes = getEffectivePsramMb(config) * 1024 * 1024;
  const sramLimitBytes = isPsramDouble
    ? Math.max(8 * 1024 * 1024, Math.floor(psramBytes * 0.5))
    : config.stripDma
      ? 64 * 1024
      : 320 * 1024;
  const usesPpa = Boolean(chip.hasPpa2dDma && isPsramDouble);
  const layout = resolveStaticLayout(widgets, screenWidth, screenHeight);
  const checks: FbValidationCheck[] = [];

  if (!meta.hasScreen) {
    checks.push({
      id: 'headless',
      severity: 'warn',
      title: 'Headless ESP32 target',
      detail: 'No physical SPI panel attached — /dev/fb1 serves HTTP canvas only.',
    });
  }

  if (widgets.length === 0) {
    checks.push({
      id: 'empty_ui',
      severity: 'warn',
      title: 'No Qt<T> widgets placed',
      detail: '/dev/fb1 is blank (). Open Qt<T> Editor to drop buttons, readouts, or sensors.',
    });
  }

  const cx = screenWidth / 2;
  const cy = screenHeight / 2;
  const maxR = Math.min(cx, cy) - 2;

  for (const r of layout.resolved) {
    if (!r.visible) continue;
    const isTopLevel = !r.parentId;
    const checkX = isTopLevel ? r.widget.x : r.absX;
    const checkY = isTopLevel ? r.widget.y : r.absY;
    const checkW = isTopLevel ? r.widget.w : r.absW;
    const checkH = isTopLevel ? r.widget.h : r.absH;

    if (checkW <= 0 || checkH <= 0) {
      checks.push({
        id: `size_${r.widget.id}`,
        severity: 'error',
        title: `Zero size: ${r.widget.label || r.widget.id}`,
        detail: `${r.widget.qtClass} has dimensions ${checkW}x${checkH}px.`,
        widgetId: r.widget.id,
      });
    }
    if (checkX < 0 || checkY < 0 || checkX + checkW > screenWidth || checkY + checkH > screenHeight) {
      checks.push({
        id: `oob_${r.widget.id}`,
        severity: 'error',
        title: `Clipped outside ${screenWidth}x${screenHeight}`,
        detail: `${r.widget.label || r.widget.id} (${checkX},${checkY} ${checkW}x${checkH}) exceeds panel bounds.`,
        widgetId: r.widget.id,
      });
    } else if (isCircular) {
      const corners = [
        [r.absX, r.absY],
        [r.absX + r.absW, r.absY],
        [r.absX, r.absY + r.absH],
        [r.absX + r.absW, r.absY + r.absH],
      ];
      const clipped = corners.some(([px, py]) => Math.hypot(px - cx, py - cy) > maxR);
      if (clipped) {
        checks.push({
          id: `round_${r.widget.id}`,
          severity: 'warn',
          title: `Round bezel clip: ${r.widget.label || r.widget.id}`,
          detail: `Corner falls outside ${screenWidth}px circular aperture.`,
          widgetId: r.widget.id,
        });
      }
    }
  }

  // Check pairwise overlaps among visible sibling leaf controls
  const isNonLeafAnchor = (cls: string) =>
    cls.includes('Layout') ||
    cls === 'QGroupBox' ||
    cls === 'QSpacerItem' ||
    cls === 'QDockWidget' ||
    cls === 'QMdiArea';
  let overlapCount = 0;
  for (let i = 0; i < layout.resolved.length && overlapCount < 5; i += 1) {
    const a = layout.resolved[i];
    if (!a.visible || isNonLeafAnchor(a.widget.qtClass)) continue;
    for (let j = i + 1; j < layout.resolved.length && overlapCount < 5; j += 1) {
      const b = layout.resolved[j];
      if (!b.visible || isNonLeafAnchor(b.widget.qtClass)) continue;
      if (a.parentId === b.widget.id || b.parentId === a.widget.id) continue;
      const ox = Math.min(a.absX + a.absW, b.absX + b.absW) - Math.max(a.absX, b.absX);
      const oy = Math.min(a.absY + a.absH, b.absY + b.absH) - Math.max(a.absY, b.absY);
      if (ox > 4 && oy > 4) {
        overlapCount += 1;
        checks.push({
          id: `ov_${a.widget.id}_${b.widget.id}`,
          severity: 'warn',
          title: `Overlap: ${a.widget.label || a.widget.id} & ${b.widget.label || b.widget.id}`,
          detail: `Shared box ${ox}x${oy}px may obscure touch targets.`,
          widgetId: a.widget.id,
        });
      }
    }
  }

  if (fb1Frame.bufferBytes > sramLimitBytes) {
    checks.push({
      id: 'sram_budget',
      severity: 'warn',
      title: isPsramDouble ? 'High framebuffer PSRAM footprint' : 'High framebuffer SRAM footprint',
      detail: `${(fb1Frame.bufferBytes / 1024).toFixed(1)} KB exceeds ${(sramLimitBytes / 1024).toFixed(0)} KB target budget.${isPsramDouble ? ' Upgrade PSRAM or lower resolution.' : ' Enable strip DMA.'}`,
    });
  } else {
    checks.push({
      id: 'sram_ok',
      severity: 'ok',
      title: isPsramDouble
        ? usesPpa
          ? 'Double-buffered PSRAM framebuffer (PPA 2D-DMA)'
          : 'Double-buffered PSRAM framebuffer'
        : 'DMA framebuffer fits SRAM budget',
      detail: `${(fb1Frame.bufferBytes / 1024).toFixed(1)} KB · ${
        isPsramDouble
          ? usesPpa
            ? 'PPA 2D-DMA (Double-Buffered PSRAM)'
            : 'Double-Buffered PSRAM'
          : config.stripDma
            ? '16-row strip DMA'
            : 'full-frame buffer'
      } · ${bpp} bpp.`,
    });
  }

  const errorCount = checks.filter((c) => c.severity === 'error').length;
  const warningCount = checks.filter((c) => c.severity === 'warn').length;
  if (errorCount === 0 && warningCount === 0) {
    checks.unshift({
      id: 'bounds_ok',
      severity: 'ok',
      title: 'All widgets fit panel geometry',
      detail: `${widgets.length} element(s) verified inside ${screenWidth}x${screenHeight} (${isCircular ? 'round' : 'rect'}).`,
    });
  }

  return {
    overallOk: errorCount === 0,
    warningCount,
    errorCount,
    isCircular,
    screenWidth,
    screenHeight,
    bpp,
    fb1Bytes: fb1Frame.bufferBytes,
    sramLimitBytes,
    dmaMode: isPsramDouble
      ? usesPpa
        ? 'PPA 2D-DMA (Double-Buffered PSRAM)'
        : 'Double-Buffered PSRAM'
      : config.stripDma
        ? 'Strip DMA (16 rows)'
        : 'Full Frame',
    checks,
  };
}

