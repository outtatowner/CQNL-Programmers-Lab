/**
 * Pure-logic WYSIWYG Lisp Logic & Qt<T> Handler Editor + Combined ASM/LISP
 * State Machine Visualizer Engine.
 *
 * Lets students attach visual Lisp logic blocks to any Qt<T> element without
 * memorizing parentheses, compiles each handler down to real register-machine
 * ASM via `compileLispToAsm` + `assemble` + `runVM`, and derives a layered
 * state-machine graph uniting Lisp triggers, 6NF datastore writes, and ASM ops.
 */

import { compileLispToAsm, formatValue } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import type { QtCanvasWidget } from './qt_wysiwyg';
import { getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';

export type HandlerEventType =
  | 'onClick'
  | 'onChange'
  | 'onToggle'
  | 'onTick'
  | 'onBoot'
  | 'onDbCommit';

export type LogicBlockKind =
  | 'define_var'
  | 'math_op'
  | 'if_branch'
  | 'clamp_ban3'
  | 'set_widget'
  | 'db_put'
  | 'emit'
  | 'transition'
  | 'raw_lisp';

export interface LispLogicBlock {
  id: string;
  kind: LogicBlockKind;
  name?: string;
  op?: '+' | '-' | '*' | '/';
  argA?: string;
  argB?: string;
  cond?: string;
  thenExpr?: string;
  elseExpr?: string;
  targetWidgetId?: string;
  entityType?: string;
  entityId?: string;
  attr?: string;
  value?: string;
  rawExpr?: string;
}

export interface QtLispHandler {
  id: string;
  widgetId: string; // widget.id or 'system'
  event: HandlerEventType;
  label: string;
  fromState: string;
  targetState: string;
  guardExpr: string;
  blocks: LispLogicBlock[];
}

export interface LogicBlockTemplate {
  kind: LogicBlockKind;
  label: string;
  description: string;
  makeDefault: (id: string, firstWidgetId: string) => LispLogicBlock;
}

export const LOGIC_BLOCK_TEMPLATES: ReadonlyArray<LogicBlockTemplate> = [
  {
    kind: 'define_var',
    label: 'Define Variable',
    description: 'Bind a named value in Lisp scope.',
    makeDefault: (id) => ({ id, kind: 'define_var', name: 'val', value: '22' }),
  },
  {
    kind: 'math_op',
    label: 'Arithmetic Op',
    description: 'Compute (+ - * /) into a variable.',
    makeDefault: (id) => ({ id, kind: 'math_op', name: 'res', op: '+', argA: 'val', argB: '1' }),
  },
  {
    kind: 'clamp_ban3',
    label: 'BAN3 Clamp',
    description: 'Clamp integer inside safe [min, max] rail.',
    makeDefault: (id) => ({ id, kind: 'clamp_ban3', name: 'safe', value: 'res', argA: '0', argB: '100' }),
  },
  {
    kind: 'if_branch',
    label: 'If / Else',
    description: 'Branch conditionally with Lisp (if ...).',
    makeDefault: (id) => ({ id, kind: 'if_branch', name: 'out', cond: '(> val 20)', thenExpr: '1', elseExpr: '0' }),
  },
  {
    kind: 'set_widget',
    label: 'Update Qt<T>',
    description: 'Write a new display value to a widget.',
    makeDefault: (id, firstWidgetId) => ({ id, kind: 'set_widget', targetWidgetId: firstWidgetId || 'lcd', value: '22' }),
  },
  {
    kind: 'db_put',
    label: '6NF Disk Put',
    description: 'Persist an atomic fact to /spiffs/6nf/.',
    makeDefault: (id) => ({ id, kind: 'db_put', entityType: 'zone', entityId: 'z1', attr: 'setpoint_c', value: '22' }),
  },
  {
    kind: 'emit',
    label: 'Emit Output',
    description: 'Send evaluated value to VM output & fb1.',
    makeDefault: (id) => ({ id, kind: 'emit', value: 'res' }),
  },
  {
    kind: 'transition',
    label: 'State Transition',
    description: 'Move the app state machine to a state.',
    makeDefault: (id) => ({ id, kind: 'transition', value: 'ACTIVE' }),
  },
  {
    kind: 'raw_lisp',
    label: 'Custom Lisp',
    description: 'Inline S-expression with full syntax help.',
    makeDefault: (id) => ({ id, kind: 'raw_lisp', rawExpr: '(emit (* 6 7))' }),
  },
];

export const HANDLER_EVENT_TYPES: ReadonlyArray<HandlerEventType> = [
  'onClick',
  'onChange',
  'onToggle',
  'onTick',
  'onBoot',
  'onDbCommit',
];

function sanitizeIdent(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '').trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

export function blockToLisp(block: LispLogicBlock, definedVars?: ReadonlySet<string>): string {
  switch (block.kind) {
    case 'define_var': {
      const name = sanitizeIdent(block.name, 'val');
      const v = (block.value ?? '0').trim() || '0';
      return `(define ${name} ${v})`;
    }
    case 'math_op': {
      const name = sanitizeIdent(block.name, 'res');
      const op = block.op ?? '+';
      const a = (block.argA ?? '0').trim() || '0';
      const b = (block.argB ?? '0').trim() || '0';
      return `(define ${name} (${op} ${a} ${b}))`;
    }
    case 'clamp_ban3': {
      const name = sanitizeIdent(block.name, 'safe');
      const src = (block.value ?? '0').trim() || '0';
      const minV = (block.argA ?? '-28').trim() || '-28';
      const maxV = (block.argB ?? '28').trim() || '28';
      return `(define ${name} (if (< ${src} ${minV}) ${minV} (if (> ${src} ${maxV}) ${maxV} ${src})))`;
    }
    case 'if_branch': {
      const name = sanitizeIdent(block.name, 'branch_out');
      const cond = (block.cond ?? '(= 1 1)').trim() || '(= 1 1)';
      const tExpr = (block.thenExpr ?? '1').trim() || '1';
      const eExpr = (block.elseExpr ?? '0').trim() || '0';
      return `(define ${name} (if ${cond} ${tExpr} ${eExpr}))`;
    }
    case 'set_widget': {
      const wid = sanitizeIdent(block.targetWidgetId, 'lcd');
      const val = (block.value ?? '0').trim() || '0';
      const isSimpleNum = /^-?\d+$/.test(val) || /^0x[0-9a-fA-F]+$/.test(val);
      const isExprOrQuoted = val.startsWith('(') || val.startsWith("'") || val.startsWith('"');
      const isDefinedVar = definedVars ? definedVars.has(val) : false;
      const safeLisp =
        val === 'true' || val === 'false'
          ? `"${val}"`
          : definedVars && !isSimpleNum && !isExprOrQuoted && !isDefinedVar
            ? `"${val.replace(/"/g, '\\"')}"`
            : val;
      return `; Qt<T> bind: #${wid}.setValue(${val})\n(define ui_${wid} ${safeLisp})`;
    }
    case 'db_put': {
      const et = sanitizeIdent(block.entityType, 'app');
      const eid = sanitizeIdent(block.entityId, 'e1');
      const attr = sanitizeIdent(block.attr, 'value');
      const val = (block.value ?? '0').trim() || '0';
      const isSimpleNum = /^-?\d+$/.test(val) || /^0x[0-9a-fA-F]+$/.test(val);
      const isExprOrQuoted = val.startsWith('(') || val.startsWith("'") || val.startsWith('"');
      const safeLisp = isSimpleNum || isExprOrQuoted ? val : `"${val.replace(/"/g, '\\"')}"`;
      return `; 6NF disk commit: ${et}.${attr}[${eid}] = ${val}\n(define db_${attr} ${safeLisp})`;
    }
    case 'emit': {
      const val = (block.value ?? '0').trim() || '0';
      return `(emit ${val})`;
    }
    case 'transition': {
      const state = sanitizeIdent(block.value, 'IDLE').toUpperCase();
      return `(emit '${state})`;
    }
    case 'raw_lisp':
      return (block.rawExpr ?? '()').trim() || '()';
    default:
      return '()';
  }
}

export function compileHandlerToLisp(handler: QtLispHandler): string {
  const header = `; Handler: ${handler.widgetId}.${handler.event} — ${handler.label}\n; State: ${handler.fromState} -> ${handler.targetState}`;
  const definedVars = new Set<string>();
  const bodyLines: string[] = [];
  for (const block of handler.blocks) {
    bodyLines.push(blockToLisp(block, definedVars));
    if (
      block.kind === 'define_var' ||
      block.kind === 'math_op' ||
      block.kind === 'clamp_ban3' ||
      block.kind === 'if_branch'
    ) {
      const fallback =
        block.kind === 'define_var'
          ? 'val'
          : block.kind === 'math_op'
            ? 'res'
            : block.kind === 'clamp_ban3'
              ? 'safe'
              : 'branch_out';
      definedVars.add(sanitizeIdent(block.name, fallback));
    } else if (block.kind === 'raw_lisp' && block.rawExpr) {
      const re = /\(define\s+([A-Za-z_][A-Za-z0-9_]*)\b/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(block.rawExpr)) !== null) {
        definedVars.add(m[1]);
      }
    }
  }
  return `${header}\n${bodyLines.join('\n') || '(emit 0)'}`;
}

