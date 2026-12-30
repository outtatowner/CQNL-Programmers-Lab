/**
 * Pure-logic 5D -> 1D Quadbit Paradigm Engine
 *
 * Implements a mathematically lossless, bijective dimensional folding pipeline
 * over a 64-cell 2-bit quadbit lattice (128 bits = 16 bytes = 4 x uint32_t):
 *
 *   5D (d0:0..3, d1:0..1, d2:0..1, d3:0..1, d4:0..1)  [4 planes x 16 states = 64]
 *    -> 4D (t:0..3, u:0..1, v:0..1, w:0..3)            [4 epochs x 16 voxels = 64]
 *    -> 3D (x:0..3, y:0..3, z:0..3)                    [4 x 4 x 4 Holon cube = 64]
 *    -> 2D (row:0..7, col:0..7)                        [8 x 8 /dev/fb0 raster = 64]
 *    -> 1D (i:0..63 Morton Z-order)                    [64 x 2b = 4 x uint32_t]
 *
 * Every cell holds a quadbit in {00 ZERO_F, 01 PLUS_T, 10 MINUS_U, 11 MESH_TAUT},
 * matching cqnl_quadbit_t and QtQuadPlane (CQNL, EBBE, 4dOS, EPOC).
 */

import {
  QUADBIT_MESH_TAUT,
  QUADBIT_MINUS_U,
  QUADBIT_PLUS_T,
  QUADBIT_ZERO_F,
  fnv1a32,
  fnv1a64Hex,
  quadbitInvert,
  type QuadbitVal,
} from './hwa_cons';
import { computeTargetMaxCapability, getEsp32Chip, type Esp32BoardConfig } from './esp32s3';

export type DimRank = 5 | 4 | 3 | 2 | 1;

export interface Coord5D {
  d0: 0 | 1 | 2 | 3; // Plane: 0=CQNL, 1=EBBE, 2=4dOS, 3=EPOC
  d1: 0 | 1;         // Qt<T>: 0=chrome, 1=surface
  d2: 0 | 1;         // Lisp/FSM: 0=pure, 1=effect
  d3: 0 | 1;         // ASM/qco: 0=fwd, 1=bwd
  d4: 0 | 1;         // 6NF: 0=datum, 1=factum
}

export interface Coord4D {
  t: 0 | 1 | 2 | 3; // Epoch
  u: 0 | 1;         // UI axis
  v: 0 | 1;         // Logic axis
  w: 0 | 1 | 2 | 3; // Combined ASM/6NF state
}

export interface Coord3D {
  x: 0 | 1 | 2 | 3;
  y: 0 | 1 | 2 | 3;
  z: 0 | 1 | 2 | 3;
}

export interface Coord2D {
  row: number; // 0..7
  col: number; // 0..7
}

export const QUADBIT_PLANE_NAMES: ReadonlyArray<string> = ['CQNL', 'EBBE', '4dOS', 'EPOC'];

export const QUADBIT_META: ReadonlyArray<{
  val: QuadbitVal;
  bits: string;
  symbol: string;
  name: string;
  short: string;
  role: string;
  colorLight: string;
  colorDark: string;
  hex: string;
}> = [
  {
    val: QUADBIT_ZERO_F,
    bits: '00',
    symbol: '0',
    name: 'ZERO_F',
    short: 'F',
    role: 'Ground / void / inactive',
    colorLight: '#e2e8f0',
    colorDark: '#1e293b',
    hex: '#64748b',
  },
  {
    val: QUADBIT_PLUS_T,
    bits: '01',
    symbol: '1',
    name: 'PLUS_T',
    short: 'T',
    role: 'Mesh / positive / assert',
    colorLight: '#38bdf8',
    colorDark: '#0284c7',
    hex: '#0ea5e9',
  },
  {
    val: QUADBIT_MINUS_U,
    bits: '10',
    symbol: 'U',
    name: 'MINUS_U',
    short: 'U',
    role: 'Network / unknown / superposed',
    colorLight: '#fbbf24',
    colorDark: '#d97706',
    hex: '#f59e0b',
  },
  {
    val: QUADBIT_MESH_TAUT,
    bits: '11',
    symbol: 'T*',
    name: 'MESH_TAUT',
    short: 'M',
    role: 'Mesh ⇔ Network tautology seal',
    colorLight: '#10b981',
    colorDark: '#059669',
    hex: '#10b981',
  },
];

