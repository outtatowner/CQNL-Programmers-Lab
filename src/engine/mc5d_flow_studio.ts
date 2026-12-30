import { cornerstoneStageStatus, type Studio5dCornerstoneState } from './cqnl_vm_cornerstone';
/**
 * Pure-logic Progression, Context Hints & Clean Project State for Minecraft 5D Flow Studio
 *
 * 6-stage flow kept in sync with live project + local model output:
 *   () Empty -> AI Design -> UI Layout -> HDL Handlers -> LISP/6NF Logic -> TEST Sim/fb1/ZIP
 */

import type { CodeLang } from './diagnostics';
import type { Datastore6nfDiskState } from './datastore_6nf';
import type { QtLispHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { VoxelWorld } from './voxel_world';

export type FlowStageId = 'empty' | 'ai' | 'layout' | 'handlers' | 'logic' | 'test';
export type StudioDockTab = 'code' | 'fb1' | 'sim' | 'flow';
export type StudioMode = 'idea' | 'test';

export const CLEAN_STUDIO_APP_NAME = 'Untitled ()';
export const CLEAN_STUDIO_LISP = '()';

export interface FlowStageDef {
  id: FlowStageId;
  code: string;
  label: string;
  dockTab: StudioDockTab;
  recommendedBlockId: 1 | 2 | 3 | 4 | 5 | 6;
}

export const FLOW_STAGES: ReadonlyArray<FlowStageDef> = [
  { id: 'empty', code: '()', label: 'Empty', dockTab: 'flow', recommendedBlockId: 1 },
  { id: 'ai', code: 'AI', label: 'Design', dockTab: 'flow', recommendedBlockId: 1 },
  { id: 'layout', code: 'UI', label: 'Layout', dockTab: 'fb1', recommendedBlockId: 2 },
  { id: 'handlers', code: 'HDL', label: 'Handlers', dockTab: 'sim', recommendedBlockId: 3 },
  { id: 'logic', code: 'LISP', label: 'Logic', dockTab: 'code', recommendedBlockId: 5 },
  { id: 'test', code: 'TEST', label: 'Publish', dockTab: 'sim', recommendedBlockId: 6 },
];

export interface FlowStageStatus {
  id: FlowStageId;
  done: boolean;
  count: number;
  /** Optional detail for UI (model name, error, etc.) */
  detail?: string;
}

/** VM-primitive surface the Flow Board treats as "real Lisp". */
const VM_LISP_MARKERS = /\b(define|emit|if|list|cons|car|cdr|\+|\-|\*|\/)\b/;
const UNBOUND_HELPER =
  /\b(make-6nf-entity(?:-type|-tuple)?|set-game-state-|get-game-state-|count)\b/;

export function analyzeLispForFlow(lispCode: string): {
  hasCustom: boolean;
  hasEmit: boolean;
  looksVmLegal: boolean;
  hasUnboundHelpers: boolean;
} {
  const trimmed = lispCode.trim();
  const hasCustom = trimmed.length > 0 && trimmed !== '()';
  const hasEmit = /\(\s*emit\b/.test(trimmed);
  const hasUnboundHelpers = UNBOUND_HELPER.test(trimmed);
  const looksVmLegal = hasCustom && VM_LISP_MARKERS.test(trimmed) && !hasUnboundHelpers;
  return { hasCustom, hasEmit, looksVmLegal, hasUnboundHelpers };
}

/**
 * Flow Board statuses — always derived from live Studio state so the board
 * cannot drift from the model / Lisp / widgets / handlers / 6NF / VM.
 */
export function computeFlowStageStatuses(input: {
  appName: string;
  world: VoxelWorld;
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  lispCode: string;
  disk6nf: Datastore6nfDiskState;
  vmOk: boolean;
  /** Optional: last Ollama model that contributed design */
  lastModel?: string;
}): FlowStageStatus[] {
  let placedBlocks = 0;
  for (let i = 0; i < input.world.cells.length; i += 1) {
    if (input.world.cells[i] > 0) placedBlocks += 1;
  }

  const lisp = analyzeLispForFlow(input.lispCode);
  const hasAiDesign =
    (input.appName.trim() !== '' && input.appName.trim() !== CLEAN_STUDIO_APP_NAME) ||
    input.widgets.length > 0 ||
    lisp.hasCustom;
  const hasWidgets = input.widgets.length > 0;
  const hasHandlers = input.handlers.length > 0;
  const hasAtoms = input.disk6nf.atoms.length > 0;

  // Logic is "done" only when there is custom Lisp that looks VM-legal OR real 6NF atoms.
  // Unbound AI helpers keep logic incomplete so the Flow Board stays honest.
  const logicDone = (lisp.looksVmLegal && lisp.hasEmit) || (hasAtoms && !lisp.hasUnboundHelpers);

  // Publish only when VM is ok and we have something real to show.
  const testDone =
    input.vmOk && !lisp.hasUnboundHelpers && (hasWidgets || lisp.looksVmLegal);

  return [
    {
      id: 'empty',
      done: true,
      count: placedBlocks,
      detail: placedBlocks > 0 ? `${placedBlocks} blocks` : 'seed',
    },
    {
      id: 'ai',
      done: hasAiDesign,
      count: hasAiDesign ? 1 : 0,
      detail: input.lastModel ? `model ${input.lastModel}` : hasAiDesign ? 'named' : undefined,
    },
    {
      id: 'layout',
      done: hasWidgets,
      count: input.widgets.length,
      detail: hasWidgets ? `${input.widgets.length} widgets` : undefined,
    },
    {
      id: 'handlers',
      done: hasHandlers,
      count: input.handlers.length,
      detail: hasHandlers ? `${input.handlers.length} edges` : undefined,
    },
    {
      id: 'logic',
      done: logicDone,
      count: hasAtoms ? input.disk6nf.atoms.length : lisp.hasEmit ? 1 : 0,
      detail: lisp.hasUnboundHelpers
        ? 'unbound helpers — tighten Lisp'
        : lisp.looksVmLegal
          ? 'VM-legal Lisp'
          : hasAtoms
            ? `${input.disk6nf.atoms.length} atoms`
            : undefined,
    },
    {
      id: 'test',
      done: testDone,
      count: testDone ? 1 : 0,
      detail: !input.vmOk
        ? 'VM error'
        : lisp.hasUnboundHelpers
          ? 'blocked by unbound'
          : testDone
            ? 'ready'
            : undefined,
    },
  ];
}

/** Active stage = first incomplete stage after empty (or test if all done). */
export function activeFlowStageId(statuses: ReadonlyArray<FlowStageStatus>): FlowStageId {
  for (const s of statuses) {
    if (s.id === 'empty') continue;
    if (!s.done) return s.id;
  }
  return 'test';
}

export function isCleanProject(input: {
  appName: string;
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  lispCode: string;
  disk6nf: Datastore6nfDiskState;
}): boolean {
  const t = input.lispCode.trim();
  return (
    input.appName === CLEAN_STUDIO_APP_NAME &&
    input.widgets.length === 0 &&
    input.handlers.length === 0 &&
    input.disk6nf.atoms.length === 0 &&
    (t === '' || t === '()')
  );
}

export interface SyntaxHint {
  label: string;
  insert: string;
  kind: 'op' | 'ctrl' | 'io' | 'data';
}

const LISP_HINTS: ReadonlyArray<SyntaxHint> = [
  { label: 'define', insert: '(define x 0)', kind: 'op' },
  { label: 'emit', insert: '(emit x)', kind: 'io' },
  { label: 'if', insert: '(if (> x 0) 1 0)', kind: 'ctrl' },
  { label: '+', insert: '(+ 20 22)', kind: 'op' },
  { label: '-', insert: '(- a b)', kind: 'op' },
  { label: 'list', insert: '(list 1 2 3)', kind: 'data' },
  { label: '()', insert: '()', kind: 'data' },
];

const ASM_HINTS: ReadonlyArray<SyntaxHint> = [
  { label: 'LOADN', insert: 'LOADN', kind: 'data' },
  { label: 'LOADI', insert: 'LOADI R0, 42', kind: 'op' },
  { label: 'ADD', insert: 'ADD R0, R0, R1', kind: 'op' },
  { label: 'EMIT', insert: 'EMIT R0', kind: 'io' },
  { label: 'HALT', insert: 'HALT', kind: 'ctrl' },
];

const JSON_6NF_HINTS: ReadonlyArray<SyntaxHint> = [
  {
    label: 'int',
    insert:
      '{"entityType":"sensor","entityId":"s1","attr":"val","value":"24","valueType":"int"}',
    kind: 'data',
  },
  {
    label: 'bool',
    insert:
      '{"entityType":"relay","entityId":"r1","attr":"on","value":"true","valueType":"bool"}',
    kind: 'ctrl',
  },
  {
    label: 'text',
    insert:
      '{"entityType":"app","entityId":"main","attr":"state","value":"RUN","valueType":"text"}',
    kind: 'io',
  },
];

export function getContextualHints(source: string, lang: CodeLang): ReadonlyArray<SyntaxHint> {
  if (lang === 'asm') return ASM_HINTS;
  if (lang === 'json') return JSON_6NF_HINTS;

  const lower = source.toLowerCase();
  const tail = lower.slice(-24);
  if (tail.includes('if')) {
    return [
      { label: '>', insert: '(> temp 24)', kind: 'ctrl' },
      { label: '<', insert: '(< temp 18)', kind: 'ctrl' },
      { label: '=', insert: '(= state 1)', kind: 'ctrl' },
      ...LISP_HINTS.filter((h) => h.label !== 'if'),
    ];
  }
  if (tail.includes('define')) {
    return [
      { label: 'temp', insert: '(define temp 24)', kind: 'data' },
      { label: 'limit', insert: '(define limit 26)', kind: 'data' },
      ...LISP_HINTS.filter((h) => h.label !== 'define'),
    ];
  }
  return LISP_HINTS;
}


/** Append VM mesh cornerstone stage when studio state is available. */
export function withCornerstoneStage<T extends { id: string; label: string; ok: boolean; detail: string }>(
  stages: T[],
  cornerstone: Studio5dCornerstoneState
): T[] {
  const c = cornerstoneStageStatus(cornerstone);
  return [...stages, c as unknown as T];
}