export interface CompiledHandlerResult {
  handlerId: string;
  lisp: string;
  asm: string;
  asmLines: string[];
  errors: string[];
  output: string[];
  cycles: number;
  heapCells: number;
  dbWrites: Array<{ entityType: string; entityId: string; attr: string; value: string }>;
  widgetUpdates: Array<{ targetWidgetId: string; value: string }>;
}

export function compileAndTestHandler(handler: QtLispHandler): CompiledHandlerResult {
  const lisp = compileHandlerToLisp(handler);
  const compiled = compileLispToAsm(lisp);
  const errors = compiled.errors.map((e) => e.message);

  let asmLines: string[] = [];
  let output: string[] = [];
  let cycles = 0;
  let heapCells = 0;
  let globals: Record<string, Parameters<typeof formatValue>[0]> = {};
  let heap: Parameters<typeof formatValue>[1] = [];

  if (errors.length === 0) {
    const program = assemble(compiled.asm, compiled.lineMap);
    if (program.errors.length > 0) {
      errors.push(...program.errors.map((e) => e.message));
    } else {
      asmLines = compiled.asm
        .split(/\r?\n/)
        .map((l) => l.replace(/;.*$/, '').trim())
        .filter(Boolean);
      const vm = runVM(createInitialVMState(), program, 1200);
      output = vm.output;
      cycles = vm.cycles;
      heapCells = vm.heap.length;
      globals = vm.globals;
      heap = vm.heap;
      if (vm.error) errors.push(vm.error.message);
    }
  }

  const dbWrites = handler.blocks
    .filter((b) => b.kind === 'db_put')
    .map((b) => ({
      entityType: sanitizeIdent(b.entityType, 'app'),
      entityId: sanitizeIdent(b.entityId, 'e1'),
      attr: sanitizeIdent(b.attr, 'value'),
      value: (b.value ?? '0').trim() || '0',
    }));

  const widgetUpdates = handler.blocks
    .filter((b) => b.kind === 'set_widget')
    .map((b) => {
      const wid = sanitizeIdent(b.targetWidgetId, 'lcd');
      const rawVal = (b.value ?? '0').trim() || '0';
      const evaluated = globals[`ui_${wid}`];
      let resolved = rawVal;
      if (evaluated) {
        const formatted = formatValue(evaluated, heap);
        resolved =
          evaluated.kind === 'string' && formatted.startsWith('"') && formatted.endsWith('"')
            ? formatted.slice(1, -1)
            : formatted;
      }
      return {
        targetWidgetId: wid,
        value: resolved,
      };
    });

  return {
    handlerId: handler.id,
    lisp,
    asm: compiled.asm,
    asmLines,
    errors,
    output,
    cycles,
    heapCells,
    dbWrites,
    widgetUpdates,
  };
}

