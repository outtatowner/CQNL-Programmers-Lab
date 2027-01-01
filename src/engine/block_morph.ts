/**
 * Pure-logic Force Morph & Front-Face Descriptor Engine
 *
 * Converts ANY voxel block (1..6) — plain Origin Stone, Qt<T> Glass, Lisp Copper,
 * ASM Obsidian, 6NF Amber, or T* Beacon — into a bounded 3D holon representation
 * reflecting its real type, linked Qt<T> widget / sensor, and `()` S-expression logic.
 */

import { computeHolonSignature } from './holon_toolbox';
import type { QtLispHandler } from './lisp_handlers';
import {
  buildMorphismGeometrySpec,
  type MorphismGeometrySpec,
  type MorphismSynthInput,
} from './morphism_generator';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  getHolonAt,
  holonCoordKey,
  VOXEL_PALETTE,
  type HolonBlockMeta,
  type HolonGroup,
  type HolonMorphShape,
  type VoxelBlockId,
  type VoxelWorld,
} from './voxel_world';

export type BlockFaceMode = 'auto' | 'code_sexpr' | 'widget_live' | 'sensor_live';

/** Default 3D morphism shape representing each core Studio 5D block type. */
export const DEFAULT_MORPH_SHAPE_BY_BLOCK: Record<Exclude<VoxelBlockId, 0>, HolonMorphShape> = {
  1: 'stacked_plates', // Origin () bedrock slabs
  2: 'wedge_console',  // Qt<T> sloped UI readout / live button console
  3: 'capsule_pill',   // Lisp reactive wire/expression capsule
  4: 'hex_prism',      // ASM register compute core hex prism
  5: 'cylinder',       // 6NF temporal atom cylinder drum
  6: 'octa_crystal',   // T* tautology seal crystal
};

export interface BlockMorphContext {
  appName?: string;
  lispSnippet?: string;
  asmSnippet?: string;
  linkedWidget?: QtCanvasWidget;
  linkedHandler?: QtLispHandler;
  atomSummary?: string;
  shapeOverride?: HolonMorphShape;
  faceMode?: BlockFaceMode;
}

export function resolveBlockFaceMode(
  blockId: VoxelBlockId,
  holon?: HolonBlockMeta,
  linkedWidget?: QtCanvasWidget,
  override?: BlockFaceMode
): Exclude<BlockFaceMode, 'auto'> {
  if (override && override !== 'auto') return override;
  const qtClass = linkedWidget?.qtClass || holon?.linkedQtClass || '';
  if (
    holon?.group === 'sensor' ||
    qtClass.includes('Sensor') ||
    qtClass.includes('Potentiometer')
  ) {
    return 'sensor_live';
  }
  if (blockId === 2 || holon?.group === 'ui' || Boolean(linkedWidget)) {
    return 'widget_live';
  }
  return 'code_sexpr';
}

export function resolveMorphShapeForBlock(
  blockId: VoxelBlockId,
  holon?: HolonBlockMeta,
  linkedWidget?: QtCanvasWidget
): HolonMorphShape {
  if (holon?.morphShape) return holon.morphShape;
  if (linkedWidget) {
    const qc = linkedWidget.qtClass;
    if (qc === 'QPushButton' || qc === 'QToolButton' || qc === 'QHardwareButton') return 'capsule_pill';
    if (qc === 'QDial' || qc === 'QServoGauge' || qc === 'QPotentiometerDial') return 'cylinder';
    if (qc === 'QStatusLed') return 'dome';
    if (qc === 'QSlider' || qc === 'QProgressBar') return 'wedge_console';
    if (qc === 'QLCDNumber' || qc === 'QLineEdit') return 'wedge_console';
  }
  if (blockId >= 1 && blockId <= 6) {
    return DEFAULT_MORPH_SHAPE_BY_BLOCK[blockId as Exclude<VoxelBlockId, 0>];
  }
  return 'cube';
}

/**
 * Generates concise, structured `()` S-expression lines describing a code block
 * for painting onto its 3D front face and large modal preview.
 */
export function buildBlockSexprLines(
  blockId: VoxelBlockId,
  opts: {
    label?: string;
    lispSnippet?: string;
    asmSnippet?: string;
    atomSummary?: string;
    epochT?: number;
    coordTag?: string;
  }
): { headline: string; lines: string[]; footerLeft: string } {
  const meta = VOXEL_PALETTE[blockId] ?? VOXEL_PALETTE[1];
  const cleanLisp = (opts.lispSnippet || '').trim();
  const cleanAsm = (opts.asmSnippet || '').trim();

  if (blockId === 1) {
    return {
      headline: '(. self (. ()) )',
      lines: [
        '(. ()',
        `  (root "${(opts.label || 'Origin').slice(0, 14)}")`,
        `  (t ${opts.epochT ?? 0} :quadbit 00)`,
        '  (seal :fixed-pt))',
      ],
      footerLeft: 'ORIGIN · 00',
    };
  }
  if (blockId === 3) {
    const body = cleanLisp ? cleanLisp.slice(0, 22) : '(emit (+ 1 0))';
    return {
      headline: '(. lisp (expr))',
      lines: [
        '(. lisp',
        `  ${body}`,
        `  (-> asm :reactive)`,
        '  ())',
      ],
      footerLeft: 'LISP · 10',
    };
  }
  if (blockId === 4) {
    const op = cleanAsm ? cleanAsm.slice(0, 22) : 'LOADN R0, 42';
    return {
      headline: '(. asm (ops))',
      lines: [
        '(. asm',
        `  ${op}`,
        '  (reg R0 R1 :q16)',
        '  (halt))',
      ],
      footerLeft: 'ASM · 01',
    };
  }
  if (blockId === 5) {
    const atomLine = opts.atomSummary
      ? opts.atomSummary.slice(0, 22)
      : '(atom id attr val)';
    return {
      headline: '(. 6nf (fact))',
      lines: [
        '(. 6nf',
        `  ${atomLine}`,
        '  (epoch :temporal)',
        '  (zero-null))',
      ],
      footerLeft: '6NF · 10',
    };
  }
  if (blockId === 6) {
    return {
      headline: '(. T* (1 == 1))',
      lines: [
        '(. T*',
        '  (eq * (-> self *))',
        '  (mesh :taut 11)',
        '  (seal :ok))',
      ],
      footerLeft: 'T* · 11',
    };
  }
  return {
    headline: `(. ${meta.short} ())`,
    lines: [
      `(. ${meta.short}`,
      `  "${(opts.label || meta.name).slice(0, 16)}"`,
      `  ${opts.coordTag || ''}`,
      '  ())',
    ].filter(Boolean),
    footerLeft: `${meta.short} · ${meta.quadbit.toString(2).padStart(2, '0')}`,
  };
}

