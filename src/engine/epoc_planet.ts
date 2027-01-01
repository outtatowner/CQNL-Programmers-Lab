/**
 * Pure-logic EPOC — EBBE Planet On a Chip Engine
 *
 * Extends the single-entry ESP32 CQNL project model to support concurrent
 * `ebbe_specialist` entry points on one chip. Every specialist owns a dedicated
 * `(core, threadSlot, sealHex)` identity, its own Lisp/ASM entry program, and
 * an exact 64-byte cache-line-aligned `44:16:4` bus frame:
 *
 *   [ 0x00 .. 0x2B ]  44 bytes  Independent per-thread workspace (strictly isolated)
 *   [ 0x2C .. 0x3B ]  16 bytes  Thread self-state vector (aggregated for planet quorum)
 *   [ 0x3C .. 0x3F ]   4 bytes  Thread-binding header (binds active threads, core, epoch, quorum)
 *   ────────────────────────────────────────────────────────────────────────────────
 *   Total: 64 bytes (512 bits) per specialist slot · 256 bytes for a full 4-slot planet
 */

import { hex32 } from './cqnl';
import {
  getBoardMemoryType,
  getEffectiveFlashMb,
  getEffectivePsramMb,
  getEffectiveVddSpiMv,
  getEsp32BoardModule,
  getEsp32Chip,
  type Esp32BoardConfig,
} from './esp32s3';
import { fnv1a64Hex } from './hwa_cons';
import { executeLabCode } from './lab';

export const BUS_WORKSPACE_BYTES = 44;
export const BUS_SELF_STATE_BYTES = 16;
export const BUS_BIND_BYTES = 4;
export const BUS_FRAME_BYTES = BUS_WORKSPACE_BYTES + BUS_SELF_STATE_BYTES + BUS_BIND_BYTES; // 64
export const MAX_EPOC_SPECIALISTS = 4; // Classic 4-bit thread binding mask (0b0001..0b1111)
export const MAX_EPOC_SPECIALISTS_N16R8 = 6; // ESP32-S3 N16R8 (16MB Flash / 8MB OPI PSRAM)
export const MAX_EPOC_SPECIALISTS_P4 = 8; // ESP32-S3 N32R16V & ESP32-P4 8-bit thread binding mask (0x00..0xFF)

export type EpocCoreId = 0 | 1 | 2; // 0 = HP0, 1 = HP1, 2 = LP0 (RISC-V low-power core on P4)
export type EpocThreadSlot = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type EpocQuorumPolicy = 'majority' | 'supermajority' | 'unanimous';

export type EpocThreadStatus = 'IDLE' | 'READY' | 'CONVERGED' | 'FAULT';

export type EpocQuorumStatus = 'IDLE' | 'QUORUM_MET' | 'DEGRADED' | 'SPLIT_BRAIN';

export type EpocPresetId =
  | 'empty'
  | 'quad_planet'
  | 'quorum_reactor'
  | 's3_n16r8_planet'
  | 's3_n32r16v_planet'
  | 'p4_multimedia_planet'
  | 'p4_edge_compute_planet';

export type EpocHardwareTierId =
  | 'classic_sram'
  | 's3_n16r8'
  | 's3_n32r16v'
  | 'p4_n16r16'
  | 'p4_n32r32';

export interface EpocHardwareProfile {
  tierId: EpocHardwareTierId;
  label: string;
  boardBadge: string;
  maxSpecialists: 4 | 6 | 8;
  maxCore: EpocCoreId;
  useBind8: boolean;
  flashMb: number;
  psramMb: number;
  psramArenaBudgetKb: number;
  defaultSpecialistArenaKb: number;
  supportsPsramArenas: boolean;
  supportsLpCore: boolean;
  supportsPpa2dDma: boolean;
  vddSpiMv: 1800 | 3300;
  memoryType: string;
  notes: string;
}

export function getEpocHardwareProfile(config?: Esp32BoardConfig): EpocHardwareProfile {
  if (!config) {
    return {
      tierId: 'classic_sram',
      label: 'Classic SRAM EPOC',
      boardBadge: '4-slot · SRAM',
      maxSpecialists: MAX_EPOC_SPECIALISTS,
      maxCore: 1,
      useBind8: false,
      flashMb: 16,
      psramMb: 0,
      psramArenaBudgetKb: 0,
      defaultSpecialistArenaKb: 0,
      supportsPsramArenas: false,
      supportsLpCore: false,
      supportsPpa2dDma: false,
      vddSpiMv: 3300,
      memoryType: 'qio_qspi',
      notes: 'Classic 4-slot 44:16:4 bus in internal SRAM.',
    };
  }

  const chip = getEsp32Chip(config.chip);
  const mod = getEsp32BoardModule(config.boardModule);
  const flashMb = getEffectiveFlashMb(config);
  const psramMb = getEffectivePsramMb(config);
  const vddSpiMv = getEffectiveVddSpiMv(config);
  const memoryType = getBoardMemoryType(config);

  if (chip.id === 'esp32_p4') {
    const is32 = psramMb >= 32 || mod?.id === 'p4_n32r32';
    return {
      tierId: is32 ? 'p4_n32r32' : 'p4_n16r16',
      label: is32 ? 'ESP32-P4 N32R32 Workstation EPOC' : 'ESP32-P4 N16R16 Edge EPOC',
      boardBadge: is32 ? 'P4 N32R32 · 8-slot · HP0/HP1/LP0' : 'P4 N16R16 · 8-slot · HP0/HP1/LP0',
      maxSpecialists: MAX_EPOC_SPECIALISTS_P4,
      maxCore: 2,
      useBind8: true,
      flashMb,
      psramMb,
      psramArenaBudgetKb: is32 ? 24 * 1024 : 12 * 1024,
      defaultSpecialistArenaKb: is32 ? 2048 : 1024,
      supportsPsramArenas: psramMb > 0,
      supportsLpCore: true,
      supportsPpa2dDma: true,
      vddSpiMv: 3300,
      memoryType: 'qio_hex',
      notes: is32
        ? '8-slot bind8 bus across HP0/HP1/LP0 (400 MHz) with 24 MB isolated Hex PSRAM DMA arenas, PPA 2D-DMA & PIE SIMD.'
        : '8-slot bind8 bus across HP0/HP1/LP0 (400 MHz) with 12 MB isolated Hex PSRAM DMA arenas & Full Qt<T>.',
    };
  }

  if (mod?.id === 's3_n32r16v' || (chip.id === 'esp32_s3' && config.flashMb === 32 && config.psramMb === 16)) {
    return {
      tierId: 's3_n32r16v',
      label: 'ESP32-S3 N32R16V High-Memory EPOC',
      boardBadge: 'N32R16V · 8-slot · 12MB PSRAM · 1.8V',
      maxSpecialists: MAX_EPOC_SPECIALISTS_P4,
      maxCore: 1,
      useBind8: true,
      flashMb: 32,
      psramMb: 16,
      psramArenaBudgetKb: 12 * 1024,
      defaultSpecialistArenaKb: 1024,
      supportsPsramArenas: true,
      supportsLpCore: false,
      supportsPpa2dDma: false,
      vddSpiMv: 1800,
      memoryType: 'opi_opi',
      notes: '8-slot bind8 bus on Dual LX7 SMP with 12 MB isolated Octal PSRAM arenas, 32 MB OPI Flash XIP & Full Qt<T> (1.8V VDD_SPI).',
    };
  }

  if (mod?.id === 's3_n16r8' || (chip.id === 'esp32_s3' && config.flashMb === 16 && config.psramMb === 8)) {
    return {
      tierId: 's3_n16r8',
      label: 'ESP32-S3 N16R8 Octal-PSRAM EPOC',
      boardBadge: 'N16R8 · 6-slot · 6MB PSRAM',
      maxSpecialists: MAX_EPOC_SPECIALISTS_N16R8,
      maxCore: 1,
      useBind8: true,
      flashMb: 16,
      psramMb: 8,
      psramArenaBudgetKb: 6 * 1024,
      defaultSpecialistArenaKb: 512,
      supportsPsramArenas: true,
      supportsLpCore: false,
      supportsPpa2dDma: false,
      vddSpiMv: 3300,
      memoryType: 'qio_opi',
      notes: '6-slot bind8 bus on Dual LX7 SMP with 6 MB isolated Octal PSRAM arenas & 16 MB QIO Flash (3.3V VDD_SPI).',
    };
  }

  return {
    tierId: 'classic_sram',
    label: `${chip.short} Classic EPOC`,
    boardBadge: `${chip.short} · 4-slot · SRAM`,
    maxSpecialists: MAX_EPOC_SPECIALISTS,
    maxCore: (chip.logicalCores ?? chip.cores) >= 3 ? 2 : chip.cores > 1 ? 1 : 0,
    useBind8: false,
    flashMb,
    psramMb,
    psramArenaBudgetKb: 0,
    defaultSpecialistArenaKb: 0,
    supportsPsramArenas: false,
    supportsLpCore: Boolean(chip.hasLpCore),
    supportsPpa2dDma: Boolean(chip.hasPpa2dDma),
    vddSpiMv,
    memoryType,
    notes: '4-slot bind4 44:16:4 bus in internal SRAM (select N16R8, N32R16V, or ESP32-P4 to unlock 6–8 slots & PSRAM arenas).',
  };
}

export function getMaxEpocSpecialists(config?: Esp32BoardConfig): 4 | 6 | 8 {
  return getEpocHardwareProfile(config).maxSpecialists;
}

export function getMaxEpocCore(config?: Esp32BoardConfig): EpocCoreId {
  if (!config) return 1;
  const chip = getEsp32Chip(config.chip);
  if (chip.id === 'esp32_p4' || (chip.logicalCores ?? chip.cores) >= 3) return 2;
  return chip.cores > 1 ? 1 : 0;
}

export interface EpocSpecialist {
  id: string;
  name: string;
  role: string;
  entrySymbol: string;
  core: EpocCoreId;
  threadSlot: EpocThreadSlot;
  enabled: boolean;
  capabilities: string[];
  /** Optional strictly isolated per-specialist PSRAM DMA arena size (KB) for ESP32-P4 workloads. */
  psramArenaKb?: number;
  lispCode: string;
  /** Independent 44-byte private workspace (zero cross-thread sharing). */
  workspace44: number[];
  /** 16-byte self-state vector exported on the :16 bus lane to form quorum. */
  selfState16: number[];
  /** 4-byte thread-binding header exported on the :4 bus lane. */
  bind4: number[];
  /** Cryptographic FNV-1a 64-bit seal over core/thread/entry/workspace/state. */
  sealHex: string;
  /** Last deterministic execution telemetry. */
  status: EpocThreadStatus;
  lastOutput: string;
  lastAsmOps: number;
  lastCycles: number;
  lastError: string | null;
  tickCount: number;
}

export interface EpocPlanet {
  name: string;
  preset: EpocPresetId;
  epoch: number;
  quorumPolicy: EpocQuorumPolicy;
  specialists: EpocSpecialist[];
}

export interface EpocQuorumReport {
  status: EpocQuorumStatus;
  enabledCount: number;
  votesFor: number;
  votesFault: number;
  votesIdle: number;
  requiredVotes: number;
  bindMask4: number;
  bindMaskBin: string;
  quorumVoteMask4: number;
  bindMask8: number;
  bindMask8Bin: string;
  quorumVoteMask8: number;
  totalPsramArenaKb: number;
  workspaceIsolationOk: boolean;
  planetSealHex: string;
  summary: string;
}

