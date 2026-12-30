/**
 * Pure-logic HWA := (. HWA HWA[]) Recursive Cons-Chain & Atomic (0|1|U) Engine.
 *
 * Grounded directly in the normative CQNL 1.0 headers:
 *   - qcnl10.h / qcnl10_oracle_freeze.h (QCNL10_MAGIC, BAN3, gamma, LYAP, opcode bijection, replay watermark)
 *   - cqnl_atomic_01u.h (Kleene 3-valued 2-bit algebra over 0|1|U + 16-lane quadbit words)
 *   - cqnl_c_only.h / CqnlMeshNetworkTautology.lean (zero-heap static cons store, tautology_holds, no_masters_no_slaves_ok)
 *   - HOLON_HWA upward causal chain L7 -> L0 Merkle recompute & 8-craft chromosome (0xA0C0..0xA0C7)
 */

// ---------------------------------------------------------------------------
// Normative QCNL 1.0 constants (oracle freeze)
// ---------------------------------------------------------------------------
export const QCNL10_MAGIC = 0x314c4e51; // "QNL1" LE
export const QCNL10_VERSION_CODE = 0x0100;
export const QCNL10_UNITY = 0x00010000;
export const QCNL10_SANCTUARY = 0x00007000; // BAN3 ±28672
export const QCNL10_BANACH_GAMMA = 0x0000f333; // ~0.95 in Q16.16
export const QCNL10_LYAP_DE = 0x00000100;

export const QCNL10_OPCODES = Object.freeze({
  STAS: 0x00,
  SADD: 0x01,
  SSUB: 0x02,
  SMUL: 0x03,
  LYAP: 0x07,
  BOND: 0x0a,
  THAL: 0x0d,
  HALT: 0x0e,
  BAN3: 0x0f,
});

export type Qcnl10OpcodeName = keyof typeof QCNL10_OPCODES;

export function q16MulAsrFloor(a: number, b: number): number {
  const prod = BigInt(a | 0) * BigInt(b | 0);
  return Number(BigInt.asIntN(32, prod >> 16n));
}

export function a01uBan3(v: number): number {
  const x = v | 0;
  if (x > QCNL10_SANCTUARY) return QCNL10_SANCTUARY;
  if (x < -QCNL10_SANCTUARY) return -QCNL10_SANCTUARY;
  return x;
}

export interface PartAGoldenResult {
  passed: boolean;
  bijectionOk: boolean;
  vectors: Array<{ name: string; got: number; expected: number; ok: boolean }>;
}

export function evalPartAGoldenOracle(): PartAGoldenResult {
  const values = Object.values(QCNL10_OPCODES);
  const bijectionOk = new Set(values).size === values.length && values.every((v) => v >= 0 && v <= 0x0f);

  const s0 = QCNL10_UNITY;
  const s1 = q16MulAsrFloor(s0, 0x00008000);
  const s2 = q16MulAsrFloor(s1, 0x00008000);
  const s3 = q16MulAsrFloor(s2, 0x00008000);
  const g1 = q16MulAsrFloor(QCNL10_UNITY, QCNL10_BANACH_GAMMA);
  const negHalf = q16MulAsrFloor(-QCNL10_UNITY, 0x00008000);
  const banPos = a01uBan3(0x00007fff);
  const banNeg = a01uBan3(-0x00007fff);

  const vectors = [
    { name: 'damp_step_1', got: s1, expected: 0x00008000, ok: s1 === 0x00008000 },
    { name: 'damp_step_2', got: s2, expected: 0x00004000, ok: s2 === 0x00004000 },
    { name: 'damp_step_3', got: s3, expected: 0x00002000, ok: s3 === 0x00002000 },
    { name: 'banach_gamma', got: g1, expected: 0x0000f333, ok: g1 === 0x0000f333 },
    { name: 'neg_half_asr', got: negHalf, expected: -0x00008000, ok: negHalf === -0x00008000 },
    { name: 'ban3_clamp_pos', got: banPos, expected: QCNL10_SANCTUARY, ok: banPos === QCNL10_SANCTUARY },
    { name: 'ban3_clamp_neg', got: banNeg, expected: -QCNL10_SANCTUARY, ok: banNeg === -QCNL10_SANCTUARY },
  ];

  return {
    passed: bijectionOk && vectors.every((v) => v.ok),
    bijectionOk,
    vectors,
  };
}

