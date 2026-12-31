/**
 * Pure-logic Block Selection, Double-Click Drill-In / Seal Resolution &
 * Resizable Inspector Helpers for Studio 5D.
 *
 * Interaction contract:
 *  - SELECT mode: clicking a voxel selects it without creating/modifying blocks.
 *  - Double-click on a block WITH sub-blocks (non-origin children):
 *      resets the Studio 5D floor inside that block and projects its internal 5D space.
 *  - Double-click on a final/sealed block (no non-origin sub-blocks):
 *      opens its full details modal (BlockInternalsModal).
 */

import type { HwaFlowNode } from './hwa_recursive_flow';
import { resolveFlowNodeForVoxel } from './hwa_recursive_flow';
import { setVoxel, type VoxelBlockId, type VoxelWorld } from './voxel_world';

export type StudioInteractionMode = 'select' | 'build';

export interface SelectedBlockCoord {
  t: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  z: number;
  blockId: VoxelBlockId;
}

export type BlockDoubleClickResolution =
  | {
      action: 'drill_in';
      node: HwaFlowNode;
      pathIds: string[];
      subBlockCount: number;
    }
  | {
      action: 'open_modal';
      reason: 'sealed' | 'final';
      node: HwaFlowNode | null;
    };

export const INSPECTOR_MIN_WIDTH = 280;
export const INSPECTOR_MAX_WIDTH = 1200;
export const INSPECTOR_DEFAULT_WIDTH = 380;

export function clampInspectorWidth(requested: number, viewportWidth = 1440): number {
  const maxByViewport = Math.max(INSPECTOR_MIN_WIDTH, Math.floor(viewportWidth * 0.78));
  const upper = Math.min(INSPECTOR_MAX_WIDTH, maxByViewport);
  if (!Number.isFinite(requested)) return INSPECTOR_DEFAULT_WIDTH;
  return Math.round(Math.max(INSPECTOR_MIN_WIDTH, Math.min(upper, requested)));
}

/**
 * Determine whether double-clicking a voxel block should drill the Studio 5D
 * floor inside that block's internal 5D space, or open its full details modal.
 *
 * When already inside a drilled block, passing `activeNode` ensures child
 * voxels map directly to that block's sub-nodes rather than jumping back to root.
 */
export function resolveBlockDoubleClick(input: {
  coord: SelectedBlockCoord;
  flowRoot: HwaFlowNode;
  activeNode?: HwaFlowNode;
  activePathIds?: ReadonlyArray<string>;
  holon?: { linkedWidgetId?: string; linkedHandlerId?: string; group?: string };
  isInternalView?: boolean;
}): BlockDoubleClickResolution {
  const { coord, flowRoot, activeNode, activePathIds, holon, isInternalView } = input;

  // Inside a drilled block, voxels represent the active node's direct children
  if (isInternalView && activeNode) {
    const child = findInternalChildAtCoord(activeNode, coord.t, coord.x, coord.y, coord.z);
    if (child) {
      const subBlocks = child.children.filter((c) => !c.isTerminalOrigin);
      if (!child.isTerminalOrigin && subBlocks.length > 0) {
        const basePath = activePathIds && activePathIds.length > 0 ? activePathIds : [flowRoot.id];
        return {
          action: 'drill_in',
          node: child,
          pathIds: [...basePath, child.id],
          subBlockCount: subBlocks.length,
        };
      }
      return {
        action: 'open_modal',
        reason: child.isTerminalOrigin ? 'sealed' : 'final',
        node: child,
      };
    }
    return { action: 'open_modal', reason: 'final', node: activeNode };
  }

  // Root space: T* seal (6) and () origin bedrock (1) are sealed/final unless
  // they explicitly wrap a non-empty sub-tree — treat T* (6) and () (1) with no
  // direct non-origin match as sealed modal targets.
  if (coord.blockId === 1 || coord.blockId === 6) {
    return {
      action: 'open_modal',
      reason: 'sealed',
      node: null,
    };
  }

  const match = resolveFlowNodeForVoxel(flowRoot, coord, holon);
  if (!match) {
    return {
      action: 'open_modal',
      reason: 'final',
      node: null,
    };
  }

  // Only drill inside if the matched node actually contains sub-blocks beyond
  // the irreducible terminal `()` anchor.
  const subBlockCount = match.node.children.filter((c) => !c.isTerminalOrigin).length;
  if (subBlockCount > 0) {
    return {
      action: 'drill_in',
      node: match.node,
      pathIds: match.pathIds,
      subBlockCount,
    };
  }

  return {
    action: 'open_modal',
    reason: match.node.isTerminalOrigin ? 'sealed' : 'final',
    node: match.node,
  };
}

