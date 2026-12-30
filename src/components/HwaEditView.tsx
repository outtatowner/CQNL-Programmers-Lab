import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  Copy,
  Download,
  HardDrive,
  LayoutGrid,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  Workflow,
  Zap,
} from 'lucide-react';
import { hex16, hex32, type EmitTargetLang } from '../engine/cqnl';
import {
  LAYER_N_KEYS,
  LAYER_N_LABELS,
  Q16_BAN3,
  Q16_TWO_PI,
  createInitialWildcardCycle,
  kleeneLabel,
  presentSelfAsHwa,
  stepWildcardCycle,
  type KleeneAtom,
  type ManifoldDim,
  type SelfContainer,
  type WildcardCycleState,
} from '../engine/manifold';
import {
  QUADBIT_PRESETS,
  computeHwaCascade,
  emitQuadbitLispSeed,
  parseQuadbitHex,
  toggleQuadbitBit,
  type HwaEditDim,
  type QuadbitState,
} from '../engine/hwa_edit';
import {
  ESP32_PROFILES,
  getEsp32Profile,
  type Esp32BoardConfig,
  type Esp32DisplayProfile,
} from '../engine/esp32s3';
import { checkNetworkRadioCompat, parsePinList, validateWidgetPins } from '../engine/cqnl_native';
import type { Datastore6nfDiskState, Datastore6nfValueType } from '../engine/datastore_6nf';
import type { QtLispHandler } from '../engine/lisp_handlers';
import {
  VIRTUAL_VERB_LABELS,
  getVirtualProfileForWidget,
  type VirtualInteractionVerb,
} from '../engine/sensor_handlers';
import {
  clampWidgetToScreen,
  getCatalogItem,
  type QtCanvasWidget,
  type QtElementClass,
} from '../engine/qt_wysiwyg';
import { nextUniqueWidgetId } from '../engine/qt_fb1';
import { CodeHighlight } from './CodeHighlight';

export interface HwaEditViewProps {
  theme: 'light' | 'dark';
  appName: string;
  ideaPrompt: string;
  config: Esp32BoardConfig;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  lispCode: string;
  asmLines: string[];
  cycles: number;
  heapCells: number;
  vmOutput: string[];
  disk: Datastore6nfDiskState;
  fsmStateId: string;
  checksumHex: string;
  onChangeAppName: (next: string) => void;
  onChangeIdeaPrompt: (next: string) => void;
  onChangeProfile: (profile: Esp32DisplayProfile) => void;
  onChangeConfig: (updater: (prev: Esp32BoardConfig) => Esp32BoardConfig) => void;
  onChangeWidgets: (next: QtCanvasWidget[]) => void;
  onChangeLispCode: (next: string) => void;
  onAddHardwarePart: (partId: string, stayInHwa?: boolean) => void;
  onGenerateVirtualHandlers: () => void;
  onSimulateVirtualStep: (widgetId: string, verb?: VirtualInteractionVerb) => string | null;
  onPutAtom: (input: {
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType: Datastore6nfValueType;
  }) => void;
  onRetractAtom: (atomId: number) => void;
  onQuickSeedTemplate: (templateId: 'thermostat' | 'calculator' | 'sensor_hud') => void;
  onResetEmptyApp: () => void;
  onOpenTab: (tab: 'tensor' | 'idea' | 'wysiwyg' | 'handlers' | 'logic' | 'debug' | 'trace' | 'datastore' | 'package') => void;
  onDownloadFlashZip: () => void;
}

const CUBE_VERTS: ReadonlyArray<[number, number, number]> = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const CUBE_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];
const TESS_VERTS: ReadonlyArray<[number, number, number, number]> = Array.from(
  { length: 16 },
  (_, i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]
);
const TESS_EDGES: ReadonlyArray<[number, number]> = (() => {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < 16; i += 1) {
    for (let b = 0; b < 4; b += 1) {
      const j = i | (1 << b);
      if (j !== i) out.push([i, j]);
    }
  }
  return out;
})();

const QUICK_HW_PARTS: ReadonlyArray<{ id: string; label: string; kind?: 'net' | 'hw' }> = [
  { id: 'thermistor_ntc', label: 'NTC' },
  { id: 'ultrasonic_hcsr04', label: 'HC-SR04' },
  { id: 'potentiometer', label: 'Pot' },
  { id: 'rgb_led', label: 'RGB' },
  { id: 'servo_sg90', label: 'Servo' },
  { id: 'ssd1306_128', label: 'OLED' },
  { id: 'gc9a01_240', label: 'GC9A01Ø' },
  { id: 'active_buzzer', label: 'Buzzer' },
  { id: 'wifi_client', label: 'WiFi', kind: 'net' },
  { id: 'http_client', label: 'HTTP', kind: 'net' },
  { id: 'ws_client', label: 'WS', kind: 'net' },
  { id: 'mqtt_client', label: 'MQTT', kind: 'net' },
  { id: 'ble_gatt', label: 'BLE', kind: 'net' },
  { id: 'mesh_peer', label: 'Mesh', kind: 'net' },
];

const QUICK_UI_CLASSES: ReadonlyArray<{ cls: QtElementClass; label: string }> = [
  { cls: 'QLabel', label: 'Lbl' },
  { cls: 'QLCDNumber', label: 'LCD' },
  { cls: 'QDial', label: 'Dial' },
  { cls: 'QPushButton', label: 'Btn' },
];

