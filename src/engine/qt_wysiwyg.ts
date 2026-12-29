/**
 * Pure-logic Qt<T> WYSIWYG UI Designer Engine
 *
 * Defines a clean set of zero-moc Qt<T> elements, profile-aware starter layouts
 * (exact pixel geometry for ST7789 240x240, ILI9341 320x240, SSD1306 128x64),
 * and deterministic code pre-generation across Lisp, compiled ASM, C++17 Qt<T>,
 * and standalone HTTP /dev/fb0 HTML canvas views.
 */

import { compileLispToAsm } from './lisp';
import { getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';

export type QtElementClass =
  | 'QLabel'
  | 'QLineEdit'
  | 'QPushButton'
  | 'QSlider'
  | 'QCheckBox'
  | 'QLCDNumber'
  | 'QProgressBar';

export type QtAccentColor = 'sky' | 'emerald' | 'violet' | 'amber' | 'rose' | 'slate';

export interface QtElementCatalogItem {
  qtClass: QtElementClass;
  lispKind: 'label' | 'display' | 'button' | 'slider' | 'toggle';
  shortLabel: string;
  description: string;
  defaultW: number;
  defaultH: number;
  defaultLabel: string;
  defaultAction: string;
  defaultValue: string;
  defaultColor: QtAccentColor;
}

export const QT_ELEMENT_CATALOG: ReadonlyArray<QtElementCatalogItem> = [
  {
    qtClass: 'QLabel',
    lispKind: 'label',
    shortLabel: 'QLabel',
    description: 'Static or bound text caption.',
    defaultW: 112,
    defaultH: 20,
    defaultLabel: 'Title',
    defaultAction: '',
    defaultValue: '4dOS Ready',
    defaultColor: 'slate',
  },
  {
    qtClass: 'QLineEdit',
    lispKind: 'display',
    shortLabel: 'QLineEdit',
    description: 'Single-line output / display field.',
    defaultW: 160,
    defaultH: 32,
    defaultLabel: 'Display',
    defaultAction: '(emit cur)',
    defaultValue: '42',
    defaultColor: 'sky',
  },
  {
    qtClass: 'QLCDNumber',
    lispKind: 'display',
    shortLabel: 'QLCDNumber',
    description: 'High-contrast numeric readout.',
    defaultW: 120,
    defaultH: 36,
    defaultLabel: 'Readout',
    defaultAction: '(emit val)',
    defaultValue: '42',
    defaultColor: 'emerald',
  },
  {
    qtClass: 'QPushButton',
    lispKind: 'button',
    shortLabel: 'QPushButton',
    description: 'Interactive button emitting Lisp action.',
    defaultW: 52,
    defaultH: 28,
    defaultLabel: 'Run',
    defaultAction: '(+ 6 7)',
    defaultValue: '',
    defaultColor: 'sky',
  },
  {
    qtClass: 'QSlider',
    lispKind: 'slider',
    shortLabel: 'QSlider',
    description: 'BAN3-bounded horizontal value slider.',
    defaultW: 128,
    defaultH: 24,
    defaultLabel: 'Gain',
    defaultAction: '(clamp v ban3)',
    defaultValue: '64',
    defaultColor: 'violet',
  },
  {
    qtClass: 'QCheckBox',
    lispKind: 'toggle',
    shortLabel: 'QCheckBox',
    description: 'Boolean toggle or guard switch.',
    defaultW: 108,
    defaultH: 22,
    defaultLabel: 'BAN3 Guard',
    defaultAction: '(toggle guard)',
    defaultValue: 'true',
    defaultColor: 'emerald',
  },
  {
    qtClass: 'QProgressBar',
    lispKind: 'display',
    shortLabel: 'QProgressBar',
    description: 'Meter bar for DMA or value level.',
    defaultW: 136,
    defaultH: 18,
    defaultLabel: 'SRAM',
    defaultAction: '',
    defaultValue: '48',
    defaultColor: 'amber',
  },
];

export interface QtCanvasWidget {
  id: string;
  qtClass: QtElementClass;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  action: string;
  value: string;
  color: QtAccentColor;
}

export function getCatalogItem(qtClass: QtElementClass): QtElementCatalogItem {
  return QT_ELEMENT_CATALOG.find((c) => c.qtClass === qtClass) ?? QT_ELEMENT_CATALOG[0];
}

export function clampWidgetToScreen(
  widget: QtCanvasWidget,
  screenW: number,
  screenH: number
): QtCanvasWidget {
  const safeW = Math.max(24, Math.min(screenW, widget.w));
  const safeH = Math.max(14, Math.min(screenH, widget.h));
  const safeX = Math.max(0, Math.min(screenW - safeW, Math.round(widget.x)));
  const safeY = Math.max(0, Math.min(screenH - safeH, Math.round(widget.y)));
  return { ...widget, x: safeX, y: safeY, w: safeW, h: safeH };
}

export function defaultWysiwygWidgets(
  profile: Esp32DisplayProfile,
  preset: 'calculator' | 'sensor' | 'blank' = 'calculator'
): QtCanvasWidget[] {
  if (preset === 'blank') {
    return [];
  }

  const meta = getEsp32Profile(profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;

  if (preset === 'sensor') {
    if (profile === 'ssd1306_128') {
      return [
        { id: 'hdr', qtClass: 'QLabel', label: 'Node', x: 4, y: 2, w: 68, h: 14, action: '', value: 'ESP32-S3', color: 'slate' },
        { id: 'lcd', qtClass: 'QLCDNumber', label: 'Temp', x: 4, y: 18, w: 120, h: 24, action: '(emit 24)', value: '24', color: 'emerald' },
        { id: 'bar', qtClass: 'QProgressBar', label: 'SRAM', x: 4, y: 46, w: 120, h: 14, action: '', value: '18', color: 'sky' },
      ];
    }
    return [
      { id: 'hdr', qtClass: 'QLabel', label: 'Header', x: 12, y: 10, w: w - 24, h: 20, action: '', value: 'CQNL Sensor Node', color: 'slate' },
      { id: 'lcd', qtClass: 'QLCDNumber', label: 'Reading', x: 12, y: 36, w: w - 24, h: 46, action: '(emit 8192)', value: '8192', color: 'emerald' },
      { id: 'gain', qtClass: 'QSlider', label: 'BAN3 Gain', x: 12, y: 94, w: w - 24, h: 28, action: '(clamp g ban3)', value: '64', color: 'violet' },
      { id: 'grd', qtClass: 'QCheckBox', label: 'BAN3 Guard', x: 12, y: 132, w: 130, h: 24, action: '(toggle guard)', value: 'true', color: 'emerald' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'DMA Load', x: 12, y: 168, w: w - 24, h: 20, action: '', value: '35', color: 'amber' },
      { id: 'btn', qtClass: 'QPushButton', label: 'Step Frame', x: 12, y: h - 38, w: w - 24, h: 28, action: '(* 6 7)', value: '', color: 'sky' },
    ];
  }

  // Calculator preset sized precisely per screen geometry
  if (profile === 'ssd1306_128') {
    return [
      { id: 'disp', qtClass: 'QLineEdit', label: 'Out', x: 4, y: 4, w: 120, h: 20, action: '(emit 42)', value: '42', color: 'sky' },
      { id: 'b6', qtClass: 'QPushButton', label: '6', x: 4, y: 28, w: 28, h: 16, action: '(push 6)', value: '', color: 'slate' },
      { id: 'bmul', qtClass: 'QPushButton', label: '×', x: 35, y: 28, w: 28, h: 16, action: '(* 6 7)', value: '', color: 'sky' },
      { id: 'b7', qtClass: 'QPushButton', label: '7', x: 66, y: 28, w: 28, h: 16, action: '(push 7)', value: '', color: 'slate' },
      { id: 'beq', qtClass: 'QPushButton', label: '=', x: 97, y: 28, w: 27, h: 16, action: '(* 6 7)', value: '', color: 'emerald' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'FB0', x: 4, y: 48, w: 120, h: 12, action: '', value: '42', color: 'emerald' },
    ];
  }

  const pad = 10;
  const cols = 4;
  const gap = 6;
  const btnW = Math.floor((w - pad * 2 - gap * (cols - 1)) / cols);
  const btnH = profile === 'st7789_240' ? 30 : 28;
  const dispH = 44;
  const row0Y = pad + 24 + dispH + 10;

  const keys: Array<{ id: string; label: string; action: string; color: QtAccentColor }> = [
    { id: 'b7', label: '7', action: '(push 7)', color: 'slate' },
    { id: 'b8', label: '8', action: '(push 8)', color: 'slate' },
    { id: 'b9', label: '9', action: '(push 9)', color: 'slate' },
    { id: 'bdiv', label: '÷', action: '(/ a b)', color: 'sky' },
    { id: 'b4', label: '4', action: '(push 4)', color: 'slate' },
    { id: 'b5', label: '5', action: '(push 5)', color: 'slate' },
    { id: 'b6', label: '6', action: '(push 6)', color: 'slate' },
    { id: 'bmul', label: '×', action: '(* 6 7)', color: 'sky' },
    { id: 'b1', label: '1', action: '(push 1)', color: 'slate' },
    { id: 'b2', label: '2', action: '(push 2)', color: 'slate' },
    { id: 'b3', label: '3', action: '(push 3)', color: 'slate' },
    { id: 'bsub', label: '−', action: '(- a b)', color: 'sky' },
    { id: 'bclr', label: 'C', action: '(reset 0)', color: 'rose' },
    { id: 'b0', label: '0', action: '(push 0)', color: 'slate' },
    { id: 'beq', label: '=', action: '(* 6 7)', color: 'emerald' },
    { id: 'badd', label: '+', action: '(+ a b)', color: 'sky' },
  ];

  const list: QtCanvasWidget[] = [
    { id: 'title', qtClass: 'QLabel', label: 'CalcTitle', x: pad, y: pad, w: w - pad * 2, h: 18, action: '', value: 'CQNL Calc · Qt<T>', color: 'slate' },
    { id: 'disp', qtClass: 'QLCDNumber', label: 'Display', x: pad, y: pad + 22, w: w - pad * 2, h: dispH, action: '(* 6 7)', value: '42', color: 'sky' },
  ];

  keys.forEach((k, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    list.push({
      id: k.id,
      qtClass: 'QPushButton',
      label: k.label,
      x: pad + col * (btnW + gap),
      y: row0Y + row * (btnH + gap),
      w: btnW,
      h: btnH,
      action: k.action,
      value: '',
      color: k.color,
    });
  });

  return list;
}

export interface GeneratedWysiwygCode {
  lisp: string;
  asm: string;
  cpp: string;
  html: string;
}

function sanitizeSym(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '') || 'ui_app';
}

export function generateWysiwygCode(
  widgets: QtCanvasWidget[],
  appName: string,
  profile: Esp32DisplayProfile
): GeneratedWysiwygCode {
  const meta = getEsp32Profile(profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;
  const safeName = sanitizeSym(appName);

  const lispRows = widgets.map((item) => {
    const kind = getCatalogItem(item.qtClass).lispKind;
    return `  '(${sanitizeSym(item.id)} ${kind} "${item.label.replace(/"/g, '\\"')}")`;
  });

  const sampleEvalWidget = widgets.find((item) => /\([+\-*/]\s+\d+\s+\d+\)/.test(item.action));
  const sampleExpr = sampleEvalWidget
    ? sampleEvalWidget.action.match(/\([+\-*/]\s+\d+\s+\d+\)/)?.[0] ?? '(* 6 7)'
    : '(* 6 7)';

  const lisp = `; Qt<T> WYSIWYG Generated UI — ${appName}
; Target: ${meta.label} (${w}x${h}) · ${widgets.length} elements
(define ui_name '${safeName})
(define ui_widgets (list
${lispRows.join('\n') || "  '(empty label \"Empty\")"}
))
(define HWA (. asm (. Qt<T> (. lisp ()))))

(emit HWA)
(emit ui_name)
(emit ${widgets.length})
(emit ${sampleExpr})`;

  const compiled = compileLispToAsm(lisp);
  const asm = compiled.errors.length === 0 ? compiled.asm : `; Fix syntax error: ${compiled.errors[0].message}`;

  const cppWidgets = widgets
    .map(
      (item) =>
        `  { "${item.id}", "${item.qtClass}", "${item.label.replace(/"/g, '\\"')}", ${item.x}, ${item.y}, ${item.w}, ${item.h}, "${item.value.replace(/"/g, '\\"')}", "${item.action.replace(/"/g, '\\"')}", "${item.color}" },`
    )
    .join('\n');

  const cpp = `// Auto-generated zero-moc Qt<T> UI Layout for /dev/fb1 (${meta.driver} ${w}x${h})
// /dev/fb0 = CQNL heartbeat pixel provenance | /dev/fb1 = Qt<T> App View UI surface.
#pragma once
#include <cstdint>

struct QtFb1Widget {
  const char* id;
  const char* qt_class;
  const char* label;
  int16_t x, y, w, h;
  const char* value;
  const char* lisp_action;
  const char* accent;
};

static constexpr int CQNL_UI_W = ${w};
static constexpr int CQNL_UI_H = ${h};
static constexpr int CQNL_UI_COUNT = ${widgets.length};

static const QtFb1Widget CQNL_UI_WIDGETS[] = {
${cppWidgets || '  // (empty layout — built from ())'}
};

template <typename DrawFn>
inline void cqnl_render_qt_fb1(DrawFn&& draw_rect, const char* live_result) {
  for (int i = 0; i < CQNL_UI_COUNT; ++i) {
    const auto& el = CQNL_UI_WIDGETS[i];
    draw_rect(el.x, el.y, el.w, el.h, el.qt_class, el.label, el.value, el.accent, live_result);
  }
}`;

  const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>${appName} — ESP32-S3 /dev/fb1 UI</title></head>
<body style="background:#050b14;color:#e2e8f0;font-family:monospace;text-align:center;padding:24px">
  <h3>${appName} · ${meta.driver} (${w}×${h}) · /dev/fb1 UI</h3>
  <canvas id="fb1" width="${w}" height="${h}" style="border:2px solid #334155;border-radius:8px;image-rendering:pixelated"></canvas>
  <p style="color:#94a3b8;font-size:12px">Heartbeat provenance: /fb0.bin · Qt&lt;T&gt; UI surface: /fb1.bin</p>
  <script>
    const cv = document.getElementById('fb1');
    const ctx = cv.getContext('2d');
    async function poll() {
      const r = await fetch('/fb1.bin');
      const buf = new Uint8Array(await r.arrayBuffer());
      const img = ctx.createImageData(${w}, ${h});
      // Blit exact /dev/fb1 UI bytes (${meta.bpp === 1 ? '1bpp SSD1306' : 'RGB565'})
      for (let i = 0; i < ${w * h}; i++) {
        const px = i * 4;
        ${
          meta.bpp === 1
            ? `const on = (buf[i >> 3] >> (7 - (i & 7))) & 1; img.data[px]=on?165:3; img.data[px+1]=on?243:17; img.data[px+2]=on?252:23; img.data[px+3]=255;`
            : `const c = (buf[i*2] << 8) | buf[i*2+1]; img.data[px]=((c>>11)&31)<<3; img.data[px+1]=((c>>5)&63)<<2; img.data[px+2]=(c&31)<<3; img.data[px+3]=255;`
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    setInterval(poll, 250);
    poll();
  </script>
</body>
</html>`;

  return { lisp, asm, cpp, html };
}
