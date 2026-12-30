/**
 * Pure-logic 256-slot `self[]` container & 5D/4D/3D/2D/1D HWA manifold.
 *
 * Ported directly from the attached `covalent_cqnl_engine` (engine.0.0) core:
 *   - MAX_CONTAINER_CAPACITY = 256  (qcnl_continuum_transpile.h: QCNL_CONT_MAX_NODES)
 *   - Q16.16 fixed point, BAN3 = 0x00007000, BAM16 angles
 *   - 5D: cqnl_five_orders_q16 (Φ⁰..Φ⁴) + ebbe_penrose_order (COS5/SIN5/W, φ)
 *   - 4D: qcnl_4d_proj (x, y, z, w hyperspherical/Cartesian)
 *   - 3D: qcnl_quaternary (30-bit 3D Morton Z-order)
 *   - 2D: qcnl_quaternary (32-bit 2D Morton Z-order)
 *   - 1D: cqnl_layer_n + cqnl_invariant_2nn over {0, 1, e, π, e+π, 2π} + (0|1|U) Kleene atomics
 *   - 0-malloc-style deterministic fill from user query `()`
 */

import { ban3, fnv1a32, hex16, hex32, GOLDEN, MAGIC_HQ6T, BAN3_WITNESS } from './cqnl';
import type { EmitTargetLang } from './cqnl';

export const MAX_CONTAINER_CAPACITY = 256; // QCNL_CONT_MAX_NODES

export const Q16_ONE = 0x00010000;
export const Q16_BAN3 = 0x00007000;
export const Q16_PHI = 106039; // 0x00019E37
export const Q16_PHI_INV = 40503; // 0x00009E37
export const Q16_E = 0x0002b7e1;
export const Q16_PI = 0x0003243f;
export const Q16_E_PLUS_PI = 0x0005dc20;
export const Q16_TWO_PI = 0x0006487e;
export const Q16_GOLDEN_BAM = 0x61c8;

export const LAYER_N_KEYS = [0, Q16_ONE, Q16_E, Q16_PI, Q16_E_PLUS_PI, Q16_TWO_PI] as const;
export const LAYER_N_LABELS = ['0', '1', 'e', 'π', 'e+π', '2π'] as const;

// Penrose 5-fold projection basis (from ebbe_penrose_order.ts)
export const COS5 = [65536, 20251, -53036, -53036, 20251] as const;
export const SIN5 = [0, 60784, 37536, -37536, -60784] as const;
export const PENROSE_W = [Q16_ONE, Q16_PHI_INV, 25019, 15468, 9566] as const;

export type ManifoldDim = '5d' | '4d' | '3d' | '2d' | '1d';
export type KleeneAtom = 0 | 1 | 2; // 0 = ZERO, 1 = ONE, 2 = UNBOUND (U)

export function q16Mul(a: number, b: number): number {
  return Math.trunc((a * b) / 65536) | 0;
}

export function q16AddSat(a: number, b: number): number {
  const s = a + b;
  if (s > 0x7fffffff) return 0x7fffffff;
  if (s < -0x80000000) return -0x80000000;
  return s | 0;
}

// ---------------------------------------------------------------------------
// Morton Z-order 2D & 3D (from qcnl_quaternary.h)
// ---------------------------------------------------------------------------
function part1by1(n: number): number {
  let x = n & 0xffff;
  x = (x | (x << 8)) & 0x00ff00ff;
  x = (x | (x << 4)) & 0x0f0f0f0f;
  x = (x | (x << 2)) & 0x33333333;
  x = (x | (x << 1)) & 0x55555555;
  return x >>> 0;
}

function compact1by1(n: number): number {
  let x = n & 0x55555555;
  x = (x | (x >>> 1)) & 0x33333333;
  x = (x | (x >>> 2)) & 0x0f0f0f0f;
  x = (x | (x >>> 4)) & 0x00ff00ff;
  x = (x | (x >>> 8)) & 0x0000ffff;
  return x >>> 0;
}

