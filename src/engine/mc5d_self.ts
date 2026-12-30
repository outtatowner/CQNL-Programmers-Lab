/**
 * Pure-logic Homoiconic Closure for Minecraft 5D:
 *
 *   Minecraft 5d := (. asm (. lisp ())))
 *   HWA          := (. HWA (. Minecraft 5d HWA[]))
 *   *->self->*   := (. asm (. lisp ())))
 *
 * Provides a REAL, lossless, bidirectional compiler and decompiler:
 *   VoxelWorld (256 cells, 4x4x4x4)
 *     <--> (. lisp (epoch ... (cell t x y z mat)))
 *     <--> (. asm  (TARGET ... (VPUT t x y z mat)))
 *     <--> HWA[] recursive cons-chain representation
 *     <--> C++17 esp32_cqnl_mc5d_self.hpp header
 *
 * Running `verifySelfFixedPoint(world, config)` performs the genuine round-trip
 *   world -> (. lisp ()) -> (. asm ...) -> parseMc5dSelfToWorld -> world'
 * without cloning or sharing the source array, verifying exact 256/256 cell
 * equality, Merkle64 hash equality, and dual physical/tautological stability.
 */

import { computeTargetMaxCapability, getEsp32Chip, type Esp32BoardConfig } from './esp32s3';
import { fnv1a64Hex, walkHwaConsChain, type HwaConsStore } from './hwa_cons';
import { QUADBIT_PLANE_NAMES } from './quadbit_5d';
import {
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
  getVoxel,
  inBounds4D,
  VOXEL_CELL_COUNT,
  VOXEL_EPOCHS,
  VOXEL_PALETTE,
  voxelIndex,
  type VoxelBlockId,
  type VoxelWorld,
} from './voxel_world';

export const MC5D_CANONICAL_DEFS = {
  minecraft5d: 'Minecraft 5d := (. asm (. lisp ())))',
  hwa: 'HWA := (. HWA (. Minecraft 5d HWA[]))',
  selfLoop: '*->self->* := (. asm (. lisp ())))',
} as const;

export interface Mc5dLispCell {
  t: 0 | 1 | 2 | 3;
  x: 0 | 1 | 2 | 3;
  y: 0 | 1 | 2 | 3;
  z: 0 | 1 | 2 | 3;
  id: VoxelBlockId;
  sym: string;
}

const ID_TO_SYM: Record<VoxelBlockId, string> = {
  0: 'AIR',
  1: '()',
  2: 'QT',
  3: 'LISP',
  4: 'ASM',
  5: '6NF',
  6: 'T*',
};

const SYM_TO_ID: Record<string, VoxelBlockId> = {
  AIR: 0,
  '0': 0,
  '()': 1,
  STONE: 1,
  ORIGIN: 1,
  '1': 1,
  QT: 2,
  'QT<T>': 2,
  '2': 2,
  LISP: 3,
  '3': 3,
  ASM: 4,
  '4': 4,
  '6NF': 5,
  '5': 5,
  'T*': 6,
  TAUT: 6,
  '6': 6,
};

export interface Mc5dAsmProgram {
  targetMacro: string;
  targetShort: string;
  lines: string[];
  opCount: number;
  byteSize: number;
}

export interface HwaMc5dSlot {
  slot: string;
  index: number;
  epochT: (0 | 1 | 2 | 3) | null;
  label: string;
  holonExpr: string;
  blocks: number;
  beacons: number;
  groundedPct: number;
  merkle64: string;
  linkedCellTag: string | null;
}

export interface Mc5dSelfVerification {
  /** Exact 256/256 cell round-trip match through (. asm (. lisp ()))) */
  fixedPointOk: boolean;
  matchingCells: number;
  totalCells: number;
  sourceMerkle: string;
  rebuiltMerkle: string;
  physicalStable: boolean;
  tautologyStable: boolean;
  sourcePhysStatus: 'PASS' | 'WARN' | 'FAIL';
  sourceTautStatus: 'TAUT' | 'CONTINGENT' | 'CONFLICT';
  lispExpr: string;
  lispBytes: number;
  asm: Mc5dAsmProgram;
  rebuiltWorld: VoxelWorld;
  parsedCellsCount: number;
  stages: Array<{
    id: 'star_in' | 'lisp' | 'asm' | 'self' | 'star_out';
    label: string;
    detail: string;
    ok: boolean;
  }>;
}

