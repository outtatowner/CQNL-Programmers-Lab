/**
 * Pure-logic Recursive HWA ASM/Lisp Flow Engine
 *
 * Models the ground floor of Minecraft 5D as the live `(. asm (. lisp ())))`
 * flow for the root HWA AND every included HWA (voxel epochs, Qt<T> widgets,
 * Sensor bindings, reactive Lisp Handlers, and HWA[] cons cells).
 *
 * Users can recursively click into ANY included HWA — on the 3D floor texture
 * or in the interactive flow bar — until the terminal Origin `()` is reached.
 */

import type { Esp32BoardConfig } from './esp32s3';
import { CQNL_NATIVE_BINDINGS } from './cqnl_native';
import { walkHwaConsChain, type HwaConsStore } from './hwa_cons';
import { compileAndTestHandler, type QtLispHandler } from './lisp_handlers';
import { compileLispToAsm } from './lisp';
import { QUADBIT_PLANE_NAMES } from './quadbit_5d';
import type { QtCanvasWidget } from './qt_wysiwyg';
import { getVoxel, VOXEL_PALETTE, voxelIndex, type VoxelWorld } from './voxel_world';

export type HwaFlowNodeKind =
  | 'root'
  | 'epoch'
  | 'qt_widget'
  | 'sensor'
  | 'handler'
  | 'hwa_cell'
  | 'origin';

export interface HwaFlowNode {
  id: string;
  shortLabel: string;
  title: string;
  kind: HwaFlowNodeKind;
  accentHex: string;
  badge: string;
  lispLines: string[];
  asmLines: string[];
  epochT?: 0 | 1 | 2 | 3;
  isTerminalOrigin: boolean;
  children: HwaFlowNode[];
}

export interface HwaRecursiveFlowInput {
  appName: string;
  world: VoxelWorld;
  config: Esp32BoardConfig;
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  hwaStore?: HwaConsStore;
}

export function makeOriginTerminalNode(parentId: string, label = '()'): HwaFlowNode {
  return {
    id: `${parentId}::__origin__`,
    shortLabel: '()',
    title: `${label} · Terminal Origin`,
    kind: 'origin',
    accentHex: '#10B981',
    badge: 'ORIGIN',
    lispLines: ['()', '; irreducible STAS empty-list ground'],
    asmLines: ['LOADN  ; R0 <- ()', 'HALT   ; fixed-point reached'],
    isTerminalOrigin: true,
    children: [],
  };
}

function safeCompileSnippet(lisp: string): string[] {
  const res = compileLispToAsm(lisp);
  if (res.errors.length === 0 && res.asm.trim().length > 0) {
    return res.asm
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .slice(0, 12);
  }
  return [`; lisp: ${lisp.slice(0, 48)}`, 'LOADN', 'HALT'];
}

function buildHandlerNode(handler: QtLispHandler, parentId: string): HwaFlowNode {
  const compiled = compileAndTestHandler(handler);
  const blockNodes: HwaFlowNode[] = handler.blocks.slice(0, 4).map((b, idx) => {
    const raw =
      b.kind === 'raw_lisp'
        ? b.rawExpr || '(emit 0)'
        : b.kind === 'set_widget'
          ? `(emit "${b.value ?? ''}")`
          : b.kind === 'define_var'
            ? `(define ${b.name ?? 'v'} ${b.value ?? 0})`
            : `(emit ${b.value ?? 0})`;
    return {
      id: `${parentId}::h_${handler.id}::b_${idx}`,
      shortLabel: b.kind,
      title: `Block ${idx + 1} · ${b.kind}`,
      kind: 'handler',
      accentHex: '#8B5CF6',
      badge: 'OP',
      lispLines: [raw],
      asmLines: safeCompileSnippet(raw),
      isTerminalOrigin: false,
      children: [makeOriginTerminalNode(`${parentId}::h_${handler.id}::b_${idx}`)],
    };
  });

  const children =
    blockNodes.length > 0
      ? [...blockNodes, makeOriginTerminalNode(`${parentId}::h_${handler.id}`)]
      : [makeOriginTerminalNode(`${parentId}::h_${handler.id}`)];

  return {
    id: `${parentId}::h_${handler.id}`,
    shortLabel: handler.label || `${handler.widgetId}.${handler.event}`,
    title: `${handler.widgetId}.${handler.event} · ${handler.label}`,
    kind: 'handler',
    accentHex: compiled.errors.length > 0 ? '#F43F5E' : '#F59E0B',
    badge: compiled.errors.length > 0 ? 'ERR' : 'HDL',
    lispLines: compiled.lisp.split('\n').slice(0, 12),
    asmLines:
      compiled.asmLines.length > 0
        ? compiled.asmLines.slice(0, 12)
        : [compiled.errors[0] ? `; ERR: ${compiled.errors[0]}` : 'LOADN', 'HALT'],
    isTerminalOrigin: false,
    children,
  };
}

