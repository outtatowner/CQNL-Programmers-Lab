/**
 * Pure-logic CQNL 1.0 / 4dOS normative substrate helpers.
 * Ported directly from the attached CQNL codebase:
 *   - A_normative/include/qcnl10.h
 *   - A_normative/src/qcnl10_core.c
 *   - A_normative/include/cqnl_atomic_01u.h
 *   - B_toolchain/covalent_os/include/cqnl_gamma_pacing.h
 *   - F_silicon/cqnl_baremetal_hal/src/cqnl_baremetal_hal.c
 *   - F_silicon/cqnl_rtl_generator/src/cqnl_cvm_core.v
 *   - HOLON_ATTESTATION_2026_11_01.json
 */

export const QCNL10_MAGIC = 0x314c4e51; // "QNL1" LE
export const QCNL10_VERSION_CODE = 0x0100;
export const QCNL10_UNITY = 0x00010000; // 65536
export const QCNL10_HALF = 0x00008000; // 32768
export const QCNL10_SANCTUARY = 0x00007000; // 28672 (BAN3 = 7/16)
export const QCNL10_PERMEABILITY = 0x0000e000; // 57344 (0.875)
export const QCNL10_BANACH_GAMMA = 0x0000f333; // ~0.95
export const QCNL10_LYAP_DELTA = 0x00000100; // 256
export const QCNL10_HOST_MAX_REGS = 16;

export const QCNL10_OPCODES = [
  { name: 'STAS', logical: 0, wire: 0x00, role: 'Identity pre-flight (1 ≡ 1)' },
  { name: 'SADD', logical: 1, wire: 0x01, role: 'Saturating Q16.16 add' },
  { name: 'SSUB', logical: 2, wire: 0x02, role: 'Saturating Q16.16 sub' },
  { name: 'SMUL', logical: 3, wire: 0x03, role: 'Contractive ASR Q16.16 mul' },
  { name: 'LYAP', logical: 4, wire: 0x07, role: 'Energy decay (E -= 0x0100)' },
  { name: 'BOND', logical: 5, wire: 0x0a, role: 'Commit organelle bond' },
  { name: 'THAL', logical: 6, wire: 0x0d, role: 'Thalamic boundary close' },
  { name: 'HALT', logical: 7, wire: 0x0e, role: 'Deterministic terminal halt' },
  { name: 'BAN3', logical: 8, wire: 0x0f, role: 'Sanctuary clamp |x| ≤ 0x7000' },
] as const;