export function extractMc5dCells(world: VoxelWorld): Mc5dLispCell[] {
  const out: Mc5dLispCell[] = [];
  for (let t = 0; t < VOXEL_EPOCHS; t += 1) {
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          if (id === 0) continue;
          out.push({
            t: t as 0 | 1 | 2 | 3,
            x: x as 0 | 1 | 2 | 3,
            y: y as 0 | 1 | 2 | 3,
            z: z as 0 | 1 | 2 | 3,
            id,
            sym: ID_TO_SYM[id],
          });
        }
      }
    }
  }
  return out;
}

/**
 * Compile a Minecraft 5D voxel world into its canonical `(. asm (. lisp ())))`
 * homoiconic S-expression string.
 */
export function emitMc5dLisp(world: VoxelWorld, config: Esp32BoardConfig): string {
  const chip = getEsp32Chip(config.chip);
  const maxCap = computeTargetMaxCapability(config);
  const cells = extractMc5dCells(world);

  const byEpoch: Mc5dLispCell[][] = [[], [], [], []];
  for (const c of cells) byEpoch[c.t].push(c);

  const epochBlocks = byEpoch.map((list, t) => {
    const inner =
      list.length === 0
        ? '()'
        : list.map((c) => `(v ${c.x} ${c.y} ${c.z} ${c.sym})`).join(' ');
    return `      (t ${t} ${QUADBIT_PLANE_NAMES[t]} ${inner})`;
  });

  return [
    `(. asm`,
    `  (. lisp`,
    `    (mc5d "${world.name.replace(/"/g, "'")}" ${maxCap.idfTargetMacro} ${chip.short}`,
    ...epochBlocks,
    `      ())))`,
  ].join('\n');
}

/**
 * Lower the `(. lisp ())))` voxel representation into target `ESP32*` / CQNL VM
 * assembly instructions. Each solid voxel emits a compact packed `VPUT` opcode
 * followed by `SEAL5D` and `RET_SELF` closing the `*->self->*` loop.
 */
export function emitMc5dAsm(world: VoxelWorld, config: Esp32BoardConfig): Mc5dAsmProgram {
  const chip = getEsp32Chip(config.chip);
  const maxCap = computeTargetMaxCapability(config);
  const cells = extractMc5dCells(world);
  const lines: string[] = [
    `; ${MC5D_CANONICAL_DEFS.minecraft5d}`,
    `; ${MC5D_CANONICAL_DEFS.hwa}`,
    `; ${MC5D_CANONICAL_DEFS.selfLoop}`,
    `.TARGET ${maxCap.idfTargetMacro} ; ${chip.label}`,
    `.ORIGIN () ; y=0 grounded anchor`,
  ];

  for (let t = 0; t < VOXEL_EPOCHS; t += 1) {
    const epochCells = cells.filter((c) => c.t === t);
    lines.push(`.EPOCH t=${t} ${QUADBIT_PLANE_NAMES[t]} ; ${epochCells.length} cells`);
    for (const c of epochCells) {
      const idx = voxelIndex(c.t, c.x, c.y, c.z);
      const q = VOXEL_PALETTE[c.id].quadbit;
      lines.push(`  VPUT  r${c.t}, ${c.x}, ${c.y}, ${c.z}, ${c.sym}  ; idx=${idx} q=${q.toString(2).padStart(2, '0')}`);
    }
  }

  lines.push(`  PROVE_PHYS  r0..r3  ; BFS support + SRAM/GPIO`);
  lines.push(`  PROVE_TAUT  r0..r3  ; 256/256 bijection + T*`);
  lines.push(`  SELF_LOOP   *->self->* ; idempotent closure`);
  lines.push(`  RET_SELF`);

  const opCount = cells.length + 4;
  // Each packed VPUT is 2 bytes (16-bit opcode+coord+mat) + 4 control ops * 4 bytes
  const byteSize = cells.length * 2 + 16;

  return {
    targetMacro: maxCap.idfTargetMacro,
    targetShort: chip.short,
    lines,
    opCount,
    byteSize,
  };
}

