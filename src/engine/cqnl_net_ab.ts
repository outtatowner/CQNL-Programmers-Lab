/**
 * Pure-logic CQNL_NET_A|B Dual-Node Protocol, Variable-Report Framer & End-to-End Loadable Project
 *
 * Tells the 2001 -> 2026 embedded networking evolution as a runnable, stress-testable proof:
 *   - 2001 IDC SRA: Single-threaded Celeron, 32 MB IDE Flash, Sat Card, Linux-RT + Perl 5.005 + Webmin
 *   - NetManager2: Superset of SRA + PostgreSQL inherited table database + puddle-style status HUD
 *   - 2026 CQNL_NET_A|B (Dual ESP32-S3):
 *       * Node A (ESP32-S3 + ST7789 240x240 Display): NetManager2-like stats, beacon & 6NF atom store
 *       * Node B (ESP32-S3 Headless + HTTP Webmin):   SRA-like headless node with web config & report generator
 *       * Radio Stack: Advertise on standard Wi-Fi beacons + BLE adv channels, auto-join native `cqnl_net`
 *         when within RF range, and exchange variable-length generated network status text fragmented cleanly
 *         over 64-byte EPOC 44:16:4 frames (44B workspace/chunk + 16B self-state quorum + 4B thread-bind).
 */

import {
  createDiskFromDataset,
  putAtom6nf,
  type Datastore6nfDiskState,
} from './datastore_6nf';
import {
  createEpocPlanet,
  runEpocPlanetTick,
  type EpocPlanet,
  type EpocSpecialist,
} from './epoc_planet';
import {
  DEFAULT_ESP32_CONFIG,
  applyChipDefaultPins,
  type Esp32BoardConfig,
} from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { UmlModel } from './uml_to_scheme';

export type CqnlNetNodeRole = 'node_a' | 'node_b';

export type CqnlNetPhase =
  | 'ADVERTISING'
  | 'DISCOVERED'
  | 'HANDSHAKE'
  | 'JOINED_CQNL_NET';

export type ReportVerbosity = 'short' | 'standard' | 'diagnostic';

export interface CqnlNetWireFrame {
  frameIndex: number;
  msgId: number;
  fragIdx: number;
  fragTotal: number;
  chunkLen: number;
  totalBytes: 64;
  workspace44Bytes: 44;
  selfState16Bytes: 16;
  bind4Bytes: 4;
  fromNode: 'A' | 'B';
  toNode: 'A' | 'B';
  channel: 'WIFI_BEACON' | 'BLE_ADV' | 'CQNL_NET_WIFI_BLE';
  rssiDbm: number;
  bindMaskHex: string;
  selfStateHex: string;
  crc16Hex: string;
  chunkText: string;
}

export interface CqnlNetPacketRecord {
  msgId: number;
  fromNode: 'A' | 'B';
  toNode: 'A' | 'B';
  verbosity: ReportVerbosity;
  generatedText: string;
  reassembledText: string;
  byteLength: number;
  frameCount: number;
  frames: CqnlNetWireFrame[];
  crcOk: boolean;
  reassemblyMatch: boolean;
  rssiDbm: number;
  snrDb: number;
  timestampTick: number;
}

export interface CqnlNetNodeAStats {
  beaconCount: number;
  rxReports: number;
  rxFrames: number;
  rxBytes: number;
  crcPassCount: number;
  atomsLogged: number;
  peerOnline: boolean;
  lastPeerId: string;
  lastRssiDbm: number;
  lastSnrDb: number;
  lastReportText: string;
  linkHealthPct: number;
}

export interface CqnlNetNodeBStats {
  httpRequests: number;
  webminEndpoint: string;
  txReports: number;
  txFrames: number;
  txBytes: number;
  uptimeSec: number;
  wifiChannel: number;
  bleAdvChannel: 37 | 38 | 39;
  lastGeneratedText: string;
  verbosity: ReportVerbosity;
  satEbNoTenths: number;
}

export interface CqnlNetDualSimState {
  tick: number;
  distanceMeters: number;
  maxRangeMeters: number;
  phase: CqnlNetPhase;
  wifiChannel: number;
  bleChannel: 37 | 38 | 39;
  rssiDbm: number;
  snrDb: number;
  nextMsgId: number;
  nodeA: CqnlNetNodeAStats;
  nodeB: CqnlNetNodeBStats;
  history: CqnlNetPacketRecord[];
  eventLog: string[];
}

export interface EraComparisonRow {
  dimension: string;
  sra2001: string;
  netManager2: string;
  cqnlNet2026: string;
}

export interface CqnlNetProjectBundle {
  role: CqnlNetNodeRole;
  title: string;
  subtitle: string;
  config: Esp32BoardConfig;
  appName: string;
  ideaPrompt: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  lispCode: string;
  disk6nf: Datastore6nfDiskState;
  epocPlanet: EpocPlanet;
  umlModel: UmlModel;
  cppHeader: string;
  perl5005Bridge: string;
}

export const CQNL_NET_ERA_TABLE: ReadonlyArray<EraComparisonRow> = [
  {
    dimension: 'Compute & Memory',
    sra2001: '1× Celeron 566 MHz · 32 MB IDE Flash',
    netManager2: 'x86 Server + Postgres RAM + Sat Rack',
    cqnlNet2026: '2× ESP32-S3 Dual LX7 · 512 KB SRAM · 0 Heap',
  },
  {
    dimension: 'OS & Runtime Stack',
    sra2001: 'Custom Linux-RT · Perl 5.005 · Webmin',
    netManager2: 'Linux · Perl/CGI · PostgreSQL Inherited DB',
    cqnlNet2026: 'Zero-GC CQNL VM · EPOC 44:16:4 Bus',
  },
  {
    dimension: 'Persistence Model',
    sra2001: 'Flat /etc configs + IDE Flash spool',
    netManager2: 'PostgreSQL table inheritance hierarchy',
    cqnlNet2026: '6NF Temporal Atom Store (static SRAM/Flash)',
  },
  {
    dimension: 'Discovery & Transport',
    sra2001: 'Static IP + IDE Sat Card DVB-S carrier',
    netManager2: 'SNMP/TCP polling + Webmin external consoles',
    cqnlNet2026: 'Wi-Fi + BLE Adv -> auto-join native cqnl_net',
  },
  {
    dimension: 'Operator Interface',
    sra2001: 'Headless Webmin HTML over external console',
    netManager2: 'Puddle topology status graphics + stats UI',
    cqnlNet2026: 'Node A: ST7789 Qt<T> HUD · Node B: Headless Webmin',
  },
];

/** Deterministic 16-bit CCITT CRC for wire-frame integrity. */
export function computeCrc16(input: string): number {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc & 0xffff;
}