export function mortonEncode2d(x: number, y: number): number {
  return (part1by1(x) | (part1by1(y) << 1)) >>> 0;
}

export function mortonDecode2d(code: number): { x: number; y: number } {
  return { x: compact1by1(code), y: compact1by1(code >>> 1) };
}

function part1by2(n: number): number {
  let x = n & 0x3ff;
  x = (x | (x << 16)) & 0xff0000ff;
  x = (x | (x << 8)) & 0x0f00f00f;
  x = (x | (x << 4)) & 0xc30c30c3;
  x = (x | (x << 2)) & 0x49249249;
  return x >>> 0;
}

function compact1by2(n: number): number {
  let x = n & 0x49249249;
  x = (x | (x >>> 2)) & 0xc30c30c3;
  x = (x | (x >>> 4)) & 0x0f00f00f;
  x = (x | (x >>> 8)) & 0xff0000ff;
  x = (x | (x >>> 16)) & 0x000003ff;
  return x >>> 0;
}

export function mortonEncode3d(x: number, y: number, z: number): number {
  return (part1by2(x) | (part1by2(y) << 1) | (part1by2(z) << 2)) >>> 0;
}

export function mortonDecode3d(code: number): { x: number; y: number; z: number } {
  return {
    x: compact1by2(code),
    y: compact1by2(code >>> 1),
    z: compact1by2(code >>> 2),
  };
}

// ---------------------------------------------------------------------------
// 1D 2-NN Continuum Blend (from cqnl_invariant_2nn.h)
// ---------------------------------------------------------------------------
export interface TwoNnResult {
  hQ16: number;
  tQ16: number;
  i0: number;
  i1: number;
  weightsQ16: number[];
  snapIndex: number;
}

export function evaluateInvariant2nn(
  keysQ16: readonly number[],
  valuesQ16: readonly number[],
  queryQ16: number,
  epsQ16 = 0x100
): TwoNnResult {
  const n = keysQ16.length;
  const weightsQ16 = new Array<number>(n).fill(0);
  if (n === 0) {
    return { hQ16: 0, tQ16: 0, i0: 0, i1: 0, weightsQ16, snapIndex: -1 };
  }

  for (let i = 0; i < n; i += 1) {
    if (Math.abs(queryQ16 - keysQ16[i]) < epsQ16) {
      weightsQ16[i] = Q16_ONE;
      return {
        hQ16: ban3(valuesQ16[i]),
        tQ16: 0,
        i0: i,
        i1: i,
        weightsQ16,
        snapIndex: i,
      };
    }
  }

  if (n === 1) {
    weightsQ16[0] = Q16_ONE;
    return { hQ16: ban3(valuesQ16[0]), tQ16: 0, i0: 0, i1: 0, weightsQ16, snapIndex: 0 };
  }

  let i0 = 0;
  let i1 = 1;
  let best0 = Infinity;
  let best1 = Infinity;
  for (let i = 0; i < n; i += 1) {
    const d = Math.abs(queryQ16 - keysQ16[i]);
    if (d < best0) {
      best1 = best0;
      i1 = i0;
      best0 = d;
      i0 = i;
    } else if (d < best1) {
      best1 = d;
      i1 = i;
    }
  }
  if (keysQ16[i0] > keysQ16[i1]) {
    const tmp = i0;
    i0 = i1;
    i1 = tmp;
  }

  const span = Math.max(epsQ16, Math.abs(keysQ16[i1] - keysQ16[i0]));
  const dLeft = Math.abs(queryQ16 - keysQ16[i0]);
  const t = Math.max(0, Math.min(Q16_ONE, Math.trunc((dLeft * Q16_ONE) / span)));
  weightsQ16[i0] = Q16_ONE - t;
  weightsQ16[i1] = t;

  const dv = valuesQ16[i1] - valuesQ16[i0];
  const hQ16 = ban3(valuesQ16[i0] + Math.trunc((dv * t) / Q16_ONE));
  return { hQ16, tQ16: t, i0, i1, weightsQ16, snapIndex: -1 };
}

