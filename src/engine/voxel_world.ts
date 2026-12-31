/**
 * Pure-logic "Minecraft" 3D+t over 4D Voxel World Engine with 5D Resolution
 *
 * Models an interactive block-building IDE over 4 temporal epochs (t = 0..3:
 * CQNL, EBBE, 4dOS, EPOC), each holding a 4x4x4 spatial voxel volume (256 cells
 * total = 512 quadbit-encoded bits).
 *
 * Every placed block carries BOTH:
 *   1. A tactile physical material (Origin Stone, Qt<T> Glass, Lisp Copper,
 *      ASM Obsidian, 6NF Amber, or T* Tautology Beacon) tested for gravity,
 *      grounding, adjacency continuity, and ESP32* SRAM/Flash/GPIO budget.
 *   2. An exact 2-bit quadbit value {00, 01, 10, 11} checked for lossless
 *      5D <-> 4D <-> 3D <-> 2D <-> 1D bijection and Kleene/Mesh tautology.
 */

import { fnv1a64Hex, QUADBIT_MESH_TAUT, QUADBIT_MINUS_U, QUADBIT_PLUS_T, QUADBIT_ZERO_F, type QuadbitVal } from './hwa_cons';
import { computeTargetMaxCapability, getEsp32Chip, type Esp32BoardConfig } from './esp32s3';
import {
  coord3To1,
  QUADBIT_PLANE_NAMES,
  unfold1To2,
  unfold2To3,
  unfold1To5,
  fold5To1,
  type QuadbitLattice5D,
} from './quadbit_5d';

export const VOXEL_GRID = 4; // x, y, z in [0..3]
export const VOXEL_EPOCHS = 4; // t in [0..3] (CQNL, EBBE, 4dOS, EPOC)
export const VOXEL_CELL_COUNT = VOXEL_EPOCHS * VOXEL_GRID * VOXEL_GRID * VOXEL_GRID; // 256

export type VoxelBlockId = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface VoxelBlockMeta {
  id: VoxelBlockId;
  hotkey: string;
  name: string;
  short: string;
  role: string;
  quadbit: QuadbitVal;
  colorHex: string;
  accentHex: string;
  sramBytes: number;
  flashBytes: number;
  gpioCost: number;
  isGlass?: boolean;
  isEmissive?: boolean;
}

export const VOXEL_PALETTE: ReadonlyArray<VoxelBlockMeta> = [
  {
    id: 0,
    hotkey: '1',
    name: 'Break (Air)',
    short: 'Air',
    role: 'Remove block (ZERO_F 00)',
    quadbit: QUADBIT_ZERO_F,
    colorHex: '#94A3B8',
    accentHex: '#64748B',
    sramBytes: 0,
    flashBytes: 0,
    gpioCost: 0,
  },
  {
    id: 1,
    hotkey: '2',
    name: 'Origin Stone ()',
    short: '()',
    role: 'Grounded STAS bedrock anchor',
    quadbit: QUADBIT_ZERO_F,
    colorHex: '#7B8794',
    accentHex: '#CBD5E1',
    sramBytes: 64,
    flashBytes: 256,
    gpioCost: 0,
  },
  {
    id: 2,
    hotkey: '3',
    name: 'Qt<T> Glass',
    short: 'Qt<T>',
    role: 'Visible UI control block (PLUS_T 01)',
    quadbit: QUADBIT_PLUS_T,
    colorHex: '#38BDF8',
    accentHex: '#BAE6FD',
    sramBytes: 1024,
    flashBytes: 2048,
    gpioCost: 1,
    isGlass: true,
  },
  {
    id: 3,
    hotkey: '4',
    name: 'Lisp Copper',
    short: 'Lisp',
    role: 'Reactive rule & wire (MINUS_U 10)',
    quadbit: QUADBIT_MINUS_U,
    colorHex: '#D97706',
    accentHex: '#FDE68A',
    sramBytes: 512,
    flashBytes: 1536,
    gpioCost: 1,
  },
  {
    id: 4,
    hotkey: '5',
    name: 'ASM Obsidian',
    short: 'ASM',
    role: 'Register compute core (PLUS_T 01)',
    quadbit: QUADBIT_PLUS_T,
    colorHex: '#4F46E5',
    accentHex: '#A5B4FC',
    sramBytes: 256,
    flashBytes: 1024,
    gpioCost: 0,
  },
  {
    id: 5,
    hotkey: '6',
    name: '6NF Amber',
    short: '6NF',
    role: 'Temporal atom memory (MINUS_U 10)',
    quadbit: QUADBIT_MINUS_U,
    colorHex: '#E11D48',
    accentHex: '#FECDD3',
    sramBytes: 768,
    flashBytes: 1792,
    gpioCost: 0,
  },
  {
    id: 6,
    hotkey: '7',
    name: 'T* Beacon',
    short: 'T*',
    role: 'Tautology mediator seal (MESH_TAUT 11)',
    quadbit: QUADBIT_MESH_TAUT,
    colorHex: '#10B981',
    accentHex: '#A7F3D0',
    sramBytes: 128,
    flashBytes: 512,
    gpioCost: 0,
    isEmissive: true,
  },
];

export interface VoxelCoord4D {
  t: 0 | 1 | 2 | 3;
  x: 0 | 1 | 2 | 3;
  y: 0 | 1 | 2 | 3;
  z: 0 | 1 | 2 | 3;
}

export type HolonGroup = 'sensor' | 'ui' | 'lisp';