function hexPad(n: number, width: number): string {
  return (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
}

/** Deterministic RF link budget model from separation distance (meters). */
export function estimateRadioMetrics(distanceMeters: number): {
  rssiDbm: number;
  snrDb: number;
  inRange: boolean;
  linkHealthPct: number;
} {
  const d = Math.max(1, Math.min(80, Math.round(distanceMeters)));
  const rssiDbm = Math.max(-98, Math.round(-36 - d * 1.15));
  const snrDb = Math.max(2, Math.round(34 - d * 0.52));
  const inRange = d <= 35;
  const linkHealthPct = inRange
    ? Math.max(22, Math.min(100, Math.round(108 - d * 2.1)))
    : Math.max(0, Math.round((55 - d) * 1.1));
  return { rssiDbm, snrDb, inRange, linkHealthPct };
}

const REGION_TAGS = ['OTT-SAT1', 'CARLETON-GW', 'IDC-SRA02', 'CQNL-MESH7'] as const;
const LINK_NOTES = [
  'carrier locked; zero Viterbi slips',
  'BLE+WiFi dual beacon nominal; quorum sealed',
  'adaptive FEC clean; puddle telemetry green',
  'Webmin spool idle; 6NF delta synced',
] as const;

/**
 * Generates deterministic variable-length network status report text on Node B (SRA Headless)
 * so every transmission exercises multi-frame 44:16:4 packet fragmentation and reassembly.
 */
export function generateVariableStatusReport(params: {
  msgId: number;
  tick: number;
  rssiDbm: number;
  snrDb: number;
  verbosity: ReportVerbosity;
  uptimeSec: number;
  txFramesTotal: number;
}): string {
  const { msgId, tick, rssiDbm, snrDb, verbosity, uptimeSec, txFramesTotal } = params;
  const site = REGION_TAGS[(msgId + tick) % REGION_TAGS.length];
  const note = LINK_NOTES[(msgId * 3 + tick) % LINK_NOTES.length];
  const ebNo = (9.4 + ((snrDb % 11) * 0.3)).toFixed(1);
  const queueDepth = (msgId * 2 + tick) % 7;
  const dropPpm = snrDb >= 18 ? 0 : Math.max(1, 22 - snrDb);

  if (verbosity === 'short') {
    return `SRA-B[${site}] #${msgId} RSSI=${rssiDbm}dBm SNR=${snrDb}dB EbN0=${ebNo}dB Q=${queueDepth} OK`;
  }

  if (verbosity === 'standard') {
    return [
      `CQNL_NET_REPORT id=${msgId} src=SRA_B(${site}) dst=NM2_A`,
      `rf=WIFI6+BLE37 rssi=${rssiDbm}dBm snr=${snrDb}dB ebno=${ebNo}dB drop=${dropPpm}ppm`,
      `up=${uptimeSec}s q=${queueDepth} frames=${txFramesTotal} note="${note}"`,
    ].join(' | ');
  }

  // Diagnostic: deliberately rich variable payload (~210-250 bytes -> 6-7 frames of 64B)
  return [
    `CQNL_NET_DIAG v1 id=${msgId} node=CQNL_NET_B(ESP32-S3-HEADLESS) peer=CQNL_NET_A(NM2-ST7789)`,
    `site=${site} proto=WIFI_CH6+BLE_ADV37->CQNL_NET_44_16_4`,
    `metrics: rssi=${rssiDbm}dBm snr=${snrDb}dB ebno=${ebNo}dB loss=${dropPpm}ppm q=${queueDepth} up=${uptimeSec}s`,
    `webmin: /api/status=200 perl5005_parity=pack(a44,a16,C4) sra_legacy_compat=OK`,
    `summary: ${note}; tx_total=${txFramesTotal}; quorum=4/4`,
  ].join('\n');
}

/**
 * Fragments variable-length UTF-8 report text into strict 64-byte EPOC 44:16:4 frames:
 *   - 44B workspace: 4B frag header (msgId, fragIdx, fragTotal, chunkLen) + up to 40B text chunk
 *   - 16B selfState: node/quorum/RSSI/SNR/CRC digest
 *   -  4B bindMask:  radio transport + core/slot quorum flags
 */
export function fragmentTextToCqnlFrames(params: {
  msgId: number;
  text: string;
  fromNode: 'A' | 'B';
  toNode: 'A' | 'B';
  rssiDbm: number;
  snrDb: number;
  channel: CqnlNetWireFrame['channel'];
}): CqnlNetWireFrame[] {
  const { msgId, text, fromNode, toNode, rssiDbm, snrDb, channel } = params;
  const CHUNK_CAP = 40; // 44B workspace - 4B frag header = 40B payload text per 64B frame
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += CHUNK_CAP) {
    chunks.push(text.slice(i, i + CHUNK_CAP));
  }
  if (chunks.length === 0) chunks.push('');

  const fragTotal = chunks.length;
  const radioBits = channel === 'CQNL_NET_WIFI_BLE' ? 0x0f : channel === 'BLE_ADV' ? 0x05 : 0x03;

  return chunks.map((chunkText, fragIdx) => {
    const crc = computeCrc16(`${msgId}:${fragIdx}/${fragTotal}:${chunkText}`);
    const bindWord =
      ((radioBits & 0xff) << 24) |
      (((fromNode === 'B' ? 0x2b : 0x1a) & 0xff) << 16) |
      (((fragIdx + 1) & 0xff) << 8) |
      (fragTotal & 0xff);
    const stateWordHi =
      (((msgId & 0xffff) << 16) | ((Math.abs(rssiDbm) & 0xff) << 8) | (snrDb & 0xff)) >>> 0;
    const stateWordLo = (((chunkText.length & 0xff) << 16) | crc) >>> 0;
    const selfStateHex = `${hexPad(stateWordHi, 8)}${hexPad(stateWordLo, 8)}0000441604000000`.slice(
      0,
      32
    );

    return {
      frameIndex: fragIdx,
      msgId,
      fragIdx,
      fragTotal,
      chunkLen: chunkText.length,
      totalBytes: 64,
      workspace44Bytes: 44,
      selfState16Bytes: 16,
      bind4Bytes: 4,
      fromNode,
      toNode,
      channel,
      rssiDbm,
      bindMaskHex: `0x${hexPad(bindWord, 8)}`,
      selfStateHex,
      crc16Hex: `0x${hexPad(crc, 4)}`,
      chunkText,
    };
  });
}

/** Losslessly reassembles and CRC-verifies a sequence of 64-byte CQNL_NET wire frames. */
export function reassembleCqnlFrames(frames: ReadonlyArray<CqnlNetWireFrame>): {
  text: string;
  crcOk: boolean;
  complete: boolean;
} {
  if (frames.length === 0) return { text: '', crcOk: false, complete: false };
  const sorted = [...frames].sort((a, b) => a.fragIdx - b.fragIdx);
  const expectedTotal = sorted[0].fragTotal;
  let crcOk = sorted.length === expectedTotal;
  const parts: string[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const f = sorted[i];
    if (f.fragIdx !== i) crcOk = false;
    const expectedCrc = `0x${hexPad(computeCrc16(`${f.msgId}:${f.fragIdx}/${f.fragTotal}:${f.chunkText}`), 4)}`;
    if (f.crc16Hex !== expectedCrc) crcOk = false;
    parts.push(f.chunkText);
  }

  return {
    text: parts.join(''),
    crcOk,
    complete: sorted.length === expectedTotal,
  };
}