function atomColor(atom: KleeneAtom, alpha = 1): string {
  if (atom === 0) return `rgba(100, 150, 210, ${alpha})`;
  if (atom === 1) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(167, 139, 250, ${alpha})`;
}

/**
 * Pure-vector renderer embodying the SelfLandingView 5D -> 4D -> 3D -> 2D -> 1D
 * display principles, extended with the 6th terminal `quadbit || ()` canvas.
 */
function renderHwaProjection(
  canvas: HTMLCanvasElement,
  container: SelfContainer,
  dim: HwaEditDim,
  quadbit: QuadbitState,
  timeSec: number,
  compact: boolean,
  cycleDepth: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.width / dpr;
  const h = canvas.height / dpr;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);

  ctx.save();
  ctx.scale(dpr, dpr);

  // Obsidian manifold field matching SelfLandingView
  ctx.fillStyle = '#05070E';
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.62);
  glow.addColorStop(0, dim === 'quadbit' && quadbit.isUnitEmpty ? 'rgba(167, 139, 250, 0.16)' : 'rgba(14, 116, 144, 0.18)');
  glow.addColorStop(1, 'rgba(5, 7, 14, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  if (dim === '5d') {
    const maxR = minDim * 0.43;
    const rot = timeSec * 0.14;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    [0.28, 0.54, 0.78, 1.0].forEach((s, idx) => {
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(56,189,248,0.18)' : 'rgba(167,139,250,0.14)';
      ctx.lineWidth = idx === 3 ? 1 : 0.75;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * s, 0, Math.PI * 2);
      ctx.stroke();
    });

    const pentPts = Array.from({ length: 5 }, (_, k) => {
      const a = (k / 5) * Math.PI * 2 - Math.PI * 0.5 + rot;
      return { x: cx + Math.cos(a) * maxR, y: cy + Math.sin(a) * maxR };
    });
    ctx.strokeStyle = 'rgba(125,211,252,0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let k = 0; k < 5; k += 1) {
      const p0 = pentPts[k];
      const p1 = pentPts[(k + 1) % 5];
      const p2 = pentPts[(k + 2) % 5];
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();

    let maxE = 1;
    for (const s of container.slots) {
      const e = Math.hypot(s.d5PenroseX, s.d5PenroseY);
      if (e > maxE) maxE = e;
    }
    const scale = (maxR * 0.92) / maxE;
    const step = compact ? 2 : 1;
    for (let i = 0; i < container.slots.length; i += step) {
      const s = container.slots[i];
      const x = cx + (s.d5PenroseX * cosR - s.d5PenroseY * sinR) * scale;
      const y = cy + (s.d5PenroseX * sinR + s.d5PenroseY * cosR) * scale;
      ctx.fillStyle = atomColor(s.d1.atom, compact ? 0.8 : 0.86);
      ctx.beginPath();
      ctx.arc(x, y, compact ? 1.5 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dim === '4d') {
    const aXW = timeSec * 0.4;
    const aYZ = timeSec * 0.27;
    const cXW = Math.cos(aXW), sXW = Math.sin(aXW);
    const cYZ = Math.cos(aYZ), sYZ = Math.sin(aYZ);
    const project4 = (x0: number, y0: number, z0: number, w0: number) => {
      const x1 = x0 * cXW - w0 * sXW;
      const w1 = x0 * sXW + w0 * cXW;
      const y1 = y0 * cYZ - z0 * sYZ;
      const z1 = y0 * sYZ + z0 * cYZ;
      const p4 = 2.5 / (2.5 - w1);
      const p3 = 3.1 / (3.1 - z1 * p4 * 0.42);
      const sc = minDim * 0.24;
      return { x: cx + x1 * p4 * p3 * sc, y: cy + y1 * p4 * p3 * sc, d: (w1 + 1.4) / 2.8 };
    };
    const tv = TESS_VERTS.map((v) => project4(v[0], v[1], v[2], v[3]));
    for (const [i, j] of TESS_EDGES) {
      const a = 0.22 + Math.max(0, Math.min(1, (tv[i].d + tv[j].d) * 0.5)) * 0.45;
      ctx.strokeStyle = (i ^ j) === 8 ? `rgba(167,139,250,${a.toFixed(2)})` : `rgba(56,189,248,${a.toFixed(2)})`;
      ctx.lineWidth = (i ^ j) === 8 ? 1.1 : 0.8;
      ctx.beginPath();
      ctx.moveTo(tv[i].x, tv[i].y);
      ctx.lineTo(tv[j].x, tv[j].y);
      ctx.stroke();
    }
    const step = compact ? 3 : 1;
    for (let i = 0; i < container.slots.length; i += step) {
      const s = container.slots[i];
      const p = project4(s.d4.x * 1.15, s.d4.y * 1.15, s.d4.z * 1.15, s.d4.w * 1.15);
      ctx.fillStyle = atomColor(s.d1.atom, Math.max(0.35, Math.min(0.95, p.d)));
      ctx.beginPath();
      ctx.arc(p.x, p.y, compact ? 1.3 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dim === '3d') {
    const yaw = timeSec * 0.34;
    const pitch = 0.45 + Math.sin(timeSec * 0.22) * 0.18;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const p3 = (x0: number, y0: number, z0: number) => {
      const x1 = x0 * cyw - z0 * syw;
      const z1 = x0 * syw + z0 * cyw;
      const y2 = y0 * cp - z1 * sp;
      const z2 = y0 * sp + z1 * cp;
      const ps = 3.0 / (3.0 - z2);
      const sc = minDim * 0.27;
      return { x: cx + x1 * ps * sc, y: cy + y2 * ps * sc, d: (z2 + 1.5) / 3 };
    };
    const cv = CUBE_VERTS.map((v) => p3(v[0], v[1], v[2]));
    ctx.strokeStyle = 'rgba(125,211,252,0.34)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (const [i, j] of CUBE_EDGES) {
      ctx.moveTo(cv[i].x, cv[i].y);
      ctx.lineTo(cv[j].x, cv[j].y);
    }
    ctx.stroke();

    const order = container.morton3dOrder;
    const stride = compact ? 3 : 1;
    ctx.strokeStyle = 'rgba(56,189,248,0.28)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let k = 0; k < order.length; k += stride) {
      const s = container.slots[order[k]];
      const pt = p3((s.d3.x / 1023) * 1.8 - 0.9, (s.d3.y / 1023) * 1.8 - 0.9, (s.d3.z / 1023) * 1.8 - 0.9);
      if (k === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();

    for (let k = 0; k < order.length; k += stride) {
      const s = container.slots[order[k]];
      const pt = p3((s.d3.x / 1023) * 1.8 - 0.9, (s.d3.y / 1023) * 1.8 - 0.9, (s.d3.z / 1023) * 1.8 - 0.9);
      ctx.fillStyle = atomColor(s.d1.atom, 0.85);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, compact ? 1.3 : 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dim === '2d') {
    const size = Math.min(w * 0.84, h * 0.82);
    const left = cx - size * 0.5;
    const top = cy - size * 0.5;
    const divs = compact ? 4 : 16;
    for (let g = 0; g <= divs; g += 1) {
      const pos = (g / divs) * size;
      ctx.strokeStyle = g % 4 === 0 || compact ? 'rgba(56,189,248,0.22)' : 'rgba(148,163,184,0.08)';
      ctx.lineWidth = g % 4 === 0 ? 0.85 : 0.5;
      ctx.beginPath();
      ctx.moveTo(left + pos, top);
      ctx.lineTo(left + pos, top + size);
      ctx.moveTo(left, top + pos);
      ctx.lineTo(left + size, top + pos);
      ctx.stroke();
    }
    const order = container.morton2dOrder;
    const sweep = Math.floor(timeSec * 34) % order.length;
    const stride = compact ? 2 : 1;
    ctx.strokeStyle = 'rgba(56,189,248,0.3)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let k = 0; k < order.length; k += stride) {
      const s = container.slots[order[k]];
      const x = left + s.d2.x * size;
      const y = top + s.d2.y * size;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(167,139,250,0.85)';
    ctx.lineWidth = compact ? 1.3 : 1.8;
    ctx.beginPath();
    for (let off = 0; off < 18; off += 1) {
      const s = container.slots[order[(sweep + off) % order.length]];
      const x = left + s.d2.x * size;
      const y = top + s.d2.y * size;
      if (off === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (dim === '1d') {
    const padX = compact ? 10 : 28;
    const spanW = w - padX * 2;
    const axisY = h * 0.52;
    const ampH = h * (compact ? 0.28 : 0.24);
    ctx.strokeStyle = 'rgba(148,163,184,0.3)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(padX, axisY);
    ctx.lineTo(padX + spanW, axisY);
    ctx.stroke();

    for (let b = 0; b < LAYER_N_KEYS.length; b += 1) {
      const tx = padX + (LAYER_N_KEYS[b] / Q16_TWO_PI) * spanW;
      ctx.strokeStyle = 'rgba(56,189,248,0.22)';
      ctx.beginPath();
      ctx.moveTo(tx, axisY - ampH);
      ctx.lineTo(tx, axisY + ampH * 0.65);
      ctx.stroke();
      if (!compact) {
        ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = 'rgba(186,230,253,0.9)';
        ctx.textAlign = 'center';
        ctx.fillText(LAYER_N_LABELS[b], tx, axisY + ampH * 0.98);
      }
    }

    ctx.strokeStyle = 'rgba(56,189,248,0.92)';
    ctx.lineWidth = compact ? 1.4 : 1.9;
    ctx.beginPath();
    for (let i = 0; i < container.slots.length; i += 2) {
      const s = container.slots[i];
      const x = padX + (s.d1.keyQ16 / Q16_TWO_PI) * spanW;
      const y = axisY - (s.d1.hQ16 / Q16_BAN3) * ampH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const barTop = compact ? h - 14 : axisY + ampH * 1.28;
    const barH = compact ? 9 : 14;
    const cellW = spanW / 64;
    for (let i = 0; i < 64; i += 1) {
      const s = container.slots[i * 4];
      ctx.fillStyle = atomColor(s.d1.atom, 0.85);
      ctx.fillRect(padX + i * cellW, barTop, Math.max(1, cellW - 0.5), barH);
    }
  } else {
    // 6th terminal fold: quadbit || ()
    const ringR = minDim * 0.36;
    ctx.strokeStyle = quadbit.ban3Clamped ? 'rgba(56,189,248,0.34)' : 'rgba(251,191,36,0.38)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (quadbit.isUnitEmpty) {
      const pulse = 1 + Math.sin(timeSec * 2.2) * 0.06;
      ctx.strokeStyle = 'rgba(167,139,250,0.92)';
      ctx.lineWidth = compact ? 2 : 3;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR * 0.55 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#E9D5FF';
      ctx.font = `700 ${compact ? 18 : 34}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('()', cx, cy + 1);
    } else {
      const cellW = Math.min(w * 0.16, compact ? 28 : 54);
      const cellH = Math.min(h * 0.42, compact ? 30 : 62);
      const gap = compact ? 5 : 10;
      const totalW = cellW * 4 + gap * 3;
      const startX = cx - totalW * 0.5;
      const startY = cy - cellH * 0.5;
      for (let i = 0; i < 4; i += 1) {
        const bit = quadbit.bits[i];
        const bx = startX + i * (cellW + gap);
        ctx.fillStyle = bit ? 'rgba(56,189,248,0.28)' : 'rgba(15,23,42,0.9)';
        ctx.strokeStyle = bit ? '#38BDF8' : 'rgba(100,116,139,0.55)';
        ctx.lineWidth = bit ? 1.8 : 1;
        ctx.beginPath();
        ctx.roundRect(bx, startY, cellW, cellH, compact ? 4 : 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = bit ? '#E0F2FE' : '#64748B';
        ctx.font = `700 ${compact ? 13 : 24}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(bit), bx + cellW * 0.5, startY + cellH * 0.5);
      }
      ctx.fillStyle = 'rgba(186,230,253,0.9)';
      ctx.font = `600 ${compact ? 9 : 12}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`${quadbit.hexLabel} · K:${kleeneLabel(quadbit.kleene)}`, cx, startY + cellH + (compact ? 10 : 18));
    }
  }

  if (cycleDepth > 0 && !compact) {
    ctx.fillStyle = 'rgba(186,230,253,0.85)';
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`*→self→* #${cycleDepth}`, w - 10, 16);
  }

  ctx.restore();
}