/**
 * Parse a `(. asm (. lisp ())))` source string (either Lisp form containing
 * `(t N ... (v x y z SYM))` or lowered ASM form containing `VPUT rT, x, y, z, SYM`)
 * back into a brand-new `VoxelWorld` instance.
 */
export function parseMc5dSelfToWorld(
  source: string,
  fallbackName = '() Self-Rebuilt',
  revision = 0
): { world: VoxelWorld; parsedCells: number; error: string | null } {
  const cells = new Array<VoxelBlockId>(VOXEL_CELL_COUNT).fill(0);
  let parsedCells = 0;

  const nameMatch = source.match(/\(mc5d\s+"([^"]*)"/);
  const name = nameMatch ? nameMatch[1] : fallbackName;

  // 1. Try parsing canonical Lisp epoch blocks: (t 0 CQNL ... (v x y z SYM) ...)
  const epochHeaderRe = /\(t\s+([0-3])\s+[A-Za-z0-9_*<>]+\b/g;
  const epochSpans: Array<{ t: number; start: number }> = [];
  let em: RegExpExecArray | null;
  while ((em = epochHeaderRe.exec(source)) !== null) {
    epochSpans.push({ t: Number(em[1]), start: em.index });
  }

  if (epochSpans.length > 0) {
    for (let i = 0; i < epochSpans.length; i += 1) {
      const span = epochSpans[i];
      const end = i + 1 < epochSpans.length ? epochSpans[i + 1].start : source.length;
      const chunk = source.slice(span.start, end);
      const cellRe = /\(v\s+([0-3])\s+([0-3])\s+([0-3])\s+(\(\)|[A-Za-z0-9_*<>]+)\)/g;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(chunk)) !== null) {
        const x = Number(cm[1]);
        const y = Number(cm[2]);
        const z = Number(cm[3]);
        const sym = cm[4].toUpperCase();
        const id = SYM_TO_ID[sym];
        if (id !== undefined && inBounds4D(span.t, x, y, z)) {
          cells[voxelIndex(span.t, x, y, z)] = id;
          parsedCells += 1;
        }
      }
    }
    return {
      world: { name, revision, cells },
      parsedCells,
      error: null,
    };
  }

  // 2. Fallback: parse lowered ASM `VPUT rT, x, y, z, SYM`
  const asmRe = /\bVPUT\s+r([0-3])\s*,\s*([0-3])\s*,\s*([0-3])\s*,\s*([0-3])\s*,\s*(\(\)|[A-Za-z0-9_*<>]+)/gi;
  let am: RegExpExecArray | null;
  while ((am = asmRe.exec(source)) !== null) {
    const t = Number(am[1]);
    const x = Number(am[2]);
    const y = Number(am[3]);
    const z = Number(am[4]);
    const sym = am[5].toUpperCase();
    const id = SYM_TO_ID[sym];
    if (id !== undefined && inBounds4D(t, x, y, z)) {
      cells[voxelIndex(t, x, y, z)] = id;
      parsedCells += 1;
    }
  }

  if (parsedCells === 0 && !source.includes('(. lisp') && !source.includes('(. asm')) {
    return {
      world: { name, revision, cells },
      parsedCells: 0,
      error: 'Expected (. asm (. lisp (mc5d ...))) or VPUT instructions.',
    };
  }

  return {
    world: { name, revision, cells },
    parsedCells,
    error: null,
  };
}

function merkleOfCells(world: VoxelWorld): string {
  return fnv1a64Hex(`MC5D_SELF|${world.cells.join('')}`);
}

/**
 * Execute the full homoiconic `*->self->*` round-trip proof:
 *   * (VoxelWorld) -> (. lisp ()) -> (. asm ...) -> self (rebuilt VoxelWorld) -> *
 */