export interface EpocBusFrame64 {
  raw: Uint8Array; // length 64
  workspace44: Uint8Array; // slice [0..44)
  selfState16: Uint8Array; // slice [44..60)
  bind4: Uint8Array; // slice [60..64)
}

export interface EpocBusAudit {
  frameLength: number;
  roundTripOk: boolean;
  workspaceBytes: number;
  selfStateBytes: number;
  bindBytes: number;
  threadMask4: number;
  threadMask8: number;
  coreId: number;
  epochByte: number;
  voteByte: number;
  sealTag16: string;
}

// Byte offsets inside the 16-byte self-state vector (lane :16)
export const SELF_OFF_STATUS = 0; // 0=IDLE, 1=READY, 2=CONVERGED, 3=FAULT
export const SELF_OFF_VOTE = 1; // 1=ACK (quorum vote for), 0=ABSTAIN/NACK
export const SELF_OFF_CORE = 2; // pinned core (0|1)
export const SELF_OFF_SLOT = 3; // threadSlot (0..3)
export const SELF_OFF_OUT_I32 = 4; // 4..7 little-endian int32 output
export const SELF_OFF_CYCLES = 8; // 8..9 little-endian uint16 VM cycles
export const SELF_OFF_OPS = 10; // 10..11 little-endian uint16 ASM ops
export const SELF_OFF_EPOCH = 12; // 12..13 little-endian uint16 epoch
export const SELF_OFF_SEAL_CRC16 = 14; // 14..15 little-endian uint16 seal tag

// Byte offsets inside the 4-byte binding lane (lane :4)
export const BIND_OFF_THREAD_MASK = 0; // bitmask of participating threads (bit i = slot i)
export const BIND_OFF_SLOT_CORE = 1; // high nibble=slot, low nibble=core
export const BIND_OFF_EPOCH_LO = 2; // epoch low byte
export const BIND_OFF_QUORUM_FLAGS = 3; // bit0=enabled, bit1=voteFor, bit2=fault, bit3=quorumMet

function statusToCode(status: EpocThreadStatus): number {
  if (status === 'READY') return 1;
  if (status === 'CONVERGED') return 2;
  if (status === 'FAULT') return 3;
  return 0;
}

function codeToStatus(code: number): EpocThreadStatus {
  if (code === 1) return 'READY';
  if (code === 2) return 'CONVERGED';
  if (code === 3) return 'FAULT';
  return 'IDLE';
}

function zeroBytes(len: number): number[] {
  return new Array<number>(len).fill(0);
}

function clampByte(n: number): number {
  return (Math.trunc(n) & 0xff) >>> 0;
}

function writeU16LE(buf: number[], off: number, val: number): void {
  const v = val & 0xffff;
  buf[off] = v & 0xff;
  buf[off + 1] = (v >>> 8) & 0xff;
}

function readU16LE(buf: ReadonlyArray<number> | Uint8Array, off: number): number {
  return ((buf[off] ?? 0) | ((buf[off + 1] ?? 0) << 8)) >>> 0;
}

function writeI32LE(buf: number[], off: number, val: number): void {
  const v = Math.trunc(val) | 0;
  buf[off] = v & 0xff;
  buf[off + 1] = (v >>> 8) & 0xff;
  buf[off + 2] = (v >>> 16) & 0xff;
  buf[off + 3] = (v >>> 24) & 0xff;
}

function readI32LE(buf: ReadonlyArray<number> | Uint8Array, off: number): number {
  return (
    (buf[off] ?? 0) |
    ((buf[off + 1] ?? 0) << 8) |
    ((buf[off + 2] ?? 0) << 16) |
    ((buf[off + 3] ?? 0) << 24)
  );
}

function crc16Simple(text: string): number {
  let c = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    c ^= text.charCodeAt(i);
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1;
    }
  }
  return c & 0xffff;
}

function sanitizeIdent(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'specialist'
  );
}

export function computeSpecialistSeal(spec: {
  core: number;
  threadSlot: number;
  entrySymbol: string;
  lispCode: string;
  workspace44: ReadonlyArray<number>;
  selfState16: ReadonlyArray<number>;
}): string {
  const wsHex = spec.workspace44.map((b) => clampByte(b).toString(16).padStart(2, '0')).join('');
  // Exclude bytes 14..15 (embedded seal tag) to keep seal derivation pure & non-circular
  const ssHex = spec.selfState16
    .slice(0, 14)
    .map((b) => clampByte(b).toString(16).padStart(2, '0'))
    .join('');
  return fnv1a64Hex(
    `EPOC_44_16_4|c=${spec.core}|t=${spec.threadSlot}|sym=${spec.entrySymbol}|src=${spec.lispCode}|ws=${wsHex}|ss=${ssHex}`
  );
}

function refreshBindAndSelfState(
  spec: EpocSpecialist,
  threadMask4: number,
  epoch: number,
  quorumMet: boolean
): EpocSpecialist {
  const outNum = Number.parseInt(spec.lastOutput, 10);
  const outI32 = Number.isFinite(outNum) ? outNum : 0;
  const selfState16 = zeroBytes(BUS_SELF_STATE_BYTES);
  const voteFor = spec.enabled && (spec.status === 'READY' || spec.status === 'CONVERGED');

  selfState16[SELF_OFF_STATUS] = statusToCode(spec.status);
  selfState16[SELF_OFF_VOTE] = voteFor ? 1 : 0;
  selfState16[SELF_OFF_CORE] = spec.core;
  selfState16[SELF_OFF_SLOT] = spec.threadSlot;
  writeI32LE(selfState16, SELF_OFF_OUT_I32, outI32);
  writeU16LE(selfState16, SELF_OFF_CYCLES, spec.lastCycles);
  writeU16LE(selfState16, SELF_OFF_OPS, spec.lastAsmOps);
  writeU16LE(selfState16, SELF_OFF_EPOCH, epoch);

  const sealHex = computeSpecialistSeal({
    core: spec.core,
    threadSlot: spec.threadSlot,
    entrySymbol: spec.entrySymbol,
    lispCode: spec.lispCode,
    workspace44: spec.workspace44,
    selfState16,
  });
  const sealTag = crc16Simple(sealHex);
  writeU16LE(selfState16, SELF_OFF_SEAL_CRC16, sealTag);

  const bind4 = [
    threadMask4 & 0xff,
    ((spec.threadSlot & 0x0f) << 4) | (spec.core & 0x0f),
    epoch & 0xff,
    (spec.enabled ? 0x01 : 0x00) |
      (voteFor ? 0x02 : 0x00) |
      (spec.status === 'FAULT' ? 0x04 : 0x00) |
      (quorumMet ? 0x08 : 0x00),
  ];

  return {
    ...spec,
    selfState16,
    bind4,
    sealHex,
  };
}

export function computePlanetThreadMask4(specialists: ReadonlyArray<EpocSpecialist>): number {
  let mask = 0;
  for (const s of specialists) {
    if (s.enabled && s.threadSlot < 4) mask |= 1 << (s.threadSlot & 3);
  }
  return mask & 0x0f;
}

export function computePlanetThreadMask8(specialists: ReadonlyArray<EpocSpecialist>): number {
  let mask = 0;
  for (const s of specialists) {
    if (s.enabled) mask |= 1 << (s.threadSlot & 7);
  }
  return mask & 0xff;
}

export function requiredQuorumVotes(enabledCount: number, policy: EpocQuorumPolicy): number {
  if (enabledCount <= 0) return 0;
  if (policy === 'unanimous') return enabledCount;
  if (policy === 'supermajority') return Math.ceil((enabledCount * 2) / 3);
  return Math.floor(enabledCount / 2) + 1;
}

/**
 * Checks that no two specialists share the same `workspace44` array reference
 * (strict memory isolation guarantee on the :44 lane) and that PSRAM DMA arenas
 * occupy distinct thread slots (zero cross-slot aliasing on ESP32-P4).
 */
export function verifyWorkspaceIsolation(specialists: ReadonlyArray<EpocSpecialist>): boolean {
  const seen = new Set<object>();
  const seenArenaSlots = new Set<number>();
  for (const s of specialists) {
    if (s.workspace44.length !== BUS_WORKSPACE_BYTES) return false;
    if (seen.has(s.workspace44)) return false;
    seen.add(s.workspace44);
    if ((s.psramArenaKb ?? 0) > 0) {
      if (seenArenaSlots.has(s.threadSlot)) return false;
      seenArenaSlots.add(s.threadSlot);
    }
  }
  return true;
}

export function evaluateEpocQuorum(planet: EpocPlanet): EpocQuorumReport {
  const enabled = planet.specialists.filter((s) => s.enabled);
  const enabledCount = enabled.length;
  const requiredVotes = requiredQuorumVotes(enabledCount, planet.quorumPolicy);
  const bindMask4 = computePlanetThreadMask4(planet.specialists);
  const bindMaskBin = `0b${bindMask4.toString(2).padStart(4, '0')}`;
  const bindMask8 = computePlanetThreadMask8(planet.specialists);
  const bindMask8Bin = `0b${bindMask8.toString(2).padStart(8, '0')}`;

  let votesFor = 0;
  let votesFault = 0;
  let votesIdle = 0;
  let quorumVoteMask4 = 0;
  let quorumVoteMask8 = 0;
  let totalPsramArenaKb = 0;

  for (const s of enabled) {
    totalPsramArenaKb += Math.max(0, s.psramArenaKb ?? 0);
    // Quorum MUST be derived strictly from the :16 self-state lane
    const statusCode = s.selfState16[SELF_OFF_STATUS] ?? 0;
    const voteByte = s.selfState16[SELF_OFF_VOTE] ?? 0;
    if (statusCode === 3) {
      votesFault += 1;
    } else if (voteByte === 1 && (statusCode === 1 || statusCode === 2)) {
      votesFor += 1;
      if (s.threadSlot < 4) quorumVoteMask4 |= 1 << (s.threadSlot & 3);
      quorumVoteMask8 |= 1 << (s.threadSlot & 7);
    } else {
      votesIdle += 1;
    }
  }

  const workspaceIsolationOk = verifyWorkspaceIsolation(planet.specialists);
  const planetSealHex = fnv1a64Hex(
    `PLANET|${planet.name}|e=${planet.epoch}|m=${bindMask8}|q=${quorumVoteMask8}|${planet.specialists
      .map((s) => `${s.threadSlot}:${s.sealHex}`)
      .join(',')}`
  );

  let status: EpocQuorumStatus = 'IDLE';
  if (enabledCount === 0 || (votesFor === 0 && votesFault === 0)) {
    status = 'IDLE';
  } else if (votesFor >= requiredVotes && workspaceIsolationOk) {
    status = 'QUORUM_MET';
  } else if (votesFault > 0 && votesFor > 0) {
    status = 'DEGRADED';
  } else {
    status = 'SPLIT_BRAIN';
  }

  const hasExtendedSlots = planet.specialists.some((s) => s.threadSlot >= 4);
  const maskLabel = hasExtendedSlots ? `8b bind ${bindMask8Bin}` : `4b bind ${bindMaskBin}`;
  const summary =
    status === 'QUORUM_MET'
      ? `Quorum ${votesFor}/${enabledCount} (need ${requiredVotes}) · ${maskLabel} · 44B workspaces isolated`
      : status === 'DEGRADED'
        ? `Degraded quorum ${votesFor}/${enabledCount} (${votesFault} fault) — need ${requiredVotes}`
        : status === 'SPLIT_BRAIN'
          ? `Quorum lost (${votesFor}/${enabledCount} ready, ${votesFault} fault)`
          : `Idle — run threads to populate :16 self-state quorum`;

  return {
    status,
    enabledCount,
    votesFor,
    votesFault,
    votesIdle,
    requiredVotes,
    bindMask4,
    bindMaskBin,
    quorumVoteMask4,
    bindMask8,
    bindMask8Bin,
    quorumVoteMask8,
    totalPsramArenaKb,
    workspaceIsolationOk,
    planetSealHex,
    summary,
  };
}