/** Creates an initial Dual-Node simulation already joined in-range with 1 verified report. */
export function createInitialCqnlNetSim(): CqnlNetDualSimState {
  const dist = 16;
  const rf = estimateRadioMetrics(dist);
  const base: CqnlNetDualSimState = {
    tick: 1,
    distanceMeters: dist,
    maxRangeMeters: 35,
    phase: 'JOINED_CQNL_NET',
    wifiChannel: 6,
    bleChannel: 37,
    rssiDbm: rf.rssiDbm,
    snrDb: rf.snrDb,
    nextMsgId: 101,
    nodeA: {
      beaconCount: 14,
      rxReports: 0,
      rxFrames: 0,
      rxBytes: 0,
      crcPassCount: 0,
      atomsLogged: 4,
      peerOnline: true,
      lastPeerId: 'CQNL_NET_B (SRA-Headless)',
      lastRssiDbm: rf.rssiDbm,
      lastSnrDb: rf.snrDb,
      lastReportText: '',
      linkHealthPct: rf.linkHealthPct,
    },
    nodeB: {
      httpRequests: 6,
      webminEndpoint: 'http://192.168.4.2/webmin/sra',
      txReports: 0,
      txFrames: 0,
      txBytes: 0,
      uptimeSec: 1842,
      wifiChannel: 6,
      bleAdvChannel: 37,
      lastGeneratedText: '',
      verbosity: 'standard',
      satEbNoTenths: 112,
    },
    history: [],
    eventLog: [
      '[t=0] Node A (NetManager2 · ST7789) advertising Wi-Fi CH6 + BLE CH37',
      '[t=0] Node B (SRA Headless · Webmin) advertising Wi-Fi CH6 + BLE CH37',
      '[t=1] Range 16m <= 35m -> Handshake 44:16:4 sealed -> JOINED native cqnl_net',
    ],
  };

  return transmitVariableStatusReport(base, 'standard');
}

/** Updates physical RF distance between Node A and Node B and recalculates protocol state. */
export function setCqnlNetDistance(
  state: CqnlNetDualSimState,
  distanceMeters: number
): CqnlNetDualSimState {
  const clamped = Math.max(2, Math.min(60, Math.round(distanceMeters)));
  const rf = estimateRadioMetrics(clamped);
  const nextTick = state.tick + 1;

  if (!rf.inRange) {
    return {
      ...state,
      tick: nextTick,
      distanceMeters: clamped,
      phase: 'ADVERTISING',
      rssiDbm: rf.rssiDbm,
      snrDb: rf.snrDb,
      nodeA: {
        ...state.nodeA,
        peerOnline: false,
        lastRssiDbm: rf.rssiDbm,
        lastSnrDb: rf.snrDb,
        linkHealthPct: rf.linkHealthPct,
      },
      eventLog: [
        `[t=${nextTick}] Range ${clamped}m > ${state.maxRangeMeters}m — dropped cqnl_net; fallback to Wi-Fi/BLE regular advertising`,
        ...state.eventLog.slice(0, 14),
      ],
    };
  }

  // Back in range: if previously ADVERTISING, move to DISCOVERED so user can watch handshake or step
  const nextPhase: CqnlNetPhase =
    state.phase === 'ADVERTISING' ? 'DISCOVERED' : state.phase;

  return {
    ...state,
    tick: nextTick,
    distanceMeters: clamped,
    phase: nextPhase,
    rssiDbm: rf.rssiDbm,
    snrDb: rf.snrDb,
    nodeA: {
      ...state.nodeA,
      peerOnline: nextPhase === 'JOINED_CQNL_NET',
      lastRssiDbm: rf.rssiDbm,
      lastSnrDb: rf.snrDb,
      linkHealthPct: rf.linkHealthPct,
    },
    eventLog: [
      nextPhase === 'DISCOVERED'
        ? `[t=${nextTick}] Range ${clamped}m (${rf.rssiDbm} dBm) — Node B discovered via Wi-Fi CH${state.wifiChannel} + BLE CH${state.bleChannel}`
        : `[t=${nextTick}] Range ${clamped}m (${rf.rssiDbm} dBm · SNR ${rf.snrDb} dB) — native cqnl_net active`,
      ...state.eventLog.slice(0, 14),
    ],
  };
}

/** Advances the Wi-Fi/BLE advertise -> discover -> handshake -> join -> report state machine by 1 step. */
export function stepCqnlNetProtocol(state: CqnlNetDualSimState): CqnlNetDualSimState {
  const rf = estimateRadioMetrics(state.distanceMeters);
  const nextTick = state.tick + 1;
  const nextBle = (state.bleChannel === 37 ? 38 : state.bleChannel === 38 ? 39 : 37) as 37 | 38 | 39;

  if (!rf.inRange) {
    return {
      ...state,
      tick: nextTick,
      bleChannel: nextBle,
      phase: 'ADVERTISING',
      nodeA: {
        ...state.nodeA,
        beaconCount: state.nodeA.beaconCount + 1,
        peerOnline: false,
      },
      nodeB: {
        ...state.nodeB,
        bleAdvChannel: nextBle,
        uptimeSec: state.nodeB.uptimeSec + 5,
      },
      eventLog: [
        `[t=${nextTick}] Advertising Wi-Fi CH${state.wifiChannel} + BLE CH${nextBle} (out of range: ${state.distanceMeters}m)`,
        ...state.eventLog.slice(0, 14),
      ],
    };
  }

  if (state.phase === 'ADVERTISING') {
    return {
      ...state,
      tick: nextTick,
      bleChannel: nextBle,
      phase: 'DISCOVERED',
      rssiDbm: rf.rssiDbm,
      snrDb: rf.snrDb,
      nodeA: {
        ...state.nodeA,
        beaconCount: state.nodeA.beaconCount + 1,
        lastRssiDbm: rf.rssiDbm,
        lastSnrDb: rf.snrDb,
      },
      nodeB: { ...state.nodeB, bleAdvChannel: nextBle, uptimeSec: state.nodeB.uptimeSec + 3 },
      eventLog: [
        `[t=${nextTick}] BLE ADV CH${nextBle} + Wi-Fi Beacon matched peer CQNL_NET_B (${rf.rssiDbm} dBm)`,
        ...state.eventLog.slice(0, 14),
      ],
    };
  }

  if (state.phase === 'DISCOVERED') {
    return {
      ...state,
      tick: nextTick,
      bleChannel: nextBle,
      phase: 'HANDSHAKE',
      nodeA: { ...state.nodeA, beaconCount: state.nodeA.beaconCount + 1 },
      nodeB: { ...state.nodeB, bleAdvChannel: nextBle, uptimeSec: state.nodeB.uptimeSec + 2 },
      eventLog: [
        `[t=${nextTick}] Exchanging 44:16:4 quorum bind masks (Node A 0x1A <-> Node B 0x2B)`,
        ...state.eventLog.slice(0, 14),
      ],
    };
  }

  if (state.phase === 'HANDSHAKE') {
    return {
      ...state,
      tick: nextTick,
      bleChannel: nextBle,
      phase: 'JOINED_CQNL_NET',
      nodeA: {
        ...state.nodeA,
        beaconCount: state.nodeA.beaconCount + 1,
        peerOnline: true,
        linkHealthPct: rf.linkHealthPct,
      },
      nodeB: { ...state.nodeB, bleAdvChannel: nextBle, uptimeSec: state.nodeB.uptimeSec + 2 },
      eventLog: [
        `[t=${nextTick}] Native cqnl_net joined! 64B 44:16:4 session active over Wi-Fi+BLE`,
        ...state.eventLog.slice(0, 14),
      ],
    };
  }

  // Already JOINED_CQNL_NET: generate and transmit a fresh variable-length status report!
  return transmitVariableStatusReport(
    { ...state, bleChannel: nextBle },
    state.nodeB.verbosity
  );
}