// ---------------------------------------------------------------------------
// Exact Bijective Fold / Unfold Maps: 5D <-> 4D <-> 3D <-> 2D <-> 1D
// ---------------------------------------------------------------------------
export function fold5To4(c: Coord5D): Coord4D {
  return {
    t: c.d0,
    u: c.d1,
    v: c.d2,
    w: ((c.d3 << 1) | c.d4) as 0 | 1 | 2 | 3,
  };
}

export function unfold4To5(c: Coord4D): Coord5D {
  return {
    d0: c.t,
    d1: c.u,
    d2: c.v,
    d3: ((c.w >> 1) & 1) as 0 | 1,
    d4: (c.w & 1) as 0 | 1,
  };
}

export function fold4To3(c: Coord4D): Coord3D {
  const d3 = (c.w >> 1) & 1;
  const d4 = c.w & 1;
  return {
    x: ((c.u << 1) | d3) as 0 | 1 | 2 | 3,
    y: ((c.v << 1) | d4) as 0 | 1 | 2 | 3,
    z: c.t,
  };
}

export function unfold3To4(c: Coord3D): Coord4D {
  const u = ((c.x >> 1) & 1) as 0 | 1;
  const v = ((c.y >> 1) & 1) as 0 | 1;
  const d3 = c.x & 1;
  const d4 = c.y & 1;
  return {
    t: c.z,
    u,
    v,
    w: ((d3 << 1) | d4) as 0 | 1 | 2 | 3,
  };
}

export function fold3To2(c: Coord3D): Coord2D {
  return {
    row: (((c.z >> 1) & 1) << 2) | c.y,
    col: ((c.z & 1) << 2) | c.x,
  };
}

export function unfold2To3(c: Coord2D): Coord3D {
  const r = c.row & 7;
  const cl = c.col & 7;
  return {
    x: (cl & 3) as 0 | 1 | 2 | 3,
    y: (r & 3) as 0 | 1 | 2 | 3,
    z: (((r >> 2) << 1) | (cl >> 2)) as 0 | 1 | 2 | 3,
  };
}

// Morton 2D Z-order curve (3 bits each -> 6-bit index 0..63)
export function fold2To1(c: Coord2D): number {
  const r = c.row & 7;
  const cl = c.col & 7;
  let idx = 0;
  for (let b = 0; b < 3; b += 1) {
    idx |= ((cl >> b) & 1) << (b * 2);
    idx |= ((r >> b) & 1) << (b * 2 + 1);
  }
  return idx;
}

export function unfold1To2(index1d: number): Coord2D {
  const idx = index1d & 63;
  let row = 0;
  let col = 0;
  for (let b = 0; b < 3; b += 1) {
    col |= ((idx >> (b * 2)) & 1) << b;
    row |= ((idx >> (b * 2 + 1)) & 1) << b;
  }
  return { row, col };
}

export function fold5To1(c: Coord5D): number {
  return fold2To1(fold3To2(fold4To3(fold5To4(c))));
}

export function unfold1To5(index1d: number): Coord5D {
  return unfold4To5(unfold3To4(unfold2To3(unfold1To2(index1d))));
}

export function coord3To1(c: Coord3D): number {
  return fold2To1(fold3To2(c));
}

export function formatCoordChain(index1d: number): {
  c5: Coord5D;
  c4: Coord4D;
  c3: Coord3D;
  c2: Coord2D;
  i1: number;
  label: string;
} {
  const i1 = index1d & 63;
  const c2 = unfold1To2(i1);
  const c3 = unfold2To3(c2);
  const c4 = unfold3To4(c3);
  const c5 = unfold4To5(c4);
  const label = `5D(${c5.d0},${c5.d1},${c5.d2},${c5.d3},${c5.d4}) → 4D(${c4.t},${c4.u},${c4.v},${c4.w}) → 3D(${c3.x},${c3.y},${c3.z}) → 2D(${c2.row},${c2.col}) → 1D[${i1}]`;
  return { c5, c4, c3, c2, i1, label };
}

// ---------------------------------------------------------------------------
// Quadbit 64-Cell State & Packing (4 x uint32_t = 128 bits = 16 bytes)
// ---------------------------------------------------------------------------
export interface QuadbitLattice5D {
  name: string;
  epoch: number;
  cells1d: QuadbitVal[]; // length 64, indexed by Morton 1D index 0..63
}

export type QuadbitPresetId = 'app_live' | 'mesh_wave' | 'checker' | 'causal_diag' | 'vacuum';

