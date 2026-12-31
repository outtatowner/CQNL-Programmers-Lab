/**
 * Boundary Gate A, Information Preorder (⊑), Anti-Commutative Cons & Fail-Closed Replay Engine.
 *
 * Explicit separation of concerns (never conflate these three contracts):
 *   1. Gate A boundary byte contract: 1 -> ALLOW, 0 -> DENY, anything else -> DEFER.
 *   2. Scott / information preorder (⊑): monotone partial order over witness tiers
 *      (undefined/empty ⊑ provisional ⊑ sealed). Never encodes allow/deny permission.
 *   3. Anti-commutative cons check: (. asm (. lisp ())) !== (. lisp (. asm ())).
 *
 * Zero-mutation invariant:
 *   Every DENY or DEFER (malformed frame, stale/duplicate replay watermark, missing witness)
 *   MUST return the exact same state object reference (Object.is(res.nextState, state) === true)
 *   without mutating any state field or buffer.
 *
 * Target vs. host framing:
 *   This module is a deterministic TypeScript host/browser verification model.
 *   It does NOT claim sky130 GDS/DRC closure, native Qt 6 binary parity, or compiled Lean/lake proofs.
 */

export type GateADecision = 'ALLOW' | 'DENY' | 'DEFER';

export type InvariantId =
  | 'NONE'
  | 'GATE_A_BYTE_DOMAIN'
  | 'MALFORMED_FRAME_MAGIC'
  | 'UNKNOWN_TYPE_TAG'
  | 'REPLAY_WATERMARK_STALE'
  | 'MISSING_WITNESS'
  | 'CONS_ORDER_REVERSED'
  | 'Q16_SCALE_RANGE';

export interface NonClaim {
  readonly id: 'no_sky130_tapeout' | 'no_native_qt6_parity' | 'no_lean_closure' | 'host_simulation_bridge';
  readonly label: string;
  readonly status: 'NOT_CLAIMED' | 'HOST_SIMULATED';
  readonly detail: string;
}

export const CQNL_EXPLICIT_NON_CLAIMS: ReadonlyArray<NonClaim> = [
  {
    id: 'no_sky130_tapeout',
    label: 'sky130 GDS / DRC tapeout',
    status: 'NOT_CLAIMED',
    detail: 'No silicon GDSII stream, OpenLane signoff, or DRC/LVS closure is claimed in this lab.',
  },
  {
    id: 'no_native_qt6_parity',
    label: 'Native Qt 6 binary parity',
    status: 'NOT_CLAIMED',
    detail: 'Qt<T> workstation bridge (qt_bridge.ts) and /dev/fb0–fb1 surfaces are browser-hosted moc-less projections.',
  },
  {
    id: 'no_lean_closure',
    label: 'Lean / lake proof closure',
    status: 'NOT_CLAIMED',
    detail: 'Lean/lake is not run in this environment; theorem targets remain uncompiled specifications.',
  },
  {
    id: 'host_simulation_bridge',
    label: 'Host / WASM vs. ESP32 target',
    status: 'HOST_SIMULATED',
    detail: 'cqnl_vm_esp32_shim runs peers in-process in RAM until wired to hardware transport; Studio panels simulate host deltas.',
  },
] as const;

export const EXECUTION_DOMAIN_TAG = 'SIMULATED_HOST_MODEL' as const;

/* ── 1. Gate A Boundary Byte Contract (STRICTLY separate from ⊑ & cons) ── */

export interface GateAResult {
  readonly decision: GateADecision;
  readonly rawByte: unknown;
  readonly invariantTripped: InvariantId;
  readonly reason: string;
}

/**
 * Evaluate the boundary byte strictly:
 *   1 -> ALLOW
 *   0 -> DENY
 *   anything else (2..255, negative, float, NaN, null, string, undefined) -> DEFER
 */
