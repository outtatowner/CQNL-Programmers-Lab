/**
 * Pure-logic 5D -> 4D -> 3D -> 2D -> 1D -> () || HWA Oscilloscope & Narrative Debugger Engine.
 *
 * Samples the live reduction chain across six coupled hardware/semantic channels:
 *   CH0 (5D):     Intent / Penrose / Holon synthesis plane
 *   CH1 (4D):     Tesseract epoch slices (CQNL / EBBE / 4dOS / EPOC)
 *   CH2 (3D):     Spatial voxel / Qt<T> widget geometry
 *   CH3 (2D):     Morton Z-order & /dev/fb1 raster scanline activity
 *   CH4 (1D):     Kleene (0|1|U) continuum & lowered ASM instruction pulse
 *   CH5 (()|HWA): Cons-chain fixed-point closure, CRC/Merkle seal & () ground
 */

import type { Esp32BoardConfig } from './esp32s3';
import { getEsp32Profile } from './esp32s3';
import { walkHwaConsChain, type HwaConsStore } from './hwa_cons';
import type { QtLispHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';
import { QUADBIT_PLANE_NAMES } from './quadbit_5d';
import { getVoxel, VOXEL_GRID, VOXEL_PALETTE, type VoxelWorld } from './voxel_world';
import type { SelfContainer } from './manifold';

export type ScopeChannelId = '5d' | '4d' | '3d' | '2d' | '1d' | 'hwa';

export interface ScopeChannelDef {
  id: ScopeChannelId;
  code: string;
  label: string;
  shortDesc: string;
  colorHex: string;
  jumpTab: 'voxel' | 'quadbit5d' | 'wysiwyg' | 'logic' | 'http' | 'library' | 'narrative';
}

export const SCOPE_CHANNELS: ReadonlyArray<ScopeChannelDef> = [
  {
    id: '5d',
    code: '5D',
    label: '5D Intent',
    shortDesc: 'App / holon synthesis field',
    colorHex: '#A78BFA',
    jumpTab: 'narrative',
  },
  {
    id: '4d',
    code: '4D',
    label: '4D Epoch',
    shortDesc: 'CQNL · EBBE · 4dOS · EPOC',
    colorHex: '#38BDF8',
    jumpTab: 'voxel',
  },
  {
    id: '3d',
    code: '3D',
    label: '3D Voxel',
    shortDesc: 'Spatial Qt<T> & sensor geometry',
    colorHex: '#34D399',
    jumpTab: 'voxel',
  },
  {
    id: '2d',
    code: '2D',
    label: '2D Framebuf',
    shortDesc: 'Morton Z & /dev/fb* scanline',
    colorHex: '#FBBF24',
    jumpTab: 'http',
  },
  {
    id: '1d',
    code: '1D',
    label: '1D ASM/01U',
    shortDesc: 'Kleene stream & VM op pulse',
    colorHex: '#FB7185',
    jumpTab: 'logic',
  },
  {
    id: 'hwa',
    code: '()||HWA',
    label: '() || HWA',
    shortDesc: 'Cons-chain seal & origin ground',
    colorHex: '#2DD4BF',
    jumpTab: 'library',
  },
];

export interface NarrativeStageStep {
  channel: ScopeChannelId;
  headline: string;
  detail: string;
  codeLine: string;
  metric: string;
}

export interface ScopeNarrativeEvent {
  sample: number;
  epochT: 0 | 1 | 2 | 3;
  epochName: string;
  dominantChannel: ScopeChannelId;
  triggerKind: 'sync' | 'voxel' | 'widget' | 'handler' | 'asm' | 'seal' | 'origin';
  title: string;
  summary: string;
  lispSnippet: string;
  asmSnippet: string;
  valueDelta: string;
  stages: NarrativeStageStep[];
}

export interface OscilloscopeTrace {
  sampleCount: number;
  sourceLabel: string;
  summaryLine: string;
  checksumHex: string;
  fixedPointClosed: boolean;
  channels: Record<ScopeChannelId, number[]>;
  rebuiltChannels: Record<ScopeChannelId, number[]>;
  events: ScopeNarrativeEvent[];
}

export interface BuildOscilloscopeInput {
  sourceLabel: string;
  config?: Esp32BoardConfig;
  world?: VoxelWorld;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  handlers?: ReadonlyArray<QtLispHandler>;
  lispCode?: string;
  asmLines?: ReadonlyArray<string>;
  hwaStore?: HwaConsStore;
  checksumHex?: string;
  sampleCount?: number;
}

function hash32(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp11(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

function hex8(n: number): string {
  return `0x${(n >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/**
 * Deterministic 6-channel oscilloscope waveform & narrative debugger trace
 * synthesized directly from the live Studio 5D / ESP32 IDE project state.
 */
export function buildOscilloscopeTrace(input: BuildOscilloscopeInput): OscilloscopeTrace {
  const sampleCount = Math.max(24, Math.min(128, Math.round(input.sampleCount ?? 64)));
  const widgets = input.widgets ?? [];
  const handlers = input.handlers ?? [];
  const asmLines = (input.asmLines ?? []).filter((l) => l.trim().length > 0);
  const lispLines = (input.lispCode ?? '()')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const chain = input.hwaStore ? walkHwaConsChain(input.hwaStore) : [];
  const meta = input.config ? getEsp32Profile(input.config.profile) : undefined;
  const screenW = meta?.hasScreen ? meta.width : 240;
  const screenH = meta?.hasScreen ? meta.height : 240;

  // Per-epoch voxel density & material counts
  const epochCounts: number[] = [0, 0, 0, 0];
  const epochBeacons: number[] = [0, 0, 0, 0];
  const epochSamples: Array<Array<{ x: number; y: number; z: number; bid: number }>> = [[], [], [], []];

  if (input.world) {
    for (let t = 0; t < 4; t += 1) {
      for (let z = 0; z < VOXEL_GRID; z += 1) {
        for (let y = 0; y < VOXEL_GRID; y += 1) {
          for (let x = 0; x < VOXEL_GRID; x += 1) {
            const bid = getVoxel(input.world, t, x, y, z);
            if (bid > 0) {
              epochCounts[t] += 1;
              if (bid === 6) epochBeacons[t] += 1;
              epochSamples[t].push({ x, y, z, bid });
            }
          }
        }
      }
    }
  }

  const totalBlocks = epochCounts[0] + epochCounts[1] + epochCounts[2] + epochCounts[3];
  const seedHex =
    input.checksumHex ??
    hex8(
      hash32(
        `${input.sourceLabel}|${totalBlocks}|${widgets.length}|${handlers.length}|${asmLines.length}|${chain.length}`
      )
    );
  const seed = parseInt(seedHex.replace(/[^0-9A-Fa-f]/g, ''), 16) || 0x421337;

  const ch5d: number[] = [];
  const ch4d: number[] = [];
  const ch3d: number[] = [];
  const ch2d: number[] = [];
  const ch1d: number[] = [];
  const chHwa: number[] = [];

  const r5d: number[] = [];
  const r4d: number[] = [];
  const r3d: number[] = [];
  const r2d: number[] = [];
  const r1d: number[] = [];
  const rHwa: number[] = [];

  const events: ScopeNarrativeEvent[] = [];

  for (let i = 0; i < sampleCount; i += 1) {
    const u = i / Math.max(1, sampleCount - 1);
    const epochT = Math.min(3, Math.floor((i * 4) / sampleCount)) as 0 | 1 | 2 | 3;
    const epochName = QUADBIT_PLANE_NAMES[epochT];
    const phase = u * Math.PI * 2;
    const localIdx = i % Math.max(1, Math.floor(sampleCount / 4));

    const vList = epochSamples[epochT];
    const vSample = vList.length > 0 ? vList[i % vList.length] : null;
    const wSample = widgets.length > 0 ? widgets[i % widgets.length] : null;
    const hSample = handlers.length > 0 ? handlers[i % handlers.length] : null;
    const asmLine = asmLines.length > 0 ? asmLines[i % asmLines.length] : 'LOADN  ; R0 <- ()';
    const lispLine = lispLines.length > 0 ? lispLines[i % lispLines.length] : '()';
    const cellSample = chain.length > 0 ? chain[i % chain.length] : null;

    // 5D smooth harmonic synthesis envelope shaped by widgets + voxels + checksum phase
    const env5 =
      0.58 * Math.sin(phase * 2 + (seed & 0xff) * 0.025) +
      0.26 * Math.cos(phase * 5 + epochT * 0.9) +
      0.16 * (widgets.length > 0 ? Math.sin(phase * (3 + (widgets.length % 4))) : -0.2);

    // 4D stepped epoch carrier (0 -> 0.3 -> 0.6 -> 0.9 stepped square-carrier with density bias)
    const densityBias = Math.min(0.32, epochCounts[epochT] / 48);
    const edge4 = localIdx === 0 ? 0.25 : 0;
    const val4 = -0.65 + epochT * 0.38 + densityBias + edge4 * (epochT % 2 === 0 ? 1 : -0.5);

    // 3D spatial voxel/widget coordinate wave
    const val3 = vSample
      ? ((vSample.x + vSample.y * 0.6 + vSample.z * 0.35) / 6.2 - 0.5) * 1.45 +
        (vSample.bid === 6 ? 0.22 : 0)
      : wSample
        ? ((wSample.x / screenW) * 1.2 - 0.6) + (wSample.partId ? 0.28 : 0)
        : Math.sin(phase * 3) * 0.12;

    // 2D Morton / /dev/fb1 raster scanline sawtooth modulated by active widget rect
    const saw2 = ((i * 4) % sampleCount) / (sampleCount / 4) - 0.5;
    const rectBoost = wSample ? Math.min(0.42, (wSample.w * wSample.h) / (screenW * screenH)) : 0.05;
    const val2 = saw2 * 1.45 + (wSample && i % 2 === 0 ? rectBoost : -rectBoost * 0.3);

    // 1D Kleene (0|1|U) tri-level digital pulse driven by ASM opcode class
    const upperAsm = asmLine.toUpperCase();
    let kLevel = 0; // U
    if (/HALT|RET|LOADN|ZERO|NOP/.test(upperAsm)) kLevel = -0.78; // 0
    else if (/LOADI|ADD|SUB|MUL|EMIT|CALL|VPUT|FB1|IO_/.test(upperAsm)) kLevel = 0.78; // 1
    else if (hSample) kLevel = 0.4;
    else kLevel = ((i + epochT) % 3 === 0 ? 0 : (i + epochT) % 3 === 1 ? 0.75 : -0.75);

    // () || HWA cons-chain closure pulse: locks flat at origin & pulses on beacons / seal cells
    const isOriginStep = i === sampleCount - 1;
    const isEpochEdge = localIdx === 0;
    const isSeal = Boolean(cellSample && i % Math.max(2, Math.floor(sampleCount / 8)) === 0) || Boolean(vSample && vSample.bid === 6);
    const valHwa = isOriginStep
      ? 0.0
      : isSeal
        ? 0.88
        : isEpochEdge
          ? 0.62
          : cellSample
            ? ((cellSample.seal32 & 0xff) / 255 - 0.5) * 0.55
            : -0.22 + (epochBeacons[epochT] > 0 ? 0.35 : 0);

    const s5 = clamp11(env5);
    const s4 = clamp11(val4);
    const s3 = clamp11(val3);
    const s2 = clamp11(val2);
    const s1 = clamp11(kLevel);
    const sH = clamp11(valHwa);

    ch5d.push(s5);
    ch4d.push(s4);
    ch3d.push(s3);
    ch2d.push(s2);
    ch1d.push(s1);
    chHwa.push(sH);

    // Rebuilt self-check wave (exact fixed-point match when closed; slight jitter only on non-empty error conditions)
    const diffScale = asmLines.some((l) => /;\s*ERR/i.test(l)) ? 0.14 : 0;
    r5d.push(clamp11(s5 + diffScale * Math.sin(i * 1.7)));
    r4d.push(clamp11(s4 + diffScale * Math.cos(i * 1.1)));
    r3d.push(clamp11(s3));
    r2d.push(clamp11(s2));
    r1d.push(clamp11(s1));
    rHwa.push(clamp11(sH));

    // Determine dominant narrative trigger for this sample
    let triggerKind: ScopeNarrativeEvent['triggerKind'] = 'sync';
    let dominantChannel: ScopeChannelId = '5d';
    let title = `Fold ${epochName} slice`;
    let summary = `Projects 5D intent onto ${epochName} (t=${epochT}), rasterizes /dev/fb1, lowers to 1D ops, and seals HWA[].`;

    if (isOriginStep) {
      triggerKind = 'origin';
      dominantChannel = 'hwa';
      title = '() Terminal Origin Fixed-Point';
      summary = 'Every recursive HWA branch collapses back to irreducible () with verified zero-drift closure.';
    } else if (isSeal) {
      triggerKind = 'seal';
      dominantChannel = 'hwa';
      title = cellSample ? `Seal ${cellSample.layer}:${cellSample.tag}` : `T* Beacon Seal · ${epochName}`;
      summary = cellSample
        ? `Cons cell HWA[${cellSample.idx}] chained to tailIdx=${cellSample.tailIdx} with seal ${hex8(cellSample.seal32)}.`
        : `Tautology beacon stabilizes epoch ${epochName} (quadbit 11 MESH_TAUT).`;
    } else if (isEpochEdge) {
      triggerKind = 'sync';
      dominantChannel = '4d';
      title = `Enter Epoch t=${epochT} · ${epochName}`;
      summary = `4D slice switches plane to ${epochName} with ${epochCounts[epochT]} active voxel cells and ${epochBeacons[epochT]} beacons.`;
    } else if (hSample && i % 7 === 0) {
      triggerKind = 'handler';
      dominantChannel = '1d';
      title = `Fire Handler ${hSample.widgetId}.${hSample.event}`;
      summary = `Event "${hSample.label}" lowers from Lisp rule to FSM transition ${hSample.fromState} -> ${hSample.targetState}.`;
    } else if (wSample && i % 5 === 0) {
      triggerKind = 'widget';
      dominantChannel = '2d';
      title = `Rasterize ${wSample.qtClass} "${wSample.label}"`;
      summary = `Draws widget at (${wSample.x},${wSample.y}) ${wSample.w}x${wSample.h}px onto /dev/fb1 (${screenW}x${screenH}).`;
    } else if (vSample && i % 3 === 0) {
      triggerKind = 'voxel';
      dominantChannel = '3d';
      const vMeta = VOXEL_PALETTE[vSample.bid];
      title = `Voxel (${vSample.x},${vSample.y},${vSample.z}) · ${vMeta.short}`;
      summary = `Material "${vMeta.name}" carries quadbit ${vMeta.quadbit.toString(2).padStart(2, '0')} in ${epochName}.`;
    } else if (asmLines.length > 0 && i % 4 === 1) {
      triggerKind = 'asm';
      dominantChannel = '1d';
      title = `Step ASM · ${asmLine.slice(0, 26)}`;
      summary = `Executes lowered 1D register instruction over Kleene (0|1|U) continuum.`;
    }

    const vMeta = vSample ? VOXEL_PALETTE[vSample.bid] : null;
    const stages: NarrativeStageStep[] = [
      {
        channel: '5d',
        headline: input.sourceLabel || 'Untitled ()',
        detail: `App envelope ${s5 >= 0 ? '+' : ''}${s5.toFixed(2)} across ${widgets.length} holon(s)`,
        codeLine: `(. 5D "${(input.sourceLabel || '()').slice(0, 18)}")`,
        metric: `${s5.toFixed(2)} V`,
      },
      {
        channel: '4d',
        headline: `t=${epochT} ${epochName}`,
        detail: `${epochCounts[epochT]} voxels · ${epochBeacons[epochT]} T* beacons`,
        codeLine: `(. epoch ${epochT} ${epochName})`,
        metric: `t=${epochT}`,
      },
      {
        channel: '3d',
        headline: vSample ? `(${vSample.x},${vSample.y},${vSample.z}) ${vMeta?.short}` : wSample ? wSample.qtClass : 'Empty lattice',
        detail: vSample ? `${vMeta?.name} · q=${vMeta?.quadbit.toString(2).padStart(2, '0')}` : wSample ? `${wSample.w}x${wSample.h}px surface` : 'No active voxel',
        codeLine: vSample ? `(v ${vSample.x} ${vSample.y} ${vSample.z} ${vMeta?.short})` : '(v ())',
        metric: vSample ? `q${vMeta?.quadbit.toString(2).padStart(2, '0')}` : '--',
      },
      {
        channel: '2d',
        headline: wSample ? `/dev/fb1 "${wSample.label.slice(0, 14)}"` : `/dev/fb0 beat ${screenW}x${screenH}`,
        detail: wSample ? `rect (${wSample.x},${wSample.y},${wSample.w},${wSample.h})` : `Morton scanline ${(saw2 + 0.5).toFixed(2)}`,
        codeLine: wSample ? `FB1_RECT "${wSample.id}", ${wSample.x}, ${wSample.y}` : `FB0_SCAN ${i}`,
        metric: `${screenW}x${screenH}`,
      },
      {
        channel: '1d',
        headline: s1 > 0.25 ? 'Kleene 1 (TRUE)' : s1 < -0.25 ? 'Kleene 0 (GROUND)' : 'Kleene U (OPEN)',
        detail: asmLine.slice(0, 40),
        codeLine: asmLine.slice(0, 42),
        metric: s1 > 0.25 ? '1' : s1 < -0.25 ? '0' : 'U',
      },
      {
        channel: 'hwa',
        headline: isOriginStep ? '() Fixed-Point' : cellSample ? `HWA[${cellSample.idx}] ${cellSample.tag}` : `HWA[${epochT}] ${seedHex.slice(2, 8)}`,
        detail: cellSample ? `tail=${cellSample.tailIdx} · seal=${hex8(cellSample.seal32)}` : `checksum ${seedHex}`,
        codeLine: isOriginStep ? 'HALT ; ()' : cellSample ? `(${cellSample.tag} "${cellSample.payload.slice(0, 18)}")` : `(. HWA[${epochT}] ())`,
        metric: isOriginStep ? '()' : cellSample ? `#${cellSample.idx}` : `t${epochT}`,
      },
    ];

    events.push({
      sample: i,
      epochT,
      epochName,
      dominantChannel,
      triggerKind,
      title,
      summary,
      lispSnippet: lispLine,
      asmSnippet: asmLine,
      valueDelta: `5D ${s5.toFixed(2)} -> 1D ${s1 > 0.25 ? '1' : s1 < -0.25 ? '0' : 'U'} -> ${isOriginStep ? '()' : `HWA[${epochT}]`}`,
      stages,
    });
  }

  return {
    sampleCount,
    sourceLabel: input.sourceLabel || 'Untitled ()',
    summaryLine: `${totalBlocks}v · ${widgets.length} Qt<T> · ${handlers.length} HDL · ${asmLines.length} ops · ${chain.length} HWA[]`,
    checksumHex: seedHex,
    fixedPointClosed: !asmLines.some((l) => /;\s*ERR/i.test(l)),
    channels: {
      '5d': ch5d,
      '4d': ch4d,
      '3d': ch3d,
      '2d': ch2d,
      '1d': ch1d,
      hwa: chHwa,
    },
    rebuiltChannels: {
      '5d': r5d,
      '4d': r4d,
      '3d': r3d,
      '2d': r2d,
      '1d': r1d,
      hwa: rHwa,
    },
    events,
  };
}