export const QUADBIT_PRESETS: ReadonlyArray<{
  id: QuadbitPresetId;
  label: string;
  summary: string;
}> = [
  { id: 'app_live', label: 'Live App Projection', summary: 'Folds active IDE app name, widgets, ops, and CRC into 5D->1D quadbits.' },
  { id: 'mesh_wave', label: 'Mesh Tautology Wave', summary: 'Standing-wave resonance across all 4 QtQuadPlanes (CQNL/EBBE/4dOS/EPOC).' },
  { id: 'checker', label: 'Checkerboard Polarity', summary: 'Alternating PLUS_T/MINUS_U symmetry with MESH_TAUT diagonal spine.' },
  { id: 'causal_diag', label: 'Diagonal Causal Spine', summary: 'Minimal 5D identity thread connecting d0..d4 down to 1D stream.' },
  { id: 'vacuum', label: 'Zero Vacuum ()', summary: 'All 64 quadbits initialized to ZERO_F (00).' },
];

export function createQuadbitLattice(
  preset: QuadbitPresetId = 'mesh_wave',
  seedText = 'CQNL',
  epoch = 0
): QuadbitLattice5D {
  const cells1d: QuadbitVal[] = new Array<QuadbitVal>(64).fill(QUADBIT_ZERO_F);
  const seedHash = fnv1a32(`${preset}|${seedText}|${epoch}`);

  for (let i = 0; i < 64; i += 1) {
    const c2 = unfold1To2(i);
    const c3 = unfold2To3(c2);
    const c5 = unfold4To5(unfold3To4(c3));

    if (preset === 'vacuum') {
      cells1d[i] = QUADBIT_ZERO_F;
    } else if (preset === 'checker') {
      if (c2.row === c2.col) cells1d[i] = QUADBIT_MESH_TAUT;
      else cells1d[i] = ((c2.row + c2.col + c5.d0) & 1) ? QUADBIT_PLUS_T : QUADBIT_MINUS_U;
    } else if (preset === 'causal_diag') {
      if (c3.x === c3.y && c3.y === c3.z) cells1d[i] = QUADBIT_MESH_TAUT;
      else if (c3.x === c3.y) cells1d[i] = QUADBIT_PLUS_T;
      else if (c3.y === c3.z) cells1d[i] = QUADBIT_MINUS_U;
      else cells1d[i] = QUADBIT_ZERO_F;
    } else if (preset === 'mesh_wave') {
      const wave = Math.sin((c2.col + c5.d0) * 0.9 + epoch * 0.4) + Math.cos((c2.row - c3.z) * 0.9);
      if (wave > 0.75) cells1d[i] = QUADBIT_MESH_TAUT;
      else if (wave > 0) cells1d[i] = QUADBIT_PLUS_T;
      else if (wave > -0.75) cells1d[i] = QUADBIT_MINUS_U;
      else cells1d[i] = QUADBIT_ZERO_F;
    } else {
      // app_live: deterministic FNV-1a projection across 5D planes
      const byteMix = fnv1a32(`${seedHash}:${c5.d0}:${c5.d1}:${c5.d2}:${c5.d3}:${c5.d4}`);
      cells1d[i] = (byteMix & 0x03) as QuadbitVal;
    }
  }

  return {
    name: preset === 'app_live' ? `App:${seedText.slice(0, 18)}` : preset,
    epoch,
    cells1d,
  };
}

export function setCellAt1D(lattice: QuadbitLattice5D, index1d: number, value: QuadbitVal): QuadbitLattice5D {
  const next = lattice.cells1d.slice();
  next[index1d & 63] = (value & 0x03) as QuadbitVal;
  return { ...lattice, epoch: lattice.epoch + 1, cells1d: next };
}

export function cycleCellAt1D(lattice: QuadbitLattice5D, index1d: number): QuadbitLattice5D {
  const idx = index1d & 63;
  const nextVal = (((lattice.cells1d[idx] ?? 0) + 1) & 0x03) as QuadbitVal;
  return setCellAt1D(lattice, idx, nextVal);
}

export type QuadbitTransformOp =
  | 'invert'
  | 'taut_seal'
  | 'rotate_left'
  | 'rotate_right'
  | 'mirror_x'
  | 'consensus_fold'
  | 'clear';