/**
 * Generates default handlers wired to the current Qt<T> widgets so students
 * immediately see a living, runnable handler pipeline & state machine.
 */
export function buildDefaultHandlersForWidgets(
  widgets: QtCanvasWidget[],
  appName: string
): QtLispHandler[] {
  const lower = appName.toLowerCase();
  const has = (id: string) => widgets.some((w) => w.id === id);

  if (/thermostat/.test(lower) && has('apply')) {
    return [
      {
        id: 'h_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Boot Zone 1',
        fromState: 'BOOT',
        targetState: 'IDLE',
        guardExpr: '',
        blocks: [
          { id: 'b_b1', kind: 'define_var', name: 'temp', value: '22' },
          { id: 'b_b2', kind: 'emit', value: 'temp' },
        ],
      },
      {
        id: 'h_apply',
        widgetId: 'apply',
        event: 'onClick',
        label: 'Apply Setpoint',
        fromState: 'IDLE',
        targetState: 'HEATING',
        guardExpr: '(> setpoint 16)',
        blocks: [
          { id: 'b_a1', kind: 'define_var', name: 'setpoint', value: '22' },
          { id: 'b_a2', kind: 'clamp_ban3', name: 'safe_sp', value: 'setpoint', argA: '10', argB: '32' },
          { id: 'b_a3', kind: 'math_op', name: 'duty', op: '*', argA: 'safe_sp', argB: '3' },
          { id: 'b_a4', kind: 'db_put', entityType: 'zone', entityId: 'z1', attr: 'setpoint_c', value: '22' },
          { id: 'b_a5', kind: 'set_widget', targetWidgetId: has('lcd') ? 'lcd' : 'apply', value: 'safe_sp' },
          { id: 'b_a6', kind: 'emit', value: 'duty' },
        ],
      },
      {
        id: 'h_heat',
        widgetId: has('heat') ? 'heat' : 'apply',
        event: 'onToggle',
        label: 'Toggle BAN3 Guard',
        fromState: 'HEATING',
        targetState: 'GUARDED',
        guardExpr: '',
        blocks: [
          { id: 'b_g1', kind: 'define_var', name: 'guard_ok', value: '1' },
          { id: 'b_g2', kind: 'db_put', entityType: 'zone', entityId: 'z1', attr: 'ban3_guard', value: 'true' },
          { id: 'b_g3', kind: 'emit', value: 'guard_ok' },
        ],
      },
      {
        id: 'h_commit',
        widgetId: 'system',
        event: 'onDbCommit',
        label: 'Seal 6NF Log',
        fromState: 'GUARDED',
        targetState: 'IDLE',
        guardExpr: '',
        blocks: [
          { id: 'b_c1', kind: 'db_put', entityType: 'zone', entityId: 'z1', attr: 'pwm_duty', value: '66' },
          { id: 'b_c2', kind: 'transition', value: 'IDLE' },
        ],
      },
    ];
  }

  const firstBtn = widgets.find((w) => w.qtClass === 'QPushButton' || w.qtClass === 'QToolButton');
  const firstInput = widgets.find(
    (w) => w.qtClass === 'QSlider' || w.qtClass === 'QDial' || w.qtClass === 'QSpinBox' || w.qtClass === 'QCheckBox'
  );
  const firstDisp = widgets.find((w) => w.qtClass === 'QLCDNumber' || w.qtClass === 'QLineEdit');

  const handlers: QtLispHandler[] = [
    {
      id: 'h_boot',
      widgetId: 'system',
      event: 'onBoot',
      label: 'Init App',
      fromState: 'BOOT',
      targetState: 'IDLE',
      guardExpr: '',
      blocks: [
        { id: 'b_init', kind: 'define_var', name: 'acc', value: '0' },
        { id: 'b_emit', kind: 'emit', value: 'acc' },
      ],
    },
  ];

  if (firstBtn) {
    handlers.push({
      id: 'h_btn_primary',
      widgetId: firstBtn.id,
      event: 'onClick',
      label: `${firstBtn.label || firstBtn.id} Action`,
      fromState: 'IDLE',
      targetState: 'COMPUTED',
      guardExpr: '',
      blocks: [
        { id: 'b_m1', kind: 'math_op', name: 'res', op: '*', argA: '6', argB: '7' },
        { id: 'b_m2', kind: 'db_put', entityType: 'eval', entityId: 'last', attr: 'result', value: '42' },
        ...(firstDisp
          ? [{ id: 'b_m3', kind: 'set_widget' as const, targetWidgetId: firstDisp.id, value: 'res' }]
          : []),
        { id: 'b_m4', kind: 'emit', value: 'res' },
      ],
    });
  }

  if (firstInput) {
    handlers.push({
      id: 'h_input_change',
      widgetId: firstInput.id,
      event: firstInput.qtClass === 'QCheckBox' ? 'onToggle' : 'onChange',
      label: `Update ${firstInput.label || firstInput.id}`,
      fromState: firstBtn ? 'COMPUTED' : 'IDLE',
      targetState: 'SYNCED',
      guardExpr: '',
      blocks: [
        { id: 'b_i1', kind: 'define_var', name: 'in_val', value: '64' },
        { id: 'b_i2', kind: 'clamp_ban3', name: 'safe', value: 'in_val', argA: '0', argB: '100' },
        { id: 'b_i3', kind: 'emit', value: 'safe' },
      ],
    });
  }

  handlers.push({
    id: 'h_tick',
    widgetId: 'system',
    event: 'onTick',
    label: 'Return Idle',
    fromState: firstInput ? 'SYNCED' : firstBtn ? 'COMPUTED' : 'IDLE',
    targetState: 'IDLE',
    guardExpr: '',
    blocks: [{ id: 'b_t1', kind: 'transition', value: 'IDLE' }],
  });

  return handlers;
}