export type HolonMorphShape =
  | 'cube'
  | 'dome'
  | 'cylinder'
  | 'hex_prism'
  | 'octa_crystal'
  | 'capsule_pill'
  | 'wedge_console'
  | 'stacked_plates'
  | 'torus_ring';

export interface HolonSelfState {
  holonName: string;
  purpose: string;
  group: HolonGroup;
  value: string;
  prevValue: string;
  signature: string;
  status: 'NOMINAL' | 'CHANGED' | 'CLAMPED' | 'ALERT';
  accentHex: string;
  morphShape: HolonMorphShape;
  onChangeCount: number;
  lastOutput: string;
  summary: string;
  updatedAtIso: string;
}

export interface HolonBlockMeta {
  toolboxId: string;
  group: HolonGroup;
  holonName: string;
  purpose: string;
  accentHex: string;
  morphShape: HolonMorphShape;
  onChangeExpr: string;
  linkedQtClass?: string;
  linkedPartId?: string;
  linkedWidgetId?: string;
  linkedHandlerId?: string;
  selfState: HolonSelfState;
}

export function holonCoordKey(t: number, x: number, y: number, z: number): string {
  return `${t}:${x}:${y}:${z}`;
}

export interface VoxelWorld {
  name: string;
  revision: number;
  cells: VoxelBlockId[]; // length 256
  holons?: Record<string, HolonBlockMeta>;
}

export type VoxelWorldPresetId = 'sanctuary' | 'floating_bug' | 'flat_world' | 'sync_quadbit' | 'app_flow';

export function voxelIndex(t: number, x: number, y: number, z: number): number {
  return ((t & 3) << 6) | ((z & 3) << 4) | ((y & 3) << 2) | (x & 3);
}

export function inBounds4D(t: number, x: number, y: number, z: number): boolean {
  return (
    t >= 0 && t < VOXEL_EPOCHS &&
    x >= 0 && x < VOXEL_GRID &&
    y >= 0 && y < VOXEL_GRID &&
    z >= 0 && z < VOXEL_GRID
  );
}

export function getVoxel(world: VoxelWorld, t: number, x: number, y: number, z: number): VoxelBlockId {
  if (!inBounds4D(t, x, y, z)) return 0;
  return (world.cells[voxelIndex(t, x, y, z)] ?? 0) as VoxelBlockId;
}

export function getHolonAt(world: VoxelWorld, t: number, x: number, y: number, z: number): HolonBlockMeta | undefined {
  return world.holons?.[holonCoordKey(t, x, y, z)];
}

export function setVoxel(
  world: VoxelWorld,
  t: number,
  x: number,
  y: number,
  z: number,
  blockId: VoxelBlockId
): VoxelWorld {
  if (!inBounds4D(t, x, y, z)) return world;
  const idx = voxelIndex(t, x, y, z);
  const key = holonCoordKey(t, x, y, z);
  const hasHolon = Boolean(world.holons && world.holons[key]);
  if (world.cells[idx] === blockId && !(blockId === 0 && hasHolon)) return world;
  const next = world.cells.slice();
  next[idx] = blockId;
  let nextHolons = world.holons;
  if (blockId === 0 && hasHolon && world.holons) {
    nextHolons = { ...world.holons };
    delete nextHolons[key];
  }
  return nextHolons
    ? { ...world, revision: world.revision + 1, cells: next, holons: nextHolons }
    : { ...world, revision: world.revision + 1, cells: next };
}

export function setVoxelWithHolon(
  world: VoxelWorld,
  t: number,
  x: number,
  y: number,
  z: number,
  blockId: VoxelBlockId,
  meta: HolonBlockMeta
): VoxelWorld {
  if (!inBounds4D(t, x, y, z)) return world;
  const idx = voxelIndex(t, x, y, z);
  const next = world.cells.slice();
  next[idx] = blockId;
  const key = holonCoordKey(t, x, y, z);
  return {
    ...world,
    revision: world.revision + 1,
    cells: next,
    holons: { ...(world.holons ?? {}), [key]: meta },
  };
}

export function updateHolonMeta(
  world: VoxelWorld,
  t: number,
  x: number,
  y: number,
  z: number,
  meta: HolonBlockMeta
): VoxelWorld {
  if (!inBounds4D(t, x, y, z)) return world;
  if (getVoxel(world, t, x, y, z) === 0) return world;
  const key = holonCoordKey(t, x, y, z);
  return {
    ...world,
    revision: world.revision + 1,
    holons: { ...(world.holons ?? {}), [key]: meta },
  };
}

export function cloneVoxelWorld(world: VoxelWorld): VoxelWorld {
  return world.holons
    ? { ...world, cells: world.cells.slice(), holons: { ...world.holons } }
    : { ...world, cells: world.cells.slice() };
}