/** Map a HwaFlowNode kind to the representative voxel block ID inside an internal 5D floor. */
export function flowNodeKindToBlockId(kind: HwaFlowNode['kind']): VoxelBlockId {
  switch (kind) {
    case 'origin':
      return 1;
    case 'qt_widget':
    case 'sensor':
      return 2;
    case 'handler':
      return 3;
    case 'epoch':
      return 4;
    case 'hwa_cell':
      return 5;
    case 'root':
    default:
      return 6;
  }
}

/**
 * Deterministic internal slot mapping for a drilled block's sub-blocks inside
 * the 4×4×4×4 (t,x,y,z) Studio 5D space.
 */
export function getInternalSlotCoord(
  index: number,
  child: HwaFlowNode
): { t: 0 | 1 | 2 | 3; x: number; y: number; z: number } {
  const t: 0 | 1 | 2 | 3 =
    child.epochT !== undefined ? child.epochT : ((index % 4) as 0 | 1 | 2 | 3);
  const localIdx = Math.floor(index / (child.epochT !== undefined ? 1 : 4)) % 16;
  const x = localIdx % 4;
  const z = Math.floor(localIdx / 4) % 4;
  const y = child.isTerminalOrigin ? 0 : Math.min(3, Math.floor(index / 16));
  return { t, x, y, z };
}

/**
 * Build a synthetic 5D VoxelWorld representing the INSIDE of a drilled-in
 * `HwaFlowNode` so the Studio 5D floor resets inside the clicked block and
 * displays its sub-blocks grounded across the 4D/5D epochs.
 */
export function buildInternal5dWorldForNode(
  node: HwaFlowNode,
  revision = 1
): VoxelWorld {
  let world: VoxelWorld = {
    name: `${node.shortLabel} (inner 5D)`,
    revision,
    cells: new Array<VoxelBlockId>(256).fill(0),
    holons: {},
  };

  // Ground anchor at origin of t=0
  world = setVoxel(world, 0, 0, 0, 0, 1);

  const used = new Set<string>(['0:0:0:0']);
  node.children.forEach((child, idx) => {
    const base = getInternalSlotCoord(idx, child);
    let { t, x, y, z } = base;
    // Resolve slot collisions deterministically
    let attempts = 0;
    while (used.has(`${t}:${x}:${y}:${z}`) && attempts < 64) {
      attempts += 1;
      x = (x + 1) % 4;
      if (x === 0) z = (z + 1) % 4;
      if (x === 0 && z === 0) y = (y + 1) % 4;
      if (x === 0 && z === 0 && y === 0) t = ((t + 1) % 4) as 0 | 1 | 2 | 3;
    }
    const key = `${t}:${x}:${y}:${z}`;
    used.add(key);

    const blockId = flowNodeKindToBlockId(child.kind);
    world = setVoxel(world, t, x, y, z, blockId);
  });

  return world;
}

/** Look up which child `HwaFlowNode` occupies a coordinate inside an internal 5D world. */
export function findInternalChildAtCoord(
  node: HwaFlowNode,
  t: 0 | 1 | 2 | 3,
  x: number,
  y: number,
  z: number
): HwaFlowNode | null {
  const used = new Set<string>(['0:0:0:0']);
  for (let idx = 0; idx < node.children.length; idx += 1) {
    const child = node.children[idx];
    const base = getInternalSlotCoord(idx, child);
    let ct = base.t;
    let cx = base.x;
    let cy = base.y;
    let cz = base.z;
    let attempts = 0;
    while (used.has(`${ct}:${cx}:${cy}:${cz}`) && attempts < 64) {
      attempts += 1;
      cx = (cx + 1) % 4;
      if (cx === 0) cz = (cz + 1) % 4;
      if (cx === 0 && cz === 0) cy = (cy + 1) % 4;
      if (cx === 0 && cz === 0 && cy === 0) ct = ((ct + 1) % 4) as 0 | 1 | 2 | 3;
    }
    used.add(`${ct}:${cx}:${cy}:${cz}`);
    if (ct === t && cx === x && cy === y && cz === z) {
      return child;
    }
  }
  return null;
}

export function formatCoordTag(coord: Pick<SelectedBlockCoord, 't' | 'x' | 'y' | 'z'>): string {
  return `t=${coord.t} (${coord.x},${coord.y},${coord.z})`;
}