/**
 * Generates a fresh variable-length status report on Node B (SRA Headless),
 * fragments it across N × 64-byte EPOC 44:16:4 wire frames, transmits over native `cqnl_net`,
 * reassembles & CRC-verifies on Node A (NetManager2), and logs telemetry atoms.
 */
export function transmitVariableStatusReport(
  state: CqnlNetDualSimState,
  verbosity: ReportVerbosity = state.nodeB.verbosity
): CqnlNetDualSimState {
  const rf = estimateRadioMetrics(state.distanceMeters);
  const nextTick = state.tick + 1;

  if (!rf.inRange || state.phase !== 'JOINED_CQNL_NET') {
    return {
      ...state,
      tick: nextTick,
      nodeB: { ...state.nodeB, verbosity },
      eventLog: [
        `[t=${nextTick}] TX deferred — nodes must be in range & JOINED_CQNL_NET (current: ${state.phase})`,
        ...state.eventLog.slice(0, 14),
      ],
    };
  }

  const msgId = state.nextMsgId;
  const nextUptime = state.nodeB.uptimeSec + 7;
  const generatedText = generateVariableStatusReport({
    msgId,
    tick: nextTick,
    rssiDbm: rf.rssiDbm,
    snrDb: rf.snrDb,
    verbosity,
    uptimeSec: nextUptime,
    txFramesTotal: state.nodeB.txFrames,
  });

  const frames = fragmentTextToCqnlFrames({
    msgId,
    text: generatedText,
    fromNode: 'B',
    toNode: 'A',
    rssiDbm: rf.rssiDbm,
    snrDb: rf.snrDb,
    channel: 'CQNL_NET_WIFI_BLE',
  });

  const reassembled = reassembleCqnlFrames(frames);
  const reassemblyMatch = reassembled.complete && reassembled.text === generatedText;
  const byteLength = generatedText.length;

  const record: CqnlNetPacketRecord = {
    msgId,
    fromNode: 'B',
    toNode: 'A',
    verbosity,
    generatedText,
    reassembledText: reassembled.text,
    byteLength,
    frameCount: frames.length,
    frames,
    crcOk: reassembled.crcOk,
    reassemblyMatch,
    rssiDbm: rf.rssiDbm,
    snrDb: rf.snrDb,
    timestampTick: nextTick,
  };

  return {
    ...state,
    tick: nextTick,
    nextMsgId: msgId + 1,
    rssiDbm: rf.rssiDbm,
    snrDb: rf.snrDb,
    nodeA: {
      ...state.nodeA,
      beaconCount: state.nodeA.beaconCount + 1,
      rxReports: state.nodeA.rxReports + 1,
      rxFrames: state.nodeA.rxFrames + frames.length,
      rxBytes: state.nodeA.rxBytes + byteLength,
      crcPassCount: state.nodeA.crcPassCount + (reassembled.crcOk ? 1 : 0),
      atomsLogged: state.nodeA.atomsLogged + 3,
      peerOnline: true,
      lastRssiDbm: rf.rssiDbm,
      lastSnrDb: rf.snrDb,
      lastReportText: reassembled.text,
      linkHealthPct: rf.linkHealthPct,
    },
    nodeB: {
      ...state.nodeB,
      httpRequests: state.nodeB.httpRequests + 1,
      txReports: state.nodeB.txReports + 1,
      txFrames: state.nodeB.txFrames + frames.length,
      txBytes: state.nodeB.txBytes + byteLength,
      uptimeSec: nextUptime,
      lastGeneratedText: generatedText,
      verbosity,
      satEbNoTenths: Math.round((9.4 + ((rf.snrDb % 11) * 0.3)) * 10),
    },
    history: [record, ...state.history.slice(0, 11)],
    eventLog: [
      `[t=${nextTick}] B->A #${msgId} (${verbosity}) ${byteLength}B -> ${frames.length}×64B 44:16:4 frames · CRC ${reassembled.crcOk ? 'OK' : 'ERR'}`,
      ...state.eventLog.slice(0, 14),
    ],
  };
}

/** Runs a multi-packet variable-size stress burst cycling Short -> Standard -> Diagnostic payloads. */
export function runCqnlNetStressBurst(
  state: CqnlNetDualSimState,
  burstCount = 5
): CqnlNetDualSimState {
  let cur = state;
  // Auto-bring into range & join if not joined yet so stress burst always demonstrates proof
  if (cur.distanceMeters > cur.maxRangeMeters) {
    cur = setCqnlNetDistance(cur, 15);
  }
  while (cur.phase !== 'JOINED_CQNL_NET') {
    cur = stepCqnlNetProtocol(cur);
  }
  const cycle: ReportVerbosity[] = ['short', 'standard', 'diagnostic', 'standard', 'diagnostic'];
  for (let i = 0; i < burstCount; i++) {
    cur = transmitVariableStatusReport(cur, cycle[i % cycle.length]);
  }
  return cur;
}