export function evaluateGateAByte(byte: unknown): GateAResult {
  if (typeof byte === 'number' && Number.isInteger(byte)) {
    if (byte === 1) {
      return {
        decision: 'ALLOW',
        rawByte: byte,
        invariantTripped: 'NONE',
        reason: 'Boundary byte 1 -> ALLOW',
      };
    }
    if (byte === 0) {
      return {
        decision: 'DENY',
        rawByte: byte,
        invariantTripped: 'NONE',
        reason: 'Boundary byte 0 -> DENY',
      };
    }
  }
  return {
    decision: 'DEFER',
    rawByte: byte,
    invariantTripped: 'GATE_A_BYTE_DOMAIN',
    reason: `Boundary byte ${String(byte)} is outside {0, 1} -> DEFER (fail-closed)`,
  };
}

/* ── 2. Scott / Information Preorder (⊑) — NEVER conflated with Gate A ── */

export type InformationLevel = 'bottom' | 'provisional' | 'sealed';

const INFO_RANK: Readonly<Record<InformationLevel, number>> = {
  bottom: 0,
  provisional: 1,
  sealed: 2,
};

/**
 * Returns true iff `a ⊑ b` in the information preorder (bottom ⊑ provisional ⊑ sealed).
 * Purely measures epistemic completeness — never grants ALLOW/DENY authority.
 */
export function informationLeq(a: InformationLevel, b: InformationLevel): boolean {
  return INFO_RANK[a] <= INFO_RANK[b];
}

/** Join (least upper bound `a ⊔ b`) in the information preorder. */
export function informationJoin(a: InformationLevel, b: InformationLevel): InformationLevel {
  return INFO_RANK[a] >= INFO_RANK[b] ? a : b;
}

/* ── 3. Anti-Commutative Cons Order Check ─────────────────────────────── */

export interface ConsPair {
  readonly car: string;
  readonly cdr: string;
}

export const CANONICAL_ASM_LISP_CONS: ConsPair = {
  car: 'ASM',
  cdr: '(. LISP ())',
};

export interface ConsOrderCheckResult {
  readonly ok: boolean;
  readonly canonical: string;
  readonly actual: string;
  readonly antiCommutativeDistinct: boolean;
  readonly invariantTripped: InvariantId;
  readonly reason: string;
}

/**
 * Verify anti-commutative cons orientation:
 *   (. ASM (. LISP ())) !== (. LISP (. ASM ()))
 */
export function checkConsOrder(pair: ConsPair): ConsOrderCheckResult {
  const actual = `(. ${pair.car} ${pair.cdr})`;
  const reversed = `(. ${pair.cdr.replace(/^\(\.\s*|\s*\(\)\)$/g, '')} (. ${pair.car} ()))`;
  const canonical = `(. ${CANONICAL_ASM_LISP_CONS.car} ${CANONICAL_ASM_LISP_CONS.cdr})`;
  const ok = pair.car === CANONICAL_ASM_LISP_CONS.car && pair.cdr === CANONICAL_ASM_LISP_CONS.cdr;
  return {
    ok,
    canonical,
    actual,
    antiCommutativeDistinct: actual !== reversed,
    invariantTripped: ok ? 'NONE' : 'CONS_ORDER_REVERSED',
    reason: ok
      ? `Canonical order preserved: ${canonical}`
      : `Anti-commutative mismatch: got ${actual}, expected ${canonical}`,
  };
}

/* ── 4. Fail-Closed Frame & Zero-Mutation Replay State ────────────────── */

export interface BoundaryState {
  readonly highWaterId: number;
  readonly acceptedIds: readonly number[];
  readonly lastPayloadI: number;
  readonly witnessLevel: InformationLevel;
}

export function createInitialBoundaryState(): BoundaryState {
  return {
    highWaterId: 0,
    acceptedIds: [],
    lastPayloadI: 0,
    witnessLevel: 'bottom',
  };
}

export interface BoundaryFrameInput {
  /** Boundary byte contract: 1=ALLOW, 0=DENY, else=DEFER */
  readonly gateByte: unknown;
  /** Mesh frame magic bytes — must be [0xC0, 0x4E] matching cqnl_vm_t.hpp */
  readonly magic?: readonly [number, number] | readonly number[];
  /** Primitive T tag index in [0..7] matching cqnl::T::COUNT */
  readonly typeTag?: number;
  /** Monotonic event/sequence id (> highWaterId to advance) */
  readonly seqId: number;
  /** Required epistemic witness level */
  readonly witness: InformationLevel | null | undefined;
  /** Integer payload */
  readonly payloadI: number;
}