// ---------------------------------------------------------------------------
// Combined ASM + LISP State Machine Graph Builder
// ---------------------------------------------------------------------------

export interface StateMachineNode {
  id: string;
  label: string;
  kind: 'boot' | 'state' | 'terminal';
  x: number; // SVG logical coordinate
  y: number;
  incomingCount: number;
  outgoingCount: number;
  hasDbWrite: boolean;
  hasAsm: boolean;
  asmOpCount: number;
}

export interface StateMachineEdge {
  id: string;
  handlerId: string;
  from: string;
  to: string;
  eventLabel: string;
  guardExpr: string;
  lispPreview: string;
  asmPreview: string[];
  asmOpCount: number;
  cycles: number;
  outputPreview: string;
  dbWriteCount: number;
  hasErrors: boolean;
  isSelfLoop: boolean;
  isBackEdge: boolean;
  controlX: number;
  controlY: number;
}

export interface LogicStateMachine {
  nodes: StateMachineNode[];
  edges: StateMachineEdge[];
  compiledByHandler: Record<string, CompiledHandlerResult>;
  totalAsmOps: number;
  totalDbWrites: number;
  totalErrors: number;
  svgWidth: number;
  svgHeight: number;
}

/**
 * Derives a clean layered SVG state machine from all attached Qt<T> handlers
 * and their real compiled Lisp -> ASM instruction streams.
 */
