import { getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import { crc32 } from './esp32_ide';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import type { QtCanvasWidget, QtElementClass } from './qt_wysiwyg';
import { resolveStaticLayout } from './qt_nested_layout';
import type { CalcOp } from './ui_hwa';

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
  epoch: number
): Fb1FrameData {
  const meta = getEsp32Profile(config.profile);
  const width = meta.hasScreen ? meta.width : 240;
  const height = meta.hasScreen ? meta.height : 240;
  const bpp = meta.hasScreen ? meta.bpp : 16;

  const bufferBytes = meta.hasScreen
    ? bpp === 1
      ? Math.ceil((width * height) / 8)
      : config.stripDma
        ? width * 16 * 2
        : width * height * 2
    : 0;

  const layout = resolveStaticLayout(widgets, width, height);
  const enc = new TextEncoder();
  const payload = `${config.profile}|${width}x${height}|${displayValue}|${epoch}|${layout.resolved
    .map(
      (r) =>
        `${r.widget.id}:${r.widget.qtClass}:${r.absX},${r.absY},${r.absW},${r.absH}:${r.parentId ?? ''}:${r.visible ? 1 : 0}:${r.widget.label}:${r.widget.value}:${r.widget.color}`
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
      const mixed = (rgb565 ^ ((i * 7 + (epoch & 0xff)) & 0x001f)) & 0xffff;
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

  return {
    width,
    height,
    bpp,
    bufferBytes,
    checksumHex,
    widgetCount: widgets.length,
    epoch,
    packetHexRows,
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
