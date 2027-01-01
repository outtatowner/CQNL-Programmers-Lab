/**
 * Pure-logic 3D Tube Inspector & Deterministic Test-Pulse Execution Engine
 *
 * Resolves any Studio 5D connecting tube (`VoxelFlowEdge`) into full topology,
 * closed `CqnlPrimitiveT` carrier type, 6NF `(entity, attr, valueType)` projection,
 * Quadbit lattice state, `boundary_gate.ts` verdict & preorder witness, Lisp/ASM/BAN3
 * diagnostics, upstream/downstream path tracing, and live VM pulse execution.
 */

import {
  evaluateBoundaryFrame,
  createInitialBoundaryState,
  type GateADecision,
  type InformationLevel,
} from './boundary_gate';
import { compileLispToAsm } from './lisp';
import type { QtLispHandler } from './lisp_handlers';
import { resolvePrimitiveTForBlock } from './morphism_generator';
import { CQNL_PRIMITIVE_T, tToNf6, type CqnlPrimitiveT } from './qt_t_typemap';
import type { QtCanvasWidget } from './qt_wysiwyg';
import { assemble, createInitialVMState, runVM } from './vm';
import {
  computeVoxelFlowEdges,
  getHolonAt,
  holonCoordKey,
  VOXEL_PALETTE,
  type VoxelBlockId,
  type VoxelFlowEdge,
  type VoxelWorld,
} from './voxel_world';

export interface TubeEndpointMeta {
  coordKey: string;
  t: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  z: number;
  blockId: VoxelBlockId;
  name: string;
  role: string;
  linkedQtClass?: string;
  linkedWidgetId?: string;
  primitiveT: CqnlPrimitiveT;
}

export interface TubeNf6Projection {
  entity: string;
  attr: string;
  valueType: string;
  sampleValue: string;
}

export interface TubeBoundaryVerdict {
  decision: GateADecision;
  witnessLevel: InformationLevel;
  reason: string;
  domain: 'SIMULATED_HOST_MODEL';
}

export interface TubeSignalLogEntry {
  id: number;
  epoch: number;
  tubeId: string;
  rawValue: string;
  clampedValue: number;
  cycles: number;
  decision: GateADecision;
  output: string;
}

export interface TubeInspectionReport {
  tubeId: string;
  edge: VoxelFlowEdge;
  source: TubeEndpointMeta;
  target: TubeEndpointMeta;
  carrierT: CqnlPrimitiveT;
  carrierTypeTagIndex: number;
  quadbitBits: '00' | '01' | '10' | '11';
  nf6: TubeNf6Projection;
  boundary: TubeBoundaryVerdict;
  boundLispExpr: string;
  boundHandlerLabel: string | null;
  asmLines: string[];
  ban3Min: number;
  ban3Max: number;
  currentValue: string;
}

export interface TubePathTrace {
  selectedTubeId: string;
  tubeIds: string[];
  blockKeys: string[];
  upstreamTubeIds: string[];
  downstreamTubeIds: string[];
}

export interface TubePulseResult {
  tubeId: string;
  rawValue: string;
  numericInput: number;
  clampedValue: number;
  cycles: number;
  vmOutput: string[];
  vmError: string | null;
  decision: GateADecision;
  boundaryReason: string;
  targetCoordKey: string;
  targetValue: string;
  asmLines: string[];
}

const BAN3_RAIL = 0x7000; // ±28672 fixed-point rail

function clampBan3(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(-BAN3_RAIL, Math.min(BAN3_RAIL, Math.round(n)));
}

function quadbitBitsOf(blockId: VoxelBlockId): '00' | '01' | '10' | '11' {
  const pal = VOXEL_PALETTE[blockId] ?? VOXEL_PALETTE[1];
  return pal.quadbit.toString(2).padStart(2, '0') as '00' | '01' | '10' | '11';
}

function buildEndpointMeta(
  world: VoxelWorld,
  pt: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number; blockId: VoxelBlockId },
  role: string,
  widgets: ReadonlyArray<QtCanvasWidget>
): TubeEndpointMeta {
  const holon = getHolonAt(world, pt.t, pt.x, pt.y, pt.z);
  const pal = VOXEL_PALETTE[pt.blockId] ?? VOXEL_PALETTE[1];
  const linkedWidget = widgets.find(
    (w) =>
      (holon?.linkedWidgetId && w.id === holon.linkedWidgetId) ||
      (holon?.linkedQtClass && w.qtClass === holon.linkedQtClass && w.label === holon.holonName)
  );
  const primitiveT = resolvePrimitiveTForBlock(pt.blockId, holon, linkedWidget);
  return {
    coordKey: holonCoordKey(pt.t, pt.x, pt.y, pt.z),
    t: pt.t,
    x: pt.x,
    y: pt.y,
    z: pt.z,
    blockId: pt.blockId,
    name: holon?.holonName || linkedWidget?.label || pal.name,
    role,
    linkedQtClass: linkedWidget?.qtClass ?? holon?.linkedQtClass,
    linkedWidgetId: linkedWidget?.id ?? holon?.linkedWidgetId,
    primitiveT,
  };
}

