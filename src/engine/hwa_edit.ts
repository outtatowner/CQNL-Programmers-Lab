/**
 * Pure-logic HWA Edit Mode projection engine.
 *
 * Unifies the landing-page `5D -> 4D -> 3D -> 2D -> 1D` self[256] manifold
 * with the terminal `quadbit || ()` atomic nibble & empty-unit layer, bound
 * live to the ESP32-S3 IDE state so every layer is inspectable and editable.
 */

import { fnv1a32, hex32 } from './cqnl';
import {
  Q16_BAN3,
  buildSelfContainer,
  kleeneLabel,
  type KleeneAtom,
  type ManifoldDim,
  type SelfContainer,
} from './manifold';
import { validateWidgetPins } from './cqnl_native';
import type { Datastore6nfDiskState } from './datastore_6nf';
import { getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';

export type HwaEditDim = ManifoldDim | 'quadbit';

export interface QuadbitState {
  /** 4-bit unsigned value (0..15). */
  nibble: number;
  /** True when projecting through the empty unit `()` instead of a live quadbit. */
  isUnitEmpty: boolean;
  /** Enforce BAN3 sanctuary clamp |x| <= 0x7000 on projected value. */
  ban3Clamped: boolean;
  /** Kleene trit derived from the nibble (0 | 1 | U). */
  kleene: KleeneAtom;
  /** Exact bit array [b3, b2, b1, b0] (MSB first). */
  bits: [0 | 1, 0 | 1, 0 | 1, 0 | 1];
  /** Uppercase hex string e.g. "0x5" or "()". */
  hexLabel: string;
  /** Binary literal e.g. "0101" or "()". */
  binLabel: string;
  /** Q16.16 signed projection under optional BAN3 clamp. */
  q16Value: number;
  /** Compact symbolic equation shown in the cascade bar. */
  symbolExpr: string;
}

export interface HwaStageSummary {
  id: HwaEditDim;
  shortLabel: string;
  title: string;
  principle: string;
  countLabel: string;
  metric: string;
  seal: number;
  sealHex: string;
  hasWarning: boolean;
  empty: boolean;
}

export interface HwaCascadeInput {
  appName: string;
  ideaPrompt: string;
  config: Esp32BoardConfig;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  lispCode: string;
  asmLines: string[];
  cycles: number;
  heapCells: number;
  vmOutput: string[];
  disk: Datastore6nfDiskState;
  fsmStateId: string;
  checksumHex: string;
  quadbitNibble: number;
  isUnitEmpty: boolean;
  ban3Clamped: boolean;
  cycleDepth: number;
}

export interface HwaCascadeModel {
  query: string;
  container: SelfContainer;
  quadbit: QuadbitState;
  stages: HwaStageSummary[];
  cascadeSeal: number;
  cascadeSealHex: string;
  hardwareWidgets: QtCanvasWidget[];
  uiWidgets: QtCanvasWidget[];
  unsafePinWidgetIds: string[];
  activeAtomCount: number;
  closedFactumCount: number;
  screenOccupancyPct: number;
  isEmptyApp: boolean;
}

export const HWA_STAGE_ORDER: ReadonlyArray<HwaEditDim> = [
  '5d',
  '4d',
  '3d',
  '2d',
  '1d',
  'quadbit',
];

export const QUADBIT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  nibble: number;
  isUnitEmpty: boolean;
  ban3Clamped: boolean;
  note: string;
}> = [
  { id: 'unit', label: '()', nibble: 0x0, isUnitEmpty: true, ban3Clamped: true, note: 'Empty unit seed' },
  { id: 'zero', label: '0x0', nibble: 0x0, isUnitEmpty: false, ban3Clamped: true, note: 'Cleared nibble' },
  { id: 'ban3', label: '0x7', nibble: 0x7, isUnitEmpty: false, ban3Clamped: true, note: 'BAN3 7/16 cap' },
  { id: 'sync', label: '0xA', nibble: 0xa, isUnitEmpty: false, ban3Clamped: true, note: '1010 alternating' },
  { id: 'max', label: '0xF', nibble: 0xf, isUnitEmpty: false, ban3Clamped: false, note: 'Full 4-bit mask' },
];

export function clampNibble(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(15, Math.trunc(value))) & 0xf;
}