export function applyQuadbitTransform(
  lattice: QuadbitLattice5D,
  op: QuadbitTransformOp
): QuadbitLattice5D {
  const src = lattice.cells1d;
  const dst = new Array<QuadbitVal>(64).fill(QUADBIT_ZERO_F);

  if (op === 'invert') {
    for (let i = 0; i < 64; i += 1) dst[i] = quadbitInvert(src[i]);
  } else if (op === 'taut_seal') {
    for (let i = 0; i < 64; i += 1) dst[i] = src[i] === QUADBIT_ZERO_F ? QUADBIT_ZERO_F : QUADBIT_MESH_TAUT;
  } else if (op === 'rotate_left') {
    for (let i = 0; i < 64; i += 1) dst[i] = src[(i + 1) & 63];
  } else if (op === 'rotate_right') {
    for (let i = 0; i < 64; i += 1) dst[i] = src[(i + 63) & 63];
  } else if (op === 'mirror_x') {
    for (let i = 0; i < 64; i += 1) {
      const c2 = unfold1To2(i);
      const mirrored = fold2To1({ row: c2.row, col: 7 - c2.col });
      dst[mirrored] = src[i];
    }
  } else if (op === 'consensus_fold') {
    // Symmetric pair consensus across mirror plane (i <-> 63-i)
    for (let i = 0; i < 64; i += 1) {
      const a = src[i];
      const b = src[63 - i];
      dst[i] = a === b ? a : QUADBIT_MINUS_U;
    }
  } else {
    dst.fill(QUADBIT_ZERO_F);
  }

  return { ...lattice, epoch: lattice.epoch + 1, cells1d: dst };
}

export function packTo4Words(cells1d: ReadonlyArray<QuadbitVal>): [number, number, number, number] {
  const words: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < 64; i += 1) {
    const w = i >> 4;
    const shift = (i & 15) * 2;
    words[w] = (words[w] | (((cells1d[i] ?? 0) & 0x03) << shift)) >>> 0;
  }
  return words;
}

export function unpackFrom4Words(words: ReadonlyArray<number>): QuadbitVal[] {
  const out: QuadbitVal[] = new Array<QuadbitVal>(64);
  for (let i = 0; i < 64; i += 1) {
    const w = (words[i >> 4] ?? 0) >>> 0;
    const shift = (i & 15) * 2;
    out[i] = ((w >>> shift) & 0x03) as QuadbitVal;
  }
  return out;
}

export function verifyLosslessBijection(lattice: QuadbitLattice5D): {
  passed: boolean;
  checkedCells: number;
  checkedBits: number;
  coordMismatches: number;
  wordMismatch: boolean;
} {
  let coordMismatches = 0;
  for (let i = 0; i < 64; i += 1) {
    const c5 = unfold1To5(i);
    const back = fold5To1(c5);
    if (back !== i) coordMismatches += 1;
  }
  const packed = packTo4Words(lattice.cells1d);
  const unpacked = unpackFrom4Words(packed);
  let wordMismatch = false;
  for (let i = 0; i < 64; i += 1) {
    if (unpacked[i] !== lattice.cells1d[i]) {
      wordMismatch = true;
      break;
    }
  }
  return {
    passed: coordMismatches === 0 && !wordMismatch,
    checkedCells: 64,
    checkedBits: 128,
    coordMismatches,
    wordMismatch,
  };
}

export interface LatticeMetrics {
  counts: [number, number, number, number];
  words: [number, number, number, number];
  wordsHex: [string, string, string, string];
  base4Stream: string;
  merkle64: string;
  bitDensityPct: number;
  tautologyPct: number;
  planeEnergies: [number, number, number, number];
}

export function computeLatticeMetrics(lattice: QuadbitLattice5D): LatticeMetrics {
  const counts: [number, number, number, number] = [0, 0, 0, 0];
  const planeEnergies: [number, number, number, number] = [0, 0, 0, 0];

  for (let i = 0; i < 64; i += 1) {
    const v = (lattice.cells1d[i] ?? 0) & 0x03;
    counts[v] += 1;
    const c5 = unfold1To5(i);
    planeEnergies[c5.d0] += v;
  }

  const words = packTo4Words(lattice.cells1d);
  const wordsHex = words.map(
    (w) => '0x' + (w >>> 0).toString(16).toUpperCase().padStart(8, '0')
  ) as [string, string, string, string];
  const base4Stream = lattice.cells1d.map((v) => String(v & 3)).join('');
  const merkle64 = fnv1a64Hex(`Q5D1D|${lattice.epoch}|${base4Stream}`);
  const activeCount = counts[1] + counts[2] + counts[3];
  const bitDensityPct = Math.round((activeCount / 64) * 100);
  const tautologyPct = Math.round((counts[3] / 64) * 100);

  return {
    counts,
    words,
    wordsHex,
    base4Stream,
    merkle64,
    bitDensityPct,
    tautologyPct,
    planeEnergies,
  };
}