/** Emits zero-heap ESP32-S3 C++17 firmware header for CQNL_NET_A|B (Wi-Fi + BLE + 44:16:4 + Webmin). */
export function generateCqnlNetCppHeader(role: CqnlNetNodeRole): string {
  const isA = role === 'node_a';
  return [
    `// Auto-generated CQNL_NET_A|B Dual-Node Firmware Header (${isA ? 'Node A: NetManager2 Display' : 'Node B: SRA Headless Webmin'})`,
    `// Target: ESP32-S3 (Wi-Fi 802.11b/g/n + BLE 5.0 · Dual Xtensa LX7 · 0 heap / 0 GC)`,
    `// Replaces 2001 IDC SRA (Celeron + 32MB Flash + Linux-RT + Perl/Webmin + Postgres inherited tables)`,
    `#pragma once`,
    `#include <cstdint>`,
    `#include <cstring>`,
    ``,
    `namespace cqnl_net {`,
    ``,
    `inline constexpr uint8_t  kNodeId           = ${isA ? '0x1Au /* NetManager2 Display */' : '0x2Bu /* SRA Headless Webmin */'};`,
    `inline constexpr bool     kHasDisplayFb1    = ${isA ? 'true' : 'false'};`,
    `inline constexpr bool     kEnableWebminHttp = ${isA ? 'false' : 'true'};`,
    `inline constexpr uint8_t  kWifiAdvChannel   = 6u;`,
    `inline constexpr uint8_t  kBleAdvChannel    = 37u;`,
    `inline constexpr uint16_t kBleServiceUuid   = 0x4351u; // "CQ"`,
    `inline constexpr uint8_t  kMaxChunkBytes    = 40u;     // 44B workspace - 4B frag header`,
    ``,
    `enum class LinkPhase : uint8_t {`,
    `  ADVERTISING     = 0, // Regular Wi-Fi beacon + BLE adv channels`,
    `  DISCOVERED      = 1, // Peer UUID 0x4351 seen within RF threshold`,
    `  HANDSHAKE       = 2, // 44:16:4 quorum bind exchange`,
    `  JOINED_CQNL_NET = 3, // Native cqnl_net multi-frame transport`,
    `};`,
    ``,
    `struct alignas(64) CqnlNetFrame64 {`,
    `  // 44B isolated workspace: 4B fragmentation header + 40B variable status text chunk`,
    `  uint8_t msgIdLo;`,
    `  uint8_t fragIdx;`,
    `  uint8_t fragTotal;`,
    `  uint8_t chunkLen;`,
    `  char    chunkUtf8[40];`,
    `  // 16B self-state quorum lane`,
    `  uint8_t selfState16[16];`,
    `  // 4B thread-binding + radio transport mask`,
    `  uint8_t bind4[4];`,
    `};`,
    `static_assert(sizeof(CqnlNetFrame64) == 64, "EPOC 44:16:4 frame must be exactly 64 bytes");`,
    ``,
    `inline uint16_t crc16_ccitt(const uint8_t* data, size_t len) {`,
    `  uint16_t crc = 0xFFFFu;`,
    `  for (size_t i = 0; i < len; ++i) {`,
    `    crc ^= static_cast<uint16_t>(data[i]) << 8;`,
    `    for (int b = 0; b < 8; ++b) crc = (crc & 0x8000u) ? ((crc << 1) ^ 0x1021u) : (crc << 1);`,
    `  }`,
    `  return crc;`,
    `}`,
    ``,
    `// Zero-heap static ring buffer for reassembling variable-length status reports (up to 320B)`,
    `struct StaticReportReassembler {`,
    `  char     buf[320];`,
    `  uint16_t totalLen{0};`,
    `  uint8_t  receivedMask{0};`,
    `  uint8_t  expectedFrags{0};`,
    `  void reset(uint8_t total) { totalLen = 0; receivedMask = 0; expectedFrags = total; }`,
    `  bool push(const CqnlNetFrame64& f) {`,
    `    if (f.fragIdx >= 8 || f.chunkLen > kMaxChunkBytes) return false;`,
    `    std::memcpy(buf + (f.fragIdx * kMaxChunkBytes), f.chunkUtf8, f.chunkLen);`,
    `    receivedMask |= static_cast<uint8_t>(1u << f.fragIdx);`,
    `    uint16_t end = static_cast<uint16_t>(f.fragIdx * kMaxChunkBytes + f.chunkLen);`,
    `    if (end > totalLen) totalLen = end;`,
    `    return receivedMask == static_cast<uint8_t>((1u << expectedFrags) - 1u);`,
    `  }`,
    `};`,
    ``,
    `} // namespace cqnl_net`,
  ].join('\n');
}

/** Emits strict Perl 5.005 legacy Webmin/SRA bridge speaking the exact 64-byte CQNL_NET frame. */
export function generateCqnlNetPerl5005Bridge(): string {
  return [
    `#!/usr/bin/perl -w`,
    `# Legacy 2001 IDC SRA / NetManager2 Webmin Bridge for 2026 ESP32-S3 CQNL_NET_A|B`,
    `# Strict Perl 5.005 compatibility (no 'our', no 3-arg open, no // defined-or)`,
    `require 5.005;`,
    `use strict;`,
    `use vars qw($VERSION $FRAME_LEN %REASM);`,
    ``,
    `$VERSION   = '1.26';`,
    `$FRAME_LEN = 64; # EPOC 44:16:4 (44B workspace + 16B selfState + 4B bind)`,
    ``,
    `sub decode_cqnl_net_frame {`,
    `    my ($raw64) = @_;`,
    `    die "Expected 64-byte CQNL_NET frame" unless defined($raw64) && length($raw64) == $FRAME_LEN;`,
    `    my ($ws44, $state16, $b0, $b1, $b2, $b3) = unpack('a44 a16 C4', $raw64);`,
    `    my ($msg_id, $frag_idx, $frag_tot, $chunk_len, $text) = unpack('C C C C a40', $ws44);`,
    `    $text = substr($text, 0, $chunk_len);`,
    `    return {`,
    `        msg_id    => $msg_id,`,
    `        frag_idx  => $frag_idx,`,
    `        frag_tot  => $frag_tot,`,
    `        chunk     => $text,`,
    `        bind_hex  => sprintf('0x%02X%02X%02X%02X', $b0, $b1, $b2, $b3),`,
    `        state_hex => unpack('H32', $state16),`,
    `    };`,
    `}`,
    ``,
    `sub push_webmin_report_fragment {`,
    `    my ($f) = @_;`,
    `    my $id = $f->{msg_id};`,
    `    $REASM{$id} = [] unless defined $REASM{$id};`,
    `    $REASM{$id}->[$f->{frag_idx}] = $f->{chunk};`,
    `    my $have = scalar(grep { defined $_ } @{$REASM{$id}});`,
    `    if ($have == $f->{frag_tot}) {`,
    `        my $full = join('', @{$REASM{$id}});`,
    `        delete $REASM{$id};`,
    `        return $full;`,
    `    }`,
    `    return undef;`,
    `}`,
    `1;`,
  ].join('\n');
}