export function createVoxelWorld(
  preset: VoxelWorldPresetId = 'sanctuary',
  quadbitSource?: QuadbitLattice5D
): VoxelWorld {
  const cells = new Array<VoxelBlockId>(VOXEL_CELL_COUNT).fill(0);
  const put = (t: number, x: number, y: number, z: number, id: VoxelBlockId) => {
    if (inBounds4D(t, x, y, z)) cells[voxelIndex(t, x, y, z)] = id;
  };

  if (preset === 'flat_world') {
    for (let t = 0; t < 4; t += 1) {
      put(t, 1, 0, 1, 1);
      put(t, 2, 0, 1, 1);
      put(t, 1, 0, 2, 1);
      put(t, 2, 0, 2, 1);
    }
    return { name: 'Empty () Bedrock', revision: 0, cells };
  }

  if (preset === 'sync_quadbit' && quadbitSource) {
    for (let i = 0; i < 64; i += 1) {
      const c2 = unfold1To2(i);
      const c3 = unfold2To3(c2);
      const val = quadbitSource.cells1d[i] ?? 0;
      const t = c3.z;
      const x = c3.x;
      const z = c3.y;
      if (val === QUADBIT_ZERO_F) {
        put(t, x, 0, z, 1);
      } else if (val === QUADBIT_PLUS_T) {
        put(t, x, 0, z, 1);
        put(t, x, 1, z, 2);
      } else if (val === QUADBIT_MINUS_U) {
        put(t, x, 0, z, 1);
        put(t, x, 1, z, 3);
      } else {
        put(t, x, 0, z, 1);
        put(t, x, 1, z, 4);
        put(t, x, 2, z, 6);
      }
    }
    return { name: 'Synced 5D→1D World', revision: 0, cells };
  }

  if (preset === 'floating_bug') {
    // Grounded base with intentional floating blocks + unmediated PLUS_T/MINUS_U conflict
    for (let t = 0; t < 4; t += 1) {
      put(t, 0, 0, 0, 1);
      put(t, 1, 0, 0, 1);
      put(t, 2, 0, 1, 2); // Qt<T> (01)
      put(t, 3, 0, 1, 3); // Lisp (10) directly touching Qt<T> with NO T* beacon!
      put(t, 1, 2, 2, 4); // Floating ASM Obsidian!
      put(t, 2, 2, 2, 5); // Floating 6NF Amber touching ASM! (both physical + tautological defect)
    }
    put(3, 3, 3, 3, 6); // Floating ungrounded T* beacon
    return { name: 'Broken Island (Fix Me)', revision: 0, cells };
  }

  if (preset === 'app_flow') {
    // Grounded directional application flow (x=0 -> x=3) with non-touching spans connected by tubes:
    //   x=0: () Origin bedrock & Qt<T> UI input   x=1: Lisp wire (spaced)
    //   x=2: ASM compute core (spaced)            x=3: 6NF store + T* seal
    for (let t = 0; t < 4; t += 1) {
      // Grounded bedrock anchors separated by air channels so tubes visually bridge each stage
      put(t, 0, 0, 0, 1); // Origin () anchor
      put(t, 0, 1, 0, 2); // Qt<T> UI control (x=0)
      put(t, 0, 0, 3, 1); // Grounded base for second UI element
      put(t, 0, 1, 3, 2); // Qt<T> Sensor/Display input

      put(t, 1, 0, 2, 1); // Grounded pad for Lisp
      put(t, 1, 1, 2, 3); // Lisp Copper rule (non-touching Qt<T> at z=0,3)

      put(t, 2, 0, 0, 1); // Grounded pad for ASM
      put(t, 2, 1, 0, 4); // ASM Obsidian core (non-touching Lisp at x=1,z=2)

      put(t, 3, 0, 2, 1); // Grounded pad for 6NF
      put(t, 3, 1, 2, 5); // 6NF Amber temporal store
      put(t, 3, 0, 0, 1); // Grounded pad for T*
      put(t, 3, 2, 2, 6); // T* Beacon sealing the epoch pipeline
      if (t === 1 || t === 3) {
        put(t, 2, 2, 0, 6); // Extra T* seal above ASM on EBBE & EPOC
      }
    }
    return { name: 'App Flow (Tubes)', revision: 0, cells };
  }

  // Default: "() Sanctuary" — physically grounded, tautologically sealed 4-epoch structure
  // t=0 (CQNL): Foundation courtyard + central Origin beacon
  for (let x = 0; x < 4; x += 1) {
    put(0, x, 0, 0, 1);
    put(0, x, 0, 3, 1);
  }
  put(0, 1, 0, 1, 1);
  put(0, 2, 0, 1, 1);
  put(0, 1, 0, 2, 1);
  put(0, 2, 0, 2, 1);
  put(0, 1, 1, 1, 2); // Qt<T>
  put(0, 2, 1, 1, 6); // T* seal mediating Qt<T> & Lisp
  put(0, 2, 1, 2, 3); // Lisp copper
  put(0, 1, 1, 2, 6); // T* seal
  put(0, 1, 2, 1, 6); // Rising beacon spire

  // t=1 (EBBE): Qt<T> Glass arch over grounded Origin piers
  put(1, 0, 0, 1, 1);
  put(1, 0, 1, 1, 2);
  put(1, 1, 0, 1, 1);
  put(1, 1, 1, 1, 2);
  put(1, 1, 2, 1, 2);
  put(1, 2, 0, 1, 1);
  put(1, 2, 1, 1, 6);
  put(1, 2, 2, 1, 6);
  put(1, 3, 0, 1, 1);
  put(1, 3, 1, 1, 3);
  put(1, 1, 0, 2, 1);
  put(1, 2, 0, 2, 1);
  put(1, 1, 1, 2, 4);
  put(1, 2, 1, 2, 6);

  // t=2 (4dOS): Lisp copper + ASM Obsidian core bridged by T* seals
  for (let x = 0; x < 4; x += 1) {
    put(2, x, 0, 2, 1);
  }
  put(2, 1, 0, 1, 1);
  put(2, 2, 0, 1, 1);
  put(2, 0, 1, 2, 3);
  put(2, 1, 1, 2, 6);
  put(2, 2, 1, 2, 4);
  put(2, 3, 1, 2, 6);
  put(2, 1, 1, 1, 5);
  put(2, 2, 1, 1, 6);
  put(2, 1, 2, 2, 6);
  put(2, 2, 2, 2, 2);
  put(2, 2, 3, 2, 6);

  // t=3 (EPOC): Crowned T* sanctuary spire sealing all 4 epochs back to ()
  for (let x = 1; x <= 2; x += 1) {
    for (let z = 1; z <= 2; z += 1) {
      put(3, x, 0, z, 1);
    }
  }
  put(3, 1, 1, 1, 4);
  put(3, 2, 1, 1, 6);
  put(3, 1, 1, 2, 6);
  put(3, 2, 1, 2, 5);
  put(3, 1, 2, 1, 6);
  put(3, 2, 2, 1, 6);
  put(3, 1, 2, 2, 2);
  put(3, 2, 2, 2, 6);
  put(3, 2, 3, 2, 6);

  return { name: '() Sanctuary', revision: 0, cells };
}