// ---------------------------------------------------------------------------
// Atomic (0|1|U) Kleene 3-valued logic over 2-bit digits
// ---------------------------------------------------------------------------
export const A01U_0 = 0b00;
export const A01U_1 = 0b01;
export const A01U_U = 0b10;
export const A01U_ILL = 0b11; // normalizes to U

export type A01uDigit = 0 | 1 | 2;

export function a01uNorm(raw: number): A01uDigit {
  const b = raw & 0b11;
  return b === A01U_ILL ? A01U_U : (b as A01uDigit);
}

export function a01uLabel(d: number): '0' | '1' | 'U' {
  const n = a01uNorm(d);
  return n === A01U_0 ? '0' : n === A01U_1 ? '1' : 'U';
}

export function a01uNot(a: number): A01uDigit {
  const x = a01uNorm(a);
  if (x === A01U_0) return A01U_1;
  if (x === A01U_1) return A01U_0;
  return A01U_U;
}

export function a01uAnd(a: number, b: number): A01uDigit {
  const x = a01uNorm(a);
  const y = a01uNorm(b);
  if (x === A01U_0 || y === A01U_0) return A01U_0;
  if (x === A01U_1 && y === A01U_1) return A01U_1;
  return A01U_U;
}

export function a01uOr(a: number, b: number): A01uDigit {
  const x = a01uNorm(a);
  const y = a01uNorm(b);
  if (x === A01U_1 || y === A01U_1) return A01U_1;
  if (x === A01U_0 && y === A01U_0) return A01U_0;
  return A01U_U;
}

export function a01uXor(a: number, b: number): A01uDigit {
  const x = a01uNorm(a);
  const y = a01uNorm(b);
  if (x === A01U_U || y === A01U_U) return A01U_U;
  return (x ^ y) as A01uDigit;
}

export function a01uConsensus(a: number, b: number): A01uDigit {
  const x = a01uNorm(a);
  const y = a01uNorm(b);
  return x === y ? x : A01U_U;
}

export function a01uMajority3(a: number, b: number, c: number): A01uDigit {
  const x = a01uNorm(a);
  const y = a01uNorm(b);
  const z = a01uNorm(c);
  if (x === y || x === z) return x;
  if (y === z) return y;
  return A01U_U;
}

export function a01uMux(sel: number, when0: number, when1: number): A01uDigit {
  const s = a01uNorm(sel);
  if (s === A01U_0) return a01uNorm(when0);
  if (s === A01U_1) return a01uNorm(when1);
  return a01uConsensus(when0, when1);
}

export interface A01uSelftestReport {
  passed: boolean;
  casesChecked: number;
  failures: string[];
}

export function a01uSelftestExhaustive(): A01uSelftestReport {
  const vals: A01uDigit[] = [A01U_0, A01U_1, A01U_U];
  const failures: string[] = [];
  let casesChecked = 0;

  if (a01uNorm(A01U_ILL) !== A01U_U) {
    failures.push('ILL did not normalize to U');
  }
  casesChecked += 1;

  for (const a of vals) {
    // Involution: NOT(NOT(a)) == a
    if (a01uNot(a01uNot(a)) !== a) failures.push(`NOT involution failed for ${a}`);
    // Idempotence: AND(a,a)==a, OR(a,a)==a, CONSENSUS(a,a)==a
    if (a01uAnd(a, a) !== a) failures.push(`AND idempotence failed for ${a}`);
    if (a01uOr(a, a) !== a) failures.push(`OR idempotence failed for ${a}`);
    if (a01uConsensus(a, a) !== a) failures.push(`CONSENSUS idempotence failed for ${a}`);
    casesChecked += 4;

    for (const b of vals) {
      // Commutativity & De Morgan laws
      if (a01uAnd(a, b) !== a01uAnd(b, a)) failures.push(`AND comm failed (${a},${b})`);
      if (a01uOr(a, b) !== a01uOr(b, a)) failures.push(`OR comm failed (${a},${b})`);
      if (a01uNot(a01uAnd(a, b)) !== a01uOr(a01uNot(a), a01uNot(b))) {
        failures.push(`De Morgan AND failed (${a},${b})`);
      }
      if (a01uNot(a01uOr(a, b)) !== a01uAnd(a01uNot(a), a01uNot(b))) {
        failures.push(`De Morgan OR failed (${a},${b})`);
      }
      if (a01uMux(A01U_0, a, b) !== a || a01uMux(A01U_1, a, b) !== b) {
        failures.push(`MUX select failed (${a},${b})`);
      }
      casesChecked += 5;

      for (const c of vals) {
        if (a01uMajority3(a, b, c) !== a01uMajority3(c, b, a)) {
          failures.push(`MAJ3 symmetry failed (${a},${b},${c})`);
        }
        casesChecked += 1;
      }
    }
  }

  return { passed: failures.length === 0, casesChecked, failures };
}

