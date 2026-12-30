/**
 * Pure-logic Identity & Bijection between IDE and Minecraft 5D:
 *
 *   Minecraft 5d := IDE
 *   IDE          := Minecraft 5d
 *
 * Assigns every single IDE stage/module a unique spatial coordinate (t, x, y, z)
 * and physical voxel material inside the 4x4x4x4 Minecraft 5D world, and projects
 * live IDE state (widgets, handlers, ASM, 6NF atoms, HWA[] cells) into a grounded,
 * tautologically sealed VoxelWorld (PASS + TAUT).
 */

import { getEsp32Chip, type Esp32BoardConfig } from './esp32s3';
import type { GuideIdeTab } from './esp32_guide';
import { QUADBIT_PLANE_NAMES } from './quadbit_5d';
import {
  applyPhysicalSupport,
  applyTautologySeal,
  setVoxel,
  VOXEL_CELL_COUNT,
  voxelIndex,
  type VoxelBlockId,
  type VoxelWorld,
} from './voxel_world';

export const IDE_MC5D_EQUATIONS = {
  forward: 'Minecraft 5d := IDE',
  inverse: 'IDE := Minecraft 5d',
} as const;

export type IdeMc5dTab = GuideIdeTab | 'sketch' | 'guide';

export interface IdeVoxelPortal {
  tab: IdeMc5dTab;
  label: string;
  role: string;
  epochT: 0 | 1 | 2 | 3;
  x: 0 | 1 | 2 | 3;
  y: 0 | 1 | 2 | 3;
  z: 0 | 1 | 2 | 3;
  blockId: VoxelBlockId;
  colorHex: string;
  blockShort: string;
}

/**
 * Exact 18-module spatial bijection inside the 4x4x4x4 voxel world.
 * Every coordinate (t, x, y, z) and every `tab` ID is strictly unique.
 */
