import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  Layers,
  Link2,
  Loader2,
  RefreshCw,
  Repeat,
  Sparkles,
  Unlink2,
  X,
} from 'lucide-react';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_CHIP_VARIANTS,
  ESP32_PROFILES,
  type Esp32ChipVariantId,
  type Esp32DisplayProfile,
} from '../engine/esp32s3';
import { createEpocPlanet } from '../engine/epoc_planet';
import {
  DEFAULT_PIPELINE_STEPS,
  DEFAULT_STAGE_STEPS,
  deriveStageStepsFromPipeline,
  getTeamDisplayLabel,
  loadOllamaConfig,
  normalizePipelineTeamSelection,
  normalizeStudioTeams,
  resolveTeamPipelineSteps,
  saveOllamaConfig,
  type PipelineStepSlot,
  type PipelineTeamSelection,
  type StageRecursionConfig,
  type StudioTeam,
} from '../engine/ollama_config';
import {
  runRecursiveAppPipeline,
  type PipelineStageStatus,
  type RecursivePipelineResult,
} from '../engine/recursive_pipeline';
import type { VisualVerificationResult } from '../engine/visual_fb_verifier';
import type { PipelineDebugLogEntry } from '../engine/pipeline_debug_log';
import type { SpecialistHandoff } from '../engine/specialist_bus';
import {
  type QuorumDecision,
  type QuorumInterposerState,
} from '../engine/llm_interposer';
import { PipelineProgressModal } from './PipelineProgressModal';
import {
  upsertStepTuningRecord,
  type StepTuningRecord,
} from '../engine/step_tuning_log';
import { hex16, hex32, type EmitTargetLang } from '../engine/cqnl';
import {
  LAYER_N_KEYS,
  LAYER_N_LABELS,
  MAX_CONTAINER_CAPACITY,
  Q16_BAN3,
  Q16_TWO_PI,
  buildSelfContainer,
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
  createHolonQt6,
  tickHolonQt6,
  type AtomKindId,
  type GoldModalSpec,
  type HolonQt6State,
  type QtLinkMode,
} from '../engine/qt_bridge';
import { buildOscilloscopeTraceFromSelf } from '../engine/oscilloscope_5d';
import { OscilloscopeDebuggerView } from './OscilloscopeDebuggerView';
import { QtInterposerDrawer } from './QtInterposerDrawer';
import type { ActiveTab } from './TopBar';

interface SelfLandingViewProps {
  onNavigate: (tab: Exclude<ActiveTab, 'landing'>) => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
  onLaunchGeneratedApp?: (result: RecursivePipelineResult) => void;
}

type LandingDim = ManifoldDim | 'quadbit';

const DIMS: Array<{ id: LandingDim; label: string }> = [
  { id: '5d', label: '5D' },
  { id: '4d', label: '4D' },
  { id: '3d', label: '3D' },
  { id: '2d', label: '2D' },
  { id: '1d', label: '1D' },
  { id: 'quadbit', label: 'qb||()' },
];

const LANGS: Array<{ id: EmitTargetLang; label: string }> = [
  { id: 'cpp', label: 'C++' },
  { id: 'ts', label: 'TS' },
  { id: 'lisp', label: 'Lisp' },
  { id: 'asm', label: 'ASM' },
];

const NAV_LINKS: Array<{ id: Exclude<ActiveTab, 'landing'>; label: string }> = [
  { id: 'book', label: 'Textbook' },
  { id: 'examples', label: 'Examples' },
  { id: 'lab', label: 'Lab' },
  { id: 'esp32ide', label: 'Studio 5D' },
  { id: 'workbench', label: 'Workbench' },
  { id: 'fb0', label: 'fb0 & HWA' },
  { id: 'memory', label: 'Memory' },
  { id: 'instructions', label: 'ISA' },
];

const SAMPLE_QUERIES = ['klein', 'penrose cat', 'ottawa helix', 'e+pi lattice', '()'];

