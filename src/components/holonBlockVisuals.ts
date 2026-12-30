import * as THREE from 'three';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import type { HolonBlockMeta, HolonMorphShape } from '../engine/voxel_world';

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

export function makeHolonSelfStateTexture(
  meta: HolonBlockMeta,
  maxAniso: number,
  linkedWidget?: QtCanvasWidget
): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const st = meta.selfState;
  const accent = st.accentHex || meta.accentHex || '#0EA5E9';

  const bgByGroup: Record<HolonBlockMeta['group'], string> = {
    sensor: '#061A24',
    ui: '#0B1629',
    lisp: '#1D1107',
  };
  const groupTag: Record<HolonBlockMeta['group'], string> = {
    sensor: 'SENSOR',
    ui: 'Qt<T>',
    lisp: 'LISP',
  };
  const statusColor: Record<typeof st.status, string> = {
    NOMINAL: '#34D399',
    CHANGED: '#38BDF8',
    CLAMPED: '#FBBF24',
    ALERT: '#FB7185',
  };

  const liveValue = linkedWidget?.value || st.lastOutput || st.value || '()';
  const liveLabel = linkedWidget?.label || st.holonName;
  const qtClass = linkedWidget?.qtClass || meta.linkedQtClass || '';
  const unit = linkedWidget?.unit || '';
  const pinStr = linkedWidget?.pins?.length ? `GPIO ${linkedWidget.pins.join(',')}` : '';
  const ratio = parseNumericRatio(liveValue, 0.58);
  const seed = parseInt(st.signature.replace(/[^0-9A-Fa-f]/g, ''), 16) || 0x5a5a;

  // Base face
  ctx.fillStyle = bgByGroup[meta.group] ?? '#0F172A';
  ctx.fillRect(0, 0, S, S);

  // Subtle corner grid for crisp instrument look
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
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

  // Status + class/pin strip
  ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
  ctx.fillRect(12, 54, S - 24, 24);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(
    `${qtClass || groupTag[meta.group]}${pinStr ? ` · ${pinStr}` : ''}`.slice(0, 24),
    20,
    66
  );
  ctx.fillStyle = statusColor[st.status];
  ctx.textAlign = 'right';
  ctx.fillText(st.status, S - 20, 66);
  ctx.textAlign = 'left';

  // Live Preview Card Body (x:18..238, y:86..204)
  drawRoundedBox(ctx, 16, 86, S - 32, 118, 10);
  ctx.fillStyle = '#020617';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (meta.group === 'sensor' || qtClass.includes('Sensor') || qtClass.includes('Potentiometer')) {
    // Live Sensor Preview Card: sparkline waveform + numeric readout + status bar
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('LIVE SENSOR', 28, 102);
    ctx.fillStyle = statusColor[st.status];
    ctx.beginPath();
    ctx.arc(S - 32, 102, 5, 0, Math.PI * 2);
    ctx.fill();

    // Big live readout
    const dispVal = `${liveValue}${unit && !String(liveValue).includes(unit) ? unit : ''}`.slice(0, 9);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 30px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(dispVal, 28, 130);

    // Live oscilloscope sparkline strip
    drawRoundedBox(ctx, 26, 150, S - 52, 42, 6);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.08)';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    const pts = 20;
    for (let i = 0; i < pts; i += 1) {
      const px = 30 + (i / (pts - 1)) * (S - 60);
      const wave = Math.sin(i * 0.65 + (seed & 0xff) * 0.1 + ratio * 4) * 10 + Math.cos(i * 1.1) * 4;
      const py = 171 - (ratio - 0.5) * 14 - wave;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (qtClass === 'QPushButton' || qtClass === 'QToolButton' || qtClass === 'QHardwareButton') {
    // Tactile Qt<T> Button Preview
    drawRoundedBox(ctx, 30, 108, S - 60, 62, 12);
    const btnGrad = ctx.createLinearGradient(0, 108, 0, 170);
    btnGrad.addColorStop(0, accent);
    btnGrad.addColorStop(1, '#0369A1');
    ctx.fillStyle = btnGrad;
    ctx.fill();
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#020617';
    ctx.font = '800 22px "DM Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(liveLabel.slice(0, 12), S / 2, 140);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText((linkedWidget?.action || st.value || 'onClick()').slice(0, 26), 28, 188);
  } else if (qtClass === 'QSlider' || qtClass === 'QProgressBar') {
    // Track + active bar + thumb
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
  } else if (qtClass === 'QDial' || qtClass === 'QServoGauge') {
    // Rotary dial gauge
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
  } else if (qtClass === 'QCheckBox' || qtClass === 'QRadioButton') {
    const checked = /^(1|true|on|yes|active)$/i.test(String(liveValue).trim());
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
  } else if (meta.group === 'ui' || qtClass === 'QLCDNumber' || qtClass === 'QLineEdit') {
    // Crisp dark LCD / readout preview bezel
    drawRoundedBox(ctx, 26, 102, S - 52, 58, 6);
    ctx.fillStyle = '#052E16';
    ctx.fill();
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#6EE7B7';
    ctx.font = '800 32px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(liveValue).slice(0, 9), S - 36, 132);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
    const purposeLines = wrapLines(ctx, st.purpose, S - 56, 1);
    ctx.fillText(purposeLines[0] || qtClass || 'Qt<T> Control', 28, 182);
  } else {
    // Lisp / handler logic card
    ctx.fillStyle = '#FBBF24';
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`(. lisp)  #${st.onChangeCount}`, 28, 104);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 22px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(String(liveValue).slice(0, 12), 28, 134);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText((meta.onChangeExpr || '(emit 0)').slice(0, 24), 28, 168);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 11px "DM Sans", system-ui, sans-serif';
    const pl = wrapLines(ctx, st.purpose, S - 56, 1);
    ctx.fillText(pl[0] || '', 28, 190);
  }

  // Bottom deterministic signature & change footer
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  const prevClip = st.prevValue.length > 7 ? `${st.prevValue.slice(0, 6)}…` : st.prevValue;
  ctx.fillText(`${prevClip}→${String(liveValue).slice(0, 7)}`, 20, 224);
  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.fillText(st.signature, S - 20, 224);
  ctx.textAlign = 'left';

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

  // Always add an invisible bounded hit proxy for consistent raycasting / face-normal placement
  if (shape !== 'cube') {
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = new THREE.Mesh(pool.hitProxy, proxyMat);
    proxy.userData = { ...pickUserData, ownsGeo: false, ownsMat: true };
    group.add(proxy);
  }

  return group;
}