export function normalizePlanetBusState(planet: EpocPlanet): EpocPlanet {
  const mask8 = computePlanetThreadMask8(planet.specialists);
  const interim = planet.specialists.map((s) => refreshBindAndSelfState(s, mask8, planet.epoch, false));
  const report = evaluateEpocQuorum({ ...planet, specialists: interim });
  const quorumMet = report.status === 'QUORUM_MET';
  const specialists = interim.map((s) => refreshBindAndSelfState(s, mask8, planet.epoch, quorumMet));
  return { ...planet, specialists };
}

function makeSpecialist(input: {
  id: string;
  name: string;
  role: string;
  entrySymbol: string;
  core: EpocCoreId;
  threadSlot: EpocThreadSlot;
  capabilities: string[];
  lispCode: string;
  psramArenaKb?: number;
  enabled?: boolean;
}): EpocSpecialist {
  return {
    id: input.id,
    name: input.name,
    role: input.role,
    entrySymbol: input.entrySymbol,
    core: input.core,
    threadSlot: input.threadSlot,
    enabled: input.enabled ?? true,
    capabilities: [...input.capabilities],
    ...(input.psramArenaKb !== undefined ? { psramArenaKb: input.psramArenaKb } : {}),
    lispCode: input.lispCode,
    workspace44: zeroBytes(BUS_WORKSPACE_BYTES),
    selfState16: zeroBytes(BUS_SELF_STATE_BYTES),
    bind4: zeroBytes(BUS_BIND_BYTES),
    sealHex: '0x0000000000000000',
    status: 'IDLE',
    lastOutput: '',
    lastAsmOps: 0,
    lastCycles: 0,
    lastError: null,
    tickCount: 0,
  };
}