export function buildLogicStateMachine(handlers: QtLispHandler[]): LogicStateMachine {
  const compiledByHandler: Record<string, CompiledHandlerResult> = {};
  const stateOrder: string[] = [];
  const pushState = (name: string) => {
    const clean = sanitizeIdent(name, 'IDLE').toUpperCase();
    if (!stateOrder.includes(clean)) stateOrder.push(clean);
    return clean;
  };

  pushState('BOOT');
  pushState('IDLE');

  let totalAsmOps = 0;
  let totalDbWrites = 0;
  let totalErrors = 0;

  const rawEdges: Array<{
    handler: QtLispHandler;
    from: string;
    to: string;
    compiled: CompiledHandlerResult;
  }> = [];

  for (const h of handlers) {
    const from = pushState(h.fromState || 'IDLE');
    const to = pushState(h.targetState || 'IDLE');
    const compiled = compileAndTestHandler(h);
    compiledByHandler[h.id] = compiled;
    totalAsmOps += compiled.asmLines.length;
    totalDbWrites += compiled.dbWrites.length;
    totalErrors += compiled.errors.length;
    rawEdges.push({ handler: h, from, to, compiled });
  }

  // Layout states neatly across horizontal/two-row SVG grid
  const colCount = Math.min(4, Math.max(2, stateOrder.length));
  const cellW = 230;
  const cellH = 128;
  const padX = 88;
  const padY = 96;
  const rows = Math.ceil(stateOrder.length / colCount);
  const svgWidth = Math.max(640, padX * 2 + (colCount - 1) * cellW);
  const svgHeight = Math.max(250, padY * 2 + (rows - 1) * cellH + 56);

  const nodePos = new Map<string, { x: number; y: number; index: number }>();
  const nodes: StateMachineNode[] = stateOrder.map((stateId, idx) => {
    const row = Math.floor(idx / colCount);
    const colInRow = idx % colCount;
    // Snake second row for clean forward/back loops
    const col = row % 2 === 1 ? colCount - 1 - colInRow : colInRow;
    const x = padX + col * cellW;
    const y = padY + row * cellH;
    nodePos.set(stateId, { x, y, index: idx });

    const outgoing = rawEdges.filter((e) => e.from === stateId);
    const incoming = rawEdges.filter((e) => e.to === stateId);
    const hasDbWrite = incoming.some((e) => e.compiled.dbWrites.length > 0);
    const asmOpCount = incoming.reduce((s, e) => s + e.compiled.asmLines.length, 0);

    return {
      id: stateId,
      label: stateId,
      kind: stateId === 'BOOT' ? 'boot' : stateId === 'HALT' ? 'terminal' : 'state',
      x,
      y,
      incomingCount: incoming.length,
      outgoingCount: outgoing.length,
      hasDbWrite,
      hasAsm: asmOpCount > 0,
      asmOpCount,
    };
  });

  const pairCounts = new Map<string, number>();
  const edges: StateMachineEdge[] = rawEdges.map(({ handler, from, to, compiled }) => {
    const pFrom = nodePos.get(from)!;
    const pTo = nodePos.get(to)!;
    const isSelfLoop = from === to;
    const isBackEdge = pTo.index < pFrom.index;
    const pairKey = `${from}->${to}`;
    const dupIdx = pairCounts.get(pairKey) ?? 0;
    pairCounts.set(pairKey, dupIdx + 1);

    const mx = (pFrom.x + pTo.x) / 2;
    const my = (pFrom.y + pTo.y) / 2;
    const curveOffset = isSelfLoop ? -64 : isBackEdge ? 86 + dupIdx * 28 : -66 - dupIdx * 28;

    return {
      id: `edge_${handler.id}`,
      handlerId: handler.id,
      from,
      to,
      eventLabel: `${handler.widgetId}.${handler.event}`,
      guardExpr: handler.guardExpr,
      lispPreview: compiled.lisp,
      asmPreview: compiled.asmLines.slice(0, 12),
      asmOpCount: compiled.asmLines.length,
      cycles: compiled.cycles,
      outputPreview: compiled.output.join(' · ') || '()',
      dbWriteCount: compiled.dbWrites.length,
      hasErrors: compiled.errors.length > 0,
      isSelfLoop,
      isBackEdge,
      controlX: mx,
      controlY: my + curveOffset,
    };
  });

  return {
    nodes,
    edges,
    compiledByHandler,
    totalAsmOps,
    totalDbWrites,
    totalErrors,
    svgWidth,
    svgHeight,
  };
}