// ---------------------------------------------------------------------------
// Kleene (0 | 1 | U) atomics (from cqnl_atomic_01u.h)
// ---------------------------------------------------------------------------
export function kleeneAnd(a: KleeneAtom, b: KleeneAtom): KleeneAtom {
  if (a === 0 || b === 0) return 0;
  if (a === 2 || b === 2) return 2;
  return 1;
}

export function kleeneLabel(a: KleeneAtom): '0' | '1' | 'U' {
  return a === 0 ? '0' : a === 1 ? '1' : 'U';
}

// ---------------------------------------------------------------------------
// 5-Order Kinematic Jet (from cqnl_five_orders_q16.c)
// ---------------------------------------------------------------------------
export function stepFiveOrdersJet(phi: [number, number, number, number, number], ref0 = 0): {
  next: [number, number, number, number, number];
  u: number;
} {
  const gain = [0x00018000, 0x000a0000, 0x00140000, 0x001c0000];
  const dt = 0x00000200;
  const e0 = phi[0] - ref0;
  const e1 = phi[1];
  const e2 = phi[2];
  const e3 = phi[3];
  const rawU =
    -q16Mul(gain[0], e0) - q16Mul(gain[1], e1) - q16Mul(gain[2], e2) - q16Mul(gain[3], e3);
  const u = ban3(rawU);
  const next: [number, number, number, number, number] = [phi[0], phi[1], phi[2], phi[3], u];
  for (let k = 3; k >= 0; k -= 1) {
    next[k] = q16AddSat(next[k], q16Mul(next[k + 1], dt));
  }
  return { next, u };
}

// ---------------------------------------------------------------------------
// Self[256] Container Slot & Full Manifold Builder
// ---------------------------------------------------------------------------
export interface SelfContainerSlot {
  index: number; // 0..255
  seal: number;
  // 5D Penrose integer lattice vector + Φ⁰..Φ⁴ kinematic jet
  d5Lattice: [number, number, number, number, number];
  d5Jet: [number, number, number, number, number];
  d5PenroseX: number; // Q16 projected
  d5PenroseY: number; // Q16 projected
  // 4D Cartesian vector (BAN3-bounded normalized floats for fast rendering + Q16)
  d4: { x: number; y: number; z: number; w: number; xQ16: number; yQ16: number; zQ16: number; wQ16: number };
  // 3D lattice + 30-bit Morton code
  d3: { x: number; y: number; z: number; morton: number };
  // 2D plane + 32-bit Morton code
  d2: { x: number; y: number; morton: number };
  // 1D Layer-n continuum value + Kleene (0|1|U) atomic + Q4 digit
  d1: { keyQ16: number; hQ16: number; atom: KleeneAtom; q4: number };
}

export interface SelfContainer {
  query: string;
  querySeed: number;
  capacity: number; // MAX_CONTAINER_CAPACITY = 256
  count: number; // Filled to capacity (256)
  slots: SelfContainerSlot[];
  basisValuesQ16: number[]; // 6 values at {0, 1, e, π, e+π, 2π}
  containerSeal: number;
  forwardSeal: number;
  reverseSeal: number;
  congruent: boolean;
  kleeneFold: KleeneAtom;
  dimSummary: Record<ManifoldDim, { title: string; metric: string; seal: number }>;
  // Sorted indices for true Morton Z-order traversal in 2D/3D
  morton2dOrder: number[];
  morton3dOrder: number[];
}