// ---------------------------------------------------------------------------
// Quadbit (2-bit lattice) & 16-lane word helpers
// ---------------------------------------------------------------------------
export const QUADBIT_ZERO_F = 0;
export const QUADBIT_PLUS_T = 1;
export const QUADBIT_MINUS_U = 2;
export const QUADBIT_MESH_TAUT = 3;

export type QuadbitVal = 0 | 1 | 2 | 3;

export function quadbitInvert(q: number): QuadbitVal {
  return ((q & 0x03) ^ 0x03) as QuadbitVal;
}

export function quadbitFromFlags(isMesh: boolean, isNetwork: boolean): QuadbitVal {
  if (isMesh && isNetwork) return QUADBIT_MESH_TAUT;
  if (isMesh) return QUADBIT_PLUS_T;
  if (isNetwork) return QUADBIT_MINUS_U;
  return QUADBIT_ZERO_F;
}

export function quadbitName(q: QuadbitVal): string {
  switch (q) {
    case QUADBIT_ZERO_F:
      return 'ZERO_F (00)';
    case QUADBIT_PLUS_T:
      return 'PLUS_T (01)';
    case QUADBIT_MINUS_U:
      return 'MINUS_U (10)';
    case QUADBIT_MESH_TAUT:
      return 'MESH_TAUT (11)';
  }
}

export function packQuadbitWord16(lanes: ReadonlyArray<number>): number {
  let word = 0;
  for (let i = 0; i < 16; i += 1) {
    word |= ((lanes[i] ?? 0) & 0x03) << (i * 2);
  }
  return word >>> 0;
}

export function unpackQuadbitWord16(word: number): QuadbitVal[] {
  const out: QuadbitVal[] = [];
  const u = word >>> 0;
  for (let i = 0; i < 16; i += 1) {
    out.push(((u >>> (i * 2)) & 0x03) as QuadbitVal);
  }
  return out;
}

// ---------------------------------------------------------------------------
// FNV-1a deterministic hashes for cons seals & L7 -> L0 Merkle chain
// ---------------------------------------------------------------------------
export function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function fnv1a64Hex(input: string): string {
  let h = 0xcbf29ce484222325n;
  const prime = 0x00000100000001b3n;
  for (let i = 0; i < input.length; i += 1) {
    h ^= BigInt(input.charCodeAt(i) & 0xff);
    h = BigInt.asUintN(64, h * prime);
  }
  return '0x' + h.toString(16).toUpperCase().padStart(16, '0');
}

// ---------------------------------------------------------------------------
// 8-Craft Autopoietic Holon Chromosome (0xA0C0..0xA0C7)
// ---------------------------------------------------------------------------
export interface CraftGene {
  opcode: number;
  opcodeHex: string;
  id: string;
  label: string;
  layer: string;
  role: string;
}