export function fmtHex32(v: number): string {
  return '0x' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function fmtHexByte(v: number): string {
  return (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

/**
 * Exact two's-complement arithmetic right-shift Q16.16 multiply
 * matching `qcnl10_core.c:qcnl10_q16_mul` (NOT trunc-toward-zero).
 * Oracle vector: mul(-1, 1) === -1.
 */
export function q16MulAsr(a: number, b: number): number {
  const prod = BigInt(a | 0) * BigInt(b | 0);
  const shifted = prod >> 16n; // BigInt right-shift is arithmetic (floor toward -inf)
  if (shifted > 0x7fffffffn) return 0x7fffffff;
  if (shifted < -0x80000000n) return -0x80000000;
  return Number(shifted);
}

export function q16AddSat(a: number, b: number): number {
  const s = (a | 0) + (b | 0);
  if (s > 0x7fffffff) return 0x7fffffff;
  if (s < -0x80000000) return -0x80000000;
  return s | 0;
}

export function q16Ban3Clamp(x: number): number {
  if (x > QCNL10_SANCTUARY) return QCNL10_SANCTUARY;
  if (x < -QCNL10_SANCTUARY) return -QCNL10_SANCTUARY;
  return x | 0;
}

/**
 * Exact overflow-safe 16-doubling strict decimal parser matching
 * `qcnl10_core.c:qcnl_parse_q16_strict`.
 * Admits ONLY positive literals quantizing strictly into [1, 65535].
 */
export function parseQ16Strict(
  literal: string
): { ok: true; valueQ16: number } | { ok: false; reason: string } {
  const s = literal.trim();
  if (!s) return { ok: false, reason: 'Empty scale literal' };

  let i = 0;
  if (s[i] === '+') i += 1;
  if (i >= s.length) return { ok: false, reason: 'Missing digits' };
  if (s[i] === '-') return { ok: false, reason: 'Negative scale rejected by strict parser' };
  if (s[i] < '0' || s[i] > '9') {
    return { ok: false, reason: `Non-decimal scale "${s}" rejected (no hex/NaN/Inf)` };
  }

  let whole = 0n;
  while (i < s.length && s[i] >= '0' && s[i] <= '9') {
    whole = whole * 10n + BigInt(s.charCodeAt(i) - 48);
    if (whole > 1n) return { ok: false, reason: `Scale ${s} >= 1.0 (fails |q| < UNITY)` };
    i += 1;
  }

  let frac = 0n;
  let denom = 1n;
  let digits = 0;
  if (i < s.length && s[i] === '.') {
    i += 1;
    while (i < s.length && s[i] >= '0' && s[i] <= '9') {
      if (digits >= 18) return { ok: false, reason: 'Too many fractional digits (>18)' };
      frac = frac * 10n + BigInt(s.charCodeAt(i) - 48);
      denom *= 10n;
      digits += 1;
      i += 1;
    }
    if (digits === 0) return { ok: false, reason: 'Expected digit after decimal point' };
  }

  if (i < s.length && (s[i] === 'f' || s[i] === 'F')) i += 1;
  if (i !== s.length) return { ok: false, reason: `Unexpected trailing character "${s[i]}"` };

  if (whole === 0n && frac === 0n) return { ok: false, reason: 'Zero scale rejected (must be 1..65535 Q16)' };
  if (whole >= 1n || frac >= denom) return { ok: false, reason: `Scale ${s} >= 1.0 (fails |q| < UNITY)` };

  let r = frac;
  let acc = 0n;
  for (let bit = 0; bit < 16; bit += 1) {
    r <<= 1n;
    acc <<= 1n;
    if (r >= denom) {
      r -= denom;
      acc += 1n;
    }
  }
  // Round half away from zero
  if (r > (denom - 1n) / 2n) acc += 1n;

  if (acc === 0n || acc >= 65536n) {
    return {
      ok: false,
      reason: `Quantizes to ${acc === 0n ? '0x00000000' : '0x00010000 (UNITY)'}; outside [1, 65535]`,
    };
  }

  return { ok: true, valueQ16: Number(acc) };
}

export interface QcoBuildResult {
  admitted: boolean;
  reason?: string;
  scalesRaw: string[];
  immsQ16: number[];
  midOp: 'LYAP' | 'BAN3';
  opcodes: string[];
  wireBytes: number[];
  wireHex: string;
  headerHex: string;
  codeHex: string;
  immHex: string;
  registers: number[];
  energyQ16: number;
  stepsRun: number;
  halted: boolean;
}

/**
 * Compiles scale literals into a canonical QCNL 1.0 `.qco` binary image
 * and executes it on the exact Part A VM semantics (`qcnl10_core.c`).
 */
export function buildAndRunQco(
  rawScalesInput: string,
  steps = 3,
  midOp: 'LYAP' | 'BAN3' = 'LYAP'
): QcoBuildResult {
  const parts = rawScalesInput
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return {
      admitted: false,
      reason: 'Provide at least one positive contractive scale (e.g. 0.5, 0.25)',
      scalesRaw: [],
      immsQ16: [],
      midOp,
      opcodes: [],
      wireBytes: [],
      wireHex: '',
      headerHex: '',
      codeHex: '',
      immHex: '',
      registers: [],
      energyQ16: QCNL10_UNITY,
      stepsRun: 0,
      halted: false,
    };
  }

  if (parts.length > QCNL10_HOST_MAX_REGS) {
    return {
      admitted: false,
      reason: `Exceeds QCNL10_HOST_MAX_REGS (${QCNL10_HOST_MAX_REGS})`,
      scalesRaw: parts,
      immsQ16: [],
      midOp,
      opcodes: [],
      wireBytes: [],
      wireHex: '',
      headerHex: '',
      codeHex: '',
      immHex: '',
      registers: [],
      energyQ16: QCNL10_UNITY,
      stepsRun: 0,
      halted: false,
    };
  }

  const immsQ16: number[] = [];
  for (const p of parts) {
    const parsed = parseQ16Strict(p);
    if (!parsed.ok) {
      return {
        admitted: false,
        reason: `A_q16 reject on "${p}": ${parsed.reason}`,
        scalesRaw: parts,
        immsQ16: [],
        midOp,
        opcodes: [],
        wireBytes: [],
        wireHex: '',
        headerHex: '',
        codeHex: '',
        immHex: '',
        registers: [],
        energyQ16: QCNL10_UNITY,
        stepsRun: 0,
        halted: false,
      };
    }
    immsQ16.push(parsed.valueQ16);
  }

  const nRegs = immsQ16.length;
  const opcodes: string[] = ['STAS'];
  const codeBytes: number[] = [0x00]; // STAS
  const midWire = midOp === 'LYAP' ? 0x07 : 0x0f;

  for (let i = 0; i < nRegs; i += 1) {
    opcodes.push('SMUL', midOp);
    codeBytes.push(0x03, midWire);
  }
  opcodes.push('THAL', 'BOND', 'HALT');
  codeBytes.push(0x0d, 0x0a, 0x0e);

  const pushU16Le = (arr: number[], v: number) => {
    arr.push(v & 0xff, (v >>> 8) & 0xff);
  };
  const pushU32Le = (arr: number[], v: number) => {
    arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  };

  const hdrBytes: number[] = [];
  pushU32Le(hdrBytes, QCNL10_MAGIC);
  pushU16Le(hdrBytes, QCNL10_VERSION_CODE);
  pushU16Le(hdrBytes, nRegs);
  pushU16Le(hdrBytes, codeBytes.length);
  pushU16Le(hdrBytes, nRegs);
  pushU32Le(hdrBytes, 0); // reserved == 0

  const immBytes: number[] = [];
  for (const imm of immsQ16) {
    pushU32Le(immBytes, imm);
  }

  const wireBytes = [...hdrBytes, ...codeBytes, ...immBytes];

  // Execute exact Part A VM semantics
  const registers = new Array<number>(nRegs).fill(QCNL10_UNITY);
  let energyQ16 = QCNL10_UNITY;
  const clampedSteps = Math.max(1, Math.min(16, Math.trunc(steps)));

  for (let s = 0; s < clampedSteps; s += 1) {
    let immIdx = 0;
    let regIdx = 0;
    for (let pc = 0; pc < codeBytes.length; pc += 1) {
      const w = codeBytes[pc];
      if (w === 0x03) {
        registers[regIdx] = q16MulAsr(registers[regIdx], immsQ16[immIdx]);
        regIdx += 1;
        immIdx += 1;
      } else if (w === 0x07) {
        energyQ16 = q16AddSat(energyQ16, -QCNL10_LYAP_DELTA);
      } else if (w === 0x0f) {
        for (let bi = 0; bi < regIdx; bi += 1) {
          registers[bi] = q16Ban3Clamp(registers[bi]);
        }
        energyQ16 = q16Ban3Clamp(energyQ16);
      } else if (w === 0x0e) {
        break;
      }
    }
  }

  const toHexStr = (arr: number[]) => arr.map(fmtHexByte).join(' ');
  return {
    admitted: true,
    scalesRaw: parts,
    immsQ16,
    midOp,
    opcodes,
    wireBytes,
    wireHex: toHexStr(wireBytes),
    headerHex: toHexStr(hdrBytes),
    codeHex: toHexStr(codeBytes),
    immHex: toHexStr(immBytes),
    registers,
    energyQ16,
    stepsRun: clampedSteps,
    halted: true,
  };
}

/**
 * Horizon Gamma pacing budget (`cqnl_gamma_pacing.h`).
 */
export function gammaStepBudget(energyQ16: number): number {
  if (energyQ16 <= 0) return 0;
  if (energyQ16 >= 0x0000c000) return 4;
  if (energyQ16 >= 0x00004000) return 2;
  return 1;
}

/**
 * Bare-metal HAL + RTL OP_OSMOSIS simulation (`cqnl_baremetal_hal.c` / `cqnl_cvm_core.v`).
 */
export interface OsmosisAdcResult {
  rawAdc: number;
  clampedAdc: number;
  normalizedQ16: number;
  dampedQ16: number;
  banachViolation: boolean;
  pwmDuty: number;
  gammaBudget: number;
}

export function simulateBaremetalOsmosis(rawAdc: number): OsmosisAdcResult {
  const clampedAdc = Math.max(0, Math.min(4095, Math.trunc(rawAdc)));
  const normalizedQ16 = Math.trunc((clampedAdc * QCNL10_UNITY) / 4095);
  const banachViolation = Math.abs(normalizedQ16) >= QCNL10_UNITY;
  const dampedQ16 = banachViolation
    ? QCNL10_SANCTUARY
    : q16MulAsr(normalizedQ16, QCNL10_PERMEABILITY);
  const actuatorQ16 = Math.max(0, q16MulAsr(dampedQ16, QCNL10_HALF));
  const pwmDuty = Math.min(1000, Math.trunc((actuatorQ16 * 1000) / 65536));
  const gammaBudget = gammaStepBudget(Math.abs(dampedQ16));
  return {
    rawAdc,
    clampedAdc,
    normalizedQ16,
    dampedQ16,
    banachViolation,
    pwmDuty,
    gammaBudget,
  };
}

/**
 * Truthful attestation snapshot matching `HOLON_ATTESTATION_2026_11_01.json`.
 */
export interface HolonGateRow {
  gate: string;
  title: string;
  status: 'PASS' | 'PASS_LIMITED' | 'PARTIAL' | 'CURRENT';
  note: string;
}

export const HOLON_ATTESTATION_GATES: HolonGateRow[] = [
  { gate: 'N', title: 'Normative freeze', status: 'PASS', note: 'Opcode bijection + oracle freeze regression' },
  { gate: 'E', title: 'Frontend parity', status: 'PARTIAL', note: 'Strict Q16 + scale gate; full multi-frontend E2E unproven' },
  { gate: 'I', title: 'Organelle isolation', status: 'PASS_LIMITED', note: 'high_water_id monotonic exactly-once; ring is diagnostic' },
  { gate: 'C', title: 'Projection composition', status: 'PASS', note: 'Composition contract suite green' },
  { gate: 'R', title: 'Independent replay', status: 'PASS_LIMITED', note: 'Observer fixtures + 718 differential self-contained' },
  { gate: 'V', title: 'Formal verification', status: 'PARTIAL', note: 'Mutation smoke green; Lean/lake NOT RUN' },
  { gate: 'A', title: 'Truthful attestation', status: 'CURRENT', note: 'H = N ∧ E ∧ I ∧ C ∧ R ∧ V ∧ A · H = 0 (not closed)' },
];