export function buildSelfContainer(query: string, cycleDepth = 0): SelfContainer {
  const cleanQuery = query.trim() || '()';
  const seedInput = cycleDepth > 0 ? `${cleanQuery}:*->self->*:${cycleDepth}` : cleanQuery;
  const querySeed = fnv1a32(seedInput, MAGIC_HQ6T);
  const basisValuesQ16: number[] = [];

  for (let b = 0; b < LAYER_N_KEYS.length; b += 1) {
    const h = fnv1a32(`${cleanQuery}:${LAYER_N_LABELS[b]}`, querySeed ^ Math.imul(b + 1, GOLDEN));
    basisValuesQ16.push(ban3(((h & 0xffff) - 0x8000) >> 1));
  }

  const slots: SelfContainerSlot[] = new Array(MAX_CONTAINER_CAPACITY);
  let rng = querySeed || 0x0005dc20;
  const nextU32 = () => {
    let x = rng | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    rng = x | 0;
    return x >>> 0;
  };

  let fwdSeal = 0 >>> 0;
  let kleeneAcc: KleeneAtom = 1;

  for (let i = 0; i < MAX_CONTAINER_CAPACITY; i += 1) {
    const r0 = nextU32();
    const r1 = nextU32();
    const seal = (r0 ^ Math.imul(i + 1, GOLDEN) ^ querySeed) >>> 0;
    fwdSeal = (fwdSeal ^ seal ^ Math.imul(i + 1, 0x01010101)) >>> 0;

    // 5D Penrose lattice coordinates in {-2..2} biased by query bytes
    const ch = cleanQuery.charCodeAt(i % cleanQuery.length) & 0xff;
    const d5Lattice: [number, number, number, number, number] = [
      ((r0 + ch) % 5) - 2,
      (((r0 >>> 4) + i) % 5) - 2,
      (((r0 >>> 8) + ch) % 5) - 2,
      (((r0 >>> 12) + i) % 5) - 2,
      (((r0 >>> 16) + ch) % 5) - 2,
    ];

    let px = 0;
    let py = 0;
    for (let k = 0; k < 5; k += 1) {
      px += d5Lattice[k] * COS5[k];
      py += d5Lattice[k] * SIN5[k];
    }

    // 5-order jet seeded deterministically per slot and stepped once under BAN3
    const initPhi: [number, number, number, number, number] = [
      ban3(((r0 & 0xffff) - 0x8000) >> 1),
      ban3((((r0 >>> 8) & 0xffff) - 0x8000) >> 2),
      ban3((((r1 & 0xffff) - 0x8000) >> 2)),
      ban3((((r1 >>> 8) & 0xffff) - 0x8000) >> 3),
      0,
    ];
    const stepped = stepFiveOrdersJet(initPhi, 0);

    // 4D hyperspherical/Cartesian coords (θ, φ, ψ via BAM16 golden progression)
    const theta = ((i * Q16_GOLDEN_BAM + (r0 & 0x3fff)) & 0xffff) / 65536 * Math.PI * 2;
    const phiA = ((i * 0x2492 + (r1 & 0x7fff)) & 0xffff) / 65536 * Math.PI * 2;
    const psi = ((i * 0x1921 + ((r0 >>> 12) & 0x7fff)) & 0xffff) / 65536 * Math.PI * 2;
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    const sp = Math.sin(phiA);
    const cp = Math.cos(phiA);
    const sw = Math.sin(psi);
    const cw = Math.cos(psi);
    const d4x = st * cp * 0.85;
    const d4y = st * sp * 0.85;
    const d4z = ct * cw * 0.85;
    const d4w = ct * sw * 0.85;

    // 3D lattice coords (0..1023 for 30-bit Morton)
    const x3 = (Math.round(((d4x + 1) * 0.5) * 1023)) & 0x3ff;
    const y3 = (Math.round(((d4y + 1) * 0.5) * 1023)) & 0x3ff;
    const z3 = (Math.round(((d4z + 1) * 0.5) * 1023)) & 0x3ff;
    const morton3 = mortonEncode3d(x3, y3, z3);

    // 2D plane coords (16x16 grid offset with jitter, 32-bit Morton)
    const gx = (i & 15) * 4096 + (r0 & 0xfff);
    const gy = ((i >>> 4) & 15) * 4096 + (r1 & 0xfff);
    const morton2 = mortonEncode2d(gx & 0xffff, gy & 0xffff);

    // 1D continuum blend over {0, 1, e, π, e+π, 2π}
    const keyQ16 = Math.round((i / (MAX_CONTAINER_CAPACITY - 1)) * Q16_TWO_PI);
    const blend = evaluateInvariant2nn(LAYER_N_KEYS, basisValuesQ16, keyQ16);
    const q4 = (seal >>> 30) & 3;
    const rawAtom = (q4 === 3 ? 2 : q4 === 0 ? 0 : 1) as KleeneAtom;
    const atom: KleeneAtom = Math.abs(blend.hQ16) > Q16_BAN3 * 0.82 ? 2 : rawAtom;
    kleeneAcc = i < 16 ? kleeneAnd(kleeneAcc, atom) : kleeneAcc;

    slots[i] = {
      index: i,
      seal,
      d5Lattice,
      d5Jet: stepped.next,
      d5PenroseX: px,
      d5PenroseY: py,
      d4: {
        x: d4x,
        y: d4y,
        z: d4z,
        w: d4w,
        xQ16: ban3(Math.round(d4x * Q16_BAN3)),
        yQ16: ban3(Math.round(d4y * Q16_BAN3)),
        zQ16: ban3(Math.round(d4z * Q16_BAN3)),
        wQ16: ban3(Math.round(d4w * Q16_BAN3)),
      },
      d3: { x: x3, y: y3, z: z3, morton: morton3 },
      d2: { x: gx / 65536, y: gy / 65536, morton: morton2 },
      d1: { keyQ16, hQ16: blend.hQ16, atom, q4 },
    };
  }

  // Reverse fold for palindromic &*==*& congruence verification
  let revSeal = 0 >>> 0;
  for (let i = MAX_CONTAINER_CAPACITY - 1; i >= 0; i -= 1) {
    revSeal = (revSeal ^ slots[i].seal ^ Math.imul(i + 1, 0x01010101)) >>> 0;
  }
  const congruent = fwdSeal === revSeal;
  const containerSeal = fnv1a32(
    `&*==*&:${cleanQuery}`,
    (fwdSeal ^ BAN3_WITNESS ^ Math.imul(MAX_CONTAINER_CAPACITY, GOLDEN)) >>> 0
  );

  const morton2dOrder = slots
    .map((s) => s.index)
    .sort((a, b) => slots[a].d2.morton - slots[b].d2.morton);
  const morton3dOrder = slots
    .map((s) => s.index)
    .sort((a, b) => slots[a].d3.morton - slots[b].d3.morton);

  const dimSummary: Record<ManifoldDim, { title: string; metric: string; seal: number }> = {
    '5d': {
      title: '5D Penrose + Φ⁰..Φ⁴ Jet',
      metric: `φ=${hex32(Q16_PHI)} · 5-fold`,
      seal: fnv1a32('5d', containerSeal),
    },
    '4d': {
      title: '4D BAM Hypersphere',
      metric: `S³ (x,y,z,w) · 16-cell`,
      seal: fnv1a32('4d', containerSeal),
    },
    '3d': {
      title: '3D Morton Z-Order',
      metric: `30-bit Z · 10 bits/axis`,
      seal: fnv1a32('3d', containerSeal),
    },
    '2d': {
      title: '2D Quadtree Plane',
      metric: `32-bit Z · 16×16 grid`,
      seal: fnv1a32('2d', containerSeal),
    },
    '1d': {
      title: '1D 2-NN Continuum',
      metric: `0,1,e,π,e+π,2π · K:${kleeneLabel(kleeneAcc)}`,
      seal: fnv1a32('1d', containerSeal),
    },
  };

  return {
    query: cleanQuery,
    querySeed,
    capacity: MAX_CONTAINER_CAPACITY,
    count: MAX_CONTAINER_CAPACITY,
    slots,
    basisValuesQ16,
    containerSeal,
    forwardSeal: fwdSeal,
    reverseSeal: revSeal,
    congruent,
    kleeneFold: kleeneAcc,
    dimSummary,
    morton2dOrder,
    morton3dOrder,
  };
}