export function createEpocPlanet(
  preset: EpocPresetId = 'empty',
  appName = 'Empty EPOC'
): EpocPlanet {
  if (preset === 'quad_planet') {
    return normalizePlanetBusState({
      name: appName && appName !== 'Empty App' ? `${appName} Planet` : 'EBBE Quad-Core Planet',
      preset,
      epoch: 0,
      quorumPolicy: 'majority',
      specialists: [
        makeSpecialist({
          id: 'spec_sense',
          name: 'sense_core',
          role: 'Sensor ADC & Ultrasonic polling',
          entrySymbol: 'ebbe_entry_sense',
          core: 0,
          threadSlot: 0,
          capabilities: ['sensor.adc', 'sensor.hcsr04', 'bus.44w'],
          lispCode: `;; ebbe_specialist: sense_core (core 0, slot 0)\n(print (+ 20 2))`,
        }),
        makeSpecialist({
          id: 'spec_logic',
          name: 'logic_core',
          role: 'BAN3 control loop & rules',
          entrySymbol: 'ebbe_entry_logic',
          core: 1,
          threadSlot: 1,
          capabilities: ['logic.lisp', 'vm.asm', 'quorum.vote'],
          lispCode: `;; ebbe_specialist: logic_core (core 1, slot 1)\n(print (* 6 7))`,
        }),
        makeSpecialist({
          id: 'spec_ui',
          name: 'ui_core',
          role: 'Qt<T> /dev/fb1 frame compositor',
          entrySymbol: 'ebbe_entry_ui',
          core: 1,
          threadSlot: 2,
          capabilities: ['ui.qt', 'display.spi', 'fb1.draw'],
          lispCode: `;; ebbe_specialist: ui_core (core 1, slot 2)\n(print (+ 100 28))`,
        }),
        makeSpecialist({
          id: 'spec_net',
          name: 'net_core',
          role: 'HTTP / MQTT / ESP-NOW sync',
          entrySymbol: 'ebbe_entry_net',
          core: 0,
          threadSlot: 3,
          capabilities: ['net.http', 'net.mqtt', 'store.6nf'],
          lispCode: `;; ebbe_specialist: net_core (core 0, slot 3)\n(print (- 256 16))`,
        }),
      ],
    });
  }

  if (preset === 'quorum_reactor') {
    return normalizePlanetBusState({
      name: 'Fail-Safe Quorum Reactor',
      preset,
      epoch: 0,
      quorumPolicy: 'supermajority',
      specialists: [
        makeSpecialist({
          id: 'spec_alpha',
          name: 'alpha_probe',
          role: 'Primary thermal monitor',
          entrySymbol: 'ebbe_alpha_entry',
          core: 0,
          threadSlot: 0,
          capabilities: ['sensor.ntc', 'quorum.vote'],
          lispCode: `(print (+ 30 4))`,
        }),
        makeSpecialist({
          id: 'spec_beta',
          name: 'beta_probe',
          role: 'Redundant thermal verifier',
          entrySymbol: 'ebbe_beta_entry',
          core: 1,
          threadSlot: 1,
          capabilities: ['sensor.ntc', 'verify.ban3'],
          lispCode: `(print (+ 17 17))`,
        }),
        makeSpecialist({
          id: 'spec_gamma',
          name: 'gamma_guard',
          role: 'Actuator relay interlock',
          entrySymbol: 'ebbe_gamma_entry',
          core: 0,
          threadSlot: 2,
          capabilities: ['actuator.relay', 'safety.seal'],
          lispCode: `(print (* 2 17))`,
        }),
        makeSpecialist({
          id: 'spec_delta',
          name: 'delta_audit',
          role: '6NF immutable audit logger',
          entrySymbol: 'ebbe_delta_entry',
          core: 1,
          threadSlot: 3,
          capabilities: ['store.6nf', 'quorum.seal'],
          lispCode: `(print (- 40 6))`,
        }),
      ],
    });
  }

  if (preset === 'p4_multimedia_planet') {
    return normalizePlanetBusState({
      name: 'ESP32-P4 Multimedia Planet',
      preset,
      epoch: 0,
      quorumPolicy: 'majority',
      specialists: [
        makeSpecialist({
          id: 'spec_p4_csi',
          name: 'csi_capture',
          role: 'MIPI-CSI + hardware ISP ingest',
          entrySymbol: 'ebbe_entry_csi',
          core: 0,
          threadSlot: 0,
          psramArenaKb: 4096,
          capabilities: ['mipi.csi', 'isp.pipe', 'dma.psram'],
          lispCode: `;; P4 HP0: MIPI-CSI capture\n(print (+ 1280 800))`,
        }),
        makeSpecialist({
          id: 'spec_p4_codec',
          name: 'codec_core',
          role: 'Hardware H.264 / JPEG encode-decode',
          entrySymbol: 'ebbe_entry_codec',
          core: 0,
          threadSlot: 1,
          psramArenaKb: 6144,
          capabilities: ['codec.h264', 'codec.jpeg', 'dma.psram'],
          lispCode: `;; P4 HP0: H.264/JPEG pipeline\n(print (* 30 60))`,
        }),
        makeSpecialist({
          id: 'spec_p4_qt',
          name: 'qt_compositor',
          role: 'Full Qt<T> /dev/fb1 PPA 2D-DMA',
          entrySymbol: 'ebbe_entry_qt_p4',
          core: 1,
          threadSlot: 2,
          psramArenaKb: 4096,
          capabilities: ['ui.qt_full', 'mipi.dsi', 'ppa.2d_dma'],
          lispCode: `;; P4 HP1: Full Qt<T> double-buffered fb1\n(print (+ 1024 600))`,
        }),
        makeSpecialist({
          id: 'spec_p4_audio',
          name: 'audio_dsp',
          role: 'I2S duplex audio + Q16.16 DSP',
          entrySymbol: 'ebbe_entry_audio',
          core: 1,
          threadSlot: 3,
          psramArenaKb: 1024,
          capabilities: ['audio.i2s', 'dsp.q16', 'pie.simd'],
          lispCode: `;; P4 HP1: I2S DSP frame\n(print (* 48 16))`,
        }),
        makeSpecialist({
          id: 'spec_p4_store',
          name: 'store_6nf',
          role: '6NF temporal store & SDMMC archive',
          entrySymbol: 'ebbe_entry_store_p4',
          core: 0,
          threadSlot: 4,
          psramArenaKb: 2048,
          capabilities: ['store.6nf', 'storage.sdmmc', 'quorum.seal'],
          lispCode: `;; P4 HP0: 6NF + SDMMC journal\n(print (+ 512 256))`,
        }),
        makeSpecialist({
          id: 'spec_p4_lp',
          name: 'lp_watchdog',
          role: 'LP0 RISC-V low-power heartbeat',
          entrySymbol: 'ebbe_entry_lp_wd',
          core: 2,
          threadSlot: 5,
          psramArenaKb: 64,
          capabilities: ['core.lp0', 'safety.watchdog', 'quorum.vote'],
          lispCode: `;; P4 LP0: watchdog tick\n(print (+ 1 0))`,
        }),
      ],
    });
  }

  if (preset === 'p4_edge_compute_planet') {
    return normalizePlanetBusState({
      name: 'ESP32-P4 Edge-Compute Planet',
      preset,
      epoch: 0,
      quorumPolicy: 'supermajority',
      specialists: [
        makeSpecialist({
          id: 'spec_ec_pie',
          name: 'pie_infer',
          role: 'PIE SIMD ×8 Q16.16 tensor inference',
          entrySymbol: 'ebbe_entry_pie',
          core: 0,
          threadSlot: 0,
          psramArenaKb: 8192,
          capabilities: ['ai.pie_simd', 'q16.tensor', 'dma.psram'],
          lispCode: `;; P4 HP0: PIE SIMD inference slab\n(print (* 8 256))`,
        }),
        makeSpecialist({
          id: 'spec_ec_sensor',
          name: 'sensor_dma',
          role: 'High-rate ADC/SPI/I2C sensor DMA',
          entrySymbol: 'ebbe_entry_sensor_dma',
          core: 0,
          threadSlot: 1,
          psramArenaKb: 2048,
          capabilities: ['sensor.dma', 'bus.44w', 'i2c.spi'],
          lispCode: `;; P4 HP0: sensor DMA ring\n(print (+ 100 28))`,
        }),
        makeSpecialist({
          id: 'spec_ec_ban3',
          name: 'ban3_guard',
          role: 'BAN3 invariant & safety rail verifier',
          entrySymbol: 'ebbe_entry_ban3',
          core: 1,
          threadSlot: 2,
          psramArenaKb: 512,
          capabilities: ['verify.ban3', 'safety.seal', 'quorum.vote'],
          lispCode: `;; P4 HP1: BAN3 rail check\n(print (- 28672 672))`,
        }),
        makeSpecialist({
          id: 'spec_ec_qt',
          name: 'qt_telemetry',
          role: 'Full Qt<T> multi-pane telemetry UI',
          entrySymbol: 'ebbe_entry_qt_tel',
          core: 1,
          threadSlot: 3,
          psramArenaKb: 4096,
          capabilities: ['ui.qt_full', 'mipi.dsi', 'ppa.2d_dma'],
          lispCode: `;; P4 HP1: telemetry compositor\n(print (+ 800 480))`,
        }),
        makeSpecialist({
          id: 'spec_ec_store',
          name: 'store_6nf',
          role: '6NF immutable audit ledger',
          entrySymbol: 'ebbe_entry_store_ec',
          core: 0,
          threadSlot: 4,
          psramArenaKb: 2048,
          capabilities: ['store.6nf', 'storage.sdmmc', 'quorum.seal'],
          lispCode: `;; P4 HP0: 6NF audit ledger\n(print (+ 64 32))`,
        }),
        makeSpecialist({
          id: 'spec_ec_c6',
          name: 'c6_net_bridge',
          role: 'LP0 ESP32-C6 hosted SDIO radio bridge',
          entrySymbol: 'ebbe_entry_c6_bridge',
          core: 2,
          threadSlot: 5,
          psramArenaKb: 512,
          capabilities: ['core.lp0', 'companion.c6_sdio', 'net.hosted'],
          lispCode: `;; P4 LP0: C6 hosted SDIO bridge\n(print (+ 15 4))`,
        }),
      ],
    });
  }

  if (preset === 's3_n16r8_planet') {
    return normalizePlanetBusState({
      name: appName && appName !== 'Empty App' ? `${appName} N16R8 Planet` : 'ESP32-S3 N16R8 6-Slot Planet',
      preset,
      epoch: 0,
      quorumPolicy: 'majority',
      specialists: [
        makeSpecialist({
          id: 'spec_n16_sense',
          name: 'sense_core',
          role: 'SPI/I2C sensor acquisition & ADC filter',
          entrySymbol: 'ebbe_entry_sense',
          core: 0,
          threadSlot: 0,
          psramArenaKb: 512,
          capabilities: ['sensor.adc', 'bus.44w', 'psram.opi_8mb'],
          lispCode: `;; N16R8 C0: sensor acquisition\n(print (+ 24 2))`,
        }),
        makeSpecialist({
          id: 'spec_n16_logic',
          name: 'logic_core',
          role: 'BAN3 deterministic Lisp/VM control loop',
          entrySymbol: 'ebbe_entry_logic',
          core: 1,
          threadSlot: 1,
          psramArenaKb: 512,
          capabilities: ['logic.lisp', 'vm.asm', 'quorum.vote'],
          lispCode: `;; N16R8 C1: BAN3 control loop\n(print (* 6 7))`,
        }),
        makeSpecialist({
          id: 'spec_n16_ui',
          name: 'ui_fb1',
          role: 'Qt<T> /dev/fb1 strip-DMA compositor',
          entrySymbol: 'ebbe_entry_ui',
          core: 0,
          threadSlot: 2,
          psramArenaKb: 1024,
          capabilities: ['ui.qt', 'fb1.strip_dma', 'psram.opi_8mb'],
          lispCode: `;; N16R8 C0: Qt<T> fb1 frame\n(print (+ 240 240))`,
        }),
        makeSpecialist({
          id: 'spec_n16_store',
          name: 'store_6nf_ring',
          role: 'PSRAM-backed 6NF temporal ring + 16MB QIO SPIFFS',
          entrySymbol: 'ebbe_entry_store',
          core: 1,
          threadSlot: 3,
          psramArenaKb: 1024,
          capabilities: ['store.6nf', 'flash.qio_16mb', 'quorum.seal'],
          lispCode: `;; N16R8 C1: 6NF ring seal\n(print (+ 128 64))`,
        }),
        makeSpecialist({
          id: 'spec_n16_net',
          name: 'radio_mesh',
          role: 'Wi-Fi / BLE 5 peer telemetry bridge',
          entrySymbol: 'ebbe_entry_radio',
          core: 0,
          threadSlot: 4,
          psramArenaKb: 512,
          capabilities: ['net.wifi', 'net.ble', 'peer.mesh'],
          lispCode: `;; N16R8 C0: Wi-Fi/BLE peer sync\n(print (+ 100 16))`,
        }),
        makeSpecialist({
          id: 'spec_n16_guard',
          name: 'watchdog_quorum',
          role: 'Quorum verifier & thermal/voltage guard',
          entrySymbol: 'ebbe_entry_guard',
          core: 1,
          threadSlot: 5,
          psramArenaKb: 512,
          capabilities: ['safety.watchdog', 'quorum.vote', 'vdd_spi.3v3'],
          lispCode: `;; N16R8 C1: quorum verifier\n(print (+ 1 1))`,
        }),
      ],
    });
  }

  if (preset === 's3_n32r16v_planet') {
    return normalizePlanetBusState({
      name: appName && appName !== 'Empty App' ? `${appName} N32R16V Planet` : 'ESP32-S3 N32R16V 8-Slot Planet',
      preset,
      epoch: 0,
      quorumPolicy: 'supermajority',
      specialists: [
        makeSpecialist({
          id: 'spec_n32_sense',
          name: 'sense_array',
          role: 'High-rate sensor DMA + Q16.16 pre-filter',
          entrySymbol: 'ebbe_entry_sense_n32',
          core: 0,
          threadSlot: 0,
          psramArenaKb: 1024,
          capabilities: ['sensor.dma', 'dsp.q16', 'psram.opi_16mb'],
          lispCode: `;; N32R16V C0: sensor DMA\n(print (+ 32 16))`,
        }),
        makeSpecialist({
          id: 'spec_n32_logic',
          name: 'logic_kernel',
          role: 'BAN3 multi-FSM Lisp/Scheme kernel',
          entrySymbol: 'ebbe_entry_logic_n32',
          core: 1,
          threadSlot: 1,
          psramArenaKb: 1024,
          capabilities: ['logic.lisp', 'vm.asm', 'quorum.vote'],
          lispCode: `;; N32R16V C1: BAN3 kernel\n(print (* 8 8))`,
        }),
        makeSpecialist({
          id: 'spec_n32_qt',
          name: 'qt_full_fb1',
          role: 'Full Qt<T> PSRAM double-buffered /dev/fb1',
          entrySymbol: 'ebbe_entry_qt_n32',
          core: 0,
          threadSlot: 2,
          psramArenaKb: 2048,
          capabilities: ['ui.qt_full', 'fb1.psram_double', 'psram.opi_16mb'],
          lispCode: `;; N32R16V C0: Full Qt<T> fb1\n(print (+ 320 240))`,
        }),
        makeSpecialist({
          id: 'spec_n32_flash',
          name: 'opi_flash_xip',
          role: '32 MB OPI Flash XIP asset & firmware vault (1.8V)',
          entrySymbol: 'ebbe_entry_opi_xip',
          core: 1,
          threadSlot: 3,
          psramArenaKb: 2048,
          capabilities: ['flash.opi_32mb', 'vdd_spi.1v8', 'cache.xip'],
          lispCode: `;; N32R16V C1: 32MB OPI vault\n(print (* 32 1024))`,
        }),
        makeSpecialist({
          id: 'spec_n32_6nf',
          name: 'store_6nf_journal',
          role: '6NF temporal datastore + snapshot journal',
          entrySymbol: 'ebbe_entry_store_n32',
          core: 0,
          threadSlot: 4,
          psramArenaKb: 2048,
          capabilities: ['store.6nf', 'quorum.seal', 'psram.opi_16mb'],
          lispCode: `;; N32R16V C0: 6NF journal\n(print (+ 512 256))`,
        }),
        makeSpecialist({
          id: 'spec_n32_net',
          name: 'wifi_ble_hub',
          role: 'Wi-Fi / BLE 5 / HTTP /dev/fb mirror server',
          entrySymbol: 'ebbe_entry_net_n32',
          core: 1,
          threadSlot: 5,
          psramArenaKb: 1024,
          capabilities: ['net.wifi', 'net.ble', 'http.devfb'],
          lispCode: `;; N32R16V C1: HTTP/BLE hub\n(print (+ 80 443))`,
        }),
        makeSpecialist({
          id: 'spec_n32_dsp',
          name: 'audio_dsp_q16',
          role: 'I2S audio & Q16.16 standing-wave DSP',
          entrySymbol: 'ebbe_entry_dsp_n32',
          core: 0,
          threadSlot: 6,
          psramArenaKb: 1024,
          capabilities: ['audio.i2s', 'dsp.q16', 'bus.44w'],
          lispCode: `;; N32R16V C0: Q16 DSP\n(print (* 48 8))`,
        }),
        makeSpecialist({
          id: 'spec_n32_guard',
          name: 'vdd_quorum_guard',
          role: '1.8V VDD_SPI & 8-slot supermajority quorum guard',
          entrySymbol: 'ebbe_entry_guard_n32',
          core: 1,
          threadSlot: 7,
          psramArenaKb: 512,
          capabilities: ['safety.watchdog', 'vdd_spi.1v8', 'quorum.vote'],
          lispCode: `;; N32R16V C1: 1.8V quorum guard\n(print (+ 1800 0))`,
        }),
      ],
    });
  }

  // Default: minimal clean empty planet (1 root specialist slot preserving empty-app start)
  return normalizePlanetBusState({
    name: appName || '()',
    preset: 'empty',
    epoch: 0,
    quorumPolicy: 'majority',
    specialists: [
      makeSpecialist({
        id: 'spec_root',
        name: 'root_specialist',
        role: 'Primary () entry point',
        entrySymbol: 'ebbe_entry_root',
        core: 0,
        threadSlot: 0,
        capabilities: ['core.origin'],
        lispCode: `;; () minimal concurrent entry point\n(print 0)`,
      }),
    ],
  });
}

export function addEpocSpecialist(
  planet: EpocPlanet,
  config: Esp32BoardConfig,
  opts?: { name?: string; role?: string; capabilities?: string[]; lispCode?: string; psramArenaKb?: number }
): EpocPlanet {
  const hw = getEpocHardwareProfile(config);
  const maxSlots = hw.maxSpecialists;
  if (planet.specialists.length >= maxSlots) return planet;
  const usedSlots = new Set(planet.specialists.map((s) => s.threadSlot));
  const candidateSlots: ReadonlyArray<EpocThreadSlot> =
    maxSlots === 8
      ? [0, 1, 2, 3, 4, 5, 6, 7]
      : maxSlots === 6
        ? [0, 1, 2, 3, 4, 5]
        : [0, 1, 2, 3];
  const freeSlot = candidateSlots.find((sl) => !usedSlots.has(sl)) ?? 0;
  const maxCore = getMaxEpocCore(config);
  const core: EpocCoreId =
    maxCore === 2
      ? ((freeSlot % 3) as EpocCoreId)
      : maxCore === 1 && freeSlot % 2 === 1
        ? 1
        : 0;
  const name = sanitizeIdent(opts?.name ?? `specialist_${freeSlot}`);
  const usedArenaKb = planet.specialists.reduce((acc, s) => acc + Math.max(0, s.psramArenaKb ?? 0), 0);
  const remainingArenaKb = Math.max(0, hw.psramArenaBudgetKb - usedArenaKb);
  const autoArenaKb =
    hw.supportsPsramArenas && remainingArenaKb > 0
      ? Math.min(hw.defaultSpecialistArenaKb, remainingArenaKb)
      : undefined;
  const next = makeSpecialist({
    id: `spec_${freeSlot}_${Date.now().toString(36)}`,
    name,
    role: opts?.role ?? 'Concurrent ebbe_specialist worker',
    entrySymbol: `ebbe_entry_${name}`,
    core,
    threadSlot: freeSlot,
    ...(opts?.psramArenaKb !== undefined
      ? { psramArenaKb: opts.psramArenaKb }
      : autoArenaKb !== undefined
        ? { psramArenaKb: autoArenaKb }
        : {}),
    capabilities: opts?.capabilities ?? ['worker.thread', 'bus.44w'],
    lispCode: opts?.lispCode ?? `;; ${name} (slot ${freeSlot})\n(print (+ ${freeSlot + 1} 10))`,
  });
  return normalizePlanetBusState({
    ...planet,
    specialists: [...planet.specialists, next],
  });
}