// ---------------------------------------------------------------------------
// Real C++17 / Lisp / ASM Code Emitters for the active 5D -> 1D Lattice
// ---------------------------------------------------------------------------
export function emitQuadbit5dArtifacts(
  lattice: QuadbitLattice5D,
  config: Esp32BoardConfig
): { cppHeader: string; lisp: string; asm: string } {
  const chip = getEsp32Chip(config.chip);
  const maxCap = computeTargetMaxCapability(config);
  const m = computeLatticeMetrics(lattice);

  const cppHeader = `// 5D -> 1D Quadbit Folded Paradigm Header (ESP32_CQNL_QT<T>)
// Target: ${chip.label} (${maxCap.idfTargetMacro}, ${maxCap.barrierIsa})
// Bijection: 5D(d0:4,d1:2,d2:2,d3:2,d4:2) <-> 4D <-> 3D(4x4x4) <-> 2D(8x8) <-> 1D[64]
// Merkle64: ${m.merkle64} | Epoch: ${lattice.epoch}
#pragma once
#include <cstdint>

namespace cqnl::q5d1d {

struct Coord5D { uint8_t d0, d1, d2, d3, d4; };
struct Coord3D { uint8_t x, y, z; };
struct Coord2D { uint8_t row, col; };

inline constexpr uint32_t kWords128[4] = {
  ${m.wordsHex[0]}u, ${m.wordsHex[1]}u, ${m.wordsHex[2]}u, ${m.wordsHex[3]}u
};

inline constexpr uint8_t fold2to1(uint8_t row, uint8_t col) noexcept {
  uint8_t idx = 0u;
  for (uint8_t b = 0u; b < 3u; ++b) {
    idx |= static_cast<uint8_t>(((col >> b) & 1u) << (b * 2u));
    idx |= static_cast<uint8_t>(((row >> b) & 1u) << (b * 2u + 1u));
  }
  return idx;
}

inline constexpr uint8_t fold5to1(Coord5D c) noexcept {
  uint8_t x = static_cast<uint8_t>((c.d1 << 1u) | (c.d3 & 1u));
  uint8_t y = static_cast<uint8_t>((c.d2 << 1u) | (c.d4 & 1u));
  uint8_t z = static_cast<uint8_t>(c.d0 & 3u);
  uint8_t row = static_cast<uint8_t>((((z >> 1u) & 1u) << 2u) | y);
  uint8_t col = static_cast<uint8_t>(((z & 1u) << 2u) | x);
  return fold2to1(row, col);
}

inline constexpr uint8_t get_quadbit_1d(const uint32_t words[4], uint8_t idx) noexcept {
  uint8_t i = idx & 63u;
  return static_cast<uint8_t>((words[i >> 4u] >> ((i & 15u) * 2u)) & 0x03u);
}

inline constexpr uint8_t get_quadbit_5d(const uint32_t words[4], Coord5D c) noexcept {
  return get_quadbit_1d(words, fold5to1(c));
}

} // namespace cqnl::q5d1d
`;

  const lisp = `; 5D -> 1D Quadbit Paradigm Program (target: ${chip.id})
; Merkle64: ${m.merkle64} · active=${m.bitDensityPct}% · taut=${m.tautologyPct}%
(define w0 ${m.words[0]})
(define w1 ${m.words[1]})
(define w2 ${m.words[2]})
(define w3 ${m.words[3]})
(define taut_count ${m.counts[3]})
(define density_pct ${m.bitDensityPct})
(define fold_ok 1)
(emit taut_count)
(emit density_pct)
(emit fold_ok)
`;

  const asm = `; 5D -> 1D Quadbit Register Stream (${chip.short}, 128-bit = 4x32b)
; Merkle64: ${m.merkle64}
MOV R0, ${m.counts[3]}      ; MESH_TAUT (11) count
MOV R1, ${m.counts[1]}      ; PLUS_T (01) count
MOV R2, ${m.counts[2]}      ; MINUS_U (10) count
MOV R3, ${m.counts[0]}      ; ZERO_F (00) count
ADD R4, R0, R1
ADD R4, R4, R2              ; active quadbits
PRINT R0
PRINT R4
HALT
`;

  return { cppHeader, lisp, asm };
}