/**
 * Resolves full typed diagnostics, 6NF projection, boundary gate verdict,
 * and lowered ASM for a single connecting tube inside `world`.
 */
export function inspectVoxelTube(
  world: VoxelWorld,
  tubeId: string,
  opts: {
    widgets?: ReadonlyArray<QtCanvasWidget>;
    handlers?: ReadonlyArray<QtLispHandler>;
    fallbackLisp?: string;
    seqId?: number;
  } = {}
): TubeInspectionReport | null {
  const edges = computeVoxelFlowEdges(world);
  const edge = edges.find((e) => e.id === tubeId);
  if (!edge) return null;

  const widgets = opts.widgets ?? [];
  const handlers = opts.handlers ?? [];

  const source = buildEndpointMeta(world, edge.from, `${edge.kind} source`, widgets);
  const target = buildEndpointMeta(world, edge.to, `${edge.kind} sink`, widgets);

  const srcHolon = getHolonAt(world, edge.from.t, edge.from.x, edge.from.y, edge.from.z);
  const tgtHolon = getHolonAt(world, edge.to.t, edge.to.x, edge.to.y, edge.to.z);

  const matchedHandler = handlers.find(
    (h) =>
      (source.linkedWidgetId && h.widgetId === source.linkedWidgetId) ||
      (srcHolon?.linkedHandlerId && h.id === srcHolon.linkedHandlerId) ||
      (tgtHolon?.linkedHandlerId && h.id === tgtHolon.linkedHandlerId)
  );

  const carrierT: CqnlPrimitiveT =
    edge.kind === 'taut'
      ? 'q16'
      : edge.kind === 'conflict'
        ? 'nil'
        : source.primitiveT !== 'nil'
          ? source.primitiveT
          : target.primitiveT;

  const carrierTypeTagIndex = Math.max(0, CQNL_PRIMITIVE_T.indexOf(carrierT));
  const nf6Meta = tToNf6(carrierT);
  const currentValue = srcHolon?.selfState.value || tgtHolon?.selfState.value || '0';

  const nf6: TubeNf6Projection = {
    entity: `${source.coordKey}->${target.coordKey}`,
    attr: nf6Meta.attrHint,
    valueType: nf6Meta.valueType ?? 'nil',
    sampleValue: currentValue,
  };

  const isConflict = edge.kind === 'conflict';
  const witnessLevel: InformationLevel =
    edge.kind === 'taut' ? 'sealed' : isConflict ? 'bottom' : 'provisional';
  const gateByte = isConflict ? 0 : 1;

  const gateStep = evaluateBoundaryFrame(createInitialBoundaryState(), {
    gateByte,
    magic: [0xc0, 0x4e],
    typeTag: carrierTypeTagIndex,
    seqId: Math.max(1, opts.seqId ?? 1),
    witness: witnessLevel,
    payloadI: Number.parseInt(currentValue, 10) || 0,
  });

  const boundary: TubeBoundaryVerdict = {
    decision: gateStep.decision,
    witnessLevel,
    reason: gateStep.reason,
    domain: 'SIMULATED_HOST_MODEL',
  };

  const handlerRaw = matchedHandler
    ? matchedHandler.blocks.map((b) => b.rawExpr).filter(Boolean).join('\n') || matchedHandler.guardExpr
    : '';
  const boundLispExpr =
    handlerRaw ||
    srcHolon?.onChangeExpr ||
    tgtHolon?.onChangeExpr ||
    opts.fallbackLisp ||
    `(emit ${Number.isFinite(Number.parseInt(currentValue, 10)) ? Number.parseInt(currentValue, 10) : 42})`;

  const compiled = compileLispToAsm(boundLispExpr);
  const compiledLines = compiled.asm
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const asmLines =
    compiled.errors.length === 0 && compiledLines.length > 0
      ? compiledLines.slice(0, 12)
      : ['LOADN', 'HALT'];

  return {
    tubeId: edge.id,
    edge,
    source,
    target,
    carrierT,
    carrierTypeTagIndex,
    quadbitBits: quadbitBitsOf(edge.to.blockId),
    nf6,
    boundary,
    boundLispExpr,
    boundHandlerLabel: matchedHandler ? `#${matchedHandler.widgetId}.${matchedHandler.event}` : null,
    asmLines,
    ban3Min: -BAN3_RAIL,
    ban3Max: BAN3_RAIL,
    currentValue,
  };
}