export interface EpocBoardUpgradeResult {
  planet: EpocPlanet;
  tier: EpocHardwareProfile;
  addedSlots: number;
  allocatedArenaKb: number;
  summary: string;
}

/**
 * Non-destructively upgrades an active EPOC planet to match the selected board
 * hardware tier (N16R8, N32R16V, ESP32-P4 N16R16, or ESP32-P4 N32R32):
 * - Preserves 100% of existing user specialists and Lisp code.
 * - Clamps cores for the target silicon and assigns isolated per-specialist PSRAM arenas.
 * - Appends complementary board-tier specialists (up to the board's slot cap) when headroom exists.
 */
export function upgradeEpocPlanetForBoard(
  planet: EpocPlanet,
  config: Esp32BoardConfig
): EpocBoardUpgradeResult {
  const tier = getEpocHardwareProfile(config);
  const clamped = clampPlanetCoresForChip(planet, config);

  if (!tier.supportsPsramArenas) {
    return {
      planet: clamped,
      tier,
      addedSlots: 0,
      allocatedArenaKb: clamped.specialists.reduce((s, sp) => s + (sp.psramArenaKb ?? 0), 0),
      summary: `${tier.label}: cores aligned to ${tier.maxCore + 1} core(s) (${clamped.specialists.length}/${tier.maxSpecialists} slots).`,
    };
  }

  const tierCapTag =
    tier.tierId === 'p4_n32r32'
      ? 'psram.hex_32mb'
      : tier.tierId === 'p4_n16r16'
        ? 'psram.hex_16mb'
        : tier.tierId === 's3_n32r16v'
          ? 'psram.opi_16mb'
          : 'psram.opi_8mb';

  let budgetLeft = tier.psramArenaBudgetKb;
  const upgradedSpecialists = clamped.specialists.map((sp) => {
    const desired =
      sp.psramArenaKb && sp.psramArenaKb > 0
        ? Math.min(sp.psramArenaKb, budgetLeft)
        : Math.min(tier.defaultSpecialistArenaKb, budgetLeft);
    budgetLeft = Math.max(0, budgetLeft - desired);
    const caps = new Set(sp.capabilities);
    caps.add(tierCapTag);
    if (tier.vddSpiMv === 1800) caps.add('vdd_spi.1v8');
    return {
      ...sp,
      psramArenaKb: desired,
      capabilities: Array.from(caps),
    };
  });

  let nextPlanet = normalizePlanetBusState({
    ...clamped,
    specialists: upgradedSpecialists,
  });

  const existingNames = new Set(nextPlanet.specialists.map((s) => s.name));
  const recommendedAddons: Array<{
    name: string;
    role: string;
    core: EpocCoreId;
    psramArenaKb: number;
    capabilities: string[];
    lispCode: string;
  }> =
    tier.tierId === 'p4_n32r32' || tier.tierId === 'p4_n16r16'
      ? [
          {
            name: 'ppa_qt_compositor',
            role: 'Full Qt<T> double-buffered /dev/fb1 + PPA 2D-DMA',
            core: 1,
            psramArenaKb: tier.tierId === 'p4_n32r32' ? 4096 : 2048,
            capabilities: ['ui.qt_full', 'mipi.dsi', 'ppa.2d_dma', tierCapTag],
            lispCode: `;; P4 HP1: Full Qt<T> PPA 2D-DMA compositor\n(print (+ 1024 600))`,
          },
          {
            name: 'pie_simd_worker',
            role: 'RISC-V PIE SIMD edge-compute & Q16.16 DSP lane',
            core: 0,
            psramArenaKb: tier.tierId === 'p4_n32r32' ? 4096 : 2048,
            capabilities: ['pie.simd', 'dsp.q16', 'dma.psram', tierCapTag],
            lispCode: `;; P4 HP0: PIE SIMD Q16 vector tick\n(print (* 64 16))`,
          },
          {
            name: 'lp0_watchdog',
            role: 'LP0 RISC-V low-power heartbeat & quorum sentinel',
            core: 2,
            psramArenaKb: 128,
            capabilities: ['core.lp0', 'safety.watchdog', 'quorum.vote'],
            lispCode: `;; P4 LP0: low-power watchdog heartbeat\n(print (+ 1 0))`,
          },
        ]
      : tier.tierId === 's3_n32r16v'
        ? [
            {
              name: 'qt_full_fb1',
              role: 'Full Qt<T> 16 MB OPI PSRAM double-buffered /dev/fb1',
              core: 0,
              psramArenaKb: 2048,
              capabilities: ['ui.qt_full', 'fb1.psram_double', 'psram.opi_16mb', 'vdd_spi.1v8'],
              lispCode: `;; N32R16V C0: Full Qt<T> fb1 buffer\n(print (+ 320 240))`,
            },
            {
              name: 'opi_flash_vault',
              role: '32 MB OPI Flash XIP asset & 6NF journal worker (1.8V)',
              core: 1,
              psramArenaKb: 2048,
              capabilities: ['flash.opi_32mb', 'store.6nf', 'vdd_spi.1v8', 'quorum.seal'],
              lispCode: `;; N32R16V C1: 32MB OPI 6NF vault\n(print (+ 32 16))`,
            },
          ]
        : [
            {
              name: 'psram_ring_6nf',
              role: 'N16R8 8 MB Octal PSRAM 6NF ring & telemetry buffer',
              core: 1,
              psramArenaKb: 1024,
              capabilities: ['store.6nf', 'psram.opi_8mb', 'flash.qio_16mb', 'quorum.seal'],
              lispCode: `;; N16R8 C1: Octal PSRAM 6NF ring\n(print (+ 16 8))`,
            },
          ];

  let addedSlots = 0;
  for (const addon of recommendedAddons) {
    if (nextPlanet.specialists.length >= tier.maxSpecialists) break;
    if (existingNames.has(addon.name)) continue;
    const alloc = Math.min(addon.psramArenaKb, budgetLeft);
    budgetLeft = Math.max(0, budgetLeft - alloc);
    nextPlanet = addEpocSpecialist(nextPlanet, config, {
      name: addon.name,
      role: addon.role,
      capabilities: addon.capabilities,
      lispCode: addon.lispCode,
      psramArenaKb: alloc,
    });
    // Pin explicit target core (e.g., LP0 core=2 on ESP32-P4)
    const last = nextPlanet.specialists[nextPlanet.specialists.length - 1];
    if (last && last.core !== addon.core && addon.core <= tier.maxCore) {
      nextPlanet = updateEpocSpecialist(nextPlanet, last.id, { core: addon.core }, config);
    }
    existingNames.add(addon.name);
    addedSlots += 1;
  }

  const allocatedArenaKb = nextPlanet.specialists.reduce(
    (sum, s) => sum + Math.max(0, s.psramArenaKb ?? 0),
    0
  );

  return {
    planet: nextPlanet,
    tier,
    addedSlots,
    allocatedArenaKb,
    summary: `Upgraded EPOC to ${tier.label}: ${nextPlanet.specialists.length}/${tier.maxSpecialists} slots, ${(allocatedArenaKb / 1024).toFixed(1)}/${(tier.psramArenaBudgetKb / 1024).toFixed(0)} MB isolated PSRAM arenas${addedSlots > 0 ? ` (+${addedSlots} board specialist${addedSlots === 1 ? '' : 's'})` : ''}.`,
  };
}

export function removeEpocSpecialist(planet: EpocPlanet, specialistId: string): EpocPlanet {
  if (planet.specialists.length <= 1) return planet;
  return normalizePlanetBusState({
    ...planet,
    specialists: planet.specialists.filter((s) => s.id !== specialistId),
  });
}

export function updateEpocSpecialist(
  planet: EpocPlanet,
  specialistId: string,
  patch: Partial<
    Pick<
      EpocSpecialist,
      'name' | 'role' | 'entrySymbol' | 'core' | 'enabled' | 'capabilities' | 'lispCode' | 'psramArenaKb'
    >
  >,
  config?: Esp32BoardConfig
): EpocPlanet {
  const maxCore: EpocCoreId = config ? getMaxEpocCore(config) : 2;
  const nextSpecialists = planet.specialists.map((s) => {
    if (s.id !== specialistId) return s;
    const clampedCore = (
      patch.core !== undefined ? Math.min(maxCore, Math.max(0, patch.core)) : s.core
    ) as EpocCoreId;
    return {
      ...s,
      ...patch,
      core: clampedCore,
    };
  });
  return normalizePlanetBusState({
    ...planet,
    specialists: nextSpecialists,
  });
}

export function clampPlanetCoresForChip(planet: EpocPlanet, config: Esp32BoardConfig): EpocPlanet {
  const maxCore = getMaxEpocCore(config);
  const changed = planet.specialists.some((s) => s.core > maxCore);
  if (!changed) return planet;
  return normalizePlanetBusState({
    ...planet,
    specialists: planet.specialists.map((s) => ({
      ...s,
      core: (s.core > maxCore ? maxCore : s.core) as EpocCoreId,
    })),
  });
}

/**
 * Writes an isolated snapshot of a specialist's entry execution into its OWN
 * 44-byte workspace (`workspace44`), never touching any sibling thread's buffer.
 */
function populateWorkspace44(
  spec: EpocSpecialist,
  epoch: number,
  outI32: number,
  cycles: number,
  ops: number,
  asmText: string
): number[] {
  const ws = zeroBytes(BUS_WORKSPACE_BYTES);
  // [0..3] Magic tag "EBWS"
  ws[0] = 0x45; // E
  ws[1] = 0x42; // B
  ws[2] = 0x57; // W
  ws[3] = 0x53; // S
  // [4] slot, [5] core, [6..7] epoch
  ws[4] = spec.threadSlot;
  ws[5] = spec.core;
  writeU16LE(ws, 6, epoch);
  // [8..11] last output int32, [12..13] cycles, [14..15] asm ops
  writeI32LE(ws, 8, outI32);
  writeU16LE(ws, 12, cycles);
  writeU16LE(ws, 14, ops);
  // [16..31] 16-byte private name/symbol tag (isolated thread label)
  const sym = spec.entrySymbol.slice(0, 16);
  for (let i = 0; i < 16; i += 1) {
    ws[16 + i] = i < sym.length ? sym.charCodeAt(i) & 0x7f : 0;
  }
  // [32..43] 12-byte ASM fingerprint / private scratchpad
  const fp = fnv1a64Hex(`${spec.id}|${epoch}|${asmText}`);
  for (let i = 0; i < 8; i += 1) {
    const byteHex = fp.slice(2 + i * 2, 4 + i * 2);
    ws[32 + i] = Number.parseInt(byteHex, 16) || 0;
  }
  writeU16LE(ws, 40, spec.tickCount + 1);
  writeU16LE(ws, 42, crc16Simple(asmText));
  return ws;
}