/**
 * Combines all Qt<T> handlers into a single runnable Lisp program +
 * C++17 dispatch header (`src/qt_handlers.h`) for Flash ZIP export.
 */
export function buildHandlersBundleHeader(
  handlers: QtLispHandler[],
  appName: string,
  profile: Esp32DisplayProfile
): string {
  const meta = getEsp32Profile(profile);
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');

  const compiled = handlers.map((h) => ({ h, c: compileAndTestHandler(h) }));

  const asmArrays = compiled
    .map(({ c }, idx) => {
      const ops = c.asmLines.slice(0, 24);
      const body = ops.length > 0 ? ops.map((op) => `  "${esc(op)}",`).join('\n') : '  "HALT",';
      return `static const char* CQNL_H_ASM_${idx}[] = {\n${body}\n};`;
    })
    .join('\n\n');

  const dbWriteRows: string[] = [];
  const uiUpdateRows: string[] = [];

  const rows = compiled
    .map(({ h, c }, idx) => {
      const dbStart = dbWriteRows.length;
      for (const w of c.dbWrites) {
        dbWriteRows.push(
          `  { "${esc(w.entityType)}", "${esc(w.entityId)}", "${esc(w.attr)}", "${esc(w.value)}" },`
        );
      }
      const uiStart = uiUpdateRows.length;
      for (const u of c.widgetUpdates) {
        uiUpdateRows.push(`  { "${esc(u.targetWidgetId)}", "${esc(u.value)}" },`);
      }
      const asmLen = Math.min(24, Math.max(1, c.asmLines.length));
      const sampleOut = esc(c.output.join(',') || '()');
      return `  { "${esc(h.id)}", "${esc(h.widgetId)}", "${esc(h.event)}", "${esc(h.fromState)}", "${esc(h.targetState)}", "${sampleOut}", CQNL_H_ASM_${idx}, ${asmLen}u, ${dbStart}u, ${c.dbWrites.length}u, ${uiStart}u, ${c.widgetUpdates.length}u },`;
    })
    .join('\n');

  const initFsm = esc(handlers[0]?.fromState || 'BOOT');

  return `// Auto-generated Executable Qt<T> Lisp Handler & State Machine Runtime (${esc(appName)})
// Target: ${meta.label} · 0 moc overhead · hwa dispatch · ASM + 6NF + UI closed-loop
#pragma once
#include <cstdint>
#include <cstring>

struct CqnlHandlerDbWrite {
  const char* entity_type;
  const char* entity_id;
  const char* attr;
  const char* value;
};

struct CqnlHandlerUiUpdate {
  const char* target_widget_id;
  const char* value;
};

struct CqnlHandlerEdge {
  const char* id;
  const char* widget_id;
  const char* event_name;
  const char* from_state;
  const char* to_state;
  const char* sample_out;
  const char** asm_ops;
  uint16_t asm_op_count;
  uint16_t db_start;
  uint16_t db_write_count;
  uint16_t ui_start;
  uint16_t ui_update_count;
};

${asmArrays || '// (no per-handler ASM emitted)'}

static const CqnlHandlerDbWrite CQNL_HANDLER_DB_WRITES[] = {
${dbWriteRows.join('\n') || '  { "", "", "", "" },'}
};

static const CqnlHandlerUiUpdate CQNL_HANDLER_UI_UPDATES[] = {
${uiUpdateRows.join('\n') || '  { "", "" },'}
};

static constexpr uint16_t CQNL_HANDLER_COUNT = ${handlers.length}u;
static constexpr uint16_t CQNL_HANDLER_DB_WRITE_TOTAL = ${dbWriteRows.length}u;
static constexpr uint16_t CQNL_HANDLER_UI_UPDATE_TOTAL = ${uiUpdateRows.length}u;

static const CqnlHandlerEdge CQNL_HANDLER_EDGES[] = {
${rows || '  // (no handlers attached)'}
};

static const char* cqnl_fsm_state = "${initFsm}";
static const char* cqnl_last_handler_id = "none";
static const char* cqnl_last_handler_out = "()";
static uint32_t cqnl_handler_fire_count = 0u;
static uint32_t cqnl_last_tick_ms = 0u;

inline uint16_t cqnl_dispatch_handler(const char* widget_id, const char* event_name) {
  uint16_t fired = 0u;
  for (uint16_t i = 0; i < CQNL_HANDLER_COUNT; ++i) {
    const CqnlHandlerEdge& e = CQNL_HANDLER_EDGES[i];
    const bool widgetMatch = !widget_id || widget_id[0] == '\\0' || std::strcmp(e.widget_id, widget_id) == 0;
    const bool eventMatch = !event_name || event_name[0] == '\\0' || std::strcmp(e.event_name, event_name) == 0;
    if (!widgetMatch || !eventMatch) continue;
    cqnl_fsm_state = e.to_state;
    cqnl_last_handler_id = e.id;
    cqnl_last_handler_out = e.sample_out;
    ++cqnl_handler_fire_count;
    ++fired;
#ifdef ARDUINO
    Serial.printf("[HDL] %s (%s.%s) %s->%s ops=%u db=%u ui=%u out=%s\\n",
                  e.id, e.widget_id, e.event_name, e.from_state, e.to_state,
                  e.asm_op_count, e.db_write_count, e.ui_update_count, e.sample_out);
#endif
  }
  return fired;
}

inline uint16_t cqnl_dispatch_boot_handlers() {
  return cqnl_dispatch_handler("", "onBoot");
}

inline uint16_t cqnl_dispatch_tick_handlers(uint32_t now_ms, uint32_t interval_ms = 1000u) {
  if ((uint32_t)(now_ms - cqnl_last_tick_ms) < interval_ms) return 0u;
  cqnl_last_tick_ms = now_ms;
  return cqnl_dispatch_handler("", "onTick");
}

#ifdef ARDUINO
inline String cqnl_handlers_json() {
  String out = "[";
  for (uint16_t i = 0; i < CQNL_HANDLER_COUNT; ++i) {
    const CqnlHandlerEdge& e = CQNL_HANDLER_EDGES[i];
    if (i > 0) out += ",";
    out += String("{\\"id\\":\\"") + e.id + "\\",\\"widget\\":\\"" + e.widget_id +
           "\\",\\"event\\":\\"" + e.event_name + "\\",\\"from\\":\\"" + e.from_state +
           "\\",\\"to\\":\\"" + e.to_state + "\\",\\"ops\\":" + String(e.asm_op_count) +
           ",\\"db\\":" + String(e.db_write_count) + ",\\"ui\\":" + String(e.ui_update_count) +
           ",\\"out\\":\\"" + e.sample_out + "\\"}";
  }
  out += "]";
  return out;
}
#endif
`;
}