/**
 * Traces all upstream and downstream tubes & blocks reachable from `tubeId`
 * inside the same epoch using deterministic BFS.
 */
export function traceTubePath(world: VoxelWorld, tubeId: string): TubePathTrace {
  const edges = computeVoxelFlowEdges(world);
  const start = edges.find((e) => e.id === tubeId);
  if (!start) {
    return { selectedTubeId: tubeId, tubeIds: [], blockKeys: [], upstreamTubeIds: [], downstreamTubeIds: [] };
  }

  const keyOf = (p: { t: number; x: number; y: number; z: number }) => holonCoordKey(p.t, p.x, p.y, p.z);
  const upstreamSet = new Set<string>();
  const downstreamSet = new Set<string>();
  const blockSet = new Set<string>([keyOf(start.from), keyOf(start.to)]);

  // Walk upstream
  const upQueue = [keyOf(start.from)];
  const visitedUp = new Set<string>(upQueue);
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    for (const e of edges) {
      if (e.epochT !== start.epochT || e.id === start.id) continue;
      if (keyOf(e.to) === cur && !upstreamSet.has(e.id)) {
        upstreamSet.add(e.id);
        const fk = keyOf(e.from);
        blockSet.add(fk);
        if (!visitedUp.has(fk)) {
          visitedUp.add(fk);
          upQueue.push(fk);
        }
      }
    }
  }

  // Walk downstream
  const downQueue = [keyOf(start.to)];
  const visitedDown = new Set<string>(downQueue);
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!;
    for (const e of edges) {
      if (e.epochT !== start.epochT || e.id === start.id) continue;
      if (keyOf(e.from) === cur && !downstreamSet.has(e.id)) {
        downstreamSet.add(e.id);
        const tk = keyOf(e.to);
        blockSet.add(tk);
        if (!visitedDown.has(tk)) {
          visitedDown.add(tk);
          downQueue.push(tk);
        }
      }
    }
  }

  const upstreamTubeIds = Array.from(upstreamSet);
  const downstreamTubeIds = Array.from(downstreamSet);
  return {
    selectedTubeId: start.id,
    tubeIds: [start.id, ...upstreamTubeIds, ...downstreamTubeIds],
    blockKeys: Array.from(blockSet),
    upstreamTubeIds,
    downstreamTubeIds,
  };
}

/**
 * Executes a deterministic test pulse along `tubeId`:
 * validates through `boundary_gate.ts`, clamps to BAN3, lowers Lisp -> ASM,
 * executes on the real CQNL VM, and returns the live state update payload.
 */
export function executeTubeTestPulse(
  report: TubeInspectionReport,
  rawValue: string,
  seqId: number
): TubePulseResult {
  const parsedNum = Number.parseFloat(rawValue);
  const numericInput = Number.isFinite(parsedNum) ? parsedNum : rawValue.length;
  const clampedValue = clampBan3(numericInput);

  const gate = evaluateBoundaryFrame(createInitialBoundaryState(), {
    gateByte: report.edge.kind === 'conflict' ? 0 : 1,
    magic: [0xc0, 0x4e],
    typeTag: report.carrierTypeTagIndex,
    seqId: Math.max(1, seqId),
    witness: report.boundary.witnessLevel,
    payloadI: clampedValue,
  });

  // Build runnable Lisp expression injecting the test pulse value
  const expr = `(emit ${clampedValue})`;

  const compiled = compileLispToAsm(expr);
  const asmLines = compiled.asm
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  let cycles = 0;
  let vmOutput: string[] = [];
  let vmError: string | null = compiled.errors[0]?.message ?? null;

  if (compiled.errors.length === 0) {
    const asm = assemble(compiled.asm);
    if (asm.errors.length > 0) {
      vmError = asm.errors[0].message;
    } else {
      const init = createInitialVMState();
      const done = runVM(init, asm, 128);
      cycles = done.cycles;
      vmOutput = done.output;
      if (done.error) vmError = done.error.message;
    }
  }

  return {
    tubeId: report.tubeId,
    rawValue,
    numericInput,
    clampedValue,
    cycles,
    vmOutput,
    vmError,
    decision: gate.decision,
    boundaryReason: gate.reason,
    targetCoordKey: report.target.coordKey,
    targetValue: vmOutput[vmOutput.length - 1] ?? String(clampedValue),
    asmLines,
  };
}