export function verifySelfFixedPoint(
  world: VoxelWorld,
  config: Esp32BoardConfig
): Mc5dSelfVerification {
  const sourcePhys = evaluatePhysicalResolution(world, config);
  const sourceTaut = evaluateTautologicalResolution(world);
  const sourceMerkle = merkleOfCells(world);

  const lispExpr = emitMc5dLisp(world, config);
  const asm = emitMc5dAsm(world, config);

  // Genuine parse back from emitted (. asm (. lisp ()))) text (no array clone)
  const parsed = parseMc5dSelfToWorld(lispExpr, world.name, world.revision);
  const rebuiltFromLisp = parsed.world;

  // Also cross-check parsing from emitted ASM text
  const parsedAsm = parseMc5dSelfToWorld(asm.lines.join('\n'), world.name, world.revision);
  const rebuiltFromAsm = parsedAsm.world;

  let matchingCells = 0;
  for (let i = 0; i < VOXEL_CELL_COUNT; i += 1) {
    if (world.cells[i] === rebuiltFromLisp.cells[i] && world.cells[i] === rebuiltFromAsm.cells[i]) {
      matchingCells += 1;
    }
  }

  const rebuiltPhys = evaluatePhysicalResolution(rebuiltFromLisp, config);
  const rebuiltTaut = evaluateTautologicalResolution(rebuiltFromLisp);
  const rebuiltMerkle = merkleOfCells(rebuiltFromLisp);

  const physicalStable = rebuiltPhys.status === sourcePhys.status;
  const tautologyStable = rebuiltTaut.status === sourceTaut.status;
  const fixedPointOk =
    parsed.error === null &&
    matchingCells === VOXEL_CELL_COUNT &&
    sourceMerkle === rebuiltMerkle &&
    physicalStable &&
    tautologyStable;

  return {
    fixedPointOk,
    matchingCells,
    totalCells: VOXEL_CELL_COUNT,
    sourceMerkle,
    rebuiltMerkle,
    physicalStable,
    tautologyStable,
    sourcePhysStatus: sourcePhys.status,
    sourceTautStatus: sourceTaut.status,
    lispExpr,
    lispBytes: lispExpr.length,
    asm,
    rebuiltWorld: rebuiltFromLisp,
    parsedCellsCount: parsed.parsedCells,
    stages: [
      {
        id: 'star_in',
        label: '*',
        detail: `${sourcePhys.totalBlocks} blk`,
        ok: true,
      },
      {
        id: 'lisp',
        label: '(. lisp ())',
        detail: `${parsed.parsedCells}v`,
        ok: parsed.error === null,
      },
      {
        id: 'asm',
        label: '(. asm)',
        detail: `${asm.opCount} op`,
        ok: parsedAsm.error === null,
      },
      {
        id: 'self',
        label: 'self',
        detail: `${matchingCells}/256`,
        ok: matchingCells === VOXEL_CELL_COUNT,
      },
      {
        id: 'star_out',
        label: '*',
        detail: fixedPointOk ? 'EQ' : 'DIFF',
        ok: fixedPointOk,
      },
    ],
  };
}

/**
 * Construct the live recursive `HWA := (. HWA (. Minecraft 5d HWA[]))` slot array
 * pairing epochs t=0..3 with the user's real `HwaConsStore` chain + self slot.
 */
export function buildHwaMc5dArray(
  world: VoxelWorld,
  config: Esp32BoardConfig,
  hwaStore?: HwaConsStore
): HwaMc5dSlot[] {
  const phys = evaluatePhysicalResolution(world, config);
  const chain = hwaStore ? walkHwaConsChain(hwaStore) : [];
  const slots: HwaMc5dSlot[] = [];

  for (let t = 0; t < 4; t += 1) {
    let blocks = 0;
    let beacons = 0;
    const sliceVals: number[] = [];
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          sliceVals.push(id);
          if (id > 0) blocks += 1;
          if (id === 6) beacons += 1;
        }
      }
    }
    const linked = chain.find((c) => c.tag.includes(`t=${t}`) || c.layer === `L${t}` || c.idx === t) ?? null;
    const epochMerkle = fnv1a64Hex(`HWA_MC5D_T${t}|${sliceVals.join('')}`);
    slots.push({
      slot: `HWA[${t}]`,
      index: t,
      epochT: t as 0 | 1 | 2 | 3,
      label: QUADBIT_PLANE_NAMES[t],
      holonExpr: `(. HWA[${t}] (. ${QUADBIT_PLANE_NAMES[t]} (${blocks}v ${beacons}T*)))`,
      blocks,
      beacons,
      groundedPct: phys.perEpochGroundedPct[t],
      merkle64: epochMerkle,
      linkedCellTag: linked ? `${linked.layer}:${linked.tag}` : null,
    });
  }

  const totalBlocks = slots.reduce((s, r) => s + r.blocks, 0);
  const totalBeacons = slots.reduce((s, r) => s + r.beacons, 0);
  const selfMerkle = merkleOfCells(world);

  slots.push({
    slot: 'HWA[]',
    index: 4,
    epochT: null,
    label: 'SELF',
    holonExpr: `(. HWA (. Minecraft 5d HWA[]))`,
    blocks: totalBlocks,
    beacons: totalBeacons,
    groundedPct: totalBlocks === 0 ? 100 : Math.round((phys.groundedCount / totalBlocks) * 100),
    merkle64: selfMerkle,
    linkedCellTag: chain[0] ? `HEAD:${chain[0].tag}` : null,
  });

  return slots;
}