function buildWidgetNode(
  w: QtCanvasWidget,
  handlers: ReadonlyArray<QtLispHandler>,
  parentId: string
): HwaFlowNode {
  const isSensor = Boolean(w.partId);
  const binding = isSensor ? CQNL_NATIVE_BINDINGS.find((b) => b.partId === w.partId) : undefined;
  const boundHandlers = handlers.filter((h) => h.widgetId === w.id);

  const lispLines = isSensor && binding
    ? [
        `(. hwa (${binding.lispSymbol} ; ${w.label}`,
        `  (pins ${(w.pins ?? binding.defaultPins).join(' ')})`,
        `  ${binding.lispStubBody}))`,
      ]
    : [
        `(. Qt<T> (${w.qtClass} "${w.id}"`,
        `  (label "${w.label}") (rect ${w.x} ${w.y} ${w.w} ${w.h})`,
        `  (action ${w.action || '()'})))`,
      ];

  const asmLines = isSensor && binding
    ? [
        `; ${binding.cppNamespace}::${binding.cppStruct}::${binding.cppMethod}`,
        `${binding.asmOpcode}  r0, [${(w.pins ?? binding.defaultPins).join(',')}]`,
        ...safeCompileSnippet(binding.lispStubBody).slice(0, 6),
      ]
    : [
        `; Qt<T> zero-moc emit ${w.qtClass}`,
        `FB1_RECT  "${w.id}", ${w.x}, ${w.y}, ${w.w}, ${w.h}`,
        ...safeCompileSnippet(w.action && w.action.trim().startsWith('(') ? w.action : '(emit 0)').slice(0, 6),
      ];

  const id = `${parentId}::w_${w.id}`;
  const childNodes: HwaFlowNode[] = boundHandlers.map((h) => buildHandlerNode(h, id));
  childNodes.push(makeOriginTerminalNode(id));

  return {
    id,
    shortLabel: w.label || w.id,
    title: isSensor ? `Sensor · ${w.label} (${binding?.hwInterface ?? 'IO'})` : `${w.qtClass} · ${w.label}`,
    kind: isSensor ? 'sensor' : 'qt_widget',
    accentHex: isSensor ? '#E11D48' : '#0EA5E9',
    badge: isSensor ? 'SNS' : 'QT<T>',
    lispLines,
    asmLines,
    epochT: isSensor ? 3 : 1,
    isTerminalOrigin: false,
    children: childNodes,
  };
}

function buildEpochNode(world: VoxelWorld, t: 0 | 1 | 2 | 3, parentId: string): HwaFlowNode {
  const id = `${parentId}::t_${t}`;
  const lispCells: string[] = [];
  const asmCells: string[] = [];

  for (let z = 0; z < 4; z += 1) {
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const blockId = getVoxel(world, t, x, y, z);
        if (blockId === 0) continue;
        const meta = VOXEL_PALETTE[blockId];
        lispCells.push(`(v ${x} ${y} ${z} ${meta.short})`);
        asmCells.push(`VPUT r${t}, ${x}, ${y}, ${z}, ${meta.short} ; #${voxelIndex(t, x, y, z)}`);
      }
    }
  }

  return {
    id,
    shortLabel: `t=${t} ${QUADBIT_PLANE_NAMES[t]}`,
    title: `HWA[${t}] · ${QUADBIT_PLANE_NAMES[t]} (${lispCells.length} voxels)`,
    kind: 'epoch',
    accentHex: t === 0 ? '#64748B' : t === 1 ? '#0EA5E9' : t === 2 ? '#D97706' : '#10B981',
    badge: `t=${t}`,
    lispLines: [
      `(. lisp (t ${t} ${QUADBIT_PLANE_NAMES[t]}`,
      ...(lispCells.length > 0 ? lispCells.slice(0, 8) : ['  ()']),
      `))`,
    ],
    asmLines: [
      `.EPOCH t=${t} ${QUADBIT_PLANE_NAMES[t]}`,
      ...(asmCells.length > 0 ? asmCells.slice(0, 8) : ['  LOADN ; empty epoch']),
      'RET',
    ],
    epochT: t,
    isTerminalOrigin: false,
    children: [makeOriginTerminalNode(id)],
  };
}

/**
 * Build the complete finite recursive HWA ASM/Lisp flow tree rooted at `HWA`.
 * Every branch is guaranteed to terminate at an explicit `()` Origin node.
 */