export function describeQuadbit(
  nibbleInput: number,
  isUnitEmpty: boolean,
  ban3Clamped: boolean
): QuadbitState {
  const nibble = isUnitEmpty ? 0 : clampNibble(nibbleInput);
  const bits: [0 | 1, 0 | 1, 0 | 1, 0 | 1] = [
    ((nibble >> 3) & 1) as 0 | 1,
    ((nibble >> 2) & 1) as 0 | 1,
    ((nibble >> 1) & 1) as 0 | 1,
    (nibble & 1) as 0 | 1,
  ];
  const hexDigit = nibble.toString(16).toUpperCase();
  const binLabel = isUnitEmpty ? '()' : bits.join('');
  const hexLabel = isUnitEmpty ? '()' : `0x${hexDigit}`;

  // Map 4-bit nibble into Q16.16 fraction of UNITY, then clamp to BAN3 (0x7000) when enabled
  const rawQ16 = Math.round((nibble / 15) * 0x0000ffff);
  const q16Value = isUnitEmpty ? 0 : ban3Clamped ? Math.min(rawQ16, Q16_BAN3) : rawQ16;

  // Derive Kleene (0|1|U) atomic state: () or 0x0 -> 0, 0x1..0x7 -> 1, >= 0x8 (high bit) -> U
  const kleene: KleeneAtom = isUnitEmpty || nibble === 0 ? 0 : nibble >= 8 ? 2 : 1;
  const symbolExpr = isUnitEmpty
    ? 'quadbit || () => ()'
    : `quadbit(0b${binLabel}) || () => ${hexLabel}`;

  return {
    nibble,
    isUnitEmpty,
    ban3Clamped,
    kleene,
    bits,
    hexLabel,
    binLabel,
    q16Value,
    symbolExpr,
  };
}

export function toggleQuadbitBit(nibbleInput: number, bitIndexFromMsb: 0 | 1 | 2 | 3): number {
  const nibble = clampNibble(nibbleInput);
  const shift = 3 - bitIndexFromMsb;
  return (nibble ^ (1 << shift)) & 0xf;
}

