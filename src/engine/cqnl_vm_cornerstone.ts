/**
 * CQNL Studio 5D cornerstone
 *
 * The native ESP32* shallow VM + peer mesh<T> is the runtime law of the Studio:
 *
 *   No masters. No slaves. Only <T> as peer mesh<T>.
 *   (. asm (. Qt<T> (. lisp ())))
 *   self := student
 *
 * Studio 5D does not “control” devices. It authors typed programs and
 * peer frames that any ESP32* node runs as an equal mesh peer.
 */

import type { CqnlPrimitiveT } from './qt_t_typemap';
import { CQNL_PRIMITIVE_T, qtClassToT, TYPE_WITNESS } from './qt_t_typemap';
import type { QtElementClass } from './qt_wysiwyg';
import {
  lowerWidgetsToEmitSpine,
  projectSpine,
  type SpineProjection,
} from './emit_t_spine';

/** Cornerstone identity — fixed for the product. */
export const CQNL_CORNERSTONE = {
  id: 'cqnl_vm_esp32_shim',
  title: 'CQNL VM · peer mesh<T>',
  equation: '(. asm (. Qt<T> (. lisp ())))',
  law: 'No masters. No slaves. Only <T> as peer mesh<T>.',
  self: 'student' as const,
  packageName: 'cqnl_vm_esp32_shim',
  executionDomain: 'SIMULATED_HOST_MODEL' as const,
  nonClaims: 'No sky130 GDS/DRC · No native Qt 6 parity · Lean/lake NOT RUN',
} as const;

/** Native VM opcodes mirrored from cqnl_vm_t.hpp */
export type CqnlVmOp =
  | 'NOP'
  | 'LOADI'
  | 'LOADB'
  | 'LOADN'
  | 'MOV'
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'DIV'
  | 'PUSH'
  | 'POP'
  | 'PRINT'
  | 'STOREG'
  | 'LOADG'
  | 'HALT'
  | 'PEER_EMIT'
  | 'PEER_RECV';

export interface CqnlVmInstr {
  op: CqnlVmOp;
  a: number;
  b: number;
  t: CqnlPrimitiveT | null;
  imm: number;
  comment?: string;
}

export interface CqnlPeerId {
  node: number;
  epoch: number;
}

export interface CqnlMeshFrame {
  t: CqnlPrimitiveT;
  from: CqnlPeerId;
  to: CqnlPeerId; // node 0 = ring broadcast
  payloadI: number;
  payloadText?: string;
}

export interface CqnlVmImage {
  /** Human title */
  title: string;
  /** Peer that will run this image (Studio authors; device is peer not slave) */
  peer: CqnlPeerId;
  instructions: CqnlVmInstr[];
  /** Parallel spine projections from Qt widgets */
  spine: SpineProjection[];
  lispSource: string;
  asmSource: string;
}

export interface Studio5dCornerstoneState {
  cornerstoneId: typeof CQNL_CORNERSTONE.id;
  /** Local Studio session peer id (authoring peer, not master) */
  studioPeer: CqnlPeerId;
  /** Last built VM image for flash/export */
  lastImage: CqnlVmImage | null;
  /** Simulated mesh inbox/outbox for 5D HUD */
  inbox: CqnlMeshFrame[];
  outbox: CqnlMeshFrame[];
  /** Running host preview step count */
  previewSteps: number;
}

export function createStudioPeerId(): CqnlPeerId {
  const node =
    (typeof crypto !== 'undefined' && 'getRandomValues' in crypto
      ? crypto.getRandomValues(new Uint32Array(1))[0]
      : (Date.now() & 0xffffffff)) >>> 0;
  return { node: node || 0x570d10, epoch: 1 };
}

export function createCornerstoneState(): Studio5dCornerstoneState {
  return {
    cornerstoneId: CQNL_CORNERSTONE.id,
    studioPeer: createStudioPeerId(),
    lastImage: null,
    inbox: [],
    outbox: [],
    previewSteps: 0,
  };
}

/** Map spine PRINT kinds → native Instr list (LOADI/PRINT/HALT…). */
export function spineToVmInstructions(
  projections: SpineProjection[]
): CqnlVmInstr[] {
  const out: CqnlVmInstr[] = [];
  for (const p of projections) {
    for (const line of p.asmLines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === 'HALT') continue;
      if (trimmed.startsWith('LOADI')) {
        const m = /LOADI\s+R(\d+)\s*,\s*(-?\d+)/i.exec(trimmed);
        if (m) {
          out.push({
            op: 'LOADI',
            a: Number(m[1]),
            b: 0,
            t: null,
            imm: Number(m[2]),
            comment: trimmed,
          });
        }
        continue;
      }
      if (trimmed.startsWith('LOADB')) {
        const m = /LOADB\s+R(\d+)\s*,\s*(\d+)/i.exec(trimmed);
        if (m) {
          out.push({
            op: 'LOADB',
            a: Number(m[1]),
            b: 0,
            t: null,
            imm: Number(m[2]),
            comment: trimmed,
          });
        }
        continue;
      }
      if (trimmed.startsWith('LOADN')) {
        out.push({ op: 'LOADN', a: 0, b: 0, t: 'nil', imm: 0, comment: trimmed });
        continue;
      }
      if (trimmed.startsWith('PRINT')) {
        const m = /PRINT\s+R(\d+)/i.exec(trimmed);
        const tag = /T=([a-z0-9]+)/i.exec(trimmed);
        const t = (tag?.[1]?.toLowerCase() ?? 'int') as CqnlPrimitiveT;
        out.push({
          op: 'PRINT',
          a: m ? Number(m[1]) : 0,
          b: 0,
          t: (CQNL_PRIMITIVE_T as readonly string[]).includes(t) ? t : 'int',
          imm: 0,
          comment: trimmed,
        });
        continue;
      }
      if (trimmed.startsWith('LOADS')) {
        // text → LOADI 0 placeholder + PRINT text kind (shallow)
        out.push({
          op: 'LOADI',
          a: 0,
          b: 0,
          t: null,
          imm: 0,
          comment: trimmed,
        });
        continue;
      }
    }
    // After each projection, optional PEER_EMIT for mesh (same T)
    out.push({
      op: 'PEER_EMIT',
      a: 0,
      b: 0,
      t: p.t,
      imm: 0,
      comment: `PEER_EMIT ; T=${p.t}`,
    });
  }
  out.push({ op: 'HALT', a: 0, b: 0, t: null, imm: 0, comment: 'HALT' });
  return out;
}