// ---------------------------------------------------------------------------
// Present 5D/4D/3D/2D/1D self[256] as HWA (C++ / TS / Lisp / ASM)
// ---------------------------------------------------------------------------
export function presentSelfAsHwa(
  container: SelfContainer,
  dim: ManifoldDim,
  lang: EmitTargetLang
): string {
  const info = container.dimSummary[dim];
  const sample = container.slots.slice(0, 4);
  const safeName = container.query.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 20) || 'unit';

  if (lang === 'cpp') {
    const sampleRows = sample
      .map((s) => {
        if (dim === '5d') return `    { ${s.d5Lattice.join(', ')} }, // Φ⁰=${s.d5Jet[0]}`;
        if (dim === '4d')
          return `    { ${s.d4.xQ16}, ${s.d4.yQ16}, ${s.d4.zQ16}, ${s.d4.wQ16} },`;
        if (dim === '3d') return `    { ${s.d3.x}, ${s.d3.y}, ${s.d3.z}, ${hex32(s.d3.morton)}u },`;
        if (dim === '2d')
          return `    { ${Math.round(s.d2.x * 65536)}, ${Math.round(s.d2.y * 65536)}, ${hex32(s.d2.morton)}u },`;
        return `    { ${s.d1.keyQ16}, ${s.d1.hQ16}, ${s.d1.atom} },`;
      })
      .join('\n');

    return `// HWA ${dim.toUpperCase()} projection — query () = ${JSON.stringify(container.query)}
// MAX_CONTAINER_CAPACITY = ${container.capacity} (0-malloc static array)
#pragma once
#include <cstdint>

namespace hwa_${dim}_${safeName} {
  constexpr uint32_t CAPACITY      = ${container.capacity}u;
  constexpr uint32_t WITNESS_SEAL  = ${hex32(info.seal)}u;
  constexpr int32_t  BAN3          = ${hex32(Q16_BAN3)};
  constexpr uint32_t MAGIC_HQ6T    = ${hex32(MAGIC_HQ6T)}u;
  constexpr uint8_t  KLEENE_FOLD   = ${container.kleeneFold}u; // ${kleeneLabel(container.kleeneFold)}
  constexpr bool     CONGRUENT     = ${container.congruent ? 'true' : 'false'};

  // First 4 of ${container.count} packed ${dim.toUpperCase()} self[] slots
  constexpr int64_t HEAD_4[][${dim === '5d' ? 5 : dim === '4d' || dim === '3d' ? 4 : 3}] = {
${sampleRows}
  };
}`;
  }

  if (lang === 'ts') {
    const head = sample.map((s) =>
      dim === '5d'
        ? { i: s.index, lattice: s.d5Lattice, phi0: s.d5Jet[0] }
        : dim === '4d'
          ? { i: s.index, x: s.d4.xQ16, y: s.d4.yQ16, z: s.d4.zQ16, w: s.d4.wQ16 }
          : dim === '3d'
            ? { i: s.index, x: s.d3.x, y: s.d3.y, z: s.d3.z, morton: hex32(s.d3.morton) }
            : dim === '2d'
              ? { i: s.index, morton: hex32(s.d2.morton), x: Number(s.d2.x.toFixed(3)), y: Number(s.d2.y.toFixed(3)) }
              : { i: s.index, keyQ16: s.d1.keyQ16, hQ16: s.d1.hQ16, atom: kleeneLabel(s.d1.atom) }
    );
    return `// HWA ${dim.toUpperCase()} projection — query () = ${JSON.stringify(container.query)}
export const HWA_${dim.toUpperCase()}_${safeName.toUpperCase()} = {
  dimension: '${dim}',
  title: ${JSON.stringify(info.title)},
  capacity: ${container.capacity},
  count: ${container.count},
  seal: '${hex32(info.seal)}',
  congruent: ${container.congruent},
  ban3: '${hex16(Q16_BAN3)}',
  kleeneFold: '${kleeneLabel(container.kleeneFold)}',
  head4: ${JSON.stringify(head, null, 2)},
};`;
  }

  if (lang === 'lisp') {
    const s0 = sample[0];
    const headVal =
      dim === '5d'
        ? `(${s0.d5Lattice.join(' ')})`
        : dim === '4d'
          ? `(${s0.d4.xQ16} ${s0.d4.yQ16} ${s0.d4.zQ16} ${s0.d4.wQ16})`
          : dim === '3d'
            ? `(${s0.d3.x} ${s0.d3.y} ${s0.d3.z})`
            : dim === '2d'
              ? `(${s0.d2.morton & 0xffff} ${(s0.d2.morton >>> 16) & 0xffff})`
              : `${s0.d1.hQ16}`;
    return `; HWA ${dim.toUpperCase()} projection — () := ${JSON.stringify(container.query)}
(define CAPACITY ${container.capacity})
(define DIM '${dim})
(define HWA_HEAD '${headVal})
Be HWA := (. asm (. lisp ()))
&*==*& as self := (. self HWA_HEAD)
(emit CAPACITY)
(emit DIM)
(emit self)`;
  }

  return `; HWA ${dim.toUpperCase()} ASM stub — query () = ${container.query}
      LOADI R0, ${container.capacity} ; MAX_CONTAINER_CAPACITY
      LOADI R1, ${container.slots[0].d1.hQ16} ; 1D 2-NN anchor H_q16
      LOADI R2, ${info.seal & 0xffff} ; low 16b of ${dim.toUpperCase()} seal
      PRINT R0
      PRINT R1
      HALT`;
}

