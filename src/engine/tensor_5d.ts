/**
 * Pure-logic 5D Tensor Code-Path & Datum/Factum Traceability Engine
 *
 * Unifies the entire end-to-end ESP32-S3 CQNL application model into a single
 * traversable directed tensor graph projected into 3D space:
 *
 *   D0 · Idea (BE <>)         — inception prompt, app identity, target profile
 *   D1 · Qt<T> UI Elements    — mocless widget bindings, geometry, RAM budget
 *   D2 · Lisp Logic & FSM     — event handlers, S-expr blocks, state transitions
 *   D3 · ASM / .qco Execution — lowered register-machine op blocks & BAN3 seals
 *   D4 · 6NF Datum Store      — temporal atoms (active datum vs sealed factum)
 *   D5 · Deploy Artifacts     — downloadable PlatformIO Flash ZIP outputs
 *
 * Every node carries its 5D tensor coordinate [d0, d1, d2, d3, d4], a polarity
 * ('datum' | 'factum' | 'bridge'), and a deterministic CRC32 provenance seal so
 * both mutable inputs (datum) and immutable sealed facts (factum) remain
 * traceable from idea inception to the final downloaded Flash ZIP.
 */

import { crc32 } from './esp32_ide';
import { hex32, MAGIC_HQ6T } from './cqnl';
import type { Datastore6nfAtom, Datastore6nfDiskState } from './datastore_6nf';
import type { QtCanvasWidget } from './qt_wysiwyg';
import { compileAndTestHandler, type QtLispHandler } from './lisp_handlers';

export type TensorDimKey = 'idea' | 'qt' | 'lisp' | 'asm' | 'db6nf' | 'deploy';
export type TensorPolarity = 'datum' | 'factum' | 'bridge';
export type TensorRelation =
  | 'identity'
  | 'binds'
  | 'emits'
  | 'lowers'
  | 'commits'
  | 'reads'
  | 'exports';

export interface TensorDimMeta {
  dim: 0 | 1 | 2 | 3 | 4 | 5;
  key: TensorDimKey;
  shortLabel: string;
  title: string;
  axisCode: string;
  baseY: number;
  colorHex: string;
  description: string;
}

export const TENSOR_DIMENSIONS: ReadonlyArray<TensorDimMeta> = [
  {
    dim: 0,
    key: 'idea',
    shortLabel: 'Idea',
    title: 'D0 · Idea Inception (BE <>)',
    axisCode: 'd0:IDEA',
    baseY: 5.0,
    colorHex: '#0EA5E9',
    description: 'Origin prompt, app identity, and ESP32-S3 display profile seed.',
  },
  {
    dim: 1,
    key: 'qt',
    shortLabel: 'Qt<T>',
    title: 'D1 · Mocless Qt<T> UI',
    axisCode: 'd1:QT',
    baseY: 3.0,
    colorHex: '#10B981',
    description: 'Widget elements mapped to zero-moc C++17 layout and /dev/fb1.',
  },
  {
    dim: 2,
    key: 'lisp',
    shortLabel: 'Lisp/FSM',
    title: 'D2 · Lisp Logic & FSM',
    axisCode: 'd2:LISP',
    baseY: 1.0,
    colorHex: '#8B5CF6',
    description: 'Event handlers, S-expression blocks, and state-machine transitions.',
  },
  {
    dim: 3,
    key: 'asm',
    shortLabel: 'ASM/.qco',
    title: 'D3 · ASM & .qco Execution',
    axisCode: 'd3:ASM',
    baseY: -1.0,
    colorHex: '#F59E0B',
    description: 'Lowered register-machine opcodes, cycle weights, and wire seals.',
  },
  {
    dim: 4,
    key: 'db6nf',
    shortLabel: '6NF Store',
    title: 'D4 · qco 6NF Datum Store',
    axisCode: 'd4:6NF',
    baseY: -3.0,
    colorHex: '#EC4899',
    description: 'Atomic temporal facts on /spiffs/6nf/ (active datum vs closed factum).',
  },
  {
    dim: 5,
    key: 'deploy',
    shortLabel: 'Deploy ZIP',
    title: 'D5 · Downloadable Flash ZIP',
    axisCode: 'd5:OUT',
    baseY: -5.0,
    colorHex: '#6366F1',
    description: 'Checksummed PlatformIO firmware headers, dataset JSON, and trace manifest.',
  },
];

export interface TensorNode {
  id: string;
  dim: 0 | 1 | 2 | 3 | 4 | 5;
  dimKey: TensorDimKey;
  kind: TensorPolarity;
  label: string;
  subtitle: string;
  detail: string;
  position: [number, number, number];
  tensorCoords: [number, number, number, number, number];
  sealHex: string;
  sourceRef: string;
  metrics: Record<string, string | number>;
  isEmptyPlaceholder?: boolean;
}

export interface TensorEdge {
  id: string;
  from: string;
  to: string;
  polarity: TensorPolarity;
  relation: TensorRelation;
  label: string;
}

export interface Tensor5dInput {
  appName: string;
  profileLabel: string;
  profileId: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  lispCode: string;
  asmLines: string[];
  cycles: number;
  heapCells: number;
  vmOutput: string[];
  disk: Datastore6nfDiskState;
  appChecksumHex: string;
  ideaPrompt?: string;
}

