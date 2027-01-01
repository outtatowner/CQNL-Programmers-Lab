/**
 * Pure-logic ESP32-S3 Full IDE Backend:
 *   - Hardware + VM Data Trace generator (`buildCalcTraceFrames`)
 *   - Multi-file flash package generator (`buildFlashPackageFiles`)
 *   - Zero-dependency pure-TS PKZIP (STORE) archive builder (`buildStoreZip`)
 */

import {
  type Esp32BoardConfig,
  generateEsp32Bundle,
  getBoardMemoryType,
  getEffectiveFlashMb,
  getEffectivePsramMb,
  getEffectiveVddSpiMv,
  getEsp32BoardModule,
  getEsp32Chip,
  getEsp32Profile,
  estimateEsp32Budget,
  isFullQtUnlocked,
} from './esp32s3';
import { evalCalcOnVm, type CalcOp, type UiHwaSpec } from './ui_hwa';
import { BAN3, MAGIC_4DOS, MAGIC_HQ6T, TAG_HOLON_QT6_T } from './qt_bridge';
import { hex16, hex32 } from './cqnl';
import { generateMoclessHeader } from './qt_mocless';
import { createDiskFromDataset, export6nfJson, generate6nfHeader } from './datastore_6nf';
import { generateFreenoveHeader } from './freenove_kit';
import {
  computePlatformioDepsAndFlags,
  generateCqnlNativeHeader,
  generateCqnlNativeLispBindings,
} from './cqnl_native';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  computeFb0QuadGeometry,
  encodeRgbTo8Bit,
  formatQuadPacketHexRows,
  hasQ16SignBitSet,
  packQuadQ16,
  type QuadPixelColorFormat,
  type QuadPixelPackingMode,
  type QuadQ16SummaryMeta,
} from './fb_q16_quad';

export type ActiveWireId = 'none' | 'usb' | 'mosi' | 'sclk' | 'cs' | 'dc' | 'rst' | 'bl' | 'led';

export interface PinLogicLevels {
  cs: 0 | 1;
  sclk: 0 | 1;
  mosi: 0 | 1;
  dc: 0 | 1;
  rst: 0 | 1;
  led: 0 | 1;
}

export interface DataTraceFrame {
  step: number;
  bus: 'UI' | 'LISP VM' | 'ASM' | 'USB CDC' | 'SPI2' | 'DMA' | 'GPIO';
  activeWire: ActiveWireId;
  pinStates: PinLogicLevels;
  hexBytes: string;
  label: string;
  detail: string;
}