function buildCqnlNetUmlModel(role: CqnlNetNodeRole): UmlModel {
  const isA = role === 'node_a';
  return {
    id: isA ? 'uml_cqnl_net_a' : 'uml_cqnl_net_b',
    preset: 'sat_net',
    name: isA ? 'CQNL_NET_A · NetManager2' : 'CQNL_NET_B · SRA Headless',
    description: isA
      ? 'ESP32-S3 + ST7789 Display NetManager2 node: Wi-Fi/BLE discovery, native cqnl_net RX, 6NF stats & puddle HUD.'
      : 'ESP32-S3 Headless SRA node: Wi-Fi/BLE advertiser, variable report framer & embedded Webmin HTTP console.',
    classes: [
      {
        id: 'cls_radio',
        name: 'WifiBleRadio',
        stereotype: 'specialist',
        core: 0,
        threadSlot: 0,
        x: 18,
        y: 22,
        attributes: [
          { visibility: '+', name: 'wifiCh', type: 'uint8', initialValue: '6' },
          { visibility: '+', name: 'bleCh', type: 'uint8', initialValue: '37' },
          { visibility: '+', name: 'snrDb', type: 'int16', initialValue: '26' },
        ],
        operations: [
          {
            visibility: '+',
            name: 'scanJoin',
            params: 'rssi',
            returnType: 'int32',
            schemeExpr: '(+ wifiCh snrDb)',
          },
        ],
        invariants: ['(>= snrDb 12)', '(>= bleCh 37)'],
      },
      {
        id: 'cls_framer',
        name: 'CqnlNetFramer',
        stereotype: 'state-machine',
        core: 0,
        threadSlot: 1,
        x: 378,
        y: 22,
        attributes: [
          { visibility: '+', name: 'wsBytes', type: 'uint8', initialValue: '44' },
          { visibility: '+', name: 'stateBytes', type: 'uint8', initialValue: '16' },
          { visibility: '+', name: 'bindBytes', type: 'uint8', initialValue: '4' },
        ],
        operations: [
          {
            visibility: '+',
            name: 'packFrame64',
            params: '',
            returnType: 'uint16',
            schemeExpr: '(+ wsBytes (+ stateBytes bindBytes))',
          },
        ],
        invariants: ['(== (+ wsBytes (+ stateBytes bindBytes)) 64)'],
        states: [
          { from: 'ADV', event: 'inRange', guard: '(>= wsBytes 44)', to: 'JOINED', action: '(emit 64)' },
          { from: 'JOINED', event: 'reportTx', guard: '(== bindBytes 4)', to: 'SYNCED', action: '(emit 1)' },
        ],
      },
      {
        id: 'cls_store',
        name: isA ? 'NetMgr6nfStore' : 'SraReportGen',
        stereotype: 'contract',
        core: 1,
        threadSlot: 2,
        x: 18,
        y: 256,
        attributes: [
          { visibility: '+', name: 'reportBytes', type: 'uint16', initialValue: '168' },
          { visibility: '+', name: 'frags', type: 'uint8', initialValue: '5' },
        ],
        operations: [
          {
            visibility: '+',
            name: isA ? 'ingestAtoms' : 'buildReport',
            params: 'id',
            returnType: 'int32',
            schemeExpr: '(- reportBytes frags)',
          },
        ],
        invariants: ['(>= reportBytes 40)', '(>= frags 1)'],
      },
      {
        id: 'cls_surface',
        name: isA ? 'PuddleFb1Hud' : 'SraWebminHttp',
        stereotype: 'boundary',
        core: 1,
        threadSlot: 3,
        x: 378,
        y: 256,
        attributes: [
          { visibility: '+', name: isA ? 'fb1W' : 'httpPort', type: 'uint16', initialValue: isA ? '240' : '80' },
          { visibility: '+', name: 'healthPct', type: 'uint8', initialValue: '94' },
        ],
        operations: [
          {
            visibility: '+',
            name: isA ? 'drawPuddle' : 'serveStatus',
            params: '',
            returnType: 'int32',
            schemeExpr: '(+ healthPct 6)',
          },
        ],
        invariants: ['(>= healthPct 20)'],
      },
    ],
    relations: [
      { id: 'r_cn1', fromId: 'cls_radio', toId: 'cls_framer', kind: 'message', label: '<<wifi+ble>> join()' },
      { id: 'r_cn2', fromId: 'cls_framer', toId: 'cls_store', kind: 'composition', label: '<<44:16:4>> frags' },
      { id: 'r_cn3', fromId: 'cls_store', toId: 'cls_surface', kind: 'association', label: isA ? '6nfStats' : 'webminJson' },
    ],
  };
}

/**
 * Builds a complete, ready-to-load End-to-End ESP32-S3 IDE Workspace Bundle for either
 * Node A (NetManager2 Display) or Node B (SRA Headless Webmin).
 */