export interface Tensor5dGraph {
  appName: string;
  isEmptyApp: boolean;
  appChecksumHex: string;
  manifestSealHex: string;
  nodes: TensorNode[];
  edges: TensorEdge[];
  stats: {
    totalNodes: number;
    totalEdges: number;
    datumCount: number;
    factumCount: number;
    bridgeCount: number;
    widgetCount: number;
    handlerCount: number;
    asmOpCount: number;
    activeAtomCount: number;
    closedAtomCount: number;
    deployFileCount: number;
  };
}

export interface TensorLineageTrace {
  focusNodeId: string;
  upstreamIds: string[];
  downstreamIds: string[];
  activeNodeIds: string[];
  activeEdgeIds: string[];
  datumTrail: TensorNode[];
  factumTrail: TensorNode[];
  bridgeTrail: TensorNode[];
  pathSummary: string;
  lineageSealHex: string;
}

function makeSeal(parts: Array<string | number>): string {
  const raw = parts.map((p) => String(p)).join('|');
  return hex32(crc32(new TextEncoder().encode(raw)));
}

function classifyWidgetPolarity(qtClass: string): TensorPolarity {
  // Readout/status/display/LED elements present sealed state (factum)
  if (
    qtClass === 'QLabel' ||
    qtClass === 'QStatusBar' ||
    qtClass === 'QLCDNumber' ||
    qtClass === 'QProgressBar' ||
    qtClass === 'QTableWidget' ||
    qtClass === 'QListWidget' ||
    qtClass === 'QLcd1602Display' ||
    qtClass === 'QSevenSegDisplay' ||
    qtClass === 'QLedBarGraph' ||
    qtClass === 'QRgbLedIndicator' ||
    qtClass === 'QStatusLed' ||
    qtClass === 'QSpiTftDisplay' ||
    qtClass === 'QOled128x64Display' ||
    qtClass === 'QBuzzerOutput'
  ) {
    return 'factum';
  }
  if (
    qtClass === 'QGroupBox' ||
    qtClass === 'QFrame' ||
    qtClass === 'QTabWidget' ||
    qtClass === 'QScrollArea' ||
    qtClass === 'QSplitter' ||
    qtClass === 'QStackedWidget' ||
    qtClass === 'QVBoxLayout' ||
    qtClass === 'QHBoxLayout' ||
    qtClass === 'QGridLayout' ||
    qtClass === 'QShiftReg74hc595' ||
    qtClass === 'QCameraModule'
  ) {
    return 'bridge';
  }
  // Interactive inputs & hardware sensors/actuators capture mutable datum values
  return 'datum';
}

function spreadX(index: number, total: number, maxSpan: number): number {
  if (total <= 1) return 0;
  const span = Math.min(maxSpan, Math.max(2.6, (total - 1) * 1.55));
  return -span / 2 + (index / (total - 1)) * span;
}

function safeId(prefix: string, raw: string): string {
  return `${prefix}:${raw.replace(/[^A-Za-z0-9_.:-]/g, '_')}`;
}

function groupAsmBlocks(asmLines: string[]): Array<{
  id: string;
  label: string;
  subtitle: string;
  ops: string[];
  startLine: number;
  endLine: number;
  kind: TensorPolarity;
}> {
  const cleaned = asmLines
    .map((line) => line.replace(/;.*$/, '').trim())
    .filter((line) => line.length > 0);

  if (cleaned.length === 0) {
    return [
      {
        id: 'asm:empty',
        label: 'HALT',
        subtitle: 'Unit () noop',
        ops: ['HALT'],
        startLine: 1,
        endLine: 1,
        kind: 'factum',
      },
    ];
  }

  // Group into logical chunks by instruction class or fixed 6-op windows (capped at 8 nodes for crisp 3D clarity)
  const targetGroups = Math.min(8, Math.max(1, Math.ceil(cleaned.length / 5)));
  const chunkSize = Math.ceil(cleaned.length / targetGroups);
  const blocks: Array<{
    id: string;
    label: string;
    subtitle: string;
    ops: string[];
    startLine: number;
    endLine: number;
    kind: TensorPolarity;
  }> = [];

  for (let i = 0; i < cleaned.length; i += chunkSize) {
    const slice = cleaned.slice(i, i + chunkSize);
    const primaryOp = slice[0].split(/\s+/)[0].replace(/:$/, '').toUpperCase();
    const hasEmitOrHalt = slice.some((op) => /^(PRINT|HALT|EMIT|JMP|RET)/.test(op.toUpperCase()));
    const hasStoreOrLoad = slice.some((op) => /^(STORE|LOAD|CONS|PUSH)/.test(op.toUpperCase()));
    const kind: TensorPolarity = hasEmitOrHalt ? 'factum' : hasStoreOrLoad ? 'datum' : 'bridge';
    const startLine = i + 1;
    const endLine = i + slice.length;
    blocks.push({
      id: `asm:blk_${startLine}_${endLine}`,
      label: `${primaryOp} [${startLine}–${endLine}]`,
      subtitle: `${slice.length} op${slice.length === 1 ? '' : 's'} · ${slice.map((s) => s.split(/\s+/)[0]).slice(0, 3).join(' ')}`,
      ops: slice,
      startLine,
      endLine,
      kind,
    });
  }
  return blocks;
}