// ---------------------------------------------------------------------------
// Recursive wildcard emission cycle: *->self->* / emit * / *:=self / self:=(. self (. * ()))
// ---------------------------------------------------------------------------
export interface WildcardEmissionRecord {
  depth: number;
  starSeal: number;
  selfExpr: string;
}

export interface WildcardCycleState {
  depth: number;
  starToken: string;
  starSeal: number;
  selfExpr: string;
  emitted: WildcardEmissionRecord[];
}

export function createInitialWildcardCycle(container: SelfContainer): WildcardCycleState {
  return {
    depth: 0,
    starToken: `(* ${container.query} *)`,
    starSeal: container.containerSeal,
    selfExpr: 'self',
    emitted: [],
  };
}

export function stepWildcardCycle(
  prev: WildcardCycleState,
  query: string
): { cycle: WildcardCycleState; container: SelfContainer } {
  const nextDepth = prev.depth + 1;
  const container = buildSelfContainer(query, nextDepth);
  // 1. *->self->* relay seal through the freshly folded 256-slot self[]
  const starSeal = fnv1a32(`*->self->*:${nextDepth}`, (prev.starSeal ^ container.containerSeal) >>> 0);
  // 2. emit *
  const starToken = `*#${nextDepth}:${hex16(starSeal & 0xffff)}`;
  // 3. *:=self and 4. self:=(. self (. * ()))
  const selfExpr =
    nextDepth <= 3
      ? `(. self (. ${starToken} ()))`
      : `(. self^${nextDepth} (. ${starToken} ()))`;
  const record: WildcardEmissionRecord = {
    depth: nextDepth,
    starSeal,
    selfExpr,
  };
  const emitted = [record, ...prev.emitted].slice(0, 6);

  return {
    cycle: {
      depth: nextDepth,
      starToken,
      starSeal,
      selfExpr,
      emitted,
    },
    container,
  };
}


