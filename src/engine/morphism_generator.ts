/**
 * Deterministic Procedural 3D Morphism Generator (Pure Logic — Zero Randomness)
 *
 * Synthesizes a `MorphismGeometrySpec` describing the exact multi-part 3D silhouette,
 * orbital Lisp AST rings, ASM strata/BAN3 clamp collars, I/O port sockets, 6NF temporal
 * layers, and Quadbit material accents for any Studio 5D voxel block.
 *
 * Invariant:
 *   Identical (blockId, CqnlPrimitiveT, widget/hardware class, Lisp, ASM, 6NF, Quadbit)
 *   inputs ALWAYS produce the exact same `MorphismGeometrySpec` and `signature` hash.
 */

import { fnv1a64Hex, type QuadbitVal } from './hwa_cons';
import { CQNL_PRIMITIVE_T, qtClassToT, type CqnlPrimitiveT } from './qt_t_typemap';
import type { QtCanvasWidget, QtElementClass } from './qt_wysiwyg';
import {
  VOXEL_PALETTE,
  type HolonBlockMeta,
  type HolonMorphShape,
  type VoxelBlockId,
} from './voxel_world';

export type MorphismSilhouette =
  | 'torus_plinth'      // nil / Origin ()
  | 'toggle_dome'       // bool / Status LED
  | 'fluted_prism'      // int / Counter / LCD
  | 'octa_crystal'      // q16 / Fixed-point math
  | 'readout_console'   // text / Console / Label
  | 'capsule_plunger'   // event / Button / Trigger
  | 'rotary_drum'       // ratio / Dial / Slider / Pot
  | 'selector_turret'   // enum / Combo / FSM selector
  // Hardware-specific procedural silhouettes
  | 'ultrasonic_twin'   // QUltrasonicSensor
  | 'display_bezel'     // QSpiTftDisplay / QOled128x64Display / QEPaperDisplay
  | 'servo_horn'        // QServoGauge / QDcMotorDrive
  | 'antenna_mast';     // QWiFiClient / QMeshPeer / QBleGatt

export type MorphismPortSide = '+x' | '-x' | '+z' | '-z' | '+y' | '-y';

export interface MorphismPortSocket {
  side: MorphismPortSide;
  role: 'in' | 'out' | 'io';
  offsetY: number;
}

export interface MorphismQuadbitStyle {
  quadbit: QuadbitVal;
  bits: '00' | '01' | '10' | '11';
  emissiveHex: string;
  emissiveIntensity: number;
  wireframeTrim: boolean;
  pulseSpeedHz: number;
  pulseAmplitude: number;
}

export interface MorphismLispMetrics {
  depth: number;
  branches: number;
  orbitalRingCount: number;
  orbitalNodeCount: number;
}

export interface MorphismAsmMetrics {
  instructionCount: number;
  ban3ClampCount: number;
  strataCount: number;
  facetCount: number;
  collarCount: number;
}

export interface MorphismTemporalMetrics {
  openDatumCount: number;
  sealedFactumCount: number;
  activeStrata: number;
  crystallineBaseLayers: number;
}

export interface MorphismGeometrySpec {
  signature: string;
  blockId: VoxelBlockId;
  primitiveT: CqnlPrimitiveT;
  silhouette: MorphismSilhouette;
  legacyShape: HolonMorphShape;
  linkedQtClass: string | null;
  primaryHex: string;
  accentHex: string;
  roughness: number;
  metalness: number;
  /** Strictly bounded half-extent (always <= 0.46 so full model fits inside 1.0^3 cell). */
  maxHalfExtent: number;
  lisp: MorphismLispMetrics;
  asm: MorphismAsmMetrics;
  temporal: MorphismTemporalMetrics;
  portSockets: MorphismPortSocket[];
  quadbitStyle: MorphismQuadbitStyle;
  summary: string;
}