function summarize6nfGroups(atoms: Datastore6nfAtom[]): Array<{
  key: string;
  entityType: string;
  attr: string;
  active: Datastore6nfAtom[];
  closed: Datastore6nfAtom[];
  latest: Datastore6nfAtom;
}> {
  const map = new Map<
    string,
    { entityType: string; attr: string; active: Datastore6nfAtom[]; closed: Datastore6nfAtom[]; latest: Datastore6nfAtom }
  >();
  for (const atom of atoms) {
    const key = `${atom.entityType}.${atom.attr}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        entityType: atom.entityType,
        attr: atom.attr,
        active: atom.validToEpoch === null ? [atom] : [],
        closed: atom.validToEpoch !== null ? [atom] : [],
        latest: atom,
      });
    } else {
      if (atom.validToEpoch === null) existing.active.push(atom);
      else existing.closed.push(atom);
      if (atom.validFromEpoch >= existing.latest.validFromEpoch) existing.latest = atom;
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => ({ key, ...val }));
}

export function buildTensor5dGraph(input: Tensor5dInput): Tensor5dGraph {
  const nodes: TensorNode[] = [];
  const edges: TensorEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (
    from: string,
    to: string,
    polarity: TensorPolarity,
    relation: TensorRelation,
    label: string
  ) => {
    const key = `${from}->${to}:${relation}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      id: `e_${edges.length + 1}`,
      from,
      to,
      polarity,
      relation,
      label,
    });
  };

  const isEmptyApp =
    input.widgets.length === 0 &&
    input.handlers.length === 0 &&
    input.disk.atoms.length === 0;

  // --- D0: Idea Inception (BE <>) ---
  const ideaId = 'idea:root';
  const ideaSeal = makeSeal(['idea', input.appName, input.profileId, input.ideaPrompt ?? 'unit']);
  nodes.push({
    id: ideaId,
    dim: 0,
    dimKey: 'idea',
    kind: 'bridge',
    label: isEmptyApp ? 'Be <> ()' : input.appName,
    subtitle: isEmptyApp ? 'Empty () app seed' : `${input.profileId} · BE <> seed`,
    detail:
      input.ideaPrompt?.trim() ||
      (isEmptyApp
        ? 'Empty unit app seed: Be <> := (. asm (. Qt<T> (. lisp ()))). Add widgets, handlers, or 6NF atoms to expand the 5D tensor.'
        : `Idea inception for "${input.appName}" targeting ${input.profileLabel}.`),
    position: [0, TENSOR_DIMENSIONS[0].baseY, 0],
    tensorCoords: [0, 0, 0, 0, 0],
    sealHex: ideaSeal,
    sourceRef: `idea:${input.profileId}`,
    metrics: {
      profile: input.profileId,
      mode: isEmptyApp ? 'empty()' : 'active',
      crc: input.appChecksumHex,
    },
    isEmptyPlaceholder: isEmptyApp,
  });

  // Also add an optional secondary D0 datum node for live VM input/output seed when non-empty
  const profileSeedId = 'idea:hw_contract';
  nodes.push({
    id: profileSeedId,
    dim: 0,
    dimKey: 'idea',
    kind: 'factum',
    label: input.profileLabel.split('(')[0].trim() || input.profileId,
    subtitle: 'Hardware contract',
    detail: `Display/bus constraint envelope bound at inception (${input.profileLabel}).`,
    position: [2.6, TENSOR_DIMENSIONS[0].baseY, -1.1],
    tensorCoords: [1, 0, 0, 0, 0],
    sealHex: makeSeal(['hw', input.profileId, input.appChecksumHex]),
    sourceRef: `hw:${input.profileId}`,
    metrics: {
      target: input.profileId,
      qcoMagic: hex32(MAGIC_HQ6T),
    },
  });
  addEdge(ideaId, profileSeedId, 'factum', 'binds', 'Targets HW profile');

  // --- D1: Qt<T> UI Layer ---
  const widgetNodeIds = new Map<string, string>();
  if (input.widgets.length === 0) {
    const emptyQtId = 'qt:empty';
    nodes.push({
      id: emptyQtId,
      dim: 1,
      dimKey: 'qt',
      kind: 'bridge',
      label: 'Qt<T> () Canvas',
      subtitle: '0 widgets placed',
      detail: 'Empty /dev/fb1 Qt<T> surface. Place elements in Stage 2 (Qt<T> + Bindings) to bind UI signals into the tensor.',
      position: [0, TENSOR_DIMENSIONS[1].baseY, 0],
      tensorCoords: [0, 0, 0, 0, 0],
      sealHex: makeSeal(['qt_empty', input.profileId]),
      sourceRef: 'qt:canvas_empty',
      metrics: { widgets: 0, surface: '/dev/fb1' },
      isEmptyPlaceholder: true,
    });
    addEdge(ideaId, emptyQtId, 'bridge', 'identity', 'Unit () UI frame');
    addEdge(profileSeedId, emptyQtId, 'factum', 'binds', 'Clamps bounds');
  } else {
    const capped = input.widgets.slice(0, 14);
    capped.forEach((w, idx) => {
      const nid = safeId('qt', w.id);
      widgetNodeIds.set(w.id, nid);
      const polarity = classifyWidgetPolarity(w.qtClass);
      const x = spreadX(idx, capped.length, 9.8);
      const z = polarity === 'datum' ? 1.15 : polarity === 'factum' ? -1.15 : 0;
      const pinTag = w.pins && w.pins.length > 0 ? ` · GPIO[${w.pins.slice(0, 3).join(',')}]` : '';
      const hwMeta = w.partId
        ? ` Hardware part: ${w.partId} (${w.hwInterface ?? 'GPIO'}${pinTag}).`
        : '';
      nodes.push({
        id: nid,
        dim: 1,
        dimKey: 'qt',
        kind: polarity,
        label: `#${w.id}`,
        subtitle: `${w.qtClass}${pinTag || ` · ${w.w}×${w.h}`}`,
        detail: `${w.label} (${w.qtClass}) at (${w.x},${w.y}) ${w.w}×${w.h}px. Action: ${w.action || '(bound via handler)'}. Value: ${w.value || '—'}.${hwMeta}`,
        position: [x, TENSOR_DIMENSIONS[1].baseY, z],
        tensorCoords: [
          0.5,
          capped.length > 1 ? idx / (capped.length - 1) : 0,
          w.action ? 0.5 : 0,
          0,
          0,
        ],
        sealHex: makeSeal(['qt', w.id, w.qtClass, w.partId ?? '', (w.pins ?? []).join(','), w.x, w.y, w.w, w.h, w.value]),
        sourceRef: w.partId ? `hw:${w.partId}#${w.id}` : `widget#${w.id}`,
        metrics: {
          class: w.qtClass,
          bounds: `${w.x},${w.y} ${w.w}×${w.h}`,
          value: w.value || '—',
          ...(w.partId ? { partId: w.partId } : {}),
          ...(w.hwInterface ? { interface: w.hwInterface } : {}),
          ...(w.pins && w.pins.length > 0 ? { pins: w.pins.join(',') } : {}),
          ...(w.unit ? { unit: w.unit } : {}),
          polarity,
        },
      });
      addEdge(ideaId, nid, polarity, 'binds', `Binds ${w.qtClass}`);
    });
  }

  // --- D2: Lisp Logic & FSM ---
  const handlerNodeIds = new Map<string, string>();
  const handlerDbTargets = new Map<string, Array<{ entityType: string; attr: string }>>();
  const handlerAsmCounts = new Map<string, number>();

  if (input.handlers.length === 0) {
    const emptyLispId = 'lisp:unit';
    const hasCustomLisp = input.lispCode.trim().length > 0 && !input.lispCode.includes('(emit 0)');
    nodes.push({
      id: emptyLispId,
      dim: 2,
      dimKey: 'lisp',
      kind: hasCustomLisp ? 'datum' : 'bridge',
      label: hasCustomLisp ? 'app.lisp Root' : 'Lisp () Unit',
      subtitle: hasCustomLisp ? 'Top-level S-expr' : '0 handlers attached',
      detail: hasCustomLisp
        ? 'Direct Lisp module without per-widget Qt<T> handlers yet. Attach handlers in Handlers & FSM to branch event paths.'
        : 'Minimal () unit Lisp expression waiting for event handlers or user S-expressions.',
      position: [0, TENSOR_DIMENSIONS[2].baseY, 0],
      tensorCoords: [0, 0, 0, 0, 0],
      sealHex: makeSeal(['lisp_root', input.lispCode]),
      sourceRef: 'logic/app.lisp',
      metrics: {
        handlers: 0,
        lines: input.lispCode.split(/\r?\n/).length,
        vmOut: input.vmOutput.join(',') || '()',
      },
      isEmptyPlaceholder: !hasCustomLisp,
    });
    if (input.widgets.length === 0) {
      addEdge('qt:empty', emptyLispId, 'bridge', 'identity', 'Unit () logic');
    } else {
      for (const nid of widgetNodeIds.values()) {
        addEdge(nid, emptyLispId, 'bridge', 'emits', 'Top-level binding');
      }
    }
  } else {
    const cappedH = input.handlers.slice(0, 12);
    cappedH.forEach((h, idx) => {
      const hid = safeId('lisp', h.id);
      handlerNodeIds.set(h.id, hid);
      const compiled = compileAndTestHandler(h);
      handlerAsmCounts.set(h.id, compiled.asmLines.length);
      const writes = h.blocks
        .filter((b) => b.kind === 'db_put' && b.entityType && b.attr)
        .map((b) => ({ entityType: b.entityType!, attr: b.attr! }));
      handlerDbTargets.set(h.id, writes);
      const polarity: TensorPolarity = writes.length > 0 ? 'datum' : 'factum';
      const x = spreadX(idx, cappedH.length, 9.2);
      const z = writes.length > 0 ? 1.05 : -0.95;

      nodes.push({
        id: hid,
        dim: 2,
        dimKey: 'lisp',
        kind: polarity,
        label: `${h.widgetId}.${h.event}`,
        subtitle: `${h.fromState} → ${h.targetState}`,
        detail: `${h.label} · ${h.blocks.length} Lisp block${h.blocks.length === 1 ? '' : 's'} · ${compiled.asmLines.length} ASM ops${writes.length > 0 ? ` · writes ${writes.map((w) => `${w.entityType}.${w.attr}`).join(', ')}` : ''}.`,
        position: [x, TENSOR_DIMENSIONS[2].baseY, z],
        tensorCoords: [
          0.5,
          0.5,
          cappedH.length > 1 ? idx / (cappedH.length - 1) : 0,
          Math.min(1, compiled.asmLines.length / 24),
          writes.length > 0 ? 1 : 0,
        ],
        sealHex: makeSeal(['handler', h.id, h.widgetId, h.event, h.fromState, h.targetState, compiled.asmLines.join(';')]),
        sourceRef: `handler#${h.id}`,
        metrics: {
          fsm: `${h.fromState}->${h.targetState}`,
          blocks: h.blocks.length,
          asmOps: compiled.asmLines.length,
          dbWrites: writes.length,
        },
      });

      const srcWidgetNode = widgetNodeIds.get(h.widgetId);
      if (srcWidgetNode) {
        addEdge(srcWidgetNode, hid, polarity, 'emits', `Trigger ${h.event}`);
      } else {
        addEdge(ideaId, hid, polarity, 'emits', `System ${h.event}`);
      }

      // Connect set_widget targets back to D1 as datum feedback
      for (const blk of h.blocks) {
        if (blk.kind === 'set_widget' && blk.targetWidgetId) {
          const targetNid = widgetNodeIds.get(blk.targetWidgetId);
          if (targetNid) {
            addEdge(hid, targetNid, 'datum', 'reads', `Updates #${blk.targetWidgetId}`);
          }
        }
      }
    });
  }

  // --- D3: ASM / .qco Execution ---
  const asmBlocks = groupAsmBlocks(input.asmLines);
  const asmNodeIds: string[] = [];
  asmBlocks.forEach((blk, idx) => {
    const x = spreadX(idx, asmBlocks.length, 8.6);
    const z = blk.kind === 'factum' ? -0.9 : blk.kind === 'datum' ? 0.9 : 0;
    asmNodeIds.push(blk.id);
    nodes.push({
      id: blk.id,
      dim: 3,
      dimKey: 'asm',
      kind: blk.kind,
      label: blk.label,
      subtitle: blk.subtitle,
      detail: `ASM lines ${blk.startLine}–${blk.endLine}: ${blk.ops.slice(0, 6).join(' | ')}${blk.ops.length > 6 ? ' …' : ''}.`,
      position: [x, TENSOR_DIMENSIONS[3].baseY, z],
      tensorCoords: [
        0.5,
        0.5,
        0.5,
        asmBlocks.length > 1 ? idx / (asmBlocks.length - 1) : 0,
        0,
      ],
      sealHex: makeSeal(['asm', blk.startLine, blk.endLine, blk.ops.join(';')]),
      sourceRef: `asm:L${blk.startLine}-L${blk.endLine}`,
      metrics: {
        ops: blk.ops.length,
        cycles: Math.max(1, Math.round(input.cycles / Math.max(1, asmBlocks.length))),
        heapCells: input.heapCells,
      },
      isEmptyPlaceholder: blk.id === 'asm:empty',
    });
  });

  // Lower D2 -> D3
  const d2Nodes = nodes.filter((n) => n.dim === 2);
  if (d2Nodes.length === 1 && asmNodeIds.length > 0) {
    asmNodeIds.forEach((aid) => {
      addEdge(d2Nodes[0].id, aid, isEmptyApp ? 'bridge' : 'factum', 'lowers', 'Compiles to ASM');
    });
  } else {
    d2Nodes.forEach((hn, idx) => {
      const targetAsm = asmNodeIds[idx % asmNodeIds.length];
      addEdge(hn.id, targetAsm, 'factum', 'lowers', 'Lowers S-expr');
    });
  }

  // Chain adjacent ASM blocks along execution flow
  for (let i = 0; i < asmNodeIds.length - 1; i += 1) {
    addEdge(asmNodeIds[i], asmNodeIds[i + 1], 'factum', 'lowers', 'Next PC');
  }

  // --- D4: qco 6NF Datum Store ---
  const dbGroups = summarize6nfGroups(input.disk.atoms);
  const dbNodeIds = new Map<string, string>();
  const factumDbNodeIds: string[] = [];
  const datumDbNodeIds: string[] = [];

  if (dbGroups.length === 0) {
    const emptyDbId = '6nf:empty';
    nodes.push({
      id: emptyDbId,
      dim: 4,
      dimKey: 'db6nf',
      kind: 'bridge',
      label: '/spiffs/6nf/ ()',
      subtitle: '0 atomic rows',
      detail: 'Empty 6NF temporal partition on SPIFFS. Active writes become datum nodes; closed historical epochs become immutable factum nodes.',
      position: [0, TENSOR_DIMENSIONS[4].baseY, 0],
      tensorCoords: [0, 0, 0, 0, 0],
      sealHex: makeSeal(['6nf_empty', input.disk.activeDatasetId, input.disk.currentEpoch]),
      sourceRef: '6nf:/spiffs/6nf/empty',
      metrics: {
        dataset: input.disk.activeDatasetId,
        epoch: input.disk.currentEpoch,
        activeAtoms: 0,
        closedFacta: 0,
      },
      isEmptyPlaceholder: true,
    });
    asmNodeIds.forEach((aid) => {
      addEdge(aid, emptyDbId, 'bridge', 'identity', 'No 6NF mutations');
    });
    dbNodeIds.set('__empty__', emptyDbId);
  } else {
    const cappedDb = dbGroups.slice(0, 12);
    cappedDb.forEach((grp, idx) => {
      const hasClosed = grp.closed.length > 0;
      const x = spreadX(idx, cappedDb.length, 9.2);

      // Active row node = DATUM (live mutable state at validTo = null)
      if (grp.active.length > 0) {
        const datumId = safeId('6nf_datum', grp.key);
        dbNodeIds.set(grp.key, datumId);
        datumDbNodeIds.push(datumId);
        nodes.push({
          id: datumId,
          dim: 4,
          dimKey: 'db6nf',
          kind: 'datum',
          label: grp.key,
          subtitle: `datum · ${grp.latest.value}`,
          detail: `Active 6NF datum in ${grp.entityType}.${grp.attr}: ${grp.active.length} live row(s), latest="${grp.latest.value}" from epoch ${grp.latest.validFromEpoch} (validTo=∞).`,
          position: [x, TENSOR_DIMENSIONS[4].baseY, 1.35],
          tensorCoords: [
            0.5,
            0.5,
            0.5,
            0.5,
            cappedDb.length > 1 ? idx / (cappedDb.length - 1) : 0,
          ],
          sealHex: grp.latest.checksumHex,
          sourceRef: `6nf:${grp.key}`,
          metrics: {
            role: 'datum (active)',
            activeRows: grp.active.length,
            latestValue: grp.latest.value,
            validFrom: grp.latest.validFromEpoch,
          },
        });
      }

      // Closed history row node = FACTUM (immutable sealed epoch)
      if (hasClosed) {
        const lastClosed = grp.closed[grp.closed.length - 1];
        const factumId = safeId('6nf_factum', grp.key);
        factumDbNodeIds.push(factumId);
        if (!dbNodeIds.has(grp.key)) dbNodeIds.set(grp.key, factumId);
        nodes.push({
          id: factumId,
          dim: 4,
          dimKey: 'db6nf',
          kind: 'factum',
          label: `${grp.key} [hist]`,
          subtitle: `factum · ${grp.closed.length} sealed`,
          detail: `Immutable closed 6NF factum history for ${grp.key}. ${grp.closed.length} sealed epoch row(s), e.g. "${lastClosed.value}" [${lastClosed.validFromEpoch}..${lastClosed.validToEpoch}].`,
          position: [x, TENSOR_DIMENSIONS[4].baseY - 0.15, -1.35],
          tensorCoords: [
            0.5,
            0.5,
            0.5,
            0.5,
            cappedDb.length > 1 ? idx / (cappedDb.length - 1) : 0,
          ],
          sealHex: makeSeal(['factum', grp.key, grp.closed.map((c) => c.checksumHex).join(',')]),
          sourceRef: `6nf_hist:${grp.key}`,
          metrics: {
            role: 'factum (sealed)',
            closedRows: grp.closed.length,
            lastSealedRange: `${lastClosed.validFromEpoch}..${lastClosed.validToEpoch}`,
          },
        });
        const liveMate = dbNodeIds.get(grp.key);
        if (liveMate && liveMate !== factumId) {
          addEdge(liveMate, factumId, 'factum', 'commits', 'Closes epoch');
        }
      }
    });

    // Connect D2 handlers that explicitly write 6NF keys
    for (const [hId, targets] of handlerDbTargets.entries()) {
      const hNodeId = handlerNodeIds.get(hId);
      if (!hNodeId) continue;
      for (const t of targets) {
        const dbNid = dbNodeIds.get(`${t.entityType}.${t.attr}`);
        if (dbNid) addEdge(hNodeId, dbNid, 'datum', 'commits', `PUT ${t.entityType}.${t.attr}`);
      }
    }

    // Connect D3 terminal ASM block(s) to 6NF store
    const tailAsm = asmNodeIds[asmNodeIds.length - 1];
    if (tailAsm) {
      for (const dn of datumDbNodeIds.slice(0, 6)) {
        addEdge(tailAsm, dn, 'datum', 'commits', 'Persists datum');
      }
      if (datumDbNodeIds.length === 0) {
        for (const fn of factumDbNodeIds.slice(0, 4)) {
          addEdge(tailAsm, fn, 'factum', 'reads', 'Reads factum');
        }
      }
    }
  }

  // --- D5: Deploy Artifacts (Final Downloadable Flash ZIP) ---
  const hwWidgetCount = input.widgets.filter((w) => Boolean(w.partId) || Boolean(w.pins?.length)).length;
  const deploySpecs: Array<{
    id: string;
    label: string;
    subtitle: string;
    sourceRef: string;
    detail: string;
    polarity: TensorPolarity;
  }> = [
    {
      id: 'zip:qt_ui_layout.h',
      label: 'qt_ui_layout.h',
      subtitle: 'Qt<T> C++17',
      sourceRef: 'zip:src/qt_ui_layout.h',
      detail: `Generated zero-moc Qt<T> layout header containing ${input.widgets.length} element(s).`,
      polarity: 'factum',
    },
    {
      id: 'zip:cqnl_native.h',
      label: 'cqnl_native.h',
      subtitle: `${hwWidgetCount} HW bound`,
      sourceRef: 'zip:src/cqnl_native.h',
      detail: `Header-only CQNL 1.0 Native Hardware Library binding ${hwWidgetCount} sensor/display/actuator widget(s) with safe GPIO checks.`,
      polarity: hwWidgetCount > 0 ? 'datum' : 'bridge',
    },
    {
      id: 'zip:qt_handlers.h',
      label: 'qt_handlers.h',
      subtitle: 'Lisp/FSM table',
      sourceRef: 'zip:src/qt_handlers.h',
      detail: `Dispatch header binding ${input.handlers.length} event handler(s) and FSM edges.`,
      polarity: 'factum',
    },
    {
      id: 'zip:app.asm',
      label: 'logic/app.asm',
      subtitle: `${input.asmLines.length} ops`,
      sourceRef: 'zip:logic/app.asm',
      detail: `Lowered register-machine assembly ready for ESP32-S3 execution (${input.cycles} cycles).`,
      polarity: 'factum',
    },
    {
      id: 'zip:dataset.6nf.json',
      label: 'dataset.6nf.json',
      subtitle: `${input.disk.atoms.length} atoms`,
      sourceRef: 'zip:data/dataset.6nf.json',
      detail: `SPIFFS 6NF dataset export (${input.disk.activeDatasetId}, epoch ${input.disk.currentEpoch}).`,
      polarity: input.disk.atoms.some((a) => a.validToEpoch === null) ? 'datum' : 'factum',
    },
    {
      id: 'zip:trace_5d_manifest.json',
      label: 'trace_5d_manifest.json',
      subtitle: 'Full provenance',
      sourceRef: 'zip:docs/trace_5d_manifest.json',
      detail: 'Complete 5D datum & factum lineage manifest sealed into the final downloadable Flash ZIP.',
      polarity: 'factum',
    },
  ];

  deploySpecs.forEach((ds, idx) => {
    const x = spreadX(idx, deploySpecs.length, 9.8);
    const z = idx === deploySpecs.length - 1 ? 0 : idx % 2 === 0 ? -0.95 : 0.95;
    nodes.push({
      id: ds.id,
      dim: 5,
      dimKey: 'deploy',
      kind: ds.polarity,
      label: ds.label,
      subtitle: ds.subtitle,
      detail: ds.detail,
      position: [x, TENSOR_DIMENSIONS[5].baseY, z],
      tensorCoords: [1, 1, 1, 1, 1],
      sealHex: makeSeal(['deploy', ds.id, input.appChecksumHex, ds.subtitle]),
      sourceRef: ds.sourceRef,
      metrics: {
        artifact: ds.sourceRef.replace('zip:', ''),
        appCrc: input.appChecksumHex,
      },
    });
  });

  // Wire each upstream layer straight into its matching downloadable Flash ZIP artifact
  for (const w of input.widgets) {
    const nid = widgetNodeIds.get(w.id);
    if (!nid) continue;
    addEdge(nid, 'zip:qt_ui_layout.h', 'factum', 'exports', 'Emits C++ header');
    if (w.partId || (w.pins && w.pins.length > 0)) {
      addEdge(nid, 'zip:cqnl_native.h', 'datum', 'exports', 'Binds native driver');
    }
  }
  if (widgetNodeIds.size === 0) {
    addEdge('qt:empty', 'zip:qt_ui_layout.h', 'bridge', 'exports', 'Empty header');
    addEdge('qt:empty', 'zip:cqnl_native.h', 'bridge', 'exports', 'Native lib stub');
  }

  for (const hid of handlerNodeIds.values()) {
    addEdge(hid, 'zip:qt_handlers.h', 'factum', 'exports', 'Emits dispatch');
  }
  if (handlerNodeIds.size === 0) {
    addEdge('lisp:unit', 'zip:qt_handlers.h', 'bridge', 'exports', 'Zero handlers');
  }

  asmNodeIds.forEach((aid) => {
    addEdge(aid, 'zip:app.asm', 'factum', 'exports', 'Packages ASM');
  });

  for (const dbId of dbNodeIds.values()) {
    addEdge(dbId, 'zip:dataset.6nf.json', 'datum', 'exports', 'Serializes 6NF');
  }
  for (const fId of factumDbNodeIds) {
    addEdge(fId, 'zip:dataset.6nf.json', 'factum', 'exports', 'Seals history');
  }

  // Converge all deploy artifacts into the sealed traceability manifest
  for (const ds of deploySpecs.slice(0, deploySpecs.length - 1)) {
    addEdge(ds.id, 'zip:trace_5d_manifest.json', 'factum', 'exports', 'Seals CRC');
  }

  const datumCount = nodes.filter((n) => n.kind === 'datum').length;
  const factumCount = nodes.filter((n) => n.kind === 'factum').length;
  const bridgeCount = nodes.filter((n) => n.kind === 'bridge').length;
  const activeAtomCount = input.disk.atoms.filter((a) => a.validToEpoch === null).length;
  const closedAtomCount = input.disk.atoms.length - activeAtomCount;

  const manifestSealHex = makeSeal([
    input.appChecksumHex,
    nodes.map((n) => n.sealHex).join(','),
    edges.length,
  ]);

  return {
    appName: input.appName,
    isEmptyApp,
    appChecksumHex: input.appChecksumHex,
    manifestSealHex,
    nodes,
    edges,
    stats: {
      totalNodes: nodes.length,
      totalEdges: edges.length,
      datumCount,
      factumCount,
      bridgeCount,
      widgetCount: input.widgets.length,
      handlerCount: input.handlers.length,
      asmOpCount: input.asmLines.length,
      activeAtomCount,
      closedAtomCount,
      deployFileCount: deploySpecs.length,
    },
  };
}