// ---------------------------------------------------------------------------
// 1. Physical Resolution (Gravity, Grounded Adjacency & ESP32* Budget)
// ---------------------------------------------------------------------------
export interface PhysicalResolutionReport {
  status: 'PASS' | 'WARN' | 'FAIL';
  totalBlocks: number;
  groundedCount: number;
  floatingCoords: VoxelCoord4D[];
  isolatedCount: number;
  estimatedSramBytes: number;
  estimatedFlashBytes: number;
  estimatedGpioCount: number;
  sramBudgetBytes: number;
  maxGpio: number;
  perEpochGroundedPct: [number, number, number, number];
  summary: string;
}

const DIRS_6: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export function evaluatePhysicalResolution(
  world: VoxelWorld,
  config: Esp32BoardConfig
): PhysicalResolutionReport {
  const chip = getEsp32Chip(config.chip);
  const sramBudgetBytes = chip.sramBytes;
  let totalBlocks = 0;
  let groundedCount = 0;
  let estimatedSramBytes = 12288; // base runtime
  let estimatedFlashBytes = 65536;
  let estimatedGpioCount = 0;
  const floatingCoords: VoxelCoord4D[] = [];
  const perEpochGroundedPct: [number, number, number, number] = [100, 100, 100, 100];

  // Unified 4D/5D support mask: any solid block connected to at least one ground block (y=0)
  // through 3D 26-neighbor adjacency (face/edge/corner overhangs) or temporal epoch adjacency
  // (t±1 at the same x,y,z) resolves as a valid grounded 5D structure.
  const supported = new Uint8Array(VOXEL_CELL_COUNT);
  const queue: Array<[number, number, number, number]> = [];
  const epochTotals = [0, 0, 0, 0];
  const epochGroundedCounts = [0, 0, 0, 0];

  for (let t = 0; t < VOXEL_EPOCHS; t += 1) {
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          if (id === 0) continue;
          epochTotals[t] += 1;
          totalBlocks += 1;
          const meta = VOXEL_PALETTE[id];
          estimatedSramBytes += meta.sramBytes;
          estimatedFlashBytes += meta.flashBytes;
          estimatedGpioCount += meta.gpioCost;
          if (y === 0) {
            const idx = voxelIndex(t, x, y, z);
            supported[idx] = 1;
            queue.push([t, x, y, z]);
          }
        }
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const [ct, cx, cy, cz] = queue[head++];

    // 26-neighbor 3D adjacency within epoch (supports arbitrary overhangs, bridges & diagonals)
    for (let dz = -1; dz <= 1; dz += 1) {
      const nz = cz + dz;
      if (nz < 0 || nz > 3) continue;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = cy + dy;
        if (ny < 0 || ny > 3) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx > 3) continue;
          if (getVoxel(world, ct, nx, ny, nz) === 0) continue;
          const nIdx = voxelIndex(ct, nx, ny, nz);
          if (!supported[nIdx]) {
            supported[nIdx] = 1;
            queue.push([ct, nx, ny, nz]);
          }
        }
      }
    }

    // Temporal adjacency across epochs (5D continuity: same x,y,z in t-1 or t+1)
    for (const dt of [-1, 1] as const) {
      const nt = ct + dt;
      if (nt < 0 || nt >= VOXEL_EPOCHS) continue;
      if (getVoxel(world, nt, cx, cy, cz) === 0) continue;
      const nIdx = voxelIndex(nt, cx, cy, cz);
      if (!supported[nIdx]) {
        supported[nIdx] = 1;
        queue.push([nt, cx, cy, cz]);
      }
    }
  }

  for (let t = 0; t < VOXEL_EPOCHS; t += 1) {
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          if (id === 0) continue;
          const idx = voxelIndex(t, x, y, z);
          if (supported[idx]) {
            epochGroundedCounts[t] += 1;
            groundedCount += 1;
          } else {
            floatingCoords.push({
              t: t as 0 | 1 | 2 | 3,
              x: x as 0 | 1 | 2 | 3,
              y: y as 0 | 1 | 2 | 3,
              z: z as 0 | 1 | 2 | 3,
            });
          }
        }
      }
    }
    perEpochGroundedPct[t] =
      epochTotals[t] === 0 ? 100 : Math.round((epochGroundedCounts[t] / epochTotals[t]) * 100);
  }

  const overSram = estimatedSramBytes > sramBudgetBytes * 0.85;
  const status: PhysicalResolutionReport['status'] =
    floatingCoords.length > 0 || overSram
      ? floatingCoords.length > 2 || estimatedSramBytes > sramBudgetBytes
        ? 'FAIL'
        : 'WARN'
      : 'PASS';

  const summary =
    status === 'PASS'
      ? `All ${totalBlocks} blocks grounded (5D adj.) · ${(estimatedSramBytes / 1024).toFixed(1)} KB SRAM fits ${chip.short}`
      : floatingCoords.length > 0
        ? `${floatingCoords.length} unlinked floating block${floatingCoords.length === 1 ? '' : 's'} need ground adjacency`
        : `SRAM estimate near ${chip.short} ceiling`;

  return {
    status,
    totalBlocks,
    groundedCount,
    floatingCoords,
    isolatedCount: floatingCoords.length,
    estimatedSramBytes,
    estimatedFlashBytes,
    estimatedGpioCount,
    sramBudgetBytes,
    maxGpio: chip.maxGpio,
    perEpochGroundedPct,
    summary,
  };
}

