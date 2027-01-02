import * as THREE from 'three';
import {
  buildBlockSexprLines,
  resolveBlockFaceMode,
  type BlockFaceMode,
} from '../engine/block_morph';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import {
  VOXEL_PALETTE,
  type HolonBlockMeta,
  type HolonMorphShape,
  type VoxelBlockId,
} from '../engine/voxel_world';

/**
 * Shared procedural geometry pool for bounded holon morph shapes.
 * Every single shape fits strictly inside [-0.47, 0.47]^3 (<= 0.94 units max extent)
 * so a morphed block never exceeds its 1.0 x 1.0 x 1.0 voxel footprint.
 */
export interface HolonMorphGeometryPool {
  cube: THREE.BoxGeometry;
  domePlinth: THREE.BoxGeometry;
  domeCap: THREE.SphereGeometry;
  cylinderBody: THREE.CylinderGeometry;
  cylinderCap: THREE.CylinderGeometry;
  hexCore: THREE.CylinderGeometry;
  hexCollar: THREE.CylinderGeometry;
  octaBase: THREE.BoxGeometry;
  octaGem: THREE.OctahedronGeometry;
  capsuleDock: THREE.BoxGeometry;
  capsulePill: THREE.CapsuleGeometry;
  wedgeBody: THREE.ExtrudeGeometry;
  plateBottom: THREE.BoxGeometry;
  plateMid: THREE.BoxGeometry;
  plateTop: THREE.BoxGeometry;
  torusBase: THREE.BoxGeometry;
  torusRing: THREE.TorusGeometry;
  facePlateSq: THREE.PlaneGeometry;
  facePlateWide: THREE.PlaneGeometry;
  facePlateMini: THREE.PlaneGeometry;
  hitProxy: THREE.BoxGeometry;
  dispose: () => void;
}