export interface BoundaryStepResult {
  readonly decision: GateADecision;
  readonly invariantTripped: InvariantId;
  readonly reason: string;
  readonly mutated: boolean;
  /** On DENY or DEFER, guaranteed === exact input `state` reference. */
  readonly nextState: BoundaryState;
  readonly domain: typeof EXECUTION_DOMAIN_TAG;
}

const MESH_MAGIC_0 = 0xc0;
const MESH_MAGIC_1 = 0x4e;
const CQNL_T_COUNT = 8;

/**
 * Evaluate a single frame against Gate A, frame integrity, witness completeness,
 * and strictly monotonic replay watermark.
 *
 * ZERO-MUTATION GUARANTEE:
 * Whenever decision !== 'ALLOW', `nextState === state` and `mutated === false`.
 */
export function evaluateBoundaryFrame(
  state: BoundaryState,
  frame: BoundaryFrameInput
): BoundaryStepResult {
  // 1) Gate A boundary byte contract (strict domain {0, 1})
  const gate = evaluateGateAByte(frame.gateByte);
  if (gate.decision !== 'ALLOW') {
    return {
      decision: gate.decision,
      invariantTripped: gate.invariantTripped,
      reason: gate.reason,
      mutated: false,
      nextState: state,
      domain: EXECUTION_DOMAIN_TAG,
    };
  }

  // 2) Frame magic check matching cqnl_vm_t.hpp (0xC0, 0x4E)
  const magic = frame.magic;
  if (!magic || magic.length !== 2 || magic[0] !== MESH_MAGIC_0 || magic[1] !== MESH_MAGIC_1) {
    return {
      decision: 'DENY',
      invariantTripped: 'MALFORMED_FRAME_MAGIC',
      reason: `Malformed magic bytes (${magic ? magic.map((b) => '0x' + (b & 0xff).toString(16)).join(',') : 'missing'}) — expected 0xC0,0x4E`,
      mutated: false,
      nextState: state,
      domain: EXECUTION_DOMAIN_TAG,
    };
  }

  // 3) Primitive type tag check matching cqnl::T::COUNT (8)
  if (
    typeof frame.typeTag !== 'number' ||
    !Number.isInteger(frame.typeTag) ||
    frame.typeTag < 0 ||
    frame.typeTag >= CQNL_T_COUNT
  ) {
    return {
      decision: 'DENY',
      invariantTripped: 'UNKNOWN_TYPE_TAG',
      reason: `Unknown primitive type tag ${String(frame.typeTag)} — expected integer 0..${CQNL_T_COUNT - 1}`,
      mutated: false,
      nextState: state,
      domain: EXECUTION_DOMAIN_TAG,
    };
  }

  // 4) Witness completeness check (must be present & at least 'provisional' — never 'bottom')
  if (!frame.witness || frame.witness === 'bottom') {
    return {
      decision: 'DEFER',
      invariantTripped: 'MISSING_WITNESS',
      reason: 'Missing or bottom witness — cannot commit without provisional/sealed evidence',
      mutated: false,
      nextState: state,
      domain: EXECUTION_DOMAIN_TAG,
    };
  }

  // 5) Monotonic replay watermark check (stale/duplicate -> DEFER, zero mutation)
  if (!Number.isInteger(frame.seqId) || frame.seqId <= state.highWaterId) {
    return {
      decision: 'DEFER',
      invariantTripped: 'REPLAY_WATERMARK_STALE',
      reason: `Stale or duplicate replay seqId=${String(frame.seqId)} <= highWaterId=${state.highWaterId}`,
      mutated: false,
      nextState: state,
      domain: EXECUTION_DOMAIN_TAG,
    };
  }

  // All checks passed -> pure immutable state transition
  const nextState: BoundaryState = {
    highWaterId: frame.seqId,
    acceptedIds: [...state.acceptedIds, frame.seqId],
    lastPayloadI: frame.payloadI | 0,
    witnessLevel: informationJoin(state.witnessLevel, frame.witness),
  };

  return {
    decision: 'ALLOW',
    invariantTripped: 'NONE',
    reason: `Accepted seqId=${frame.seqId} payload=${nextState.lastPayloadI} witness=${nextState.witnessLevel}`,
    mutated: true,
    nextState,
    domain: EXECUTION_DOMAIN_TAG,
  };
}