export const IDE_VOXEL_PORTALS: ReadonlyArray<IdeVoxelPortal> = [
  // t=0 · CQNL — Origin, Specification & Coordinate Lattice
  { tab: 'quadbit5d', label: '5D→1D', role: 'Quadbit 5D↔1D lattice', epochT: 0, x: 0, y: 1, z: 0, blockId: 2, colorHex: '#38BDF8', blockShort: 'Qt<T>' },
  { tab: 'sketch', label: 'Napkin', role: 'Sketch to firmware', epochT: 0, x: 1, y: 1, z: 0, blockId: 3, colorHex: '#D97706', blockShort: 'Lisp' },
  { tab: 'idea', label: 'Idea', role: 'Intent & templates', epochT: 0, x: 2, y: 1, z: 0, blockId: 6, colorHex: '#10B981', blockShort: 'T*' },
  { tab: 'guide', label: 'Guide', role: 'Curriculum & labs', epochT: 0, x: 3, y: 1, z: 0, blockId: 1, colorHex: '#7B8794', blockShort: '()' },

  // t=1 · EBBE — Surface, UI & 3D+t Narrative
  { tab: 'wysiwyg', label: 'Qt<T>', role: 'WYSIWYG UI surface', epochT: 1, x: 0, y: 1, z: 1, blockId: 2, colorHex: '#38BDF8', blockShort: 'Qt<T>' },
  { tab: 'hwa', label: 'HWA Edit', role: 'Holon editor', epochT: 1, x: 1, y: 1, z: 1, blockId: 6, colorHex: '#10B981', blockShort: 'T*' },
  { tab: 'narrative', label: '3D+t', role: 'Temporal story loop', epochT: 1, x: 2, y: 1, z: 1, blockId: 3, colorHex: '#D97706', blockShort: 'Lisp' },
  { tab: 'tensor', label: '5D 3D', role: 'Tensor manifold view', epochT: 1, x: 3, y: 1, z: 1, blockId: 4, colorHex: '#4F46E5', blockShort: 'ASM' },

  // t=2 · 4dOS — Reactive Logic, Code & Execution VM
  { tab: 'handlers', label: 'FSM', role: 'State transitions', epochT: 2, x: 0, y: 1, z: 2, blockId: 3, colorHex: '#D97706', blockShort: 'Lisp' },
  { tab: 'logic', label: 'Code', role: 'Lisp & ASM source', epochT: 2, x: 1, y: 1, z: 2, blockId: 4, colorHex: '#4F46E5', blockShort: 'ASM' },
  { tab: 'debug', label: 'VM', role: 'Step & register trace', epochT: 2, x: 2, y: 1, z: 2, blockId: 6, colorHex: '#10B981', blockShort: 'T*' },
  { tab: 'trace', label: 'Sim', role: 'ESP32 board simulator', epochT: 2, x: 3, y: 1, z: 2, blockId: 5, colorHex: '#E11D48', blockShort: '6NF' },

  // t=3 · EPOC — Hardware, Memory, Library & Flash Deploy
  { tab: 'kit', label: 'Kit', role: 'Board pinout & parts', epochT: 3, x: 0, y: 1, z: 1, blockId: 1, colorHex: '#7B8794', blockShort: '()' },
  { tab: 'http', label: 'HTTP', role: 'Local server & API', epochT: 3, x: 1, y: 1, z: 1, blockId: 2, colorHex: '#38BDF8', blockShort: 'Qt<T>' },
  { tab: 'datastore', label: '6NF', role: 'Temporal atom store', epochT: 3, x: 2, y: 1, z: 1, blockId: 5, colorHex: '#E11D48', blockShort: '6NF' },
  { tab: 'library', label: 'QT<T> Lib', role: 'ESP32_CQNL_QT<T>', epochT: 3, x: 3, y: 1, z: 1, blockId: 6, colorHex: '#10B981', blockShort: 'T*' },
  { tab: 'package', label: 'ZIP', role: 'Flash bundle export', epochT: 3, x: 2, y: 1, z: 2, blockId: 4, colorHex: '#4F46E5', blockShort: 'ASM' },

  // Crowned self-portal uniting all 4 epochs back into Minecraft 5D
  { tab: 'voxel', label: 'Minecraft 5D', role: 'Unified IDE world root', epochT: 3, x: 2, y: 3, z: 2, blockId: 6, colorHex: '#10B981', blockShort: 'T*' },
];

export interface LiveIdeSnapshot {
  appName: string;
  widgetCount: number;
  handlerCount: number;
  asmLines: number;
  atomCount: number;
  hwaCount: number;
}

export function getPortalByTab(tab: IdeMc5dTab): IdeVoxelPortal {
  return IDE_VOXEL_PORTALS.find((p) => p.tab === tab) ?? IDE_VOXEL_PORTALS[IDE_VOXEL_PORTALS.length - 1];
}

export function getPortalByCoord(t: number, x: number, y: number, z: number): IdeVoxelPortal | null {
  return (
    IDE_VOXEL_PORTALS.find(
      (p) => p.epochT === t && p.x === x && p.y === y && p.z === z
    ) ?? null
  );
}

export function formatPortalCoord(portal: IdeVoxelPortal): string {
  return `t=${portal.epochT} (${QUADBIT_PLANE_NAMES[portal.epochT]}) · (${portal.x},${portal.y},${portal.z})`;
}

/**
 * Group portals cleanly by temporal epoch t=0..3 (excluding the self-root voxel badge when listing targets).
 */
export function getPortalsByEpoch(includeRoot = false): Array<{
  t: 0 | 1 | 2 | 3;
  name: string;
  portals: IdeVoxelPortal[];
}> {
  return ([0, 1, 2, 3] as const).map((t) => ({
    t,
    name: QUADBIT_PLANE_NAMES[t],
    portals: IDE_VOXEL_PORTALS.filter(
      (p) => p.epochT === t && (includeRoot || p.tab !== 'voxel')
    ),
  }));
}

/**
 * Project live IDE workspace metrics into a physical, tautologically sealed
 * 4x4x4x4 Minecraft 5D voxel world (`IDE := Minecraft 5d`).
 */