export const EIGHT_CRAFT_CHROMOSOME: ReadonlyArray<CraftGene> = [
  { opcode: 0xa0c0, opcodeHex: '0xA0C0', id: 'ARTCRAFT', label: 'ARTCRAFT', layer: 'L7', role: 'Visual geometry, round/rect bezel & RGB565 surface' },
  { opcode: 0xa0c1, opcodeHex: '0xA0C1', id: 'SOUNDCRAFT', label: 'SOUNDCRAFT', layer: 'L6', role: 'Harmonic standing-wave synthesis & PWM/I2S audio' },
  { opcode: 0xa0c2, opcodeHex: '0xA0C2', id: 'DOMCRAFT', label: 'DOMCRAFT', layer: 'L5', role: 'Zero-moc Qt<T> widget tree & event surface adapter' },
  { opcode: 0xa0c3, opcodeHex: '0xA0C3', id: 'GRIDCRAFT_6NF', label: 'GRIDCRAFT_6NF', layer: 'L4', role: 'Temporal 6NF datum/factum SPIFFS/HoloDB store' },
  { opcode: 0xa0c4, opcodeHex: '0xA0C4', id: 'LOCUSCRAFT_2D', label: 'LOCUSCRAFT_2D', layer: 'L3', role: '2D patch coordinates, strip DMA & touch locus' },
  { opcode: 0xa0c5, opcodeHex: '0xA0C5', id: 'SPACETIMECRAFT_3DT', label: 'SPACETIMECRAFT_3DT', layer: 'L2', role: 'Causal epoch stepping, 5D trace & replay watermark' },
  { opcode: 0xa0c6, opcodeHex: '0xA0C6', id: 'MESHCRAFT_SPORE', label: 'MESHCRAFT_SPORE', layer: 'L1', role: 'Peer mesh tautology, 44B PSMR & 188B simplex cell' },
  { opcode: 0xa0c7, opcodeHex: '0xA0C7', id: 'UI_SDK_BEHAVIOR', label: 'UI_SDK_BEHAVIOR', layer: 'L0', role: 'FSM Lisp handlers, hardware pins & barrier ISA' },
];

// ---------------------------------------------------------------------------
// Recursive HWA := (. HWA HWA[]) zero-heap static cons-chain
// ---------------------------------------------------------------------------
export interface HwaConsCell {
  idx: number;
  tag: string;
  layer: string;
  craftOpcode: number;
  payload: string;
  tailIdx: number; // -1 terminates the chain
  seal32: number;
  isMesh: boolean;
  isNetwork: boolean;
  quadbit: QuadbitVal;
}

export interface HwaConsStore {
  cap: number;
  headIdx: number;
  count: number;
  isMesh: boolean;
  isNetwork: boolean;
  masterCount: number;
  slaveCount: number;
  cells: HwaConsCell[];
}

export function tautologyHolds(isMesh: boolean, isNetwork: boolean): boolean {
  return Boolean(isMesh) === Boolean(isNetwork);
}

export function noMastersNoSlavesOk(store: {
  masterCount: number;
  slaveCount: number;
  isMesh: boolean;
  isNetwork: boolean;
}): boolean {
  return (
    store.masterCount === 0 &&
    store.slaveCount === 0 &&
    store.isMesh &&
    store.isNetwork &&
    tautologyHolds(store.isMesh, store.isNetwork)
  );
}

export function mazorStatorEval(q: QuadbitVal, drive: number): {
  nextQuadbit: QuadbitVal;
  dampedQ16: number;
  ban3Ok: boolean;
} {
  const clamped = a01uBan3(drive);
  const damped = q16MulAsrFloor(clamped, QCNL10_BANACH_GAMMA);
  const nextQuadbit: QuadbitVal =
    damped === 0 ? QUADBIT_ZERO_F : q === QUADBIT_MESH_TAUT ? QUADBIT_MESH_TAUT : quadbitInvert(q);
  return {
    nextQuadbit,
    dampedQ16: damped,
    ban3Ok: Math.abs(damped) <= QCNL10_SANCTUARY,
  };
}

export function createHwaConsStore(cap = 64): HwaConsStore {
  const safeCap = Math.max(4, Math.min(256, Math.floor(cap)));
  return {
    cap: safeCap,
    headIdx: -1,
    count: 0,
    isMesh: true,
    isNetwork: true,
    masterCount: 0,
    slaveCount: 0,
    cells: [],
  };
}