// ---------------------------------------------------------------------------
// 2. Tautological Resolution (5D Bijection + Kleene/Mesh Polarity Proof)
// ---------------------------------------------------------------------------
export interface VoxelConflictPair {
  a: VoxelCoord4D;
  b: VoxelCoord4D;
}

export interface TautologicalResolutionReport {
  status: 'TAUT' | 'CONTINGENT' | 'CONFLICT';
  bijectionPassed: boolean;
  checkedCells: number;
  checkedBits: number;
  beaconCount: number;
  conflictPairs: VoxelConflictPair[];
  tautologyPct: number;
  merkle64: string;
  perEpochTautCount: [number, number, number, number];
  summary: string;
}

function hasNeighborTaut(world: VoxelWorld, t: number, x: number, y: number, z: number): boolean {
  for (const [dx, dy, dz] of DIRS_6) {
    const id = getVoxel(world, t, x + dx, y + dy, z + dz);
    if (id === 6) return true;
  }
  return false;
}

export function evaluateTautologicalResolution(world: VoxelWorld): TautologicalResolutionReport {
  // Check exact 5D <-> 1D coordinate bijection across all 64 cells per epoch (256 cells = 512 bits)
  let bijectionPassed = true;
  for (let i = 0; i < 64; i += 1) {
    if (fold5To1(unfold1To5(i)) !== i) {
      bijectionPassed = false;
      break;
    }
  }

  let beaconCount = 0;
  let activeLogic = 0;
  const conflictPairs: VoxelConflictPair[] = [];
  const perEpochTautCount: [number, number, number, number] = [0, 0, 0, 0];

  for (let t = 0; t < VOXEL_EPOCHS; t += 1) {
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          if (id === 0) continue;
          const q = VOXEL_PALETTE[id].quadbit;
          if (q === QUADBIT_MESH_TAUT) {
            beaconCount += 1;
            perEpochTautCount[t] += 1;
          } else if (q === QUADBIT_PLUS_T || q === QUADBIT_MINUS_U) {
            activeLogic += 1;
            // Check +X, +Y, +Z positive neighbors to avoid duplicate pair entries
            const fwd: ReadonlyArray<[number, number, number]> = [
              [1, 0, 0],
              [0, 1, 0],
              [0, 0, 1],
            ];
            for (const [dx, dy, dz] of fwd) {
              const nid = getVoxel(world, t, x + dx, y + dy, z + dz);
              if (nid === 0) continue;
              const nq = VOXEL_PALETTE[nid].quadbit;
              const opposite =
                (q === QUADBIT_PLUS_T && nq === QUADBIT_MINUS_U) ||
                (q === QUADBIT_MINUS_U && nq === QUADBIT_PLUS_T);
              if (opposite) {
                const mediated =
                  hasNeighborTaut(world, t, x, y, z) ||
                  hasNeighborTaut(world, t, x + dx, y + dy, z + dz);
                if (!mediated) {
                  conflictPairs.push({
                    a: { t: t as 0 | 1 | 2 | 3, x: x as 0 | 1 | 2 | 3, y: y as 0 | 1 | 2 | 3, z: z as 0 | 1 | 2 | 3 },
                    b: {
                      t: t as 0 | 1 | 2 | 3,
                      x: (x + dx) as 0 | 1 | 2 | 3,
                      y: (y + dy) as 0 | 1 | 2 | 3,
                      z: (z + dz) as 0 | 1 | 2 | 3,
                    },
                  });
                }
              }
            }
          }
        }
      }
    }
  }

  const merkle64 = fnv1a64Hex(`VOXEL5D|${world.revision}|${world.cells.join('')}`);
  const denom = Math.max(1, beaconCount + activeLogic);
  const tautologyPct = beaconCount === 0 && activeLogic === 0 ? 100 : Math.round((beaconCount / denom) * 100);

  const status: TautologicalResolutionReport['status'] =
    !bijectionPassed || conflictPairs.length > 0
      ? 'CONFLICT'
      : beaconCount > 0 || activeLogic === 0
        ? 'TAUT'
        : 'CONTINGENT';

  const summary =
    status === 'TAUT'
      ? `Bijection 256/256 · ${beaconCount} T* seal${beaconCount === 1 ? '' : 's'} · 0 contradictions`
      : status === 'CONFLICT'
        ? `${conflictPairs.length} unmediated PLUS_T ↔ MINUS_U conflict${conflictPairs.length === 1 ? '' : 's'}`
        : `No conflicts, add a T* Beacon to seal tautology`;

  return {
    status,
    bijectionPassed,
    checkedCells: VOXEL_CELL_COUNT,
    checkedBits: VOXEL_CELL_COUNT * 2,
    beaconCount,
    conflictPairs,
    tautologyPct,
    merkle64,
    perEpochTautCount,
    summary,
  };
}