export function buildCqnlNetProjectBundle(role: CqnlNetNodeRole): CqnlNetProjectBundle {
  const isA = role === 'node_a';
  const baseCfg = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_s3');
  const config: Esp32BoardConfig = {
    ...baseCfg,
    chip: 'esp32_s3',
    profile: isA ? 'st7789_240' : 'headless',
    psramOctal: true,
    stripDma: isA,
    spiMhz: 40,
  };

  const appName = isA ? 'CQNL_NET_A · NetManager2' : 'CQNL_NET_B · SRA Headless';
  const ideaPrompt = isA
    ? 'ESP32-S3 + ST7789 display NetManager2 node: Wi-Fi+BLE advertise, auto-join cqnl_net, receive variable-length status reports over 44:16:4 frames, log 6NF stats & puddle beacon HUD.'
    : 'ESP32-S3 headless SRA node: Wi-Fi+BLE advertise, auto-join cqnl_net, generate variable-length network status reports, serve Webmin-style HTTP status console.';

  // 1. Nested static Qt<T> UI (Node A fits 240x240 ST7789 cleanly; Node B is headless radio/webmin bindings)
  const widgets: QtCanvasWidget[] = isA
    ? [
        {
          id: 'nm2_root',
          qtClass: 'QVBoxLayout',
          label: 'NetManager2 Root',
          x: 6,
          y: 6,
          w: 228,
          h: 228,
          action: '(hwa nm2_root)',
          value: '',
          color: 'sky',
          layoutPadding: 4,
          layoutGap: 4,
        },
        {
          id: 'nm2_hdr',
          qtClass: 'QHBoxLayout',
          label: 'NM2 Header',
          x: 0,
          y: 0,
          w: 220,
          h: 32,
          action: '(hwa nm2_hdr)',
          value: '',
          color: 'violet',
          parentId: 'nm2_root',
          layoutPadding: 2,
          layoutGap: 4,
        },
        {
          id: 'nm2_title',
          qtClass: 'QLabel',
          label: 'NM2 · CQNL_NET_A',
          x: 0,
          y: 0,
          w: 144,
          h: 24,
          action: '(emit 1)',
          value: 'NM2 · CQNL_NET_A',
          color: 'sky',
          parentId: 'nm2_hdr',
        },
        {
          id: 'nm2_beacon_led',
          qtClass: 'QStatusLed',
          label: 'CQNL OK',
          x: 0,
          y: 0,
          w: 64,
          h: 24,
          action: '(emit 1)',
          value: '1',
          color: 'emerald',
          parentId: 'nm2_hdr',
        },
        {
          id: 'nm2_stats_grid',
          qtClass: 'QGridLayout',
          label: 'RF & Puddle Stats',
          x: 0,
          y: 0,
          w: 220,
          h: 112,
          action: '(hwa nm2_stats_grid)',
          value: '',
          color: 'emerald',
          parentId: 'nm2_root',
          layoutPadding: 3,
          layoutGap: 4,
          layoutCols: 2,
        },
        {
          id: 'nm2_wifi_node',
          qtClass: 'QWiFiClient',
          label: 'Wi-Fi CH6',
          x: 0,
          y: 0,
          w: 104,
          h: 48,
          action: '(emit 6)',
          value: '-54 dBm',
          color: 'sky',
          parentId: 'nm2_stats_grid',
          partId: 'hw_wifi_sta',
        },
        {
          id: 'nm2_ble_node',
          qtClass: 'QBleGatt',
          label: 'BLE 0x4351',
          x: 0,
          y: 0,
          w: 104,
          h: 48,
          action: '(emit 37)',
          value: 'JOINED',
          color: 'violet',
          parentId: 'nm2_stats_grid',
          partId: 'hw_ble_gatt',
        },
        {
          id: 'nm2_puddle_bar',
          qtClass: 'QProgressBar',
          label: 'Puddle SNR',
          x: 0,
          y: 0,
          w: 104,
          h: 48,
          action: '(emit 94)',
          value: '94',
          color: 'emerald',
          parentId: 'nm2_stats_grid',
        },
        {
          id: 'nm2_rx_count',
          qtClass: 'QLCDNumber',
          label: '64B Frags',
          x: 0,
          y: 0,
          w: 104,
          h: 48,
          action: '(emit 5)',
          value: '0005',
          color: 'amber',
          parentId: 'nm2_stats_grid',
        },
        {
          id: 'nm2_btn_row',
          qtClass: 'QHBoxLayout',
          label: 'Beacon Actions',
          x: 0,
          y: 0,
          w: 220,
          h: 42,
          action: '(hwa nm2_btn_row)',
          value: '',
          color: 'slate',
          parentId: 'nm2_root',
          layoutPadding: 2,
          layoutGap: 4,
        },
        {
          id: 'nm2_btn_beacon',
          qtClass: 'QPushButton',
          label: 'Beacon',
          x: 0,
          y: 0,
          w: 104,
          h: 34,
          action: '(emit 64)',
          value: 'BEACON',
          color: 'sky',
          parentId: 'nm2_btn_row',
        },
        {
          id: 'nm2_btn_sync',
          qtClass: 'QPushButton',
          label: 'Sync 6NF',
          x: 0,
          y: 0,
          w: 104,
          h: 34,
          action: '(emit 101)',
          value: 'SYNC',
          color: 'emerald',
          parentId: 'nm2_btn_row',
        },
      ]
    : [
        // Headless SRA Node B: virtual radio & Webmin hardware bindings (no display coordinates required)
        {
          id: 'sra_wifi_ap',
          qtClass: 'QWiFiClient',
          label: 'SRA Wi-Fi CH6',
          x: 8,
          y: 8,
          w: 100,
          h: 36,
          action: '(emit 6)',
          value: 'CQNL_NET_B',
          color: 'sky',
          partId: 'hw_wifi_sta',
        },
        {
          id: 'sra_ble_adv',
          qtClass: 'QBleGatt',
          label: 'SRA BLE CH37',
          x: 8,
          y: 52,
          w: 100,
          h: 36,
          action: '(emit 37)',
          value: '0x4351',
          color: 'violet',
          partId: 'hw_ble_gatt',
        },
        {
          id: 'sra_webmin_http',
          qtClass: 'QHttpRequest',
          label: 'Webmin /status',
          x: 8,
          y: 96,
          w: 100,
          h: 36,
          action: '(emit 200)',
          value: '200 OK',
          color: 'emerald',
        },
      ];

  // 2. Real CQNL Lisp program (0 heap, compiles & runs deterministically on VM)
  const lispCode = isA
    ? [
        `; CQNL_NET_A · NetManager2 (ESP32-S3 + ST7789 240x240)`,
        `; Advertise Wi-Fi CH6 + BLE CH37 -> Auto-Join native cqnl_net -> 44:16:4 RX`,
        `(define node_id 26)`,
        `(define wifi_ch 6)`,
        `(define ble_ch 37)`,
        `(define rssi_abs 54)`,
        `(define snr_db 26)`,
        `(define frame_bytes (+ 44 (+ 16 4)))`,
        `(define frags_rx 5)`,
        `(define report_bytes 168)`,
        `(emit node_id)`,
        `(emit frame_bytes)`,
        `(emit (* frags_rx frame_bytes))`,
        `(emit report_bytes)`,
        `(emit (if (>= snr_db 12) (list 'cqnl_net 'nm2 'joined) (list 'adv 'scan)))`,
      ].join('\n')
    : [
        `; CQNL_NET_B · SRA Headless + Webmin HTTP (ESP32-S3 Headless)`,
        `; Replaces 2001 IDC SRA Celeron/32MB Flash/Linux-RT/Perl+Webmin with 0-heap CQNL`,
        `(define node_id 43)`,
        `(define webmin_port 80)`,
        `(define wifi_ch 6)`,
        `(define ble_ch 37)`,
        `(define payload_bytes 168)`,
        `(define chunk_cap 40)`,
        `(define frame_bytes (+ 44 (+ 16 4)))`,
        `(define frags_tx (+ (/ payload_bytes chunk_cap) 1))`,
        `(emit node_id)`,
        `(emit webmin_port)`,
        `(emit frame_bytes)`,
        `(emit frags_tx)`,
        `(emit (list 'sra 'webmin 'cqnl_net_tx))`,
      ].join('\n');

  // 3. Real FSM Handlers (compile & run cleanly on VM)
  const handlers: QtLispHandler[] = isA
    ? [
        {
          id: 'hdl_nm2_beacon',
          widgetId: 'nm2_btn_beacon',
          event: 'onClick',
          label: 'Wi-Fi/BLE Beacon Join',
          fromState: 'BOOT',
          targetState: 'JOINED_CQNL_NET',
          guardExpr: '1',
          blocks: [
            { id: 'b_nm2_1', kind: 'emit', value: '64' },
            {
              id: 'b_nm2_2',
              kind: 'db_put',
              entityType: 'cqnl_peer',
              entityId: 'CQNL_NET_B',
              attr: 'link_state',
              value: 'JOINED_CQNL_NET',
            },
          ],
        },
        {
          id: 'hdl_nm2_sync',
          widgetId: 'nm2_btn_sync',
          event: 'onClick',
          label: 'Sync 6NF Report',
          fromState: 'JOINED_CQNL_NET',
          targetState: 'REPORT_RX',
          guardExpr: '1',
          blocks: [
            { id: 'b_nm2_3', kind: 'emit', value: '168' },
            {
              id: 'b_nm2_4',
              kind: 'db_put',
              entityType: 'nm2_report',
              entityId: 'msg_101',
              attr: 'crc_status',
              value: 'CRC_OK_168B',
            },
          ],
        },
      ]
    : [
        {
          id: 'hdl_sra_wifi',
          widgetId: 'sra_wifi_ap',
          event: 'onChange',
          label: 'SRA Wi-Fi/BLE Join',
          fromState: 'BOOT',
          targetState: 'JOINED_CQNL_NET',
          guardExpr: '1',
          blocks: [
            { id: 'b_sra_1', kind: 'emit', value: '64' },
            {
              id: 'b_sra_2',
              kind: 'db_put',
              entityType: 'sra_link',
              entityId: 'CQNL_NET_A',
              attr: 'radio_phase',
              value: 'JOINED_CQNL_NET',
            },
          ],
        },
        {
          id: 'hdl_sra_webmin',
          widgetId: 'sra_webmin_http',
          event: 'onClick',
          label: 'Webmin /status TX',
          fromState: 'JOINED_CQNL_NET',
          targetState: 'REPORT_TX',
          guardExpr: '1',
          blocks: [
            { id: 'b_sra_3', kind: 'emit', value: '200' },
            {
              id: 'b_sra_4',
              kind: 'db_put',
              entityType: 'sra_webmin',
              entityId: 'report_101',
              attr: 'tx_frames',
              value: '5x64B',
            },
          ],
        },
      ];

  // 4. 6NF Temporal Datastore (replaces NetManager2's PostgreSQL inherited tables!)
  let disk6nf = createDiskFromDataset('empty');
  const seedAtoms: Array<{
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType: 'text' | 'int' | 'bool';
  }> = [
    { entityType: 'cqnl_node', entityId: isA ? 'CQNL_NET_A' : 'CQNL_NET_B', attr: 'role', value: isA ? 'NetManager2_Display' : 'SRA_Headless_Webmin', valueType: 'text' },
    { entityType: 'cqnl_node', entityId: isA ? 'CQNL_NET_A' : 'CQNL_NET_B', attr: 'wifi_ch', value: '6', valueType: 'int' },
    { entityType: 'cqnl_node', entityId: isA ? 'CQNL_NET_A' : 'CQNL_NET_B', attr: 'ble_adv_ch', value: '37', valueType: 'int' },
    { entityType: 'cqnl_link', entityId: 'A_to_B', attr: 'protocol', value: 'cqnl_net_44_16_4', valueType: 'text' },
    { entityType: 'cqnl_link', entityId: 'A_to_B', attr: 'rssi_dbm', value: '-54', valueType: 'int' },
    { entityType: 'cqnl_link', entityId: 'A_to_B', attr: 'snr_db', value: '26', valueType: 'int' },
    { entityType: 'cqnl_report', entityId: 'msg_101', attr: 'bytes', value: '168', valueType: 'int' },
    { entityType: 'cqnl_report', entityId: 'msg_101', attr: 'crc_ok', value: 'true', valueType: 'bool' },
  ];
  for (const atom of seedAtoms) {
    disk6nf = putAtom6nf(disk6nf, atom);
  }

  // 5. 4-Specialist Parallel EPOC 44:16:4 Planet
  const basePlanet = createEpocPlanet('quad_planet', appName);
  const specDefs: Array<{
    name: string;
    role: string;
    entrySymbol: string;
    core: 0 | 1;
    slot: 0 | 1 | 2 | 3;
    lisp: string;
    caps: string[];
  }> = isA
    ? [
        { name: 'NM2_WifiBle', role: 'Wi-Fi CH6 + BLE CH37 Adv & Join', entrySymbol: 'nm2_radio_entry', core: 0, slot: 0, lisp: '(define wifi_ch 6)\n(define ble_ch 37)\n(emit (+ wifi_ch ble_ch))', caps: ['wifi:adv', 'ble:0x4351', 'cqnl_net:join'] },
        { name: 'NM2_44_16_4', role: '64B cqnl_net Fragment Reassembler', entrySymbol: 'nm2_framer_entry', core: 0, slot: 1, lisp: '(define frame_b 64)\n(define frags 5)\n(emit (* frame_b frags))', caps: ['44:16:4:rx', 'crc16:verify'] },
        { name: 'NM2_6nfDB', role: '6NF Store (replaces Postgres DB)', entrySymbol: 'nm2_6nf_entry', core: 1, slot: 2, lisp: '(define atoms 8)\n(emit atoms)', caps: ['6nf:put', 'temporal:log'] },
        { name: 'NM2_PuddleUI', role: 'ST7789 240x240 Stats & Puddle HUD', entrySymbol: 'nm2_hud_entry', core: 1, slot: 3, lisp: '(define health 94)\n(emit health)', caps: ['fb1:st7789', 'puddle:hud'] },
      ]
    : [
        { name: 'SRA_WifiBle', role: 'Wi-Fi + BLE Adv & cqnl_net Join', entrySymbol: 'sra_radio_entry', core: 0, slot: 0, lisp: '(define wifi_ch 6)\n(define ble_ch 37)\n(emit (+ wifi_ch ble_ch))', caps: ['wifi:adv', 'ble:0x4351', 'cqnl_net:join'] },
        { name: 'SRA_ReportGen', role: 'Variable Network Status Text', entrySymbol: 'sra_report_entry', core: 0, slot: 1, lisp: '(define bytes 168)\n(emit bytes)', caps: ['report:varlen', 'ebno:metric'] },
        { name: 'SRA_44_16_4', role: '64B Frame Slicer + Perl 5.005', entrySymbol: 'sra_framer_entry', core: 1, slot: 2, lisp: '(define frame_b 64)\n(emit frame_b)', caps: ['44:16:4:tx', 'perl5005:wire'] },
        { name: 'SRA_Webmin', role: 'Headless Embedded HTTP /webmin', entrySymbol: 'sra_webmin_entry', core: 1, slot: 3, lisp: '(define http_ok 200)\n(emit http_ok)', caps: ['http:80', 'webmin:status'] },
      ];

  const specialists: EpocSpecialist[] = basePlanet.specialists.map((slotSpec, idx) => {
    const def = specDefs[idx];
    return {
      ...slotSpec,
      name: def.name,
      role: def.role,
      entrySymbol: def.entrySymbol,
      core: def.core,
      threadSlot: def.slot,
      enabled: true,
      capabilities: def.caps,
      lispCode: def.lisp,
    };
  });

  const epocPlanet = runEpocPlanetTick(
    {
      ...basePlanet,
      name: appName,
      quorumPolicy: 'majority',
      specialists,
    },
    config
  );

  return {
    role,
    title: isA ? 'CQNL_NET_A · NetManager2 (ESP32-S3 + Display)' : 'CQNL_NET_B · SRA Headless (ESP32-S3 + Webmin)',
    subtitle: isA
      ? 'ST7789 240×240 stats & beacon HUD · 6NF temporal DB · Wi-Fi+BLE cqnl_net'
      : 'Headless ESP32-S3 · Webmin HTTP console · Variable status report generator',
    config,
    appName,
    ideaPrompt,
    widgets,
    handlers,
    lispCode,
    disk6nf,
    epocPlanet,
    umlModel: buildCqnlNetUmlModel(role),
    cppHeader: generateCqnlNetCppHeader(role),
    perl5005Bridge: generateCqnlNetPerl5005Bridge(),
  };
}