/**
 * Create (or update) a `HolonBlockMeta` that force-morphs ANY voxel block into a
 * bounded 3D representation matching its type, widget/sensor, and `()` logic.
 */
export function createForcedMorphMeta(
  world: VoxelWorld,
  t: 0 | 1 | 2 | 3,
  x: number,
  y: number,
  z: number,
  blockId: VoxelBlockId,
  ctx: BlockMorphContext = {}
): HolonBlockMeta {
  const existing = getHolonAt(world, t, x, y, z);
  const palette = VOXEL_PALETTE[blockId] ?? VOXEL_PALETTE[1];
  const coordTag = `${t}:${x}:${y}:${z}`;
  const morphShape =
    ctx.shapeOverride ??
    existing?.morphShape ??
    resolveMorphShapeForBlock(blockId, existing, ctx.linkedWidget);

  const group: HolonGroup =
    existing?.group ??
    (ctx.linkedWidget?.qtClass?.includes('Sensor') ||
    ctx.linkedWidget?.qtClass?.includes('Potentiometer')
      ? 'sensor'
      : blockId === 2 || ctx.linkedWidget
        ? 'ui'
        : 'lisp');

  const holonName =
    existing?.holonName ||
    ctx.linkedWidget?.label ||
    (blockId === 1
      ? `${ctx.appName || 'Origin'} ()`
      : blockId === 3 && ctx.linkedHandler
        ? ctx.linkedHandler.label
        : palette.name);

  const sexpr = buildBlockSexprLines(blockId, {
    label: holonName,
    lispSnippet: ctx.lispSnippet || existing?.onChangeExpr,
    asmSnippet: ctx.asmSnippet,
    atomSummary: ctx.atomSummary,
    epochT: t,
    coordTag,
  });

  const value =
    existing?.selfState.value ||
    ctx.linkedWidget?.value ||
    (blockId === 6 ? 'T* OK' : blockId === 4 ? (ctx.asmSnippet || 'LOADN').slice(0, 14) : '()');

  const onChangeExpr =
    existing?.onChangeExpr ||
    ctx.linkedWidget?.action ||
    ctx.lispSnippet ||
    (blockId === 6 ? '(emit 1)' : '(emit 0)');

  const purpose =
    existing?.purpose ||
    (ctx.linkedWidget
      ? `${ctx.linkedWidget.qtClass} · ${ctx.linkedWidget.label}`
      : palette.role);

  const accentHex = existing?.accentHex || palette.colorHex;
  const sig = computeHolonSignature(holonName, group, morphShape, value);

  return {
    toolboxId: existing?.toolboxId || `morph_block_${blockId}`,
    group,
    holonName,
    purpose,
    accentHex,
    morphShape,
    onChangeExpr,
    linkedQtClass: existing?.linkedQtClass ?? ctx.linkedWidget?.qtClass,
    linkedPartId: existing?.linkedPartId ?? ctx.linkedWidget?.partId,
    linkedWidgetId: existing?.linkedWidgetId ?? ctx.linkedWidget?.id,
    linkedHandlerId: existing?.linkedHandlerId ?? ctx.linkedHandler?.id,
    selfState: {
      holonName,
      purpose,
      group,
      value,
      prevValue: existing?.selfState.prevValue ?? value,
      signature: sig,
      status: existing?.selfState.status ?? (blockId === 6 ? 'NOMINAL' : 'CHANGED'),
      accentHex,
      morphShape,
      onChangeCount: (existing?.selfState.onChangeCount ?? 0) + 1,
      lastOutput: existing?.selfState.lastOutput || sexpr.headline,
      summary: `${holonName} morphed → ${morphShape} (${palette.short})`,
      updatedAtIso: new Date().toISOString(),
    },
  };
}

/**
 * Remove holon morph metadata from a voxel while keeping its solid block ID intact,
 * resetting it back to a plain architectural voxel cube.
 */
export function clearBlockMorph(
  world: VoxelWorld,
  t: 0 | 1 | 2 | 3,
  x: number,
  y: number,
  z: number
): VoxelWorld {
  const key = holonCoordKey(t, x, y, z);
  if (!world.holons || !world.holons[key]) return world;
  const nextHolons = { ...world.holons };
  delete nextHolons[key];
  return {
    ...world,
    revision: world.revision + 1,
    holons: nextHolons,
  };
}

/** Synthesize the deterministic 3D procedural morphism descriptor for a block. */
export function buildBlockMorphismSpec(
  blockId: VoxelBlockId,
  opts: Omit<MorphismSynthInput, 'blockId'> = {}
): MorphismGeometrySpec {
  return buildMorphismGeometrySpec({
    blockId,
    ...opts,
  });
}

export { buildMorphismGeometrySpec, type MorphismGeometrySpec };