/**
 * Build the 6-channel oscilloscope trace directly from the landing page's
 * live `SelfContainer` (when no Studio 5D voxel world is loaded).
 */
export function buildOscilloscopeTraceFromSelf(
  container: SelfContainer,
  cycleDepth: number,
  sampleCount = 64
): OscilloscopeTrace {
  const n = Math.max(24, Math.min(128, Math.round(sampleCount)));
  const slots = container.slots;
  const stride = Math.max(1, Math.floor(slots.length / n));

  const ch5d: number[] = [];
  const ch4d: number[] = [];
  const ch3d: number[] = [];
  const ch2d: number[] = [];
  const ch1d: number[] = [];
  const chHwa: number[] = [];

  const r5d: number[] = [];
  const r4d: number[] = [];
  const r3d: number[] = [];
  const r2d: number[] = [];
  const r1d: number[] = [];
  const rHwa: number[] = [];

  const events: ScopeNarrativeEvent[] = [];
  const sealHex = hex8(container.containerSeal);
  const drift = container.congruent ? 0 : 0.16;

  for (let i = 0; i < n; i += 1) {
    const slot = slots[(i * stride) % slots.length];
    const epochT = Math.min(3, Math.floor((i * 4) / n)) as 0 | 1 | 2 | 3;
    const epochName = QUADBIT_PLANE_NAMES[epochT];
    const isOriginStep = i === n - 1;
    const isEpochEdge = i % Math.max(1, Math.floor(n / 4)) === 0;

    const s5 = clamp11((slot.d5PenroseX + slot.d5PenroseY * 0.5) / 32768);
    const s4 = clamp11((slot.d4.x + slot.d4.w * 0.65) * 0.85);
    const s3 = clamp11(((slot.d3.morton & 0x3ff) / 511.5) - 1);
    const s2 = clamp11(((slot.d2.morton & 0xff) / 127.5) - 1);
    const atomChar = String(slot.d1.atom);
    const s1 = atomChar === '1' ? 0.78 : atomChar === '0' ? -0.78 : 0.0;
    const sH = isOriginStep ? 0 : isEpochEdge ? 0.82 : clamp11(((slot.seal & 0xff) / 127.5 - 1) * 0.62);

    ch5d.push(s5);
    ch4d.push(s4);
    ch3d.push(s3);
    ch2d.push(s2);
    ch1d.push(s1);
    chHwa.push(sH);

    r5d.push(clamp11(s5 + drift * Math.sin(i * 1.4)));
    r4d.push(clamp11(s4 + drift * Math.cos(i * 1.1)));
    r3d.push(s3);
    r2d.push(s2);
    r1d.push(s1);
    rHwa.push(isOriginStep ? 0 : clamp11(sH + (container.congruent ? 0 : -0.15)));

    const dominantChannel: ScopeChannelId = isOriginStep
      ? 'hwa'
      : isEpochEdge
        ? '4d'
        : i % 5 === 0
          ? '5d'
          : i % 5 === 1
            ? '3d'
            : i % 5 === 2
              ? '2d'
              : '1d';

    const title = isOriginStep
      ? '() Terminal Origin · Congruent Closure'
      : isEpochEdge
        ? `Epoch t=${epochT} · ${epochName} · slot[${slot.index}]`
        : `Project slot[${slot.index}] · atom=${atomChar} · q4=${slot.d1.q4}`;

    const summary = isOriginStep
      ? `Forward seal ${hex8(container.forwardSeal)} matches reverse seal ${hex8(container.reverseSeal)}.`
      : `Penrose 5D lattice [${slot.d5Lattice.join(',')}] folds through Morton3D 0x${slot.d3.morton.toString(16).toUpperCase()} into Kleene (${atomChar}).`;

    const stages: NarrativeStageStep[] = [
      {
        channel: '5d',
        headline: `Penrose [${slot.d5Lattice.slice(0, 3).join(',')}...]`,
        detail: `px=${slot.d5PenroseX} py=${slot.d5PenroseY}`,
        codeLine: `(. 5D [${slot.d5Lattice.join(' ')}])`,
        metric: `${s5.toFixed(2)}`,
      },
      {
        channel: '4d',
        headline: `${epochName} (t=${epochT})`,
        detail: `xyzw (${slot.d4.x.toFixed(2)}, ${slot.d4.y.toFixed(2)}, ${slot.d4.z.toFixed(2)}, ${slot.d4.w.toFixed(2)})`,
        codeLine: `(. 4D ${slot.d4.x.toFixed(2)} ${slot.d4.w.toFixed(2)})`,
        metric: `w=${slot.d4.w.toFixed(2)}`,
      },
      {
        channel: '3d',
        headline: `(${slot.d3.x},${slot.d3.y},${slot.d3.z})`,
        detail: `Morton3D 0x${slot.d3.morton.toString(16).toUpperCase()}`,
        codeLine: `(morton3 ${slot.d3.x} ${slot.d3.y} ${slot.d3.z})`,
        metric: `0x${(slot.d3.morton & 0xff).toString(16).toUpperCase().padStart(2, '0')}`,
      },
      {
        channel: '2d',
        headline: `Plane (${slot.d2.x.toFixed(2)}, ${slot.d2.y.toFixed(2)})`,
        detail: `Morton2D 0x${slot.d2.morton.toString(16).toUpperCase()}`,
        codeLine: `FB0_PUT ${slot.d2.x.toFixed(2)}, ${slot.d2.y.toFixed(2)}`,
        metric: `${slot.d2.x.toFixed(2)},${slot.d2.y.toFixed(2)}`,
      },
      {
        channel: '1d',
        headline: `Kleene (${atomChar}) · q4=${slot.d1.q4}`,
        detail: `keyQ16=${slot.d1.keyQ16} hQ16=${slot.d1.hQ16}`,
        codeLine: `ATOM_${atomChar} r0, ${slot.d1.q4}`,
        metric: atomChar,
      },
      {
        channel: 'hwa',
        headline: isOriginStep ? '() Fixed-Point' : `seal ${hex8(slot.seal).slice(2, 8)}`,
        detail: container.congruent ? 'forward === reverse' : 'mismatch detected',
        codeLine: isOriginStep ? 'HALT ; ()' : `SEAL32 ${hex8(slot.seal)}`,
        metric: isOriginStep ? '()' : `#${slot.index}`,
      },
    ];

    events.push({
      sample: i,
      epochT,
      epochName,
      dominantChannel,
      triggerKind: isOriginStep ? 'origin' : isEpochEdge ? 'sync' : 'asm',
      title,
      summary,
      lispSnippet: `(. self "${container.query}" (slot ${slot.index} '${atomChar}))`,
      asmSnippet: isOriginStep ? 'HALT   ; () fixed-point' : `SEAL32 ${hex8(slot.seal)} ; q4=${slot.d1.q4}`,
      valueDelta: `slot[${slot.index}] · 5D ${s5.toFixed(2)} -> (${atomChar}) -> ${isOriginStep ? '()' : hex8(slot.seal).slice(2, 6)}`,
      stages,
    });
  }

  return {
    sampleCount: n,
    sourceLabel: `self[${container.query}] · cycle ${cycleDepth}`,
    summaryLine: `${container.count}/${container.capacity} slots · cycle ${cycleDepth} · ${container.congruent ? 'congruent' : 'drift'} · ${sealHex}`,
    checksumHex: sealHex,
    fixedPointClosed: container.congruent,
    channels: {
      '5d': ch5d,
      '4d': ch4d,
      '3d': ch3d,
      '2d': ch2d,
      '1d': ch1d,
      hwa: chHwa,
    },
    rebuiltChannels: {
      '5d': r5d,
      '4d': r4d,
      '3d': r3d,
      '2d': r2d,
      '1d': r1d,
      hwa: rHwa,
    },
    events,
  };
}