export function buildCalcTraceFrames(
  config: Esp32BoardConfig,
  op: CalcOp,
  a: number,
  b: number
): { resultDisplay: string; ok: boolean; frames: DataTraceFrame[]; asm: string; cycles: number } {
  const meta = getEsp32Profile(config.profile);
  const vmRes = evalCalcOnVm(op, a, b);
  const resultNum = vmRes.ok ? Number.parseInt(vmRes.display, 10) : 0;
  const valHex = hex32(resultNum >>> 0);
  const opName = op === '+' ? 'ADD' : op === '-' ? 'SUB' : op === '*' ? 'MUL' : 'DIV';
  const budget = estimateEsp32Budget(config);

  const frames: DataTraceFrame[] = [
    {
      step: 0,
      bus: 'UI',
      activeWire: 'none',
      pinStates: { cs: 1, sclk: 0, mosi: 0, dc: 1, rst: 1, led: 0 },
      hexBytes: `${hex16(TAG_HOLON_QT6_T)}`,
      label: `Event: ${a} ${op} ${b} =`,
      detail: `QtHost<CalcState>::onChanged captures button press inside HWA := (. asm (. Qt<T> (. lisp ()))).`,
    },
    {
      step: 1,
      bus: 'LISP VM',
      activeWire: 'none',
      pinStates: { cs: 1, sclk: 0, mosi: 0, dc: 1, rst: 1, led: 0 },
      hexBytes: `${hex32(MAGIC_HQ6T)}`,
      label: `Compile ${vmRes.lispExpr}`,
      detail: `Lisp compiler lowers ${vmRes.lispExpr} inside-out into register-machine instructions (${vmRes.heapCells} heap cells).`,
    },
    {
      step: 2,
      bus: 'ASM',
      activeWire: 'none',
      pinStates: { cs: 1, sclk: 0, mosi: 0, dc: 1, rst: 1, led: 1 },
      hexBytes: valHex,
      label: `${opName} -> ${vmRes.display}`,
      detail: vmRes.ok
        ? `VM ran ${vmRes.cycles} cycles with ${opName} opcode -> result ${vmRes.display} (${valHex}).`
        : `Trapped ${vmRes.error ?? 'error'} safely before writing hardware output.`,
    },
  ];

  if (!meta.hasScreen) {
    const asciiBytes = Array.from(vmRes.display)
      .slice(0, 6)
      .map((ch) => '0x' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    frames.push(
      {
        step: 3,
        bus: 'USB CDC',
        activeWire: 'usb',
        pinStates: { cs: 1, sclk: 0, mosi: 0, dc: 0, rst: 1, led: 1 },
        hexBytes: asciiBytes + ' 0x0A',
        label: `TX "${vmRes.display}\\n" (${config.serialBaud})`,
        detail: `Headless mode emits ASCII result directly over native ESP32-S3 USB CDC (GPIO19/20).`,
      },
      {
        step: 4,
        bus: 'GPIO',
        activeWire: 'led',
        pinStates: { cs: 1, sclk: 0, mosi: 0, dc: 0, rst: 1, led: 1 },
        hexBytes: `0x01`,
        label: `GPIO${config.pins.led} LED pulse`,
        detail: `Heartbeat LED toggles HIGH to confirm deterministic STAS..BAN3 step completed.`,
      }
    );
  } else {
    const wMax = hex16(Math.max(0, meta.width - 1)).slice(2);
    const colEnd = `0x${wMax.slice(0, 2)} 0x${wMax.slice(2)}`;
    const isMono = meta.bpp === 1;
    frames.push(
      {
        step: 3,
        bus: 'SPI2',
        activeWire: 'cs',
        pinStates: { cs: 0, sclk: 0, mosi: 0, dc: 0, rst: 1, led: 1 },
        hexBytes: 'CS=LOW',
        label: `Select ${meta.driver} (GPIO${config.pins.cs})`,
        detail: `Pulls CS active-low to open an SPI2_HOST transaction @ ${config.spiMhz} MHz.`,
      },
      {
        step: 4,
        bus: 'SPI2',
        activeWire: 'dc',
        pinStates: { cs: 0, sclk: 1, mosi: 1, dc: 0, rst: 1, led: 1 },
        hexBytes: isMono ? '0x21 0x00 0x7F' : `0x2A 0x00 0x00 ${colEnd}`,
        label: isMono ? 'DC=0 Col Addr (0..127)' : `DC=0 CASET (0..${meta.width - 1})`,
        detail: `Command mode (DC=0 on GPIO${config.pins.dc}) sets horizontal column window before pixels.`,
      },
      {
        step: 5,
        bus: 'SPI2',
        activeWire: 'sclk',
        pinStates: { cs: 0, sclk: 1, mosi: 0, dc: 0, rst: 1, led: 1 },
        hexBytes: isMono ? '0x22 0x00 0x07' : '0x2C',
        label: isMono ? 'DC=0 Page Addr (0..7)' : 'DC=0 RAMWR (0x2C)',
        detail: isMono
          ? 'Selects OLED pages 0–7 for the 128×64 monochrome frame.'
          : 'Memory Write command primes display GRAM to accept incoming RGB565 pixels.',
      },
      {
        step: 6,
        bus: 'DMA',
        activeWire: 'mosi',
        pinStates: { cs: 0, sclk: 1, mosi: 1, dc: 1, rst: 1, led: 1 },
        hexBytes: valHex,
        label: `DC=1 Flush "${vmRes.display}" (${(budget.displayBufferBytes / 1024).toFixed(1)} KB)`,
        detail: `Data mode (DC=1) shifts ${budget.usesStripDma ? '16-row DMA strip' : 'full framebuffer'} over MOSI GPIO${config.pins.mosi}.`,
      },
      {
        step: 7,
        bus: 'SPI2',
        activeWire: 'cs',
        pinStates: { cs: 1, sclk: 0, mosi: 0, dc: 1, rst: 1, led: 0 },
        hexBytes: 'CS=HIGH',
        label: `Release bus & toggle LED`,
        detail: `CS returns HIGH ending the transaction; GPIO${config.pins.led} confirms frame seal.`,
      }
    );
  }

  return {
    resultDisplay: vmRes.display,
    ok: vmRes.ok,
    frames,
    asm: vmRes.asm,
    cycles: vmRes.cycles,
  };
}

export interface FlashProjectFile {
  path: string;
  content: string;
}

export interface LiveLogicSummary {
  appName: string;
  safeIdent: string;
  widgetCount: number;
  widgetLabels: string[];
  mode: 'lisp' | 'asm';
  asmLines: string[];
  output: string[];
  cycles: number;
  heapCells: number;
  hasErrors: boolean;
  errorMessage: string | null;
  primaryValue: string | null;
  checksumHex: string;
}

export interface Fb0FrameData {
  profile: Esp32BoardConfig['profile'];
  width: number;
  height: number;
  bpp: number;
  bufferBytes: number;
  patches64: number[]; // 64 Q16-style normalized intensities in [0, 1]
  wave64: number[]; // 64 signed wave samples in [-1, 1]
  dmaRowStart: number; // active 16-row DMA strip top row (0..height-16)
  quantizedColorCount: number;
  checksumHex: string;
  quadQ16?: QuadQ16SummaryMeta;
}

/**
 * Extracts live app identity, widget labels, instruction list, and primary
 * display value from the student's edited Lisp or ASM source so the IDE,
 * generated firmware files, and /dev/fb0 preview stay strictly live-wired.
 */
export function buildLiveLogicSummary(params: {
  mode: 'lisp' | 'asm';
  lispSource: string;
  asmSource: string;
  output: string[];
  cycles: number;
  heapCells: number;
  errors: string[];
  fallbackName: string;
  overrideAppName?: string;
  overrideWidgets?: ReadonlyArray<{ label: string }>;
}): LiveLogicSummary {
  const {
    mode,
    lispSource,
    asmSource,
    output,
    cycles,
    heapCells,
    errors,
    fallbackName,
    overrideAppName,
    overrideWidgets,
  } = params;

  // Parse (define ui_name 'Foo_Bar) or (define ui_name "Foo Bar")
  const nameMatch = lispSource.match(/\(define\s+ui_name\s+(?:'([A-Za-z0-9_]+)|"([^"]+)")/);
  const cleanOverrideName = overrideAppName?.trim();
  const useOverrideName =
    cleanOverrideName &&
    !/^untitled(?:\s*\(\s*\))?$/i.test(cleanOverrideName)
      ? cleanOverrideName
      : undefined;
  const appName = (
    useOverrideName ??
    nameMatch?.[1] ??
    nameMatch?.[2] ??
    fallbackName
  ).replace(/_/g, ' ').trim() || fallbackName;
  const safeIdent = appName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'cqnl_app';

  // Parse declarative widget tuples: '(id kind "Label") unless explicit overrideWidgets provided
  const widgetLabels: string[] = [];
  if (overrideWidgets && overrideWidgets.length > 0) {
    for (const w of overrideWidgets) {
      widgetLabels.push(w.label);
    }
  } else {
    const widgetRe = /'\(\s*[A-Za-z0-9_]+\s+(?:display|button|slider|toggle|label)\s+"([^"]*)"\s*\)/g;
    let wm: RegExpExecArray | null;
    while ((wm = widgetRe.exec(lispSource)) !== null) {
      widgetLabels.push(wm[1]);
    }
  }

  const asmLines = asmSource
    .split(/\r?\n/)
    .map((line) => line.replace(/;.*$/, '').trim())
    .filter((line) => line.length > 0);

  const primaryValue = output.length > 0 ? output[output.length - 1] : null;
  const sigInput = `${mode}|${appName}|${asmLines.join('\n')}|${output.join(',')}`;
  const checksumHex = hex32(crc32(new TextEncoder().encode(sigInput)));

  return {
    appName,
    safeIdent,
    widgetCount: widgetLabels.length,
    widgetLabels,
    mode,
    asmLines,
    output,
    cycles,
    heapCells,
    hasErrors: errors.length > 0,
    errorMessage: errors[0] ?? null,
    primaryValue,
    checksumHex,
  };
}

/**
 * Generates deterministic /dev/fb0 raster data (64 8×8 patches + 64 wave samples)
 * directly from the live VM output, cycles, heap cells, and BAN3 frame epoch.
 */
export function buildFb0FrameData(
  config: Esp32BoardConfig,
  summary: LiveLogicSummary,
  displayValue: string,
  epoch: number,
  quadOpts?: { packing?: QuadPixelPackingMode; format?: QuadPixelColorFormat }
): Fb0FrameData {
  const meta = getEsp32Profile(config.profile);
  const budget = estimateEsp32Budget(config);
  const seedStr = `${displayValue}|${summary.checksumHex}|${summary.cycles}|${summary.heapCells}`;
  const seedHash = crc32(new TextEncoder().encode(seedStr));
  const numericVal = Number.parseInt(displayValue, 10);
  const freqScale = Number.isFinite(numericVal)
    ? 1 + (Math.abs(numericVal) % 9) * 0.35
    : 1.5;

  const patches64: number[] = [];
  for (let i = 0; i < 64; i += 1) {
    const gx = i & 7;
    const gy = i >> 3;
    const phase = epoch * 0.42 + ((seedHash >>> (i % 16)) & 0x0f) * 0.11;
    const wave =
      Math.sin((gx / 7) * Math.PI * freqScale + phase) * 0.45 +
      Math.cos((gy / 7) * Math.PI * 1.4 - phase * 0.7) * 0.35 +
      0.5;
    patches64.push(Math.max(0.05, Math.min(1, wave)));
  }

  const wave64: number[] = [];
  for (let i = 0; i < 64; i += 1) {
    const t = i / 63;
    const carrier = Math.sin(t * Math.PI * 2 * freqScale + epoch * 0.55);
    const mod = Math.cos(t * Math.PI * 2 * 1.5 - epoch * 0.25);
    const ban3Ratio = BAN3 / 0x00008000; // ~0.875 clamp visual envelope
    wave64.push(Math.max(-1, Math.min(1, (carrier * 0.65 + mod * 0.35) * ban3Ratio)));
  }

  const maxDmaTop = Math.max(0, meta.height - 16);
  const dmaRowStart = meta.hasScreen && config.stripDma ? (epoch * 16) % (maxDmaTop + 16) : 0;

  // Build deterministic Q16_16_QUAD_PIXEL sample words from the 8x8 provenance patches
  const packing: QuadPixelPackingMode = quadOpts?.packing ?? '2x2';
  const format: QuadPixelColorFormat = quadOpts?.format ?? 'rgb332';
  const quadW = meta.hasScreen ? meta.width : 240;
  const quadH = meta.hasScreen ? meta.height : 240;
  const geometry = computeFb0QuadGeometry(quadW, quadH, packing);
  const patchToPx8 = (v: number) =>
    encodeRgbTo8Bit(Math.round(12 + v * 48), Math.round(42 + v * 175), Math.round(64 + v * 190), format);

  const sampleWords = new Int32Array(16);
  let negativeWordCount = 0;
  for (let i = 0; i < 16; i += 1) {
    let w: number;
    if (packing === '2x2') {
      const gx = (i % 4) * 2;
      const gy = Math.floor(i / 4) * 2;
      w = packQuadQ16(
        patchToPx8(patches64[gy * 8 + gx]),
        patchToPx8(patches64[gy * 8 + gx + 1]),
        patchToPx8(patches64[(gy + 1) * 8 + gx]),
        patchToPx8(patches64[(gy + 1) * 8 + gx + 1])
      );
    } else {
      const base = i * 4;
      w = packQuadQ16(
        patchToPx8(patches64[base]),
        patchToPx8(patches64[base + 1]),
        patchToPx8(patches64[base + 2]),
        patchToPx8(patches64[base + 3])
      );
    }
    sampleWords[i] = w;
    if (hasQ16SignBitSet(w)) negativeWordCount += 1;
  }

  return {
    profile: config.profile,
    width: meta.width,
    height: meta.height,
    bpp: meta.bpp,
    bufferBytes: budget.displayBufferBytes,
    patches64,
    wave64,
    dmaRowStart: Math.min(maxDmaTop, dmaRowStart),
    quantizedColorCount: meta.bpp === 1 ? 2 : meta.bpp === 16 ? 65536 : 0,
    checksumHex: hex32(seedHash ^ (epoch * 0x9e3779b1)),
    quadQ16: {
      packing,
      format,
      geometry,
      negativeWordCount,
      quadHexRows: formatQuadPacketHexRows(sampleWords, 8),
    },
  };
}

function escapeCppString(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function buildHttpFb0ServerHeader(
  config: Esp32BoardConfig,
  summary: LiveLogicSummary,
  wifiMode: 'ap' | 'sta' = 'ap'
): string {
  const meta = getEsp32Profile(config.profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;
  const fbBytes = meta.hasScreen
    ? meta.bpp === 1
      ? Math.ceil((w * h) / 8)
      : w * h * 2
    : 0;
  const isMono = meta.bpp === 1;

  return `// ESP32-S3 HTTP /dev/fb0 Canvas Stream Server
// Serves the EXACT physical device framebuffer to any browser <canvas>
// so your SPI/OLED screen code stays identical on hardware and web.
#pragma once
#include <WiFi.h>
#include <WebServer.h>
#include <cstdint>

static constexpr int CQNL_HTTP_FB_W = ${w};
static constexpr int CQNL_HTTP_FB_H = ${h};
static constexpr int CQNL_HTTP_FB_BPP = ${meta.bpp};
static constexpr size_t CQNL_HTTP_FB_BYTES = ${fbBytes}; // Full ${w}x${h} frame (Strip DMA chunk: ${config.stripDma && meta.bpp === 16 ? w * 16 * 2 : fbBytes} B)
static constexpr const char* CQNL_WIFI_SSID = "${wifiMode === 'ap' ? 'CQNL-ESP32S3' : 'YOUR_WIFI_SSID'}";
static constexpr const char* CQNL_WIFI_PASS = "${wifiMode === 'ap' ? '4dos-cqnl' : 'YOUR_WIFI_PASS'}";

// Dual-framebuffer CQNL architecture:
//   /dev/fb0 -> Heartbeat pixel provenance (8x8 patches, wave, DMA strip, CRC)
//   /dev/fb1 -> Qt<T> App View UI surface (widgets, keypad, HUD)
static WebServer cqnl_http(80);
static uint8_t cqnl_fb0_buf[${Math.max(64, fbBytes)}] = {};
static uint8_t cqnl_fb1_buf[${Math.max(64, fbBytes)}] = {};
static const char* cqnl_fb_bind = "fb1"; // "fb1" | "fb0" | "mix"

static volatile int cqnl_last_input_x = -1;
static volatile int cqnl_last_input_y = -1;
static volatile int cqnl_last_input_btn = 0;
static char cqnl_last_input_key[24] = "";

static const char CQNL_FB0_INDEX_HTML[] PROGMEM = R"HTML(
<!doctype html><html><head><meta charset="utf-8"><title>${escapeCppString(summary.appName)} /dev/fb0 + /dev/fb1</title></head>
<body style="background:#050b14;color:#e2e8f0;font-family:monospace;text-align:center;padding:24px" tabindex="0">
  <h3>${escapeCppString(summary.appName)} · ${meta.driver} (${w}x${h})</h3>
  <canvas id="fb" width="${w}" height="${h}" tabindex="0" style="border:2px solid #334155;border-radius:8px;image-rendering:pixelated;cursor:crosshair;outline:none;max-width:92vw"></canvas>
  <pre id="meta" style="color:#7dd3fc"></pre>
  <pre id="inp" style="color:#86efac;font-size:11px">Input: click/drag/wheel canvas or press keys (Arrows, Enter, Space, 0/1 bind, R refresh)</pre>
  <script>
    const cv = document.getElementById('fb'), ctx = cv.getContext('2d');
    const inpEl = document.getElementById('inp');
    let urlBind = new URLSearchParams(location.search).get('fb') || 'fb1';
    function fbCoord(ev) {
      const r = cv.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(${w - 1}, Math.round((ev.clientX - r.left) * (${w} / r.width)))),
        y: Math.max(0, Math.min(${h - 1}, Math.round((ev.clientY - r.top) * (${h} / r.height))))
      };
    }
    function sendInput(payload) {
      inpEl.textContent = 'Input: ' + payload.type + (payload.x != null ? ' (' + payload.x + ',' + payload.y + ')' : '') + (payload.key ? ' key=' + payload.key : '');
      fetch('/input', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => {});
    }
    let lastMove = 0;
    cv.addEventListener('mousemove', (e) => {
      const now = Date.now();
      if (now - lastMove < 60) return;
      lastMove = now;
      const p = fbCoord(e);
      sendInput({ type: 'mousemove', x: p.x, y: p.y, buttons: e.buttons });
    });
    cv.addEventListener('mousedown', (e) => { cv.focus(); const p = fbCoord(e); sendInput({ type: 'mousedown', x: p.x, y: p.y, button: e.button }); });
    cv.addEventListener('mouseup', (e) => { const p = fbCoord(e); sendInput({ type: 'mouseup', x: p.x, y: p.y, button: e.button }); });
    cv.addEventListener('click', (e) => { const p = fbCoord(e); sendInput({ type: 'click', x: p.x, y: p.y, button: e.button }); });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = fbCoord(e); sendInput({ type: 'wheel', x: p.x, y: p.y, dy: Math.round(e.deltaY) }); }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '0') { urlBind = 'fb0'; tick(); }
      else if (e.key === '1') { urlBind = 'fb1'; tick(); }
      else if (e.key === 'r' || e.key === 'R') { tick(); }
      sendInput({ type: 'keydown', key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey });
    });
    window.addEventListener('keyup', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      sendInput({ type: 'keyup', key: e.key, code: e.code });
    });
    async function tick() {
      const m = await (await fetch(urlBind === 'fb0' ? '/fb0.json' : '/fb1.json')).json();
      document.getElementById('meta').textContent = 'BIND=' + m.bind + ' | OPS ' + m.ops + ' | OUT ' + m.vm_out + ' | CRC ' + m.crc;
      ${
        meta.hasScreen
          ? `const endpoint = urlBind === 'fb0' ? '/fb0.bin' : '/fb1.bin';
      const buf = new Uint8Array(await (await fetch(endpoint)).arrayBuffer());
      const img = ctx.createImageData(${w}, ${h});
      for (let i = 0; i < ${w * h}; i++) {
        const p = i * 4;
        ${
          isMono
            ? `const on = (buf[i >> 3] >> (7 - (i & 7))) & 1; img.data[p]=on?165:3; img.data[p+1]=on?243:17; img.data[p+2]=on?252:23; img.data[p+3]=255;`
            : `const c = (buf[i*2] << 8) | buf[i*2+1]; img.data[p]=((c>>11)&31)<<3; img.data[p+1]=((c>>5)&63)<<2; img.data[p+2]=(c&31)<<3; img.data[p+3]=255;`
        }
      }
      ctx.putImageData(img, 0, 0);`
          : `ctx.fillStyle='#050b14'; ctx.fillRect(0,0,${w},${h}); ctx.fillStyle='#38bdf8'; ctx.fillText(m.vm_out, 16, 40);`
      }
    }
    setInterval(tick, 250); tick();
  </script>
</body></html>
)HTML";

inline void cqnl_http_fb0_begin() {
  ${
    wifiMode === 'ap'
      ? `WiFi.softAP(CQNL_WIFI_SSID, CQNL_WIFI_PASS);\n  Serial.printf("HTTP /dev/fb0+/dev/fb1 AP ready: http://%s/\\n", WiFi.softAPIP().toString().c_str());`
      : `WiFi.begin(CQNL_WIFI_SSID, CQNL_WIFI_PASS);\n  Serial.println("HTTP /dev/fb0+/dev/fb1 connecting to station WiFi...");`
  }

  cqnl_http.on("/", HTTP_GET, []() {
    cqnl_http.send_P(200, "text/html", CQNL_FB0_INDEX_HTML);
  });

  cqnl_http.on("/fb0.bin", HTTP_GET, []() {
    cqnl_http.send_P(200, "application/octet-stream",
                     reinterpret_cast<const char*>(cqnl_fb0_buf),
                     sizeof(cqnl_fb0_buf));
  });

  cqnl_http.on("/fb1.bin", HTTP_GET, []() {
    cqnl_http.send_P(200, "application/octet-stream",
                     reinterpret_cast<const char*>(cqnl_fb1_buf),
                     sizeof(cqnl_fb1_buf));
  });

  cqnl_http.on("/fb0.json", HTTP_GET, []() {
    String json = String("{\\"surface\\":\\"/dev/fb0\\",\\"role\\":\\"heartbeat_provenance\\",\\"bind\\":\\"") + cqnl_fb_bind + "\\",\\"app\\":\\"${escapeCppString(summary.appName)}\\",\\"driver\\":\\"${meta.driver}\\",\\"w\\":${w},\\"h\\":${h},\\"bpp\\":${meta.bpp},\\"ops\\":${summary.asmLines.length},\\"cycles\\":${summary.cycles},\\"crc\\":\\"${summary.checksumHex}\\",\\"vm_out\\":\\"${escapeCppString(summary.output.join(' | ') || '(none)')}\\"}";
    cqnl_http.send(200, "application/json", json);
  });

  cqnl_http.on("/fb1.json", HTTP_GET, []() {
    String json = String("{\\"surface\\":\\"/dev/fb1\\",\\"role\\":\\"qt_app_view\\",\\"bind\\":\\"") + cqnl_fb_bind + "\\",\\"app\\":\\"${escapeCppString(summary.appName)}\\",\\"driver\\":\\"${meta.driver}\\",\\"w\\":${w},\\"h\\":${h},\\"bpp\\":${meta.bpp},\\"widgets\\":${summary.widgetCount},\\"ops\\":${summary.asmLines.length},\\"crc\\":\\"${summary.checksumHex}\\",\\"vm_out\\":\\"${escapeCppString(summary.output.join(' | ') || '(none)')}\\"}";
    cqnl_http.send(200, "application/json", json);
  });

  cqnl_http.on("/handlers.json", HTTP_GET, []() {
    cqnl_http.send(200, "application/json", cqnl_handlers_json());
  });

  cqnl_http.on("/state.json", HTTP_GET, []() {
    String json = String("{\\"fsm\\":\\"") + cqnl_fsm_state +
                  "\\",\\"last_handler\\":\\"" + cqnl_last_handler_id +
                  "\\",\\"last_out\\":\\"" + cqnl_last_handler_out +
                  "\\",\\"fires\\":" + String(cqnl_handler_fire_count) +
                  ",\\"last_x\\":" + String(cqnl_last_input_x) +
                  ",\\"last_y\\":" + String(cqnl_last_input_y) +
                  ",\\"last_key\\":\\"" + cqnl_last_input_key +
                  "\\",\\"bind\\":\\"" + cqnl_fb_bind + "\\"}";
    cqnl_http.send(200, "application/json", json);
  });

  cqnl_http.on("/input", HTTP_POST, []() {
    String body = cqnl_http.arg("plain");
    int xi = body.indexOf("\\"x\\":");
    if (xi >= 0) cqnl_last_input_x = body.substring(xi + 4).toInt();
    int yi = body.indexOf("\\"y\\":");
    if (yi >= 0) cqnl_last_input_y = body.substring(yi + 4).toInt();
    int bi = body.indexOf("\\"button\\":");
    if (bi >= 0) cqnl_last_input_btn = body.substring(bi + 9).toInt();
    int ki = body.indexOf("\\"key\\":\\"");
    if (ki >= 0) {
      int ke = body.indexOf('"', ki + 7);
      if (ke > ki + 7) {
        String k = body.substring(ki + 7, ke);
        strncpy(cqnl_last_input_key, k.c_str(), sizeof(cqnl_last_input_key) - 1);
        cqnl_last_input_key[sizeof(cqnl_last_input_key) - 1] = '\\0';
      }
    }
    uint16_t fired = cqnl_dispatch_handler("fb_input", body.indexOf("key") >= 0 ? "onKey" : "onClick");
    String json = String("{\\"ok\\":true,\\"fired\\":") + String(fired) +
                  ",\\"x\\":" + String(cqnl_last_input_x) +
                  ",\\"y\\":" + String(cqnl_last_input_y) +
                  ",\\"key\\":\\"" + cqnl_last_input_key + "\\"}";
    cqnl_http.send(200, "application/json", json);
  });

  cqnl_http.on("/event", HTTP_GET, []() {
    String wid = cqnl_http.arg("widget");
    String ev = cqnl_http.arg("event");
    uint16_t fired = cqnl_dispatch_handler(wid.c_str(), ev.c_str());
    String json = String("{\\"fired\\":") + String(fired) +
                  ",\\"fsm\\":\\"" + cqnl_fsm_state +
                  "\\",\\"last_out\\":\\"" + cqnl_last_handler_out + "\\"}";
    cqnl_http.send(200, "application/json", json);
  });

  cqnl_http.on("/rebind", HTTP_GET, []() {
    String t = cqnl_http.arg("target");
    if (t == "fb0" || t == "fb1" || t == "mix") cqnl_fb_bind = (t == "fb0") ? "fb0" : (t == "mix" ? "mix" : "fb1");
    cqnl_http.send(200, "text/plain", String("OK · bound=") + cqnl_fb_bind);
  });

  cqnl_http.on("/status", HTTP_GET, []() {
    cqnl_http.send(200, "text/plain", String("OK · CQNL /dev/fb0 (heartbeat) + /dev/fb1 (Qt<T> UI) · fsm=") + cqnl_fsm_state + " · bind=" + cqnl_fb_bind);
  });

  cqnl_http.begin();
}

inline void cqnl_http_fb0_tick() {
  cqnl_http.handleClient();
}
`;
}

/**
 * Generates a realistic hex preview of the first 32 bytes served at GET /fb0.bin
 * encoded in the selected display's real pixel format (RGB565 or 1bpp OLED).
 */
export function buildFb0PacketHex(frame: Fb0FrameData): string[] {
  const bytes: number[] = [];
  if (frame.bpp === 1) {
    for (let i = 0; i < 32; i += 1) {
      let b = 0;
      for (let bit = 0; bit < 8; bit += 1) {
        const w = frame.wave64[(i * 8 + bit) % frame.wave64.length];
        if (w > 0) b |= 1 << (7 - bit);
      }
      bytes.push(b);
    }
  } else {
    for (let i = 0; i < 16; i += 1) {
      const v = frame.patches64[i % frame.patches64.length];
      const r5 = Math.round(v * 31) & 0x1f;
      const g6 = Math.round((0.2 + v * 0.8) * 63) & 0x3f;
      const b5 = Math.round((0.35 + v * 0.65) * 31) & 0x1f;
      const rgb565 = (r5 << 11) | (g6 << 5) | b5;
      bytes.push((rgb565 >> 8) & 0xff, rgb565 & 0xff);
    }
  }
  const rows: string[] = [];
  for (let off = 0; off < bytes.length; off += 8) {
    const addr = off.toString(16).toUpperCase().padStart(4, '0');
    const hex = bytes
      .slice(off, off + 8)
      .map((n) => n.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    rows.push(`${addr}: ${hex}`);
  }
  return rows;
}

export function buildFlashPackageFiles(
  config: Esp32BoardConfig,
  lispSource: string,
  asmSource: string,
  uiSpec: UiHwaSpec,
  liveSummary?: LiveLogicSummary,
  qtLayoutCpp?: string,
  opts?: {
    datastoreHeaderCpp?: string;
    datastoreDatasetJson?: string;
    handlersHeaderCpp?: string;
    freenoveHeaderCpp?: string;
    traceManifestJson?: string;
    cqnlNativeHeaderCpp?: string;
    cqnlNativeLisp?: string;
    napkinSvg?: string;
    bomMd?: string;
    assemblyGuideMd?: string;
    deploymentGuideMd?: string;
    epocHeaderCpp?: string;
    epocManifestJson?: string;
    planetSpecMd?: string;
    libraryFiles?: FlashProjectFile[];
    activeWidgets?: ReadonlyArray<QtCanvasWidget>;
  }
): FlashProjectFile[] {
  const base = generateEsp32Bundle(config);
  const meta = getEsp32Profile(config.profile);

  const summary =
    liveSummary ??
    buildLiveLogicSummary({
      mode: 'lisp',
      lispSource,
      asmSource,
      output: [],
      cycles: 0,
      heapCells: 0,
      errors: [],
      fallbackName: uiSpec.name,
    });

  // Live-wire student ASM instructions, widget metadata & VM output directly into src/main.cpp
  const previewAsmLines = summary.asmLines.slice(0, 64);
  const asmArrayLiteral = previewAsmLines.length
    ? previewAsmLines.map((line) => `  "${escapeCppString(line)}",`).join('\n')
    : '  "HALT",';
  const liveOutputStr = escapeCppString(summary.output.join(' | ') || '(none)');
  const liveAppName = escapeCppString(summary.appName);

  const liveMainCppHeader = `// LIVE-WIRED CQNL APP METADATA (auto-updated from IDE ${summary.mode.toUpperCase()} editor)
#include "cqnl_native.h"
#include "datastore_6nf.h"
#include "freenove_kit.h"
#include "http_fb0_server.h"
#include "qt_handlers.h"
#include "qt_mocless_all.h"
#include "qt_ui_layout.h"
#define CQNL_APP_NAME        "${liveAppName}"
#define CQNL_APP_SOURCE_MODE "${summary.mode}"
#define CQNL_APP_CHECKSUM    ${summary.checksumHex}u
#define CQNL_APP_ASM_OPS     ${summary.asmLines.length}
#define CQNL_APP_HEAP_CELLS  ${summary.heapCells}
#define CQNL_APP_VM_CYCLES   ${summary.cycles}
#define CQNL_APP_WIDGET_CNT  ${summary.widgetCount}
#define CQNL_APP_VM_OUTPUT   "${liveOutputStr}"

// Compiled register-machine program (first ${previewAsmLines.length} of ${summary.asmLines.length} ops)
static const char* CQNL_APP_ASM[] = {
${asmArrayLiteral}
};

`;

  const liveMainCpp = base.mainCpp
    .replace(
      'void setup() {',
      `${liveMainCppHeader}void setup() {`
    )
    .replace(
      '  cqnl_print_damp_oracle();',
      `  Serial.printf("APP=%s OPS=%d CYCLES=%d HEAP=%d CRC=%08X\\n",
                CQNL_APP_NAME, CQNL_APP_ASM_OPS, CQNL_APP_VM_CYCLES, CQNL_APP_HEAP_CELLS, CQNL_APP_CHECKSUM);
  Serial.printf("VM_OUT=%s\\n", CQNL_APP_VM_OUTPUT);
  cqnl_native_init();
  cqnl_dispatch_boot_handlers();
  cqnl_http_fb0_begin();
  cqnl_6nf_register_http();
  cqnl_print_damp_oracle();`
    )
    .replace(
      'void loop() {',
      `void loop() {\n  cqnl_dispatch_tick_handlers(millis());\n  cqnl_http_fb0_tick();`
    );

  const httpHeader = buildHttpFb0ServerHeader(config, summary, 'ap');
  const layoutHeader =
    qtLayoutCpp ??
    `// Default zero-moc Qt<T> layout header (edit in WYSIWYG tab to regenerate)
#pragma once
static constexpr int CQNL_UI_COUNT = ${summary.widgetCount};
`;

  // Extract qtClass names from qtLayoutCpp if available for accurate header summary
  const detectedClasses = Array.from(
    (layoutHeader.matchAll(/"(Q[A-Z][A-Za-z0-9]+)"/g))
  ).map((m) => m[1]);
  const moclessHeader = generateMoclessHeader(summary.appName, detectedClasses);
  const defaultDisk = createDiskFromDataset('empty');
  const datastoreHeader = opts?.datastoreHeaderCpp ?? generate6nfHeader(defaultDisk, summary.appName);
  const datastoreJson = opts?.datastoreDatasetJson ?? export6nfJson(defaultDisk);
  const handlersHeader =
    opts?.handlersHeaderCpp ??
    `// Default Qt<T> handler dispatch table (edit in Handlers & FSM tab)
#pragma once
#include <cstdint>
static constexpr uint16_t CQNL_HANDLER_COUNT = 0u;
`;
  const freenoveHeader = opts?.freenoveHeaderCpp ?? generateFreenoveHeader();
  const cqnlNativeHeader =
    opts?.cqnlNativeHeaderCpp ?? generateCqnlNativeHeader(summary.appName, [], config);
  const cqnlNativeLisp =
    opts?.cqnlNativeLisp ?? generateCqnlNativeLispBindings(summary.appName, []);
  const traceManifestJson =
    opts?.traceManifestJson ??
    JSON.stringify(
      {
        schema: 'cqnl-trace-5d-v1',
        app_name: summary.appName,
        app_crc32: summary.checksumHex,
        note: 'Generated without full tensor graph input.',
      },
      null,
      2
    );

  const pioAuto = computePlatformioDepsAndFlags(opts?.activeWidgets ?? [], config);
  const autoFlagsBlock = pioAuto.buildFlags.length
    ? `\n  ${pioAuto.buildFlags.join('\n  ')}`
    : '';
  const autoLibDepsBlock = pioAuto.libDeps.length
    ? `\nlib_deps =\n  ${pioAuto.libDeps.join('\n  ')}`
    : '';

  const livePlatformioIni = `${base.platformioIni}
  ; Live-synced IDE build flags (CRC ${summary.checksumHex})
  -DCQNL_APP_ASM_OPS=${summary.asmLines.length}
  -DCQNL_APP_WIDGET_CNT=${summary.widgetCount}
  -DCQNL_APP_CHECKSUM=${summary.checksumHex}u
  -DCQNL_HAS_SPI_DISPLAY=${meta.hasScreen ? 1 : 0}${autoFlagsBlock}${autoLibDepsBlock}`;

  const cmakeLists = `cmake_minimum_required(VERSION 3.16.0)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(cqnl_esp32s3_${summary.safeIdent})
# Live App: ${summary.appName} | Mode: ${summary.mode.toUpperCase()} | Ops: ${summary.asmLines.length} | CRC: ${summary.checksumHex}
# Magic: ${hex32(MAGIC_4DOS)} | HQ6T: ${hex32(MAGIC_HQ6T)} | BAN3: ${hex32(BAN3)}`;

  const targetChip = getEsp32Chip(config.chip);
  const targetMod = getEsp32BoardModule(config.boardModule);
  const effFlashMb = getEffectiveFlashMb(config);
  const effPsramMb = getEffectivePsramMb(config);
  const effMemType = getBoardMemoryType(config);
  const effVddMv = getEffectiveVddSpiMv(config);

  const partitionsCsv =
    effFlashMb >= 32
      ? `# ${targetMod ? targetMod.label : targetChip.label} CQNL 1.0 Partition Table (32MB Flash)
# Name,   Type, SubType, Offset,   Size,     Flags
nvs,      data, nvs,     0x9000,   0x5000,
otadata,  data, ota,     0xe000,   0x2000,
app0,     app,  ota_0,   0x10000,  0x600000,
app1,     app,  ota_1,   0x610000, 0x600000,
spiffs,   data, spiffs,  0xC10000, 0x13E0000,`
      : effFlashMb >= 16
        ? `# ${targetMod ? targetMod.label : targetChip.label} CQNL 1.0 Partition Table (16MB Flash)
# Name,   Type, SubType, Offset,   Size,     Flags
nvs,      data, nvs,     0x9000,   0x5000,
otadata,  data, ota,     0xe000,   0x2000,
app0,     app,  ota_0,   0x10000,  0x300000,
app1,     app,  ota_1,   0x310000, 0x300000,
spiffs,   data, spiffs,  0x610000, 0x9E0000,`
        : `# ${targetChip.label} CQNL 1.0 Partition Table (4MB+ Flash)
# Name,   Type, SubType, Offset,  Size,    Flags
nvs,      data, nvs,     0x9000,  0x5000,
otadata,  data, ota,     0xe000,  0x2000,
app0,     app,  ota_0,   0x10000, 0x1E0000,
spiffs,   data, spiffs,  0x1F0000,0x100000,`;

  const readme = `# CQNL 1.0 ${targetMod ? targetMod.label : targetChip.label} Flash Package — ${summary.appName}

Target Silicon: ${targetChip.label}${targetMod ? ` · Module: ${targetMod.label}` : ''}
Memory & Rail: ${effFlashMb} MB Flash · ${effPsramMb > 0 ? `${effPsramMb} MB PSRAM (${effMemType})` : 'Internal SRAM only'} · VDD_SPI ${(effVddMv / 1000).toFixed(1)}V${isFullQtUnlocked(config) ? ' · Full Qt<T> UNLOCKED' : ''}
Target Display: ${meta.label} (${meta.driver})
Source Mode: ${summary.mode.toUpperCase()} (${summary.asmLines.length} ops · ${summary.cycles} cycles · ${summary.heapCells} heap cells)
Live Output: ${summary.output.join(' · ') || '(none)'}
Sync Checksum: ${summary.checksumHex}
PSRAM Mode: ${effPsramMb > 0 ? `${effPsramMb} MB PSRAM (${effMemType})` : 'Internal SRAM only'}
Strip DMA: ${config.stripDma ? 'Enabled (16-row DMA buffer)' : 'Disabled (full framebuffer)'}

## Flash with PlatformIO
\`\`\`bash
pio run -t upload
pio device monitor -b ${config.serialBaud}
\`\`\`

## HTTP /dev/fb0 Canvas Stream
Connect to WiFi AP \`CQNL-ESP32S3\` (password \`4dos-cqnl\`) and open \`http://192.168.4.1/\` to view the exact device framebuffer live in any browser.

## Included Files
- \`src/main.cpp\` — ESP32-S3 firmware with embedded ASM program, native init, HTTP server & 6NF disk hooks
- \`src/cqnl_native.h\` — Header-only CQNL 1.0 Native Hardware Library (sensors, displays, actuators, safe GPIO)
- \`src/http_fb0_server.h\` — Built-in HTTP server serving \`/\`, \`/fb0.bin\`, \`/fb1.bin\`, \`/fb0.json\`, \`/fb1.json\`, \`/handlers.json\`, \`/state.json\`, \`/event\`, \`/rebind\`, \`/status\`
- \`src/datastore_6nf.h\` — 6NF temporal datastore complementing HTTP with \`/db/*\` endpoints on SPIFFS
- \`src/freenove_kit.h\` — ESP32-S3 Sensor & Actuator Lab Kit safe GPIO & sensor pin map
- \`src/qt_handlers.h\` — Executable Qt<T> Lisp handler runtime (per-handler ASM ops, 6NF DB writes, UI updates, FSM dispatcher)
- \`src/qt_mocless_all.h\` — Header-only cross-platform mocless Qt<T> C++17 toolkit (56 elements, hwa dispatch)
- \`src/qt_ui_layout.h\` — Zero-moc Qt<T> WYSIWYG layout coordinates
- \`data/dataset.6nf.json\` — Pre-generated 6NF dataset ready for \`pio run -t uploadfs\`
- \`platformio.ini\` — Board, pin, and live CRC build flags
- \`CMakeLists.txt\` — ESP-IDF project stub (${summary.safeIdent})
- \`partitions.csv\` — Safe flash partition table (includes 1MB \`spiffs\` @ \`0x1F0000\`)
- \`logic/app.lisp\` — Homoiconic UI/logic source
- \`logic/cqnl_native.lisp\` — Runnable Lisp FFI bindings for CQNL native hardware drivers
- \`logic/app.asm\` — Compiled register-machine assembly (${summary.asmLines.length} ops)
- \`docs/wiring.txt\` — Verified ${getEsp32Chip(config.chip).label} ↔ Display pinout table
- \`docs/trace_5d_manifest.json\` — 5D code-path datum & factum provenance manifest${opts?.bomMd ? '\n- `docs/BOM.md` — Bill of Materials (MCU, display, sensors, passives, GPIO map & est. cost)' : ''}${opts?.assemblyGuideMd ? '\n- `docs/HARDWARE_ASSEMBLY.md` — Step-by-step hardware assembly, wiring & safety checklist' : ''}${opts?.deploymentGuideMd ? '\n- `docs/DEPLOYMENT_GUIDE.md` — PlatformIO build, USB flash, HTTP/serial & troubleshooting guide' : ''}${opts?.epocHeaderCpp ? '\n- `src/epoc_planet.h` — EPOC (EBBE Planet On a Chip) 44:16:4 bus & concurrent `ebbe_specialist` runtime' : ''}${opts?.epocManifestJson ? '\n- `docs/epoc_planet_manifest.json` — EPOC concurrent entry-point & quorum manifest' : ''}${opts?.planetSpecMd ? '\n- `docs/PLANET_SPEC.md` — Live EPOC planet scope, capabilities & bound thread specification' : ''}${opts?.napkinSvg ? '\n- `docs/napkin_sketch.svg` — Original napkin sketch blueprint SVG' : ''}${opts?.libraryFiles?.length ? `\n- \`lib/ESP32_CQNL_QT/*\` — Freestanding zero-moc HWA := (. HWA HWA[]) & ESP32* library (${opts.libraryFiles.length} files)` : ''}
`;

  const files: FlashProjectFile[] = [
    { path: 'src/main.cpp', content: liveMainCpp },
    { path: 'src/cqnl_native.h', content: cqnlNativeHeader },
    { path: 'src/http_fb0_server.h', content: httpHeader },
    { path: 'src/datastore_6nf.h', content: datastoreHeader },
    { path: 'src/freenove_kit.h', content: freenoveHeader },
    { path: 'src/qt_handlers.h', content: handlersHeader },
    { path: 'src/qt_mocless_all.h', content: moclessHeader },
    { path: 'src/qt_ui_layout.h', content: layoutHeader },
    { path: 'data/dataset.6nf.json', content: datastoreJson },
    { path: 'platformio.ini', content: livePlatformioIni },
    { path: 'CMakeLists.txt', content: cmakeLists },
    { path: 'partitions.csv', content: partitionsCsv },
    { path: 'logic/app.lisp', content: lispSource },
    { path: 'logic/cqnl_native.lisp', content: cqnlNativeLisp },
    { path: 'logic/app.asm', content: asmSource },
    { path: 'docs/wiring.txt', content: base.wiringTable },
    { path: 'docs/trace_5d_manifest.json', content: traceManifestJson },
  ];
  if (opts?.epocHeaderCpp) {
    files.push({ path: 'src/epoc_planet.h', content: opts.epocHeaderCpp });
  }
  if (opts?.epocManifestJson) {
    files.push({ path: 'docs/epoc_planet_manifest.json', content: opts.epocManifestJson });
  }
  if (opts?.planetSpecMd) {
    files.push({ path: 'docs/PLANET_SPEC.md', content: opts.planetSpecMd });
  }
  if (opts?.bomMd) {
    files.push({ path: 'docs/BOM.md', content: opts.bomMd });
  }
  if (opts?.assemblyGuideMd) {
    files.push({ path: 'docs/HARDWARE_ASSEMBLY.md', content: opts.assemblyGuideMd });
  }
  if (opts?.deploymentGuideMd) {
    files.push({ path: 'docs/DEPLOYMENT_GUIDE.md', content: opts.deploymentGuideMd });
  }
  if (opts?.napkinSvg) {
    files.push({ path: 'docs/napkin_sketch.svg', content: opts.napkinSvg });
  }
  if (opts?.libraryFiles?.length) {
    for (const lf of opts.libraryFiles) {
      files.push({ path: `lib/ESP32_CQNL_QT/${lf.path}`, content: lf.content });
    }
  }
  files.push({ path: 'README.md', content: readme });
  return files;
}

// ---------------------------------------------------------------------------
// Zero-dependency pure-TS PKZIP (STORE / method 0) archive builder
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildStoreZip(files: FlashProjectFile[]): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.path);
    const dataBytes = enc.encode(file.content);
    const crc = crc32(dataBytes);

    // Local file header (30 + nameLen)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); // local header signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0, true); // flags
    lv.setUint16(8, 0, true); // method: STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5521, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    // Central directory header (46 + nameLen)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5521, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}