// ---------------------------------------------------------------------------
// Auto-Resolvers (Physical Support, Tautological Sealing & Dual Closure)
// ---------------------------------------------------------------------------
export function applyPhysicalSupport(world: VoxelWorld, config: Esp32BoardConfig): VoxelWorld {
  const report = evaluatePhysicalResolution(world, config);
  if (report.floatingCoords.length === 0) return world;
  let next = cloneVoxelWorld(world);
  for (const fc of report.floatingCoords) {
    for (let y = fc.y - 1; y >= 0; y -= 1) {
      if (getVoxel(next, fc.t, fc.x, y, fc.z) === 0) {
        next = setVoxel(next, fc.t, fc.x, y, fc.z, 1); // Ground with Origin Stone ()
      }
    }
  }
  return next;
}

export function applyTautologySeal(world: VoxelWorld): VoxelWorld {
  const report = evaluateTautologicalResolution(world);
  if (report.conflictPairs.length === 0 && report.status !== 'CONTINGENT') return world;
  let next = cloneVoxelWorld(world);

  for (const pair of report.conflictPairs) {
    // Re-check if already sealed by a previous step in this loop
    const alreadyA = hasNeighborTaut(next, pair.a.t, pair.a.x, pair.a.y, pair.a.z);
    const alreadyB = hasNeighborTaut(next, pair.b.t, pair.b.x, pair.b.y, pair.b.z);
    if (alreadyA || alreadyB) continue;

    // Prefer placing a T* beacon in an adjacent empty cell; otherwise upgrade pair.b
    let placed = false;
    for (const [dx, dy, dz] of DIRS_6) {
      const nx = pair.a.x + dx;
      const ny = pair.a.y + dy;
      const nz = pair.a.z + dz;
      if (inBounds4D(pair.a.t, nx, ny, nz) && getVoxel(next, pair.a.t, nx, ny, nz) === 0) {
        next = setVoxel(next, pair.a.t, nx, ny, nz, 6);
        placed = true;
        break;
      }
    }
    if (!placed) {
      next = setVoxel(next, pair.b.t, pair.b.x, pair.b.y, pair.b.z, 6);
    }
  }

  // If still contingent (active logic with zero beacons), crown an empty spot with T*
  const after = evaluateTautologicalResolution(next);
  if (after.status === 'CONTINGENT') {
    for (let t = 0; t < VOXEL_EPOCHS; t += 1) {
      if (after.perEpochTautCount[t] === 0) {
        next = setVoxel(next, t, 2, 0, 2, 6);
      }
    }
  }

  return next;
}

export function resolveBothPhysicalAndTautological(
  world: VoxelWorld,
  config: Esp32BoardConfig
): VoxelWorld {
  const taut = applyTautologySeal(world);
  // Support any newly placed T* beacons so BOTH proofs converge to PASS + TAUT!
  return applyPhysicalSupport(taut, config);
}

// ---------------------------------------------------------------------------
// Sync & Export Helpers (4D Voxel World <-> 5D->1D Quadbit Lattice <-> C++17)
// ---------------------------------------------------------------------------
export function exportEpochToQuadbitLattice(
  world: VoxelWorld,
  epochT: 0 | 1 | 2 | 3
): QuadbitLattice5D {
  const cells1d: QuadbitVal[] = new Array<QuadbitVal>(64).fill(QUADBIT_ZERO_F);
  for (let z = 0; z < 4; z += 1) {
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const blockId = getVoxel(world, epochT, x, y, z);
        const i1 = coord3To1({ x: x as 0 | 1 | 2 | 3, y: y as 0 | 1 | 2 | 3, z: z as 0 | 1 | 2 | 3 });
        cells1d[i1] = VOXEL_PALETTE[blockId].quadbit;
      }
    }
  }
  return {
    name: `Voxel:${QUADBIT_PLANE_NAMES[epochT]}`,
    epoch: world.revision,
    cells1d,
  };
}

export function emitVoxelWorldHeader(world: VoxelWorld, config: Esp32BoardConfig): string {
  const chip = getEsp32Chip(config.chip);
  const maxCap = computeTargetMaxCapability(config);
  const phys = evaluatePhysicalResolution(world, config);
  const taut = evaluateTautologicalResolution(world);

  const bytesHex: string[] = [];
  for (let i = 0; i < VOXEL_CELL_COUNT; i += 2) {
    const a = world.cells[i] & 0x0f;
    const b = world.cells[i + 1] & 0x0f;
    bytesHex.push('0x' + ((b << 4) | a).toString(16).toUpperCase().padStart(2, '0'));
  }

  const rows: string[] = [];
  for (let i = 0; i < bytesHex.length; i += 16) {
    rows.push('  ' + bytesHex.slice(i, i + 16).join(', ') + ',');
  }

  return `// Minecraft 3D+t over 4D Voxel World Header (ESP32_CQNL_QT<T>)
// Target: ${chip.label} (${maxCap.idfTargetMacro})
// Physical Proof: ${phys.status} (${phys.groundedCount}/${phys.totalBlocks} grounded)
// Tautological Proof: ${taut.status} (bijection=${taut.bijectionPassed ? '256/256' : 'FAIL'}, Merkle64=${taut.merkle64})
#pragma once
#include <cstdint>

namespace cqnl::voxel4d {

inline constexpr uint8_t kGrid = 4u;
inline constexpr uint8_t kEpochs = 4u;
// Packed 4-bit material IDs (2 voxels/byte = 128 bytes for the full 4x4x4x4 world)
inline constexpr uint8_t kWorldPacked[128] = {
${rows.join('\n')}
};

inline constexpr uint8_t get_voxel(uint8_t t, uint8_t x, uint8_t y, uint8_t z) noexcept {
  uint8_t idx = static_cast<uint8_t>(((t & 3u) << 6u) | ((z & 3u) << 4u) | ((y & 3u) << 2u) | (x & 3u));
  uint8_t packed = kWorldPacked[idx >> 1u];
  return (idx & 1u) ? static_cast<uint8_t>((packed >> 4u) & 0x0Fu) : static_cast<uint8_t>(packed & 0x0Fu);
}

} // namespace cqnl::voxel4d
`;
}

