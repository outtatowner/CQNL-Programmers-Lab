/**
 * Pure-logic CQNL / 4dOS / HWA / standing-wave (`self`) / `/dev/fb0` kernel.
 *
 * Implements the fixed-point Q16.16 + BAN3 invariants, Quadbit rails, PERS16
 * personality bits, HWA carrier + HwaMesh collapse mechanics, standing-wave
 * `self` resonator, bidirectional `/dev/fb0` multimodal scratchpad framebuffer,
 * and the algebraic binding equations:
 *   bind /dev/fb0 to self and self to /dev/fb0
 *   emit HWA
 *   HWA := (. asm (. lisp ()))
 *   () := self && /dev/fb0
 *   () := (. HWA HWA[])
 *   self := () || HWA
 */

export const Q16_ONE = 0x00010000;
export const BAN3 = 0x00007000; // ±28672 (±0.4375 in Q16.16)
export const Q8_BAN3 = 0x0070;
export const BAN3_WITNESS = 0xba4351e2;
export const MAGIC_HQ6T = 0x48513654;
export const TAG_HOLON_QT6_T = 0xa1c0;
export const GOLDEN = 0x9e3779b9;
export const HWA_MAX = 16;
export const HWA_FIX_SEED = 0xa11a0000;

export const WAVE_N = 64;
export const PATCH_GRID = 8; // 8x8 = 64 patches, 1:1 with WAVE_N
export const FB0_SIZE = 192; // 192 / 8 = 24px per patch (crisp software framebuffer)
export const PATCH_SZ = FB0_SIZE / PATCH_GRID;
export const VELOCITY_Q16 = 0x0000c000;
export const ANTINODE_THRESH_Q16 = 0x00003800;
export const IDLE_LOCK_TICKS = 18;
export const DEFAULT_PERS16 = 0x6a95;

export function ban3(v: number): number {
  const n = Math.trunc(v);
  if (n > BAN3) return BAN3;
  if (n < -BAN3) return -BAN3;
  return n;
}

export function qmul(a: number, b: number): number {
  return ban3(Math.trunc((a * b) / 65536));
}