export function projectIdeStateToWorld(
  snapshot: LiveIdeSnapshot,
  config: Esp32BoardConfig
): VoxelWorld {
  const cells = new Array<VoxelBlockId>(VOXEL_CELL_COUNT).fill(0);
  let world: VoxelWorld = {
    name: `IDE:${snapshot.appName || '()'}`,
    revision: 1,
    cells,
  };

  // Ground every portal column at y=0 with Origin Stone ()
  for (const p of IDE_VOXEL_PORTALS) {
    world = setVoxel(world, p.epochT, p.x, 0, p.z, 1);
    world = setVoxel(world, p.epochT, p.x, p.y, p.z, p.blockId);
  }

  // Scale vertical towers directly from live IDE counts
  const extraWidgets = Math.min(2, snapshot.widgetCount > 0 ? Math.ceil(snapshot.widgetCount / 4) : 0);
  for (let i = 0; i < extraWidgets; i += 1) {
    world = setVoxel(world, 1, 0, 2 + i, 1, 2); // Qt<T> glass
  }

  const extraLogic = Math.min(2, snapshot.handlerCount > 0 ? Math.ceil(snapshot.handlerCount / 3) : snapshot.asmLines > 20 ? 1 : 0);
  for (let i = 0; i < extraLogic; i += 1) {
    world = setVoxel(world, 2, 1, 2 + i, 2, 4); // ASM obsidian
  }

  const extraAtoms = Math.min(2, snapshot.atomCount > 0 ? Math.ceil(snapshot.atomCount / 4) : 0);
  for (let i = 0; i < extraAtoms; i += 1) {
    world = setVoxel(world, 3, 2, 2 + i, 1, 5); // 6NF amber
  }

  // Cap t=3 self spire with T* anchor matching voxel portal
  world = setVoxel(world, 3, 2, 1, 2, 4);
  world = setVoxel(world, 3, 2, 2, 2, 6);
  world = setVoxel(world, 3, 2, 3, 2, 6);

  // Enforce both physical grounding (BFS) and tautological sealing (T* mediation)
  world = applyTautologySeal(world);
  world = applyPhysicalSupport(world, config);
  return world;
}

/**
 * Emit standalone C++17 header documenting the 18-portal bijection
 * `Minecraft 5d := IDE` / `IDE := Minecraft 5d`.
 */
export function emitIdeMc5dManifestHeader(
  snapshot: LiveIdeSnapshot,
  config: Esp32BoardConfig
): string {
  const chip = getEsp32Chip(config.chip);
  const rows = IDE_VOXEL_PORTALS.map((p) => {
    const idx = voxelIndex(p.epochT, p.x, p.y, p.z);
    return `  {"${p.tab}", "${p.label}", ${p.epochT}u, ${p.x}u, ${p.y}u, ${p.z}u, ${p.blockId}u, ${idx}u},`;
  });

  return `// Unified IDE <-> Minecraft 5D Bijection Header (ESP32_CQNL_QT<T>)
// ${IDE_MC5D_EQUATIONS.forward}
// ${IDE_MC5D_EQUATIONS.inverse}
// Target: ${chip.label}
// App: ${snapshot.appName || '()'} (widgets=${snapshot.widgetCount}, handlers=${snapshot.handlerCount}, atoms=${snapshot.atomCount}, hwa=${snapshot.hwaCount})
#pragma once
#include <cstdint>

namespace cqnl::ide_mc5d {

struct IdePortalEntry {
  const char* id;
  const char* label;
  uint8_t t;
  uint8_t x;
  uint8_t y;
  uint8_t z;
  uint8_t block_id;
  uint8_t voxel_idx;
};

inline constexpr uint8_t kPortalCount = ${IDE_VOXEL_PORTALS.length}u;
inline constexpr IdePortalEntry kPortals[${IDE_VOXEL_PORTALS.length}] = {
${rows.join('\n')}
};

} // namespace cqnl::ide_mc5d
`;
}