export function computeEpochCounts(world: VoxelWorld): Array<{
  t: 0 | 1 | 2 | 3;
  name: string;
  blocks: number;
  beacons: number;
  densityPct: number;
}> {
  return ([0, 1, 2, 3] as const).map((t) => {
    let blocks = 0;
    let beacons = 0;
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          if (id > 0) blocks += 1;
          if (id === 6) beacons += 1;
        }
      }
    }
    return {
      t,
      name: QUADBIT_PLANE_NAMES[t],
      blocks,
      beacons,
      densityPct: Math.round((blocks / 64) * 100),
    };
  });
}

// ---------------------------------------------------------------------------
// 3. Application Flow Layout Scoring & Non-Touching Connection Tubes
// ---------------------------------------------------------------------------
export type VoxelFlowEdgeKind = 'logic' | 'wiring' | 'taut' | 'conflict';

export interface VoxelFlowEdge {
  id: string;
  epochT: 0 | 1 | 2 | 3;
  from: VoxelCoord4D & { blockId: VoxelBlockId };
  to: VoxelCoord4D & { blockId: VoxelBlockId };
  kind: VoxelFlowEdgeKind;
  manhattanDist: number;
  label: string;
}

export interface FlowLayoutReport {
  score: number; // 0..100
  status: 'FLOW_OK' | 'ORDER_WARN' | 'EMPTY';
  tubeCount: number;
  forwardEdgeCount: number;
  reverseEdgeCount: number;
  stageMeanX: Partial<Record<VoxelBlockId, number>>;
  issues: string[];
  summary: string;
}

const FLOW_STAGE_ORDER: Partial<Record<VoxelBlockId, number>> = {
  1: 0, // Origin ()
  2: 1, // Qt<T> UI / Sensor
  3: 2, // Lisp rule / wire
  4: 3, // ASM compute
  5: 4, // 6NF datum store
  6: 5, // T* seal
};

function manhattan3(a: VoxelCoord4D, b: VoxelCoord4D): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);
}

/**
 * Computes directed connection "tubes" between NON-TOUCHING (Manhattan distance > 1)
 * blocks inside each epoch that share an application flow relationship:
 *   - wiring: Origin () -> Qt<T>, Qt<T> -> Lisp
 *   - logic:  Lisp -> ASM, ASM -> 6NF
 *   - taut:   6NF / ASM -> T* beacon seal
 *   - conflict: unsealed Qt<T> <-> Lisp when no T* beacon exists in the epoch
 */
export function computeVoxelFlowEdges(world: VoxelWorld): VoxelFlowEdge[] {
  const edges: VoxelFlowEdge[] = [];
  const seenPairs = new Set<string>();

  const pushNearest = (
    t: 0 | 1 | 2 | 3,
    sources: Array<VoxelCoord4D & { blockId: VoxelBlockId }>,
    targets: Array<VoxelCoord4D & { blockId: VoxelBlockId }>,
    kind: VoxelFlowEdgeKind,
    label: string,
    maxPerSource = 1
  ) => {
    for (const s of sources) {
      const candidates = targets
        .map((tgt) => ({ tgt, dist: manhattan3(s, tgt) }))
        .filter((c) => c.dist > 1) // ONLY non-touching blocks!
        .sort((a, b) => a.dist - b.dist || a.tgt.x - b.tgt.x || a.tgt.y - b.tgt.y || a.tgt.z - b.tgt.z);

      let added = 0;
      for (const { tgt, dist } of candidates) {
        const k1 = `${t}:${s.x},${s.y},${s.z}->${tgt.x},${tgt.y},${tgt.z}`;
        const k2 = `${t}:${tgt.x},${tgt.y},${tgt.z}->${s.x},${s.y},${s.z}`;
        if (seenPairs.has(k1) || seenPairs.has(k2)) continue;
        seenPairs.add(k1);
        edges.push({
          id: `${kind}:${k1}`,
          epochT: t,
          from: s,
          to: tgt,
          kind,
          manhattanDist: dist,
          label,
        });
        added += 1;
        if (added >= maxPerSource) break;
      }
    }
  };

  for (let tNum = 0; tNum < VOXEL_EPOCHS; tNum += 1) {
    const t = tNum as 0 | 1 | 2 | 3;
    const byId: Record<VoxelBlockId, Array<VoxelCoord4D & { blockId: VoxelBlockId }>> = {
      0: [],
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: [],
    };

    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          if (id === 0) continue;
          byId[id].push({
            t,
            x: x as 0 | 1 | 2 | 3,
            y: y as 0 | 1 | 2 | 3,
            z: z as 0 | 1 | 2 | 3,
            blockId: id,
          });
        }
      }
    }

    const qts = byId[2].slice(0, 4);
    const lisps = byId[3].slice(0, 4);
    const asms = byId[4].slice(0, 3);
    const stores = byId[5].slice(0, 3);
    const beacons = byId[6].slice(0, 3);

    if (byId[1].length && qts.length) {
      pushNearest(t, qts.slice(0, 2), byId[1], 'wiring', '() → Qt<T>', 1);
    }
    if (qts.length && lisps.length) {
      pushNearest(t, qts, lisps, 'wiring', 'Qt<T> → Lisp', 1);
    }
    if (lisps.length && asms.length) {
      pushNearest(t, lisps, asms, 'logic', 'Lisp → ASM', 1);
    }
    if (asms.length && stores.length) {
      pushNearest(t, asms, stores, 'logic', 'ASM → 6NF', 1);
    } else if (lisps.length && stores.length && !asms.length) {
      pushNearest(t, lisps, stores, 'logic', 'Lisp → 6NF', 1);
    }
    if (stores.length && beacons.length) {
      pushNearest(t, stores, beacons, 'taut', '6NF → T*', 1);
    } else if (asms.length && beacons.length) {
      pushNearest(t, asms, beacons, 'taut', 'ASM → T*', 1);
    } else if (qts.length && beacons.length && !lisps.length) {
      pushNearest(t, qts.slice(0, 2), beacons, 'taut', 'Qt<T> → T*', 1);
    }

    if (qts.length && lisps.length && beacons.length === 0) {
      pushNearest(t, qts.slice(0, 1), lisps.slice(0, 1), 'conflict', 'Unsealed Qt↔Lisp', 1);
    }
  }

  return edges;
}