/**
 * Build the cornerstone VM image from current Studio widgets.
 * This is the single export path 5D → native peer package.
 */
export function buildCornerstoneImage(input: {
  title: string;
  peer?: CqnlPeerId;
  widgets: ReadonlyArray<{ qtClass: QtElementClass; value: string; id?: string }>;
}): CqnlVmImage {
  const { lisp, asm, projections } = lowerWidgetsToEmitSpine(input.widgets);
  const instructions = spineToVmInstructions(projections);
  return {
    title: input.title,
    peer: input.peer ?? createStudioPeerId(),
    instructions,
    spine: projections,
    lispSource: lisp,
    asmSource: asm,
  };
}

/** Format Instr[] as C array for cqnl_vm_esp32_shim main / flash blob. */
export function formatVmImageAsCpp(image: CqnlVmImage): string {
  const tEnum = (t: CqnlPrimitiveT | null) => {
    if (!t) return '0';
    const map: Record<string, string> = {
      nil: 'static_cast<uint8_t>(cqnl::T::Nil)',
      bool: 'static_cast<uint8_t>(cqnl::T::Bool)',
      int: 'static_cast<uint8_t>(cqnl::T::Int)',
      q16: 'static_cast<uint8_t>(cqnl::T::Q16)',
      text: 'static_cast<uint8_t>(cqnl::T::Text)',
      event: 'static_cast<uint8_t>(cqnl::T::Event)',
      ratio: 'static_cast<uint8_t>(cqnl::T::Ratio)',
      enum: 'static_cast<uint8_t>(cqnl::T::Enum)',
    };
    return map[t] ?? '0';
  };
  const opEnum = (op: CqnlVmOp) => `cqnl::Op::${op}`;
  const lines = image.instructions.map((inr) => {
    return `  { ${opEnum(inr.op)}, ${inr.a}, ${inr.b}, ${tEnum(inr.t)}, ${inr.imm} }, // ${inr.comment ?? ''}`;
  });
  return `// Auto-generated from CQNL Studio 5D cornerstone — peer mesh<T>
// ${CQNL_CORNERSTONE.law}
// title: ${image.title}
// peer node=0x${image.peer.node.toString(16)} epoch=${image.peer.epoch}
#include "cqnl_vm_t.hpp"
static const cqnl::Instr CQNL_STUDIO_IMAGE[] = {
${lines.join('\n')}
};
static constexpr uint16_t CQNL_STUDIO_IMAGE_N =
  sizeof(CQNL_STUDIO_IMAGE) / sizeof(CQNL_STUDIO_IMAGE[0]);
`;
}

/** Studio HUD summary */
export function formatCornerstoneWitness(state: Studio5dCornerstoneState): string {
  const img = state.lastImage;
  return (
    `${CQNL_CORNERSTONE.title} · peer 0x${state.studioPeer.node.toString(16)}` +
    (img
      ? ` · image “${img.title}” ${img.instructions.length} ops · spine ${img.spine.length}`
      : ' · no image yet') +
    ` · mesh in ${state.inbox.length}/out ${state.outbox.length}`
  );
}

/**
 * Flow-board stage: cornerstone health for 5D status strip.
 */
export function cornerstoneStageStatus(state: Studio5dCornerstoneState): {
  id: 'cornerstone_vm';
  label: string;
  ok: boolean;
  detail: string;
} {
  const ok = state.lastImage !== null && state.lastImage.instructions.length > 0;
  return {
    id: 'cornerstone_vm',
    label: 'VM mesh<T>',
    ok,
    detail: ok
      ? formatCornerstoneWitness(state)
      : 'Build image from widgets — peer mesh is the runtime',
  };
}

/** Push a peer frame into studio outbox (authoring peer emits). */
export function studioPeerEmit(
  state: Studio5dCornerstoneState,
  t: CqnlPrimitiveT,
  payloadI: number
): Studio5dCornerstoneState {
  const frame: CqnlMeshFrame = {
    t,
    from: state.studioPeer,
    to: { node: 0, epoch: state.studioPeer.epoch },
    payloadI,
  };
  return { ...state, outbox: [...state.outbox, frame] };
}

export function studioClearMesh(state: Studio5dCornerstoneState): Studio5dCornerstoneState {
  return { ...state, inbox: [], outbox: [] };
}