export function parseQuadbitHex(raw: string): { ok: true; nibble: number; isUnitEmpty: boolean } | { ok: false } {
  const trimmed = raw.trim();
  if (trimmed === '()' || trimmed === '') {
    return { ok: true, nibble: 0, isUnitEmpty: true };
  }
  const normalized = trimmed.replace(/^0x/i, '').replace(/^#/i, '');
  if (!/^[0-9a-fA-F]$/.test(normalized)) {
    return { ok: false };
  }
  return { ok: true, nibble: parseInt(normalized, 16) & 0xf, isUnitEmpty: false };
}

export function buildManifoldQueryFromApp(input: {
  appName: string;
  ideaPrompt: string;
  widgetsCount: number;
  lispCode: string;
  quadbit: QuadbitState;
}): string {
  const prompt = input.ideaPrompt.trim();
  const base =
    prompt.length > 0
      ? prompt.slice(0, 32)
      : input.widgetsCount > 0 || input.appName.trim() !== 'Empty () App'
        ? input.appName.trim().slice(0, 28)
        : '()';

  if (input.quadbit.isUnitEmpty && base === '()') {
    return '()';
  }
  const qTag = input.quadbit.isUnitEmpty ? '()' : `qb:${input.quadbit.hexLabel}`;
  const lispHint = input.lispCode.replace(/\s+/g, ' ').trim().slice(0, 18);
  return `${base} | ${qTag}${lispHint && base !== '()' ? ` | ${lispHint}` : ''}`;
}

export function computeHwaCascade(input: HwaCascadeInput): HwaCascadeModel {
  const quadbit = describeQuadbit(input.quadbitNibble, input.isUnitEmpty, input.ban3Clamped);
  const query = buildManifoldQueryFromApp({
    appName: input.appName,
    ideaPrompt: input.ideaPrompt,
    widgetsCount: input.widgets.length,
    lispCode: input.lispCode,
    quadbit,
  });

  const container = buildSelfContainer(query, input.cycleDepth);

  const hardwareWidgets = input.widgets.filter(
    (w) => Boolean(w.partId) || (Array.isArray(w.pins) && w.pins.length > 0)
  );
  const uiWidgets = input.widgets.filter(
    (w) => !(Boolean(w.partId) || (Array.isArray(w.pins) && w.pins.length > 0))
  );

  const unsafePinWidgetIds = hardwareWidgets
    .filter((w) => !validateWidgetPins(w.pins ?? []).isSafe)
    .map((w) => w.id);

  const activeAtomCount = input.disk.atoms.filter((a) => a.validToEpoch === null).length;
  const closedFactumCount = input.disk.atoms.filter((a) => a.validToEpoch !== null).length;

  const dispMeta = getEsp32Profile(input.config.profile);
  const screenW = dispMeta.hasScreen ? dispMeta.width : 240;
  const screenH = dispMeta.hasScreen ? dispMeta.height : 240;
  const totalPx = Math.max(1, screenW * screenH);
  const coveredPx = input.widgets.reduce((acc, w) => acc + Math.max(0, w.w * w.h), 0);
  const screenOccupancyPct = Math.min(100, Math.round((coveredPx / totalPx) * 100));

  const lispLineCount = input.lispCode
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith(';')).length;

  const seal5d = container.dimSummary['5d'].seal;
  const seal4d = fnv1a32(`4d:${activeAtomCount}:${closedFactumCount}:${input.fsmStateId}`, container.dimSummary['4d'].seal);
  const seal3d = fnv1a32(
    `3d:${hardwareWidgets.map((w) => `${w.id}:${(w.pins ?? []).join(',')}`).join('|')}`,
    container.dimSummary['3d'].seal
  );
  const seal2d = fnv1a32(
    `2d:${input.widgets.map((w) => `${w.id}@${w.x},${w.y},${w.w},${w.h}`).join('|')}`,
    container.dimSummary['2d'].seal
  );
  const seal1d = fnv1a32(`1d:${input.checksumHex}:${input.asmLines.length}`, container.dimSummary['1d'].seal);
  const sealQb = fnv1a32(
    `qb:${quadbit.hexLabel}:${quadbit.ban3Clamped ? 'B' : 'U'}:${kleeneLabel(quadbit.kleene)}`,
    container.containerSeal
  );

  const cascadeSeal = fnv1a32(
    `${seal5d}:${seal4d}:${seal3d}:${seal2d}:${seal1d}:${sealQb}`,
    container.containerSeal
  );

  const stages: HwaStageSummary[] = [
    {
      id: '5d',
      shortLabel: '5D',
      title: 'Manifold & App',
      principle: 'Penrose 5-fold + Φ⁰..Φ⁴ jet',
      countLabel: `${container.count}/${container.capacity}`,
      metric: `${input.config.profile} · ${input.config.spiMhz}MHz`,
      seal: seal5d,
      sealHex: hex32(seal5d),
      hasWarning: false,
      empty: input.widgets.length === 0 && input.ideaPrompt.trim().length === 0,
    },
    {
      id: '4d',
      shortLabel: '4D',
      title: '6NF & FSM Time',
      principle: 'S³ hypersphere · bi-temporal epochs',
      countLabel: `${activeAtomCount}D/${closedFactumCount}F`,
      metric: `${input.fsmStateId} · ${input.handlers.length} hdl`,
      seal: seal4d,
      sealHex: hex32(seal4d),
      hasWarning: false,
      empty: activeAtomCount === 0 && input.handlers.length === 0,
    },
    {
      id: '3d',
      shortLabel: '3D',
      title: 'HW & GPIO Spatial',
      principle: '30-bit Morton Z · safe pins',
      countLabel: `${hardwareWidgets.length} hw`,
      metric: unsafePinWidgetIds.length > 0 ? `${unsafePinWidgetIds.length} unsafe pin` : 'GPIO safe',
      seal: seal3d,
      sealHex: hex32(seal3d),
      hasWarning: unsafePinWidgetIds.length > 0,
      empty: hardwareWidgets.length === 0,
    },
    {
      id: '2d',
      shortLabel: '2D',
      title: 'Qt<T> Surface',
      principle: '32-bit Morton · /dev/fb1 plane',
      countLabel: `${input.widgets.length} el`,
      metric: `${screenOccupancyPct}% fill · ${screenW}×${screenH}`,
      seal: seal2d,
      sealHex: hex32(seal2d),
      hasWarning: false,
      empty: input.widgets.length === 0,
    },
    {
      id: '1d',
      shortLabel: '1D',
      title: 'Lisp ↔ ASM Line',
      principle: '2-NN continuum · opcode stream',
      countLabel: `${input.asmLines.length} ops`,
      metric: `${lispLineCount} ln · ${input.cycles} cyc`,
      seal: seal1d,
      sealHex: hex32(seal1d),
      hasWarning: false,
      empty: lispLineCount === 0 && input.asmLines.length === 0,
    },
    {
      id: 'quadbit',
      shortLabel: 'qb||()',
      title: 'Quadbit || ()',
      principle: '4-bit atomic seed · BAN3 · unit ()',
      countLabel: quadbit.hexLabel,
      metric: `K:${kleeneLabel(quadbit.kleene)} · ${quadbit.ban3Clamped ? 'BAN3' : 'RAW'}`,
      seal: sealQb,
      sealHex: hex32(sealQb),
      hasWarning: false,
      empty: quadbit.isUnitEmpty,
    },
  ];

  const isEmptyApp =
    input.widgets.length === 0 &&
    input.handlers.length === 0 &&
    activeAtomCount === 0 &&
    input.ideaPrompt.trim().length === 0;

  return {
    query,
    container,
    quadbit,
    stages,
    cascadeSeal,
    cascadeSealHex: hex32(cascadeSeal),
    hardwareWidgets,
    uiWidgets,
    unsafePinWidgetIds,
    activeAtomCount,
    closedFactumCount,
    screenOccupancyPct,
    isEmptyApp,
  };
}

/**
 * Emits a concise Lisp seed expression representing the current quadbit || () unit.
 */
export function emitQuadbitLispSeed(quadbit: QuadbitState, appName: string): string {
  const safeName = appName.trim() || 'Empty () App';
  if (quadbit.isUnitEmpty) {
    return `; ${safeName} — quadbit || () unit seed\n(emit 0)`;
  }
  return `; ${safeName} — quadbit ${quadbit.hexLabel} (0b${quadbit.binLabel}) K:${kleeneLabel(quadbit.kleene)}\n(define QB ${quadbit.nibble})\n(define QB_Q16 ${quadbit.q16Value})\n(emit QB)`;
}