export function buildRecursiveHwaFlow(input: HwaRecursiveFlowInput): HwaFlowNode {
  const rootId = 'HWA';
  const qtWidgets = input.widgets.filter((w) => !w.partId);
  const sensorWidgets = input.widgets.filter((w) => Boolean(w.partId));
  const chain = input.hwaStore ? walkHwaConsChain(input.hwaStore).slice(0, 4) : [];

  const children: HwaFlowNode[] = [];

  // 1. Live Qt<T> UI widgets
  if (qtWidgets.length > 0) {
    const groupId = 'HWA::qt_group';
    children.push({
      id: groupId,
      shortLabel: `Qt<T> (${qtWidgets.length})`,
      title: `Included Qt<T> Widgets (${qtWidgets.length})`,
      kind: 'qt_widget',
      accentHex: '#0EA5E9',
      badge: 'QT<T>',
      lispLines: [
        `(. Qt<T> ; ${qtWidgets.length} surface holons`,
        ...qtWidgets.slice(0, 6).map((w) => `  (${w.qtClass} "${w.id}" "${w.label}")`),
        `)`,
      ],
      asmLines: [
        `; Qt<T> zero-moc dispatch (${qtWidgets.length})`,
        ...qtWidgets.slice(0, 6).map((w) => `FB1_WIDGET "${w.id}", ${w.x}, ${w.y}`),
        'RET',
      ],
      epochT: 1,
      isTerminalOrigin: false,
      children: [
        ...qtWidgets.map((w) => buildWidgetNode(w, input.handlers, groupId)),
        makeOriginTerminalNode(groupId),
      ],
    });
  }

  // 2. Live Sensors
  if (sensorWidgets.length > 0) {
    const groupId = 'HWA::sensor_group';
    children.push({
      id: groupId,
      shortLabel: `Sensors (${sensorWidgets.length})`,
      title: `Included Hardware/Virtual Sensors (${sensorWidgets.length})`,
      kind: 'sensor',
      accentHex: '#E11D48',
      badge: 'SNS',
      lispLines: [
        `(. sensors ; ${sensorWidgets.length} bound IO`,
        ...sensorWidgets.slice(0, 6).map((w) => `  (${w.partId} "${w.label}")`),
        `)`,
      ],
      asmLines: [
        `; Native sensor bindings (${sensorWidgets.length})`,
        ...sensorWidgets.slice(0, 6).map((w) => `IO_READ "${w.id}" ; ${w.partId}`),
        'RET',
      ],
      epochT: 3,
      isTerminalOrigin: false,
      children: [
        ...sensorWidgets.map((w) => buildWidgetNode(w, input.handlers, groupId)),
        makeOriginTerminalNode(groupId),
      ],
    });
  }

  // 3. Live Handlers
  if (input.handlers.length > 0) {
    const groupId = 'HWA::handler_group';
    children.push({
      id: groupId,
      shortLabel: `Handlers (${input.handlers.length})`,
      title: `Included Lisp/ASM Handlers (${input.handlers.length})`,
      kind: 'handler',
      accentHex: '#F59E0B',
      badge: 'HDL',
      lispLines: [
        `(. handlers ; ${input.handlers.length} rules`,
        ...input.handlers.slice(0, 6).map((h) => `  (${h.widgetId}.${h.event} "${h.label}")`),
        `)`,
      ],
      asmLines: [
        `; FSM handler dispatch (${input.handlers.length})`,
        ...input.handlers.slice(0, 6).map((h) => `JMP_HDL "${h.id}" ; ${h.fromState}->${h.targetState}`),
        'RET',
      ],
      epochT: 2,
      isTerminalOrigin: false,
      children: [
        ...input.handlers.map((h) => buildHandlerNode(h, groupId)),
        makeOriginTerminalNode(groupId),
      ],
    });
  }

  // 4. All 4 temporal voxel epochs HWA[0..3]
  for (const t of [0, 1, 2, 3] as const) {
    children.push(buildEpochNode(input.world, t, rootId));
  }

  // 5. Recent committed HWA[] cons-chain holons
  for (const cell of chain) {
    const cid = `${rootId}::cons_${cell.idx}`;
    children.push({
      id: cid,
      shortLabel: cell.tag,
      title: `HWA[${cell.idx}] · ${cell.layer}:${cell.tag}`,
      kind: 'hwa_cell',
      accentHex: '#6366F1',
      badge: cell.layer,
      lispLines: [
        `(. ${cell.tag} ; seal=0x${(cell.seal32 >>> 0).toString(16).toUpperCase()}`,
        `  "${cell.payload}")`,
      ],
      asmLines: [
        `CONS_TAG  ${cell.tag}`,
        `SEAL32    0x${(cell.seal32 >>> 0).toString(16).toUpperCase()}`,
        'RET',
      ],
      isTerminalOrigin: false,
      children: [makeOriginTerminalNode(cid)],
    });
  }

  // 6. Terminal () Origin always directly reachable from root too
  children.push(makeOriginTerminalNode(rootId));

  return {
    id: rootId,
    shortLabel: 'HWA',
    title: `HWA := (. HWA (. Minecraft 5d HWA[])) · ${input.appName || '()'}`,
    kind: 'root',
    accentHex: '#10B981',
    badge: 'ROOT',
    lispLines: [
      `(. asm (. lisp ()))`,
      `(define HWA (. HWA (. Minecraft 5d HWA[])))`,
      `; Qt<T>:${qtWidgets.length} · Sensors:${sensorWidgets.length} · Handlers:${input.handlers.length}`,
      `; Epochs: CQNL · EBBE · 4dOS · EPOC`,
    ],
    asmLines: [
      `.TARGET ${(input.config.chip ?? 'ESP32S3').toUpperCase()}`,
      `CALL HWA_QT       ; ${qtWidgets.length} widgets`,
      `CALL HWA_SENSORS  ; ${sensorWidgets.length} sensors`,
      `CALL HWA_HANDLERS ; ${input.handlers.length} handlers`,
      `CALL HWA_VOXEL4D  ; 256 cells`,
      `SELF_LOOP *->self->* ; -> ()`,
    ],
    isTerminalOrigin: false,
    children,
  };
}