// ---------------------------------------------------------------------------
// Handler <-> Qt<T> Widget Link Resolution Helpers
// ---------------------------------------------------------------------------

export interface ResolvedHandlerLinks {
  explicitTargetIds: string[];
  displayTargetId: string | null;
  emitsToDisplay: boolean;
  dbWriteTables: string[];
  allTargetIds: string[];
}

export function findPrimaryDisplayWidget(widgets: QtCanvasWidget[]): QtCanvasWidget | null {
  return (
    widgets.find((w) => w.qtClass === 'QLCDNumber') ??
    widgets.find((w) => w.qtClass === 'QLineEdit') ??
    null
  );
}

export function resolveHandlerLinks(
  handler: QtLispHandler,
  widgets: QtCanvasWidget[]
): ResolvedHandlerLinks {
  const widgetIds = new Set(widgets.map((w) => w.id));
  const explicitTargetIds: string[] = [];
  const dbWriteTables: string[] = [];
  let emitsToDisplay = false;

  for (const b of handler.blocks) {
    if (b.kind === 'set_widget' && b.targetWidgetId) {
      const tid = sanitizeIdent(b.targetWidgetId, '');
      if (tid && widgetIds.has(tid) && !explicitTargetIds.includes(tid)) {
        explicitTargetIds.push(tid);
      }
    } else if (b.kind === 'emit') {
      emitsToDisplay = true;
    } else if (b.kind === 'db_put') {
      const tbl = `${sanitizeIdent(b.entityType, 'app')}.${sanitizeIdent(b.attr, 'value')}`;
      if (!dbWriteTables.includes(tbl)) dbWriteTables.push(tbl);
    }
  }

  const primaryDisp = findPrimaryDisplayWidget(widgets);
  const displayTargetId = emitsToDisplay && primaryDisp ? primaryDisp.id : null;

  const allTargetIds = [...explicitTargetIds];
  if (displayTargetId && !allTargetIds.includes(displayTargetId)) {
    allTargetIds.push(displayTargetId);
  }

  return {
    explicitTargetIds,
    displayTargetId,
    emitsToDisplay,
    dbWriteTables,
    allTargetIds,
  };
}

