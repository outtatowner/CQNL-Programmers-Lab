import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ExplodedBlockCoord } from '../engine/mc5d_block_modal';
import {
  getVoxel,
  inBounds4D,
  VOXEL_EPOCHS,
  VOXEL_GRID,
  type PhysicalResolutionReport,
  type TautologicalResolutionReport,
  type VoxelBlockId,
  type VoxelWorld,
} from '../engine/voxel_world';
import { QUADBIT_PLANE_NAMES } from '../engine/quadbit_5d';
import type { HwaFlowNode } from '../engine/hwa_recursive_flow';

export type VoxelViewMode = 'edit3dt' | 'strata4d' | 'fold5d';

interface FloorHitRect {
  nodeId: string;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

interface VoxelMinecraftStageProps {
  world: VoxelWorld;
  activeT: 0 | 1 | 2 | 3;
  viewMode: VoxelViewMode;
  selectedTool: VoxelBlockId;
  showGhosts: boolean;
  showOverlays: boolean;
  theme: 'light' | 'dark';
  physicalReport: PhysicalResolutionReport;
  tautReport: TautologicalResolutionReport;
  activeFlowNode?: HwaFlowNode;
  flowTrail?: ReadonlyArray<HwaFlowNode>;
  onPlaceVoxel: (t: 0 | 1 | 2 | 3, x: number, y: number, z: number, blockId: VoxelBlockId) => void;
  onBreakVoxel: (t: 0 | 1 | 2 | 3, x: number, y: number, z: number) => void;
  onSelectEpoch: (t: 0 | 1 | 2 | 3) => void;
  onDrillFlowNode?: (nodeId: string) => void;
  onExplodeBlock?: (coord: ExplodedBlockCoord) => void;
}

const VOXEL_STEP = 1.04; // slight crisp architectural seam between cubes
const HALF_EXTENT = ((VOXEL_GRID - 1) * VOXEL_STEP) / 2;

function localToWorld(x: number, y: number, z: number, originX = 0, originY = 0, originZ = 0): [number, number, number] {
  return [
    originX + x * VOXEL_STEP - HALF_EXTENT,
    originY + y * VOXEL_STEP + 0.5,
    originZ + z * VOXEL_STEP - HALF_EXTENT,
  ];
}

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const s = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '').toLowerCase();
      if (/swiftshader|llvmpipe|software|mesa offscreen|subzero/.test(s)) return true;
    }
    const base = String(gl.getParameter(gl.RENDERER) ?? '').toLowerCase();
    return /swiftshader|llvmpipe|software/.test(base);
  } catch {
    return false;
  }
}

