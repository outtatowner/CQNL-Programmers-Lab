import * as THREE from 'three';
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
 * Paint a unique 256x256 `self.state` CanvasTexture for a holon block face.
 * Names the holon, states its exact purpose, displays live `self.state` output
 * + onChange count, and adds a deterministic visual signature band so nearby
 * holons are immediately distinguishable from each other.
 */
export function makeHolonSelfStateTexture(
  meta: HolonBlockMeta,
  maxAniso: number
): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const st = meta.selfState;
  const accent = st.accentHex || meta.accentHex || '#0EA5E9';

  const bgByGroup: Record<HolonBlockMeta['group'], string> = {
    sensor: '#082633',
    ui: '#0F1C34',
    lisp: '#261408',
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

  // Base face
  ctx.fillStyle = bgByGroup[meta.group] ?? '#0F172A';
  ctx.fillRect(0, 0, S, S);

  // Outer semantic border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, S - 12, S - 12);

  // Top header ribbon naming the holon
  ctx.fillStyle = accent;
  ctx.fillRect(14, 14, S - 28, 46);
  ctx.fillStyle = '#020617';
  ctx.font = '800 22px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  const nameClip = st.holonName.length > 13 ? `${st.holonName.slice(0, 12)}…` : st.holonName;
  ctx.fillText(nameClip, 22, 37);

  // Group + Status strip
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(14, 62, S - 28, 24);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`${groupTag[meta.group]} · ${st.morphShape.replace('_', ' ')}`, 22, 74);
  ctx.fillStyle = statusColor[st.status];
  ctx.textAlign = 'right';
  ctx.fillText(st.status, S - 22, 74);
  ctx.textAlign = 'left';

  // Exact purpose block (wrapped cleanly)
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 14px "DM Sans", system-ui, sans-serif';
  const purposeLines = wrapLines(ctx, st.purpose, S - 44, 2);
  purposeLines.forEach((ln, i) => {
    ctx.fillText(ln, 22, 102 + i * 18);
  });

  // Live self.state value bay
  ctx.fillStyle = '#020617';
  ctx.fillRect(18, 134, S - 36, 62);
  ctx.strokeStyle = statusColor[st.status];
  ctx.lineWidth = 2.5;
  ctx.strokeRect(18, 134, S - 36, 62);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`self.state  #${st.onChangeCount}`, 28, 148);
  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.fillText(st.signature, S - 28, 148);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 28px "JetBrains Mono", ui-monospace, monospace';
  const outStr = st.lastOutput.length > 12 ? `${st.lastOutput.slice(0, 11)}…` : st.lastOutput;
  ctx.fillText(outStr, 28, 176);

  // Deterministic visual fingerprint barcode along bottom edge (distinguishes neighboring holons)
  const hexSeed = parseInt(st.signature.replace(/[^0-9A-Fa-f]/g, ''), 16) || 0x5a5a;
  const barCount = 16;
  const barW = (S - 36) / barCount;
  for (let i = 0; i < barCount; i += 1) {
    const bit = (hexSeed >> i) & 1;
    ctx.fillStyle = bit ? accent : statusColor[st.status];
    ctx.globalAlpha = bit ? 0.92 : 0.24;
    ctx.fillRect(18 + i * barW, 206, Math.max(3, barW - 3), bit ? 28 : 14);
  }
  ctx.globalAlpha = 1;

  // Footer delta marker
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
  const prevClip = st.prevValue.length > 8 ? `${st.prevValue.slice(0, 7)}…` : st.prevValue;
  ctx.fillText(`onChange: ${prevClip} → ${st.value.slice(0, 8)}`, 22, 238);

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