function executeOneSpecialist(
  spec: EpocSpecialist,
  epoch: number,
  config: Esp32BoardConfig
): EpocSpecialist {
  if (!spec.enabled) return { ...spec, workspace44: spec.workspace44.slice() };
  const maxCore = getMaxEpocCore(config);
  const effectiveCore: EpocCoreId = (spec.core > maxCore ? maxCore : spec.core) as EpocCoreId;
  const run = executeLabCode(spec.lispCode, 'lisp');
  const asmOps = run.asm
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith(';')).length;

  if (run.errors.length > 0) {
    const errMsg = run.errors[0].message;
    return {
      ...spec,
      core: effectiveCore,
      status: 'FAULT',
      lastError: errMsg,
      lastAsmOps: asmOps,
      lastCycles: run.cycles,
      tickCount: spec.tickCount + 1,
      workspace44: populateWorkspace44(spec, epoch, 0, run.cycles, asmOps, run.asm),
    };
  }

  const outStr = run.output[run.output.length - 1] ?? '0';
  const outNum = Number.parseInt(outStr, 10);
  const outI32 = Number.isFinite(outNum) ? outNum : 0;

  return {
    ...spec,
    core: effectiveCore,
    status: 'CONVERGED',
    lastOutput: outStr,
    lastAsmOps: asmOps,
    lastCycles: run.cycles,
    lastError: null,
    tickCount: spec.tickCount + 1,
    workspace44: populateWorkspace44(spec, epoch, outI32, run.cycles, asmOps, run.asm),
  };
}

export function runEpocSpecialistStep(
  planet: EpocPlanet,
  specialistId: string,
  config: Esp32BoardConfig
): EpocPlanet {
  const nextEpoch = planet.epoch + 1;
  const nextSpecialists = planet.specialists.map((s) =>
    s.id === specialistId ? executeOneSpecialist(s, nextEpoch, config) : { ...s, workspace44: s.workspace44.slice() }
  );
  return normalizePlanetBusState({
    ...planet,
    epoch: nextEpoch,
    specialists: nextSpecialists,
  });
}

export function runEpocPlanetTick(planet: EpocPlanet, config: Esp32BoardConfig): EpocPlanet {
  const nextEpoch = planet.epoch + 1;
  const nextSpecialists = planet.specialists.map((s) => executeOneSpecialist(s, nextEpoch, config));
  return normalizePlanetBusState({
    ...planet,
    epoch: nextEpoch,
    specialists: nextSpecialists,
  });
}

export function injectSpecialistFault(planet: EpocPlanet, specialistId: string): EpocPlanet {
  const nextSpecialists = planet.specialists.map((s) => {
    if (s.id !== specialistId) return { ...s, workspace44: s.workspace44.slice() };
    const ws = s.workspace44.slice();
    ws[0] = 0xfa; // fault marker in private workspace only
    return {
      ...s,
      status: 'FAULT' as const,
      lastError: 'Simulated fault injected on :16 self-state lane',
      workspace44: ws,
    };
  });
  return normalizePlanetBusState({ ...planet, specialists: nextSpecialists });
}

export function healEpocPlanet(planet: EpocPlanet, config: Esp32BoardConfig): EpocPlanet {
  return runEpocPlanetTick(
    {
      ...planet,
      specialists: planet.specialists.map((s) => ({
        ...s,
        status: s.enabled ? 'READY' : 'IDLE',
        lastError: null,
      })),
    },
    config
  );
}

/**
 * Exact 64-byte `44:16:4` bus frame encoder.
 */
export function encodeBusFrame64(spec: EpocSpecialist): EpocBusFrame64 {
  const raw = new Uint8Array(BUS_FRAME_BYTES);
  for (let i = 0; i < BUS_WORKSPACE_BYTES; i += 1) {
    raw[i] = clampByte(spec.workspace44[i] ?? 0);
  }
  for (let i = 0; i < BUS_SELF_STATE_BYTES; i += 1) {
    raw[BUS_WORKSPACE_BYTES + i] = clampByte(spec.selfState16[i] ?? 0);
  }
  for (let i = 0; i < BUS_BIND_BYTES; i += 1) {
    raw[BUS_WORKSPACE_BYTES + BUS_SELF_STATE_BYTES + i] = clampByte(spec.bind4[i] ?? 0);
  }
  return {
    raw,
    workspace44: raw.subarray(0, BUS_WORKSPACE_BYTES),
    selfState16: raw.subarray(BUS_WORKSPACE_BYTES, BUS_WORKSPACE_BYTES + BUS_SELF_STATE_BYTES),
    bind4: raw.subarray(BUS_WORKSPACE_BYTES + BUS_SELF_STATE_BYTES, BUS_FRAME_BYTES),
  };
}

/**
 * Exact 64-byte `44:16:4` bus frame decoder.
 */
export function decodeBusFrame64(raw: Uint8Array): {
  workspace44: number[];
  selfState16: number[];
  bind4: number[];
  status: EpocThreadStatus;
  voteFor: boolean;
  core: number;
  threadSlot: number;
  outputI32: number;
  cycles: number;
  asmOps: number;
  epoch: number;
  sealTag16: number;
  threadMask4: number;
  threadMask8: number;
} {
  if (raw.length !== BUS_FRAME_BYTES) {
    throw new Error(`Expected ${BUS_FRAME_BYTES}-byte 44:16:4 bus frame, got ${raw.length}`);
  }
  const workspace44 = Array.from(raw.subarray(0, BUS_WORKSPACE_BYTES));
  const selfState16 = Array.from(raw.subarray(BUS_WORKSPACE_BYTES, BUS_WORKSPACE_BYTES + BUS_SELF_STATE_BYTES));
  const bind4 = Array.from(raw.subarray(BUS_WORKSPACE_BYTES + BUS_SELF_STATE_BYTES, BUS_FRAME_BYTES));

  return {
    workspace44,
    selfState16,
    bind4,
    status: codeToStatus(selfState16[SELF_OFF_STATUS] ?? 0),
    voteFor: (selfState16[SELF_OFF_VOTE] ?? 0) === 1,
    core: selfState16[SELF_OFF_CORE] ?? 0,
    threadSlot: selfState16[SELF_OFF_SLOT] ?? 0,
    outputI32: readI32LE(selfState16, SELF_OFF_OUT_I32),
    cycles: readU16LE(selfState16, SELF_OFF_CYCLES),
    asmOps: readU16LE(selfState16, SELF_OFF_OPS),
    epoch: readU16LE(selfState16, SELF_OFF_EPOCH),
    sealTag16: readU16LE(selfState16, SELF_OFF_SEAL_CRC16),
    threadMask4: bind4[BIND_OFF_THREAD_MASK] & 0x0f,
    threadMask8: bind4[BIND_OFF_THREAD_MASK] & 0xff,
  };
}

export function auditBusFrame64(spec: EpocSpecialist): EpocBusAudit {
  const frame = encodeBusFrame64(spec);
  const dec = decodeBusFrame64(frame.raw);
  const wsMatch = dec.workspace44.every((v, i) => v === clampByte(spec.workspace44[i] ?? 0));
  const ssMatch = dec.selfState16.every((v, i) => v === clampByte(spec.selfState16[i] ?? 0));
  const bdMatch = dec.bind4.every((v, i) => v === clampByte(spec.bind4[i] ?? 0));
  return {
    frameLength: frame.raw.length,
    roundTripOk: wsMatch && ssMatch && bdMatch,
    workspaceBytes: frame.workspace44.length,
    selfStateBytes: frame.selfState16.length,
    bindBytes: frame.bind4.length,
    threadMask4: dec.threadMask4,
    threadMask8: dec.threadMask8,
    coreId: dec.core,
    epochByte: dec.bind4[BIND_OFF_EPOCH_LO] ?? 0,
    voteByte: dec.selfState16[SELF_OFF_VOTE] ?? 0,
    sealTag16: `0x${dec.sealTag16.toString(16).toUpperCase().padStart(4, '0')}`,
  };
}

export function formatBytesHex(bytes: ReadonlyArray<number> | Uint8Array, perRow = 16): string {
  const rows: string[] = [];
  for (let i = 0; i < bytes.length; i += perRow) {
    const off = i.toString(16).toUpperCase().padStart(2, '0');
    const chunk = Array.from(bytes.slice(i, i + perRow))
      .map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    rows.push(`${off}: ${chunk}`);
  }
  return rows.join('\n');
}