export interface MorphismSynthInput {
  blockId: VoxelBlockId;
  holon?: HolonBlockMeta;
  linkedWidget?: QtCanvasWidget;
  lispCode?: string;
  asmCode?: string;
  openDatumCount?: number;
  sealedFactumCount?: number;
  handlerArity?: number;
  quadbitOverride?: QuadbitVal;
  primitiveTOverride?: CqnlPrimitiveT;
  shapeOverride?: HolonMorphShape;
}

const SILHOUETTE_BY_T: Record<CqnlPrimitiveT, MorphismSilhouette> = {
  nil: 'torus_plinth',
  bool: 'toggle_dome',
  int: 'fluted_prism',
  q16: 'octa_crystal',
  text: 'readout_console',
  event: 'capsule_plunger',
  ratio: 'rotary_drum',
  enum: 'selector_turret',
};

const LEGACY_BY_SILHOUETTE: Record<MorphismSilhouette, HolonMorphShape> = {
  torus_plinth: 'torus_ring',
  toggle_dome: 'dome',
  fluted_prism: 'hex_prism',
  octa_crystal: 'octa_crystal',
  readout_console: 'wedge_console',
  capsule_plunger: 'capsule_pill',
  rotary_drum: 'cylinder',
  selector_turret: 'stacked_plates',
  ultrasonic_twin: 'dome',
  display_bezel: 'wedge_console',
  servo_horn: 'cylinder',
  antenna_mast: 'octa_crystal',
};

const SILHOUETTE_FROM_LEGACY: Record<HolonMorphShape, MorphismSilhouette> = {
  cube: 'fluted_prism',
  dome: 'toggle_dome',
  cylinder: 'rotary_drum',
  hex_prism: 'fluted_prism',
  octa_crystal: 'octa_crystal',
  capsule_pill: 'capsule_plunger',
  wedge_console: 'readout_console',
  stacked_plates: 'selector_turret',
  torus_ring: 'torus_plinth',
};

const PORT_SIDES: ReadonlyArray<MorphismPortSide> = ['+x', '-x', '+z', '-z', '+y', '-y'];

/** Computes max parenthesis nesting depth and branch count of a Lisp S-expression snippet. */
export function analyzeLispAstShape(source: string): MorphismLispMetrics {
  const clean = source.replace(/;.*$/gm, '');
  let curDepth = 0;
  let maxDepth = 0;
  let openParens = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === '(') {
      curDepth += 1;
      openParens += 1;
      if (curDepth > maxDepth) maxDepth = curDepth;
    } else if (ch === ')') {
      curDepth = Math.max(0, curDepth - 1);
    }
  }

  const depth = Math.min(8, maxDepth);
  const branches = Math.min(16, Math.max(0, openParens - (maxDepth > 0 ? 1 : 0)));
  const orbitalRingCount = depth >= 3 ? Math.min(3, Math.floor(depth / 2)) : depth >= 1 ? 1 : 0;
  const orbitalNodeCount = Math.min(6, Math.max(0, branches > 0 ? Math.min(6, branches) : 0));

  return { depth, branches, orbitalRingCount, orbitalNodeCount };
}

/** Counts real ASM instructions and BAN3 fixed-point clamp markers to drive tiers/facets/collars. */
export function analyzeAsmStructure(source: string): MorphismAsmMetrics {
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.replace(/;.*$/, '').trim())
    .filter((l) => l.length > 0 && !l.endsWith(':'));

  const instructionCount = lines.length;
  const ban3ClampCount = lines.reduce((acc, ln) => {
    return acc + (/\bBAN3\b|\bCLAMP\b|0x7000/i.test(ln) ? 1 : 0);
  }, 0);

  const strataCount = Math.max(1, Math.min(5, 1 + Math.floor(instructionCount / 4)));
  const facetCount = Math.max(4, Math.min(12, 4 + Math.min(8, instructionCount)));
  const collarCount = Math.min(3, ban3ClampCount);

  return { instructionCount, ban3ClampCount, strataCount, facetCount, collarCount };
}