function ManifoldMiniCanvas({
  container,
  dim,
  quadbit,
  cycleDepth,
  compact,
  heightClass,
}: {
  container: SelfContainer;
  dim: HwaEditDim;
  quadbit: QuadbitState;
  cycleDepth: number;
  compact: boolean;
  heightClass: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef({ container, dim, quadbit, cycleDepth, compact });
  liveRef.current = { container, dim, quadbit, cycleDepth, compact };

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (now - last >= 50) {
        last = now;
        const { container: c, dim: d, quadbit: q, cycleDepth: cd, compact: cp } = liveRef.current;
        renderHwaProjection(canvas, c, d, q, now * 0.001, cp, cd);
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className={`block w-full ${heightClass}`} />;
}

export function HwaEditView({
  appName,
  ideaPrompt,
  config,
  widgets,
  handlers,
  lispCode,
  asmLines,
  cycles,
  heapCells,
  vmOutput,
  disk,
  fsmStateId,
  checksumHex,
  onChangeAppName,
  onChangeIdeaPrompt,
  onChangeProfile,
  onChangeConfig,
  onChangeWidgets,
  onChangeLispCode,
  onAddHardwarePart,
  onGenerateVirtualHandlers,
  onSimulateVirtualStep,
  onPutAtom,
  onRetractAtom,
  onQuickSeedTemplate,
  onResetEmptyApp,
  onOpenTab,
  onDownloadFlashZip,
}: HwaEditViewProps) {
  const [viewMode, setViewMode] = useState<'all' | HwaEditDim>('all');
  const [quadbitNibble, setQuadbitNibble] = useState<number>(0);
  const [isUnitEmpty, setIsUnitEmpty] = useState<boolean>(true);
  const [ban3Clamped, setBan3Clamped] = useState<boolean>(true);
  const [hexDraft, setHexDraft] = useState<string>('()');
  const [cycle, setCycle] = useState<WildcardCycleState>(() =>
    createInitialWildcardCycle(
      computeHwaCascade({
        appName,
        ideaPrompt,
        config,
        widgets,
        handlers,
        lispCode,
        asmLines,
        cycles,
        heapCells,
        vmOutput,
        disk,
        fsmStateId,
        checksumHex,
        quadbitNibble: 0,
        isUnitEmpty: true,
        ban3Clamped: true,
        cycleDepth: 0,
      }).container
    )
  );
  const [hwaLang, setHwaLang] = useState<EmitTargetLang>('cpp');
  const [copied, setCopied] = useState(false);

  // Quick 6NF atom entry form
  const [atomEntity, setAtomEntity] = useState('sensor.ntc_1');
  const [atomAttr, setAtomAttr] = useState('temp_c');
  const [atomValue, setAtomValue] = useState('23.5');

  const model = useMemo(
    () =>
      computeHwaCascade({
        appName,
        ideaPrompt,
        config,
        widgets,
        handlers,
        lispCode,
        asmLines,
        cycles,
        heapCells,
        vmOutput,
        disk,
        fsmStateId,
        checksumHex,
        quadbitNibble,
        isUnitEmpty,
        ban3Clamped,
        cycleDepth: cycle.depth,
      }),
    [
      appName,
      ideaPrompt,
      config,
      widgets,
      handlers,
      lispCode,
      asmLines,
      cycles,
      heapCells,
      vmOutput,
      disk,
      fsmStateId,
      checksumHex,
      quadbitNibble,
      isUnitEmpty,
      ban3Clamped,
      cycle.depth,
    ]
  );

  const meta = getEsp32Profile(config.profile);
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;

  const focusedDimForHwa: ManifoldDim =
    viewMode === 'all' || viewMode === 'quadbit' ? '1d' : viewMode;
  const emittedSource = useMemo(() => {
    if (viewMode === 'quadbit') {
      if (hwaLang === 'lisp') return emitQuadbitLispSeed(model.quadbit, appName);
      if (hwaLang === 'cpp') {
        return `// quadbit || () atomic binding — ${appName}\n#pragma once\n#include <cstdint>\n\nconstexpr uint8_t  CQNL_QUADBIT_VAL   = 0x${model.quadbit.nibble.toString(16).toUpperCase()}u;\nconstexpr bool     CQNL_UNIT_EMPTY    = ${model.quadbit.isUnitEmpty ? 'true' : 'false'};\nconstexpr bool     CQNL_BAN3_CLAMPED  = ${model.quadbit.ban3Clamped ? 'true' : 'false'};\nconstexpr int32_t  CQNL_QUADBIT_Q16   = ${model.quadbit.q16Value}; // ${hex32(model.quadbit.q16Value)}\nconstexpr uint8_t  CQNL_KLEENE_TRIT   = ${model.quadbit.kleene}u; // ${kleeneLabel(model.quadbit.kleene)}`;
      }
      if (hwaLang === 'ts') {
        return `export const QUADBIT_SEED = {\n  hex: '${model.quadbit.hexLabel}',\n  bin: '${model.quadbit.binLabel}',\n  isUnitEmpty: ${model.quadbit.isUnitEmpty},\n  ban3Clamped: ${model.quadbit.ban3Clamped},\n  q16: '${hex32(model.quadbit.q16Value)}',\n  kleene: '${kleeneLabel(model.quadbit.kleene)}',\n} as const;`;
      }
      return `; quadbit || () ASM seed\nLOADI R0, ${model.quadbit.nibble} ; ${model.quadbit.hexLabel}\nLOADI R1, ${model.quadbit.q16Value} ; Q16\nPRINT R0\nHALT`;
    }
    return presentSelfAsHwa(model.container, focusedDimForHwa, hwaLang);
  }, [viewMode, hwaLang, model.quadbit, model.container, appName, focusedDimForHwa]);

  const handleToggleBit = (bitIdx: 0 | 1 | 2 | 3) => {
    const base = isUnitEmpty ? 0 : quadbitNibble;
    const next = toggleQuadbitBit(base, bitIdx);
    setIsUnitEmpty(false);
    setQuadbitNibble(next);
    setHexDraft(`0x${next.toString(16).toUpperCase()}`);
  };

  const handleApplyPreset = (p: (typeof QUADBIT_PRESETS)[number]) => {
    setQuadbitNibble(p.nibble);
    setIsUnitEmpty(p.isUnitEmpty);
    setBan3Clamped(p.ban3Clamped);
    setHexDraft(p.isUnitEmpty ? '()' : `0x${p.nibble.toString(16).toUpperCase()}`);
  };

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    const parsed = parseQuadbitHex(raw);
    if (parsed.ok) {
      setQuadbitNibble(parsed.nibble);
      setIsUnitEmpty(parsed.isUnitEmpty);
    }
  };

  const handleStepWildcard = () => {
    const { cycle: nextCycle } = stepWildcardCycle(cycle, model.query);
    setCycle(nextCycle);
  };

  const handleQuickAddUi = (qtClass: QtElementClass) => {
    const item = getCatalogItem(qtClass);
    const id = nextUniqueWidgetId(widgets, qtClass);
    const w = clampWidgetToScreen(
      {
        id,
        qtClass,
        label: item.defaultLabel,
        x: 6 + (widgets.length % 4) * 14,
        y: 6 + (widgets.length % 5) * 20,
        w: Math.min(screenW - 8, item.defaultW),
        h: Math.min(screenH - 8, item.defaultH),
        action: item.defaultAction,
        value: item.defaultValue,
        color: item.defaultColor,
      },
      screenW,
      screenH
    );
    onChangeWidgets([...widgets, w]);
  };

  const handleUpdateWidget = (id: string, patch: Partial<QtCanvasWidget>) => {
    onChangeWidgets(
      widgets.map((w) => (w.id === id ? clampWidgetToScreen({ ...w, ...patch }, screenW, screenH) : w))
    );
  };

  const handleQuickPutAtom = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = atomEntity.trim().split('.');
    const entityType = parts[0] || 'node';
    const entityId = parts[1] || '1';
    if (!atomAttr.trim()) return;
    onPutAtom({
      entityType,
      entityId,
      attr: atomAttr.trim(),
      value: atomValue.trim() || '0',
      valueType: /^-?\d+(\.\d+)?$/.test(atomValue.trim()) ? 'q16' : 'text',
    });
  };

  const handleCopyEmitted = async () => {
    try {
      await navigator.clipboard.writeText(emittedSource);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Ignore clipboard failure in sandboxed iframes
    }
  };

  const activeAtoms = useMemo(
    () => disk.atoms.filter((a) => a.validToEpoch === null).slice(-6).reverse(),
    [disk.atoms]
  );

  // Reusable dimension card headers with jump button
  const renderCardHeader = (
    dim: HwaEditDim,
    label: string,
    sub: string,
    action?: React.ReactNode
  ) => {
    const st = model.stages.find((s) => s.id === dim);
    return (
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-200 bg-slate-50/90 px-2 py-1 dark:border-slate-800 dark:bg-[#0A0F1A]">
        <button
          type="button"
          onClick={() => setViewMode(viewMode === dim ? 'all' : dim)}
          className="flex min-w-0 items-center gap-1.5 text-left"
        >
          <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 dark:bg-sky-500/20 dark:text-sky-300">
            {st?.shortLabel}
          </span>
          <span className="truncate text-[11px] font-semibold text-slate-900 dark:text-slate-100">
            {label}
          </span>
          <span className="hidden truncate font-mono text-[10px] text-slate-500 2xl:inline dark:text-slate-400">
            {sub}
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">{action}</div>
      </div>
    );
  };

  const panel5d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '5d',
        'Manifold & App',
        'Aperiodic · Φ⁰..Φ⁴',
        <button
          type="button"
          onClick={() => onOpenTab('idea')}
          className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Idea
        </button>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2 text-[11px]">
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_110px]">
          <label className="flex flex-col gap-0.5">
            <span className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">App</span>
            <input
              type="text"
              aria-label="HWA app name"
              value={appName}
              onChange={(e) => onChangeAppName(e.target.value)}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">Target</span>
            <select
              aria-label="HWA target profile"
              value={config.profile}
              onChange={(e) => onChangeProfile(e.target.value as Esp32DisplayProfile)}
              className="rounded border border-slate-200 bg-slate-50 px-1 py-1 font-mono text-[10.5px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
            >
              {ESP32_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.short}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-0.5">
          <span className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">
            Idea Seed () → self[256]
          </span>
          <input
            type="text"
            aria-label="HWA idea seed query"
            value={ideaPrompt}
            onChange={(e) => onChangeIdeaPrompt(e.target.value)}
            placeholder="enter query () e.g. NTC thermostat HUD"
            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
        </label>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-slate-200 bg-slate-50/70 px-2 py-1 font-mono text-[10px] dark:border-slate-800 dark:bg-[#070B12]">
          <label className="inline-flex cursor-pointer items-center gap-1 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.psramOctal}
              onChange={(e) => onChangeConfig((p) => ({ ...p, psramOctal: e.target.checked }))}
              className="accent-sky-600"
            />
            PSRAM
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1 text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.stripDma}
              onChange={(e) => onChangeConfig((p) => ({ ...p, stripDma: e.target.checked }))}
              className="accent-sky-600"
            />
            StripDMA
          </label>
          <select
            aria-label="HWA SPI speed"
            value={config.spiMhz}
            onChange={(e) => onChangeConfig((p) => ({ ...p, spiMhz: Number(e.target.value) as 20 | 40 | 80 }))}
            className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value={20}>20MHz</option>
            <option value={40}>40MHz</option>
            <option value={80}>80MHz</option>
          </select>
          <span className="ml-auto text-slate-500 tabular-nums dark:text-slate-400">
            {model.container.count}/256 · {model.container.congruent ? 'EQUIV' : 'SKEW'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => onQuickSeedTemplate('thermostat')}
            className="rounded border border-sky-300/70 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
          >
            Thermostat
          </button>
          <button
            type="button"
            onClick={() => onQuickSeedTemplate('calculator')}
            className="rounded border border-sky-300/70 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
          >
            Calculator
          </button>
          <button
            type="button"
            onClick={() => onQuickSeedTemplate('sensor_hud')}
            className="rounded border border-sky-300/70 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
          >
            Sensor HUD
          </button>
          <button
            type="button"
            onClick={onResetEmptyApp}
            className="ml-auto inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            () Empty
          </button>
        </div>

        <div className="mt-auto rounded border border-slate-200/80 bg-[#05070E] px-2 py-1 font-mono text-[9.5px] text-sky-200/90 tabular-nums">
          <div className="truncate">query: ({model.query})</div>
          <div className="truncate text-slate-400">
            seal {model.cascadeSealHex} · BAN3 {hex16(Q16_BAN3)} · K:{kleeneLabel(model.container.kleeneFold)}
          </div>
        </div>
      </div>
    </section>
  );

  const panel4d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '4d',
        '6NF & FSM Time',
        'S³ · epochs',
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onOpenTab('handlers')}
            className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Workflow className="h-2.5 w-2.5" />
            FSM
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('datastore')}
            className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <HardDrive className="h-2.5 w-2.5" />
            6NF
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden p-2 text-[11px]">
        <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] tabular-nums dark:border-slate-800 dark:bg-[#070B12]">
          <span className="font-semibold text-violet-700 dark:text-violet-300">FSM: {fsmStateId}</span>
          <span className="text-slate-600 dark:text-slate-300">
            e={disk.currentEpoch} · {model.activeAtomCount} datum · {model.closedFactumCount} factum
          </span>
        </div>

        <form onSubmit={handleQuickPutAtom} className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_58px_auto] gap-1">
          <input
            type="text"
            aria-label="6NF entity"
            value={atomEntity}
            onChange={(e) => setAtomEntity(e.target.value)}
            placeholder="type.id"
            className="min-w-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <input
            type="text"
            aria-label="6NF attribute"
            value={atomAttr}
            onChange={(e) => setAtomAttr(e.target.value)}
            placeholder="attr"
            className="min-w-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <input
            type="text"
            aria-label="6NF value"
            value={atomValue}
            onChange={(e) => setAtomValue(e.target.value)}
            placeholder="val"
            className="min-w-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center rounded bg-sky-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
          >
            <Plus className="h-3 w-3" />
          </button>
        </form>

        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
          {activeAtoms.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-300 px-2 py-3 text-center font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Empty 6NF store () · add an atomic datum above
            </div>
          ) : (
            activeAtoms.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-1.5 rounded border border-slate-200 bg-slate-50/70 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-800 dark:bg-[#070B12]"
              >
                <span className="min-w-0 truncate text-slate-800 dark:text-slate-200">
                  <span className="text-sky-700 dark:text-sky-400">{a.entityType}.{a.entityId}</span>.{a.attr}=<span className="font-semibold">{a.value}</span>
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="text-[9px] text-slate-400">e{a.validFromEpoch}</span>
                  <button
                    type="button"
                    onClick={() => onRetractAtom(a.id)}
                    aria-label={`Close atom ${a.id}`}
                    className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="mt-auto flex shrink-0 items-center justify-between rounded border border-slate-200/80 bg-[#05070E] px-2 py-1 font-mono text-[9.5px] text-violet-200/90 tabular-nums">
          <span className="truncate">handlers: {handlers.length} · state: {fsmStateId}</span>
          <span className="shrink-0 text-slate-400">
            {model.activeAtomCount}D / {model.closedFactumCount}F
          </span>
        </div>
      </div>
    </section>
  );

  const panel3d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '3d',
        'HW & GPIO Spatial',
        '30-bit Z · CQNL',
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onGenerateVirtualHandlers}
            title="Auto-generate virtual Qt<T> connection handlers for bound hardware"
            className="inline-flex items-center gap-0.5 rounded border border-emerald-300/80 bg-emerald-50 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/12 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
          >
            <Zap className="h-2.5 w-2.5" />
            Virtual
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('wysiwyg')}
            className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LayoutGrid className="h-2.5 w-2.5" />
            Qt&lt;T&gt;
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden p-2 text-[11px]">
        <div className="flex flex-wrap gap-1">
          {QUICK_HW_PARTS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onAddHardwarePart(p.id, true)}
              className={
                p.kind === 'net'
                  ? 'rounded border border-sky-300/80 bg-sky-50/90 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/12 dark:text-sky-200 dark:hover:bg-sky-500/20'
                  : 'rounded border border-amber-300/70 bg-amber-50/80 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20'
              }
            >
              +{p.label}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
          {model.hardwareWidgets.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-300 px-2 py-3 text-center font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No hardware bound () · click a sensor/part chip
            </div>
          ) : (
            model.hardwareWidgets.map((hw) => {
              const audit = validateWidgetPins(hw.pins ?? []);
              const radio = checkNetworkRadioCompat(hw.qtClass, config);
              const vProfile = getVirtualProfileForWidget(hw);
              return (
                <div
                  key={hw.id}
                  className={`flex flex-wrap items-center justify-between gap-1 rounded border px-1.5 py-1 font-mono text-[10px] ${
                    !audit.isSafe
                      ? 'border-rose-400 bg-rose-50 dark:border-rose-500/60 dark:bg-rose-500/10'
                      : !radio.ok
                        ? 'border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10'
                        : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#070B12]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {hw.partId ?? hw.qtClass}
                    </span>
                    <span className="shrink-0 text-[9px] text-slate-500 dark:text-slate-400">
                      #{hw.id}
                    </span>
                    {hw.value && (
                      <span className="shrink-0 rounded bg-slate-200/80 px-1 py-0 text-[9px] text-slate-700 tabular-nums dark:bg-slate-800 dark:text-sky-300">
                        {hw.value}
                      </span>
                    )}
                    {!radio.ok && (
                      <span title={radio.warning ?? ''} className="shrink-0 text-[8.5px] font-semibold text-amber-700 dark:text-amber-300">
                        no radio
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {vProfile?.verbs.map((verb) => (
                      <button
                        key={verb}
                        type="button"
                        onClick={() => onSimulateVirtualStep(hw.id, verb)}
                        title={`Simulate virtual ${verb} on #${hw.id}`}
                        className="rounded border border-sky-300/80 bg-sky-50 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/12 dark:text-sky-300 dark:hover:bg-sky-500/20"
                      >
                        {VIRTUAL_VERB_LABELS[verb]}
                      </button>
                    ))}
                    {vProfile?.hwKind === 'network' ? (
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[8.5px] font-medium text-sky-700 dark:text-sky-300">
                        radio
                      </span>
                    ) : (
                      <input
                        type="text"
                        aria-label={`GPIO pins for ${hw.id}`}
                        value={(hw.pins ?? []).join(',')}
                        onChange={(e) => handleUpdateWidget(hw.id, { pins: parsePinList(e.target.value) })}
                        className="w-16 rounded border border-slate-200 bg-white px-1 py-0.5 text-center text-[9.5px] text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    )}
                    {!audit.isSafe && (
                      <AlertTriangle className="h-3 w-3 text-rose-500" aria-label="Unsafe GPIO" />
                    )}
                    <button
                      type="button"
                      onClick={() => onChangeWidgets(widgets.filter((w) => w.id !== hw.id))}
                      aria-label={`Remove ${hw.id}`}
                      className="rounded p-0.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="mt-auto flex shrink-0 items-center justify-between rounded border border-slate-200/80 bg-[#05070E] px-2 py-1 font-mono text-[9.5px] text-amber-200/90 tabular-nums">
          <span className="truncate">cqnl_native.h · {model.hardwareWidgets.length} bound</span>
          <span className={model.unsafePinWidgetIds.length > 0 ? 'text-rose-300' : 'text-emerald-300'}>
            {model.unsafePinWidgetIds.length > 0
              ? `${model.unsafePinWidgetIds.length} unsafe`
              : 'GPIO safe'}
          </span>
        </div>
      </div>
    </section>
  );

  const panel2d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '2d',
        'Qt<T> Surface',
        `${screenW}×${screenH} · ${model.screenOccupancyPct}%`,
        <div className="flex items-center gap-1">
          {QUICK_UI_CLASSES.map((u) => (
            <button
              key={u.cls}
              type="button"
              onClick={() => handleQuickAddUi(u.cls)}
              className="rounded border border-sky-300/70 bg-sky-50 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              +{u.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex min-h-0 flex-1 gap-2 overflow-hidden p-2 text-[10px]">
        {/* Live miniature /dev/fb1 plane map */}
        <div
          onClick={() => onOpenTab('wysiwyg')}
          title="Open full Qt<T> WYSIWYG designer"
          className="relative hidden shrink-0 cursor-pointer overflow-hidden rounded border border-slate-700 bg-[#050B16] sm:block"
          style={{ width: 92, height: 92 * (screenH / screenW) > 120 ? 120 : Math.max(54, Math.round(92 * (screenH / screenW))) }}
        >
          {widgets.map((w) => (
            <div
              key={w.id}
              style={{
                left: `${(w.x / screenW) * 100}%`,
                top: `${(w.y / screenH) * 100}%`,
                width: `${Math.max(4, (w.w / screenW) * 100)}%`,
                height: `${Math.max(4, (w.h / screenH) * 100)}%`,
              }}
              className={`absolute rounded-[1px] border ${
                w.partId
                  ? 'border-amber-400/80 bg-amber-400/25'
                  : 'border-sky-400/80 bg-sky-400/25'
              }`}
            />
          ))}
          {widgets.length === 0 && (
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[9px] text-slate-500">
              fb1 ()
            </span>
          )}
        </div>

        {/* Inline geometry editor */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5 font-mono">
          {widgets.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-300 px-2 py-3 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No Qt&lt;T&gt; elements () · click +Lbl/+LCD/+Dial/+Btn
            </div>
          ) : (
            widgets.map((w) => (
              <div
                key={w.id}
                className="grid grid-cols-[minmax(0,1fr)_40px_40px_54px_auto] items-center gap-1 rounded border border-slate-200 bg-slate-50/70 px-1 py-0.5 dark:border-slate-800 dark:bg-[#070B12]"
              >
                <span className="truncate font-semibold text-slate-900 dark:text-slate-100" title={`${w.qtClass} #${w.id}`}>
                  {w.id}
                </span>
                <input
                  type="number"
                  aria-label={`${w.id} x`}
                  value={w.x}
                  onChange={(e) => handleUpdateWidget(w.id, { x: Number(e.target.value) || 0 })}
                  className="w-full rounded border border-slate-200 bg-white px-0.5 py-0.5 text-center text-[9.5px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="number"
                  aria-label={`${w.id} y`}
                  value={w.y}
                  onChange={(e) => handleUpdateWidget(w.id, { y: Number(e.target.value) || 0 })}
                  className="w-full rounded border border-slate-200 bg-white px-0.5 py-0.5 text-center text-[9.5px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  aria-label={`${w.id} value`}
                  value={w.value}
                  onChange={(e) => handleUpdateWidget(w.id, { value: e.target.value })}
                  className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[9.5px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => onChangeWidgets(widgets.filter((item) => item.id !== w.id))}
                  aria-label={`Delete widget ${w.id}`}
                  className="rounded p-0.5 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );

  const panel1d = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        '1d',
        'Lisp ↔ ASM Line',
        '2-NN · opcodes',
        <div className="flex items-center gap-1">
          <span className="font-mono text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
            {asmLines.length}op · {cycles}c
          </span>
          <button
            type="button"
            onClick={() => onOpenTab('debug')}
            className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            VM
          </button>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-1.5 overflow-hidden p-2 sm:grid-cols-2">
        <textarea
          aria-label="HWA 1D Lisp editor"
          value={lispCode}
          onChange={(e) => onChangeLispCode(e.target.value)}
          spellCheck={false}
          className="h-full min-h-[110px] w-full resize-none rounded border border-slate-700 bg-[#05070E] p-1.5 font-mono text-[10.5px] leading-snug text-sky-100 focus:border-sky-400 focus:outline-none"
        />
        <div className="flex min-h-0 flex-col overflow-hidden rounded border border-slate-700 bg-[#05070E]">
          <pre className="min-h-0 flex-1 overflow-auto p-1.5 font-mono text-[10px] leading-snug text-emerald-200/90">
            {asmLines.slice(0, 20).join('\n') || '; () empty'}
          </pre>
          <div className="shrink-0 truncate border-t border-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] text-sky-300 tabular-nums">
            OUT: {vmOutput.join(' · ') || '()'} · heap {heapCells}
          </div>
        </div>
      </div>
    </section>
  );

  const panelQuadbit = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1320]">
      {renderCardHeader(
        'quadbit',
        'Quadbit || ()',
        '4-bit · BAN3 · unit',
        <button
          type="button"
          onClick={() => onChangeLispCode(emitQuadbitLispSeed(model.quadbit, appName))}
          className="inline-flex items-center gap-0.5 rounded bg-violet-600 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-white hover:bg-violet-700 dark:bg-violet-500 dark:text-slate-950"
        >
          <Zap className="h-2.5 w-2.5" />
          Emit Seed
        </button>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2 text-[11px]">
        {/* Interactive 4-bit quadbit latch */}
        <div className="grid grid-cols-4 gap-1.5">
          {([0, 1, 2, 3] as const).map((idx) => {
            const bit = model.quadbit.isUnitEmpty ? 0 : model.quadbit.bits[idx];
            const weight = 1 << (3 - idx);
            return (
              <button
                key={idx}
                type="button"
                aria-label={`Toggle quadbit b${3 - idx}`}
                aria-pressed={bit === 1 && !model.quadbit.isUnitEmpty}
                onClick={() => handleToggleBit(idx)}
                className={`flex flex-col items-center justify-center rounded border py-2 font-mono transition-colors ${
                  model.quadbit.isUnitEmpty
                    ? 'border-violet-400/50 bg-[#05070E] text-violet-300 hover:border-violet-400'
                    : bit
                      ? 'border-sky-400 bg-sky-500/20 text-sky-900 dark:text-sky-100'
                      : 'border-slate-300 bg-slate-100 text-slate-500 hover:border-slate-400 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-400'
                }`}
              >
                <span className="text-base font-bold leading-none tabular-nums">
                  {model.quadbit.isUnitEmpty ? '·' : bit}
                </span>
                <span className="mt-1 text-[9px] opacity-80">
                  b{3 - idx} ({weight})
                </span>
              </button>
            );
          })}
        </div>

        {/* Hex / Unit / BAN3 row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            aria-label="Quadbit hex or () unit"
            value={hexDraft}
            onChange={(e) => handleHexInput(e.target.value)}
            className="w-16 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-100"
          />
          <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-300">
            <input
              type="checkbox"
              checked={ban3Clamped}
              onChange={(e) => setBan3Clamped(e.target.checked)}
              className="accent-sky-600"
            />
            BAN3
          </label>
          <span className="ml-auto font-mono text-[10px] text-slate-600 tabular-nums dark:text-slate-300">
            K:{kleeneLabel(model.quadbit.kleene)} · {hex32(model.quadbit.q16Value)}
          </span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1">
          {QUADBIT_PRESETS.map((p) => {
            const active =
              model.quadbit.isUnitEmpty === p.isUnitEmpty &&
              (p.isUnitEmpty || model.quadbit.nibble === p.nibble);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyPreset(p)}
                title={p.note}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                  active
                    ? 'border-violet-500 bg-violet-600 text-white dark:bg-violet-500 dark:text-slate-950'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#070B12] dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div className="mt-auto rounded border border-slate-800 bg-[#05070E] px-2 py-1 font-mono text-[10px] text-violet-200">
          {model.quadbit.symbolExpr}
        </div>
      </div>
    </section>
  );

  const focusedPanel =
    viewMode === '5d'
      ? panel5d
      : viewMode === '4d'
        ? panel4d
        : viewMode === '3d'
          ? panel3d
          : viewMode === '2d'
            ? panel2d
            : viewMode === '1d'
              ? panel1d
              : panelQuadbit;

  return (
    <div className="flex w-full flex-col gap-1.5" data-testid="hwa-edit-view">
      {/* Compact Cascade Dimension Strip: 5D -> 4D -> 3D -> 2D -> 1D -> quadbit||() */}
      <div className="flex items-center justify-between gap-1.5 overflow-x-auto rounded-md border border-slate-800/80 bg-[#05070E] px-2 py-1 text-slate-100">
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setViewMode('all')}
            className={`shrink-0 rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
              viewMode === 'all'
                ? 'bg-sky-400 text-slate-950'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            All 6
          </button>

          {model.stages.map((st, idx) => {
            const active = viewMode === st.id;
            return (
              <div key={st.id} className="flex shrink-0 items-center">
                {idx > 0 && (
                  <span aria-hidden="true" className="px-0.5 font-mono text-[10px] text-slate-600">
                    →
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setViewMode(st.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] transition-colors ${
                    active
                      ? 'bg-white font-semibold text-slate-950'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{st.shortLabel}</span>
                  <span
                    className={`rounded px-1 text-[9.5px] tabular-nums ${
                      active
                        ? 'bg-slate-900/15 text-slate-900'
                        : st.hasWarning
                          ? 'bg-rose-500/25 text-rose-200'
                          : 'bg-white/10 text-sky-300'
                    }`}
                  >
                    {st.countLabel}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-nums">
          <span className="hidden text-slate-400 xl:inline">
            {model.container.congruent ? 'EQUIV' : 'SKEW'} · {model.cascadeSealHex.slice(2, 10)}
          </span>
          <button
            type="button"
            onClick={handleStepWildcard}
            className="inline-flex items-center gap-1 rounded border border-sky-400/40 bg-sky-400/15 px-1.5 py-0.5 text-sky-200 hover:bg-sky-400/25"
          >
            <Repeat className="h-3 w-3" />
            <span>*→self→*{cycle.depth > 0 ? `#${cycle.depth}` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('tensor')}
            className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-slate-200 hover:bg-white/15"
          >
            <Box className="h-3 w-3 text-sky-300" />
            <span>5D 3D</span>
          </button>
          <button
            type="button"
            onClick={onDownloadFlashZip}
            className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200 hover:bg-emerald-500/25"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">ZIP</span>
          </button>
        </div>
      </div>

      {viewMode === 'all' ? (
        <>
          {/* Live 6-Stage Pure-Vector Projection Strip (Landing Page Principles) */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
            {model.stages.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setViewMode(st.id)}
                className="group relative flex flex-col overflow-hidden rounded-md border border-slate-800 bg-[#05070E] text-left transition-colors hover:border-sky-400/70"
              >
                <ManifoldMiniCanvas
                  container={model.container}
                  dim={st.id}
                  quadbit={model.quadbit}
                  cycleDepth={cycle.depth}
                  compact
                  heightClass="h-[104px]"
                />
                <div className="flex items-center justify-between gap-1 border-t border-white/10 bg-[#070B14] px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums">
                  <span className="font-bold text-sky-300">{st.shortLabel}</span>
                  <span className={st.hasWarning ? 'text-rose-300' : 'text-slate-300'}>
                    {st.metric}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Dense Edge-to-Edge 3x2 Live Edit Deck locked cleanly to viewport height on desktop */}
          <div className="grid gap-1.5 md:grid-cols-2 xl:h-[calc(100vh-270px)] xl:min-h-[520px] xl:grid-cols-3 xl:grid-rows-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
            <div className="flex min-h-[220px] min-w-0 flex-col xl:min-h-0">{panel5d}</div>
            <div className="flex min-h-[220px] min-w-0 flex-col xl:min-h-0">{panel4d}</div>
            <div className="flex min-h-[220px] min-w-0 flex-col xl:min-h-0">{panel3d}</div>
            <div className="flex min-h-[245px] min-w-0 flex-col xl:min-h-0">{panel2d}</div>
            <div className="flex min-h-[245px] min-w-0 flex-col xl:min-h-0">{panel1d}</div>
            <div className="flex min-h-[245px] min-w-0 flex-col xl:min-h-0">{panelQuadbit}</div>
          </div>
        </>
      ) : (
        /* Focused Single-Dimension Split View: Live Manifold + Emitted HWA + Full Editor + Live Sibling Cascade */
        <div
          className="grid min-w-0 gap-1.5 lg:h-[calc(100vh-146px)] lg:min-h-[540px] lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]"
        >
          <div className="flex min-h-[420px] flex-col overflow-hidden rounded-md border border-slate-800 bg-[#05070E] lg:min-h-0">
            <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-2.5 py-1 font-mono text-[10.5px] text-slate-300">
              <span>
                <span className="font-bold text-sky-300">{viewMode.toUpperCase()}→HWA</span> ·{' '}
                {model.stages.find((s) => s.id === viewMode)?.principle}
              </span>
              <span className="text-slate-400 tabular-nums">
                {model.stages.find((s) => s.id === viewMode)?.sealHex}
              </span>
            </div>
            <div className="relative min-h-[250px] flex-1">
              <ManifoldMiniCanvas
                container={model.container}
                dim={viewMode}
                quadbit={model.quadbit}
                cycleDepth={cycle.depth}
                compact={false}
                heightClass="h-full min-h-[250px]"
              />
            </div>
            <div className="flex shrink-0 items-center justify-between border-t border-white/10 bg-[#070B14] px-2.5 py-1">
              <div className="flex items-center gap-1">
                {(['cpp', 'ts', 'lisp', 'asm'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setHwaLang(lang)}
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      hwaLang === lang
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-400 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopyEmitted}
                className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 font-mono text-[10px] text-slate-200 hover:bg-white/10"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <CodeHighlight
              code={emittedSource}
              lang={hwaLang === 'ts' ? 'plain' : hwaLang}
              className="max-h-[190px] shrink-0 overflow-auto border-t border-white/10 bg-[#05070E] p-2 text-[10.5px]"
            />
          </div>

          <div className="flex min-h-[420px] min-w-0 flex-col gap-1.5 lg:min-h-0">
            <div className="flex min-h-0 flex-1 flex-col">{focusedPanel}</div>

            {/* Live Sibling Cascade Jump Deck (eliminates dead vertical space in focused mode) */}
            <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3">
              {model.stages
                .filter((st) => st.id !== viewMode)
                .map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setViewMode(st.id)}
                    className="flex flex-col overflow-hidden rounded-md border border-slate-800 bg-[#05070E] text-left transition-colors hover:border-sky-400/70"
                  >
                    <ManifoldMiniCanvas
                      container={model.container}
                      dim={st.id}
                      quadbit={model.quadbit}
                      cycleDepth={cycle.depth}
                      compact
                      heightClass="h-[72px]"
                    />
                    <div className="flex items-center justify-between gap-1 border-t border-white/10 bg-[#070B14] px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums">
                      <span className="font-bold text-sky-300">{st.shortLabel}</span>
                      <span className={st.hasWarning ? 'text-rose-300' : 'text-slate-300'}>
                        {st.countLabel}
                      </span>
                    </div>
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-sky-400/40 bg-[#070B14] p-2 font-mono text-[10.5px] font-semibold text-sky-300 transition-colors hover:border-sky-400 hover:bg-sky-500/10"
              >
                <span>All 6 Matrix</span>
                <span className="text-[9px] font-normal text-slate-400">
                  {model.cascadeSealHex.slice(2, 10)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