function atomColor(atom: KleeneAtom, alpha = 1): string {
  if (atom === 0) return `rgba(100, 150, 210, ${alpha})`;
  if (atom === 1) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(167, 139, 250, ${alpha})`;
}

// 16 vertices & 32 edges of the unit 4D tesseract {-1, +1}^4
const TESSERACT_VERTS: ReadonlyArray<[number, number, number, number]> = Array.from(
  { length: 16 },
  (_, i) => [
    i & 1 ? 1 : -1,
    i & 2 ? 1 : -1,
    i & 4 ? 1 : -1,
    i & 8 ? 1 : -1,
  ]
);

const TESSERACT_EDGES: ReadonlyArray<[number, number]> = (() => {
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < 16; i += 1) {
    for (let bit = 0; bit < 4; bit += 1) {
      const j = i | (1 << bit);
      if (j !== i) edges.push([i, j]);
    }
  }
  return edges;
})();

const CUBE_VERTS: ReadonlyArray<[number, number, number]> = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];

const CUBE_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/**
 * Crisp pure-vector 60fps renderer for the 256-slot `self[]` manifold across 5D–1D.
 * No ctx.filter, no per-pixel SDF loops, zero image stretching.
 */
function renderManifold(
  canvas: HTMLCanvasElement,
  container: SelfContainer,
  dim: LandingDim,
  timeSec: number,
  pointer: { x: number; y: number; active: boolean },
  bound: boolean,
  pulse: number,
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
  const pxBias = pointer.active ? (pointer.x - 0.5) * 0.55 : 0;
  const pyBias = pointer.active ? (pointer.y - 0.5) * 0.45 : 0;

  ctx.save();
  ctx.scale(dpr, dpr);

  // Obsidian void base with whisper-subtle atmospheric radial depth
  ctx.fillStyle = '#05070E';
  ctx.fillRect(0, 0, w, h);

  const bgGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.58);
  bgGlow.addColorStop(0, bound ? 'rgba(14, 116, 144, 0.14)' : 'rgba(51, 65, 85, 0.09)');
  bgGlow.addColorStop(0.55, 'rgba(30, 41, 59, 0.05)');
  bgGlow.addColorStop(1, 'rgba(5, 7, 14, 0)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, w, h);

  if (pointer.active) {
    const pGlow = ctx.createRadialGradient(
      pointer.x * w,
      pointer.y * h,
      0,
      pointer.x * w,
      pointer.y * h,
      minDim * 0.28
    );
    pGlow.addColorStop(0, bound ? 'rgba(56, 189, 248, 0.10)' : 'rgba(148, 163, 184, 0.06)');
    pGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = pGlow;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle background wave ribbon (64 vertices) tying the manifold to the standing-wave field
  ctx.strokeStyle = bound ? 'rgba(56, 189, 248, 0.10)' : 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 64; i += 1) {
    const x = (i / 63) * w;
    const slot = container.slots[i * 4];
    const amp = (slot.d1.hQ16 / Q16_BAN3) * minDim * 0.06;
    const y = cy + amp * Math.sin(timeSec * 0.8 + i * 0.25);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  if (dim === '5d') {
    const maxR = minDim * (0.43 + pulse * 0.025);
    const rot = timeSec * 0.09 + pxBias * 0.35;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    // 5 concentric Φ⁰..Φ⁴ harmonic rings
    const ringScales = [0.24, 0.42, 0.61, 0.81, 1.0];
    ringScales.forEach((s, idx) => {
      ctx.strokeStyle =
        idx % 2 === 0
          ? bound ? 'rgba(56, 189, 248, 0.14)' : 'rgba(148, 163, 184, 0.10)'
          : 'rgba(167, 139, 250, 0.11)';
      ctx.lineWidth = idx === 4 ? 1.15 : 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * s, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Pentagonal 5-fold symmetry star & outer polygon
    const pentPts: Array<{ x: number; y: number }> = [];
    for (let k = 0; k < 5; k += 1) {
      const a = (k / 5) * Math.PI * 2 - Math.PI * 0.5 + rot;
      pentPts.push({ x: cx + Math.cos(a) * maxR, y: cy + Math.sin(a) * maxR });
    }
    ctx.strokeStyle = bound ? 'rgba(125, 211, 252, 0.20)' : 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k < 5; k += 1) {
      const p0 = pentPts[k];
      const p1 = pentPts[(k + 1) % 5];
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
    }
    for (let k = 0; k < 5; k += 1) {
      const p0 = pentPts[k];
      const p2 = pentPts[(k + 2) % 5];
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();

    // Scale Penrose projected coordinates across the 256 slots
    let maxExtent = 1;
    for (let i = 0; i < container.slots.length; i += 1) {
      const s = container.slots[i];
      const e = Math.hypot(s.d5PenroseX, s.d5PenroseY);
      if (e > maxExtent) maxExtent = e;
    }
    const scale = (maxR * 0.94) / maxExtent;

    // Subtle Φ-order chords connecting adjacent slots in groups of 5
    ctx.strokeStyle = bound ? 'rgba(167, 139, 250, 0.14)' : 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (let i = 0; i < container.slots.length - 1; i += 1) {
      if ((i & 7) > 3) continue;
      const a = container.slots[i];
      const b = container.slots[(i + 51) % container.slots.length];
      const ax = cx + (a.d5PenroseX * cosR - a.d5PenroseY * sinR) * scale;
      const ay = cy + (a.d5PenroseX * sinR + a.d5PenroseY * cosR) * scale;
      const bx = cx + (b.d5PenroseX * cosR - b.d5PenroseY * sinR) * scale;
      const by = cy + (b.d5PenroseX * sinR + b.d5PenroseY * cosR) * scale;
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();

    // Draw all 256 Penrose/jet nodes + quiet radial tethers on every 8th slot
    const sweepIdx = Math.floor(timeSec * 28) % MAX_CONTAINER_CAPACITY;
    for (let i = 0; i < container.slots.length; i += 1) {
      const s = container.slots[i];
      const x = cx + (s.d5PenroseX * cosR - s.d5PenroseY * sinR) * scale;
      const y = cy + (s.d5PenroseX * sinR + s.d5PenroseY * cosR) * scale;
      const isHot = (i - sweepIdx + MAX_CONTAINER_CAPACITY) % MAX_CONTAINER_CAPACITY < 10;

      if (bound && i % 8 === 0) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      const jetMag = Math.min(1, Math.abs(s.d5Jet[0]) / Q16_BAN3);
      const r = (isHot ? 3.1 : 1.7 + jetMag * 1.15) + pulse * 0.7;
      ctx.fillStyle = atomColor(s.d1.atom, isHot ? 0.98 : bound ? 0.78 : 0.45);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dim === '4d') {
    const aXW = timeSec * 0.34 + pxBias;
    const aYZ = timeSec * 0.23 + pyBias;
    const aXY = timeSec * 0.11;
    const cXW = Math.cos(aXW), sXW = Math.sin(aXW);
    const cYZ = Math.cos(aYZ), sYZ = Math.sin(aYZ);
    const cXY = Math.cos(aXY), sXY = Math.sin(aXY);

    const project4 = (x0: number, y0: number, z0: number, w0: number) => {
      const x1 = x0 * cXW - w0 * sXW;
      const w1 = x0 * sXW + w0 * cXW;
      const y1 = y0 * cYZ - z0 * sYZ;
      const z1 = y0 * sYZ + z0 * cYZ;
      const x2 = x1 * cXY - y1 * sXY;
      const y2 = x1 * sXY + y1 * cXY;

      const persp4 = 2.6 / (2.6 - w1);
      const x3 = x2 * persp4;
      const y3 = y2 * persp4;
      const z3 = z1 * persp4;
      const persp3 = 3.2 / (3.2 - z3 * 0.45);
      const scale = minDim * 0.245 * (1 + pulse * 0.04);
      return {
        x: cx + x3 * persp3 * scale,
        y: cy + y3 * persp3 * scale,
        depth: (w1 + 1.4) / 2.8,
      };
    };

    // Tesseract wireframe
    const tv = TESSERACT_VERTS.map((v) => project4(v[0], v[1], v[2], v[3]));
    for (let e = 0; e < TESSERACT_EDGES.length; e += 1) {
      const [i, j] = TESSERACT_EDGES[e];
      const p0 = tv[i];
      const p1 = tv[j];
      const alpha = 0.18 + Math.max(0, Math.min(1, (p0.depth + p1.depth) * 0.5)) * (bound ? 0.42 : 0.22);
      ctx.strokeStyle =
        (i ^ j) === 8
          ? `rgba(167, 139, 250, ${alpha.toFixed(3)})`
          : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
      ctx.lineWidth = (i ^ j) === 8 ? 1.3 : 1.0;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    // 256 S³ hypersphere points projected through the tesseract
    const sweepIdx = Math.floor(timeSec * 24) % MAX_CONTAINER_CAPACITY;
    for (let i = 0; i < container.slots.length; i += 1) {
      const s = container.slots[i];
      const p = project4(s.d4.x * 1.18, s.d4.y * 1.18, s.d4.z * 1.18, s.d4.w * 1.18);
      const isHot = (i - sweepIdx + MAX_CONTAINER_CAPACITY) % MAX_CONTAINER_CAPACITY < 10;
      const clampedD = Math.max(0.25, Math.min(1, p.depth));
      const r = (isHot ? 3.2 : 1.3 + clampedD * 1.8) + pulse * 0.6;
      ctx.fillStyle = atomColor(s.d1.atom, isHot ? 0.98 : clampedD * (bound ? 0.85 : 0.5));
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dim === '3d') {
    const yaw = timeSec * 0.28 + pxBias;
    const pitch = 0.42 + Math.sin(timeSec * 0.19) * 0.22 + pyBias * 0.6;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const cpitch = Math.cos(pitch), spitch = Math.sin(pitch);

    const project3 = (x0: number, y0: number, z0: number) => {
      const x1 = x0 * cyaw - z0 * syaw;
      const z1 = x0 * syaw + z0 * cyaw;
      const y2 = y0 * cpitch - z1 * spitch;
      const z2 = y0 * spitch + z1 * cpitch;
      const persp = 3.1 / (3.1 - z2);
      const scale = minDim * 0.26 * (1 + pulse * 0.04);
      return {
        x: cx + x1 * persp * scale,
        y: cy + y2 * persp * scale,
        depth: (z2 + 1.6) / 3.2,
      };
    };

    // Outer wireframe cube
    const cv = CUBE_VERTS.map((v) => project3(v[0], v[1], v[2]));
    ctx.strokeStyle = bound ? 'rgba(125, 211, 252, 0.28)' : 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [i, j] of CUBE_EDGES) {
      ctx.moveTo(cv[i].x, cv[i].y);
      ctx.lineTo(cv[j].x, cv[j].y);
    }
    ctx.stroke();

    // True 30-bit Morton Z-order space-filling ribbon connecting all 256 nodes
    const order = container.morton3dOrder;
    const sweepPos = Math.floor(timeSec * 28) % order.length;
    for (let k = 0; k < order.length - 1; k += 1) {
      const a = container.slots[order[k]];
      const b = container.slots[order[k + 1]];
      const pa = project3(
        (a.d3.x / 1023) * 1.84 - 0.92,
        (a.d3.y / 1023) * 1.84 - 0.92,
        (a.d3.z / 1023) * 1.84 - 0.92
      );
      const pb = project3(
        (b.d3.x / 1023) * 1.84 - 0.92,
        (b.d3.y / 1023) * 1.84 - 0.92,
        (b.d3.z / 1023) * 1.84 - 0.92
      );
      const isHot = (k - sweepPos + order.length) % order.length < 18;
      ctx.strokeStyle = isHot
        ? 'rgba(125, 211, 252, 0.72)'
        : bound ? 'rgba(56, 189, 248, 0.19)' : 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = isHot ? 1.45 : 0.75;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // Nodes
    for (let k = 0; k < order.length; k += 1) {
      const s = container.slots[order[k]];
      const p = project3(
        (s.d3.x / 1023) * 1.84 - 0.92,
        (s.d3.y / 1023) * 1.84 - 0.92,
        (s.d3.z / 1023) * 1.84 - 0.92
      );
      const isHot = (k - sweepPos + order.length) % order.length < 14;
      const d = Math.max(0.25, Math.min(1, p.depth));
      ctx.fillStyle = atomColor(s.d1.atom, isHot ? 0.98 : d * (bound ? 0.85 : 0.5));
      ctx.beginPath();
      ctx.arc(p.x, p.y, (isHot ? 3.2 : 1.4 + d * 1.5) + pulse * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dim === '2d') {
    const size = Math.min(w * 0.82, h * 0.68) * (1 + pulse * 0.02);
    const left = cx - size * 0.5;
    const top = cy - size * 0.5;

    // 16×16 quadtree grid with stronger 4×4 quadrant lines
    for (let g = 0; g <= 16; g += 1) {
      const pos = (g / 16) * size;
      const major = g % 4 === 0;
      ctx.strokeStyle = major
        ? bound ? 'rgba(56, 189, 248, 0.19)' : 'rgba(148, 163, 184, 0.12)'
        : 'rgba(148, 163, 184, 0.05)';
      ctx.lineWidth = major ? 1 : 0.6;
      ctx.beginPath();
      ctx.moveTo(left + pos, top);
      ctx.lineTo(left + pos, top + size);
      ctx.moveTo(left, top + pos);
      ctx.lineTo(left + size, top + pos);
      ctx.stroke();
    }

    // Real 32-bit Morton Z-order curve across all 256 slots
    const order = container.morton2dOrder;
    const sweepPos = Math.floor(timeSec * 36) % order.length;

    ctx.strokeStyle = bound ? 'rgba(56, 189, 248, 0.25)' : 'rgba(148, 163, 184, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k < order.length; k += 1) {
      const s = container.slots[order[k]];
      const x = left + s.d2.x * size;
      const y = top + s.d2.y * size;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Animated highlight sweep along Z-order segments
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let off = 0; off < 22; off += 1) {
      const idx = (sweepPos + off) % order.length;
      const s = container.slots[order[idx]];
      const x = left + s.d2.x * size;
      const y = top + s.d2.y * size;
      if (off === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    for (let k = 0; k < order.length; k += 1) {
      const s = container.slots[order[k]];
      const x = left + s.d2.x * size;
      const y = top + s.d2.y * size;
      const isHot = (k - sweepPos + order.length) % order.length < 22;
      ctx.fillStyle = atomColor(s.d1.atom, isHot ? 0.98 : bound ? 0.78 : 0.48);
      ctx.beginPath();
      ctx.arc(x, y, (isHot ? 3.2 : 2.0) + pulse * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dim === '1d') {
    // 1D: LAYER_N_KEYS {0, 1, e, π, e+π, 2π} + 2-NN continuum curve + 256-slot (0|1|U) Kleene barcode
    const padX = Math.max(28, w * 0.08);
    const spanW = w - padX * 2;
    const axisY = h * 0.66;
    const ampH = Math.min(h * 0.16, 118);

    // Axis baseline
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, axisY);
    ctx.lineTo(padX + spanW, axisY);
    ctx.stroke();

    // Vertical anchor ticks & labels for {0, 1, e, π, e+π, 2π}
    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let b = 0; b < LAYER_N_KEYS.length; b += 1) {
      const tx = padX + (LAYER_N_KEYS[b] / Q16_TWO_PI) * spanW;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, axisY - ampH * 1.1);
      ctx.lineTo(tx, axisY + ampH * 0.72);
      ctx.stroke();

      const ay = axisY - (container.basisValuesQ16[b] / Q16_BAN3) * ampH;
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(tx, ay, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.fillText(LAYER_N_LABELS[b], tx, axisY + ampH * 0.76);
    }

    // Stems for every 4th slot
    for (let i = 0; i < container.slots.length; i += 4) {
      const s = container.slots[i];
      const x = padX + (s.d1.keyQ16 / Q16_TWO_PI) * spanW;
      const y = axisY - (s.d1.hQ16 / Q16_BAN3) * ampH;
      ctx.strokeStyle = atomColor(s.d1.atom, bound ? 0.3 : 0.16);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, axisY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    // Smooth 2-NN continuum curve
    ctx.strokeStyle = bound ? 'rgba(56, 189, 248, 0.85)' : 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < container.slots.length; i += 1) {
      const s = container.slots[i];
      const x = padX + (s.d1.keyQ16 / Q16_TWO_PI) * spanW;
      const y = axisY - (s.d1.hQ16 / Q16_BAN3) * ampH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Sweep marker + 256-slot (0|1|U) Kleene barcode
    const sweepIdx = Math.floor(timeSec * 40) % MAX_CONTAINER_CAPACITY;
    const swSlot = container.slots[sweepIdx];
    const swX = padX + (swSlot.d1.keyQ16 / Q16_TWO_PI) * spanW;
    const swY = axisY - (swSlot.d1.hQ16 / Q16_BAN3) * ampH;
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(swX, swY, 4.5 + pulse, 0, Math.PI * 2);
    ctx.fill();

    const barTop = axisY + ampH * 1.1;
    const barH = 14;
    const cellW = spanW / MAX_CONTAINER_CAPACITY;
    for (let i = 0; i < container.slots.length; i += 1) {
      const s = container.slots[i];
      const x = padX + i * cellW;
      const hFrac = s.d1.atom === 0 ? 0.45 : s.d1.atom === 1 ? 0.8 : 1.0;
      ctx.fillStyle = atomColor(s.d1.atom, i === sweepIdx ? 1 : 0.72);
      ctx.fillRect(x, barTop + barH * (1 - hFrac), Math.max(1, cellW - 0.6), barH * hFrac);
    }
  } else if (dim === 'quadbit') {
    // Pure-vector obsidian quadbit || () floor: 64 nibbles (b3 b2 b1 b0) derived from self[256]
    const cols = 8;
    const rows = 8;
    const spanW = Math.min(w * 0.86, 860);
    const cellW = spanW / cols;
    const cellH = Math.min(26, Math.max(17, h * 0.032));
    const startX = (w - spanW) * 0.5;
    const startY = Math.max(h * 0.64, h - rows * (cellH + 6) - 66);
    const sweepIdx = Math.floor(timeSec * 12) % (cols * rows);

    for (let idx = 0; idx < cols * rows; idx += 1) {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const slot = container.slots[(idx * 4) % container.slots.length];
      const nib = (slot.d1.atom * 5 + (slot.d1.hQ16 >> 12) + cycleDepth) & 0x0f;
      const x = startX + c * cellW;
      const y = startY + r * (cellH + 6);
      const isSweep = idx === sweepIdx;

      ctx.strokeStyle = isSweep
        ? 'rgba(56, 189, 248, 0.92)'
        : bound
          ? 'rgba(56, 189, 248, 0.24)'
          : 'rgba(148, 163, 184, 0.2)';
      ctx.fillStyle = isSweep
        ? 'rgba(56, 189, 248, 0.16)'
        : 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = isSweep ? 1.4 : 0.9;
      ctx.beginPath();
      ctx.rect(x + 2, y, cellW - 4, cellH);
      ctx.fill();
      ctx.stroke();

      // 4-bit indicator pips (b3 b2 b1 b0)
      for (let b = 0; b < 4; b += 1) {
        const on = (nib & (1 << (3 - b))) !== 0;
        const px = x + 9 + b * 10;
        const py = y + cellH * 0.5;
        ctx.fillStyle = on
          ? b === 0
            ? 'rgba(167, 139, 250, 0.95)'
            : 'rgba(56, 189, 248, 0.95)'
          : 'rgba(71, 85, 105, 0.45)';
        ctx.fillRect(px, py - 3.5, 6, 7);
      }

      ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isSweep ? 'rgba(224, 242, 254, 0.95)' : 'rgba(148, 163, 184, 0.8)';
      ctx.fillText(nib === 0 ? '()' : `0x${nib.toString(16).toUpperCase()}`, x + cellW - 8, y + cellH * 0.5);
    }

    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.fillText('b3 b2 b1 b0 || ()  ·  64 live quadbit nibbles from self[256]', cx, startY - 12);
  }

  // *->self->* recursive wildcard echo arc when active
  if (cycleDepth > 0 && dim !== '1d' && dim !== 'quadbit') {
    const rx = minDim * (0.46 + Math.min(cycleDepth, 6) * 0.008);
    const ry = minDim * (0.14 + Math.min(cycleDepth, 6) * 0.006);
    const tilt = -0.35 + (cycleDepth % 6) * 0.14;
    const tOrbit = timeSec * 1.15;
    const ox = Math.sin(tOrbit) * rx;
    const oy = Math.sin(tOrbit * 2) * ry * 0.65;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    for (let i = 0; i <= 72; i += 1) {
      const a = (i / 72) * Math.PI * 2;
      const fx = Math.sin(a) * rx;
      const fy = Math.sin(a * 2) * ry * 0.65;
      if (i === 0) ctx.moveTo(fx, fy);
      else ctx.lineTo(fx, fy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const gx = cx + (ox * ct - oy * st);
    const gy = cy + (ox * st + oy * ct);
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.arc(gx, gy, 3.2 + pulse * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.92)';
    ctx.fillText('*', gx, gy - 11);
  }

  ctx.restore();
}

export function SelfLandingView({
  onNavigate,
  onLoadInWorkbench,
  onLaunchGeneratedApp,
}: SelfLandingViewProps) {
  const [queryInput, setQueryInput] = useState('klein');
  const [activeQuery, setActiveQuery] = useState('klein');
  const [container, setContainer] = useState<SelfContainer>(() => buildSelfContainer('klein'));
  const [cycle, setCycle] = useState<WildcardCycleState>(() =>
    createInitialWildcardCycle(buildSelfContainer('klein'))
  );
  const [dim, setDim] = useState<LandingDim>('5d');
  const [bound, setBound] = useState(true);
  const [showHwaDrawer, setShowHwaDrawer] = useState(false);
  const [showQtDrawer, setShowQtDrawer] = useState(false);
  const [showScopeDrawer, setShowScopeDrawer] = useState(false);
  const [qtLinkMode, setQtLinkMode] = useState<QtLinkMode>('QT6_MOCLESS_PARITY_C++17');
  const [qtState, setQtState] = useState<HolonQt6State>(() => createHolonQt6(container));
  const [hwaLang, setHwaLang] = useState<EmitTargetLang>('cpp');
  const [copied, setCopied] = useState(false);
  const [showSelfHostPopover, setShowSelfHostPopover] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [sourceRelease, setSourceRelease] = useState({
    filename: 'cqnl-programmers-lab-source.tar.gz',
    url: '/downloads/cqnl-programmers-lab-source.tar.gz',
    sizeLabel: '',
    sha256: '',
    fileCount: 0,
    quickStart:
      'tar -xzf cqnl-programmers-lab-source.tar.gz && cd cqnl-programmers-lab && npm install && npm run dev',
  });
  const [genChip, setGenChip] = useState<Esp32ChipVariantId>(DEFAULT_ESP32_CONFIG.chip ?? 'esp32_s3');
  const [genProfile, setGenProfile] = useState<Esp32DisplayProfile>(DEFAULT_ESP32_CONFIG.profile);
  const [genEpoc, setGenEpoc] = useState<'single' | 'planet'>('planet');
  const [genTeam, setGenTeam] = useState<PipelineTeamSelection>(() =>
    normalizePipelineTeamSelection(loadOllamaConfig().activePipelineTeam)
  );
  const [genTeams] = useState<StudioTeam[]>(() => normalizeStudioTeams(loadOllamaConfig().teams));
  const [genBusy, setGenBusy] = useState(false);
  const [genStages, setGenStages] = useState<PipelineStageStatus[]>([]);
  const [genErr, setGenErr] = useState<string | null>(null);
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genThinkingLog, setGenThinkingLog] = useState('');
  const [genTokenLog, setGenTokenLog] = useState('');
  const [genVisualReport, setGenVisualReport] = useState<VisualVerificationResult | null>(null);
  const [genHandoffs, setGenHandoffs] = useState<SpecialistHandoff[]>([]);
  const [genDebugLogEnabled, setGenDebugLogEnabled] = useState(false);
  const [genDebugLogEntries, setGenDebugLogEntries] = useState<PipelineDebugLogEntry[]>([]);
  const [genStepTuningRecords, setGenStepTuningRecords] = useState<StepTuningRecord[]>([]);
  const [genStartedAt, setGenStartedAt] = useState(0);
  const [genSteps, setGenSteps] = useState<StageRecursionConfig>(() => ({ ...DEFAULT_STAGE_STEPS }));
  const [genRoster, setGenRoster] = useState<PipelineStepSlot[]>(() =>
    DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s }))
  );
  const [genModelLabel, setGenModelLabel] = useState('local-ollama');
  const [genResult, setGenResult] = useState<RecursivePipelineResult | null>(null);
  const [genQuorumState, setGenQuorumState] = useState<QuorumInterposerState | null>(null);
  const [genAwaitingDecision, setGenAwaitingDecision] = useState(false);
  const [genAttachedTeamLabel, setGenAttachedTeamLabel] = useState<string | null>(null);
  const genQuorumResolverRef = useRef<((d: QuorumDecision) => void) | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);
  const anyDrawerOpen = showHwaDrawer || showQtDrawer;

  useEffect(() => {
    let active = true;
    fetch('/downloads/source-release.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((meta) => {
        if (!active || !meta || typeof meta.url !== 'string') return;
        setSourceRelease({
          filename: String(meta.filename || 'cqnl-programmers-lab-source.tar.gz'),
          url: String(meta.url),
          sizeLabel: String(meta.sizeLabel || ''),
          sha256: String(meta.sha256 || ''),
          fileCount: Number(meta.fileCount || 0),
          quickStart: String(
            meta.quickStart ||
              'tar -xzf cqnl-programmers-lab-source.tar.gz && cd cqnl-programmers-lab && npm install && npm run dev'
          ),
        });
      })
      .catch(() => {
        // Keep static default download URL
      });
    return () => {
      active = false;
    };
  }, []);
  const manifoldDim: ManifoldDim = dim === 'quadbit' ? '1d' : dim;

  const hwaSource = useMemo(
    () => presentSelfAsHwa(container, manifoldDim, hwaLang),
    [container, manifoldDim, hwaLang]
  );

  const scopeTrace = useMemo(
    () => buildOscilloscopeTraceFromSelf(container, cycle.depth, 64),
    [container, cycle.depth]
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.5, active: false });
  const pulseRef = useRef(0);
  const liveRef = useRef({ container, dim, bound, cycleDepth: cycle.depth });
  liveRef.current = { container, dim, bound, cycleDepth: cycle.depth };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastFrameMs = 0;
    const loop = (now: number) => {
      if (now - lastFrameMs >= 33 || pulseRef.current > 0.05) {
        lastFrameMs = now;
        pulseRef.current *= 0.9;
        const { container: curC, dim: curD, bound: curB, cycleDepth: curDepth } = liveRef.current;
        renderManifold(
          canvas,
          curC,
          curD,
          now * 0.001,
          pointerRef.current,
          curB,
          pulseRef.current,
          curDepth
        );
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleProjectQuery = (nextQ?: string) => {
    const raw = (nextQ ?? queryInput).trim() || '()';
    const nextC = buildSelfContainer(raw, 0);
    setQueryInput(raw);
    setActiveQuery(raw);
    setContainer(nextC);
    setCycle(createInitialWildcardCycle(nextC));
    setQtState((prev) =>
      createHolonQt6(nextC, {
        phaseDeltaQ16: prev.phaseDeltaQ16,
        permeabilityQ16: prev.permeabilityQ16,
        ban3Guard: prev.ban3Guard,
        interposeEnabled: prev.interposeEnabled,
      })
    );
    pulseRef.current = 1;
  };

  const handleStepWildcard = () => {
    const { cycle: nextCycle, container: nextC } = stepWildcardCycle(cycle, activeQuery);
    setCycle(nextCycle);
    setContainer(nextC);
    setQtState((prev) => tickHolonQt6(prev, nextC, { advanceEpoch: true }));
    pulseRef.current = 1;
  };

  const handleQtTick = () => {
    setQtState((prev) => tickHolonQt6(prev, container, { advanceEpoch: true }));
    pulseRef.current = 0.9;
  };

  const handleQtControlChange = (patch: {
    phaseDeltaQ16?: number;
    permeabilityQ16?: number;
    ban3Guard?: boolean;
    interposeEnabled?: boolean;
    activeAtom?: AtomKindId;
    activeModal?: GoldModalSpec['id'];
  }) => {
    setQtState((prev) => tickHolonQt6(prev, container, { ...patch, advanceEpoch: false }));
    pulseRef.current = 0.55;
  };

  const handleSwitchDim = (nextDim: LandingDim) => {
    setDim(nextDim);
    pulseRef.current = 0.85;
  };

  const handleRefill = () => {
    const idx = SAMPLE_QUERIES.indexOf(activeQuery);
    const next = SAMPLE_QUERIES[(idx + 1) % SAMPLE_QUERIES.length];
    handleProjectQuery(next);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(hwaSource);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const handleOpenInWorkbench = () => {
    if (hwaLang === 'lisp' || hwaLang === 'asm') {
      onLoadInWorkbench(hwaSource, hwaLang);
    } else {
      onLoadInWorkbench(presentSelfAsHwa(container, manifoldDim, 'lisp'), 'lisp');
    }
  };

  const activeInfo =
    dim === 'quadbit'
      ? {
          title: 'Quadbit || () Floor',
          metric: '64 × 4-bit nibbles',
          seal: container.dimSummary['1d'].seal,
        }
      : container.dimSummary[dim];
  const dimLabel = dim === 'quadbit' ? 'qb||()' : dim.toUpperCase();

  return (
    <div
      className="relative h-dvh w-screen overflow-hidden bg-[#05070E] text-slate-100 select-none"
      onPointerMove={(e) => {
        pointerRef.current.x = e.clientX / Math.max(1, window.innerWidth);
        pointerRef.current.y = e.clientY / Math.max(1, window.innerHeight);
        pointerRef.current.active = true;
      }}
      onPointerLeave={() => {
        pointerRef.current.active = false;
      }}
    >
      {/* Full-bleed pure-vector 5D/4D/3D/2D/1D self[256] manifold canvas */}
      <canvas
        ref={canvasRef}
        onClick={() => {
          pulseRef.current = 1;
        }}
        aria-label={`Live ${dim.toUpperCase()} projection of ${container.count}-slot self[] manifold`}
        className="absolute inset-0 block h-full w-full cursor-crosshair"
      />

      {/* Minimal top hairline header */}
      <header
        className={`pointer-events-none relative z-20 flex h-14 items-center justify-between gap-4 px-5 transition-[padding] duration-200 sm:px-8 ${
          showQtDrawer ? 'sm:pr-[506px]' : showHwaDrawer ? 'sm:pr-[476px]' : ''
        }`}
      >
        <span className="pointer-events-auto whitespace-nowrap shrink-0 font-mono text-sm font-semibold tracking-tight text-slate-100/90">
          (. asm (.lisp ()))
        </span>

        <nav aria-label="Primary" className="pointer-events-auto hidden items-center gap-6 md:flex">
          {NAV_LINKS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="whitespace-nowrap shrink-0 rounded-sm text-[13px] font-medium text-slate-300/80 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              {item.label}
            </button>
          ))}
        </nav>

        <a
          href={sourceRelease.url}
          download={sourceRelease.filename}
          title={
            sourceRelease.sha256
              ? `Download source codebase (${sourceRelease.sizeLabel}, sha256:${sourceRelease.sha256.slice(0, 12)})`
              : 'Download source codebase to run locally'
          }
          className="pointer-events-auto hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-200 backdrop-blur-sm transition-colors hover:border-emerald-300/60 hover:bg-emerald-500/22 md:inline-flex"
        >
          <Download className="h-3.5 w-3.5 text-emerald-300" />
          <span>Get Source{sourceRelease.sizeLabel ? ` · ${sourceRelease.sizeLabel}` : ''}</span>
        </a>

        <button
          type="button"
          onClick={() => onNavigate('workbench')}
          className="pointer-events-auto inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 md:hidden"
        >
          <span>Workbench</span>
        </button>
      </header>

      {/* Center floating typography & () query control directly over the live manifold */}
      <main
        className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center px-5 text-center transition-[padding] duration-200 ${
          dim === '1d' || dim === 'quadbit' || showScopeDrawer ? 'justify-start pt-14 sm:pt-16' : 'justify-center'
        } ${showQtDrawer ? 'sm:pr-[490px]' : showHwaDrawer ? 'sm:pr-[460px]' : ''}`}
      >
        <h1
          className={`font-mono font-semibold tracking-tight text-white ${
            anyDrawerOpen
              ? 'text-3xl sm:text-4xl lg:text-5xl'
              : 'text-3xl sm:text-5xl md:text-6xl lg:text-[4.2rem]'
          }`}
          style={{ textShadow: '0 2px 24px rgba(5, 7, 14, 0.95), 0 0 42px rgba(56, 189, 248, 0.3)' }}
        >
          (. <span className="text-sky-300">asm</span> (.lisp <span className="text-violet-300">()</span>))
        </h1>

        <p
          className="mt-2.5 rounded bg-[#05070E]/55 px-2.5 py-0.5 font-mono text-[11px] tracking-wide text-slate-100 tabular-nums backdrop-blur-[2px] sm:text-xs"
          style={{ textShadow: '0 1px 12px rgba(5, 7, 14, 1)' }}
        >
          HWA := (. asm (. Qt&lt;T&gt; (. lisp ()))) · {dimLabel}→HWA · {activeInfo.title}
        </p>

        <p
          className="mt-1 hidden rounded bg-[#05070E]/50 px-2.5 py-0.5 font-mono text-[11px] text-slate-300 backdrop-blur-[2px] sm:block"
          style={{ textShadow: '0 1px 10px rgba(5, 7, 14, 1)' }}
        >
          self&amp;&amp;self[256] · 56 Qt&lt;T&gt; · 33 CQNL · Virtual Handlers · 6NF · Stand-alone ESP32 IDE
        </p>

        {/* Compact 3-Goal Quick-Start Strip */}
        <div
          aria-label="Three primary workflows"
          className="pointer-events-auto mt-3 flex w-full max-w-2xl flex-wrap items-center justify-center gap-1.5 font-mono text-[10.5px]"
        >
          <button
            type="button"
            onClick={() => onNavigate('book')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-1 font-semibold text-emerald-100 backdrop-blur-md transition-colors hover:border-emerald-300/60 hover:bg-emerald-500/22"
          >
            <BookOpen className="h-3 w-3 text-emerald-300" />
            <span>1 · Learn Textbook</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('examples')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-400/25 bg-slate-950/60 px-2.5 py-1 font-medium text-emerald-200 backdrop-blur-md transition-colors hover:border-emerald-300/50 hover:bg-emerald-500/15"
          >
            <span>Examples</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('self-query-input')?.focus()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-violet-400/40 bg-violet-500/15 px-2.5 py-1 font-semibold text-violet-100 backdrop-blur-md transition-colors hover:border-violet-300/70 hover:bg-violet-500/25"
          >
            <Sparkles className="h-3 w-3 text-violet-300" />
            <span>2 · AI Build App</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('esp32ide')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-100 backdrop-blur-md transition-colors hover:border-sky-300/70 hover:bg-sky-500/25"
          >
            <span>3 · Build + AI Parts</span>
            <ArrowRight className="h-3 w-3 text-sky-300" />
          </button>
        </div>

        {/* Interactive user query / idea bar: () -> UML Spec -> Recursive Pipeline -> Studio 5D */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleProjectQuery();
          }}
          className="pointer-events-auto mt-3 flex w-full max-w-2xl flex-col gap-1.5 rounded-xl border border-white/18 bg-[#05070E]/78 p-2 backdrop-blur-md transition-colors focus-within:border-sky-400/60"
        >
          <div className="flex items-center gap-1.5 px-1">
            <span className="shrink-0 font-mono text-sm font-medium text-sky-300/90">(</span>
            <label htmlFor="self-query-input" className="sr-only">
              Enter app idea for UML Spec &amp; Studio 5D generation
            </label>
            <input
              id="self-query-input"
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="describe app idea () — e.g. rotary dial thermostat with warm RGB alert"
              className="min-w-0 flex-1 bg-transparent font-mono text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none select-text"
            />
            <span className="shrink-0 font-mono text-sm font-medium text-sky-300/90">)</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
            {/* Pre-() Hardware & EPOC Presets */}
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <select
                aria-label="Target MCU preset"
                value={genChip}
                onChange={(e) => setGenChip(e.target.value as Esp32ChipVariantId)}
                className="rounded border border-white/15 bg-slate-900/90 px-2 py-1 text-slate-200 focus:border-sky-400 focus:outline-none"
              >
                {ESP32_CHIP_VARIANTS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.short}
                  </option>
                ))}
              </select>
              <select
                aria-label="Target display preset"
                value={genProfile}
                onChange={(e) => setGenProfile(e.target.value as Esp32DisplayProfile)}
                className="rounded border border-white/15 bg-slate-900/90 px-2 py-1 text-slate-200 focus:border-sky-400 focus:outline-none"
              >
                {ESP32_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="EPOC scope preset"
                value={genEpoc}
                onChange={(e) => setGenEpoc(e.target.value as 'single' | 'planet')}
                className="rounded border border-white/15 bg-slate-900/90 px-2 py-1 text-slate-200 focus:border-sky-400 focus:outline-none"
              >
                <option value="planet">EPOC 4-Lane</option>
                <option value="single">Single ()</option>
              </select>
              <select
                aria-label="Pipeline team selector"
                value={genTeam}
                onChange={(e) => {
                  const next = e.target.value as PipelineTeamSelection;
                  setGenTeam(next);
                  const latest = loadOllamaConfig();
                  const teams = normalizeStudioTeams(latest.teams);
                  saveOllamaConfig({
                    ...latest,
                    teams,
                    activePipelineTeam: next,
                    pipelineSteps: resolveTeamPipelineSteps(teams, next),
                  });
                }}
                className="rounded border border-violet-400/40 bg-slate-900/90 px-2 py-1 text-violet-200 focus:border-violet-400 focus:outline-none"
              >
                <option value="all">All 3 Teams</option>
                {genTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                className="whitespace-nowrap shrink-0 rounded-md border border-white/20 bg-white/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-100 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                Project
              </button>
              <button
                type="button"
                disabled={genBusy}
                onClick={async () => {
                  const idea = queryInput.trim() || 'Rotary dial ambient status controller with tactile button and warm RGB glow';
                  const ollamaCfg = loadOllamaConfig();
                  const latestTeams = normalizeStudioTeams(ollamaCfg.teams);
                  const teamLabel = getTeamDisplayLabel(latestTeams, genTeam);
                  const roster = resolveTeamPipelineSteps(latestTeams, genTeam);
                  const steps = deriveStageStepsFromPipeline(roster);
                  genAbortRef.current?.abort();
                  const controller = new AbortController();
                  genAbortRef.current = controller;
                  setGenBusy(true);
                  setGenErr(null);
                  setGenStages([]);
                  setGenThinkingLog('');
                  setGenTokenLog('');
                  setGenVisualReport(null);
                  setGenHandoffs([]);
                  setGenDebugLogEnabled(ollamaCfg.enableDebugLog === true);
                  setGenDebugLogEntries([]);
                  setGenStepTuningRecords([]);
                  setGenResult(null);
                  setGenSteps(steps);
                  setGenRoster(roster);
                  setGenQuorumState(null);
                  setGenAwaitingDecision(false);
                  setGenAttachedTeamLabel(teamLabel);
                  setGenModelLabel(ollamaCfg.model || 'local-ollama');
                  setGenStartedAt(Date.now());
                  setGenModalOpen(true);
                  try {
                    const presetCfg = {
                      ...DEFAULT_ESP32_CONFIG,
                      chip: genChip,
                      profile: genProfile,
                    };
                    const planet = createEpocPlanet(genEpoc === 'planet' ? 'quad_planet' : 'empty', 'DraftApp');
                    const result = await runRecursiveAppPipeline({
                      idea,
                      config: presetCfg,
                      epocPlanet: planet,
                      stageSteps: steps,
                      pipelineSteps: roster,
                      teamLabel,
                      visualModel: ollamaCfg.visualModel,
                      useLlm: true,
                      streamThinking: true,
                      debugLog: ollamaCfg.enableDebugLog === true,
                      signal: controller.signal,
                      onProgress: (st) => {
                        if (st.model) setGenModelLabel(st.model);
                        setGenStages((prev) => {
                          const idx = prev.findIndex((p) =>
                            st.slotId && p.slotId
                              ? p.slotId === st.slotId
                              : p.stage === st.stage && p.step === st.step && p.round === st.round
                          );
                          if (idx >= 0) {
                            const copy = [...prev];
                            copy[idx] = st;
                            return copy;
                          }
                          return [...prev, st];
                        });
                      },
                      onStreamEvent: (stage, step, evt) => {
                        if (evt.type === 'start') {
                          setGenModelLabel(evt.model);
                          setGenThinkingLog((prev) => `${prev}${prev ? '\n' : ''}── [${stage} #${step}] ${evt.model} ──\n`);
                        } else if (evt.type === 'search') {
                          setGenThinkingLog((prev) =>
                            `${prev}${prev ? '\n' : ''}[web-search:${stage} #${step}] "${evt.query}" (${evt.results.length} hits via ${evt.source})\n`.slice(-48000)
                          );
                        } else if (evt.type === 'thinking') {
                          setGenThinkingLog((prev) => (prev + evt.text).slice(-48000));
                        } else if (evt.type === 'token') {
                          setGenTokenLog((prev) => (prev + evt.text).slice(-48000));
                        }
                      },
                      onThinkingNote: (stage, step, text) => {
                        setGenThinkingLog((prev) => `${prev}${prev ? '\n' : ''}[${stage} #${step}] ${text}\n`.slice(-48000));
                      },
                      onHandoff: (h) => {
                        setGenHandoffs((prev) => [...prev, h]);
                      },
                      onDebugLog: (entry) => {
                        setGenDebugLogEntries((prev) => [...prev, entry]);
                      },
                      onStepTuning: (rec) => {
                        setGenStepTuningRecords((prev) => upsertStepTuningRecord(prev, rec));
                      },
                      onQuorumState: (qs) => {
                        setGenQuorumState(qs);
                      },
                      waitForQuorumDecision: (qs) => {
                        setGenQuorumState(qs);
                        setGenAwaitingDecision(true);
                        return new Promise<QuorumDecision>((resolve) => {
                          genQuorumResolverRef.current = (decision) => {
                            genQuorumResolverRef.current = null;
                            setGenAwaitingDecision(false);
                            resolve(decision);
                          };
                        });
                      },
                    });
                    setGenVisualReport(result.visualReport ?? null);
                    setGenHandoffs(result.handoffs);
                    setGenDebugLogEnabled(result.debugLogEnabled);
                    setGenDebugLogEntries(result.debugLogEntries);
                    setGenStepTuningRecords(result.stepTuningRecords);
                    setGenResult(result);
                    setGenModelLabel(result.modelLabel);
                  } catch (err) {
                    setGenErr(err instanceof Error ? err.message : 'Generation failed');
                  } finally {
                    setGenBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-gradient-to-r from-sky-400 to-emerald-400 px-3 py-1 font-mono text-[11px] font-bold text-slate-950 transition-opacity hover:opacity-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                {genBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{genBusy ? 'Generating Spec…' : 'Generate → TOOL'}</span>
              </button>
            </div>
          </div>

          {(genStages.length > 0 || genErr) && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2 text-left font-mono text-[10px]">
              {genStages.map((s) => (
                <span
                  key={s.slotId ?? `${s.stage}_${s.step ?? 0}_${s.round ?? 0}`}
                  title={s.detail}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                    s.state === 'running'
                      ? 'bg-sky-500/25 text-sky-200'
                      : s.state === 'done'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {s.state === 'running' && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                  {s.state === 'done' && <Check className="h-2.5 w-2.5" />}
                  <span>{s.label}</span>
                </span>
              ))}
              {genErr && <span className="text-rose-300">{genErr}</span>}
            </div>
          )}
        </form>

        {/* 5D | 4D | 3D | 2D | 1D dimension switcher */}
        <div
          role="tablist"
          aria-label="HWA projection dimension"
          className="pointer-events-auto mt-3 flex items-center gap-1 rounded-md border border-white/12 bg-[#05070E]/60 p-0.5 backdrop-blur-md"
        >
          {DIMS.map((item) => {
            const active = dim === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => handleSwitchDim(item.id)}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  active
                    ? 'bg-white text-slate-950'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Clean primary/secondary CTA row */}
        <div className="pointer-events-auto mt-3 flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={() => onNavigate('esp32ide')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <span>Open Studio 5D</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('book')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-sky-300/35 bg-sky-500/15 px-3.5 py-2 text-sm font-medium text-sky-100 backdrop-blur-md transition-colors hover:border-sky-300/60 hover:bg-sky-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <BookOpen className="h-4 w-4 text-sky-300" />
            <span>Read Book</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('workbench')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-white/20 bg-slate-950/55 px-3.5 py-2 text-sm font-medium text-slate-100 backdrop-blur-md transition-colors hover:border-white/40 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <span>Workbench</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowHwaDrawer((v) => !v);
              setShowQtDrawer(false);
            }}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-3.5 py-2 text-sm font-medium backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              showHwaDrawer
                ? 'border-sky-400/50 bg-sky-400/20 text-white'
                : 'border-white/20 bg-slate-950/55 text-slate-100 hover:border-white/40 hover:bg-white/10'
            }`}
          >
            <Code2 className="h-4 w-4 text-sky-300" />
            <span>View HWA</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowQtDrawer((v) => !v);
              setShowHwaDrawer(false);
              setShowScopeDrawer(false);
            }}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-3.5 py-2 text-sm font-medium backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              showQtDrawer
                ? 'border-violet-400/55 bg-violet-500/25 text-white'
                : 'border-white/20 bg-slate-950/55 text-slate-100 hover:border-white/40 hover:bg-white/10'
            }`}
          >
            <Layers className="h-4 w-4 text-violet-300" />
            <span>Qt&lt;T&gt; UI</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowScopeDrawer((v) => !v);
              setShowHwaDrawer(false);
              setShowQtDrawer(false);
            }}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-3.5 py-2 text-sm font-medium backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
              showScopeDrawer
                ? 'border-teal-400/70 bg-teal-500/25 text-white'
                : 'border-teal-400/35 bg-teal-950/55 text-teal-100 hover:border-teal-300/60 hover:bg-teal-500/20'
            }`}
          >
            <Activity className="h-4 w-4 text-teal-300" />
            <span>Scope 5D→()</span>
          </button>
        </div>
      </main>

      {/* Quiet bottom-edge dock */}
      <footer
        className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5 transition-[padding] duration-200 sm:px-8 ${
          showQtDrawer ? 'sm:pr-[490px]' : showHwaDrawer ? 'sm:pr-[460px]' : ''
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
          <span className="text-slate-200/85">
            {container.count}/{container.capacity} self[]
          </span>
          <span aria-hidden="true">·</span>
          <span>{dim.toUpperCase()}→HWA</span>
          <span className="hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline">{activeInfo.metric}</span>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setBound((b) => !b);
              pulseRef.current = 0.7;
            }}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded border px-2 py-1 sm:px-2.5 font-mono text-[11px] transition-colors ${
              bound
                ? 'border-sky-400/40 bg-sky-400/15 text-sky-200 hover:bg-sky-400/25'
                : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {bound ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
            <span>{bound ? 'Bound' : 'Unbound'}</span>
          </button>

          <button
            type="button"
            onClick={handleStepWildcard}
            className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2 py-1 sm:px-2.5 font-mono text-[11px] transition-colors ${
              cycle.depth > 0
                ? 'border-sky-300/45 bg-sky-400/20 text-sky-100 hover:bg-sky-400/30'
                : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/12'
            }`}
          >
            <Repeat className="h-3 w-3" />
            <span>*→self→*{cycle.depth > 0 ? ` #${cycle.depth}` : ''}</span>
          </button>

          <button
            type="button"
            onClick={handleRefill}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-white/15 bg-white/5 px-2 py-1 sm:px-2.5 font-mono text-[11px] text-slate-200 transition-colors hover:bg-white/12"
          >
            <RefreshCw className="h-3 w-3" />
            <span>
              Refill<span className="hidden sm:inline"> 256</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('fb0')}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-violet-400/35 bg-violet-500/15 px-2 py-1 sm:px-2.5 font-mono text-[11px] text-violet-200 transition-colors hover:bg-violet-500/25"
          >
            <span>
              <span className="hidden sm:inline">Inspect </span>fb0
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSelfHostPopover((v) => !v)}
            className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2 py-1 sm:px-2.5 font-mono text-[11px] transition-colors ${
              showSelfHostPopover
                ? 'border-emerald-300/65 bg-emerald-500/25 text-white'
                : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22'
            }`}
          >
            <Download className="h-3 w-3" />
            <span>Self-Host</span>
          </button>

          {!anyDrawerOpen && (
            <span className="hidden font-mono text-[11px] text-slate-400 tabular-nums lg:inline">
              {container.congruent ? 'EQUIV' : 'SKEW'} · {hex32(cycle.depth > 0 ? cycle.starSeal : activeInfo.seal)} · K:
              {kleeneLabel(container.kleeneFold)}
            </span>
          )}
        </div>
      </footer>

      {showSelfHostPopover && (
        <div
          role="dialog"
          aria-label="Download self-hosted codebase"
          className="pointer-events-auto fixed bottom-14 right-4 z-30 w-[min(92vw,420px)] rounded-lg border border-emerald-400/40 bg-[#070B14]/95 p-3.5 text-left shadow-2xl backdrop-blur-xl sm:right-8"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-mono text-xs font-bold text-white">
                Self-Published Codebase Archive
              </h2>
              <p className="mt-0.5 font-mono text-[10.5px] text-slate-400 tabular-nums">
                {sourceRelease.filename}
                {sourceRelease.sizeLabel ? ` · ${sourceRelease.sizeLabel}` : ''}
                {sourceRelease.fileCount > 0 ? ` · ${sourceRelease.fileCount} files` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSelfHostPopover(false)}
              aria-label="Close self-host dialog"
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 rounded border border-white/10 bg-black/45 p-2 font-mono text-[10.5px] text-emerald-200 select-text break-all">
            {sourceRelease.quickStart}
          </div>

          {sourceRelease.sha256 && (
            <div className="mt-1.5 font-mono text-[9.5px] text-slate-400 break-all">
              SHA-256: <span className="text-slate-300">{sourceRelease.sha256}</span>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(sourceRelease.quickStart);
                  setCopiedCmd(true);
                  window.setTimeout(() => setCopiedCmd(false), 1400);
                } catch {
                  // Ignore clipboard restrictions
                }
              }}
              className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 hover:bg-white/12"
            >
              {copiedCmd ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
              <span>{copiedCmd ? 'Copied' : 'Copy Cmd'}</span>
            </button>

            <a
              href={sourceRelease.url}
              download={sourceRelease.filename}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-400 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-950 transition-colors hover:bg-emerald-300"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .tar.gz</span>
            </a>
          </div>
        </div>
      )}

      {/* Slide-over HWA Source Drawer */}
      {showHwaDrawer && (
        <aside
          aria-label="Generated HWA projection source"
          className="absolute inset-y-0 right-0 z-30 flex w-full flex-col border-l border-white/15 bg-[#070B14]/92 backdrop-blur-xl sm:w-[460px]"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <h2 className="font-mono text-sm font-semibold text-white">
                {dim.toUpperCase()} HWA · ({container.query})
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                {container.count}/{container.capacity} · BAN3 {hex16(Q16_BAN3)} ·{' '}
                {hex32(activeInfo.seal)} · K:{kleeneLabel(container.kleeneFold)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHwaDrawer(false)}
              aria-label="Close HWA drawer"
              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-sky-400/[0.04] px-4 py-2 font-mono text-[11px]">
            <div className="min-w-0 truncate text-slate-300 tabular-nums">
              <span className="text-sky-300">emit *</span> → {cycle.starToken}{' '}
              <span className="text-slate-500">·</span>{' '}
              <span className="text-slate-400">{cycle.selfExpr}</span>
            </div>
            <button
              type="button"
              onClick={handleStepWildcard}
              className="whitespace-nowrap shrink-0 rounded border border-sky-400/35 bg-sky-400/15 px-2 py-0.5 text-[11px] font-medium text-sky-200 transition-colors hover:bg-sky-400/25"
            >
              Step *
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
            <div className="flex items-center gap-1">
              {DIMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSwitchDim(item.id)}
                  className={`whitespace-nowrap shrink-0 rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                    dim === item.id
                      ? 'bg-white/18 text-white'
                      : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {LANGS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setHwaLang(l.id)}
                  className={`whitespace-nowrap shrink-0 rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                    hwaLang === l.id
                      ? 'bg-sky-400/20 text-sky-200'
                      : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <pre className="min-h-0 flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200 select-text">
            {hwaSource}
          </pre>

          <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-xs text-slate-200 transition-colors hover:bg-white/12"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenInWorkbench}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-100"
            >
              <span>
                {hwaLang === 'lisp' || hwaLang === 'asm'
                  ? 'Open in Workbench'
                  : 'Run Lisp in Workbench'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>
      )}

      {/* Slide-over Qt<T> /dev/fb0 Transposer & Interposer Drawer */}
      {showQtDrawer && (
        <QtInterposerDrawer
          container={container}
          qtState={qtState}
          linkMode={qtLinkMode}
          cycleDepth={cycle.depth}
          onClose={() => setShowQtDrawer(false)}
          onLinkModeChange={setQtLinkMode}
          onTick={handleQtTick}
          onControlChange={handleQtControlChange}
          onStepWildcard={handleStepWildcard}
          onProjectQuery={() => handleProjectQuery()}
          onRunLispInWorkbench={(lispSource) => onLoadInWorkbench(lispSource, 'lisp')}
        />
      )}
      {showScopeDrawer && (
        <div className="pointer-events-auto fixed inset-x-3 bottom-3 z-30 mx-auto max-w-6xl sm:inset-x-6">
          <OscilloscopeDebuggerView
            variant="landing"
            trace={scopeTrace}
            onClose={() => setShowScopeDrawer(false)}
            onJumpToTab={() => onNavigate('esp32ide')}
          />
        </div>
      )}

      <PipelineProgressModal
        open={genModalOpen}
        running={genBusy}
        idea={queryInput.trim() || 'Rotary dial ambient status controller'}
        chip={genChip}
        profile={genProfile}
        modelLabel={genModelLabel}
        stageSteps={genSteps}
        pipelineSteps={genRoster}
        stages={genStages}
        thinkingLog={genThinkingLog}
        tokenLog={genTokenLog}
        visualReport={genVisualReport}
        specReview={genResult?.specReview ?? null}
        handoffs={genHandoffs}
        debugLogEnabled={genDebugLogEnabled}
        debugLogEntries={genDebugLogEntries}
        stepTuningRecords={genStepTuningRecords}
        quorumState={genQuorumState}
        attachedTeamLabel={genAttachedTeamLabel ?? undefined}
        awaitingDecision={genAwaitingDecision}
        onQuorumDecision={(d) => genQuorumResolverRef.current?.(d)}
        startedAtMs={genStartedAt}
        error={genErr}
        onStop={() => {
          genQuorumResolverRef.current?.('cancel');
          genAbortRef.current?.abort();
        }}
        onClose={() => setGenModalOpen(false)}
        onOpenResult={
          genResult
            ? () => {
                if (onLaunchGeneratedApp) onLaunchGeneratedApp(genResult);
                else onNavigate('esp32ide');
              }
            : undefined
        }
        openResultLabel="Open in Studio 5D"
      />
    </div>
  );
}