export function prependHwaHolon(
  store: HwaConsStore,
  input: {
    tag: string;
    layer?: string;
    craftOpcode?: number;
    payload: string;
    isMesh?: boolean;
    isNetwork?: boolean;
  }
): HwaConsStore {
  if (store.cells.length >= store.cap) {
    return store;
  }
  const idx = store.cells.length;
  const tailIdx = store.headIdx;
  const prevSeal = tailIdx >= 0 ? store.cells[tailIdx].seal32 : 0x811c9dc5;
  const isMesh = input.isMesh ?? store.isMesh;
  const isNetwork = input.isNetwork ?? store.isNetwork;
  const quadbit = quadbitFromFlags(isMesh, isNetwork);
  const craftOpcode = input.craftOpcode ?? 0xa0c0 + (idx % 8);
  const layer = input.layer ?? `L${7 - (idx % 8)}`;
  const seal32 = fnv1a32(`${input.tag}|${layer}|${craftOpcode}|${input.payload}|${tailIdx}|${quadbit}`, prevSeal);

  const cell: HwaConsCell = {
    idx,
    tag: input.tag,
    layer,
    craftOpcode,
    payload: input.payload,
    tailIdx,
    seal32,
    isMesh,
    isNetwork,
    quadbit,
  };

  return {
    ...store,
    headIdx: idx,
    count: store.count + 1,
    cells: [...store.cells, cell],
  };
}

export function walkHwaConsChain(store: HwaConsStore): HwaConsCell[] {
  const out: HwaConsCell[] = [];
  let cursor = store.headIdx;
  const visited = new Set<number>();
  while (cursor >= 0 && cursor < store.cells.length && !visited.has(cursor)) {
    visited.add(cursor);
    const cell = store.cells[cursor];
    out.push(cell);
    cursor = cell.tailIdx;
  }
  return out;
}

export function createSeededHwaStore(cap = 64): HwaConsStore {
  let store = createHwaConsStore(cap);
  // Seed L0 -> L7 so L7 sits at headIdx and walks down to L0 (tailIdx = -1)
  const ordered = [...EIGHT_CRAFT_CHROMOSOME].reverse();
  for (const gene of ordered) {
    store = prependHwaHolon(store, {
      tag: `HWA||${gene.id}`,
      layer: gene.layer,
      craftOpcode: gene.opcode,
      payload: gene.role,
    });
  }
  return store;
}

export interface UpwardLayerDigest {
  layer: string;
  craftId: string;
  opcodeHex: string;
  cellCount: number;
  digestHex: string;
}

export function recomputeUpwardChainL7ToL0(store: HwaConsStore): {
  rootMerkle64: string;
  layers: UpwardLayerDigest[];
  chainLength: number;
} {
  const chain = walkHwaConsChain(store);
  const layers: UpwardLayerDigest[] = [];
  let runningHash = 'SEED_L7_TO_L0';

  for (const gene of EIGHT_CRAFT_CHROMOSOME) {
    const matching = chain.filter((c) => c.layer === gene.layer || c.craftOpcode === gene.opcode);
    const layerInput = `${runningHash}|${gene.layer}|${gene.opcodeHex}|${matching
      .map((c) => `${c.idx}:${c.tag}:${c.seal32.toString(16)}`)
      .join(',')}`;
    runningHash = fnv1a64Hex(layerInput);
    layers.push({
      layer: gene.layer,
      craftId: gene.id,
      opcodeHex: gene.opcodeHex,
      cellCount: matching.length,
      digestHex: runningHash,
    });
  }

  return {
    rootMerkle64: runningHash,
    layers,
    chainLength: chain.length,
  };
}

// ---------------------------------------------------------------------------
// Exactly-once replay watermark (organelle_apply_once)
// ---------------------------------------------------------------------------
export interface ReplayWatermarkState {
  highWaterId: number;
  accepted: number;
  replayed: number;
}

export function verifyOrganelleReplayWatermark(
  state: ReplayWatermarkState,
  eventId: number
): { accepted: boolean; reason: 'applied' | 'replayed_duplicate'; next: ReplayWatermarkState } {
  const id = eventId >>> 0;
  if (id > state.highWaterId) {
    return {
      accepted: true,
      reason: 'applied',
      next: {
        highWaterId: id,
        accepted: state.accepted + 1,
        replayed: state.replayed,
      },
    };
  }
  return {
    accepted: false,
    reason: 'replayed_duplicate',
    next: {
      highWaterId: state.highWaterId,
      accepted: state.accepted,
      replayed: state.replayed + 1,
    },
  };
}