// Crisp 16x16 procedural pixel-art voxel textures (zero external 404 assets)
function makeVoxelTexture(blockId: VoxelBlockId, maxAniso: number): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const px = 4; // 16x16 pixel grid

  const hash = (x: number, y: number, seed: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  for (let gy = 0; gy < 16; gy += 1) {
    for (let gx = 0; gx < 16; gx += 1) {
      const edge = gx === 0 || gy === 0 || gx === 15 || gy === 15;
      const inner = gx === 1 || gy === 1 || gx === 14 || gy === 14;
      const n = hash(gx, gy, blockId);
      let color = '#888';

      if (blockId === 1) {
        // Origin Stone () — chiseled warm stone with subtle () ring
        const shade = 128 + Math.floor((n - 0.5) * 28);
        color = edge ? '#5B6472' : inner ? '#A7B2C2' : `rgb(${shade},${shade + 6},${shade + 14})`;
        if ((gx === 5 || gx === 10) && gy >= 5 && gy <= 10) color = '#E2E8F0';
      } else if (blockId === 2) {
        // Qt<T> Glass — sky translucent pane with crisp bevel frame
        color = edge ? '#0284C7' : inner ? '#BAE6FD' : (gx + gy === 10 || gx + gy === 11) ? '#E0F2FE' : '#38BDF8';
      } else if (blockId === 3) {
        // Lisp Copper — hammered amber copper + rune line
        const r = 205 + Math.floor((n - 0.5) * 32);
        const g = 118 + Math.floor((n - 0.5) * 28);
        const b = 30 + Math.floor((n - 0.5) * 18);
        color = edge ? '#78350F' : inner ? '#FCD34D' : `rgb(${r},${g},${b})`;
        if (gy === 7 && gx >= 4 && gx <= 11) color = '#FEF3C7';
        if (gx === 7 && gy >= 4 && gy <= 11) color = '#FEF3C7';
      } else if (blockId === 4) {
        // ASM Obsidian — dark indigo-slate carved compute block
        const v = 54 + Math.floor((n - 0.5) * 22);
        color = edge ? '#1E1B4B' : inner ? '#6366F1' : `rgb(${v},${v - 4},${v + 38})`;
        if (Math.abs(gx - 7.5) + Math.abs(gy - 7.5) <= 2.6) color = '#A5B4FC';
      } else if (blockId === 5) {
        // 6NF Amber — warm crimson-rose temporal strata layers
        const band = gy % 4 === 0 ? 18 : 0;
        const r = Math.min(255, 200 + band + Math.floor((n - 0.5) * 22));
        const g = Math.min(255, 42 + band + Math.floor((n - 0.5) * 18));
        const b = Math.min(255, 88 + Math.floor((n - 0.5) * 22));
        color = edge ? '#881337' : inner ? '#FDA4AF' : `rgb(${r},${g},${b})`;
      } else if (blockId === 6) {
        // T* Tautology Beacon — radiant emerald crystal diamond
        const d = Math.abs(gx - 7.5) + Math.abs(gy - 7.5);
        color = edge ? '#065F46' : inner ? '#6EE7B7' : d < 3.5 ? '#ECFDF5' : d < 6 ? '#34D399' : '#10B981';
      }

      ctx.fillStyle = color;
      ctx.fillRect(gx * px, gy * px, px, px);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function makeLabelTexture(text: string, sub: string, isDark: boolean, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isDark ? 'rgba(11, 17, 30, 0.92)' : 'rgba(255, 255, 255, 0.95)';
  ctx.beginPath();
  ctx.roundRect(3, 3, 250, 66, 12);
  ctx.fill();
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
  ctx.font = '700 26px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 18, 28);

  ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
  ctx.font = '600 17px "DM Sans", system-ui, sans-serif';
  ctx.fillText(sub, 18, 52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paint the live `(. asm (. lisp ())))` flow diagram directly onto the 3D floor
 * beneath the voxels and return normalized UV hit-boxes for recursive click-in.
 */
function makeFlowFloorTexture(
  node: HwaFlowNode,
  trail: ReadonlyArray<HwaFlowNode>,
  isDark: boolean,
  maxAniso: number
): { texture: THREE.CanvasTexture; hitRects: FloorHitRect[] } {
  const W = 1536;
  const H = 960;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Background slab
  ctx.fillStyle = isDark ? '#0D1526' : '#F4F8FC';
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural blueprint grid
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= W; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy <= H; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Outer perimeter accent frame
  ctx.strokeStyle = node.isTerminalOrigin ? '#10B981' : isDark ? '#0EA5E9' : '#0284C7';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  // Top breadcrumb banner (rear band behind voxel baseplates)
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  ctx.fillRect(28, 28, W - 56, 66);
  ctx.strokeStyle = isDark ? '#1E293B' : '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, 66);

  const crumb = trail.length > 0 ? trail.map((t) => t.shortLabel).join('  ›  ') : node.shortLabel;
  ctx.fillStyle = node.isTerminalOrigin ? '#10B981' : isDark ? '#38BDF8' : '#0369A1';
  ctx.font = '700 26px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(`FLOOR FLOW  ·  ${crumb}`, 52, 61);

  const statusTag = node.isTerminalOrigin ? '() TERMINAL ORIGIN' : `${node.children.length} INCLUDED HWA · CLICK TO DRILL IN`;
  ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
  const tw = ctx.measureText(statusTag).width;
  ctx.fillStyle = node.isTerminalOrigin ? '#10B981' : isDark ? '#94A3B8' : '#475569';
  ctx.fillText(statusTag, W - 52 - tw, 61);

  // Middle Lisp + ASM flow panels (painted flanking/behind voxels so readable)
  const panelY = 114;
  const panelH = 470;
  const gap = 24;
  const panelW = (W - 56 - gap) / 2;

  const drawCodeCard = (x: number, heading: string, accent: string, lines: string[]) => {
    ctx.fillStyle = isDark ? 'rgba(9, 14, 24, 0.88)' : 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(x, panelY, panelW, panelH);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, panelY, panelW, panelH);

    ctx.fillStyle = accent;
    ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(heading, x + 22, panelY + 34);

    ctx.strokeStyle = isDark ? '#1E293B' : '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 18, panelY + 56);
    ctx.lineTo(x + panelW - 18, panelY + 56);
    ctx.stroke();

    ctx.fillStyle = isDark ? '#E2E8F0' : '#0F172A';
    ctx.font = '600 19px "JetBrains Mono", ui-monospace, monospace';
    lines.slice(0, 12).forEach((ln, i) => {
      const clipped = ln.length > 52 ? ln.slice(0, 51) + '…' : ln;
      ctx.fillText(clipped, x + 22, panelY + 86 + i * 31);
    });
  };

  drawCodeCard(28, '(. lisp  ; S-expression flow)', isDark ? '#818CF8' : '#4F46E5', node.lispLines);
  drawCodeCard(28 + panelW + gap, '(. asm   ; lowered instructions)', isDark ? '#38BDF8' : '#0284C7', node.asmLines);

  // Foreground clickable Included HWA cards (bottom strip directly in front of voxel islands!)
  const hitRects: FloorHitRect[] = [];
  const barY = 618;
  const barH = 304;
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(226, 232, 240, 0.72)';
  ctx.fillRect(28, barY, W - 56, barH);
  ctx.strokeStyle = isDark ? '#1E293B' : '#94A3B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, barY, W - 56, barH);

  ctx.fillStyle = isDark ? '#CBD5E1' : '#1E293B';
  ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(
    node.isTerminalOrigin
      ? '()  ·  IRREDUCIBLE ORIGIN REACHED  —  USE ↑ STEP UP OR ↺ ROOT HWA'
      : 'CLICK ANY INCLUDED HWA CARD ON FLOOR TO RECURSIVELY DRILL DOWN  →  ()',
    52,
    barY + 34
  );

  if (node.isTerminalOrigin || node.children.length === 0) {
    // Centered glowing () terminal seal on floor
    ctx.fillStyle = isDark ? 'rgba(16, 185, 129, 0.18)' : 'rgba(16, 185, 129, 0.15)';
    ctx.fillRect(W / 2 - 220, barY + 84, 440, 174);
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 6;
    ctx.strokeRect(W / 2 - 220, barY + 84, 440, 174);
    ctx.fillStyle = isDark ? '#6EE7B7' : '#047857';
    ctx.font = '700 84px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('()', W / 2, barY + 158);
    ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('FIXED-POINT · HALT', W / 2, barY + 220);
    ctx.textAlign = 'left';
  } else {
    const visible = node.children.slice(0, 6);
    const cols = visible.length;
    const cardGap = 22;
    const availW = W - 104;
    const cardW = Math.min(240, (availW - cardGap * (cols - 1)) / Math.max(1, cols));
    const totalRowW = cols * cardW + (cols - 1) * cardGap;
    const startX = (W - totalRowW) / 2;
    const cardY = barY + 76;
    const cardH = 192;

    visible.forEach((child, idx) => {
      const cx = startX + idx * (cardW + cardGap);
      ctx.fillStyle = isDark ? 'rgba(11, 18, 32, 0.96)' : 'rgba(255, 255, 255, 0.98)';
      ctx.fillRect(cx, cardY, cardW, cardH);
      ctx.strokeStyle = child.accentHex;
      ctx.lineWidth = 5;
      ctx.strokeRect(cx, cardY, cardW, cardH);

      // Badge pill
      ctx.fillStyle = child.accentHex;
      ctx.fillRect(cx + 16, cardY + 18, 86, 28);
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 15px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(child.badge.slice(0, 6), cx + 26, cardY + 32);

      // Title (clamped to card inner width so long names never overflow)
      ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
      ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
      const lbl = child.shortLabel.length > 14 ? child.shortLabel.slice(0, 13) + '…' : child.shortLabel;
      ctx.fillText(lbl, cx + 16, cardY + 90, cardW - 32);

      // Footer cue
      ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
      ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(
        child.isTerminalOrigin ? 'origin → halt' : `drill in (${child.children.length}) ↘`,
        cx + 16,
        cardY + 148,
        cardW - 32
      );

      // Arrow between cards
      if (idx < visible.length - 1) {
        const ax = cx + cardW + cardGap / 2;
        ctx.fillStyle = isDark ? '#38BDF8' : '#0284C7';
        ctx.font = '700 26px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('→', ax, cardY + cardH / 2);
        ctx.textAlign = 'left';
      }

      // Three.js PlaneGeometry UV: u=0 left, u=1 right, v=1 top (y=0), v=0 bottom (y=H)
      hitRects.push({
        nodeId: child.id,
        uMin: cx / W,
        uMax: (cx + cardW) / W,
        vMin: 1 - (cardY + cardH) / H,
        vMax: 1 - cardY / H,
      });
    });
  }

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAniso;
  texture.needsUpdate = true;
  return { texture, hitRects };
}

function disposeGroup(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material;
    if (Array.isArray(mat)) {
      mat.forEach((item) => {
        const std = item as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
        std.map?.dispose();
        item.dispose();
      });
    } else if (mat) {
      const std = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
      std.map?.dispose();
      mat.dispose();
    }
  });
}

function getEpochOrigin(viewMode: VoxelViewMode, t: number): [number, number, number] {
  if (viewMode === 'edit3dt') return [0, 0, 0];
  if (viewMode === 'strata4d') {
    const spacing = 5.9;
    return [(t - 1.5) * spacing, 0, 0];
  }
  // fold5d: vertical 5D monolith tower resting cleanly on ground (t=0 at y=0)
  return [0, t * 4.8, 0];
}

function getCameraPreset(
  viewMode: VoxelViewMode,
  aspect = 1.4
): { pos: [number, number, number]; target: [number, number, number] } {
  const portraitScale = aspect < 1 ? Math.min(1.92, 1.08 / Math.max(aspect, 0.52)) : 1;
  if (viewMode === 'edit3dt') {
    return {
      pos: [7.6 * portraitScale, 6.6 * portraitScale, 8.4 * portraitScale],
      target: [0, aspect < 1 ? 0.9 : 1.35, 0],
    };
  }
  if (viewMode === 'strata4d') {
    const fitScale = aspect < 1.55 ? Math.min(1.85, 1.55 / Math.max(aspect, 0.72)) : 1;
    return {
      pos: [0, 14.2 * fitScale, 30.2 * fitScale],
      target: [0, aspect < 1 ? 0.6 : -0.8, 3.2],
    };
  }
  // fold5d: fit entire vertical 4-epoch stack (y=0..18.6) above the floating hotbar
  return {
    pos: [18.5 * portraitScale, 14.5, 30.5 * portraitScale],
    target: [-0.8, 6.6, 0],
  };
}

export function VoxelMinecraftStage({
  world,
  activeT,
  viewMode,
  selectedTool,
  showGhosts,
  showOverlays,
  theme,
  physicalReport,
  tautReport,
  activeFlowNode,
  flowTrail,
  onPlaceVoxel,
  onBreakVoxel,
  onSelectEpoch,
  onDrillFlowNode,
  onExplodeBlock,
}: VoxelMinecraftStageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const floorHitRectsRef = useRef<FloorHitRect[]>([]);
  const propsRef = useRef({
    selectedTool,
    activeT,
    viewMode,
    onPlaceVoxel,
    onBreakVoxel,
    onSelectEpoch,
    onDrillFlowNode,
    onExplodeBlock,
    theme,
  });
  propsRef.current = {
    selectedTool,
    activeT,
    viewMode,
    onPlaceVoxel,
    onBreakVoxel,
    onSelectEpoch,
    onDrillFlowNode,
    onExplodeBlock,
    theme,
  };

  const ctxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    worldGroup: THREE.Group;
    pickables: THREE.Object3D[];
    previewMesh: THREE.LineSegments;
    groundMat: THREE.MeshStandardMaterial;
    flowFloor: THREE.Mesh;
    flowFloorMat: THREE.MeshBasicMaterial;
    grid: THREE.GridHelper;
    hemi: THREE.HemisphereLight;
    rim: THREE.DirectionalLight;
    materials: Record<VoxelBlockId, THREE.MeshStandardMaterial | null>;
    sharedBoxGeo: THREE.BoxGeometry;
    sharedTileGeo: THREE.BoxGeometry;
    sharedEdgeGeo: THREE.EdgesGeometry;
    requestRender: () => void;
    flyTo: (pos: [number, number, number], target: [number, number, number]) => void;
    isSoftwareGl: boolean;
  } | null>(null);

  // Initialize Three.js scene once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const isDark = propsRef.current.theme === 'dark';

    const probeSw = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !probeSw,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = probeSw || detectSoftwareGl(renderer);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDark ? '#0B1220' : '#DCE9F6');
    scene.fog = new THREE.Fog(isDark ? '#0B1220' : '#DCE9F6', 52, 128);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const w = Math.max(host.clientWidth, 320);
    const h = Math.max(host.clientHeight, 320);
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.25, 180);
    const initCam = getCameraPreset(propsRef.current.viewMode, w / h);
    camera.position.set(...initCam.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initCam.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4.2;
    controls.maxDistance = 68;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.update();

    const hemi = new THREE.HemisphereLight(
      isDark ? '#93C5FD' : '#F0F9FF',
      isDark ? '#0F172A' : '#86A27C',
      isDark ? 0.95 : 1.25
    );
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFFBEB', isDark ? 1.85 : 1.75);
    key.position.set(12, 22, 14);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -22;
    key.shadow.camera.right = 22;
    key.shadow.camera.top = 20;
    key.shadow.camera.bottom = -20;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#38BDF8', isDark ? 0.9 : 0.4);
    rim.position.set(-16, 10, -14);
    scene.add(rim);

    // Outer ground plane (meadow in light / obsidian in dark)
    const groundGeo = new THREE.PlaneGeometry(140, 140);
    const groundMat = new THREE.MeshStandardMaterial({
      color: isDark ? '#0B1220' : '#DCE9F6',
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.52;
    ground.receiveShadow = !isSoftwareGl;
    scene.add(ground);

    const grid = new THREE.GridHelper(
      64,
      32,
      isDark ? '#1E293B' : '#B6C9DC',
      isDark ? '#131E30' : '#C9D9E8'
    );
    grid.position.y = -0.44;
    const initGridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    initGridMats.forEach((m) => {
      const lm = m as THREE.LineBasicMaterial;
      lm.transparent = true;
      lm.opacity = isDark ? 0.34 : 0.32;
      lm.depthWrite = false;
    });
    scene.add(grid);

    // Interactive ASM/Lisp Flow Floor Deck beneath & in front of the voxel islands
    const flowFloorGeo = new THREE.PlaneGeometry(34, 21.25);
    const flowFloorMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      toneMapped: false,
    });
    const flowFloor = new THREE.Mesh(flowFloorGeo, flowFloorMat);
    flowFloor.rotation.x = -Math.PI / 2;
    flowFloor.position.set(0, -0.34, 1.6);
    scene.add(flowFloor);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Pre-build tactile procedural PBR materials for the 6 physical block types
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const materials: Record<VoxelBlockId, THREE.MeshStandardMaterial | null> = {
      0: null,
      1: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(1, maxAniso), roughness: 0.85, metalness: 0.08 }),
      2: new THREE.MeshStandardMaterial({
        map: makeVoxelTexture(2, maxAniso),
        roughness: 0.14,
        metalness: 0.15,
        transparent: true,
        opacity: 0.82,
      }),
      3: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(3, maxAniso), roughness: 0.34, metalness: 0.72 }),
      4: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(4, maxAniso), roughness: 0.28, metalness: 0.55 }),
      5: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(5, maxAniso), roughness: 0.38, metalness: 0.22 }),
      6: new THREE.MeshStandardMaterial({
        map: makeVoxelTexture(6, maxAniso),
        emissive: '#10B981',
        emissiveIntensity: 0.45,
        roughness: 0.2,
        metalness: 0.4,
      }),
    };

    const sharedBoxGeo = new THREE.BoxGeometry(0.98, 0.98, 0.98);
    const sharedTileGeo = new THREE.BoxGeometry(0.96, 0.16, 0.96);
    const sharedEdgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));

    const previewMesh = new THREE.LineSegments(
      sharedEdgeGeo,
      new THREE.LineBasicMaterial({ color: '#0EA5E9', transparent: true, opacity: 0.9 })
    );
    previewMesh.visible = false;
    scene.add(previewMesh);

    renderer.setSize(w, h, false);

    let goalPos: THREE.Vector3 | null = null;
    let goalTarget: THREE.Vector3 | null = null;
    let rafId: number | null = null;
    let scheduled = false;
    let disposed = false;

    const draw = () => {
      scheduled = false;
      if (disposed) return;
      let more = false;
      if (goalPos && goalTarget) {
        const a = isSoftwareGl ? 1.0 : 0.16;
        camera.position.lerp(goalPos, a);
        controls.target.lerp(goalTarget, a);
        if (camera.position.distanceTo(goalPos) < 0.04 && controls.target.distanceTo(goalTarget) < 0.04) {
          camera.position.copy(goalPos);
          controls.target.copy(goalTarget);
          goalPos = null;
          goalTarget = null;
        } else {
          more = true;
        }
      }
      controls.update();
      renderer.render(scene, camera);
      if (more) scheduleRender();
    };

    const scheduleRender = () => {
      if (disposed || scheduled) return;
      scheduled = true;
      rafId = window.requestAnimationFrame(draw);
    };

    const flyTo = (pos: [number, number, number], target: [number, number, number]) => {
      goalPos = new THREE.Vector3(...pos);
      goalTarget = new THREE.Vector3(...target);
      scheduleRender();
    };

    const cancelFly = () => {
      goalPos = null;
      goalTarget = null;
    };
    controls.addEventListener('start', cancelFly);
    controls.addEventListener('change', scheduleRender);

    // Raycasting hover preview + click-to-place / click-to-break
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const rayHit = (clientX: number, clientY: number) => {
      const ctx = ctxRef.current;
      if (!ctx) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(ctx.pickables, false);
      return hits[0] ?? null;
    };

    const rayFloorNode = (clientX: number, clientY: number): string | null => {
      const ctx = ctxRef.current;
      if (!ctx || floorHitRectsRef.current.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(ctx.flowFloor, false);
      const uv = hits[0]?.uv;
      if (!uv) return null;
      const match = floorHitRectsRef.current.find(
        (r) => uv.x >= r.uMin && uv.x <= r.uMax && uv.y >= r.vMin && uv.y <= r.vMax
      );
      return match?.nodeId ?? null;
    };

    const onMove = (e: PointerEvent) => {
      const hit = rayHit(e.clientX, e.clientY);
      if (!hit || !hit.face) {
        if (previewMesh.visible) {
          previewMesh.visible = false;
          scheduleRender();
        }
        const floorNodeId = rayFloorNode(e.clientX, e.clientY);
        renderer.domElement.style.cursor = floorNodeId ? 'pointer' : 'crosshair';
        return;
      }
      renderer.domElement.style.cursor = 'crosshair';
      const ud = hit.object.userData as { kind: 'block' | 'base'; t: 0 | 1 | 2 | 3; x: number; y: number; z: number };
      const tool = propsRef.current.selectedTool;
      const [ox, oy, oz] = getEpochOrigin(propsRef.current.viewMode, ud.t);
      if (tool === 0) {
        if (ud.kind === 'block') {
          previewMesh.position.set(...localToWorld(ud.x, ud.y, ud.z, ox, oy, oz));
          (previewMesh.material as THREE.LineBasicMaterial).color.set('#F43F5E');
          previewMesh.visible = true;
        } else {
          previewMesh.visible = false;
        }
      } else {
        const nx = ud.kind === 'base' ? ud.x : ud.x + Math.round(hit.face.normal.x);
        const ny = ud.kind === 'base' ? 0 : ud.y + Math.round(hit.face.normal.y);
        const nz = ud.kind === 'base' ? ud.z : ud.z + Math.round(hit.face.normal.z);
        if (inBounds4D(ud.t, nx, ny, nz)) {
          previewMesh.position.set(...localToWorld(nx, ny, nz, ox, oy, oz));
          (previewMesh.material as THREE.LineBasicMaterial).color.set('#0EA5E9');
          previewMesh.visible = true;
        } else {
          previewMesh.visible = false;
        }
      }
      scheduleRender();
    };

    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    let pendingClickTimer: number | null = null;

    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const hit = rayHit(e.clientX, e.clientY);
      if (!hit || !hit.face) {
        // Check clickable ASM/Lisp floor cards to recursively drill into an included HWA
        const floorNodeId = rayFloorNode(e.clientX, e.clientY);
        if (floorNodeId && propsRef.current.onDrillFlowNode) {
          propsRef.current.onDrillFlowNode(floorNodeId);
        }
        return;
      }
      const ud = hit.object.userData as {
        kind: 'block' | 'base';
        t: 0 | 1 | 2 | 3;
        x: number;
        y: number;
        z: number;
        blockId?: VoxelBlockId;
      };
      const faceNormal = hit.face.normal.clone();
      const button = e.button;
      const shiftKey = e.shiftKey;

      const commitSingle = () => {
        pendingClickTimer = null;
        const { selectedTool: tool, onBreakVoxel: breakFn, onPlaceVoxel: placeFn, onSelectEpoch: selFn } = propsRef.current;

        if (ud.t !== propsRef.current.activeT) {
          selFn(ud.t);
        }

        if (button === 2 || shiftKey || tool === 0) {
          if (ud.kind === 'block') breakFn(ud.t, ud.x, ud.y, ud.z);
          return;
        }

        const nx = ud.kind === 'base' ? ud.x : ud.x + Math.round(faceNormal.x);
        const ny = ud.kind === 'base' ? 0 : ud.y + Math.round(faceNormal.y);
        const nz = ud.kind === 'base' ? ud.z : ud.z + Math.round(faceNormal.z);
        if (inBounds4D(ud.t, nx, ny, nz)) {
          placeFn(ud.t, nx, ny, nz, tool);
        }
      };

      // Defer single-click slightly on placed blocks so double-click explodes cleanly without accidental edit
      if (pendingClickTimer !== null) {
        window.clearTimeout(pendingClickTimer);
        pendingClickTimer = null;
      }
      if (ud.kind === 'block' && propsRef.current.onExplodeBlock && button === 0 && !shiftKey) {
        pendingClickTimer = window.setTimeout(commitSingle, 210);
      } else {
        commitSingle();
      }
    };

    const onDblClick = (e: MouseEvent) => {
      if (pendingClickTimer !== null) {
        window.clearTimeout(pendingClickTimer);
        pendingClickTimer = null;
      }
      const explodeFn = propsRef.current.onExplodeBlock;
      if (!explodeFn) return;
      const hit = rayHit(e.clientX, e.clientY);
      if (!hit) return;
      const ud = hit.object.userData as {
        kind: 'block' | 'base';
        t: 0 | 1 | 2 | 3;
        x: number;
        y: number;
        z: number;
        blockId?: VoxelBlockId;
      };
      if (ud.kind === 'block' && ud.blockId && ud.blockId > 0) {
        propsRef.current.onSelectEpoch(ud.t);
        explodeFn({ t: ud.t, x: ud.x, y: ud.y, z: ud.z, blockId: ud.blockId });
      }
    };

    const onCtx = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('dblclick', onDblClick);
    renderer.domElement.addEventListener('contextmenu', onCtx);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const nw = Math.max(Math.floor(entry.contentRect.width), 200);
      const nh = Math.max(Math.floor(entry.contentRect.height), 220);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
      scheduleRender();
    });
    ro.observe(host);

    ctxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      worldGroup,
      pickables: [],
      previewMesh,
      groundMat,
      flowFloor,
      flowFloorMat,
      grid,
      hemi,
      rim,
      materials,
      sharedBoxGeo,
      sharedTileGeo,
      sharedEdgeGeo,
      requestRender: scheduleRender,
      flyTo,
      isSoftwareGl,
    };

    scheduleRender();

    return () => {
      disposed = true;
      if (pendingClickTimer !== null) window.clearTimeout(pendingClickTimer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', cancelFly);
      controls.removeEventListener('change', scheduleRender);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('dblclick', onDblClick);
      renderer.domElement.removeEventListener('contextmenu', onCtx);
      controls.dispose();
      disposeGroup(worldGroup);
      Object.values(materials).forEach((m) => {
        if (m) {
          m.map?.dispose();
          m.dispose();
        }
      });
      sharedBoxGeo.dispose();
      sharedTileGeo.dispose();
      sharedEdgeGeo.dispose();
      (previewMesh.material as THREE.Material).dispose();
      flowFloorMat.map?.dispose();
      flowFloorMat.dispose();
      flowFloorGeo.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      ctxRef.current = null;
    };
  }, []);

  // Dynamically recolor studio sky, fog, ground, grid, and lights on theme change
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const isDark = theme === 'dark';
    const bgHex = isDark ? '#0B1220' : '#DCE9F6';
    ctx.scene.background = new THREE.Color(bgHex);
    ctx.scene.fog = new THREE.Fog(bgHex, 52, 128);
    ctx.groundMat.color.set(bgHex);
    ctx.hemi.color.set(isDark ? '#93C5FD' : '#F0F9FF');
    ctx.hemi.groundColor.set(isDark ? '#0F172A' : '#86A27C');
    ctx.hemi.intensity = isDark ? 0.95 : 1.25;
    ctx.rim.intensity = isDark ? 0.9 : 0.4;
    const gm = ctx.grid.material;
    const gms = Array.isArray(gm) ? gm : [gm];
    gms.forEach((m, i) => {
      const lm = m as THREE.LineBasicMaterial;
      lm.color?.set(
        isDark ? (i === 0 ? '#1E293B' : '#131E30') : i === 0 ? '#B6C9DC' : '#C9D9E8'
      );
      lm.transparent = true;
      lm.opacity = isDark ? 0.34 : 0.32;
      lm.depthWrite = false;
    });
    ctx.requestRender();
  }, [theme]);

  // Repaint the live ASM/Lisp flow floor texture whenever the active HWA node or theme changes
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !activeFlowNode) return;
    const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();
    const { texture, hitRects } = makeFlowFloorTexture(
      activeFlowNode,
      flowTrail ?? [activeFlowNode],
      theme === 'dark',
      maxAniso
    );
    ctx.flowFloorMat.map?.dispose();
    ctx.flowFloorMat.map = texture;
    ctx.flowFloorMat.needsUpdate = true;
    floorHitRectsRef.current = hitRects;
    ctx.requestRender();
  }, [activeFlowNode, flowTrail, theme]);

  // Smoothly fly camera when switching between 3D+t Edit / 4D Strata / 5D Fold
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const preset = getCameraPreset(viewMode, ctx.camera.aspect);
    ctx.flyTo(preset.pos, preset.target);
  }, [viewMode]);

  // Rebuild voxel scene meshes whenever world, epoch, mode, ghosts, or proofs change
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const isDark = theme === 'dark';

    // Dispose only transient meshes (base tiles, ghost mats, warning wireframes, labels); preserve shared materials/geometries
    while (ctx.worldGroup.children.length > 0) {
      const ch = ctx.worldGroup.children[0];
      ch.traverse((obj) => {
        if (obj.userData.ownsGeo && (obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        if (obj.userData.ownsMat && (obj as THREE.Mesh).material) {
          const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
          mat.map?.dispose();
          mat.dispose();
        }
      });
      ctx.worldGroup.remove(ch);
    }
    ctx.pickables = [];

    const floatingSet = new Set(
      physicalReport.floatingCoords.map((c) => `${c.t}:${c.x}:${c.y}:${c.z}`)
    );

    const visibleEpochs: Array<0 | 1 | 2 | 3> = viewMode === 'edit3dt' ? [activeT] : [0, 1, 2, 3];

    for (const t of visibleEpochs) {
      const [ox, oy, oz] = getEpochOrigin(viewMode, t);
      const isFocused = t === activeT;

      // Grounded Minecraft crafting baseplate (4x4 stone tiles)
      for (let z = 0; z < 4; z += 1) {
        for (let x = 0; x < 4; x += 1) {
          const checker = (x + z) % 2 === 0;
          const tileMat = new THREE.MeshStandardMaterial({
            color: isFocused
              ? isDark
                ? checker
                  ? '#1E293B'
                  : '#263449'
                : checker
                  ? '#CBD5E1'
                  : '#E2E8F0'
              : isDark
                ? '#151E2E'
                : '#B8C5D4',
            roughness: 0.9,
            metalness: 0.06,
          });
          const tile = new THREE.Mesh(ctx.sharedTileGeo, tileMat);
          const [wx, , wz] = localToWorld(x, 0, z, ox, oy, oz);
          tile.position.set(wx, oy - 0.08, wz);
          tile.receiveShadow = !ctx.isSoftwareGl;
          tile.userData = { kind: 'base', t, x, y: -1, z, ownsMat: true };
          ctx.worldGroup.add(tile);
          ctx.pickables.push(tile);
        }
      }

      // Active epoch sky/emerald perimeter frame
      if (isFocused || viewMode !== 'edit3dt') {
        const frameGeo = new THREE.BoxGeometry(VOXEL_GRID * VOXEL_STEP + 0.12, 0.1, VOXEL_GRID * VOXEL_STEP + 0.12);
        const frameMat = new THREE.MeshStandardMaterial({
          color: isFocused ? '#0EA5E9' : '#64748B',
          emissive: isFocused ? '#0284C7' : '#000000',
          emissiveIntensity: isFocused ? 0.55 : 0,
          roughness: 0.35,
          metalness: 0.7,
        });
        const frame = new THREE.Mesh(frameGeo, frameMat);
        frame.position.set(ox, oy - 0.18, oz);
        frame.userData = { ownsGeo: true, ownsMat: true };
        ctx.worldGroup.add(frame);
      }

      // Epoch signage in 4D Strata / 5D Fold modes
      if (viewMode !== 'edit3dt') {
        const lblTex = makeLabelTexture(
          `t=${t} · ${QUADBIT_PLANE_NAMES[t]}`,
          isFocused ? 'Active epoch' : 'Click to edit',
          isDark,
          isFocused ? '#0EA5E9' : '#64748B'
        );
        const lblGeo = new THREE.PlaneGeometry(viewMode === 'fold5d' ? 3.5 : 2.8, viewMode === 'fold5d' ? 0.98 : 0.78);
        const lblMat = new THREE.MeshBasicMaterial({ map: lblTex, transparent: true, side: THREE.DoubleSide, fog: false });
        const lbl = new THREE.Mesh(lblGeo, lblMat);
        if (viewMode === 'strata4d') {
          lbl.position.set(ox, oy + 4.6, oz - 2.2);
        } else {
          // Place cleanly to the left of each stacked slab, angled toward the camera
          lbl.position.set(ox - 4.4, oy + 1.6, oz + 0.4);
          lbl.rotation.y = 0.5;
        }
        lbl.userData = { ownsGeo: true, ownsMat: true };
        ctx.worldGroup.add(lbl);
      }

      // Render every solid voxel block in this epoch
      for (let z = 0; z < 4; z += 1) {
        for (let y = 0; y < 4; y += 1) {
          for (let x = 0; x < 4; x += 1) {
            const id = getVoxel(world, t, x, y, z);
            if (id === 0) continue;
            const mat = ctx.materials[id];
            if (!mat) continue;

            const mesh = new THREE.Mesh(ctx.sharedBoxGeo, mat);
            const [wx, wy, wz] = localToWorld(x, y, z, ox, oy, oz);
            mesh.position.set(wx, wy, wz);
            mesh.castShadow = !ctx.isSoftwareGl;
            mesh.receiveShadow = !ctx.isSoftwareGl;
            mesh.userData = { kind: 'block', t, x, y, z, blockId: id };
            ctx.worldGroup.add(mesh);
            ctx.pickables.push(mesh);

            // Physical floating-block warning cage
            if (showOverlays && floatingSet.has(`${t}:${x}:${y}:${z}`)) {
              const warnMat = new THREE.LineBasicMaterial({ color: '#F43F5E' });
              const warn = new THREE.LineSegments(ctx.sharedEdgeGeo, warnMat);
              warn.position.set(wx, wy, wz);
              warn.userData = { ownsMat: true };
              ctx.worldGroup.add(warn);
            }
          }
        }
      }

      // Tautological contradiction connector bars
      if (showOverlays) {
        for (const pair of tautReport.conflictPairs) {
          if (pair.a.t !== t) continue;
          const a = new THREE.Vector3(...localToWorld(pair.a.x, pair.a.y, pair.a.z, ox, oy, oz));
          const b = new THREE.Vector3(...localToWorld(pair.b.x, pair.b.y, pair.b.z, ox, oy, oz));
          const mid = a.clone().add(b).multiplyScalar(0.5);
          const dir = b.clone().sub(a);
          const barGeo = new THREE.CylinderGeometry(0.11, 0.11, dir.length() + 0.15, 8);
          const barMat = new THREE.MeshStandardMaterial({
            color: '#F59E0B',
            emissive: '#D97706',
            emissiveIntensity: 1.2,
          });
          const bar = new THREE.Mesh(barGeo, barMat);
          bar.position.copy(mid);
          bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
          bar.userData = { ownsGeo: true, ownsMat: true };
          ctx.worldGroup.add(bar);
        }
      }
    }

    // 4D temporal ghost echoes (t-1 and t+1) in Edit 3D+t mode
    if (viewMode === 'edit3dt' && showGhosts) {
      const neighbors: Array<{ t: number; color: string }> = [
        { t: activeT - 1, color: '#38BDF8' },
        { t: activeT + 1, color: '#F59E0B' },
      ];
      for (const n of neighbors) {
        if (n.t < 0 || n.t >= VOXEL_EPOCHS) continue;
        const gMat = new THREE.MeshBasicMaterial({
          color: n.color,
          wireframe: true,
          transparent: true,
          opacity: 0.28,
        });
        for (let z = 0; z < 4; z += 1) {
          for (let y = 0; y < 4; y += 1) {
            for (let x = 0; x < 4; x += 1) {
              if (getVoxel(world, n.t, x, y, z) === 0) continue;
              if (getVoxel(world, activeT, x, y, z) !== 0) continue;
              const g = new THREE.Mesh(ctx.sharedBoxGeo, gMat);
              g.position.set(...localToWorld(x, y, z, 0, 0, 0));
              g.userData = { ownsMat: false };
              ctx.worldGroup.add(g);
            }
          }
        }
        // Track one dummy mesh to dispose gMat cleanly
        const tag = new THREE.Object3D();
        (tag as unknown as { material: THREE.Material }).material = gMat;
        tag.userData = { ownsMat: true };
        ctx.worldGroup.add(tag);
      }
    }

    // 5D resolution spines connecting epochs across t=0..3 in 4D Strata & 5D Fold modes
    if (viewMode !== 'edit3dt') {
      const pts = [0, 1, 2, 3].map((t) => {
        const [ox, oy, oz] = getEpochOrigin(viewMode, t);
        return new THREE.Vector3(ox, oy + 0.1, oz);
      });
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 36, viewMode === 'fold5d' ? 0.14 : 0.08, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: tautReport.status === 'TAUT' ? '#10B981' : '#F59E0B',
        emissive: tautReport.status === 'TAUT' ? '#059669' : '#D97706',
        emissiveIntensity: 0.75,
        roughness: 0.25,
        metalness: 0.65,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      tube.userData = { ownsGeo: true, ownsMat: true };
      ctx.worldGroup.add(tube);
    }

    ctx.requestRender();
  }, [world, activeT, viewMode, showGhosts, showOverlays, theme, physicalReport, tautReport]);

  return (
    <div
      ref={hostRef}
      aria-label="Interactive Minecraft 3D+t over 4D voxel world"
      className="relative h-full w-full cursor-crosshair overflow-hidden"
    />
  );
}