/* ── 5. Deterministic Forward/Backward Replay & Export ────────────────── */

export interface BoundaryTraceStep {
  readonly index: number;
  readonly frame: BoundaryFrameInput;
  readonly decision: GateADecision;
  readonly invariantTripped: InvariantId;
  readonly mutated: boolean;
  readonly stateAfter: BoundaryState;
}

export interface BoundaryReplaySession {
  readonly frames: readonly BoundaryFrameInput[];
  readonly history: readonly BoundaryTraceStep[];
  readonly cursor: number;
}

export function runDeterministicReplay(
  frames: readonly BoundaryFrameInput[]
): BoundaryReplaySession {
  let current = createInitialBoundaryState();
  const history: BoundaryTraceStep[] = [];
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const res = evaluateBoundaryFrame(current, f);
    current = res.nextState;
    history.push({
      index: i,
      frame: f,
      decision: res.decision,
      invariantTripped: res.invariantTripped,
      mutated: res.mutated,
      stateAfter: current,
    });
  }
  return {
    frames: [...frames],
    history,
    cursor: history.length,
  };
}

export function stepReplayCursor(
  session: BoundaryReplaySession,
  delta: 1 | -1
): BoundaryReplaySession {
  const next = Math.max(0, Math.min(session.history.length, session.cursor + delta));
  return { ...session, cursor: next };
}

/** Deterministic trace export — zero timestamps, zero randomness, byte-identical across runs. */
export function exportDeterministicTraceJson(session: BoundaryReplaySession): string {
  const active = session.cursor > 0 ? session.history[session.cursor - 1].stateAfter : createInitialBoundaryState();
  return JSON.stringify(
    {
      schema: 'cqnl.boundary.trace.v1',
      domain: EXECUTION_DOMAIN_TAG,
      cursor: session.cursor,
      totalFrames: session.history.length,
      stateAtCursor: active,
      steps: session.history.map((s) => ({
        i: s.index,
        seqId: s.frame.seqId,
        gateByte: s.frame.gateByte,
        decision: s.decision,
        invariant: s.invariantTripped,
        mutated: s.mutated,
        hwm: s.stateAfter.highWaterId,
      })),
    },
    null,
    2
  );
}

/** Built-in canonical fault fixtures for learner "break-the-invariant" probes. */
export const BOUNDARY_PROBE_FIXTURES = {
  validAllow: {
    gateByte: 1,
    magic: [0xc0, 0x4e] as const,
    typeTag: 2,
    seqId: 1,
    witness: 'sealed' as const,
    payloadI: 42,
  },
  invalidGateByte: {
    gateByte: 2,
    magic: [0xc0, 0x4e] as const,
    typeTag: 2,
    seqId: 2,
    witness: 'sealed' as const,
    payloadI: 99,
  },
  malformedMagic: {
    gateByte: 1,
    magic: [0xde, 0xad] as const,
    typeTag: 2,
    seqId: 2,
    witness: 'sealed' as const,
    payloadI: 99,
  },
  staleReplay: {
    gateByte: 1,
    magic: [0xc0, 0x4e] as const,
    typeTag: 2,
    seqId: 1,
    witness: 'sealed' as const,
    payloadI: 99,
  },
  missingWitness: {
    gateByte: 1,
    magic: [0xc0, 0x4e] as const,
    typeTag: 2,
    seqId: 3,
    witness: 'bottom' as const,
    payloadI: 99,
  },
} as const;