export function getHandlersForWidget(
  handlers: QtLispHandler[],
  widgetId: string
): QtLispHandler[] {
  return handlers.filter((h) => h.widgetId === widgetId);
}

export function getIncomingHandlersForWidget(
  handlers: QtLispHandler[],
  widgetId: string,
  widgets: QtCanvasWidget[]
): Array<{ handler: QtLispHandler; via: 'set_widget' | 'emit' }> {
  const results: Array<{ handler: QtLispHandler; via: 'set_widget' | 'emit' }> = [];
  for (const h of handlers) {
    const links = resolveHandlerLinks(h, widgets);
    if (links.explicitTargetIds.includes(widgetId)) {
      results.push({ handler: h, via: 'set_widget' });
    } else if (links.displayTargetId === widgetId) {
      results.push({ handler: h, via: 'emit' });
    }
  }
  return results;
}

export function renameWidgetInHandlers(
  handlers: QtLispHandler[],
  oldId: string,
  newId: string
): QtLispHandler[] {
  if (!oldId || !newId || oldId === newId) return handlers;
  return handlers.map((h) => ({
    ...h,
    widgetId: h.widgetId === oldId ? newId : h.widgetId,
    blocks: h.blocks.map((b) =>
      b.kind === 'set_widget' && b.targetWidgetId === oldId
        ? { ...b, targetWidgetId: newId }
        : b
    ),
  }));
}

/**
 * Returns every handler widgetId or set_widget targetWidgetId that does not
 * correspond to any widget currently present in `widgets`.
 */
const SYSTEM_HANDLER_WIDGET_IDS = new Set(['system']);

export function findDanglingHandlerWidgetIds(
  handlers: ReadonlyArray<QtLispHandler>,
  widgets: ReadonlyArray<QtCanvasWidget>
): Array<{ handlerId: string; field: 'widgetId' | 'targetWidgetId'; missingWidgetId: string }> {
  const validIds = new Set(widgets.map((w) => w.id));
  const dangling: Array<{
    handlerId: string;
    field: 'widgetId' | 'targetWidgetId';
    missingWidgetId: string;
  }> = [];

  for (const h of handlers) {
    if (h.widgetId && !SYSTEM_HANDLER_WIDGET_IDS.has(h.widgetId) && !validIds.has(h.widgetId)) {
      dangling.push({ handlerId: h.id, field: 'widgetId', missingWidgetId: h.widgetId });
    }
    for (const b of h.blocks) {
      if (b.kind === 'set_widget' && b.targetWidgetId && !validIds.has(b.targetWidgetId)) {
        dangling.push({
          handlerId: h.id,
          field: 'targetWidgetId',
          missingWidgetId: b.targetWidgetId,
        });
      }
    }
  }
  return dangling;
}

/**
 * Reconciles handlers against the live widget list so zero dangling widget IDs
 * remain after widget edits, deletions, or UML materialization.
 */
export function reconcileHandlersWithWidgets(
  handlers: ReadonlyArray<QtLispHandler>,
  widgets: ReadonlyArray<QtCanvasWidget>
): QtLispHandler[] {
  if (handlers.length === 0) return [];
  const validIds = new Set(widgets.map((w) => w.id));
  const fallbackDisplay = findPrimaryDisplayWidget([...widgets]);
  const fallbackDisplayId = fallbackDisplay?.id ?? widgets[0]?.id ?? '';

  return handlers
    .filter(
      (h) =>
        Boolean(h.widgetId) &&
        (SYSTEM_HANDLER_WIDGET_IDS.has(h.widgetId) || validIds.has(h.widgetId))
    )
    .map((h) => ({
      ...h,
      blocks: h.blocks.map((b) => {
        if (b.kind === 'set_widget' && b.targetWidgetId && !validIds.has(b.targetWidgetId)) {
          return fallbackDisplayId
            ? { ...b, targetWidgetId: fallbackDisplayId }
            : { ...b, targetWidgetId: h.widgetId };
        }
        return b;
      }),
    }));
}