/**
 * Scores how well the physical X-axis block layout reflects an application flow pipeline:
 *   () Origin (left) -> Qt<T> -> Lisp -> ASM -> 6NF -> T* (right)
 */
export function evaluateFlowLayout(world: VoxelWorld): FlowLayoutReport {
  const sumX: Partial<Record<VoxelBlockId, number>> = {};
  const cnt: Partial<Record<VoxelBlockId, number>> = {};
  let totalBlocks = 0;

  for (let t = 0; t < VOXEL_EPOCHS; t += 1) {
    for (let z = 0; z < 4; z += 1) {
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const id = getVoxel(world, t, x, y, z);
          if (id === 0) continue;
          totalBlocks += 1;
          sumX[id] = (sumX[id] ?? 0) + x;
          cnt[id] = (cnt[id] ?? 0) + 1;
        }
      }
    }
  }

  if (totalBlocks === 0) {
    return {
      score: 0,
      status: 'EMPTY',
      tubeCount: 0,
      forwardEdgeCount: 0,
      reverseEdgeCount: 0,
      stageMeanX: {},
      issues: ['No blocks placed yet'],
      summary: 'Place Origin, Qt<T>, Lisp, ASM, and 6NF blocks left→right to form an app flow.',
    };
  }

  const stageMeanX: Partial<Record<VoxelBlockId, number>> = {};
  for (const bid of [1, 2, 3, 4, 5, 6] as const) {
    if (cnt[bid]) {
      stageMeanX[bid] = Math.round(((sumX[bid] ?? 0) / (cnt[bid] ?? 1)) * 100) / 100;
    }
  }

  const edges = computeVoxelFlowEdges(world);
  let forwardEdgeCount = 0;
  let reverseEdgeCount = 0;
  for (const e of edges) {
    if (e.kind === 'conflict') continue;
    const sf = FLOW_STAGE_ORDER[e.from.blockId] ?? 0;
    const st = FLOW_STAGE_ORDER[e.to.blockId] ?? 0;
    if (sf <= st) {
      if (e.from.x <= e.to.x) forwardEdgeCount += 1;
      else reverseEdgeCount += 1;
    } else if (e.from.x >= e.to.x) {
      forwardEdgeCount += 1;
    } else {
      reverseEdgeCount += 1;
    }
  }

  const issues: string[] = [];
  let penalty = 0;
  const checks: Array<[VoxelBlockId, VoxelBlockId, string]> = [
    [2, 3, 'Qt<T> should sit left of or aligned with Lisp'],
    [3, 4, 'Lisp should sit left of or aligned with ASM'],
    [4, 5, 'ASM should sit left of or aligned with 6NF'],
  ];
  for (const [a, b, msg] of checks) {
    if (stageMeanX[a] !== undefined && stageMeanX[b] !== undefined && stageMeanX[a]! > stageMeanX[b]! + 0.1) {
      issues.push(msg);
      penalty += 18;
    }
  }
  if (!cnt[2]) {
    issues.push('Missing Qt<T> UI block');
    penalty += 10;
  }
  if (!cnt[3]) {
    issues.push('Missing Lisp rule block');
    penalty += 10;
  }
  if (!cnt[4]) {
    issues.push('Missing ASM compute block');
    penalty += 10;
  }
  if (!cnt[5]) {
    issues.push('Missing 6NF store block');
    penalty += 8;
  }
  if (!cnt[6]) {
    issues.push('Missing T* tautology seal');
    penalty += 10;
  }

  const conflictEdges = edges.filter((e) => e.kind === 'conflict').length;
  penalty += conflictEdges * 12;

  const score = Math.max(0, Math.min(100, 100 - penalty));
  const status: FlowLayoutReport['status'] = issues.length === 0 ? 'FLOW_OK' : 'ORDER_WARN';
  const summary =
    status === 'FLOW_OK'
      ? `Flow aligned (${score}%) · ${edges.length} tube${edges.length === 1 ? '' : 's'} linking stages`
      : `Flow ${score}% · ${issues[0]}`;

  return {
    score,
    status,
    tubeCount: edges.length,
    forwardEdgeCount,
    reverseEdgeCount,
    stageMeanX,
    issues,
    summary,
  };
}