/**
 * Safely resolve an array of drill-in node IDs into the live breadcrumb trail
 * and active flow node. Invalid/deleted child IDs truncate cleanly at the last valid parent.
 */
export function resolveFlowPath(
  root: HwaFlowNode,
  pathIds: ReadonlyArray<string>
): { trail: HwaFlowNode[]; active: HwaFlowNode } {
  const trail: HwaFlowNode[] = [root];
  let current = root;

  for (const id of pathIds) {
    if (id === root.id && trail.length === 1) continue;
    const next = current.children.find((c) => c.id === id);
    if (!next) break;
    trail.push(next);
    current = next;
  }

  return { trail, active: current };
}

/**
 * Count meaningful expandable children (including the terminal () ground node).
 */
export function getFlowChildCount(node: HwaFlowNode | null | undefined): number {
  if (!node || node.isTerminalOrigin) return 0;
  return node.children.length;
}

/**
 * Find the exact node ID trail from `root` to `targetId`.
 */
export function findFlowNodePathById(root: HwaFlowNode, targetId: string): string[] | null {
  if (root.id === targetId) return [root.id];
  for (const child of root.children) {
    const sub = findFlowNodePathById(child, targetId);
    if (sub) return [root.id, ...sub];
  }
  return null;
}

/**
 * Map a Studio 5D voxel coordinate / blockId / holon metadata to the matching
 * recursive `HwaFlowNode` and its drill-in path so users can "explode" directly
 * into any block that contains children.
 */
export function resolveFlowNodeForVoxel(
  root: HwaFlowNode,
  coord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number; blockId: number },
  holon?: { linkedWidgetId?: string; linkedHandlerId?: string; group?: string }
): { node: HwaFlowNode; pathIds: string[]; nonOriginChildren: number } | null {
  const candidates: string[] = [];

  if (holon?.linkedWidgetId) {
    candidates.push(`HWA::qt_group::w_${holon.linkedWidgetId}`);
    candidates.push(`HWA::sensor_group::w_${holon.linkedWidgetId}`);
  }
  if (holon?.linkedHandlerId) {
    candidates.push(`HWA::handler_group::h_${holon.linkedHandlerId}`);
  }
  if (holon?.group === 'sensor') candidates.push('HWA::sensor_group');
  if (holon?.group === 'ui') candidates.push('HWA::qt_group');
  if (holon?.group === 'lisp') candidates.push('HWA::handler_group');

  // Block-type semantic mapping (VOXEL_PALETTE: 1=(), 2=Qt<T>, 3=Lisp, 4=ASM, 5=6NF, 6=T*)
  if (coord.blockId === 2) candidates.push('HWA::qt_group');
  if (coord.blockId === 3) candidates.push('HWA::handler_group');
  if (coord.blockId === 6) candidates.push(root.id);
  candidates.push(`HWA::t_${coord.t}`);
  candidates.push(root.id);

  for (const cid of candidates) {
    const path = findFlowNodePathById(root, cid);
    if (!path) continue;
    const { active } = resolveFlowPath(root, path);
    if (active.children.length > 0) {
      return {
        node: active,
        pathIds: path,
        nonOriginChildren: active.children.filter((c) => !c.isTerminalOrigin).length,
      };
    }
  }
  return null;
}