export function resolvePrimitiveTForBlock(
  blockId: VoxelBlockId,
  holon?: HolonBlockMeta,
  linkedWidget?: QtCanvasWidget,
  override?: CqnlPrimitiveT
): CqnlPrimitiveT {
  if (override && CQNL_PRIMITIVE_T.includes(override)) return override;
  const qtClass = (linkedWidget?.qtClass ?? holon?.linkedQtClass) as QtElementClass | undefined;
  if (qtClass) {
    return qtClassToT(qtClass);
  }
  switch (blockId) {
    case 1:
      return 'nil';
    case 2:
      return 'text';
    case 3:
      return 'event';
    case 4:
      return 'int';
    case 5:
      return 'enum';
    case 6:
      return 'q16';
    default:
      return 'nil';
  }
}

export function resolveHardwareSilhouette(qtClass?: string | null): MorphismSilhouette | null {
  if (!qtClass) return null;
  if (qtClass === 'QUltrasonicSensor' || qtClass === 'QTofRangeSensor') {
    return 'ultrasonic_twin';
  }
  if (
    qtClass === 'QSpiTftDisplay' ||
    qtClass === 'QOled128x64Display' ||
    qtClass === 'QEPaperDisplay' ||
    qtClass === 'QFramebufferView' ||
    qtClass === 'QLcd1602Display'
  ) {
    return 'display_bezel';
  }
  if (qtClass === 'QServoGauge' || qtClass === 'QDcMotorDrive' || qtClass === 'QRotaryEncoder') {
    return 'servo_horn';
  }
  if (
    qtClass === 'QWiFiClient' ||
    qtClass === 'QMeshPeer' ||
    qtClass === 'QBleGatt' ||
    qtClass === 'QMqttClient' ||
    qtClass === 'QGpsGnssSensor'
  ) {
    return 'antenna_mast';
  }
  return null;
}

export function quadbitToStyle(quadbit: QuadbitVal, accentHex: string): MorphismQuadbitStyle {
  switch (quadbit) {
    case 0:
      return {
        quadbit: 0,
        bits: '00',
        emissiveHex: '#475569',
        emissiveIntensity: 0.12,
        wireframeTrim: false,
        pulseSpeedHz: 0,
        pulseAmplitude: 0,
      };
    case 1:
      return {
        quadbit: 1,
        bits: '01',
        emissiveHex: '#38BDF8',
        emissiveIntensity: 0.42,
        wireframeTrim: false,
        pulseSpeedHz: 0.65,
        pulseAmplitude: 0.03,
      };
    case 2:
      return {
        quadbit: 2,
        bits: '10',
        emissiveHex: '#F59E0B',
        emissiveIntensity: 0.56,
        wireframeTrim: true,
        pulseSpeedHz: 1.05,
        pulseAmplitude: 0.045,
      };
    case 3:
    default:
      return {
        quadbit: 3,
        bits: '11',
        emissiveHex: accentHex || '#10B981',
        emissiveIntensity: 0.85,
        wireframeTrim: true,
        pulseSpeedHz: 1.35,
        pulseAmplitude: 0.06,
      };
  }
}

/**
 * Pure deterministic 3D morphism spec builder.
 * Guarantees byte-identical `signature` and geometry parameters for identical inputs.
 */
