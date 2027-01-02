import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { QtCanvasWidget, QtElementClass } from '../engine/qt_wysiwyg';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ExplodedBlockCoord } from '../engine/mc5d_block_modal';
import {
  computeVoxelFlowEdges,
  getHolonAt,
  getVoxel,
  holonCoordKey,
  inBounds4D,
  VOXEL_EPOCHS,
  VOXEL_GRID,
  type PhysicalResolutionReport,
  type TautologicalResolutionReport,
  type VoxelBlockId,
  type VoxelFlowEdgeKind,
  type VoxelWorld,
} from '../engine/voxel_world';
import {
  getHolonToolboxItemById,
  HOLON_DRAG_MIME,
  type HolonToolboxItem,
} from '../engine/holon_toolbox';
import { QUADBIT_PLANE_NAMES } from '../engine/quadbit_5d';
import type { HwaFlowNode } from '../engine/hwa_recursive_flow';
import {
  computeSpecialistMessages,
  evaluateEpocQuorum,
  getSpecialistColor,
  type EpocPlanet,
} from '../engine/epoc_planet';
import { buildMorphismGeometrySpec } from '../engine/morphism_generator';
import {
  buildHolonMorphGroup,
  createHolonMorphGeometryPool,
  makeHolonSelfStateTexture,
  type HolonMorphGeometryPool,
} from './holonBlockVisuals';
import {
  buildProceduralMorphismGroup,
  disposeMorphismGeometryCache,
} from './morphismMeshBuilder';
import {
  buildUniqueSensorBlockGroup,
  disposeSensorModelGeoCache,
} from './sensorBlockModels';
import {
  buildUniqueQtBlockGroup,
  disposeQtBlockGeoCache,
} from './qtWidgetBlockModels';

export interface ActiveTubePulse {
  id: string;
  tubeId: string;
  value: string;
  colorHex: string;
  startedAtMs: number;
  durationMs: number;
}

export interface StageCameraCommand {
  pos: [number, number, number];
  target: [number, number, number];
  token: number;
  instant?: boolean;
}

export type VoxelViewMode = 'edit3dt' | 'strata4d' | 'fold5d';

interface FloorHitRect {
  nodeId: string;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

interface VoxelBlockFaceContext {
  uiLabel: string;
  uiValue: string;
  lispSnippet: string;
  asmSnippet: string;
  sensorValue: string;
  epochT: number;
}

interface HoverTooltipState {
  x: number;
  y: number;
  title: string;
  badge: string;
  accentHex: string;
  rows: Array<{ k: string; v: string }>;
}

export const BLOCK_DRAG_MIME = 'application/x-mc5d-block';

interface VoxelMinecraftStageProps {
  world: VoxelWorld;
  activeT: 0 | 1 | 2 | 3;
  viewMode: VoxelViewMode;
  selectedTool: VoxelBlockId;
  showGhosts: boolean;
  showOverlays: boolean;
  showTubes?: boolean;
  showAllLabels?: boolean;
  showFlowBoard?: boolean;
  liveUiLabel?: string;
  liveUiValue?: string;
  liveLispSnippet?: string;
  liveAsmSnippet?: string;
  liveSensorValue?: string;
  theme: 'light' | 'dark';
  physicalReport: PhysicalResolutionReport;
  tautReport: TautologicalResolutionReport;
  epocPlanet?: EpocPlanet;
  activeFlowNode?: HwaFlowNode;
  flowTrail?: ReadonlyArray<HwaFlowNode>;
  selectedHolonKey?: string | null;
  selectedBlockKey?: string | null;
  interactionMode?: 'select' | 'build';
  activeHolonBrush?: HolonToolboxItem | null;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  onPlaceVoxel: (t: 0 | 1 | 2 | 3, x: number, y: number, z: number, blockId: VoxelBlockId) => void;
  onBreakVoxel: (t: 0 | 1 | 2 | 3, x: number, y: number, z: number) => void;
  onSelectEpoch: (t: 0 | 1 | 2 | 3) => void;
  onDrillFlowNode?: (nodeId: string) => void;
  onExplodeBlock?: (coord: ExplodedBlockCoord) => void;
  onSelectBlock?: (coord: ExplodedBlockCoord | null) => void;
  onDoubleClickBlock?: (coord: ExplodedBlockCoord) => void;
  onContextMenuBlock?: (coord: ExplodedBlockCoord, clientX: number, clientY: number) => void;
  onDropHolon?: (t: 0 | 1 | 2 | 3, x: number, y: number, z: number, item: HolonToolboxItem) => void;
  onDropBlock?: (t: 0 | 1 | 2 | 3, x: number, y: number, z: number, blockId: VoxelBlockId) => void;
  onSelectHolon?: (coord: { t: 0 | 1 | 2 | 3; x: number, y: number, z: number } | null) => void;
  /** 'morphism' (default) renders deterministic procedural 3D silhouettes; 'classic' renders voxel cubes. */
  renderStyle?: 'morphism' | 'classic';
  selectedTubeId?: string | null;
  highlightedTubeIds?: ReadonlyArray<string>;
  focusBlockKeys?: ReadonlyArray<string>;
  onSelectTube?: (tubeId: string | null) => void;
  activePulses?: ReadonlyArray<ActiveTubePulse>;
  cameraCommand?: StageCameraCommand | null;
  cameraPoseRef?: { current: { pos: [number, number, number]; target: [number, number, number] } | null };
}

const VOXEL_STEP = 1.04; // slight crisp architectural seam between cubes within a rail
const MULTI_LANE_PITCH_Z = 2.65; // wide air gap separating independent specialist rails/stacks
const HALF_EXTENT = ((VOXEL_GRID - 1) * VOXEL_STEP) / 2;

function getLanePitchZ(hasMultiRails: boolean): number {
  return hasMultiRails ? MULTI_LANE_PITCH_Z : VOXEL_STEP;
}

function getHalfDepth(hasMultiRails: boolean): number {
  return ((VOXEL_GRID - 1) * getLanePitchZ(hasMultiRails)) / 2;
}

function laneZCenter(z: number, oz = 0, hasMultiRails = false): number {
  return oz + z * getLanePitchZ(hasMultiRails) - getHalfDepth(hasMultiRails);
}

function localToWorld(
  x: number,
  y: number,
  z: number,
  originX = 0,
  originY = 0,
  originZ = 0,
  hasMultiRails = false
): [number, number, number] {
  return [
    originX + x * VOXEL_STEP - HALF_EXTENT,
    originY + y * VOXEL_STEP + 0.5,
    laneZCenter(z, originZ, hasMultiRails),
  ];
}

const BLOCK_NAMES: Record<VoxelBlockId, string> = {
  0: 'Empty',
  1: 'Origin () Stone',
  2: 'Qt<T> UI / Sensor',
  3: '(. lisp ()) Wire',
  4: '(. asm) Core',
  5: '6NF · 7-Seg Store',
  6: 'T* Tautology Seal',
};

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

// Crisp 256x256 procedural () sub-context block skins (UI, Segments, Lisp, ASM, Origin, T*)
function makeVoxelTexture(
  blockId: VoxelBlockId,
  maxAniso: number,
  faceCtx: VoxelBlockFaceContext
): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  const clipLine = (txt: string, max = 18) =>
    txt.length > max ? txt.slice(0, max - 1) + '…' : txt;