/**
 * Traces full upstream (to Idea inception) and downstream (to Flash ZIP export)
 * provenance from any node in the 5D tensor graph.
 */
export function traceLineage(graph: Tensor5dGraph, focusNodeId: string): TensorLineageTrace | null {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const focus = byId.get(focusNodeId);
  if (!focus) return null;

  const forward = new Map<string, TensorEdge[]>();
  const backward = new Map<string, TensorEdge[]>();
  for (const e of graph.edges) {
    if (!forward.has(e.from)) forward.set(e.from, []);
    forward.get(e.from)!.push(e);
    if (!backward.has(e.to)) backward.set(e.to, []);
    backward.get(e.to)!.push(e);
  }

  const upstreamSet = new Set<string>();
  const downstreamSet = new Set<string>();
  const activeEdgeSet = new Set<string>();

  // Walk upstream strictly toward lower/equal dimensions or unvisited ancestors
  const upQueue = [focusNodeId];
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    for (const e of backward.get(cur) ?? []) {
      if (e.from === focusNodeId) continue;
      if (!upstreamSet.has(e.from)) {
        upstreamSet.add(e.from);
        activeEdgeSet.add(e.id);
        upQueue.push(e.from);
      } else {
        activeEdgeSet.add(e.id);
      }
    }
  }

  // Walk downstream toward deployment artifacts
  const downQueue = [focusNodeId];
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!;
    for (const e of forward.get(cur) ?? []) {
      if (e.to === focusNodeId) continue;
      if (!downstreamSet.has(e.to)) {
        downstreamSet.add(e.to);
        activeEdgeSet.add(e.id);
        downQueue.push(e.to);
      } else {
        activeEdgeSet.add(e.id);
      }
    }
  }

  const allActiveIds = [
    ...Array.from(upstreamSet),
    focusNodeId,
    ...Array.from(downstreamSet).filter((id) => !upstreamSet.has(id)),
  ];

  const orderedNodes = allActiveIds
    .map((id) => byId.get(id)!)
    .filter(Boolean)
    .sort((a, b) => a.dim - b.dim || a.position[0] - b.position[0]);

  const datumTrail = orderedNodes.filter((n) => n.kind === 'datum');
  const factumTrail = orderedNodes.filter((n) => n.kind === 'factum');
  const bridgeTrail = orderedNodes.filter((n) => n.kind === 'bridge');

  const dimsCovered = Array.from(new Set(orderedNodes.map((n) => TENSOR_DIMENSIONS[n.dim].shortLabel)));
  const pathSummary = dimsCovered.join(' → ');
  const lineageSealHex = makeSeal([focusNodeId, orderedNodes.map((n) => n.sealHex).join('|')]);

  return {
    focusNodeId,
    upstreamIds: Array.from(upstreamSet),
    downstreamIds: Array.from(downstreamSet),
    activeNodeIds: allActiveIds,
    activeEdgeIds: Array.from(activeEdgeSet),
    datumTrail,
    factumTrail,
    bridgeTrail,
    pathSummary,
    lineageSealHex,
  };
}

export function exportTraceManifestJson(graph: Tensor5dGraph): string {
  return JSON.stringify(
    {
      schema: 'cqnl-trace-5d-v1',
      app_name: graph.appName,
      empty_app: graph.isEmptyApp,
      app_crc32: graph.appChecksumHex,
      manifest_seal_crc32: graph.manifestSealHex,
      dimensions: TENSOR_DIMENSIONS.map((d) => ({
        dim: d.dim,
        axis: d.axisCode,
        title: d.title,
      })),
      stats: graph.stats,
      nodes: graph.nodes.map((n) => ({
        id: n.id,
        dim: n.dim,
        layer: n.dimKey,
        polarity: n.kind,
        label: n.label,
        source_ref: n.sourceRef,
        tensor_coords: n.tensorCoords,
        seal_crc32: n.sealHex,
        metrics: n.metrics,
      })),
      edges: graph.edges.map((e) => ({
        id: e.id,
        from: e.from,
        to: e.to,
        relation: e.relation,
        polarity: e.polarity,
        label: e.label,
      })),
    },
    null,
    2
  );
}
