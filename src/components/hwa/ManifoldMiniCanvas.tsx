import { useEffect, useRef } from 'react';
import {
  LAYER_N_KEYS,
  LAYER_N_LABELS,
  Q16_BAN3,
  Q16_TWO_PI,
  kleeneLabel,
  type KleeneAtom,
  type SelfContainer,
} from '../../engine/manifold';
import type { HwaEditDim, QuadbitState } from '../../engine/hwa_edit';
import type { QtElementClass } from '../../engine/qt_wysiwyg';

export const CUBE_VERTS: ReadonlyArray<[number, number, number]> = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];

export const CUBE_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

export const TESS_VERTS: ReadonlyArray<[number, number, number, number]> = Array.from(
  { length: 16 },
  (_, i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]
);

export const TESS_EDGES: ReadonlyArray<[number, number]> = (() => {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < 16; i += 1) {
    for (let b = 0; b < 4; b += 1) {
      const j = i | (1 << b);
      if (j !== i) out.push([i, j]);
    }
  }
  return out;
})();

export const QUICK_HW_PARTS: ReadonlyArray<{ id: string; label: string; kind?: 'net' | 'hw' }> = [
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

export const QUICK_UI_CLASSES: ReadonlyArray<{ cls: QtElementClass; label: string }> = [
  { cls: 'QLabel', label: 'Lbl' },
  { cls: 'QLCDNumber', label: 'LCD' },
  { cls: 'QDial', label: 'Dial' },
  { cls: 'QPushButton', label: 'Btn' },
];

export function atomColor(atom: KleeneAtom, alpha = 1): string {
  if (atom === 0) return `rgba(100, 150, 210, ${alpha})`;
  if (atom === 1) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(167, 139, 250, ${alpha})`;
}

/**
 * Pure-vector renderer embodying the SelfLandingView 5D -> 4D -> 3D -> 2D -> 1D
 * display principles, extended with the 6th terminal `quadbit || ()` canvas.
 */
export function renderHwaProjection(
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

export function ManifoldMiniCanvas({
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