  const drawFrame = (outer: string, inner: string, bg: string, tag: string, tagBg: string) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = outer;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, S - 14, S - 14);
    ctx.strokeStyle = inner;
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, S - 36, S - 36);
    // Subtle corner rail ticks
    ctx.fillStyle = inner;
    ctx.fillRect(14, 14, 12, 12);
    ctx.fillRect(S - 26, 14, 12, 12);
    ctx.fillRect(14, S - 26, 12, 12);
    ctx.fillRect(S - 26, S - 26, 12, 12);
    // Header ribbon
    ctx.fillStyle = tagBg;
    ctx.fillRect(22, 22, S - 44, 34);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, 32, 39);
  };

  if (blockId === 1) {
    // Origin Stone () — bedrock anchor + rail ticks
    drawFrame('#475569', '#CBD5E1', '#64748B', 'ORIGIN  ()', '#334155');
    ctx.strokeStyle = 'rgba(226,232,240,0.35)';
    ctx.lineWidth = 2;
    for (let g = 64; g < S - 24; g += 32) {
      ctx.beginPath();
      ctx.moveTo(24, g);
      ctx.lineTo(S - 24, g);
      ctx.stroke();
    }
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 84px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('()', S / 2, 134);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('STAS · 00', 32, 206);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`t=${faceCtx.epochT} rail`, 154, 206);
  } else if (blockId === 2) {
    // Qt<T> Glass — miniature live UI card with window chrome, readout, bar & buttons
    drawFrame('#0284C7', '#BAE6FD', '#0C4A6E', 'Qt<T> UI', '#0369A1');
    // Window control dots
    ctx.fillStyle = '#F87171';
    ctx.beginPath(); ctx.arc(182, 39, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath(); ctx.arc(198, 39, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#34D399';
    ctx.beginPath(); ctx.arc(214, 39, 5, 0, Math.PI * 2); ctx.fill();
    // LCD readout panel
    ctx.fillStyle = '#082F49';
    ctx.fillRect(30, 68, S - 60, 62);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 68, S - 60, 62);
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '600 14px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(clipLine(faceCtx.uiLabel, 18), 40, 86);
    ctx.fillStyle = '#F0F9FF';
    ctx.font = '800 32px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(clipLine(faceCtx.uiValue || '0', 10), 40, 112);
    // Progress bar
    ctx.fillStyle = '#082F49';
    ctx.fillRect(30, 144, S - 60, 18);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(30, 144, Math.round((S - 60) * 0.68), 18);
    // Button row
    ['BTN', 'IO', 'OK'].forEach((lbl, idx) => {
      const bx = 30 + idx * 66;
      ctx.fillStyle = idx === 2 ? '#0EA5E9' : '#075985';
      ctx.fillRect(bx, 176, 58, 42);
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, 176, 58, 42);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(lbl, bx + 13, 198);
    });
  } else if (blockId === 3) {
    // Lisp Copper — miniature S-expression code card
    drawFrame('#78350F', '#FDE68A', '#451A03', '(. lisp ())', '#92400E');
    ctx.fillStyle = '#291003';
    ctx.fillRect(28, 66, S - 56, 154);
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 66, S - 56, 154);
    const rawLines = faceCtx.lispSnippet
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const lines = rawLines.length
      ? rawLines.slice(0, 6)
      : ['(define x 42)', '(let (y (* x 2))', '  (emit (+ y 1))', '  (db:put :t x))', ';; wire -> ASM', '()'];
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    lines.forEach((ln, i) => {
      ctx.fillStyle = i === 0 ? '#FDE68A' : i % 2 === 1 ? '#FDBA74' : '#FEF3C7';
      ctx.fillText(clipLine(ln, 18), 36, 86 + i * 22);
    });
  } else if (blockId === 4) {
    // ASM Obsidian — miniature register-machine opcode card
    drawFrame('#1E1B4B', '#A5B4FC', '#0F102E', '(. asm)', '#312E81');
    ctx.fillStyle = '#09091E';
    ctx.fillRect(28, 66, S - 56, 154);
    ctx.strokeStyle = '#6366F1';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 66, S - 56, 154);
    const rawAsm = faceCtx.asmSnippet
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const asmLines = rawAsm.length
      ? rawAsm.slice(0, 6)
      : ['LOADI R0 42', 'MUL   R1 R0 2', 'ADDI  R1 1', 'EMIT  R1', 'STAS  0x00', 'HALT'];
    ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
    asmLines.forEach((ln, i) => {
      ctx.fillStyle = ln.startsWith('HALT') ? '#34D399' : i % 2 === 0 ? '#C7D2FE' : '#818CF8';
      ctx.fillText(clipLine(ln, 18), 36, 86 + i * 22);
    });
  } else if (blockId === 5) {
    // 6NF Amber — 7-segment live readout + temporal tuple rows
    drawFrame('#881337', '#FECDD3', '#4C0519', '6NF · 7-SEG', '#9F1239');
    // LED 7-seg bay
    ctx.fillStyle = '#1F040C';
    ctx.fillRect(28, 66, S - 56, 66);
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 66, S - 56, 66);
    // Faint unlit segment grid
    ctx.fillStyle = 'rgba(244,63,94,0.16)';
    ctx.font = '800 44px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('8888', 46, 100);
    // Lit live reading
    ctx.fillStyle = '#FDA4AF';
    ctx.font = '800 44px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(clipLine(faceCtx.sensorValue || '0042', 7), 46, 100);
    // Temporal tuple rows
    const tuples = [
      `t${faceCtx.epochT}  val=${clipLine(faceCtx.sensorValue || '0', 6)}`,
      `t${(faceCtx.epochT + 1) & 3}  atom=+1`,
      `6NF  norm=OK`,
    ];
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    tuples.forEach((row, i) => {
      ctx.fillStyle = i === 0 ? '#FFE4E6' : '#FECDD3';
      ctx.fillRect(28, 142 + i * 26, S - 56, 22);
      ctx.fillStyle = '#881337';
      ctx.fillText(row, 36, 153 + i * 26);
    });
  } else if (blockId === 6) {
    // T* Tautology Beacon — emerald crystal seal + pinout ticks
    drawFrame('#065F46', '#A7F3D0', '#064E3B', 'T* SEAL · 11', '#047857');
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.moveTo(S / 2, 70);
    ctx.lineTo(S - 44, 134);
    ctx.lineTo(S / 2, 198);
    ctx.lineTo(44, 134);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#022C22';
    ctx.font = '800 46px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('T*', S / 2, 136);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#A7F3D0';
    ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('TAUT · MESH OK', 34, 214);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function fitCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${text.slice(0, mid)}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${text.slice(0, lo)}${ellipsis}` : ellipsis;
}

function makeLabelTexture(
  text: string,
  sub: string,
  isDark: boolean,
  accentHex: string,
  maxAniso = 4
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isDark ? 'rgba(11, 17, 30, 0.94)' : 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 116, 20);
  ctx.fill();
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.stroke();

  const innerW = 452;
  ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
  ctx.font = '700 44px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitCanvasText(ctx, text, innerW), 30, 48);

  ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
  ctx.font = '600 30px "DM Sans", system-ui, sans-serif';
  ctx.fillText(fitCanvasText(ctx, sub, innerW), 30, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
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
  ctx.fillText(`FLOW BOARD  ·  ${crumb}`, 52, 61);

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

function getFlowBoardTransform(viewMode: VoxelViewMode, hasMultiRails = false): {
  pos: [number, number, number];
  rotY: number;
  scale: number;
} {
  const zExtra = hasMultiRails ? 3.2 : 0;
  if (viewMode === 'edit3dt') {
    // Upright architectural board behind the single voxel island / separated specialist rails
    return { pos: [0, 3.65, -4.8 - zExtra], rotY: 0, scale: hasMultiRails ? 1.15 : 1.0 };
  }
  if (viewMode === 'strata4d') {
    // Wide upright display wall behind all 4 horizontal epoch islands
    return { pos: [0, 6.2, -7.2 - zExtra], rotY: 0, scale: hasMultiRails ? 1.85 : 1.72 };
  }
  // fold5d: angled architectural board beside the tall vertical monolith tower
  return { pos: [9.4 + (hasMultiRails ? 1.6 : 0), 5.2, -2.0], rotY: -0.32, scale: 1.18 };
}

function getCameraPreset(
  viewMode: VoxelViewMode,
  aspect = 1.4,
  hasMultiRails = false,
  hasFlowBoard = false
): { pos: [number, number, number]; target: [number, number, number] } {
  const portraitScale = aspect < 1 ? Math.min(1.92, 1.08 / Math.max(aspect, 0.52)) : 1;
  const railScale = hasMultiRails ? 1.32 : 1;
  if (viewMode === 'edit3dt') {
    return {
      pos: [7.8 * portraitScale * railScale, 6.8 * portraitScale * railScale, 11.8 * portraitScale * railScale],
      target: [0, aspect < 1 ? 1.5 : 1.7, hasFlowBoard ? (hasMultiRails ? -0.4 : -1.2) : 0],
    };
  }
  if (viewMode === 'strata4d') {
    const fitScale = aspect < 1.55 ? Math.min(1.85, 1.55 / Math.max(aspect, 0.72)) : 1;
    return {
      pos: [0, 13.4 * fitScale * railScale, 30.8 * fitScale * railScale],
      target: [0, aspect < 1 ? 2.2 : 2.3, hasFlowBoard ? (hasMultiRails ? -0.6 : -1.8) : 0],
    };
  }
  // fold5d: fit entire vertical 4-epoch stack (and right-side Flow Display Board only when shown)
  return {
    pos: [18.5 * portraitScale * railScale, 14.5 * (hasMultiRails ? 1.1 : 1), 31.8 * portraitScale * railScale],
    target: [hasFlowBoard ? 2.4 : 0, 5.8, 0],
  };
}

export function VoxelMinecraftStage({
  world,
  activeT,
  viewMode,
  selectedTool,
  showGhosts,
  showOverlays,
  showTubes = true,
  showAllLabels = false,
  showFlowBoard = false,
  liveUiLabel = 'Display',
  liveUiValue = '0',
  liveLispSnippet = '',
  liveAsmSnippet = '',
  liveSensorValue = '0',
  theme,
  physicalReport,
  tautReport,
  epocPlanet,
  activeFlowNode,
  flowTrail,
  selectedHolonKey,
  selectedBlockKey,
  interactionMode = 'build',
  activeHolonBrush,
  widgets,
  onPlaceVoxel,
  onBreakVoxel,
  onSelectEpoch,
  onDrillFlowNode,
  onExplodeBlock,
  onSelectBlock,
  onDoubleClickBlock,
  onContextMenuBlock,
  onDropHolon,
  onDropBlock,
  onSelectHolon,
  renderStyle = 'morphism',
  selectedTubeId = null,
  highlightedTubeIds,
  focusBlockKeys,
  onSelectTube,
  activePulses,
  cameraCommand = null,
  cameraPoseRef,
}: VoxelMinecraftStageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const floorHitRectsRef = useRef<FloorHitRect[]>([]);
  const [hoverTip, setHoverTip] = useState<HoverTooltipState | null>(null);
  const hasMultiRails = Boolean(epocPlanet && epocPlanet.specialists.length > 1);
  const propsRef = useRef({
    selectedTool,
    interactionMode,
    activeT,
    viewMode,
    hasMultiRails,
    showFlowBoard,
    epocPlanet,
    onPlaceVoxel,
    onBreakVoxel,
    onSelectEpoch,
    onDrillFlowNode,
    onExplodeBlock,
    onSelectBlock,
    onDoubleClickBlock,
    onContextMenuBlock,
    onDropHolon,
    onDropBlock,
    onSelectHolon,
    onSelectTube,
    activePulses,
    cameraPoseRef,
    activeHolonBrush,
    liveUiLabel,
    liveLispSnippet,
    liveAsmSnippet,
    world,
    theme,
    physicalReport,
    tautReport,
  });
  propsRef.current = {
    selectedTool,
    interactionMode,
    activeT,
    viewMode,
    hasMultiRails,
    showFlowBoard,
    epocPlanet,
    onPlaceVoxel,
    onBreakVoxel,
    onSelectEpoch,
    onDrillFlowNode,
    onExplodeBlock,
    onSelectBlock,
    onDoubleClickBlock,
    onContextMenuBlock,
    onDropHolon,
    onDropBlock,
    onSelectHolon,
    onSelectTube,
    activePulses,
    cameraPoseRef,
    activeHolonBrush,
    liveUiLabel,
    liveLispSnippet,
    liveAsmSnippet,
    world,
    theme,
    physicalReport,
    tautReport,
  };

  const [isDragOver, setIsDragOver] = useState(false);

  const ctxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    worldGroup: THREE.Group;
    pulseGroup: THREE.Group;
    tubeCurves: Map<string, THREE.CatmullRomCurve3>;
    pickables: THREE.Object3D[];
    inspectables: THREE.Object3D[];
    previewMesh: THREE.LineSegments;
    groundMat: THREE.MeshStandardMaterial;
    flowBoardGroup: THREE.Group;
    flowFloor: THREE.Mesh;
    flowFloorMat: THREE.MeshBasicMaterial;
    flowFrameMat: THREE.MeshStandardMaterial;
    grid: THREE.GridHelper;
    hemi: THREE.HemisphereLight;
    rim: THREE.DirectionalLight;
    materials: Record<VoxelBlockId, THREE.MeshStandardMaterial | null>;
    sharedBoxGeo: THREE.BoxGeometry;
    sharedTileGeo: THREE.BoxGeometry;
    sharedEdgeGeo: THREE.EdgesGeometry;
    sharedPulseGeo: THREE.SphereGeometry;
    holonGeoPool: HolonMorphGeometryPool;
    requestRender: () => void;
    flyTo: (pos: [number, number, number], target: [number, number, number], instant?: boolean) => void;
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
    const initCam = getCameraPreset(
      propsRef.current.viewMode,
      w / h,
      propsRef.current.hasMultiRails,
      propsRef.current.showFlowBoard
    );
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

    // Upright Architectural Flow Display Board on grounded stanchions (never below the blocks' floor!)
    const boardW = 10.4;
    const boardH = 6.5;
    const flowBoardGroup = new THREE.Group();
    const initBoard = getFlowBoardTransform(propsRef.current.viewMode, propsRef.current.hasMultiRails);
    flowBoardGroup.position.set(...initBoard.pos);
    flowBoardGroup.rotation.y = initBoard.rotY;
    flowBoardGroup.scale.setScalar(initBoard.scale);

    const flowFloorGeo = new THREE.PlaneGeometry(boardW, boardH);
    const flowFloorMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const flowFloor = new THREE.Mesh(flowFloorGeo, flowFloorMat);
    flowFloor.position.set(0, 0, 0.14);
    flowBoardGroup.add(flowFloor);

    const flowBackingGeo = new THREE.BoxGeometry(boardW + 0.36, boardH + 0.36, 0.24);
    const flowFrameMat = new THREE.MeshStandardMaterial({
      color: isDark ? '#1E293B' : '#475569',
      roughness: 0.48,
      metalness: 0.55,
    });
    const flowBacking = new THREE.Mesh(flowBackingGeo, flowFrameMat);
    flowBacking.position.set(0, 0, 0);
    flowBacking.userData = { ownsGeo: true, ownsMat: false };
    flowBoardGroup.add(flowBacking);

    // Two stanchion legs spanning cleanly down to the studio ground plane (y = -0.52)
    const legGeo = new THREE.BoxGeometry(0.28, 3.8, 0.36);
    const legL = new THREE.Mesh(legGeo, flowFrameMat);
    legL.position.set(-boardW * 0.36, -boardH / 2 - 1.2, 0);
    legL.userData = { ownsGeo: true, ownsMat: false };
    const legR = new THREE.Mesh(legGeo, flowFrameMat);
    legR.position.set(boardW * 0.36, -boardH / 2 - 1.2, 0);
    legR.userData = { ownsGeo: true, ownsMat: false };
    flowBoardGroup.add(legL, legR);
    flowBoardGroup.visible = Boolean(propsRef.current.showFlowBoard);
    scene.add(flowBoardGroup);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Pre-build tactile procedural PBR materials for the 6 physical block types with () sub-context skins
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const initialFaceCtx: VoxelBlockFaceContext = {
      uiLabel: liveUiLabel,
      uiValue: liveUiValue,
      lispSnippet: liveLispSnippet,
      asmSnippet: liveAsmSnippet,
      sensorValue: liveSensorValue,
      epochT: propsRef.current.activeT,
    };
    const materials: Record<VoxelBlockId, THREE.MeshStandardMaterial | null> = {
      0: null,
      1: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(1, maxAniso, initialFaceCtx), roughness: 0.78, metalness: 0.1 }),
      2: new THREE.MeshStandardMaterial({
        map: makeVoxelTexture(2, maxAniso, initialFaceCtx),
        roughness: 0.18,
        metalness: 0.12,
        transparent: true,
        opacity: 0.92,
      }),
      3: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(3, maxAniso, initialFaceCtx), roughness: 0.34, metalness: 0.58 }),
      4: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(4, maxAniso, initialFaceCtx), roughness: 0.28, metalness: 0.45 }),
      5: new THREE.MeshStandardMaterial({ map: makeVoxelTexture(5, maxAniso, initialFaceCtx), roughness: 0.36, metalness: 0.24 }),
      6: new THREE.MeshStandardMaterial({
        map: makeVoxelTexture(6, maxAniso, initialFaceCtx),
        emissive: '#10B981',
        emissiveIntensity: 0.38,
        roughness: 0.22,
        metalness: 0.35,
      }),
    };

    const sharedBoxGeo = new THREE.BoxGeometry(0.98, 0.98, 0.98);
    const sharedTileGeo = new THREE.BoxGeometry(0.96, 0.16, 0.96);
    const sharedEdgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
    const sharedPulseGeo = new THREE.SphereGeometry(0.145, 14, 14);
    const pulseGroup = new THREE.Group();
    scene.add(pulseGroup);
    const tubeCurves = new Map<string, THREE.CatmullRomCurve3>();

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

    const pulseMeshes = new Map<string, THREE.Mesh>();

    const syncPulseMeshes = (nowMs: number): boolean => {
      const list = propsRef.current.activePulses ?? [];
      const liveIds = new Set<string>();
      let animating = false;
      for (const p of list) {
        const curve = tubeCurves.get(p.tubeId);
        if (!curve) continue;
        const u = Math.min(1, Math.max(0, (nowMs - p.startedAtMs) / Math.max(200, p.durationMs)));
        if (u >= 1) continue;
        animating = true;
        liveIds.add(p.id);
        let mesh = pulseMeshes.get(p.id);
        if (!mesh) {
          const mat = new THREE.MeshStandardMaterial({
            color: p.colorHex || '#34D399',
            emissive: p.colorHex || '#10B981',
            emissiveIntensity: 1.65,
            roughness: 0.15,
            metalness: 0.2,
          });
          mesh = new THREE.Mesh(sharedPulseGeo, mat);
          pulseGroup.add(mesh);
          pulseMeshes.set(p.id, mesh);
        }
        const pt = curve.getPointAt(u);
        mesh.position.copy(pt);
        const s = 0.85 + Math.sin(u * Math.PI) * 0.55;
        mesh.scale.setScalar(s);
      }
      for (const [id, mesh] of pulseMeshes.entries()) {
        if (!liveIds.has(id)) {
          pulseGroup.remove(mesh);
          (mesh.material as THREE.Material).dispose();
          pulseMeshes.delete(id);
        }
      }
      return animating;
    };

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
      if (syncPulseMeshes(performance.now())) {
        more = true;
      }
      controls.update();
      if (propsRef.current.cameraPoseRef) {
        propsRef.current.cameraPoseRef.current = {
          pos: [
            Number(camera.position.x.toFixed(2)),
            Number(camera.position.y.toFixed(2)),
            Number(camera.position.z.toFixed(2)),
          ],
          target: [
            Number(controls.target.x.toFixed(2)),
            Number(controls.target.y.toFixed(2)),
            Number(controls.target.z.toFixed(2)),
          ],
        };
      }
      renderer.render(scene, camera);
      if (more) scheduleRender();
    };

    const scheduleRender = () => {
      if (disposed || scheduled) return;
      scheduled = true;
      rafId = window.requestAnimationFrame(draw);
    };

    const flyTo = (pos: [number, number, number], target: [number, number, number], instant = false) => {
      if (instant) {
        goalPos = null;
        goalTarget = null;
        camera.position.set(...pos);
        controls.target.set(...target);
        controls.update();
      } else {
        goalPos = new THREE.Vector3(...pos);
        goalTarget = new THREE.Vector3(...target);
      }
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
      if (!ctx || !propsRef.current.showFlowBoard || floorHitRectsRef.current.length === 0) return null;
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

    let lastHoverAt = 0;
    let lastHoveredTube: THREE.Mesh | null = null;
    let lastHoveredEmissive = 0;

    const clearTubeHighlight = () => {
      if (lastHoveredTube && lastHoveredTube.material instanceof THREE.MeshStandardMaterial) {
        lastHoveredTube.material.emissiveIntensity = lastHoveredEmissive;
      }
      lastHoveredTube = null;
    };

    const onLeave = () => {
      clearTubeHighlight();
      if (previewMesh.visible) {
        previewMesh.visible = false;
        scheduleRender();
      }
      setHoverTip(null);
    };

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const rect = renderer.domElement.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const hit = rayHit(e.clientX, e.clientY);

      if (!hit || !hit.face) {
        if (previewMesh.visible) {
          previewMesh.visible = false;
          scheduleRender();
        }
        // Throttled inspection raycast for tubes, bus bridges, and disconnected specialist rails
        if (now - lastHoverAt > 36) {
          lastHoverAt = now;
          const ctx = ctxRef.current;
          if (ctx && ctx.inspectables.length > 0) {
            pointer.x = (relX / rect.width) * 2 - 1;
            pointer.y = -(relY / rect.height) * 2 + 1;
            raycaster.setFromCamera(pointer, camera);
            const iHits = raycaster.intersectObjects(ctx.inspectables, false);
            const ih = iHits[0];
            clearTubeHighlight();
            if (ih && ih.object.userData.tip) {
              const targetVisual = (ih.object.userData.visualMesh as THREE.Mesh | undefined) ?? (ih.object instanceof THREE.Mesh ? ih.object : null);
              if (targetVisual && targetVisual.material instanceof THREE.MeshStandardMaterial && ih.object.userData.highlightable) {
                lastHoveredTube = targetVisual;
                lastHoveredEmissive = targetVisual.material.emissiveIntensity;
                targetVisual.material.emissiveIntensity = Math.max(1.45, lastHoveredEmissive + 0.65);
                scheduleRender();
              }
              const tip = ih.object.userData.tip as Omit<HoverTooltipState, 'x' | 'y'>;
              renderer.domElement.style.cursor = 'help';
              setHoverTip({ ...tip, x: relX, y: relY });
              return;
            }
          }
          const floorNodeId = rayFloorNode(e.clientX, e.clientY);
          renderer.domElement.style.cursor = floorNodeId ? 'pointer' : 'crosshair';
          setHoverTip(null);
        }
        return;
      }

      clearTubeHighlight();
      renderer.domElement.style.cursor = 'crosshair';
      const ud = hit.object.userData as {
        kind: 'block' | 'base';
        t: 0 | 1 | 2 | 3;
        x: number;
        y: number;
        z: number;
        blockId?: VoxelBlockId;
      };
      const {
        selectedTool: tool,
        interactionMode: mode,
        viewMode: vm,
        hasMultiRails: multi,
        epocPlanet: planet,
      } = propsRef.current;
      const [ox, oy, oz] = getEpochOrigin(vm, ud.t);
      if (mode === 'select') {
        if (ud.kind === 'block') {
          renderer.domElement.style.cursor = 'pointer';
          previewMesh.position.set(...localToWorld(ud.x, ud.y, ud.z, ox, oy, oz, multi));
          (previewMesh.material as THREE.LineBasicMaterial).color.set('#0EA5E9');
          previewMesh.visible = true;
        } else {
          renderer.domElement.style.cursor = 'default';
          previewMesh.visible = false;
        }
      } else if (tool === 0) {
        if (ud.kind === 'block') {
          previewMesh.position.set(...localToWorld(ud.x, ud.y, ud.z, ox, oy, oz, multi));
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
          previewMesh.position.set(...localToWorld(nx, ny, nz, ox, oy, oz, multi));
          (previewMesh.material as THREE.LineBasicMaterial).color.set('#0EA5E9');
          previewMesh.visible = true;
        } else {
          previewMesh.visible = false;
        }
      }

      if (now - lastHoverAt > 40) {
        lastHoverAt = now;
        const spec = planet?.specialists.find((s) => s.threadSlot === ud.z);
        const laneAccent = spec
          ? spec.enabled
            ? spec.status === 'FAULT'
              ? '#FB7185'
              : getSpecialistColor(ud.z)
            : '#64748B'
          : '#0EA5E9';
        if (ud.kind === 'block' && ud.blockId && ud.blockId > 0) {
          const holon = getHolonAt(propsRef.current.world, ud.t, ud.x, ud.y, ud.z);
          const physRep = propsRef.current.physicalReport;
          const tRep = propsRef.current.tautReport;
          const isFloating = physRep.floatingCoords.some(
            (c) => c.t === ud.t && c.x === ud.x && c.y === ud.y && c.z === ud.z
          );
          const conflictCount = tRep.conflictPairs.filter(
            (p) =>
              (p.a.t === ud.t && p.a.x === ud.x && p.a.y === ud.y && p.a.z === ud.z) ||
              (p.b.t === ud.t && p.b.x === ud.x && p.b.y === ud.y && p.b.z === ud.z)
          ).length;
          const rows: Array<{ k: string; v: string }> = [
            { k: 'Coord', v: `t=${ud.t} (${QUADBIT_PLANE_NAMES[ud.t]}) · (${ud.x},${ud.y},${ud.z})` },
            {
              k: 'Physics',
              v: isFloating ? 'FLOATING (needs support)' : 'GROUNDED (supported)',
            },
          ];
          if (conflictCount > 0) {
            rows.push({ k: 'Tautology', v: `${conflictCount} contradiction${conflictCount === 1 ? '' : 's'}` });
          }
          if (holon) {
            rows.push({ k: 'Purpose', v: holon.selfState.purpose });
            rows.push({ k: 'self.state', v: `${holon.selfState.lastOutput} (${holon.selfState.status})` });
            rows.push({ k: 'Shape', v: `${holon.morphShape.replace('_', ' ')} · ${holon.selfState.signature}` });
            rows.push({ k: 'onChange', v: `#${holon.selfState.onChangeCount} · ${holon.selfState.prevValue}→${holon.selfState.value}` });
            if (holon.linkedWidgetId) rows.push({ k: 'Qt<T> Link', v: holon.linkedWidgetId });
          }
          if (spec) {
            rows.push({
              k: 'Specialist',
              v: `${spec.name} · s${spec.threadSlot} · core ${spec.core} · ${spec.enabled ? spec.status : 'OFF'}`,
            });
            if (spec.lastOutput) rows.push({ k: 'Last Out', v: spec.lastOutput });
          }
          rows.push({ k: 'Action', v: holon ? 'Click inspect · Right-click menu · Dbl-click internals' : 'Click edit · Right-click menu · Dbl-click inspect' });
          setHoverTip({
            x: relX,
            y: relY,
            badge: holon ? `${holon.group.toUpperCase()} HOLON · ${holon.selfState.status}` : `BLOCK · t=${ud.t}`,
            title: holon ? holon.selfState.holonName : BLOCK_NAMES[ud.blockId],
            accentHex: conflictCount > 0 ? '#F59E0B' : holon ? holon.selfState.accentHex : laneAccent,
            rows,
          });
        } else if (spec) {
          setHoverTip({
            x: relX,
            y: relY,
            badge: `RAIL s${spec.threadSlot} · ${spec.enabled ? spec.status : 'OFF'}`,
            title: spec.name,
            accentHex: laneAccent,
            rows: [
              { k: 'Cell', v: `t=${ud.t} (${QUADBIT_PLANE_NAMES[ud.t]}) · (${ud.x},${ud.z})` },
              { k: 'Entry', v: `${spec.entrySymbol} (core ${spec.core})` },
              { k: 'Role', v: spec.role },
              { k: 'Caps', v: spec.capabilities.join(', ') || '—' },
              { k: 'Bus', v: `44B ws · 16B self · 4B bind · ${spec.sealHex.slice(0, 10)}` },
            ],
          });
        } else {
          setHoverTip({
            x: relX,
            y: relY,
            badge: `CELL · t=${ud.t}`,
            title: `${QUADBIT_PLANE_NAMES[ud.t]} (${ud.x}, 0, ${ud.z})`,
            accentHex: '#38BDF8',
            rows: [
              { k: 'Slot', v: `x=${ud.x} · z=${ud.z} (layer y=0)` },
              {
                k: 'Mode',
                v:
                  mode === 'build'
                    ? tool === 0
                      ? 'Erase mode (click block to remove)'
                      : `Build mode · click to place ${BLOCK_NAMES[tool]}`
                    : 'Select mode · drag blocks from drawer or switch to Build',
              },
            ],
          });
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
        // Check clickable connecting tubes first (wide invisible hit collider)
        const ctx = ctxRef.current;
        if (ctx && ctx.inspectables.length > 0 && propsRef.current.onSelectTube) {
          const rect = renderer.domElement.getBoundingClientRect();
          pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointer, camera);
          const iHits = raycaster.intersectObjects(ctx.inspectables, false);
          const tubeHit = iHits.find((h) => h.object.userData.kind === 'tube' && typeof h.object.userData.tubeId === 'string');
          if (tubeHit) {
            propsRef.current.onSelectTube(tubeHit.object.userData.tubeId as string);
            return;
          }
        }
        // Check clickable ASM/Lisp floor cards to recursively drill into an included HWA
        const floorNodeId = rayFloorNode(e.clientX, e.clientY);
        if (floorNodeId && propsRef.current.onDrillFlowNode) {
          propsRef.current.onDrillFlowNode(floorNodeId);
        } else if (e.button === 0 && propsRef.current.onSelectTube) {
          propsRef.current.onSelectTube(null);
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
        const {
          selectedTool: tool,
          interactionMode: mode,
          activeHolonBrush: brush,
          onBreakVoxel: breakFn,
          onPlaceVoxel: placeFn,
          onDropHolon: dropHolonFn,
          onSelectHolon: selectHolonFn,
          onSelectBlock: selectBlockFn,
          onSelectEpoch: selFn,
          world: curWorld,
        } = propsRef.current;

        if (ud.t !== propsRef.current.activeT) {
          selFn(ud.t);
        }

        // SELECT mode: inspect only — UNLESS a holon brush is armed (toolbox click-to-place).
        if (mode === 'select' && button === 0 && !shiftKey && !brush) {
          if (ud.kind === 'block' && ud.blockId && ud.blockId > 0) {
            selectBlockFn?.({ t: ud.t, x: ud.x, y: ud.y, z: ud.z, blockId: ud.blockId });
            if (getHolonAt(curWorld, ud.t, ud.x, ud.y, ud.z)) {
              selectHolonFn?.({ t: ud.t, x: ud.x, y: ud.y, z: ud.z });
            } else {
              selectHolonFn?.(null);
            }
          } else {
            selectBlockFn?.(null);
            selectHolonFn?.(null);
          }
          return;
        }

        if (button === 2) {
          if (ud.kind === 'block' && ud.blockId && ud.blockId > 0) {
            if (propsRef.current.onContextMenuBlock) {
              propsRef.current.onContextMenuBlock(
                { t: ud.t, x: ud.x, y: ud.y, z: ud.z, blockId: ud.blockId },
                e.clientX,
                e.clientY
              );
              return;
            }
            breakFn(ud.t, ud.x, ud.y, ud.z);
            selectHolonFn?.(null);
            selectBlockFn?.(null);
          }
          return;
        }

        if (shiftKey || tool === 0) {
          if (ud.kind === 'block') {
            breakFn(ud.t, ud.x, ud.y, ud.z);
            selectHolonFn?.(null);
            selectBlockFn?.(null);
          }
          return;
        }

        // If user clicked an existing holon without a brush armed, select it for inspection
        if (ud.kind === 'block' && !brush && getHolonAt(curWorld, ud.t, ud.x, ud.y, ud.z) && selectHolonFn) {
          selectHolonFn({ t: ud.t, x: ud.x, y: ud.y, z: ud.z });
          if (ud.blockId && ud.blockId > 0) {
            selectBlockFn?.({ t: ud.t, x: ud.x, y: ud.y, z: ud.z, blockId: ud.blockId });
          }
          return;
        }

        const nx = ud.kind === 'base' ? ud.x : ud.x + Math.round(faceNormal.x);
        const ny = ud.kind === 'base' ? 0 : ud.y + Math.round(faceNormal.y);
        const nz = ud.kind === 'base' ? ud.z : ud.z + Math.round(faceNormal.z);
        if (inBounds4D(ud.t, nx, ny, nz)) {
          if (brush && dropHolonFn) {
            dropHolonFn(ud.t, nx, ny, nz, brush);
            selectHolonFn?.({ t: ud.t, x: nx, y: ny, z: nz });
            selectBlockFn?.({ t: ud.t, x: nx, y: ny, z: nz, blockId: brush.voxelBlockId });
          } else {
            placeFn(ud.t, nx, ny, nz, tool);
            selectBlockFn?.({ t: ud.t, x: nx, y: ny, z: nz, blockId: tool });
          }
        }
      };

      // Defer single-click slightly on placed blocks so double-click drills in / opens modal cleanly without accidental edit
      if (pendingClickTimer !== null) {
        window.clearTimeout(pendingClickTimer);
        pendingClickTimer = null;
      }
      if (
        ud.kind === 'block' &&
        (propsRef.current.onDoubleClickBlock || propsRef.current.onExplodeBlock) &&
        button === 0 &&
        !shiftKey
      ) {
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
      const dblFn = propsRef.current.onDoubleClickBlock ?? propsRef.current.onExplodeBlock;
      if (!dblFn) return;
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
        dblFn({ t: ud.t, x: ud.x, y: ud.y, z: ud.z, blockId: ud.blockId });
      }
    };

    const onCtx = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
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

    const holonGeoPool = createHolonMorphGeometryPool();

    ctxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      worldGroup,
      pulseGroup,
      tubeCurves,
      pickables: [],
      inspectables: [],
      previewMesh,
      groundMat,
      flowBoardGroup,
      flowFloor,
      flowFloorMat,
      flowFrameMat,
      grid,
      hemi,
      rim,
      materials,
      sharedBoxGeo,
      sharedTileGeo,
      sharedEdgeGeo,
      sharedPulseGeo,
      holonGeoPool,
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
      renderer.domElement.removeEventListener('pointerleave', onLeave);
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
      sharedPulseGeo.dispose();
      pulseMeshes.forEach((m) => (m.material as THREE.Material).dispose());
      pulseMeshes.clear();
      holonGeoPool.dispose();
      disposeMorphismGeometryCache();
      disposeSensorModelGeoCache();
      disposeQtBlockGeoCache();
      (previewMesh.material as THREE.Material).dispose();
      flowFloorMat.map?.dispose();
      flowFloorMat.dispose();
      flowFloorGeo.dispose();
      flowFrameMat.dispose();
      flowBackingGeo.dispose();
      legGeo.dispose();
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
    ctx.flowFrameMat.color.set(isDark ? '#1E293B' : '#475569');
    ctx.requestRender();
  }, [theme]);

  // Repaint the live () sub-context block skins whenever live UI/Lisp/ASM/sensor context changes
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();
    const faceCtx: VoxelBlockFaceContext = {
      uiLabel: liveUiLabel,
      uiValue: liveUiValue,
      lispSnippet: liveLispSnippet,
      asmSnippet: liveAsmSnippet,
      sensorValue: liveSensorValue,
      epochT: activeT,
    };
    ([1, 2, 3, 4, 5, 6] as const).forEach((bid) => {
      const mat = ctx.materials[bid];
      if (!mat) return;
      mat.map?.dispose();
      mat.map = makeVoxelTexture(bid, maxAniso, faceCtx);
      mat.needsUpdate = true;
    });
    ctx.requestRender();
  }, [liveUiLabel, liveUiValue, liveLispSnippet, liveAsmSnippet, liveSensorValue, activeT]);

  // Repaint the live ASM/Lisp Flow Display Board texture whenever the active HWA node or theme changes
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

  // Smoothly fly camera AND reposition upright Flow Display Board when viewMode, rail count, or board visibility changes
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.flowBoardGroup.visible = Boolean(showFlowBoard);
    const tf = getFlowBoardTransform(viewMode, hasMultiRails);
    ctx.flowBoardGroup.position.set(...tf.pos);
    ctx.flowBoardGroup.rotation.y = tf.rotY;
    ctx.flowBoardGroup.scale.setScalar(tf.scale);
    const preset = getCameraPreset(viewMode, ctx.camera.aspect, hasMultiRails, Boolean(showFlowBoard));
    ctx.flyTo(preset.pos, preset.target);
  }, [viewMode, hasMultiRails, showFlowBoard]);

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
    ctx.inspectables = [];
    ctx.tubeCurves.clear();

    const floatingSet = new Set(
      physicalReport.floatingCoords.map((c) => `${c.t}:${c.x}:${c.y}:${c.z}`)
    );

    const visibleEpochs: Array<0 | 1 | 2 | 3> = viewMode === 'edit3dt' ? [activeT] : [0, 1, 2, 3];
    const specialistsBySlot = new Map(
      (epocPlanet?.specialists ?? []).map((sp) => [sp.threadSlot, sp])
    );

    const railDeckWidth = VOXEL_GRID * VOXEL_STEP + 0.34;
    const railDepth = 1.24;

    for (const t of visibleEpochs) {
      const [ox, oy, oz] = getEpochOrigin(viewMode, t);
      const isFocused = t === activeT;

      // Grounded baseplates: visually disconnected individual physical rails for multi-specialist EPOC planets!
      for (let z = 0; z < 4; z += 1) {
        const laneSpec = specialistsBySlot.get(z as 0 | 1 | 2 | 3);
        const laneActive = Boolean(laneSpec && laneSpec.enabled);
        const laneAccent = laneSpec
          ? laneSpec.enabled
            ? laneSpec.status === 'FAULT'
              ? '#FB7185'
              : getSpecialistColor(z)
            : '#475569'
          : '#64748B';
        const wz = laneZCenter(z, oz, hasMultiRails);

        if (hasMultiRails) {
          // Physically independent chassis rail plinth for specialist slot z (wide open air gap between lanes!)
          const plinthGeo = new THREE.BoxGeometry(railDeckWidth, 0.14, railDepth);
          const plinthMat = new THREE.MeshStandardMaterial({
            color: laneActive
              ? isDark
                ? '#152036'
                : '#E2EBF6'
              : isDark
                ? '#0F1521'
                : '#CBD5E1',
            roughness: 0.62,
            metalness: 0.38,
            transparent: !laneActive,
            opacity: laneActive ? 1 : 0.42,
          });
          const plinth = new THREE.Mesh(plinthGeo, plinthMat);
          plinth.position.set(ox, oy - 0.17, wz);
          plinth.receiveShadow = !ctx.isSoftwareGl;
          plinth.userData = {
            ownsGeo: true,
            ownsMat: true,
            tip: laneSpec
              ? {
                  badge: `RAIL s${z} · ${laneSpec.enabled ? laneSpec.status : 'OFF'}`,
                  title: laneSpec.name,
                  accentHex: laneAccent,
                  rows: [
                    { k: 'Entry', v: `${laneSpec.entrySymbol} (core ${laneSpec.core})` },
                    { k: 'Role', v: laneSpec.role },
                    { k: 'Caps', v: laneSpec.capabilities.join(', ') || '—' },
                    { k: 'Bus', v: `44B ws · 16B self · 4B bind · ${laneSpec.sealHex.slice(0, 10)}` },
                  ],
                }
              : undefined,
          };
          ctx.worldGroup.add(plinth);
          if (laneSpec) ctx.inspectables.push(plinth);

          // Twin color-coded side trim rails strictly bounding THIS specialist's rail
          const trimGeo = new THREE.BoxGeometry(railDeckWidth + 0.06, 0.075, 0.09);
          const trimMat = new THREE.MeshStandardMaterial({
            color: laneAccent,
            emissive: laneActive ? laneAccent : '#000000',
            emissiveIntensity: laneActive ? (laneSpec?.status === 'FAULT' ? 0.9 : 0.55) : 0,
            roughness: 0.3,
            metalness: 0.68,
          });
          const frontTrim = new THREE.Mesh(trimGeo, trimMat);
          frontTrim.position.set(ox, oy - 0.095, wz + railDepth / 2);
          frontTrim.userData = { ownsGeo: true, ownsMat: true };
          const backTrim = new THREE.Mesh(trimGeo, trimMat);
          backTrim.position.set(ox, oy - 0.095, wz - railDepth / 2);
          backTrim.userData = { ownsGeo: false, ownsMat: false };
          ctx.worldGroup.add(frontTrim, backTrim);

          // End-cap bumper feet grounding each disconnected rail cleanly onto the planet floor (y = -0.36)
          const footGeo = new THREE.BoxGeometry(0.18, 0.24, railDepth + 0.08);
          const footMat = new THREE.MeshStandardMaterial({
            color: isDark ? '#334155' : '#64748B',
            roughness: 0.36,
            metalness: 0.72,
          });
          const footL = new THREE.Mesh(footGeo, footMat);
          footL.position.set(ox - railDeckWidth / 2 + 0.08, oy - 0.24, wz);
          footL.userData = { ownsGeo: true, ownsMat: true };
          const footR = new THREE.Mesh(footGeo, footMat);
          footR.position.set(ox + railDeckWidth / 2 - 0.08, oy - 0.24, wz);
          footR.userData = { ownsGeo: false, ownsMat: false };
          ctx.worldGroup.add(footL, footR);

          // Compact quiet slot marker pill on front-left end-cap (full details appear cleanly ON HOVER!)
          if (laneSpec && (isFocused || viewMode === 'edit3dt')) {
            const capTex = makeLabelTexture(
              showAllLabels ? `${laneSpec.name} · s${z}` : `s${z} · c${laneSpec.core}`,
              showAllLabels
                ? laneSpec.enabled
                  ? `core:${laneSpec.core} · ${laneSpec.status}`
                  : 'UNBOUND · OFF'
                : laneSpec.enabled
                  ? laneSpec.status
                  : 'OFF',
              isDark,
              laneAccent
            );
            const capGeo = showAllLabels
              ? new THREE.PlaneGeometry(1.9, 0.52)
              : new THREE.PlaneGeometry(1.12, 0.34);
            const capMat = new THREE.MeshBasicMaterial({
              map: capTex,
              transparent: true,
              side: THREE.DoubleSide,
              fog: false,
              opacity: laneSpec.enabled ? 0.96 : 0.45,
            });
            const cap = new THREE.Mesh(capGeo, capMat);
            cap.position.set(ox - railDeckWidth / 2 - (showAllLabels ? 1.15 : 0.68), oy + (showAllLabels ? 0.34 : 0.16), wz);
            cap.rotation.y = viewMode === 'fold5d' ? 0.35 : 0.12;
            cap.userData = {
              ownsGeo: true,
              ownsMat: true,
              tip: {
                badge: `SPECIALIST s${laneSpec.threadSlot} · ${laneSpec.enabled ? laneSpec.status : 'OFF'}`,
                title: laneSpec.name,
                accentHex: laneAccent,
                rows: [
                  { k: 'Entry', v: `${laneSpec.entrySymbol} (core ${laneSpec.core})` },
                  { k: 'Role', v: laneSpec.role },
                  { k: 'Isolation', v: 'Air-gapped :44 private workspace' },
                ],
              },
            };
            ctx.worldGroup.add(cap);
            ctx.inspectables.push(cap);
          }
        }

        for (let x = 0; x < 4; x += 1) {
          const checker = (x + z) % 2 === 0;
          const tileColor =
            laneActive && epocPlanet && epocPlanet.specialists.length > 0
              ? isDark
                ? checker
                  ? '#1A2438'
                  : '#22304A'
                : checker
                  ? '#DBEAFE'
                  : '#E2E8F0'
              : isFocused
                ? isDark
                  ? checker
                    ? '#1E293B'
                    : '#263449'
                  : checker
                    ? '#CBD5E1'
                    : '#E2E8F0'
                : isDark
                  ? '#151E2E'
                  : '#B8C5D4';
          const tileMat = new THREE.MeshStandardMaterial({
            color: tileColor,
            emissive: laneActive ? laneAccent : '#000000',
            emissiveIntensity: laneActive ? (laneSpec?.status === 'FAULT' ? 0.2 : 0.08) : 0,
            roughness: 0.88,
            metalness: 0.08,
          });
          const tile = new THREE.Mesh(ctx.sharedTileGeo, tileMat);
          const [wx, , tileWz] = localToWorld(x, 0, z, ox, oy, oz, hasMultiRails);
          tile.position.set(wx, oy - 0.08, tileWz);
          tile.receiveShadow = !ctx.isSoftwareGl;
          tile.userData = { kind: 'base', t, x, y: -1, z, ownsMat: true };
          ctx.worldGroup.add(tile);
          ctx.pickables.push(tile);
        }

        // Single-rail compact strip (only when NOT in multi-rail separated mode)
        if (!hasMultiRails && laneSpec && (isFocused || viewMode === 'edit3dt')) {
          const stripGeo = new THREE.BoxGeometry(VOXEL_GRID * VOXEL_STEP + 0.08, 0.06, 0.16);
          const stripMat = new THREE.MeshStandardMaterial({
            color: laneAccent,
            emissive: laneSpec.enabled ? laneAccent : '#000000',
            emissiveIntensity: laneSpec.enabled ? 0.5 : 0,
            roughness: 0.35,
            metalness: 0.5,
          });
          const strip = new THREE.Mesh(stripGeo, stripMat);
          strip.position.set(ox, oy - 0.01, wz + 0.52);
          strip.userData = {
            ownsGeo: true,
            ownsMat: true,
            tip: {
              badge: `LANE s${laneSpec.threadSlot} · ${laneSpec.enabled ? laneSpec.status : 'OFF'}`,
              title: laneSpec.name,
              accentHex: laneAccent,
              rows: [
                { k: 'Entry', v: `${laneSpec.entrySymbol} (core ${laneSpec.core})` },
                { k: 'Role', v: laneSpec.role },
              ],
            },
          };
          ctx.worldGroup.add(strip);
          ctx.inspectables.push(strip);

          if (showAllLabels) {
            const badgeTex = makeLabelTexture(
              `${laneSpec.name} · s${z}`,
              laneSpec.enabled ? `core:${laneSpec.core} · ${laneSpec.status}` : 'UNBOUND · OFF',
              isDark,
              laneAccent,
              ctx.renderer.capabilities.getMaxAnisotropy()
            );
            const badgeGeo = new THREE.PlaneGeometry(1.75, 0.48);
            const badgeMat = new THREE.MeshBasicMaterial({
              map: badgeTex,
              transparent: true,
              side: THREE.DoubleSide,
              fog: false,
              opacity: laneSpec.enabled ? 1 : 0.48,
            });
            const badge = new THREE.Mesh(badgeGeo, badgeMat);
            badge.position.set(ox - HALF_EXTENT - 1.55, oy + 0.38, wz);
            badge.rotation.y = viewMode === 'fold5d' ? 0.35 : 0.18;
            badge.userData = {
              ownsGeo: true,
              ownsMat: true,
              tip: {
                badge: `LANE BADGE s${laneSpec.threadSlot}`,
                title: laneSpec.name,
                accentHex: laneAccent,
                rows: [
                  { k: 'Core', v: `${laneSpec.core} · ${laneSpec.status}` },
                  { k: 'Role', v: laneSpec.role },
                ],
              },
            };
            ctx.worldGroup.add(badge);
            ctx.inspectables.push(badge);
          }
        }
      }

      // Active epoch sky perimeter frame (only in single-slab mode; multi-rail mode uses individual disconnected rails!)
      if (!hasMultiRails && (isFocused || viewMode !== 'edit3dt')) {
        const frameGeo = new THREE.BoxGeometry(VOXEL_GRID * VOXEL_STEP + 0.12, 0.1, VOXEL_GRID * VOXEL_STEP + 0.12);
        const frameMat = new THREE.MeshStandardMaterial({
          color: isFocused ? '#0EA5E9' : '#64748B',
          emissive: isFocused ? '#0284C7' : '#000000',
          emissiveIntensity: isFocused ? 0.45 : 0,
          roughness: 0.35,
          metalness: 0.7,
        });
        const frame = new THREE.Mesh(frameGeo, frameMat);
        frame.position.set(ox, oy - 0.18, oz);
        frame.userData = { ownsGeo: true, ownsMat: true };
        ctx.worldGroup.add(frame);
      }

      // Epoch signage in 4D Strata / 5D Fold modes (compact in hover-label mode so scene breathes)
      if (viewMode !== 'edit3dt') {
        let epochBlockCount = 0;
        for (let ez = 0; ez < 4; ez += 1) {
          for (let ey = 0; ey < 4; ey += 1) {
            for (let ex = 0; ex < 4; ex += 1) {
              if (getVoxel(world, t, ex, ey, ez) !== 0) epochBlockCount += 1;
            }
          }
        }
        const lblTex = makeLabelTexture(
          `t=${t} · ${QUADBIT_PLANE_NAMES[t]}`,
          isFocused ? `Active · ${epochBlockCount} blocks` : `${epochBlockCount} blocks · Click tab`,
          isDark,
          isFocused ? '#0EA5E9' : '#64748B',
          ctx.renderer.capabilities.getMaxAnisotropy()
        );
        const lblGeo = new THREE.PlaneGeometry(viewMode === 'fold5d' ? 3.2 : 2.6, viewMode === 'fold5d' ? 0.88 : 0.72);
        const lblMat = new THREE.MeshBasicMaterial({ map: lblTex, transparent: true, side: THREE.DoubleSide, fog: false });
        const lbl = new THREE.Mesh(lblGeo, lblMat);
        if (viewMode === 'strata4d') {
          lbl.position.set(ox, oy + 4.4, oz - getHalfDepth(hasMultiRails) - 1.35);
        } else {
          lbl.position.set(ox - 4.4, oy + 1.6, oz + 0.4);
          lbl.rotation.y = 0.5;
        }
        lbl.userData = {
          ownsGeo: true,
          ownsMat: true,
          tip: {
            badge: `EPOCH t=${t}`,
            title: QUADBIT_PLANE_NAMES[t],
            accentHex: isFocused ? '#0EA5E9' : '#64748B',
            rows: [
              { k: 'Blocks', v: `${epochBlockCount} active morphisms` },
              { k: 'Status', v: isFocused ? 'Focused epoch' : 'Inactive (select epoch in toolbar)' },
            ],
          },
        };
        ctx.worldGroup.add(lbl);
        ctx.inspectables.push(lbl);
      }

      // Render every solid voxel block in this epoch (bounded morph + unique self.state face for holons)
      const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();
      for (let z = 0; z < 4; z += 1) {
        for (let y = 0; y < 4; y += 1) {
          for (let x = 0; x < 4; x += 1) {
            const id = getVoxel(world, t, x, y, z);
            if (id === 0) continue;
            const [wx, wy, wz] = localToWorld(x, y, z, ox, oy, oz, hasMultiRails);
            const holon = getHolonAt(world, t, x, y, z);
            const coordKey = holonCoordKey(t, x, y, z);
            const isSelectedHolon = Boolean(selectedHolonKey && selectedHolonKey === coordKey);
            const isSelectedBlock = Boolean(selectedBlockKey && selectedBlockKey === coordKey);
            const isDimmedBlock = Boolean(
              focusBlockKeys && focusBlockKeys.length > 0 && !focusBlockKeys.includes(coordKey)
            );
            const linkedWidget = widgets?.find(
              (w) =>
                (holon?.linkedWidgetId && w.id === holon.linkedWidgetId) ||
                (holon?.linkedPartId && w.partId === holon.linkedPartId) ||
                (holon?.linkedQtClass && w.qtClass === holon.linkedQtClass && w.label === holon.holonName)
            );
            const sensorPartId = holon?.linkedPartId || linkedWidget?.partId || '';
            const pickUd = { kind: 'block', t, x, y, z, blockId: id, isHolon: Boolean(holon) };
            const sensorFaceTex =
              sensorPartId && holon
                ? makeHolonSelfStateTexture(holon, maxAniso, linkedWidget, {
                    blockId: id,
                    epochT: t,
                    coordTag: coordKey,
                    lispSnippet: propsRef.current.liveLispSnippet,
                    asmSnippet: propsRef.current.liveAsmSnippet,
                    appName: propsRef.current.liveUiLabel,
                  })
                : sensorPartId
                  ? (ctx.materials[id]?.map as THREE.CanvasTexture | null) ?? null
                  : null;
            const uniqueSensorGrp = sensorPartId
              ? buildUniqueSensorBlockGroup(sensorPartId, holon ?? undefined, sensorFaceTex, {
                  selected: isSelectedHolon || isSelectedBlock,
                  dimmed: isDimmedBlock,
                  isDark,
                  castShadow: !ctx.isSoftwareGl && !isDimmedBlock,
                  receiveShadow: !ctx.isSoftwareGl,
                  pickUserData: pickUd,
                })
              : null;

            const qtBlockClass = !uniqueSensorGrp
              ? holon?.linkedQtClass || linkedWidget?.qtClass || null
              : null;
            const qtFaceTex =
              qtBlockClass && holon
                ? makeHolonSelfStateTexture(holon, maxAniso, linkedWidget, {
                    blockId: id,
                    epochT: t,
                    coordTag: coordKey,
                    lispSnippet: propsRef.current.liveLispSnippet,
                    asmSnippet: propsRef.current.liveAsmSnippet,
                    appName: propsRef.current.liveUiLabel,
                  })
                : null;
            const uniqueQtGrp = qtBlockClass
              ? buildUniqueQtBlockGroup(
                  qtBlockClass as QtElementClass,
                  holon ?? undefined,
                  qtFaceTex,
                  {
                  selected: isSelectedHolon || isSelectedBlock,
                  dimmed: isDimmedBlock,
                  isDark,
                  castShadow: !ctx.isSoftwareGl && !isDimmedBlock,
                  receiveShadow: !ctx.isSoftwareGl,
                  pickUserData: pickUd,
                })
              : null;

            const uniqueCustomGrp = uniqueSensorGrp ?? uniqueQtGrp;
            const useProceduralMorphism =
              renderStyle === 'morphism' && holon?.morphShape !== 'cube';

            if (uniqueCustomGrp) {
              uniqueCustomGrp.position.set(wx, wy, wz);
              ctx.worldGroup.add(uniqueCustomGrp);
              uniqueCustomGrp.traverse((child) => {
                if ((child as THREE.Mesh).isMesh && child.userData.kind === 'block') {
                  ctx.pickables.push(child);
                }
              });
              if (isSelectedHolon || isSelectedBlock) {
                const selMat = new THREE.LineBasicMaterial({
                  color: holon?.selfState.accentHex || '#38BDF8',
                });
                const selWire = new THREE.LineSegments(ctx.sharedEdgeGeo, selMat);
                selWire.scale.setScalar(1.03);
                selWire.position.set(wx, wy, wz);
                selWire.userData = { ownsMat: true };
                ctx.worldGroup.add(selWire);
              }
            } else if (useProceduralMorphism) {
              const spec = buildMorphismGeometrySpec({
                blockId: id,
                holon: holon ?? undefined,
                linkedWidget,
                lispCode: holon?.onChangeExpr || propsRef.current.liveLispSnippet,
                asmCode: propsRef.current.liveAsmSnippet,
              });
              const faceTex = holon
                ? makeHolonSelfStateTexture(holon, maxAniso, linkedWidget, {
                    blockId: id,
                    epochT: t,
                    coordTag: coordKey,
                    lispSnippet: propsRef.current.liveLispSnippet,
                    asmSnippet: propsRef.current.liveAsmSnippet,
                    appName: propsRef.current.liveUiLabel,
                  })
                : (ctx.materials[id]?.map as THREE.CanvasTexture | null) ?? null;
              const grp = buildProceduralMorphismGroup(spec, faceTex, {
                selected: isSelectedHolon || isSelectedBlock,
                dimmed: isDimmedBlock,
                isDark,
                castShadow: !ctx.isSoftwareGl && !isDimmedBlock,
                receiveShadow: !ctx.isSoftwareGl,
                pickUserData: pickUd,
              });
              grp.position.set(wx, wy, wz);
              ctx.worldGroup.add(grp);
              grp.traverse((child) => {
                if ((child as THREE.Mesh).isMesh && child.userData.kind === 'block') {
                  ctx.pickables.push(child);
                }
              });
            } else if (holon) {
              const faceTex = makeHolonSelfStateTexture(holon, maxAniso, linkedWidget, {
                blockId: id,
                epochT: t,
                coordTag: coordKey,
                lispSnippet: propsRef.current.liveLispSnippet,
                asmSnippet: propsRef.current.liveAsmSnippet,
                appName: propsRef.current.liveUiLabel,
              });
              const pickUd = { kind: 'block', t, x, y, z, blockId: id, isHolon: true };
              const grp = buildHolonMorphGroup(
                holon,
                ctx.holonGeoPool,
                faceTex,
                isSelectedHolon,
                isDark,
                !ctx.isSoftwareGl,
                !ctx.isSoftwareGl,
                pickUd
              );
              grp.position.set(wx, wy, wz);
              ctx.worldGroup.add(grp);
              grp.traverse((child) => {
                if ((child as THREE.Mesh).isMesh && child.userData.kind === 'block') {
                  ctx.pickables.push(child);
                }
              });

              if (isSelectedHolon) {
                const selMat = new THREE.LineBasicMaterial({ color: holon.selfState.accentHex || '#38BDF8' });
                const selWire = new THREE.LineSegments(ctx.sharedEdgeGeo, selMat);
                selWire.position.set(wx, wy, wz);
                selWire.userData = { ownsMat: true };
                ctx.worldGroup.add(selWire);
              }
            } else {
              const mat = ctx.materials[id];
              if (!mat) continue;
              const mesh = new THREE.Mesh(ctx.sharedBoxGeo, mat);
              mesh.position.set(wx, wy, wz);
              mesh.castShadow = !ctx.isSoftwareGl;
              mesh.receiveShadow = !ctx.isSoftwareGl;
              mesh.userData = { kind: 'block', t, x, y, z, blockId: id };
              ctx.worldGroup.add(mesh);
              ctx.pickables.push(mesh);

              if (isSelectedBlock) {
                const selMat = new THREE.LineBasicMaterial({ color: '#0EA5E9' });
                const selWire = new THREE.LineSegments(ctx.sharedEdgeGeo, selMat);
                selWire.scale.setScalar(1.06);
                selWire.position.set(wx, wy, wz);
                selWire.userData = { ownsMat: true };
                ctx.worldGroup.add(selWire);
              }
            }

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

      // Tautological contradiction connector bars (slim + translucent with hover inspection)
      if (showOverlays) {
        for (const pair of tautReport.conflictPairs) {
          if (pair.a.t !== t) continue;
          const a = new THREE.Vector3(...localToWorld(pair.a.x, pair.a.y, pair.a.z, ox, oy, oz, hasMultiRails));
          const b = new THREE.Vector3(...localToWorld(pair.b.x, pair.b.y, pair.b.z, ox, oy, oz, hasMultiRails));
          const mid = a.clone().add(b).multiplyScalar(0.5);
          const dir = b.clone().sub(a);
          const barGeo = new THREE.CylinderGeometry(0.052, 0.052, dir.length() + 0.12, 8);
          const barMat = new THREE.MeshStandardMaterial({
            color: '#F59E0B',
            emissive: '#D97706',
            emissiveIntensity: 0.78,
            transparent: true,
            opacity: 0.68,
            depthWrite: false,
          });
          const bar = new THREE.Mesh(barGeo, barMat);
          bar.position.copy(mid);
          bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
          bar.userData = {
            ownsGeo: true,
            ownsMat: true,
            highlightable: true,
            tip: {
              badge: `TAUTOLOGY CONFLICT · t=${t}`,
              title: `(${pair.a.x},${pair.a.y},${pair.a.z}) ↔ (${pair.b.x},${pair.b.y},${pair.b.z})`,
              accentHex: '#F59E0B',
              rows: [
                { k: 'Reason', v: 'Contradictory adjacent polarity/state' },
                { k: 'Action', v: 'Seal or edit one block to restore TAUT status' },
              ],
            },
          };
          ctx.worldGroup.add(bar);
          ctx.inspectables.push(bar);
        }
      }
    }

    // 4D temporal ghost echoes (t-1 and t+1) in Edit 3D+t mode (with hover inspection)
    if (viewMode === 'edit3dt' && showGhosts) {
      const neighbors: Array<{ t: number; color: string; delta: string }> = [
        { t: activeT - 1, color: '#38BDF8', delta: 't-1' },
        { t: activeT + 1, color: '#F59E0B', delta: 't+1' },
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
              const gId = getVoxel(world, n.t, x, y, z);
              if (gId === 0) continue;
              if (getVoxel(world, activeT, x, y, z) !== 0) continue;
              const gHolon = getHolonAt(world, n.t, x, y, z);
              const g = new THREE.Mesh(ctx.sharedBoxGeo, gMat);
              g.position.set(...localToWorld(x, y, z, 0, 0, 0, hasMultiRails));
              g.userData = {
                ownsMat: false,
                tip: {
                  badge: `4D GHOST · ${n.delta} (t=${n.t})`,
                  title: gHolon?.holonName || BLOCK_NAMES[gId],
                  accentHex: n.color,
                  rows: [
                    { k: 'Plane', v: QUADBIT_PLANE_NAMES[n.t] },
                    { k: 'Coord', v: `(${x},${y},${z})` },
                    { k: 'Hint', v: `Switch to t=${n.t} to edit this neighbor block` },
                  ],
                },
              };
              ctx.worldGroup.add(g);
              ctx.inspectables.push(g);
            }
          }
        }
        const tag = new THREE.Object3D();
        (tag as unknown as { material: THREE.Material }).material = gMat;
        tag.userData = { ownsMat: true };
        ctx.worldGroup.add(tag);
      }
    }

    // Connection tubes between NON-TOUCHING connected blocks (slim & translucent so morphisms breathe)
    if (showTubes) {
      const tubeColorMap: Record<VoxelFlowEdgeKind, { color: string; emissive: string }> = {
        wiring: { color: '#38BDF8', emissive: '#0284C7' },
        logic: { color: '#FBBF24', emissive: '#D97706' },
        taut: { color: '#34D399', emissive: '#059669' },
        conflict: { color: '#FB7185', emissive: '#E11D48' },
      };
      const allFlowEdges = computeVoxelFlowEdges(world);
      const visibleEpochSet = new Set<number>(visibleEpochs);
      const collarGeo = new THREE.SphereGeometry(0.06, 8, 8);
      let usedCollar = false;

      for (const edge of allFlowEdges) {
        if (!visibleEpochSet.has(edge.epochT)) continue;
        const [ox, oy, oz] = getEpochOrigin(viewMode, edge.epochT);
        const start = new THREE.Vector3(...localToWorld(edge.from.x, edge.from.y, edge.from.z, ox, oy, oz, hasMultiRails));
        const end = new THREE.Vector3(...localToWorld(edge.to.x, edge.to.y, edge.to.z, ox, oy, oz, hasMultiRails));
        const mid = start.clone().add(end).multiplyScalar(0.5);
        mid.y += Math.min(1.1, 0.32 + edge.manhattanDist * 0.13);

        const curve = new THREE.CatmullRomCurve3([start, mid, end]);
        ctx.tubeCurves.set(edge.id, curve);

        const isSelTube = selectedTubeId === edge.id;
        const hasHighlightSet = Boolean(highlightedTubeIds && highlightedTubeIds.length > 0);
        const isInHighlight = hasHighlightSet && highlightedTubeIds!.includes(edge.id);
        const isDimTube = hasHighlightSet && !isInHighlight && !isSelTube;

        const baseRadius = edge.kind === 'conflict' ? 0.048 : 0.036;
        const radius = isSelTube ? baseRadius * 1.45 : isInHighlight ? baseRadius * 1.2 : baseRadius;
        const pipeGeo = new THREE.TubeGeometry(curve, 18, radius, 8, false);
        const palette = tubeColorMap[edge.kind];
        const pipeMat = new THREE.MeshStandardMaterial({
          color: isSelTube ? '#FFFFFF' : palette.color,
          emissive: isSelTube ? '#38BDF8' : palette.emissive,
          emissiveIntensity: isSelTube
            ? 1.5
            : isInHighlight
              ? 1.05
              : isDimTube
                ? 0.08
                : edge.kind === 'conflict'
                  ? 0.72
                  : 0.36,
          roughness: 0.28,
          metalness: 0.55,
          transparent: true,
          opacity: isSelTube ? 0.92 : isInHighlight ? 0.8 : isDimTube ? 0.14 : 0.5,
          depthWrite: isSelTube || isInHighlight,
        });
        const pipe = new THREE.Mesh(pipeGeo, pipeMat);
        pipe.userData = { ownsGeo: true, ownsMat: true };
        ctx.worldGroup.add(pipe);

        // Generous invisible collider tube (radius = 0.20) so slim translucent tubes remain easy to hover & click
        const hitGeo = new THREE.TubeGeometry(curve, 14, 0.2, 6, false);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitPipe = new THREE.Mesh(hitGeo, hitMat);
        const srcHolon = getHolonAt(world, edge.from.t, edge.from.x, edge.from.y, edge.from.z);
        const tgtHolon = getHolonAt(world, edge.to.t, edge.to.x, edge.to.y, edge.to.z);
        hitPipe.userData = {
          ownsGeo: true,
          ownsMat: true,
          kind: 'tube',
          tubeId: edge.id,
          highlightable: true,
          visualMesh: pipe,
          tip: {
            badge: `TUBE · ${edge.kind.toUpperCase()}`,
            title: `${srcHolon?.holonName || `(${edge.from.x},${edge.from.y},${edge.from.z})`} → ${tgtHolon?.holonName || `(${edge.to.x},${edge.to.y},${edge.to.z})`}`,
            accentHex: palette.color,
            rows: [
              { k: 'Channel', v: `${edge.kind} · t=${edge.epochT}` },
              { k: 'Value', v: srcHolon?.selfState.value || tgtHolon?.selfState.value || '0' },
              { k: 'Action', v: 'Click to inspect & inject test pulse' },
            ],
          },
        };
        ctx.worldGroup.add(hitPipe);
        ctx.inspectables.push(hitPipe);

        const cA = new THREE.Mesh(collarGeo, pipeMat);
        cA.position.copy(start);
        cA.userData = { ownsGeo: false, ownsMat: false };
        const cB = new THREE.Mesh(collarGeo, pipeMat);
        cB.position.copy(end);
        cB.userData = { ownsGeo: false, ownsMat: false };
        ctx.worldGroup.add(cA, cB);
        usedCollar = true;
      }

      if (usedCollar) {
        const geoTag = new THREE.Object3D();
        (geoTag as unknown as { geometry: THREE.BufferGeometry }).geometry = collarGeo;
        geoTag.userData = { ownsGeo: true };
        ctx.worldGroup.add(geoTag);
      } else {
        collarGeo.dispose();
      }
    }

    // 5D resolution spines connecting epochs across t=0..3 (slim & translucent with hover inspection)
    if (viewMode !== 'edit3dt') {
      const pts = [0, 1, 2, 3].map((t) => {
        const [ox, oy, oz] = getEpochOrigin(viewMode, t);
        return new THREE.Vector3(ox, oy + 0.1, oz);
      });
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 36, viewMode === 'fold5d' ? 0.072 : 0.046, 8, false);
      const spineColor = tautReport.status === 'TAUT' ? '#10B981' : '#F59E0B';
      const tubeMat = new THREE.MeshStandardMaterial({
        color: spineColor,
        emissive: tautReport.status === 'TAUT' ? '#059669' : '#D97706',
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.58,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      tube.userData = {
        ownsGeo: true,
        ownsMat: true,
        highlightable: true,
        tip: {
          badge: `5D SPINE · ${tautReport.status}`,
          title: 'Temporal Epoch Spine (t=0..3)',
          accentHex: spineColor,
          rows: [
            { k: 'Physics', v: `${physicalReport.status} (${physicalReport.floatingCoords.length} floating)` },
            { k: 'Tautology', v: `${tautReport.conflictPairs.length} conflict(s)` },
            { k: 'Mode', v: viewMode === 'fold5d' ? '5D Folded' : '4D Strata' },
          ],
        },
      };
      ctx.worldGroup.add(tube);
      ctx.inspectables.push(tube);
    }

    // EPOC Planet Boundary Floor Perimeter + In-Between-Specialists 44:16:4 Bus Messaging Tubes
    if (epocPlanet) {
      const quorum = evaluateEpocQuorum(epocPlanet);
      const boundaryColor =
        quorum.status === 'QUORUM_MET'
          ? '#10B981'
          : quorum.status === 'DEGRADED'
            ? '#F59E0B'
            : quorum.status === 'SPLIT_BRAIN'
              ? '#FB7185'
              : '#38BDF8';

      // Outer Planet Boundary slab enclosing all separated specialist rails cleanly
      const bW = viewMode === 'strata4d' ? 24.4 : 8.4;
      const bD = hasMultiRails ? 4 * MULTI_LANE_PITCH_Z + 1.4 : 7.6;
      const railT = 0.22;
      const railH = 0.22;
      const railY = -0.34;

      const planetPadGeo = new THREE.BoxGeometry(bW, 0.08, bD);
      const planetPadMat = new THREE.MeshStandardMaterial({
        color: isDark ? '#0C1424' : '#E8F0F8',
        roughness: 0.94,
        metalness: 0.05,
      });
      const planetPad = new THREE.Mesh(planetPadGeo, planetPadMat);
      planetPad.position.set(0, -0.4, 0);
      planetPad.receiveShadow = !ctx.isSoftwareGl;
      planetPad.userData = { ownsGeo: true, ownsMat: true };
      ctx.worldGroup.add(planetPad);

      const railMat = new THREE.MeshStandardMaterial({
        color: boundaryColor,
        emissive: boundaryColor,
        emissiveIntensity: 0.42,
        roughness: 0.3,
        metalness: 0.65,
      });
      const hRailGeo = new THREE.BoxGeometry(bW + railT, railH, railT);
      const vRailGeo = new THREE.BoxGeometry(railT, railH, bD);
      const planetTip = {
        badge: `PLANET QUORUM · ${quorum.status}`,
        title: epocPlanet.name,
        accentHex: boundaryColor,
        rows: [
          { k: 'Bind :4', v: quorum.bindMaskBin },
          { k: 'Bound', v: `${quorum.enabledCount}/${epocPlanet.specialists.length} specialists` },
          { k: 'Votes :16', v: `${quorum.votesFor}/${quorum.requiredVotes} required` },
          { k: 'Policy', v: epocPlanet.quorumPolicy },
        ],
      };
      const frontRail = new THREE.Mesh(hRailGeo, railMat);
      frontRail.position.set(0, railY, bD / 2);
      frontRail.userData = { ownsGeo: true, ownsMat: true, tip: planetTip };
      const backRail = new THREE.Mesh(hRailGeo, railMat);
      backRail.position.set(0, railY, -bD / 2);
      backRail.userData = { ownsGeo: false, ownsMat: false, tip: planetTip };
      const leftRail = new THREE.Mesh(vRailGeo, railMat);
      leftRail.position.set(-bW / 2, railY, 0);
      leftRail.userData = { ownsGeo: true, ownsMat: false, tip: planetTip };
      const rightRail = new THREE.Mesh(vRailGeo, railMat);
      rightRail.position.set(bW / 2, railY, 0);
      rightRail.userData = { ownsGeo: false, ownsMat: false, tip: planetTip };
      ctx.worldGroup.add(frontRail, backRail, leftRail, rightRail);
      ctx.inspectables.push(frontRail);

      // Front Planet Boundary plaque resting flush on the outer perimeter rail
      const pTitle = `PLANET: ${epocPlanet.name}`;
      const pSub = `44:16:4 BUS · bind4=${quorum.bindMaskBin} · ${quorum.enabledCount}/${epocPlanet.specialists.length} bound · ${quorum.status}`;
      const plaqueCanvas = document.createElement('canvas');
      plaqueCanvas.width = 1024;
      plaqueCanvas.height = 96;
      const pCtx = plaqueCanvas.getContext('2d')!;
      pCtx.fillStyle = isDark ? 'rgba(9, 14, 24, 0.94)' : 'rgba(255, 255, 255, 0.96)';
      pCtx.fillRect(0, 0, 1024, 96);
      pCtx.strokeStyle = boundaryColor;
      pCtx.lineWidth = 6;
      pCtx.strokeRect(3, 3, 1018, 90);
      pCtx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
      pCtx.font = '700 30px "JetBrains Mono", ui-monospace, monospace';
      pCtx.textBaseline = 'middle';
      pCtx.textAlign = 'center';
      pCtx.fillText(fitCanvasText(pCtx, pTitle, 960), 512, 34);
      pCtx.fillStyle = boundaryColor;
      pCtx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
      pCtx.fillText(fitCanvasText(pCtx, pSub, 960), 512, 68);
      const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
      plaqueTex.colorSpace = THREE.SRGBColorSpace;
      plaqueTex.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
      plaqueTex.needsUpdate = true;

      const plaqueGeo = new THREE.PlaneGeometry(viewMode === 'strata4d' ? 11.4 : 6.8, 0.92);
      const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTex, transparent: false, side: THREE.DoubleSide });
      const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
      plaque.rotation.x = -Math.PI / 2;
      plaque.position.set(0, -0.26, bD / 2 - 0.65);
      plaque.userData = { ownsGeo: true, ownsMat: true, tip: planetTip };
      ctx.worldGroup.add(plaque);
      ctx.inspectables.push(plaque);

      // Inter-specialist 44:16:4 bus messaging tubes visibly leaping across air gaps (slim & translucent)
      if (showTubes) {
        const msgEdges = computeSpecialistMessages(epocPlanet);
        if (msgEdges.length > 0) {
          const [hubOx, hubOy, hubOz] = getEpochOrigin(viewMode, activeT);
          const nodeGeo = new THREE.SphereGeometry(0.09, 10, 10);
          let addedBusGeo = false;

          // Central 44:16:4 Quorum Hub Ring suspended cleanly beside the active epoch's separated specialist rails
          const hubRingGeo = new THREE.TorusGeometry(0.56, 0.042, 10, 28);
          const hubRingMat = new THREE.MeshStandardMaterial({
            color: boundaryColor,
            emissive: boundaryColor,
            emissiveIntensity: 0.56,
            roughness: 0.25,
            metalness: 0.68,
            transparent: true,
            opacity: 0.72,
          });
          const hubRing = new THREE.Mesh(hubRingGeo, hubRingMat);
          hubRing.rotation.x = Math.PI / 2;
          hubRing.position.set(hubOx + HALF_EXTENT + 1.05, hubOy + 2.65, hubOz);
          hubRing.userData = {
            ownsGeo: true,
            ownsMat: true,
            highlightable: true,
            tip: {
              badge: `QUORUM HUB · ${quorum.status}`,
              title: '44:16:4 Bus Arbiter',
              accentHex: boundaryColor,
              rows: [
                { k: 'Bind :4', v: quorum.bindMaskBin },
                { k: 'Votes :16', v: `${quorum.votesFor}/${quorum.enabledCount} (need ${quorum.requiredVotes})` },
                { k: 'Policy', v: epocPlanet.quorumPolicy },
                { k: 'Seal', v: quorum.planetSealHex.slice(0, 12) },
              ],
            },
          };
          ctx.worldGroup.add(hubRing);
          ctx.inspectables.push(hubRing);

          for (const me of msgEdges) {
            const zA = laneZCenter(me.fromSlot, hubOz, hasMultiRails);
            const zB = laneZCenter(me.toSlot, hubOz, hasMultiRails);
            const pA = new THREE.Vector3(hubOx + HALF_EXTENT + 0.65, hubOy + 0.95, zA);
            const pB = new THREE.Vector3(hubOx + HALF_EXTENT + 0.65, hubOy + 0.95, zB);
            const span = Math.abs(zB - zA);
            const arch = new THREE.Vector3(
              hubOx + HALF_EXTENT + 1.15 + span * 0.16,
              hubOy + 2.1 + span * 0.16,
              (zA + zB) * 0.5
            );
            const busCurve = new THREE.CatmullRomCurve3([pA, arch, pB]);
            const busGeo = new THREE.TubeGeometry(
              busCurve,
              24,
              me.lane === 'fault_alert' ? 0.052 : 0.038,
              8,
              false
            );
            const busMat = new THREE.MeshStandardMaterial({
              color: me.colorHex,
              emissive: me.colorHex,
              emissiveIntensity: me.lane === 'fault_alert' ? 0.78 : 0.4,
              roughness: 0.25,
              metalness: 0.6,
              transparent: true,
              opacity: me.lane === 'fault_alert' ? 0.76 : 0.5,
              depthWrite: false,
            });
            const busMesh = new THREE.Mesh(busGeo, busMat);
            busMesh.userData = {
              ownsGeo: true,
              ownsMat: true,
              highlightable: true,
              tip: {
                badge: `44:16:4 BUS · ${me.lane.toUpperCase()}`,
                title: `${me.fromName} (s${me.fromSlot}) ↔ ${me.toName} (s${me.toSlot})`,
                accentHex: me.colorHex,
                rows: [
                  { k: 'Channel', v: me.label },
                  { k: 'Isolation', v: 'Air-gapped :44 workspaces' },
                  { k: 'Epoch', v: `t=${activeT} (${QUADBIT_PLANE_NAMES[activeT]})` },
                ],
              },
            };
            ctx.worldGroup.add(busMesh);
            ctx.inspectables.push(busMesh);

            const nA = new THREE.Mesh(nodeGeo, busMat);
            nA.position.copy(pA);
            nA.userData = { ownsGeo: false, ownsMat: false };
            const nB = new THREE.Mesh(nodeGeo, busMat);
            nB.position.copy(pB);
            nB.userData = { ownsGeo: false, ownsMat: false };
            ctx.worldGroup.add(nA, nB);
            addedBusGeo = true;
          }

          if (addedBusGeo) {
            const busGeoTag = new THREE.Object3D();
            (busGeoTag as unknown as { geometry: THREE.BufferGeometry }).geometry = nodeGeo;
            busGeoTag.userData = { ownsGeo: true };
            ctx.worldGroup.add(busGeoTag);
          } else {
            nodeGeo.dispose();
          }
        }
      }
    }

    ctx.requestRender();
  }, [world, activeT, viewMode, showGhosts, showOverlays, showTubes, showAllLabels, hasMultiRails, selectedHolonKey, selectedBlockKey, renderStyle, selectedTubeId, highlightedTubeIds, focusBlockKeys, widgets, theme, physicalReport, tautReport, epocPlanet]);

  // Execute Story/Inspector camera fly-through commands
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !cameraCommand) return;
    ctx.flyTo(cameraCommand.pos, cameraCommand.target, Boolean(cameraCommand.instant));
  }, [cameraCommand]);

  // Trigger pulse animation loop whenever activePulses change
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !activePulses || activePulses.length === 0) return;
    ctx.requestRender();
  }, [activePulses]);

  const raycastDropCell = (clientX: number, clientY: number): { t: 0 | 1 | 2 | 3; x: number; y: number; z: number } | null => {
    const ctx = ctxRef.current;
    if (!ctx) return null;
    const rect = ctx.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const p = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new THREE.Raycaster();
    rc.setFromCamera(p, ctx.camera);
    const hit = rc.intersectObjects(ctx.pickables, false)[0];
    if (hit && hit.face) {
      const ud = hit.object.userData as { kind: 'block' | 'base'; t: 0 | 1 | 2 | 3; x: number; y: number; z: number };
      const nx = ud.kind === 'base' ? ud.x : ud.x + Math.round(hit.face.normal.x);
      const ny = ud.kind === 'base' ? 0 : ud.y + Math.round(hit.face.normal.y);
      const nz = ud.kind === 'base' ? ud.z : ud.z + Math.round(hit.face.normal.z);
      if (inBounds4D(ud.t, nx, ny, nz)) {
        return { t: ud.t, x: nx, y: ny, z: nz };
      }
    }
    // Fallback: drop into the nearest open y=0..3 cell along the active epoch's center column
    const t = propsRef.current.activeT;
    for (let x = 0; x < 4; x += 1) {
      for (let z = 0; z < 4; z += 1) {
        if (getVoxel(propsRef.current.world, t, x, 0, z) === 0) {
          return { t, x, y: 0, z };
        }
      }
    }
    return { t, x: 1, y: 1, z: 1 };
  };

  const handleStageDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    const types = e.dataTransfer.types;
    if (
      !types.includes(HOLON_DRAG_MIME) &&
      !types.includes(BLOCK_DRAG_MIME) &&
      !types.includes('text/plain')
    ) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
    const ctx = ctxRef.current;
    if (ctx) {
      const cell = raycastDropCell(e.clientX, e.clientY);
      if (cell) {
        const [ox, oy, oz] = getEpochOrigin(propsRef.current.viewMode, cell.t);
        ctx.previewMesh.position.set(...localToWorld(cell.x, cell.y, cell.z, ox, oy, oz, propsRef.current.hasMultiRails));
        (ctx.previewMesh.material as THREE.LineBasicMaterial).color.set('#10B981');
        ctx.previewMesh.visible = true;
        ctx.requestRender();
      }
    }
  };

  const handleStageDragLeave = () => {
    setIsDragOver(false);
    const ctx = ctxRef.current;
    if (ctx && ctx.previewMesh.visible) {
      ctx.previewMesh.visible = false;
      ctx.requestRender();
    }
  };

  const handleStageDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const ctx = ctxRef.current;
    if (ctx && ctx.previewMesh.visible) {
      ctx.previewMesh.visible = false;
      ctx.requestRender();
    }
    const rawBlock = e.dataTransfer.getData(BLOCK_DRAG_MIME);
    if (rawBlock) {
      const parsedBlock = Number.parseInt(rawBlock, 10);
      if (parsedBlock >= 1 && parsedBlock <= 6) {
        const cell = raycastDropCell(e.clientX, e.clientY);
        if (!cell) return;
        if (cell.t !== propsRef.current.activeT) propsRef.current.onSelectEpoch(cell.t);
        const bid = parsedBlock as VoxelBlockId;
        if (propsRef.current.onDropBlock) {
          propsRef.current.onDropBlock(cell.t, cell.x, cell.y, cell.z, bid);
        } else {
          propsRef.current.onPlaceVoxel(cell.t, cell.x, cell.y, cell.z, bid);
        }
        return;
      }
    }
    const rawId = e.dataTransfer.getData(HOLON_DRAG_MIME) || e.dataTransfer.getData('text/plain');
    if (!rawId) return;
    if (rawId.startsWith('block:')) {
      const parsedBlock = Number.parseInt(rawId.slice(6), 10);
      if (parsedBlock >= 1 && parsedBlock <= 6) {
        const cell = raycastDropCell(e.clientX, e.clientY);
        if (!cell) return;
        if (cell.t !== propsRef.current.activeT) propsRef.current.onSelectEpoch(cell.t);
        const bid = parsedBlock as VoxelBlockId;
        if (propsRef.current.onDropBlock) {
          propsRef.current.onDropBlock(cell.t, cell.x, cell.y, cell.z, bid);
        } else {
          propsRef.current.onPlaceVoxel(cell.t, cell.x, cell.y, cell.z, bid);
        }
        return;
      }
    }
    const item = getHolonToolboxItemById(rawId);
    if (!item || !propsRef.current.onDropHolon) return;
    const cell = raycastDropCell(e.clientX, e.clientY);
    if (!cell) return;
    if (cell.t !== propsRef.current.activeT) propsRef.current.onSelectEpoch(cell.t);
    propsRef.current.onDropHolon(cell.t, cell.x, cell.y, cell.z, item);
    propsRef.current.onSelectHolon?.(cell);
  };

  return (
    <div
      ref={hostRef}
      onDragOver={handleStageDragOver}
      onDragLeave={handleStageDragLeave}
      onDrop={handleStageDrop}
      aria-label="Interactive Voxel 3D+t over 4D block world"
      className={`relative h-full w-full cursor-crosshair overflow-hidden ${isDragOver ? 'ring-2 ring-inset ring-emerald-400' : ''}`}
    >
      {hoverTip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-30 w-64 rounded-md border bg-white/95 px-2.5 py-2 text-[11px] text-slate-900 shadow-lg dark:bg-[#0B1220]/95 dark:text-slate-100"
          style={{
            left: Math.min(Math.max(hoverTip.x + 14, 12), Math.max(12, (hostRef.current?.clientWidth ?? 600) - 270)),
            top: Math.min(Math.max(hoverTip.y + 14, 12), Math.max(12, (hostRef.current?.clientHeight ?? 400) - 135)),
            borderColor: hoverTip.accentHex,
          }}
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[9px] font-bold uppercase tracking-wide opacity-80">
            <span style={{ color: hoverTip.accentHex }}>{hoverTip.badge}</span>
          </div>
          <div className="mt-0.5 truncate font-mono text-[11px] font-bold">{hoverTip.title}</div>
          <div className="mt-1 space-y-0.5 border-t border-slate-200 pt-1 text-[10px] dark:border-slate-700/80">
            {hoverTip.rows.map((r) => (
              <div key={r.k} className="flex justify-between gap-2">
                <span className="shrink-0 text-slate-500 dark:text-slate-400">{r.k}</span>
                <span className="truncate text-right font-mono text-slate-800 dark:text-slate-200">{r.v}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