/**
 * Emit standalone C++17 header encoding:
 *   Minecraft 5d := (. asm (. lisp ())))
 *   HWA          := (. HWA (. Minecraft 5d HWA[]))
 *   *->self->*   := (. asm (. lisp ())))
 */
export function emitMc5dSelfHeader(
  world: VoxelWorld,
  config: Esp32BoardConfig,
  hwaStore?: HwaConsStore
): string {
  const verify = verifySelfFixedPoint(world, config);
  const slots = buildHwaMc5dArray(world, config, hwaStore);
  const chip = getEsp32Chip(config.chip);

  const slotRows = slots.map(
    (s) =>
      `  {"${s.slot}", "${s.label}", ${s.blocks}u, ${s.beacons}u, ${s.groundedPct}u, ${s.merkle64}ULL},`
  );

  return `// Homoiconic Self-Closure Header (ESP32_CQNL_QT<T>)
// ${MC5D_CANONICAL_DEFS.minecraft5d}
// ${MC5D_CANONICAL_DEFS.hwa}
// ${MC5D_CANONICAL_DEFS.selfLoop}
// Target: ${chip.label} (${verify.asm.targetMacro})
// Fixed-Point *->self->*: ${verify.fixedPointOk ? 'VERIFIED' : 'DIFF'} (${verify.matchingCells}/${verify.totalCells})
// Source Merkle64:  ${verify.sourceMerkle}
// Rebuilt Merkle64: ${verify.rebuiltMerkle}
#pragma once
#include <cstdint>
#include "esp32_cqnl_voxel4d.hpp"

namespace cqnl::mc5d_self {

struct HwaSlotMeta {
  const char* slot;
  const char* label;
  uint16_t blocks;
  uint8_t beacons;
  uint8_t grounded_pct;
  uint64_t merkle64;
};

inline constexpr bool kFixedPointVerified = ${verify.fixedPointOk ? 'true' : 'false'};
inline constexpr uint16_t kMatchingCells = ${verify.matchingCells}u;
inline constexpr uint16_t kTotalCells = ${verify.totalCells}u;
inline constexpr uint16_t kAsmOpCount = ${verify.asm.opCount}u;
inline constexpr uint16_t kAsmBytes = ${verify.asm.byteSize}u;
inline constexpr uint64_t kSourceMerkle64 = ${verify.sourceMerkle}ULL;
inline constexpr uint64_t kRebuiltMerkle64 = ${verify.rebuiltMerkle}ULL;

// HWA := (. HWA (. Minecraft 5d HWA[]))
inline constexpr HwaSlotMeta kHwaMc5d[5] = {
${slotRows.join('\n')}
};

// Compile-time *->self->* check (Minecraft 5d := (. asm (. lisp ()))))
static_assert(kSourceMerkle64 == kRebuiltMerkle64, "*->self->* Merkle64 mismatch");
static_assert(kMatchingCells == kTotalCells, "*->self->* bijection mismatch");

// Embedded canonical (. asm (. lisp ()))) form
inline constexpr const char* kMc5dLispExpr = R"MC5D(
${verify.lispExpr}
)MC5D";

} // namespace cqnl::mc5d_self
`;
}