function escapeCpp(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

/**
 * Generates freestanding zero-moc C++17 header `src/epoc_planet.h` implementing
 * the exact 64-byte `44:16:4` bus, independent per-specialist workspaces,
 * `:16` self-state quorum evaluator, `:4` thread-binding launcher, and
 * FreeRTOS SMP pinning (`#if defined(ARDUINO)`).
 */
export function emitEpocPlanetHeader(planet: EpocPlanet, config: Esp32BoardConfig): string {
  const chip = getEsp32Chip(config.chip);
  const hw = getEpocHardwareProfile(config);
  const mod = getEsp32BoardModule(config.boardModule);
  const quorum = evaluateEpocQuorum(planet);
  const useExtended8 = hw.useBind8 || planet.specialists.some((s) => s.threadSlot >= 4);
  const maxSlots =
    hw.maxSpecialists > MAX_EPOC_SPECIALISTS
      ? hw.maxSpecialists
      : useExtended8
        ? MAX_EPOC_SPECIALISTS_P4
        : MAX_EPOC_SPECIALISTS;
  const specRows = planet.specialists.map((s) => {
    const caps = s.capabilities.join(', ');
    const sealLo = s.sealHex.slice(0, 10);
    const arenaKb = Math.max(0, Math.round(s.psramArenaKb ?? 0));
    return `  { "${escapeCpp(s.id)}", "${escapeCpp(s.name)}", "${escapeCpp(s.entrySymbol)}", ${s.core}u, ${s.threadSlot}u, ${s.enabled ? 'true' : 'false'}, ${sealLo}u, ${arenaKb}u, "${escapeCpp(caps)}" },`;
  });

  const entryDecl = planet.specialists
    .map((s) => `void ${sanitizeIdent(s.entrySymbol)}(BusFrame44_16_4* bus) noexcept;`)
    .join('\n');

  const policyEnum =
    planet.quorumPolicy === 'unanimous'
      ? 'QuorumPolicy::Unanimous'
      : planet.quorumPolicy === 'supermajority'
        ? 'QuorumPolicy::Supermajority'
        : 'QuorumPolicy::Majority';

  return `// ============================================================================
// epoc_planet.h — EPOC (EBBE Planet On a Chip) Concurrent Runtime Header
// Planet: ${escapeCpp(planet.name)} | Target: ${mod ? escapeCpp(mod.label) : chip.label} (${chip.logicalCores ?? chip.cores}C)
// Tier: ${escapeCpp(hw.label)} | Memory: ${hw.flashMb}MB Flash / ${hw.psramMb}MB PSRAM (${hw.memoryType} @ ${hw.vddSpiMv}mV)
// Bus: 44:16:4 (64B exact) | Specialists: ${planet.specialists.length}/${maxSlots} | Bind: ${useExtended8 ? quorum.bindMask8Bin : quorum.bindMaskBin}
// Quorum: ${planet.quorumPolicy.toUpperCase()} (${quorum.votesFor}/${quorum.enabledCount}, need ${quorum.requiredVotes}) | Seal: ${quorum.planetSealHex}
// Zero Q_OBJECT / zero moc / strict per-thread 44B workspace + isolated PSRAM arenas.
// ============================================================================
#pragma once
#include <cstdint>
#include <cstddef>

#if defined(ARDUINO)
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <esp_heap_caps.h>
#endif

namespace cqnl::epoc {

inline constexpr size_t kWorkspaceBytes = 44u;
inline constexpr size_t kSelfStateBytes = 16u;
inline constexpr size_t kBindBytes      = 4u;
inline constexpr size_t kBusFrameBytes  = 64u;
inline constexpr size_t kMaxSpecialists = ${maxSlots}u;
inline constexpr uint8_t kThreadMask4   = ${quorum.bindMask4}u;
inline constexpr uint8_t kThreadMask8   = ${quorum.bindMask8}u;
inline constexpr uint32_t kTotalPsramArenaKb  = ${quorum.totalPsramArenaKb}u;
inline constexpr uint32_t kPsramArenaBudgetKb = ${hw.psramArenaBudgetKb}u;
inline constexpr uint16_t kFlashMb      = ${hw.flashMb}u;
inline constexpr uint16_t kPsramMb      = ${hw.psramMb}u;
inline constexpr uint16_t kVddSpiMv     = ${hw.vddSpiMv}u;
inline constexpr const char* kBoardModule = "${escapeCpp(mod?.id ?? chip.id)}";
inline constexpr const char* kMemoryType  = "${escapeCpp(hw.memoryType)}";
inline constexpr uint16_t kEpochSeed    = ${planet.epoch}u;

enum class QuorumPolicy : uint8_t { Majority = 0, Supermajority = 1, Unanimous = 2 };

// Exact cache-line-aligned 44:16:4 inter-thread bus frame
struct alignas(64) BusFrame44_16_4 {
  uint8_t workspace[kWorkspaceBytes];   // [0x00..0x2B] Independent private 44B thread workspace
  uint8_t self_state[kSelfStateBytes];  // [0x2C..0x3B] Thread self-state exported for quorum
  uint8_t bind[kBindBytes];             // [0x3C..0x3F] 4B thread-binding header (mask, core, epoch, flags)
};

static_assert(sizeof(BusFrame44_16_4) == kBusFrameBytes, "44:16:4 bus frame must equal exactly 64 bytes");

struct SpecialistDescriptor {
  const char* id;
  const char* name;
  const char* entry_symbol;
  uint8_t core_id;       // 0=HP0/C0, 1=HP1/C1, 2=LP0 (RISC-V low-power core on ESP32-P4)
  uint8_t thread_slot;   // 0..3 classic, 0..5 N16R8, 0..7 N32R16V / ESP32-P4
  bool enabled;
  uint32_t seal_lo32;
  uint32_t psram_arena_kb;
  const char* capabilities;
};

static constexpr QuorumPolicy kPlanetPolicy = ${policyEnum};
static constexpr size_t kSpecialistCount = ${planet.specialists.length}u;

static constexpr SpecialistDescriptor EPOC_SPECIALISTS[kSpecialistCount] = {
${specRows.join('\n')}
};

// Strictly isolated 44B private workspaces embedded inside each slot's 64B bus frame
inline BusFrame44_16_4 g_bus_frames[kMaxSpecialists] = {};
// Strictly isolated per-specialist PSRAM DMA arena pointers (zero cross-thread aliasing)
inline uint8_t* g_psram_arenas[kMaxSpecialists] = {};

// Forward declarations for concurrent ebbe_specialist entry points
${entryDecl}

// Evaluate planet quorum strictly over the :16 self-state lane bound by :4 mask
inline bool evaluate_quorum(uint8_t bind_mask, QuorumPolicy policy, uint8_t* out_votes_for = nullptr) noexcept {
  uint8_t enabled = 0u;
  uint8_t votes_for = 0u;
  for (uint8_t slot = 0u; slot < kMaxSpecialists; ++slot) {
    if ((bind_mask & (1u << slot)) == 0u) continue;
    ++enabled;
    const uint8_t status = g_bus_frames[slot].self_state[0];
    const uint8_t vote   = g_bus_frames[slot].self_state[1];
    if (vote == 1u && (status == 1u || status == 2u)) {
      ++votes_for;
    }
  }
  if (out_votes_for) *out_votes_for = votes_for;
  if (enabled == 0u) return false;
  uint8_t need = (policy == QuorumPolicy::Unanimous)
    ? enabled
    : (policy == QuorumPolicy::Supermajority)
      ? static_cast<uint8_t>((enabled * 2u + 2u) / 3u)
      : static_cast<uint8_t>(enabled / 2u + 1u);
  return votes_for >= need;
}

inline void epoc_bind_all_threads(uint16_t epoch) noexcept {
  for (size_t i = 0u; i < kSpecialistCount; ++i) {
    const auto& sp = EPOC_SPECIALISTS[i];
    const size_t slot = sp.thread_slot < kMaxSpecialists ? sp.thread_slot : (i % kMaxSpecialists);
    auto& f = g_bus_frames[slot];
    f.self_state[2] = sp.core_id;
    f.self_state[3] = sp.thread_slot;
    f.bind[0] = static_cast<uint8_t>(${useExtended8 ? 'kThreadMask8' : 'kThreadMask4'} & 0xFFu);
    f.bind[1] = static_cast<uint8_t>(((sp.thread_slot & 0x0Fu) << 4u) | (sp.core_id & 0x0Fu));
    f.bind[2] = static_cast<uint8_t>(epoch & 0xFFu);
    f.bind[3] = sp.enabled ? 0x01u : 0x00u;
  }
}

inline void epoc_launch_planet() noexcept {
  epoc_bind_all_threads(kEpochSeed);
#if defined(ARDUINO)
  // Bind each enabled ebbe_specialist to its dedicated core/slot and isolated PSRAM arena
  for (size_t i = 0u; i < kSpecialistCount; ++i) {
    const auto& sp = EPOC_SPECIALISTS[i];
    if (!sp.enabled) continue;
    const size_t slot = sp.thread_slot < kMaxSpecialists ? sp.thread_slot : (i % kMaxSpecialists);
    if (sp.psram_arena_kb > 0u && g_psram_arenas[slot] == nullptr) {
      g_psram_arenas[slot] = static_cast<uint8_t*>(
        heap_caps_malloc(static_cast<size_t>(sp.psram_arena_kb) * 1024u, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT)
      );
    }
    const BaseType_t target_core = (${chip.cores} > 1) ? static_cast<BaseType_t>(sp.core_id & 1u) : 0;
    (void)target_core; // Wire HP0/HP1 via xTaskCreatePinnedToCore; LP0 runs via ulp_riscv coprocessor on P4
  }
#endif
}

} // namespace cqnl::epoc
`;
}

export const EPOC_SPECIALIST_COLORS: ReadonlyArray<string> = [
  '#38BDF8', // slot 0 — sky
  '#A78BFA', // slot 1 — violet
  '#F59E0B', // slot 2 — amber
  '#10B981', // slot 3 — emerald
  '#F43F5E', // slot 4 — rose
  '#22D3EE', // slot 5 — cyan
  '#EAB308', // slot 6 — yellow
  '#84CC16', // slot 7 — lime
];

export type EpocPlanetScope = 'single' | 'planet';

export interface EpocSpecialistMessageEdge {
  id: string;
  fromSlot: EpocThreadSlot;
  toSlot: EpocThreadSlot;
  fromName: string;
  toName: string;
  lane: '16_quorum' | '4_bind' | 'fault_alert';
  label: string;
  colorHex: string;
}

export interface EpocPlanetSpec {
  scope: EpocPlanetScope;
  planetName: string;
  chipId: string;
  chipCores: number;
  totalSpecialists: number;
  enabledCount: number;
  bindMaskBin: string;
  quorumPolicy: EpocQuorumPolicy;
  quorumStatus: EpocQuorumStatus;
  totalBusBytes: number;
  isolatedWorkspaceBytes: number;
  estimatedThreadStackBytes: number;
  aggregatedCapabilities: string[];
  planetSealHex: string;
  summary: string;
}

export function getSpecialistColor(slot: number): string {
  return EPOC_SPECIALIST_COLORS[slot & 7] ?? '#38BDF8';
}

/**
 * Computes inter-specialist messaging links carried over the :16 self-state
 * quorum lane and :4 thread-binding lane between all enabled ebbe_specialists.
 */
export function computeSpecialistMessages(planet: EpocPlanet): EpocSpecialistMessageEdge[] {
  const active = planet.specialists
    .filter((s) => s.enabled)
    .sort((a, b) => a.threadSlot - b.threadSlot);
  if (active.length < 2) return [];

  const edges: EpocSpecialistMessageEdge[] = [];
  for (let i = 0; i < active.length; i += 1) {
    const a = active[i];
    const b = active[(i + 1) % active.length];
    if (active.length === 2 && i === 1) break;
    const hasFault = a.status === 'FAULT' || b.status === 'FAULT';
    const bothConverged = a.status === 'CONVERGED' && b.status === 'CONVERGED';
    edges.push({
      id: `epoc-msg-${a.threadSlot}-${b.threadSlot}`,
      fromSlot: a.threadSlot,
      toSlot: b.threadSlot,
      fromName: a.name,
      toName: b.name,
      lane: hasFault ? 'fault_alert' : bothConverged ? '16_quorum' : '4_bind',
      label: hasFault ? 'FAULT :16' : bothConverged ? 'QUORUM :16' : 'BIND :4',
      colorHex: hasFault ? '#FB7185' : bothConverged ? '#34D399' : '#A78BFA',
    });
  }

  // Opposite cross-bus chords for 4-, 6-, or 8-specialist quorum visibility
  if (active.length >= 4 && active.length % 2 === 0) {
    const half = active.length / 2;
    for (let i = 0; i < half; i += 1) {
      const a = active[i];
      const b = active[i + half];
      const chordFault = a.status === 'FAULT' || b.status === 'FAULT';
      edges.push({
        id: `epoc-diag-${a.threadSlot}-${b.threadSlot}`,
        fromSlot: a.threadSlot,
        toSlot: b.threadSlot,
        fromName: a.name,
        toName: b.name,
        lane: chordFault ? 'fault_alert' : '4_bind',
        label: chordFault ? 'FAULT :16' : 'SYNC :4',
        colorHex: chordFault ? '#FB7185' : '#38BDF8',
      });
    }
  }

  return edges;
}

export function deriveEpocPlanetSpec(
  planet: EpocPlanet,
  config: Esp32BoardConfig,
  extra?: { widgetCount?: number; handlerCount?: number; atomCount?: number }
): EpocPlanetSpec {
  const chip = getEsp32Chip(config.chip);
  const quorum = evaluateEpocQuorum(planet);
  const capSet = new Set<string>();
  for (const s of planet.specialists) {
    if (!s.enabled) continue;
    for (const c of s.capabilities) {
      if (c.trim()) capSet.add(c.trim());
    }
  }
  if ((extra?.widgetCount ?? 0) > 0) capSet.add('ui.qt_widgets');
  if ((extra?.handlerCount ?? 0) > 0) capSet.add('fsm.handlers');
  if ((extra?.atomCount ?? 0) > 0) capSet.add('store.6nf_atoms');

  const scope: EpocPlanetScope =
    quorum.enabledCount > 1 || planet.specialists.length > 1 ? 'planet' : 'single';
  const totalBusBytes = quorum.enabledCount * BUS_FRAME_BYTES;
  const isolatedWorkspaceBytes = quorum.enabledCount * BUS_WORKSPACE_BYTES;
  const estimatedThreadStackBytes = quorum.enabledCount * 4096;

  return {
    scope,
    planetName: planet.name,
    chipId: chip.id,
    chipCores: chip.cores,
    totalSpecialists: planet.specialists.length,
    enabledCount: quorum.enabledCount,
    bindMaskBin: quorum.bindMaskBin,
    quorumPolicy: planet.quorumPolicy,
    quorumStatus: quorum.status,
    totalBusBytes,
    isolatedWorkspaceBytes,
    estimatedThreadStackBytes,
    aggregatedCapabilities: Array.from(capSet).sort(),
    planetSealHex: quorum.planetSealHex,
    summary:
      scope === 'planet'
        ? `EPOC Planet (${quorum.enabledCount}/${planet.specialists.length} bound · ${totalBusBytes}B 44:16:4 bus · ${quorum.status})`
        : `Single () Entry (${quorum.enabledCount}/1 bound · ${totalBusBytes}B 44:16:4 bus)`,
  };
}

/**
 * Projects enabled `ebbe_specialist` threads directly into a 4x4x4x4 voxel cell array
 * so enabling/disabling/adding/removing specialists visibly reshapes the 5D project space.
 * Each specialist occupies its own dedicated row `z = threadSlot`:
 *   x=0: () Origin + Qt<T> UI/Sensor   x=1: Lisp wire   x=2: ASM core   x=3: 6NF / T* seal
 */
export function projectPlanetToVoxelCells(planet: EpocPlanet): number[] {
  const cells = new Array<number>(256).fill(0);
  const put = (t: number, x: number, y: number, z: number, id: number) => {
    cells[((t & 3) << 6) | ((z & 3) << 4) | ((y & 3) << 2) | (x & 3)] = id;
  };

  for (const spec of planet.specialists) {
    if (!spec.enabled) continue;
    const z = spec.threadSlot & 3;
    const isFault = spec.status === 'FAULT';
    const isConverged = spec.status === 'CONVERGED';
    const capsJoined = spec.capabilities.join(' ').toLowerCase();

    // t=0 (CQNL): Origin anchor + primary Qt<T> or Lisp entry
    put(0, 0, 0, z, 1);
    put(0, 0, 1, z, capsJoined.includes('sensor') || capsJoined.includes('ui') ? 2 : 3);
    put(0, 2, 0, z, 1);
    put(0, 2, 1, z, isFault ? 3 : 6);

    // t=1 (EBBE): Qt<T> -> Lisp specialist chain
    put(1, 0, 0, z, 1);
    put(1, 0, 1, z, 2);
    put(1, 1, 0, z, 1);
    put(1, 1, 1, z, 3);
    if (!isFault) {
      put(1, 2, 0, z, 1);
      put(1, 2, 1, z, 6);
    }

    // t=2 (4dOS): Lisp -> ASM compute core (spaced for visible internal tubes)
    put(2, 1, 0, z, 1);
    put(2, 1, 1, z, 3);
    put(2, 2, 0, z, 1);
    put(2, 2, 1, z, 4);
    if (spec.lastAsmOps > 0 || isConverged) {
      put(2, 3, 0, z, 1);
      put(2, 3, 1, z, isFault ? 5 : 6);
    }

    // t=3 (EPOC): 6NF atom store + T* quorum seal beacon (absent when FAULT)
    put(3, 2, 0, z, 1);
    put(3, 2, 1, z, 4);
    put(3, 3, 0, z, 1);
    put(3, 3, 1, z, 5);
    if (!isFault && (isConverged || spec.tickCount === 0)) {
      put(3, 3, 2, z, 6);
    }
  }

  return cells;
}

/**
 * Sets the EPOC project scope at generation time (Single () vs multi-specialist Planet).
 */
export function createPlanetForGeneratedApp(
  appName: string,
  scope: EpocPlanetScope,
  config: Esp32BoardConfig,
  opts?: {
    hasSensors?: boolean;
    hasDisplay?: boolean;
    hasNetwork?: boolean;
    handlerCount?: number;
    lispCode?: string;
  }
): EpocPlanet {
  const chip = getEsp32Chip(config.chip);
  const c1: 0 | 1 = chip.cores > 1 ? 1 : 0;
  const cleanName = appName.trim() || '()';

  if (scope === 'single') {
    return normalizePlanetBusState({
      name: cleanName,
      preset: 'empty',
      epoch: 0,
      quorumPolicy: 'majority',
      specialists: [
        makeSpecialist({
          id: 'spec_root',
          name: 'root_specialist',
          role: `${cleanName} single () entry`,
          entrySymbol: 'ebbe_entry_root',
          core: 0,
          threadSlot: 0,
          capabilities: ['core.origin', 'logic.lisp'],
          lispCode: opts?.lispCode?.trim() || `;; ${cleanName} single entry\n(print 0)`,
        }),
      ],
    });
  }

  const specialists: EpocSpecialist[] = [
    makeSpecialist({
      id: 'spec_sense',
      name: 'sense_core',
      role: opts?.hasSensors ? 'Hardware sensors & GPIO polling' : 'Input event & timer sampler',
      entrySymbol: 'ebbe_entry_sense',
      core: 0,
      threadSlot: 0,
      capabilities: opts?.hasSensors ? ['sensor.io', 'gpio.poll', 'bus.44w'] : ['input.poll', 'bus.44w'],
      lispCode: `;; ebbe_specialist: sense_core\n(print (+ 20 2))`,
    }),
    makeSpecialist({
      id: 'spec_logic',
      name: 'logic_core',
      role: `${opts?.handlerCount ?? 0} FSM handlers & VM rules`,
      entrySymbol: 'ebbe_entry_logic',
      core: c1,
      threadSlot: 1,
      capabilities: ['logic.lisp', 'vm.asm', 'quorum.vote'],
      lispCode: `;; ebbe_specialist: logic_core\n(print (* 6 7))`,
    }),
  ];

  if (opts?.hasDisplay !== false) {
    specialists.push(
      makeSpecialist({
        id: 'spec_ui',
        name: 'ui_core',
        role: 'Qt<T> /dev/fb1 display compositor',
        entrySymbol: 'ebbe_entry_ui',
        core: c1,
        threadSlot: 2,
        capabilities: ['ui.qt', 'display.spi', 'fb1.draw'],
        lispCode: `;; ebbe_specialist: ui_core\n(print (+ 100 28))`,
      })
    );
  }

  specialists.push(
    makeSpecialist({
      id: 'spec_store',
      name: opts?.hasNetwork ? 'net_store_core' : 'store_core',
      role: opts?.hasNetwork ? 'HTTP/MQTT sync & 6NF atom store' : '6NF temporal persistence & quorum seal',
      entrySymbol: opts?.hasNetwork ? 'ebbe_entry_net' : 'ebbe_entry_store',
      core: 0,
      threadSlot: (specialists.length === 3 ? 3 : 2) as 0 | 1 | 2 | 3,
      capabilities: opts?.hasNetwork ? ['net.http', 'store.6nf', 'quorum.seal'] : ['store.6nf', 'quorum.seal'],
      lispCode: `;; ebbe_specialist: store_core\n(print (- 256 16))`,
    })
  );

  return normalizePlanetBusState({
    name: cleanName.endsWith('Planet') ? cleanName : `${cleanName} Planet`,
    preset: 'quad_planet',
    epoch: 0,
    quorumPolicy: 'majority',
    specialists,
  });
}

export function emitEpocPlanetSpecMarkdown(
  spec: EpocPlanetSpec,
  planet: EpocPlanet
): string {
  const rows = planet.specialists
    .map(
      (s) =>
        `| ${s.threadSlot} | \`${s.name}\` | \`${s.entrySymbol}\` | ${s.enabled ? 'BOUND' : 'OFF'} | Core ${s.core} | ${s.status} | \`${s.sealHex.slice(0, 10)}\` | ${s.capabilities.join(', ')} |`
    )
    .join('\n');

  return `# EPOC Planet Specification — ${spec.planetName}

- **Project Scope**: \`${spec.scope.toUpperCase()}\`
- **Target Silicon**: \`${spec.chipId}\` (${spec.chipCores} core${spec.chipCores > 1 ? 's' : ''})
- **Bus Architecture**: \`44:16:4\` (${BUS_FRAME_BYTES}B exact per bound thread · ${spec.totalBusBytes}B total)
- **Thread Bind Mask (:4)**: \`${spec.bindMaskBin}\` (${spec.enabledCount}/${spec.totalSpecialists} bound)
- **Quorum Policy (:16)**: \`${spec.quorumPolicy}\` → **${spec.quorumStatus}**
- **Est. Thread Stack RAM**: ${(spec.estimatedThreadStackBytes / 1024).toFixed(1)} KB
- **Planet Seal**: \`${spec.planetSealHex}\`

## Concurrent \`ebbe_specialist\` Entry Points

| Slot | Specialist | Entry Symbol | State | Core | Quorum | Seal | Capabilities |
|---:|---|---|---|---:|---|---|---|
${rows}

## Aggregated Planet Capabilities

${spec.aggregatedCapabilities.length ? spec.aggregatedCapabilities.map((c) => `- \`${c}\``).join('\n') : '- *(none)*'}
`;
}

export function emitEpocManifestJson(planet: EpocPlanet, config: Esp32BoardConfig): string {
  const chip = getEsp32Chip(config.chip);
  const hw = getEpocHardwareProfile(config);
  const mod = getEsp32BoardModule(config.boardModule);
  const quorum = evaluateEpocQuorum(planet);
  return JSON.stringify(
    {
      schema: 'epoc-planet-44-16-4-v1',
      planetName: planet.name,
      targetChip: chip.id,
      boardModule: mod?.id ?? null,
      hardwareTier: hw.tierId,
      flashMb: hw.flashMb,
      psramMb: hw.psramMb,
      vddSpiMv: hw.vddSpiMv,
      memoryType: hw.memoryType,
      chipCores: chip.logicalCores ?? chip.cores,
      epoch: planet.epoch,
      bus: {
        layout: '44:16:4',
        workspaceBytes: BUS_WORKSPACE_BYTES,
        selfStateBytes: BUS_SELF_STATE_BYTES,
        bindBytes: BUS_BIND_BYTES,
        totalFrameBytes: BUS_FRAME_BYTES,
        maxSpecialists: hw.maxSpecialists,
        bindMask4: quorum.bindMaskBin,
        bindMask8: quorum.bindMask8Bin,
        totalPsramArenaKb: quorum.totalPsramArenaKb,
        psramArenaBudgetKb: hw.psramArenaBudgetKb,
      },
      quorum: {
        policy: planet.quorumPolicy,
        status: quorum.status,
        votesFor: quorum.votesFor,
        votesFault: quorum.votesFault,
        enabledCount: quorum.enabledCount,
        requiredVotes: quorum.requiredVotes,
        workspaceIsolationOk: quorum.workspaceIsolationOk,
        planetSealHex: quorum.planetSealHex,
      },
      specialists: planet.specialists.map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        entrySymbol: s.entrySymbol,
        core: s.core,
        threadSlot: s.threadSlot,
        enabled: s.enabled,
        ...(s.psramArenaKb !== undefined ? { psramArenaKb: s.psramArenaKb } : {}),
        sealHex: s.sealHex,
        capabilities: s.capabilities,
        status: s.status,
        lastOutput: s.lastOutput,
        lastAsmOps: s.lastAsmOps,
        lastCycles: s.lastCycles,
        crc32Preview: hex32(crc16Simple(s.sealHex)),
      })),
    },
    null,
    2
  );
}