export function createHolonMorphGeometryPool(): HolonMorphGeometryPool {
  // Sloped readout wedge profile extruded along X, centered strictly within [-0.44, 0.44]
  const wedgeShape = new THREE.Shape();
  wedgeShape.moveTo(-0.42, -0.44);
  wedgeShape.lineTo(0.42, -0.44);
  wedgeShape.lineTo(0.42, -0.08);
  wedgeShape.lineTo(-0.14, 0.40);
  wedgeShape.lineTo(-0.42, 0.40);
  wedgeShape.closePath();

  const wedgeBody = new THREE.ExtrudeGeometry(wedgeShape, {
    depth: 0.84,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  wedgeBody.center();
  // Rotate so the sloped screen faces +Z toward the default studio camera
  wedgeBody.rotateY(-Math.PI / 2);

  const pool: HolonMorphGeometryPool = {
    cube: new THREE.BoxGeometry(0.94, 0.94, 0.94),
    domePlinth: new THREE.BoxGeometry(0.88, 0.34, 0.88),
    domeCap: new THREE.SphereGeometry(0.37, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    cylinderBody: new THREE.CylinderGeometry(0.40, 0.43, 0.78, 22),
    cylinderCap: new THREE.CylinderGeometry(0.33, 0.33, 0.08, 22),
    hexCore: new THREE.CylinderGeometry(0.44, 0.44, 0.80, 6),
    hexCollar: new THREE.CylinderGeometry(0.45, 0.45, 0.06, 6),
    octaBase: new THREE.BoxGeometry(0.76, 0.14, 0.76),
    octaGem: new THREE.OctahedronGeometry(0.37, 0),
    capsuleDock: new THREE.BoxGeometry(0.86, 0.22, 0.68),
    capsulePill: new THREE.CapsuleGeometry(0.22, 0.38, 6, 14),
    wedgeBody,
    plateBottom: new THREE.BoxGeometry(0.90, 0.18, 0.90),
    plateMid: new THREE.BoxGeometry(0.80, 0.18, 0.80),
    plateTop: new THREE.BoxGeometry(0.70, 0.18, 0.70),
    torusBase: new THREE.BoxGeometry(0.78, 0.16, 0.56),
    torusRing: new THREE.TorusGeometry(0.30, 0.095, 12, 24),
    facePlateSq: new THREE.PlaneGeometry(0.68, 0.68),
    facePlateWide: new THREE.PlaneGeometry(0.74, 0.52),
    facePlateMini: new THREE.PlaneGeometry(0.62, 0.62),
    hitProxy: new THREE.BoxGeometry(0.94, 0.94, 0.94),
    dispose: () => {
      pool.cube.dispose();
      pool.domePlinth.dispose();
      pool.domeCap.dispose();
      pool.cylinderBody.dispose();
      pool.cylinderCap.dispose();
      pool.hexCore.dispose();
      pool.hexCollar.dispose();
      pool.octaBase.dispose();
      pool.octaGem.dispose();
      pool.capsuleDock.dispose();
      pool.capsulePill.dispose();
      pool.wedgeBody.dispose();
      pool.plateBottom.dispose();
      pool.plateMid.dispose();
      pool.plateTop.dispose();
      pool.torusBase.dispose();
      pool.torusRing.dispose();
      pool.facePlateSq.dispose();
      pool.facePlateWide.dispose();
      pool.facePlateMini.dispose();
      pool.hitProxy.dispose();
    },
  };

  return pool;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length + 1) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : '…';
  }
  return lines;
}

/**
 * Paint a rich 256x256 live preview card CanvasTexture for a holon block face.
 * Renders an authentic miniature Qt<T> widget control (LCD, button, slider,
 * progress bar, dial, checkbox) or live sensor sparkline/gauge card directly
 * onto the 3D block face so every Sensor & Qt<T> block previews its real UI.
 */
function parseNumericRatio(raw: string, fallback = 0.56): number {
  const m = String(raw ?? '').match(/-?\d+(\.\d+)?/);
  if (!m) return fallback;
  const v = parseFloat(m[0]);
  if (!Number.isFinite(v)) return fallback;
  if (v >= 0 && v <= 1) return v;
  if (v >= 0 && v <= 100) return v / 100;
  return Math.max(0.08, Math.min(0.95, Math.abs(v % 100) / 100));
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export interface BlockFrontFaceOptions {
  blockId: VoxelBlockId;
  holon?: HolonBlockMeta;
  linkedWidget?: QtCanvasWidget;
  faceMode?: BlockFaceMode;
  epochT?: number;
  coordTag?: string;
  lispSnippet?: string;
  asmSnippet?: string;
  atomSummary?: string;
  appName?: string;
  buttonPressed?: boolean;
}

/**
 * Paint a crisp high-resolution front face describing either:
 *   - Code blocks (`()`, Lisp, ASM, 6NF, T*): schematic `()` S-expression tree + code snippet
 *   - Qt<T> widgets: live interactive-looking control (beveled push button, LCD, slider, dial, checkbox, LED)
 *   - Sensor blocks: live numeric readout + oscilloscope waveform sparkline
 *
 * Works at ANY canvas resolution (256×256 for 3D textures, 512×512 for the Block Modal preview).
 */
export function paintBlockFrontFace(
  canvas: HTMLCanvasElement,
  opts: BlockFrontFaceOptions
): void {
  const S = 256;
  const scale = canvas.width / S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const palette = VOXEL_PALETTE[opts.blockId] ?? VOXEL_PALETTE[1];
  const holon = opts.holon;
  const st = holon?.selfState;
  const accent = st?.accentHex || holon?.accentHex || palette.colorHex || '#0EA5E9';
  const mode = resolveBlockFaceMode(opts.blockId, holon, opts.linkedWidget, opts.faceMode);

  const bgByMode: Record<typeof mode, string> = {
    sensor_live: '#061A24',
    widget_live: '#0B1629',
    code_sexpr: opts.blockId === 4 ? '#0E1028' : opts.blockId === 5 ? '#200A14' : opts.blockId === 6 ? '#051F19' : opts.blockId === 3 ? '#1D1107' : '#0F172A',
  };

  const statusText = st?.status ?? (opts.blockId === 6 ? 'SEALED' : 'LIVE');
  const statusColor =
    statusText === 'ALERT'
      ? '#FB7185'
      : statusText === 'CLAMPED'
        ? '#FBBF24'
        : statusText === 'CHANGED'
          ? '#38BDF8'
          : '#34D399';

  const liveValue = opts.linkedWidget?.value || st?.lastOutput || st?.value || '()';
  const liveLabel = opts.linkedWidget?.label || st?.holonName || opts.appName || palette.name;
  const qtClass = opts.linkedWidget?.qtClass || holon?.linkedQtClass || '';
  const unit = opts.linkedWidget?.unit || '';
  const pinStr = opts.linkedWidget?.pins?.length ? `GPIO ${opts.linkedWidget.pins.join(',')}` : '';
  const ratio = parseNumericRatio(liveValue, 0.58);
  const seedStr = st?.signature || `${opts.blockId}:${opts.epochT ?? 0}:${opts.coordTag ?? ''}`;
  const seed = parseInt(seedStr.replace(/[^0-9A-Fa-f]/g, ''), 16) || 0x5a5a;

  // Base face
  ctx.fillStyle = bgByMode[mode];
  ctx.fillRect(0, 0, S, S);

  // Subtle instrument grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
  ctx.lineWidth = 1;
  for (let gx = 32; gx < S; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, S);
    ctx.stroke();
  }
  for (let gy = 32; gy < S; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(S, gy);
    ctx.stroke();
  }

  // Outer semantic border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, S - 10, S - 10);

  // Top header bar
  ctx.fillStyle = accent;
  ctx.fillRect(12, 12, S - 24, 40);
  ctx.fillStyle = '#020617';
  ctx.font = '800 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  const nameClip = liveLabel.length > 14 ? `${liveLabel.slice(0, 13)}…` : liveLabel;
  ctx.fillText(nameClip, 20, 32);

  // Sub-header strip (class/kind + status)
  ctx.fillStyle = 'rgba(2, 6, 23, 0.90)';
  ctx.fillRect(12, 54, S - 24, 24);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  const leftTag =
    mode === 'code_sexpr'
      ? `() · ${palette.short}${opts.coordTag ? ` · ${opts.coordTag}` : ''}`
      : `${qtClass || (mode === 'sensor_live' ? 'SENSOR' : 'Qt<T>')}${pinStr ? ` · ${pinStr}` : ''}`;
  ctx.fillText(leftTag.slice(0, 24), 20, 66);
  ctx.fillStyle = statusColor;
  ctx.textAlign = 'right';
  ctx.fillText(statusText, S - 20, 66);
  ctx.textAlign = 'left';

  // Main body frame
  drawRoundedBox(ctx, 16, 86, S - 32, 118, 10);
  ctx.fillStyle = '#020617';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (
    mode === 'sensor_live' ||
    qtClass.includes('Sensor') ||
    qtClass.includes('Potentiometer') ||
    qtClass === 'QRotaryEncoder' ||
    qtClass === 'QPowerMonitor' ||
    qtClass === 'QLoadCellSensor' ||
    qtClass === 'QAdc16Sensor' ||
    qtClass === 'QEPaperDisplay' ||
    qtClass === 'QNeoPixelMatrix' ||
    qtClass === 'QMax7219Matrix' ||
    qtClass === 'QTm1637Display' ||
    qtClass === 'QTouchController'
  ) {
    const pid = (holon?.linkedPartId || opts.linkedWidget?.partId || '').toLowerCase();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText((pid || 'LIVE SENSOR').toUpperCase().slice(0, 18), 28, 102);
    ctx.fillStyle = statusColor;
    ctx.beginPath();
    ctx.arc(S - 32, 102, 5, 0, Math.PI * 2);
    ctx.fill();

    const dispVal = `${liveValue}${unit && !String(liveValue).includes(unit) ? unit : ''}`.slice(0, 9);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 28px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(dispVal, 28, 130);

    drawRoundedBox(ctx, 26, 150, S - 52, 42, 6);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.08)';
    ctx.fill();

    if (pid.includes('ultrasonic')) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(46, 171, 10 + i * 14 + ratio * 6, -0.55, 0.55);
        ctx.stroke();
      }
      ctx.fillStyle = accent;
      ctx.fillRect(36, 158, 8, 10);
      ctx.fillRect(36, 174, 8, 10);
    } else if (pid.includes('dht')) {
      ctx.fillStyle = pid === 'dht11' ? '#38BDF8' : '#E2E8F0';
      for (let i = 0; i < 5; i += 1) {
        ctx.fillRect(34 + i * 36, 157, 26, 28);
        ctx.fillStyle = '#020617';
        ctx.fillRect(38 + i * 36, 162, 18, 4);
        ctx.fillRect(38 + i * 36, 170, 18, 4);
        ctx.fillRect(38 + i * 36, 178, 18, 4);
        ctx.fillStyle = pid === 'dht11' ? '#38BDF8' : '#E2E8F0';
      }
    } else if (pid.includes('bme') || pid.includes('bmp') || pid.includes('sht')) {
      const cx = S / 2;
      const cy = 182;
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#34D399';
      ctx.beginPath();
      ctx.arc(cx, cy, 24, Math.PI, Math.PI + Math.PI * ratio);
      ctx.stroke();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 9px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText('hPa/%RH', cx + 34, 176);
    } else if (pid.includes('mpu') || pid.includes('icm') || pid.includes('bno')) {
      const ox = 86;
      const oy = 176;
      const ang = ratio * Math.PI;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#F43F5E';
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(ang) * 28, oy - Math.sin(ang) * 14);
      ctx.stroke();
      ctx.strokeStyle = '#34D399';
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox, oy - 22);
      ctx.stroke();
      ctx.strokeStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox - Math.cos(ang) * 22, oy + 8);
      ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '700 9px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText('X  Y  Z  DOF', 132, 174);
    } else if (pid.includes('vl53')) {
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(40, 171);
      ctx.lineTo(S - 44, 171);
      ctx.stroke();
      const tx = 44 + ratio * (S - 96);
      ctx.strokeRect(tx - 6, 159, 12, 24);
    } else if (pid.includes('pir') || pid.includes('ld2410')) {
      ctx.strokeStyle = pid.includes('ld2410') ? '#38BDF8' : '#FBBF24';
      ctx.lineWidth = 2;
      for (let i = 1; i <= 4; i += 1) {
        ctx.beginPath();
        ctx.arc(S / 2, 186, i * 16, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    } else if (pid.includes('tcs34725')) {
      const swatches = ['#EF4444', '#22C55E', '#3B82F6', '#F8FAFC'];
      swatches.forEach((hex, idx) => {
        ctx.fillStyle = hex;
        ctx.fillRect(36 + idx * 46, 158, 38, 26);
      });
    } else if (pid.includes('max7219') || pid.includes('ws2812b')) {
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          ctx.fillStyle =
            pid.includes('ws2812b')
              ? `hsl(${(c * 42 + r * 30 + Math.round(ratio * 120)) % 360} 85% 60%)`
              : (c + r) % 2 === 0
                ? '#FB7185'
                : '#450A0A';
          ctx.beginPath();
          ctx.arc(42 + c * 24, 160 + r * 11, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (pid.includes('hall')) {
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(42, 160, 74, 22);
      ctx.fillStyle = '#3B82F6';
      ctx.fillRect(116, 160, 74, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText('N', 74, 172);
      ctx.fillText('S', 148, 172);
    } else if (pid.includes('gps')) {
      for (let i = 0; i < 4; i += 1) {
        ctx.fillStyle = i < 3 ? '#34D399' : '#475569';
        ctx.beginPath();
        ctx.arc(54 + i * 44, 171 + (i % 2 === 0 ? -5 : 5), 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(54, 166, 10, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pid.includes('ina2') || pid.includes('ads1115') || pid.includes('hx711')) {
      for (let i = 0; i < 4; i += 1) {
        const bh = 8 + ((i + 1) * 7 + Math.round(ratio * 14)) % 28;
        ctx.fillStyle = i === 0 ? '#34D399' : i === 1 ? '#38BDF8' : i === 2 ? '#FBBF24' : '#A78BFA';
        ctx.fillRect(42 + i * 44, 188 - bh, 28, bh);
      }
    } else {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const pts = 22;
      for (let i = 0; i < pts; i += 1) {
        const px = 30 + (i / (pts - 1)) * (S - 60);
        const wave = Math.sin(i * 0.65 + (seed & 0xff) * 0.1 + ratio * 4) * 10 + Math.cos(i * 1.1) * 4;
        const py = 171 - (ratio - 0.5) * 14 - wave;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (
    mode === 'widget_live' &&
    (qtClass === 'QPushButton' || qtClass === 'QToolButton' || qtClass === 'QHardwareButton')
  ) {
    // Tactile beveled 3D Qt<T> Push Button front face
    const pressOffset = opts.buttonPressed ? 4 : 0;
    // Recessed bezel shadow
    drawRoundedBox(ctx, 26, 104, S - 52, 72, 14);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Button bottom skirt (gives 3D depth)
    drawRoundedBox(ctx, 32, 114, S - 64, 56, 12);
    ctx.fillStyle = opts.buttonPressed ? '#082F49' : '#0369A1';
    ctx.fill();

    // Raised tactile keycap
    drawRoundedBox(ctx, 32, 108 + pressOffset, S - 64, 54, 12);
    const btnGrad = ctx.createLinearGradient(0, 108 + pressOffset, 0, 162 + pressOffset);
    btnGrad.addColorStop(0, opts.buttonPressed ? '#7DD3FC' : accent);
    btnGrad.addColorStop(1, '#0284C7');
    ctx.fillStyle = btnGrad;
    ctx.fill();
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Specular highlight bar
    drawRoundedBox(ctx, 44, 114 + pressOffset, S - 88, 10, 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.fill();

    ctx.fillStyle = '#020617';
    ctx.font = '800 20px "DM Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(liveLabel.slice(0, 12), S / 2, 138 + pressOffset);
    ctx.textAlign = 'left';

    ctx.fillStyle = opts.buttonPressed ? '#34D399' : '#94A3B8';
    ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      opts.buttonPressed
        ? 'PRESSED · onClick()'
        : (opts.linkedWidget?.action || holon?.onChangeExpr || 'onClick()').slice(0, 26),
      28,
      190
    );
  } else if (mode === 'widget_live' && (qtClass === 'QSlider' || qtClass === 'QProgressBar')) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(qtClass === 'QSlider' ? 'SLIDER' : 'PROGRESS', 28, 108);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(`${Math.round(ratio * 100)}%`, S - 28, 108);
    ctx.textAlign = 'left';

    drawRoundedBox(ctx, 28, 134, S - 56, qtClass === 'QProgressBar' ? 28 : 12, 6);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    const fillW = Math.max(12, (S - 56) * ratio);
    drawRoundedBox(ctx, 28, 134, fillW, qtClass === 'QProgressBar' ? 28 : 12, 6);
    ctx.fillStyle = accent;
    ctx.fill();
    if (qtClass === 'QSlider') {
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(28 + fillW, 140, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`val: ${liveValue}`.slice(0, 22), 28, 182);
  } else if (mode === 'widget_live' && (qtClass === 'QDial' || qtClass === 'QServoGauge')) {
    const cx = S / 2;
    const cy = 144;
    const r = 38;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();
    const ang = Math.PI * 0.75 + Math.PI * 1.5 * ratio;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, ang);
    ctx.stroke();
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * (r - 6), cy + Math.sin(ang) * (r - 6));
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 15px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(liveValue).slice(0, 8), cx, 194);
    ctx.textAlign = 'left';
  } else if (mode === 'widget_live' && (qtClass === 'QCheckBox' || qtClass === 'QRadioButton')) {
    const checked = /^(1|true|on|yes|active|high)$/i.test(String(liveValue).trim());
    const bx = 34;
    const by = 122;
    if (qtClass === 'QRadioButton') {
      ctx.beginPath();
      ctx.arc(bx + 18, by + 18, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();
      if (checked) {
        ctx.beginPath();
        ctx.arc(bx + 18, by + 18, 9, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
      }
    } else {
      drawRoundedBox(ctx, bx, by, 36, 36, 7);
      ctx.fillStyle = checked ? accent : '#0F172A';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();
      if (checked) {
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(bx + 8, by + 18);
        ctx.lineTo(bx + 15, by + 26);
        ctx.lineTo(bx + 28, by + 10);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 18px "DM Sans", system-ui, sans-serif';
    ctx.fillText(liveLabel.slice(0, 12), bx + 50, by + 18);
    ctx.fillStyle = checked ? '#34D399' : '#94A3B8';
    ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(checked ? 'STATE: ON' : 'STATE: OFF', bx + 50, by + 38);
  } else if (mode === 'widget_live' && qtClass === 'QToggleSwitch') {
    const on = /^(1|true|on|yes|active|high)$/i.test(String(liveValue).trim());
    drawRoundedBox(ctx, 56, 122, 144, 46, 23);
    ctx.fillStyle = on ? '#059669' : '#1E293B';
    ctx.fill();
    ctx.strokeStyle = on ? '#6EE7B7' : '#475569';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(on ? 177 : 79, 145, 17, 0, Math.PI * 2);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.fillStyle = on ? '#A7F3D0' : '#94A3B8';
    ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(on ? 'ON' : 'OFF', S / 2, 190);
    ctx.textAlign = 'left';
  } else if (mode === 'widget_live' && (qtClass === 'QChartView' || qtClass === 'QSparkline')) {
    const bars = [0.28, 0.52, 0.4, 0.72, 0.62, 0.88];
    bars.forEach((b, i) => {
      const bh = Math.round(b * 76);
      ctx.fillStyle = i === bars.length - 1 ? '#34D399' : accent;
      ctx.fillRect(36 + i * 31, 184 - bh, 22, bh);
    });
  } else if (mode === 'widget_live' && qtClass === 'QCalendarWidget') {
    ctx.fillStyle = accent;
    ctx.fillRect(36, 102, S - 72, 22);
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        ctx.fillStyle = r === 1 && c === 3 ? '#38BDF8' : '#1E293B';
        ctx.fillRect(40 + c * 30, 130 + r * 20, 24, 15);
      }
    }
  } else if (mode === 'widget_live' && qtClass === 'QColorPicker') {
    const hues = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#06B6D4', '#3B82F6', '#A855F7'];
    hues.forEach((hex, idx) => {
      ctx.fillStyle = hex;
      ctx.fillRect(32 + idx * 28, 124, 24, 44);
    });
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(String(liveValue).slice(0, 14), 34, 186);
  } else if (mode === 'widget_live' && (qtClass === 'QTableWidget' || qtClass === 'QListWidget' || qtClass === 'QTreeWidget')) {
    for (let r = 0; r < 4; r += 1) {
      ctx.fillStyle = r === 0 ? `${accent}44` : '#0F172A';
      ctx.fillRect(32, 102 + r * 23, S - 64, 19);
      const indent = qtClass === 'QTreeWidget' ? r * 14 : 0;
      ctx.fillStyle = r === 0 ? '#E2E8F0' : '#94A3B8';
      ctx.fillRect(40 + indent, 109 + r * 23, qtClass === 'QTableWidget' ? 68 : 112 - indent, 5);
      if (qtClass === 'QTableWidget') {
        ctx.fillStyle = '#34D399';
        ctx.fillRect(140, 109 + r * 23, 56, 5);
      }
    }
  } else if (mode === 'widget_live' && (qtClass === 'QTabWidget' || qtClass === 'QComboBox')) {
    const tabs = ['MAIN', 'LOG', 'IO'];
    tabs.forEach((t, i) => {
      ctx.fillStyle = i === 0 ? accent : '#1E293B';
      ctx.fillRect(32 + i * 64, 104, 60, 24);
      ctx.fillStyle = i === 0 ? '#020617' : '#CBD5E1';
      ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(t, 44 + i * 64, 117);
    });
    drawRoundedBox(ctx, 32, 134, S - 64, 52, 6);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(String(liveValue).slice(0, 16), 44, 160);
  } else if (mode === 'widget_live' && (qtClass === 'QLCDNumber' || qtClass === 'QDialog' || qtClass === 'QMessageBox')) {
    if (qtClass === 'QLCDNumber') {
      ctx.fillStyle = '#042F2E';
      ctx.fillRect(28, 108, S - 56, 72);
      ctx.fillStyle = '#34D399';
      ctx.font = '800 36px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(String(liveValue).slice(0, 7), S - 40, 145);
      ctx.textAlign = 'left';
    } else {
      ctx.fillStyle = qtClass === 'QMessageBox' ? '#D97706' : '#7C3AED';
      ctx.fillRect(30, 104, S - 60, 24);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(liveLabel.slice(0, 16), 40, 117);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(30, 128, S - 60, 58);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(String(liveValue).slice(0, 18), 40, 152);
    }
  } else if (mode === 'widget_live' && qtClass === 'QStatusLed') {
    const lit = /^(1|true|on|yes|active|high)$/i.test(String(liveValue).trim());
    const cx = S / 2;
    const cy = 136;
    if (lit) {
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 46);
      glow.addColorStop(0, `${accent}AA`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = lit ? accent : '#1E293B';
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = lit ? '#34D399' : '#94A3B8';
    ctx.font = '800 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(lit ? 'HIGH · ON' : 'LOW · OFF', cx, 184);
    ctx.textAlign = 'left';
  } else if (mode === 'widget_live') {
    // Crisp dark LCD / readout preview bezel for QLCDNumber / QLineEdit / QLabel / Qt<T>
    drawRoundedBox(ctx, 26, 102, S - 52, 58, 6);
    ctx.fillStyle = '#052E16';
    ctx.fill();
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#6EE7B7';
    ctx.font = '800 30px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(liveValue).slice(0, 9), S - 36, 132);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 11.5px "DM Sans", system-ui, sans-serif';
    const purposeLines = wrapLines(ctx, st?.purpose || qtClass || 'Qt<T> Control', S - 56, 1);
    ctx.fillText(purposeLines[0] || 'Qt<T> Control', 28, 182);
  } else {
    // CODE BLOCKS: Front face describing the `()` S-expression tree & logic
    const sexpr = buildBlockSexprLines(opts.blockId, {
      label: liveLabel,
      lispSnippet: opts.lispSnippet || holon?.onChangeExpr,
      asmSnippet: opts.asmSnippet,
      atomSummary: opts.atomSummary,
      epochT: opts.epochT,
      coordTag: opts.coordTag,
    });

    // Mini `()` cons-tree glyph in top-right corner of the card
    const tx = 202;
    const ty = 114;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - 16, ty + 20);
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + 16, ty + 20);
    ctx.stroke();
    [
      [tx, ty, accent],
      [tx - 16, ty + 20, '#38BDF8'],
      [tx + 16, ty + 20, '#34D399'],
    ].forEach(([nx, ny, col]) => {
      ctx.beginPath();
      ctx.arc(nx as number, ny as number, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = col as string;
      ctx.fill();
    });

    ctx.fillStyle = accent;
    ctx.font = '800 12px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(sexpr.headline.slice(0, 18), 26, 108);

    // Indented S-expression code lines
    ctx.font = '600 11.5px "JetBrains Mono", ui-monospace, monospace';
    sexpr.lines.slice(0, 4).forEach((ln, idx) => {
      ctx.fillStyle = idx === 0 ? '#E2E8F0' : idx === 1 ? '#FDE68A' : '#94A3B8';
      ctx.fillText(ln.slice(0, 26), 26, 132 + idx * 17);
    });
  }

  // Bottom deterministic signature & change footer
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  if (mode === 'code_sexpr') {
    ctx.fillText(`${palette.short} · q${palette.quadbit.toString(2).padStart(2, '0')}`, 20, 224);
  } else {
    const prevClip = (st?.prevValue ?? '()').slice(0, 6);
    ctx.fillText(`${prevClip}→${String(liveValue).slice(0, 7)}`, 20, 224);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.fillText(st?.signature || `0x${(seed & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`, S - 20, 224);
  ctx.textAlign = 'left';

  ctx.restore();
}

export function makeHolonSelfStateTexture(
  meta: HolonBlockMeta,
  maxAniso: number,
  linkedWidget?: QtCanvasWidget,
  extra?: Partial<BlockFrontFaceOptions>
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  paintBlockFrontFace(c, {
    blockId: extra?.blockId ?? (meta.group === 'ui' || meta.group === 'sensor' ? 2 : 3),
    holon: meta,
    linkedWidget,
    faceMode: extra?.faceMode,
    epochT: extra?.epochT,
    coordTag: extra?.coordTag,
    lispSnippet: extra?.lispSnippet,
    asmSnippet: extra?.asmSnippet,
    atomSummary: extra?.atomSummary,
    appName: extra?.appName,
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Assemble a composite, bounded 3D holon `THREE.Group` for the requested
 * `morphShape`. The returned group's primary raycast target carries the caller's
 * `userData` (`kind: 'block'`, coord, `blockId`, `isHolon: true`).
 */
export function buildHolonMorphGroup(
  meta: HolonBlockMeta,
  pool: HolonMorphGeometryPool,
  faceTexture: THREE.CanvasTexture,
  isSelected: boolean,
  isDark: boolean,
  castShadow: boolean,
  receiveShadow: boolean,
  pickUserData: Record<string, unknown>
): THREE.Group {
  const group = new THREE.Group();
  const shape: HolonMorphShape = meta.morphShape || 'cube';
  const accent = new THREE.Color(meta.selfState.accentHex || meta.accentHex || '#0EA5E9');

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x1e293b : 0x334155,
    roughness: 0.42,
    metalness: 0.58,
    emissive: isSelected ? accent : new THREE.Color(0x000000),
    emissiveIntensity: isSelected ? 0.32 : 0.04,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: isSelected ? 0.65 : 0.22,
    roughness: 0.28,
    metalness: 0.72,
  });

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTexture,
    roughness: 0.34,
    metalness: 0.12,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: faceTexture,
    emissiveIntensity: 0.18,
  });

  const addOwned = (mesh: THREE.Mesh, ownsMat: boolean) => {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.userData = { ownsGeo: false, ownsMat };
    group.add(mesh);
    return mesh;
  };

  if (shape === 'cube') {
    const cube = addOwned(new THREE.Mesh(pool.cube, faceMat), true);
    cube.userData = { ...pickUserData, ownsGeo: false, ownsMat: true };
    bodyMat.dispose();
    accentMat.dispose();
  } else if (shape === 'dome') {
    addOwned(new THREE.Mesh(pool.domePlinth, bodyMat), true).position.set(0, -0.30, 0);
    addOwned(new THREE.Mesh(pool.domeCap, accentMat), true).position.set(0, -0.13, 0);
    const front = new THREE.Mesh(pool.facePlateWide, faceMat);
    front.position.set(0, -0.02, 0.44);
    addOwned(front, true);
  } else if (shape === 'cylinder') {
    addOwned(new THREE.Mesh(pool.cylinderBody, bodyMat), true).position.set(0, -0.06, 0);
    addOwned(new THREE.Mesh(pool.cylinderCap, accentMat), true).position.set(0, 0.37, 0);
    const topFace = new THREE.Mesh(pool.facePlateMini, faceMat);
    topFace.position.set(0, 0.42, 0);
    topFace.rotation.x = -Math.PI / 2;
    addOwned(topFace, true);
    const front = new THREE.Mesh(pool.facePlateWide, faceMat);
    front.position.set(0, -0.06, 0.435);
    front.scale.set(0.86, 0.92, 1);
    front.userData = { ownsGeo: false, ownsMat: false };
    group.add(front);
  } else if (shape === 'hex_prism') {
    addOwned(new THREE.Mesh(pool.hexCore, bodyMat), true).position.set(0, 0, 0);
    const cTop = addOwned(new THREE.Mesh(pool.hexCollar, accentMat), true);
    cTop.position.set(0, 0.40, 0);
    const cBot = new THREE.Mesh(pool.hexCollar, accentMat);
    cBot.position.set(0, -0.40, 0);
    cBot.castShadow = castShadow;
    cBot.receiveShadow = receiveShadow;
    cBot.userData = { ownsGeo: false, ownsMat: false };
    group.add(cBot);
    const topFace = new THREE.Mesh(pool.facePlateMini, faceMat);
    topFace.position.set(0, 0.44, 0);
    topFace.rotation.x = -Math.PI / 2;
    addOwned(topFace, true);
    const front = new THREE.Mesh(pool.facePlateMini, faceMat);
    front.position.set(0, 0, 0.41);
    front.userData = { ownsGeo: false, ownsMat: false };
    group.add(front);
  } else if (shape === 'octa_crystal') {
    addOwned(new THREE.Mesh(pool.octaBase, bodyMat), true).position.set(0, -0.39, 0);
    const gem = addOwned(new THREE.Mesh(pool.octaGem, accentMat), true);
    gem.position.set(0, 0.06, 0);
    const front = new THREE.Mesh(pool.facePlateMini, faceMat);
    front.position.set(0, 0.05, 0.40);
    front.scale.set(0.9, 0.9, 1);
    addOwned(front, true);
  } else if (shape === 'capsule_pill') {
    addOwned(new THREE.Mesh(pool.capsuleDock, bodyMat), true).position.set(0, -0.34, 0);
    const pill = addOwned(new THREE.Mesh(pool.capsulePill, accentMat), true);
    pill.rotation.z = Math.PI / 2;
    pill.position.set(0, 0.02, 0);
    const front = new THREE.Mesh(pool.facePlateWide, faceMat);
    front.position.set(0, 0.04, 0.36);
    front.scale.set(0.92, 0.88, 1);
    addOwned(front, true);
  } else if (shape === 'wedge_console') {
    addOwned(new THREE.Mesh(pool.wedgeBody, bodyMat), true).position.set(0, 0, 0);
    const screen = new THREE.Mesh(pool.facePlateSq, faceMat);
    screen.position.set(0, 0.14, 0.24);
    screen.rotation.x = -0.68;
    addOwned(screen, true);
    accentMat.dispose();
  } else if (shape === 'stacked_plates') {
    addOwned(new THREE.Mesh(pool.plateBottom, bodyMat), true).position.set(0, -0.34, 0);
    const mid = new THREE.Mesh(pool.plateMid, accentMat);
    mid.position.set(0, -0.04, 0);
    mid.castShadow = castShadow;
    mid.receiveShadow = receiveShadow;
    mid.userData = { ownsGeo: false, ownsMat: true };
    group.add(mid);
    const top = new THREE.Mesh(pool.plateTop, bodyMat);
    top.position.set(0, 0.26, 0);
    top.castShadow = castShadow;
    top.receiveShadow = receiveShadow;
    top.userData = { ownsGeo: false, ownsMat: false };
    group.add(top);
    const topFace = new THREE.Mesh(pool.facePlateMini, faceMat);
    topFace.position.set(0, 0.36, 0);
    topFace.rotation.x = -Math.PI / 2;
    addOwned(topFace, true);
    const front = new THREE.Mesh(pool.facePlateWide, faceMat);
    front.position.set(0, -0.03, 0.45);
    front.scale.set(0.9, 0.92, 1);
    front.userData = { ownsGeo: false, ownsMat: false };
    group.add(front);
  } else if (shape === 'torus_ring') {
    addOwned(new THREE.Mesh(pool.torusBase, bodyMat), true).position.set(0, -0.38, 0);
    addOwned(new THREE.Mesh(pool.torusRing, accentMat), true).position.set(0, 0.06, 0);
    const core = new THREE.Mesh(pool.facePlateMini, faceMat);
    core.position.set(0, 0.06, 0.14);
    core.scale.set(0.76, 0.76, 1);
    addOwned(core, true);
  }

  // Tactile 3D bezel accents for morphed Qt<T> push buttons and sensors (strictly inside [-0.47, 0.47]^3)
  const qtClass = meta.linkedQtClass || '';
  if (qtClass === 'QPushButton' || qtClass === 'QToolButton' || qtClass === 'QHardwareButton') {
    const capGeo = new THREE.BoxGeometry(0.46, 0.16, 0.08);
    const capMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.42,
    });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(0, -0.02, 0.42);
    cap.castShadow = castShadow;
    cap.userData = { ownsGeo: true, ownsMat: true };
    group.add(cap);
  } else if (meta.group === 'sensor' || qtClass.includes('Sensor') || qtClass.includes('Potentiometer')) {
    const bezelGeo = new THREE.TorusGeometry(0.14, 0.028, 10, 20);
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.22,
      metalness: 0.85,
    });
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.position.set(0, 0.30, 0.30);
    bezel.userData = { ownsGeo: true, ownsMat: true };
    group.add(bezel);
  }

  // Always add an invisible bounded hit proxy for consistent raycasting / face-normal placement
  if (shape !== 'cube') {
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = new THREE.Mesh(pool.hitProxy, proxyMat);
    proxy.userData = { ...pickUserData, ownsGeo: false, ownsMat: true };
    group.add(proxy);
  }

  return group;
}