export function buildMorphismGeometrySpec(input: MorphismSynthInput): MorphismGeometrySpec {
  const palette = VOXEL_PALETTE[input.blockId] ?? VOXEL_PALETTE[1];
  const primitiveT = resolvePrimitiveTForBlock(
    input.blockId,
    input.holon,
    input.linkedWidget,
    input.primitiveTOverride
  );
  const linkedQtClass = input.linkedWidget?.qtClass ?? input.holon?.linkedQtClass ?? null;

  const hwSilhouette = resolveHardwareSilhouette(linkedQtClass);
  const silhouette: MorphismSilhouette =
    input.shapeOverride
      ? SILHOUETTE_FROM_LEGACY[input.shapeOverride]
      : hwSilhouette ??
        (input.holon?.morphShape
          ? SILHOUETTE_FROM_LEGACY[input.holon.morphShape]
          : SILHOUETTE_BY_T[primitiveT]);

  const legacyShape: HolonMorphShape = input.shapeOverride ?? LEGACY_BY_SILHOUETTE[silhouette];

  const lispSource = (input.lispCode ?? input.holon?.onChangeExpr ?? '').trim();
  const asmSource = (input.asmCode ?? '').trim();
  const lisp = analyzeLispAstShape(lispSource);
  const asm = analyzeAsmStructure(asmSource);

  const openDatumCount = Math.max(0, Math.min(8, Math.floor(input.openDatumCount ?? (input.blockId === 5 ? 2 : 0))));
  const sealedFactumCount = Math.max(0, Math.min(8, Math.floor(input.sealedFactumCount ?? (input.blockId === 6 ? 2 : 0))));
  const temporal: MorphismTemporalMetrics = {
    openDatumCount,
    sealedFactumCount,
    activeStrata: Math.min(4, openDatumCount),
    crystallineBaseLayers: Math.min(3, sealedFactumCount),
  };

  const defaultArity =
    input.blockId === 1 ? 1 : input.blockId === 6 ? 2 : Math.max(2, Math.min(6, lisp.branches > 0 ? 2 : 2));
  const arity = Math.max(1, Math.min(6, Math.floor(input.handlerArity ?? defaultArity)));
  const portSockets: MorphismPortSocket[] = PORT_SIDES.slice(0, arity).map((side, idx) => ({
    side,
    role: idx === 0 ? 'in' : idx === 1 ? 'out' : 'io',
    offsetY: idx >= 4 ? 0 : idx % 2 === 0 ? 0.04 : -0.04,
  }));

  const quadbit: QuadbitVal = input.quadbitOverride ?? palette.quadbit;
  const accentHex = input.holon?.accentHex || palette.accentHex;
  const primaryHex = palette.colorHex;
  const quadbitStyle = quadbitToStyle(quadbit, accentHex);

  const roughness =
    input.blockId === 2 || primitiveT === 'q16'
      ? 0.18
      : input.blockId === 4
        ? 0.28
        : input.blockId === 1
          ? 0.78
          : 0.42;
  const metalness =
    input.blockId === 3 || input.blockId === 4
      ? 0.72
      : primitiveT === 'q16'
        ? 0.55
        : input.blockId === 1
          ? 0.15
          : 0.35;

  const sigPayload = [
    `b${input.blockId}`,
    `T:${primitiveT}`,
    `S:${silhouette}`,
    `Q:${linkedQtClass ?? 'none'}`,
    `L:${lisp.depth}.${lisp.branches}.${lisp.orbitalRingCount}.${lisp.orbitalNodeCount}`,
    `A:${asm.strataCount}.${asm.facetCount}.${asm.collarCount}`,
    `M:${temporal.activeStrata}.${temporal.crystallineBaseLayers}`,
    `P:${portSockets.map((p) => `${p.side}${p.role[0]}`).join(',')}`,
    `qb:${quadbitStyle.bits}`,
    `c:${primaryHex}:${accentHex}`,
  ].join('|');

  const signature = `mg_${fnv1a64Hex(sigPayload).slice(0, 12)}`;

  const summary =
    `${silhouette} · Qt<${primitiveT}> · qb:${quadbitStyle.bits}` +
    (lisp.orbitalRingCount > 0 ? ` · ${lisp.orbitalRingCount} ring` : '') +
    (asm.collarCount > 0 ? ` · ${asm.collarCount} BAN3` : '') +
    ` · ${portSockets.length} port${portSockets.length === 1 ? '' : 's'}`;

  return {
    signature,
    blockId: input.blockId,
    primitiveT,
    silhouette,
    legacyShape,
    linkedQtClass,
    primaryHex,
    accentHex,
    roughness,
    metalness,
    maxHalfExtent: 0.46,
    lisp,
    asm,
    temporal,
    portSockets,
    quadbitStyle,
    summary,
  };
}