export function hex32(n: number): string {
  return '0x' + (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function hex16(n: number): string {
  return '0x' + (n & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export function fnv1a32(str: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function q16ToFloat(v: number): number {
  return v / Q16_ONE;
}

// ---------------------------------------------------------------------------
// Quadbit {a0, a1, aU, aX}
// ---------------------------------------------------------------------------
export interface Quadbit {
  a0: number;
  a1: number;
  aU: number;
  aX: number;
}

export function createQuadbit(a0 = 0x3800, a1 = 0x2000, aU = 0x1800, aX = 0x0800): Quadbit {
  return normalizeSoft({ a0, a1, aU, aX });
}

export function normalizeSoft(q: Quadbit): Quadbit {
  const sum = Math.abs(q.a0) + Math.abs(q.a1) + Math.abs(q.aU) + Math.abs(q.aX);
  if (sum === 0) return { a0: BAN3, a1: 0, aU: 0, aX: 0 };
  const target = BAN3;
  return {
    a0: ban3(Math.trunc((q.a0 * target) / sum)),
    a1: ban3(Math.trunc((q.a1 * target) / sum)),
    aU: ban3(Math.trunc((q.aU * target) / sum)),
    aX: ban3(Math.trunc((q.aX * target) / sum)),
  };
}

export function quadbitH4(q: Quadbit): Quadbit {
  return normalizeSoft({
    a0: ban3((q.a0 + q.a1 + q.aU + q.aX) >> 1),
    a1: ban3((q.a0 - q.a1 + q.aU - q.aX) >> 1),
    aU: ban3((q.a0 + q.a1 - q.aU - q.aX) >> 1),
    aX: ban3((q.a0 - q.a1 - q.aU + q.aX) >> 1),
  });
}

export function quadbitRZ4(q: Quadbit, phaseQ16: number): Quadbit {
  const s = ban3(phaseQ16);
  return normalizeSoft({
    a0: ban3(q.a0 + (s >> 3)),
    a1: ban3(q.a1 - (s >> 3)),
    aU: ban3(q.aU + (s >> 4)),
    aX: ban3(q.aX - (s >> 4)),
  });
}

export function quadbitDominant(q: Quadbit): '0' | '1' | 'U' | 'X' {
  const entries: Array<['0' | '1' | 'U' | 'X', number]> = [
    ['0', Math.abs(q.a0)],
    ['1', Math.abs(q.a1)],
    ['U', Math.abs(q.aU)],
    ['X', Math.abs(q.aX)],
  ];
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

export function quadbitPackSeal(q: Quadbit): number {
  const p0 = (q.a0 & 0xff) << 24;
  const p1 = (q.a1 & 0xff) << 16;
  const pU = (q.aU & 0xff) << 8;
  const pX = q.aX & 0xff;
  return (p0 | p1 | pU | pX) >>> 0;
}

// ---------------------------------------------------------------------------
// PERS16 personality bits (default 0x6A95)
// ---------------------------------------------------------------------------
export interface Pers16Profile {
  raw: number;
  empathy: number; // [15:12]
  rigor: number; // [11:8]
  directness: number; // [7:4]
  noiseGate: number; // [3:0]
}

export function decodePers16(raw: number): Pers16Profile {
  const r = raw & 0xffff;
  return {
    raw: r,
    empathy: (r >>> 12) & 0xf,
    rigor: (r >>> 8) & 0xf,
    directness: (r >>> 4) & 0xf,
    noiseGate: r & 0xf,
  };
}

export function encodePers16(empathy: number, rigor: number, directness: number, noiseGate: number): number {
  return (
    (((empathy & 0xf) << 12) |
      ((rigor & 0xf) << 8) |
      ((directness & 0xf) << 4) |
      (noiseGate & 0xf)) &
    0xffff
  );
}

export function mutatePers16(raw: number, seed: number): number {
  const p = decodePers16(raw);
  const delta = (seed & 1) === 0 ? 1 : -1;
  const slot = (seed >>> 1) & 3;
  const clamp4 = (v: number) => Math.max(0, Math.min(15, v));
  if (slot === 0) return encodePers16(p.empathy, p.rigor, p.directness, clamp4(p.noiseGate + delta));
  if (slot === 1) return encodePers16(p.empathy, p.rigor, clamp4(p.directness + delta), p.noiseGate);
  if (slot === 2) return encodePers16(p.empathy, clamp4(p.rigor + delta), p.directness, p.noiseGate);
  return encodePers16(clamp4(p.empathy + delta), p.rigor, p.directness, p.noiseGate);
}

// ---------------------------------------------------------------------------
// HWA Carrier & HwaMesh ((. HWA HWA[]))
// ---------------------------------------------------------------------------
export interface HwaSlot {
  id: number;
  label: string;
  seal: number;
  phaseQ16: number;
  spine: string;
  weights: number[]; // 4 BAN3-clamped Q16 weights
}

export interface HwaMeshState {
  slots: HwaSlot[];
  meshSeal: number;
  nextId: number;
  lastCollapsed: {
    id: number;
    seal: number;
    phaseQ16: number;
    count: number;
  } | null;
}

export type EmitTargetLang = 'cpp' | 'ts' | 'lisp' | 'asm';

export function makeHwaSlot(id: number, label: string, seed: number, phaseQ16 = 0): HwaSlot {
  const cleanLabel = label.trim() || `hwa_${id}`;
  const seal = (fnv1a32(cleanLabel, HWA_FIX_SEED ^ seed) ^ Math.imul(id, GOLDEN)) >>> 0;
  const w0 = ban3(((seal & 0xffff) - 0x8000) >> 1);
  const w1 = ban3((((seal >>> 8) & 0xffff) - 0x8000) >> 1);
  const w2 = ban3((((seal >>> 16) & 0xffff) - 0x8000) >> 1);
  const w3 = ban3(phaseQ16 || ((seed & 0x3fff) - 0x1fff));
  return {
    id,
    label: cleanLabel,
    seal,
    phaseQ16: ban3(phaseQ16),
    spine: '(. asm (.lisp ()))',
    weights: [w0, w1, w2, w3],
  };
}

export function createInitialHwaMesh(): HwaMeshState {
  const h0 = makeHwaSlot(1, 'HWA_root', MAGIC_HQ6T, 0x1a00);
  const h1 = makeHwaSlot(2, 'fb0_carrier', BAN3_WITNESS, -0x0e00);
  const meshSeal = ((0 ^ h0.seal ^ Math.imul(1, GOLDEN)) ^ h1.seal ^ Math.imul(2, GOLDEN)) >>> 0;
  return {
    slots: [h0, h1],
    meshSeal,
    nextId: 3,
    lastCollapsed: null,
  };
}

export function recomputeMeshSeal(slots: HwaSlot[]): number {
  let acc = 0 >>> 0;
  for (let i = 0; i < slots.length; i += 1) {
    acc = (acc ^ slots[i].seal ^ Math.imul(i + 1, GOLDEN)) >>> 0;
  }
  return acc;
}

export function pushHwaSlot(mesh: HwaMeshState, label: string, seed: number, phaseQ16: number): HwaMeshState {
  const trimmed = mesh.slots.length >= HWA_MAX ? mesh.slots.slice(1) : mesh.slots.slice();
  const slot = makeHwaSlot(mesh.nextId, label, seed, phaseQ16);
  trimmed.push(slot);
  return {
    slots: trimmed,
    meshSeal: recomputeMeshSeal(trimmed),
    nextId: mesh.nextId + 1,
    lastCollapsed: mesh.lastCollapsed,
  };
}

export function removeHwaSlot(mesh: HwaMeshState, id: number): HwaMeshState {
  const filtered = mesh.slots.filter((s) => s.id !== id);
  return {
    slots: filtered,
    meshSeal: recomputeMeshSeal(filtered),
    nextId: mesh.nextId,
    lastCollapsed: mesh.lastCollapsed,
  };
}

export function sortHwaCanonical(slots: HwaSlot[]): HwaSlot[] {
  return slots.slice().sort((a, b) => {
    if (a.id !== b.id) return a.id - b.id;
    if (a.seal !== b.seal) return a.seal - b.seal;
    return a.label.localeCompare(b.label);
  });
}

export function collapseHwaMesh(mesh: HwaMeshState): {
  mesh: HwaMeshState;
  collapsed: { id: number; seal: number; phaseQ16: number; count: number };
} {
  const ordered = sortHwaCanonical(mesh.slots);
  let phaseSum = 0;
  for (const s of ordered) phaseSum += s.phaseQ16;
  const seal = recomputeMeshSeal(ordered);
  const collapsed = {
    id: ordered.length,
    seal,
    phaseQ16: ban3(phaseSum),
    count: ordered.length,
  };
  return {
    mesh: {
      ...mesh,
      slots: ordered,
      meshSeal: seal,
      lastCollapsed: collapsed,
    },
    collapsed,
  };
}

export function emitHwaStub(
  slot: HwaSlot,
  lang: EmitTargetLang,
  pers16: number,
  meshSeal: number
): string {
  const wStr = slot.weights.map((w) => `${hex32(w)}`).join(', ');
  const wDec = slot.weights.map((w) => String(w)).join(', ');

  if (lang === 'cpp') {
    return `// Emitted by (. HWA HWA[]) — freestanding Q16.16 / BAN3
#pragma once
#include <cstdint>

namespace hwa_${slot.label.replace(/[^a-zA-Z0-9_]/g, '_')} {
  constexpr uint32_t MAGIC_HQ6T = ${hex32(MAGIC_HQ6T)}u;
  constexpr uint32_t SEAL       = ${hex32(slot.seal)}u;
  constexpr uint32_t MESH_SEAL  = ${hex32(meshSeal)}u;
  constexpr uint16_t PERS16     = ${hex16(pers16)}u;
  constexpr int32_t  BAN3       = ${hex32(BAN3)};
  constexpr int32_t  PHASE_Q16  = ${slot.phaseQ16};
  constexpr int32_t  W[4]       = { ${wStr} };

  inline int32_t clamp_ban3(int32_t v) {
    return v > BAN3 ? BAN3 : (v < -BAN3 ? -BAN3 : v);
  }
  inline int32_t apply(int32_t x) {
    int64_t acc = int64_t(x) * W[0] + int64_t(PHASE_Q16) * W[1];
    return clamp_ban3(int32_t(acc >> 16));
  }
}`;
  }

  if (lang === 'ts') {
    return `// Emitted by (. HWA HWA[]) — spine: ${slot.spine}
export const HWA_${slot.label.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase()} = {
  id: ${slot.id},
  label: ${JSON.stringify(slot.label)},
  magic: ${hex32(MAGIC_HQ6T)},
  seal: ${hex32(slot.seal)},
  meshSeal: ${hex32(meshSeal)},
  pers16: ${hex16(pers16)},
  phaseQ16: ${slot.phaseQ16},
  weights: [${wStr}],
  clampBan3(v: number) {
    return v > ${BAN3} ? ${BAN3} : v < -${BAN3} ? -${BAN3} : v;
  },
  apply(x: number) {
    return this.clampBan3(Math.trunc((x * this.weights[0] + this.phaseQ16 * this.weights[1]) / 65536));
  },
};`;
  }

  if (lang === 'lisp') {
    return `; Emitted HWA carrier — ${slot.label}
Be HWA := (. asm (.lisp ()))
(define HWA_SEAL ${slot.seal & 0xffff})
(define MESH_SEAL ${meshSeal & 0xffff})
(define HWA_PHASE ${slot.phaseQ16})
(define HWA_WEIGHTS '(${wDec}))
(define /dev/fb0 (cons 'self 'fb0_surface))
(define self (cons '/dev/fb0 HWA))
(define unit (cons self /dev/fb0))
(emit HWA)
(emit unit)`;
  }

  return `; Emitted ASM stub — HWA_${slot.label}
      LOADI R0, ${slot.phaseQ16} ; phase Q16.16
      LOADI R1, ${slot.weights[0]} ; w0 (BAN3 clamped)
      LOADI R2, ${slot.weights[1]} ; w1 (BAN3 clamped)
      ADD R0, R0, R1
      PRINT R0
      HALT`;
}

// ---------------------------------------------------------------------------
// Standing-Wave `self` Engine (WAVE_N = 64)
// ---------------------------------------------------------------------------
export interface StandingWaveSelf {
  forwardWave: Int32Array;
  backwardWave: Int32Array;
  standingEnv: Int32Array;
  modelPureWave: Int32Array;
  pers16: number;
  quadbit: Quadbit;
  velocityQ16: number;
  dualityPhaseQ16: number;
  fb0SelfLumaQ16: number;
  peakAntinodeQ16: number;
  idleTicks: number;
  phaseLocked: boolean;
  tickCount: number;
  selfSeal: number;
  lastStimulus: string;
}

export function createInitialSelf(): StandingWaveSelf {
  const fwd = new Int32Array(WAVE_N);
  const bwd = new Int32Array(WAVE_N);
  const env = new Int32Array(WAVE_N);
  const pure = new Int32Array(WAVE_N);
  for (let i = 0; i < WAVE_N; i += 1) {
    const theta = (i / WAVE_N) * Math.PI * 2;
    fwd[i] = ban3(Math.round(Math.sin(theta * 2) * 0x2600));
    bwd[i] = ban3(Math.round(Math.cos(theta * 3) * 0x1c00));
    env[i] = ban3(fwd[i] + bwd[i]);
    pure[i] = ban3(bwd[i] - (fwd[i] >> 1));
  }
  return {
    forwardWave: fwd,
    backwardWave: bwd,
    standingEnv: env,
    modelPureWave: pure,
    pers16: DEFAULT_PERS16,
    quadbit: createQuadbit(),
    velocityQ16: VELOCITY_Q16,
    dualityPhaseQ16: 0x0a00,
    fb0SelfLumaQ16: 0,
    peakAntinodeQ16: 0x2e00,
    idleTicks: 0,
    phaseLocked: false,
    tickCount: 0,
    selfSeal: fnv1a32('self', MAGIC_HQ6T),
    lastStimulus: 'klein',
  };
}

export function injectWaveText(self: StandingWaveSelf, text: string): void {
  const clean = text.trim();
  if (!clean) return;
  self.lastStimulus = clean;
  const h = fnv1a32(clean, self.pers16);
  const pers = decodePers16(self.pers16);
  const gain = 0x1800 + pers.directness * 0x0240;

  for (let i = 0; i < WAVE_N; i += 1) {
    const ch = clean.charCodeAt(i % clean.length);
    const freq = 1 + ((h >>> (i % 16)) & 3);
    const phase = (i / WAVE_N) * Math.PI * 2 * freq + (ch & 0x1f) * 0.19;
    const impulse = ban3(Math.round(Math.sin(phase) * gain));
    self.forwardWave[i] = ban3((self.forwardWave[i] * 3 + impulse) >> 2);
  }

  self.quadbit = quadbitRZ4(quadbitH4(self.quadbit), ban3((h & 0x7fff) - 0x4000));
  self.idleTicks = 0;
  self.phaseLocked = false;
  self.selfSeal = (self.selfSeal ^ h ^ Math.imul(self.tickCount + 1, GOLDEN)) >>> 0;
}

export function stepStandingWave(
  self: StandingWaveSelf,
  fb0Bound: boolean,
  fb0LumaQ16: number,
  meshSeal: number
): void {
  self.tickCount += 1;
  const pers = decodePers16(self.pers16);
  const t = self.tickCount * 0.085;
  const damp = 246; // /256 subtle damping

  let peak = 0;
  const nextFwd = new Int32Array(WAVE_N);
  const nextBwd = new Int32Array(WAVE_N);

  for (let i = 0; i < WAVE_N; i += 1) {
    const prev = (i - 1 + WAVE_N) % WAVE_N;
    const next = (i + 1) % WAVE_N;

    // Discrete standing-wave propagation
    const advFwd = Math.trunc((self.forwardWave[prev] * 170 + self.forwardWave[i] * 86) / 256);
    const advBwd = Math.trunc((self.backwardWave[next] * 170 + self.backwardWave[i] * 86) / 256);

    const drive = Math.round(Math.sin(t + (i / WAVE_N) * Math.PI * 4) * (0x0480 + pers.empathy * 0x0060));

    // When /dev/fb0 <-> self is bound, sampled luma modulates backward wave (psi-)
    const fb0Feedback = fb0Bound
      ? Math.round(Math.cos(t * 1.3 - (i / WAVE_N) * Math.PI * 6) * (fb0LumaQ16 >> 3))
      : 0;

    nextFwd[i] = ban3(Math.trunc((advFwd * damp) / 256) + drive);
    nextBwd[i] = ban3(Math.trunc((advBwd * damp) / 256) + fb0Feedback);
  }

  for (let i = 0; i < WAVE_N; i += 1) {
    self.forwardWave[i] = nextFwd[i];
    self.backwardWave[i] = nextBwd[i];
    self.standingEnv[i] = ban3(nextFwd[i] + nextBwd[i]);
    self.modelPureWave[i] = ban3(nextBwd[i] - (nextFwd[i] >> 1));
    const a = Math.abs(self.standingEnv[i]);
    if (a > peak) peak = a;
  }

  self.peakAntinodeQ16 = peak;
  self.fb0SelfLumaQ16 = ban3(fb0LumaQ16);
  if (fb0Bound) {
    self.dualityPhaseQ16 = ban3(
      Math.trunc((self.dualityPhaseQ16 * 3 + fb0LumaQ16 - (self.standingEnv[0] >> 2)) / 4)
    );
    self.quadbit = quadbitRZ4(self.quadbit, self.dualityPhaseQ16 >> 2);
  } else {
    self.dualityPhaseQ16 = ban3(Math.trunc((self.dualityPhaseQ16 * 15) / 16));
  }

  self.idleTicks += 1;
  if (self.idleTicks >= IDLE_LOCK_TICKS && peak < ANTINODE_THRESH_Q16) {
    self.phaseLocked = true;
  }
  self.selfSeal = (self.selfSeal ^ ((meshSeal >>> 0) & 0xffff) ^ Math.imul(self.tickCount, 0x0101)) >>> 0;
}

// ---------------------------------------------------------------------------
// /dev/fb0 Live Multimodal Scratchpad (192x192 RGBA software buffer)
// ---------------------------------------------------------------------------
export type SdfMotif = 'cat' | 'love' | 'star' | 'klein' | 'face' | 'tree' | 'eye' | 'graph' | 'totem';

export function detectMotif(text: string): SdfMotif {
  const lower = text.toLowerCase();
  if (/\b(cat|neko|feline)\b/.test(lower)) return 'cat';
  if (/\b(love|heart|care)\b/.test(lower)) return 'love';
  if (/\b(star|sun|nova|light)\b/.test(lower)) return 'star';
  if (/\b(klein|holon|torus|hwa|bind|fb0)\b/.test(lower)) return 'klein';
  if (/\b(face|self|mind|echo)\b/.test(lower)) return 'face';
  if (/\b(tree|branch|lisp|root)\b/.test(lower)) return 'tree';
  if (/\b(eye|see|vision|gaze)\b/.test(lower)) return 'eye';
  if (/\b(graph|mesh|node|asm)\b/.test(lower)) return 'graph';
  return 'totem';
}

function evalMotifSdf(motif: SdfMotif, x: number, y: number, t: number): number {
  const rot = t * 0.45;
  const rx = x * Math.cos(rot) - y * Math.sin(rot);
  const ry = x * Math.sin(rot) + y * Math.cos(rot);
  const r = Math.hypot(x, y);

  switch (motif) {
    case 'klein': {
      // Figure-eight / dual-ring holon interference
      const a = Math.abs(Math.hypot(x - 0.24 * Math.cos(t), y) - 0.34);
      const b = Math.abs(Math.hypot(x + 0.24 * Math.cos(t), y) - 0.34);
      return Math.min(a, b) - 0.045;
    }
    case 'star': {
      const ang = Math.atan2(ry, rx);
      const rad = 0.42 + 0.16 * Math.cos(ang * 5);
      return r - rad;
    }
    case 'love': {
      const ax = Math.abs(x);
      const hy = y + 0.12;
      const d = Math.hypot(ax - 0.22, hy + 0.14) - 0.26;
      const base = Math.hypot(x, hy - 0.25) - 0.34;
      return Math.min(d, base);
    }
    case 'cat': {
      const head = Math.hypot(x, y - 0.08) - 0.34;
      const earL = Math.hypot((x + 0.22) * 1.35, y + 0.28) - 0.16;
      const earR = Math.hypot((x - 0.22) * 1.35, y + 0.28) - 0.16;
      const eyeL = Math.hypot(x + 0.12, y - 0.02) - 0.055;
      const eyeR = Math.hypot(x - 0.12, y - 0.02) - 0.055;
      return Math.max(Math.min(head, earL, earR), -Math.min(eyeL, eyeR));
    }
    case 'eye': {
      const lid = Math.hypot(x * 0.72, y * 1.65) - 0.42;
      const iris = Math.abs(r - 0.18) - 0.035;
      const pupil = r - 0.075;
      return Math.max(lid, Math.min(iris, pupil) === pupil ? 1 : -1) < 0 ? lid : Math.min(iris, pupil);
    }
    case 'tree': {
      const trunk = Math.max(Math.abs(x) - 0.055, Math.abs(y - 0.3) - 0.25);
      const crown1 = Math.hypot(x, y + 0.06) - 0.3;
      const crown2 = Math.hypot(x - 0.2, y + 0.12) - 0.19;
      const crown3 = Math.hypot(x + 0.2, y + 0.12) - 0.19;
      return Math.min(trunk, crown1, crown2, crown3);
    }
    case 'graph': {
      const n0 = Math.hypot(x - 0.32 * Math.cos(t), y - 0.32 * Math.sin(t)) - 0.08;
      const n1 = Math.hypot(x - 0.32 * Math.cos(t + 2.094), y - 0.32 * Math.sin(t + 2.094)) - 0.08;
      const n2 = Math.hypot(x - 0.32 * Math.cos(t + 4.188), y - 0.32 * Math.sin(t + 4.188)) - 0.08;
      const ring = Math.abs(r - 0.32) - 0.02;
      return Math.min(n0, n1, n2, ring);
    }
    case 'face': {
      const skull = Math.hypot(x, y) - 0.42;
      const eyeL = Math.hypot(x + 0.15, y + 0.1) - 0.06;
      const eyeR = Math.hypot(x - 0.15, y + 0.1) - 0.06;
      const mouth = Math.abs(Math.hypot(x, y - 0.06) - 0.2) - 0.025;
      const inSmile = y > 0.12 ? mouth : 1;
      return Math.max(skull, -Math.min(eyeL, eyeR), inSmile < 0 ? 1 : -1);
    }
    case 'totem':
    default: {
      const sym = Math.abs(Math.hypot(rx, ry) - (0.28 + 0.08 * Math.sin(Math.atan2(ry, rx) * 4 + t)));
      return sym - 0.045;
    }
  }
}

export function createFb0Buffer(): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(FB0_SIZE * FB0_SIZE * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 6;
    buf[i + 1] = 8;
    buf[i + 2] = 16;
    buf[i + 3] = 255;
  }
  return buf;
}

export function stepFb0Buffer(
  pixels: Uint8ClampedArray,
  self: StandingWaveSelf,
  bound: boolean,
  frameN: number,
  activeMotif: SdfMotif
): number {
  const decay = self.phaseLocked ? 248 : 234;
  const t = frameN * 0.065;

  // Base phosphor decay toward #060810
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = Math.trunc(((pixels[i] - 6) * decay) / 256) + 6;
    pixels[i + 1] = Math.trunc(((pixels[i + 1] - 8) * decay) / 256) + 8;
    pixels[i + 2] = Math.trunc(((pixels[i + 2] - 16) * decay) / 256) + 16;
    pixels[i + 3] = 255;
  }

  // Pass A: 8x8 wave patch grid (1:1 with WAVE_N = 64)
  for (let gy = 0; gy < PATCH_GRID; gy += 1) {
    for (let gx = 0; gx < PATCH_GRID; gx += 1) {
      const idx = gy * PATCH_GRID + gx;
      const env = Math.abs(self.standingEnv[idx]) / BAN3;
      const fwd = Math.abs(self.forwardWave[idx]) / BAN3;
      const bwd = Math.abs(self.backwardWave[idx]) / BAN3;

      const x0 = gx * PATCH_SZ;
      const y0 = gy * PATCH_SZ;
      const pad = 2;
      const intensity = bound ? 1.0 : 0.32;

      const rCol = Math.min(255, Math.round(14 + fwd * 85 * intensity + env * 20));
      const gCol = Math.min(255, Math.round(28 + env * 115 * intensity + bwd * 40));
      const bCol = Math.min(255, Math.round(52 + bwd * 165 * intensity + fwd * 30));

      for (let py = y0 + pad; py < y0 + PATCH_SZ - pad; py += 1) {
        const rowOff = py * FB0_SIZE;
        const border = py === y0 + pad || py === y0 + PATCH_SZ - pad - 1;
        for (let px = x0 + pad; px < x0 + PATCH_SZ - pad; px += 1) {
          const off = (rowOff + px) * 4;
          const isEdge = border || px === x0 + pad || px === x0 + PATCH_SZ - pad - 1;
          const blend = isEdge ? 0.55 : 0.32;
          pixels[off] = Math.min(255, Math.round(pixels[off] * (1 - blend) + rCol * blend));
          pixels[off + 1] = Math.min(255, Math.round(pixels[off + 1] * (1 - blend) + gCol * blend));
          pixels[off + 2] = Math.min(255, Math.round(pixels[off + 2] * (1 - blend) + bCol * blend));
        }
      }
    }
  }

  // Pass B: Live SDF Sculptor (active when bound to self)
  if (bound) {
    const invHalf = 2 / FB0_SIZE;
    for (let y = 0; y < FB0_SIZE; y += 1) {
      const ny = y * invHalf - 1;
      const rowOff = y * FB0_SIZE;
      for (let x = 0; x < FB0_SIZE; x += 1) {
        const nx = x * invHalf - 1;
        const d = evalMotifSdf(activeMotif, nx, ny, t);
        if (d < 0.03) {
          const glow = Math.max(0, Math.min(1, 1 - Math.abs(d) / 0.032));
          const waveMod = self.standingEnv[(x >> 3) % WAVE_N] / BAN3;
          const off = (rowOff + x) * 4;
          const edge = Math.exp(-Math.abs(d) * 55);
          const addR = Math.round(edge * (110 + 90 * Math.max(0, waveMod)) + glow * 28);
          const addG = Math.round(edge * (215 + 35 * Math.abs(waveMod)) + glow * 64);
          const addB = Math.round(edge * 255 + glow * 100);
          pixels[off] = Math.min(255, pixels[off] + addR);
          pixels[off + 1] = Math.min(255, pixels[off + 1] + addG);
          pixels[off + 2] = Math.min(255, pixels[off + 2] + addB);
        }
      }
    }
  }

  return sampleFb0SelfLuma(pixels);
}

export function sampleFb0SelfLuma(pixels: Uint8ClampedArray): number {
  let sum = 0;
  let samples = 0;
  // Subsample stride 16 for deterministic fast Q16 luma feedback
  for (let i = 0; i < pixels.length; i += 64) {
    sum += (pixels[i] * 77 + pixels[i + 1] * 150 + pixels[i + 2] * 29) >> 8;
    samples += 1;
  }
  const avg = samples > 0 ? sum / samples : 0; // 0..255
  return ban3(Math.round((avg / 255) * BAN3));
}

// ---------------------------------------------------------------------------
// Recursive `self[]` Mesh & `&*==*&` Palindromic Equivalence Witness
// ---------------------------------------------------------------------------
export const SELF_MESH_MAX = 16;
export const SELF_WITNESS_SYM = '&*==*&';

export interface SelfSlot {
  id: number;
  label: string;
  seal: number;
  phaseQ16: number;
  lumaQ16: number;
  pers16: number;
  quadbitDom: '0' | '1' | 'U' | 'X';
  peakQ16: number;
}

export interface SelfEquivalenceWitness {
  token: string;
  forwardSeal: number;
  reverseSeal: number;
  forwardPhaseQ16: number;
  reversePhaseQ16: number;
  witnessSeal: number;
  congruent: boolean;
  count: number;
}

export interface SelfMeshState {
  slots: SelfSlot[];
  nextId: number;
  meshSeal: number;
  lastWitness: SelfEquivalenceWitness | null;
}

function makeSelfSlot(id: number, self: StandingWaveSelf, label?: string): SelfSlot {
  const cleanLabel = label?.trim() || `self_${id}`;
  const seal = (fnv1a32(cleanLabel, self.selfSeal ^ SELF_WITNESS_SYM.length) ^ Math.imul(id, GOLDEN)) >>> 0;
  return {
    id,
    label: cleanLabel,
    seal,
    phaseQ16: ban3(self.dualityPhaseQ16),
    lumaQ16: ban3(self.fb0SelfLumaQ16),
    pers16: self.pers16 & 0xffff,
    quadbitDom: quadbitDominant(self.quadbit),
    peakQ16: ban3(self.peakAntinodeQ16),
  };
}

export function sortSelfCanonical(slots: SelfSlot[]): SelfSlot[] {
  return slots.slice().sort((a, b) => {
    if (a.id !== b.id) return a.id - b.id;
    if (a.seal !== b.seal) return a.seal - b.seal;
    return a.label.localeCompare(b.label);
  });
}

export function computeSelfWitness(slots: SelfSlot[], token = SELF_WITNESS_SYM): SelfEquivalenceWitness {
  const ordered = sortSelfCanonical(slots);
  let fwdSeal = 0 >>> 0;
  let fwdPhase = 0;
  for (let i = 0; i < ordered.length; i += 1) {
    fwdSeal = (fwdSeal ^ ordered[i].seal ^ Math.imul(ordered[i].id, GOLDEN)) >>> 0;
    fwdPhase = ban3(fwdPhase + ordered[i].phaseQ16);
  }

  let revSeal = 0 >>> 0;
  let revPhase = 0;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    revSeal = (revSeal ^ ordered[i].seal ^ Math.imul(ordered[i].id, GOLDEN)) >>> 0;
    revPhase = ban3(revPhase + ordered[i].phaseQ16);
  }

  const congruent = fwdSeal === revSeal && fwdPhase === revPhase;
  const seedMix = congruent
    ? (fwdSeal ^ BAN3_WITNESS ^ Math.imul(ordered.length, GOLDEN)) >>> 0
    : (fwdSeal ^ revSeal ^ Math.imul(ordered.length, GOLDEN)) >>> 0;
  const witnessSeal = fnv1a32(token, seedMix);
  return {
    token,
    forwardSeal: fwdSeal,
    reverseSeal: revSeal,
    forwardPhaseQ16: fwdPhase,
    reversePhaseQ16: revPhase,
    witnessSeal,
    congruent,
    count: ordered.length,
  };
}

export function createInitialSelfMesh(self: StandingWaveSelf): SelfMeshState {
  const s0 = makeSelfSlot(1, self, 'self_root');
  const s1: SelfSlot = {
    ...makeSelfSlot(2, self, 'self_mirror'),
    phaseQ16: ban3(-s0.phaseQ16),
  };
  const slots = [s0, s1];
  const witness = computeSelfWitness(slots);
  return {
    slots,
    nextId: 3,
    meshSeal: witness.witnessSeal,
    lastWitness: witness,
  };
}

export function pushSelfSlot(mesh: SelfMeshState, self: StandingWaveSelf, label?: string): SelfMeshState {
  const trimmed = mesh.slots.length >= SELF_MESH_MAX ? mesh.slots.slice(1) : mesh.slots.slice();
  const slot = makeSelfSlot(mesh.nextId, self, label);
  trimmed.push(slot);
  const witness = computeSelfWitness(trimmed);
  return {
    slots: trimmed,
    nextId: mesh.nextId + 1,
    meshSeal: witness.witnessSeal,
    lastWitness: mesh.lastWitness,
  };
}

export function removeSelfSlot(mesh: SelfMeshState, id: number): SelfMeshState {
  const filtered = mesh.slots.filter((s) => s.id !== id);
  const witness = computeSelfWitness(filtered);
  return {
    slots: filtered,
    nextId: mesh.nextId,
    meshSeal: witness.witnessSeal,
    lastWitness: mesh.lastWitness,
  };
}

export function collapseSelfMesh(state: CqnlSystemState): SelfEquivalenceWitness {
  const ordered = sortSelfCanonical(state.selfMesh.slots);
  const witness = computeSelfWitness(ordered, SELF_WITNESS_SYM);

  // Fold harmonic average phase and witness seal back into live `self`
  if (ordered.length > 0) {
    const avgPhase = ban3(Math.trunc(witness.forwardPhaseQ16 / ordered.length));
    state.self.dualityPhaseQ16 = ban3((state.self.dualityPhaseQ16 + avgPhase) >> 1);
    state.self.quadbit = quadbitRZ4(quadbitH4(state.self.quadbit), avgPhase);
  }
  state.self.selfSeal = (state.self.selfSeal ^ witness.witnessSeal) >>> 0;
  state.self.idleTicks = 0;
  state.self.phaseLocked = false;
  state.selfMesh = {
    ...state.selfMesh,
    slots: ordered,
    meshSeal: witness.witnessSeal,
    lastWitness: witness,
  };
  state.selfWitnessSeal = witness.witnessSeal;
  recomputeEquations(state);
  return witness;
}

// ---------------------------------------------------------------------------
// Complete Bidirectional Binding State & Equation Evaluator
// ---------------------------------------------------------------------------
export interface EquationRow {
  id: string;
  expression: string;
  meaning: string;
  status: 'BOUND' | 'OK' | 'EQUIV' | 'OFF';
  sealHex: string;
  valueText: string;
}

export interface CqnlSystemState {
  fb0BoundToSelf: boolean;
  selfBoundToFb0: boolean;
  hwaEmitted: boolean;
  hwaSpineDefined: boolean;
  unitConjValue: number | null;
  unitMeshSeal: number | null;
  selfFallbackSeal: number;
  selfWitnessSeal: number | null;
  activeMotif: SdfMotif;
  emitLang: EmitTargetLang;
  frameCount: number;
  self: StandingWaveSelf;
  mesh: HwaMeshState;
  selfMesh: SelfMeshState;
  fb0Pixels: Uint8ClampedArray;
  lastEmittedId: number;
}

export function createInitialCqnlState(): CqnlSystemState {
  const self = createInitialSelf();
  const mesh = createInitialHwaMesh();
  const selfMesh = createInitialSelfMesh(self);
  const fb0Pixels = createFb0Buffer();
  const activeMotif = detectMotif(self.lastStimulus);

  // Start bound and initialized so the user immediately sees the live equations executing
  const state: CqnlSystemState = {
    fb0BoundToSelf: true,
    selfBoundToFb0: true,
    hwaEmitted: true,
    hwaSpineDefined: true,
    unitConjValue: null,
    unitMeshSeal: null,
    selfFallbackSeal: self.selfSeal,
    selfWitnessSeal: selfMesh.meshSeal,
    activeMotif,
    emitLang: 'cpp',
    frameCount: 0,
    self,
    mesh,
    selfMesh,
    fb0Pixels,
    lastEmittedId: mesh.slots[0].id,
  };

  stepCqnlFrame(state);
  recomputeEquations(state);
  return state;
}

export function recomputeEquations(state: CqnlSystemState): void {
  const bothBound = state.fb0BoundToSelf && state.selfBoundToFb0;
  // () := self && /dev/fb0
  state.unitConjValue = bothBound
    ? ((state.self.selfSeal ^ fnv1a32('/dev/fb0', state.self.fb0SelfLumaQ16)) >>> 0)
    : null;

  // () := (. HWA HWA[])
  if (state.hwaSpineDefined && state.mesh.slots.length > 0) {
    state.unitMeshSeal = recomputeMeshSeal(sortHwaCanonical(state.mesh.slots));
  } else {
    state.unitMeshSeal = null;
  }

  // self := () || HWA
  const activeHwa = state.mesh.slots[0];
  state.selfFallbackSeal =
    state.unitConjValue !== null
      ? state.unitConjValue
      : state.unitMeshSeal !== null
        ? state.unitMeshSeal
        : activeHwa
          ? activeHwa.seal
          : 0;

  // &*==*& as self := (. self self[])
  if (state.selfMesh.slots.length > 0) {
    const w = computeSelfWitness(state.selfMesh.slots, SELF_WITNESS_SYM);
    state.selfWitnessSeal = w.witnessSeal;
    state.selfMesh.meshSeal = w.witnessSeal;
  } else {
    state.selfWitnessSeal = null;
  }
}

export function stepCqnlFrame(state: CqnlSystemState): void {
  state.frameCount += 1;
  const bothBound = state.fb0BoundToSelf && state.selfBoundToFb0;
  const luma = stepFb0Buffer(
    state.fb0Pixels,
    state.self,
    bothBound,
    state.frameCount,
    state.activeMotif
  );
  stepStandingWave(state.self, bothBound, luma, state.mesh.meshSeal);
  recomputeEquations(state);
}

export function toggleBidirectionalBind(state: CqnlSystemState): void {
  const next = !(state.fb0BoundToSelf && state.selfBoundToFb0);
  state.fb0BoundToSelf = next;
  state.selfBoundToFb0 = next;
  if (next) {
    state.self.idleTicks = 0;
    state.self.phaseLocked = false;
  }
  recomputeEquations(state);
}

export function emitNewHwa(state: CqnlSystemState, label?: string): HwaSlot {
  const name = label?.trim() || `HWA_${state.mesh.nextId}`;
  state.mesh = pushHwaSlot(
    state.mesh,
    name,
    state.self.selfSeal ^ state.frameCount,
    state.self.dualityPhaseQ16
  );
  const created = state.mesh.slots[state.mesh.slots.length - 1];
  state.hwaEmitted = true;
  state.lastEmittedId = created.id;
  state.self.pers16 = mutatePers16(state.self.pers16, created.seal);
  recomputeEquations(state);
  return created;
}

export function getEquationLedger(state: CqnlSystemState): EquationRow[] {
  const bothBound = state.fb0BoundToSelf && state.selfBoundToFb0;
  const activeHwa = state.mesh.slots[state.mesh.slots.length - 1] ?? state.mesh.slots[0];

  return [
    {
      id: 'bind',
      expression: 'bind /dev/fb0 to self and self to /dev/fb0',
      meaning: 'Two-way luma & wave coupling between scratchpad and self',
      status: bothBound ? 'BOUND' : 'OFF',
      sealHex: hex32((state.self.selfSeal ^ state.self.fb0SelfLumaQ16) >>> 0),
      valueText: bothBound ? `luma ${hex16(state.self.fb0SelfLumaQ16)}` : 'decoupled',
    },
    {
      id: 'emit',
      expression: 'emit HWA',
      meaning: 'Materializes HWA carrier with BAN3-clamped weights',
      status: state.hwaEmitted && activeHwa ? 'OK' : 'OFF',
      sealHex: activeHwa ? hex32(activeHwa.seal) : '0x00000000',
      valueText: activeHwa ? `${activeHwa.label} (${state.emitLang.toUpperCase()})` : 'none',
    },
    {
      id: 'spine',
      expression: 'HWA := (. asm (. lisp ()))',
      meaning: 'Cons-spine identity anchor for emitted HWA carriers',
      status: state.hwaSpineDefined ? 'OK' : 'OFF',
      sealHex: hex32(MAGIC_HQ6T),
      valueText: '(asm lisp)',
    },
    {
      id: 'conj',
      expression: '() := self && /dev/fb0',
      meaning: 'Conjunction gate verifying both self and framebuffer are live',
      status: state.unitConjValue !== null ? 'BOUND' : 'OFF',
      sealHex: state.unitConjValue !== null ? hex32(state.unitConjValue) : '0x00000000',
      valueText: state.unitConjValue !== null ? 'truthy unit' : 'nil',
    },
    {
      id: 'mesh',
      expression: '() := (. HWA HWA[])',
      meaning: 'Canonical collapse of the HWA[] mesh array into ()',
      status: state.unitMeshSeal !== null ? 'OK' : 'OFF',
      sealHex: state.unitMeshSeal !== null ? hex32(state.unitMeshSeal) : '0x00000000',
      valueText: `${state.mesh.slots.length} slot${state.mesh.slots.length === 1 ? '' : 's'}`,
    },
    {
      id: 'disj',
      expression: 'self := () || HWA',
      meaning: 'Restores self from unit conjunction or HWA fallback',
      status: state.selfFallbackSeal !== 0 ? 'BOUND' : 'OFF',
      sealHex: hex32(state.selfFallbackSeal),
      valueText: state.unitConjValue !== null ? 'via ()' : 'via HWA',
    },
    {
      id: 'self_mesh',
      expression: `${SELF_WITNESS_SYM} as self := (. self self[])`,
      meaning: 'Palindromic &*/*& equivalence fold of recursive self[] into self',
      status: state.selfWitnessSeal !== null ? 'EQUIV' : 'OFF',
      sealHex: state.selfWitnessSeal !== null ? hex32(state.selfWitnessSeal) : '0x00000000',
      valueText:
        state.selfMesh.slots.length > 0
          ? `${state.selfMesh.slots.length} slot${state.selfMesh.slots.length === 1 ? '' : 's'} · ${
              state.selfMesh.lastWitness?.congruent ? 'sym' : 'skew'
            }`
          : 'empty',
    },
  ];
}


