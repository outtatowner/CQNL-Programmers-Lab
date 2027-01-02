/**
 * End-to-End Stateful Project Ledger & Additive/Iterative Merge Engine.
 *
 * Prevents destructive step-to-step JSON replacement across the recursive
 * specialist pipeline. Every specialist receives the full canonical
 * `CumulativeProjectState` (revision vN) and merges its domain delta
 * additively/iteratively onto the existing project state, preserving prior
 * classes, invariants, widget IDs, handlers, Lisp definitions, 6NF atoms,
 * UX layout plans, and hardware media/edge-compute plans.
 */

import {
  getEffectiveFlashMb,
  getEffectivePsramMb,
  type Esp32BoardConfig,
} from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import type { NormalizedAtom6nf } from './mc5d_block_modal';
import type { ConfigurableStageKey } from './ollama_config';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { UxLayoutPlan, UxPostTidyResult } from './qt_ux_expert';
import type {
  UmlClassNode,
  UmlModel,
  UmlRelation,
} from './uml_to_scheme';
import type { UmlUserStoryAnnotation } from './uml_user_stories';
import type { SpecificationDocument } from './uml_spec_doc';
import type { VisualVerificationResult } from './visual_fb_verifier';

export interface MediaPipelinePlan {
  summary: string;
  framebufferMode: string;
  displayProfile: string;
  accelerators: string[];
  psramBudgetKb?: number;
  recommendations: string[];
}

export interface EdgeCoreAssignment {
  core: string;
  role: string;
  arenaKb?: number;
}

export interface EdgeComputePlan {
  summary: string;
  epocPreset: string;
  busSlots: number;
  coreAssignments: EdgeCoreAssignment[];
  wirelessNote?: string;
  pinLockoutWarnings: string[];
  recommendations: string[];
}

export interface StepStateDiff {
  fromRevision: number;
  toRevision: number;
  classesAdded: number;
  classesUpdated: number;
  invariantsAdded: number;
  statesAdded: number;
  storiesAdded: number;
  widgetsAdded: number;
  widgetsUpdated: number;
  handlersAdded: number;
  handlersUpdated: number;
  lispChanged: boolean;
  atomsAdded: number;
  atomsUpdated: number;
  uxPlanUpdated: boolean;
  uxTidyUpdated: boolean;
  visualUpdated: boolean;
  mediaUpdated: boolean;
  edgeUpdated: boolean;
  summary: string;
}

export interface StepMutationSummary {
  revision: number;
  slotId: string;
  stage: string;
  label: string;
  model: string;
  source: 'llm' | 'fallback' | 'offline';
  timestamp: string;
  diffSummary: string;
}

export interface CumulativeProjectState {
  schemaVersion: 'cqnl-project-state/1.0';
  revision: number;
  idea: string;
  target: {
    chip: string;
    boardModule?: string;
    profile: string;
    flashMb: number;
    psramMb: number;
  };
  lastUpdatedBy: {
    slotId: string;
    stage: string;
    label: string;
    step: number;
    model: string;
    source: 'init' | 'llm' | 'fallback' | 'offline';
    timestamp: string;
  };
  uml: UmlModel;
  spec: {
    version: number;
    score: number;
    ratified: boolean;
    roundsCount: number;
    openQuestions: string[];
    resolvedIssues: string[];
  };
  uxPlan: UxLayoutPlan;
  widgets: QtCanvasWidget[];
  lispLoop: string;
  handlers: QtLispHandler[];
  uxTidy?: {
    scoreBefore: number;
    scoreAfter: number;
    changedCount: number;
    overlapFixes: number;
    unwiredInteractiveIds: string[];
    danglingHandlerIds: string[];
    summary: string;
  };
  atoms6nf: NormalizedAtom6nf[];
  visualReport?: {
    verdict: VisualVerificationResult['verdict'];
    score: number;
    summary: string;
    issueCount: number;
    fixCount: number;
    httpUrl?: string;
  };
  mediaPipeline?: MediaPipelinePlan;
  edgeCompute?: EdgeComputePlan;
  history: StepMutationSummary[];
}

export const MAX_MERGED_WIDGETS = 24;
export const MAX_MERGED_HANDLERS = 24;
export const MAX_MERGED_ATOMS = 48;

function normKey(s: string | undefined | null): string {
  return (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function dedupeStrings(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = normKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Additively merges an incoming UML model onto the current canonical UML model.
 * Preserves existing classes, IDs, geometry, attributes, operations, invariants,
 * states, relations, and user stories while upserting refined/new entries.
 */
export function mergeUmlModelAdditive(
  prev: UmlModel,
  incoming: UmlModel
): UmlModel {
  const mergedClasses: UmlClassNode[] = prev.classes.map((c) => ({
    ...c,
    attributes: c.attributes.map((a) => ({ ...a })),
    operations: c.operations.map((o) => ({ ...o })),
    invariants: [...c.invariants],
    states: c.states ? c.states.map((s) => ({ ...s })) : undefined,
  }));

  const byName = new Map<string, number>();
  const byId = new Map<string, number>();
  mergedClasses.forEach((c, idx) => {
    byName.set(normKey(c.name), idx);
    byId.set(c.id, idx);
  });

  // Map incoming class IDs -> canonical merged class IDs for relation remapping
  const incomingIdToCanonicalId = new Map<string, string>();

  for (const inc of incoming.classes) {
    const isPositionalLlmId = /^cls_llm_\d+$/i.test(inc.id);
    const idCandidate = !isPositionalLlmId ? byId.get(inc.id) : undefined;
    const matchIdx =
      byName.get(normKey(inc.name)) ??
      (idCandidate !== undefined &&
      (!inc.name.trim() || normKey(mergedClasses[idCandidate].name) === normKey(inc.name))
        ? idCandidate
        : undefined);

    if (matchIdx !== undefined) {
      const target = mergedClasses[matchIdx];
      incomingIdToCanonicalId.set(inc.id, target.id);

      // Upsert attributes by name
      const attrByName = new Map(target.attributes.map((a, i) => [normKey(a.name), i]));
      for (const a of inc.attributes) {
        const k = normKey(a.name);
        if (!k) continue;
        const ai = attrByName.get(k);
        if (ai !== undefined) {
          target.attributes[ai] = { ...target.attributes[ai], ...a };
        } else {
          attrByName.set(k, target.attributes.length);
          target.attributes.push({ ...a });
        }
      }

      // Upsert operations by name
      const opByName = new Map(target.operations.map((o, i) => [normKey(o.name), i]));
      for (const o of inc.operations) {
        const k = normKey(o.name);
        if (!k) continue;
        const oi = opByName.get(k);
        if (oi !== undefined) {
          target.operations[oi] = { ...target.operations[oi], ...o };
        } else {
          opByName.set(k, target.operations.length);
          target.operations.push({ ...o });
        }
      }

      // Union invariants
      target.invariants = dedupeStrings([...target.invariants, ...inc.invariants]);

      // Union state transitions by (from|event|to)
      if (inc.states && inc.states.length > 0) {
        const existingStates = target.states ? [...target.states] : [];
        const stateByKey = new Map(
          existingStates.map((s, i) => [
            `${normKey(s.from)}|${normKey(s.event)}|${normKey(s.to)}`,
            i,
          ])
        );
        for (const st of inc.states) {
          const sk = `${normKey(st.from)}|${normKey(st.event)}|${normKey(st.to)}`;
          const si = stateByKey.get(sk);
          if (si !== undefined) {
            existingStates[si] = { ...existingStates[si], ...st };
          } else {
            stateByKey.set(sk, existingStates.length);
            existingStates.push({ ...st });
          }
        }
        target.states = existingStates;
      }
    } else {
      // Append genuinely new class with a guaranteed unique ID
      let nextId = inc.id || `cls_add_${mergedClasses.length + 1}`;
      if (byId.has(nextId)) {
        nextId = `cls_add_${mergedClasses.length + 1}_${normKey(inc.name).replace(/[^a-z0-9]/g, '').slice(0, 12) || 'node'}`;
      }
      const nextIdx = mergedClasses.length;
      const cloned: UmlClassNode = {
        ...inc,
        id: nextId,
        x: inc.x ?? 24 + (nextIdx % 3) * 310,
        y: inc.y ?? 28 + Math.floor(nextIdx / 3) * 210,
        attributes: inc.attributes.map((a) => ({ ...a })),
        operations: inc.operations.map((o) => ({ ...o })),
        invariants: dedupeStrings(inc.invariants),
        states: inc.states ? inc.states.map((s) => ({ ...s })) : undefined,
      };
      mergedClasses.push(cloned);
      byName.set(normKey(cloned.name), nextIdx);
      byId.set(cloned.id, nextIdx);
      incomingIdToCanonicalId.set(inc.id, cloned.id);
    }
  }

  // Union relations (remapping incoming IDs onto canonical merged class IDs)
  const validClassIds = new Set(mergedClasses.map((c) => c.id));
  const mergedRels: UmlRelation[] = prev.relations.map((r) => ({ ...r }));
  const relKeySet = new Set(
    mergedRels.map((r) => `${r.fromId}|${r.toId}|${r.kind}|${normKey(r.label)}`)
  );
  for (const r of incoming.relations) {
    const fromId = incomingIdToCanonicalId.get(r.fromId) ?? r.fromId;
    const toId = incomingIdToCanonicalId.get(r.toId) ?? r.toId;
    if (!validClassIds.has(fromId) || !validClassIds.has(toId) || fromId === toId) continue;
    const rk = `${fromId}|${toId}|${r.kind}|${normKey(r.label)}`;
    if (relKeySet.has(rk)) continue;
    relKeySet.add(rk);
    mergedRels.push({
      ...r,
      id: mergedRels.some((x) => x.id === r.id) ? `rel_add_${mergedRels.length + 1}` : r.id,
      fromId,
      toId,
    });
  }

  // Union user stories (deduplicated by normalized text)
  const mergedStories: UmlUserStoryAnnotation[] = (prev.userStories ?? []).map((s) => ({ ...s }));
  const storyTextSet = new Set(mergedStories.map((s) => normKey(s.text)));
  for (const st of incoming.userStories ?? []) {
    const tk = normKey(st.text);
    if (!tk || storyTextSet.has(tk)) continue;
    storyTextSet.add(tk);
    const remappedTarget = st.targetClassId
      ? incomingIdToCanonicalId.get(st.targetClassId) ?? st.targetClassId
      : undefined;
    mergedStories.push({
      ...st,
      id: mergedStories.some((x) => x.id === st.id)
        ? `story_add_${mergedStories.length + 1}`
        : st.id,
      targetClassId: remappedTarget && validClassIds.has(remappedTarget) ? remappedTarget : undefined,
    });
  }

  // Union walked 5D visual stories (preserve existing, upsert incoming by id)
  const mergedVisualStories = (prev.visualStories ?? []).map((vs) => ({
    ...vs,
    beats: vs.beats.map((b) => ({
      ...b,
      cameraPos: [...b.cameraPos] as [number, number, number],
      cameraTarget: [...b.cameraTarget] as [number, number, number],
      focusBlockKeys: [...b.focusBlockKeys],
      focusTubeIds: [...b.focusTubeIds],
    })),
  }));
  const visualById = new Map(mergedVisualStories.map((s, idx) => [s.id, idx]));
  for (const vs of incoming.visualStories ?? []) {
    const idx = visualById.get(vs.id);
    if (idx !== undefined) {
      mergedVisualStories[idx] = { ...vs, beats: vs.beats.map((b) => ({ ...b })) };
    } else {
      visualById.set(vs.id, mergedVisualStories.length);
      mergedVisualStories.push({ ...vs, beats: vs.beats.map((b) => ({ ...b })) });
    }
  }

  const nextName =
    incoming.name && incoming.name.trim() && !/^untitled\b/i.test(incoming.name.trim())
      ? incoming.name.trim()
      : prev.name;
  const nextDesc =
    incoming.description && incoming.description.trim().length > (prev.description?.trim().length ?? 0) * 0.6
      ? incoming.description.trim()
      : prev.description || incoming.description;

  return {
    ...prev,
    name: nextName,
    description: nextDesc,
    classes: mergedClasses,
    relations: mergedRels,
    userStories: mergedStories,
    ...(mergedVisualStories.length > 0 ? { visualStories: mergedVisualStories } : {}),
  };
}

/**
 * Additively merges an incoming UX layout plan onto the previous UX plan,
 * preserving existing zones, planned elements, and tabs while refining layout rules.
 */
export function mergeUxPlanAdditive(
  prev: UxLayoutPlan,
  incoming: UxLayoutPlan
): UxLayoutPlan {
  const zoneById = new Map(prev.zones.map((z) => [z.id, { ...z }]));
  for (const z of incoming.zones) {
    zoneById.set(z.id, { ...z });
  }

  const mergedElements = prev.elements.map((e) => ({ ...e }));
  const elemByKey = new Map<string, number>();
  mergedElements.forEach((e, idx) => {
    elemByKey.set(`${e.qtClass}|${normKey(e.label)}`, idx);
  });
  for (const el of incoming.elements) {
    const key = `${el.qtClass}|${normKey(el.label)}`;
    const existingIdx = elemByKey.get(key);
    if (existingIdx !== undefined) {
      mergedElements[existingIdx] = { ...mergedElements[existingIdx], ...el };
    } else if (mergedElements.length < MAX_MERGED_WIDGETS) {
      elemByKey.set(key, mergedElements.length);
      mergedElements.push({ ...el });
    }
  }

  const mergedTabs = dedupeStrings([
    ...(prev.recommendedTabs ?? []),
    ...(incoming.recommendedTabs ?? []),
  ]);

  return {
    ...prev,
    ...incoming,
    recommendedTabs: mergedTabs,
    zones: Array.from(zoneById.values()),
    elements: mergedElements,
    rationale: incoming.rationale?.trim() || prev.rationale,
  };
}

/**
 * Additively merges incoming Qt<T> widgets onto the existing widget list.
 * Matches existing widgets by exact `id`, or `(qtClass + label)`, or `(partId + qtClass)`.
 * Preserves existing canonical widget IDs on updates so downstream Lisp handlers stay bound,
 * keeps all unmatched prior widgets intact, and appends genuinely new widgets.
 */
export function mergeWidgetsAdditive(
  prev: ReadonlyArray<QtCanvasWidget>,
  incoming: ReadonlyArray<QtCanvasWidget>
): QtCanvasWidget[] {
  if (incoming.length === 0) return prev.map((w) => ({ ...w }));
  if (prev.length === 0) return incoming.slice(0, MAX_MERGED_WIDGETS).map((w) => ({ ...w }));

  const merged: QtCanvasWidget[] = prev.map((w) => ({ ...w }));
  const usedPrevIndices = new Set<number>();
  const existingIds = new Set(merged.map((w) => w.id));

  const findMatchIndex = (w: QtCanvasWidget): number => {
    // 1. Exact ID match
    const byId = merged.findIndex((m, i) => !usedPrevIndices.has(i) && m.id === w.id);
    if (byId >= 0) return byId;
    // 2. Same qtClass + same normalized label
    const lbl = normKey(w.label);
    if (lbl) {
      const byClassLabel = merged.findIndex(
        (m, i) => !usedPrevIndices.has(i) && m.qtClass === w.qtClass && normKey(m.label) === lbl
      );
      if (byClassLabel >= 0) return byClassLabel;
    }
    // 3. Same hardware partId + same qtClass
    if (w.partId) {
      const byPart = merged.findIndex(
        (m, i) => !usedPrevIndices.has(i) && m.qtClass === w.qtClass && m.partId === w.partId
      );
      if (byPart >= 0) return byPart;
    }
    return -1;
  };

  for (const inc of incoming) {
    const idx = findMatchIndex(inc);
    if (idx >= 0) {
      usedPrevIndices.add(idx);
      const keepId = merged[idx].id;
      merged[idx] = {
        ...merged[idx],
        ...inc,
        id: keepId,
        // Preserve hardware binding if incoming omitted it
        partId: inc.partId || merged[idx].partId,
        action: inc.action || merged[idx].action,
      };
    } else if (merged.length < MAX_MERGED_WIDGETS) {
      let nextId = inc.id || `w_add_${merged.length + 1}`;
      let suffix = 1;
      while (existingIds.has(nextId)) {
        nextId = `${inc.id || 'w_add'}_${merged.length + suffix}`;
        suffix += 1;
      }
      existingIds.add(nextId);
      merged.push({ ...inc, id: nextId });
    }
  }

  return merged;
}

/**
 * Extracts top-level `(define <name> ...)` s-expressions from a CQNL Lisp buffer.
 */
function extractTopLevelDefines(lisp: string): Array<{ name: string; form: string }> {
  const out: Array<{ name: string; form: string }> = [];
  let i = 0;
  const len = lisp.length;
  while (i < len) {
    // Skip whitespace & line comments
    while (i < len && /\s/.test(lisp[i])) i += 1;
    if (i < len && lisp[i] === ';') {
      while (i < len && lisp[i] !== '\n') i += 1;
      continue;
    }
    if (i >= len || lisp[i] !== '(') {
      i += 1;
      continue;
    }
    const start = i;
    let depth = 0;
    let inStr = false;
    while (i < len) {
      const ch = lisp[i];
      if (ch === '"' && lisp[i - 1] !== '\\') {
        inStr = !inStr;
      } else if (!inStr) {
        if (ch === '(') depth += 1;
        else if (ch === ')') {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
      }
      i += 1;
    }
    const form = lisp.slice(start, i).trim();
    const m = form.match(/^\(\s*define\s+(?:\(\s*([^\s()]+)|([^\s()]+))/i);
    const sym = (m?.[1] || m?.[2] || '').trim();
    if (sym) {
      out.push({ name: sym.toLowerCase(), form });
    }
  }
  return out;
}

/**
 * Iteratively merges an incoming CQNL Lisp loop onto the prior Lisp loop:
 * preserves non-conflicting top-level `(define ...)` bindings from prior steps
 * that the incoming iteration omitted so earlier helper/state definitions are not wiped.
 */
export function mergeLispLoopAdditive(prevLisp: string, incomingLisp: string): string {
  const prev = (prevLisp ?? '').trim();
  const inc = (incomingLisp ?? '').trim();
  if (!inc) return prev;
  if (!prev) return inc;
  if (normKey(prev) === normKey(inc)) return inc;

  const prevDefines = extractTopLevelDefines(prev);
  const incDefines = new Set(extractTopLevelDefines(inc).map((d) => d.name));
  const preservedForms = prevDefines
    .filter((d) => !incDefines.has(d.name))
    .map((d) => d.form);

  if (preservedForms.length === 0) {
    return inc;
  }

  return [
    ';; Preserved prior definitions (additive chain)',
    ...preservedForms,
    '',
    inc,
  ].join('\n');
}

/**
 * Additively merges incoming reactive handlers onto the existing handler list.
 * Preserves existing handlers bound to live widgets, updates matching handlers
 * by `(widgetId|event|targetState)` or `(widgetId|event|label)`, and appends new handlers.
 */
export function mergeHandlersAdditive(
  prev: ReadonlyArray<QtLispHandler>,
  incoming: ReadonlyArray<QtLispHandler>,
  currentWidgets: ReadonlyArray<QtCanvasWidget>
): QtLispHandler[] {
  const validWidgetIds = new Set(currentWidgets.map((w) => w.id));
  const merged: QtLispHandler[] = prev
    .filter((h) => !h.widgetId || validWidgetIds.size === 0 || validWidgetIds.has(h.widgetId))
    .map((h) => ({ ...h }));

  if (incoming.length === 0) return merged;

  const existingIds = new Set(merged.map((h) => h.id));

  for (const inc of incoming) {
    const matchIdx = merged.findIndex(
      (m) =>
        m.id === inc.id ||
        (m.widgetId === inc.widgetId &&
          m.event === inc.event &&
          (normKey(m.targetState) === normKey(inc.targetState) ||
            normKey(m.label) === normKey(inc.label)))
    );
    if (matchIdx >= 0) {
      const keepId = merged[matchIdx].id;
      merged[matchIdx] = {
        ...merged[matchIdx],
        ...inc,
        id: keepId,
      };
    } else if (merged.length < MAX_MERGED_HANDLERS) {
      let nextId = inc.id || `hdl_add_${merged.length + 1}`;
      let suffix = 1;
      while (existingIds.has(nextId)) {
        nextId = `${inc.id || 'hdl_add'}_${merged.length + suffix}`;
        suffix += 1;
      }
      existingIds.add(nextId);
      merged.push({ ...inc, id: nextId });
    }
  }

  return merged;
}

/**
 * Additively upserts 6NF atomic tuples by canonical primary key `(entityType, entityId, attr)`.
 * Existing atoms (such as virgin boot state tuples or earlier specialist facts) are NEVER wiped.
 */
export function mergeAtoms6nfAdditive(
  prev: ReadonlyArray<NormalizedAtom6nf>,
  incoming: ReadonlyArray<NormalizedAtom6nf>
): NormalizedAtom6nf[] {
  const merged: NormalizedAtom6nf[] = prev.map((a) => ({ ...a }));
  const indexByKey = new Map<string, number>();
  merged.forEach((a, idx) => {
    indexByKey.set(`${normKey(a.entityType)}|${normKey(a.entityId)}|${normKey(a.attr)}`, idx);
  });

  for (const atom of incoming) {
    const key = `${normKey(atom.entityType)}|${normKey(atom.entityId)}|${normKey(atom.attr)}`;
    if (!atom.entityType || !atom.attr) continue;
    const idx = indexByKey.get(key);
    if (idx !== undefined) {
      merged[idx] = { ...merged[idx], ...atom };
    } else if (merged.length < MAX_MERGED_ATOMS) {
      indexByKey.set(key, merged.length);
      merged.push({ ...atom });
    }
  }

  return merged;
}

export function mergeMediaPipelineAdditive(
  prev: MediaPipelinePlan | undefined,
  incoming: Partial<MediaPipelinePlan>
): MediaPipelinePlan {
  const base: MediaPipelinePlan = prev ?? {
    summary: '',
    framebufferMode: 'single_spi_strip',
    displayProfile: '240x240',
    accelerators: [],
    recommendations: [],
  };
  return {
    summary: incoming.summary?.trim() || base.summary,
    framebufferMode: incoming.framebufferMode?.trim() || base.framebufferMode,
    displayProfile: incoming.displayProfile?.trim() || base.displayProfile,
    accelerators: dedupeStrings([...base.accelerators, ...(incoming.accelerators ?? [])]),
    psramBudgetKb:
      typeof incoming.psramBudgetKb === 'number' && Number.isFinite(incoming.psramBudgetKb)
        ? incoming.psramBudgetKb
        : base.psramBudgetKb,
    recommendations: dedupeStrings([...base.recommendations, ...(incoming.recommendations ?? [])]),
  };
}

export function mergeEdgeComputeAdditive(
  prev: EdgeComputePlan | undefined,
  incoming: Partial<EdgeComputePlan>
): EdgeComputePlan {
  const base: EdgeComputePlan = prev ?? {
    summary: '',
    epocPreset: 'quad_planet',
    busSlots: 4,
    coreAssignments: [],
    pinLockoutWarnings: [],
    recommendations: [],
  };
  const coreByKey = new Map<string, EdgeCoreAssignment>();
  for (const c of base.coreAssignments) {
    coreByKey.set(normKey(c.core), { ...c });
  }
  for (const c of incoming.coreAssignments ?? []) {
    if (!c.core) continue;
    coreByKey.set(normKey(c.core), { ...c });
  }
  return {
    summary: incoming.summary?.trim() || base.summary,
    epocPreset: incoming.epocPreset?.trim() || base.epocPreset,
    busSlots:
      typeof incoming.busSlots === 'number' && Number.isFinite(incoming.busSlots) && incoming.busSlots > 0
        ? incoming.busSlots
        : base.busSlots,
    coreAssignments: Array.from(coreByKey.values()),
    wirelessNote: incoming.wirelessNote?.trim() || base.wirelessNote,
    pinLockoutWarnings: dedupeStrings([
      ...base.pinLockoutWarnings,
      ...(incoming.pinLockoutWarnings ?? []),
    ]),
    recommendations: dedupeStrings([...base.recommendations, ...(incoming.recommendations ?? [])]),
  };
}

export function snapshotCumulativeProjectState(opts: {
  revision: number;
  idea: string;
  config: Esp32BoardConfig;
  lastUpdatedBy: CumulativeProjectState['lastUpdatedBy'];
  uml: UmlModel;
  spec: SpecificationDocument;
  uxPlan: UxLayoutPlan;
  widgets: ReadonlyArray<QtCanvasWidget>;
  lispLoop: string;
  handlers: ReadonlyArray<QtLispHandler>;
  uxTidy?: UxPostTidyResult;
  atoms6nf: ReadonlyArray<NormalizedAtom6nf>;
  visualReport?: VisualVerificationResult;
  mediaPipeline?: MediaPipelinePlan;
  edgeCompute?: EdgeComputePlan;
  history: ReadonlyArray<StepMutationSummary>;
}): CumulativeProjectState {
  const lastRound = opts.spec.rounds[opts.spec.rounds.length - 1];
  return {
    schemaVersion: 'cqnl-project-state/1.0',
    revision: opts.revision,
    idea: opts.idea,
    target: {
      chip: opts.config.chip ?? 'esp32_s3',
      ...(opts.config.boardModule ? { boardModule: opts.config.boardModule } : {}),
      profile: opts.config.profile,
      flashMb: getEffectiveFlashMb(opts.config),
      psramMb: getEffectivePsramMb(opts.config),
    },
    lastUpdatedBy: { ...opts.lastUpdatedBy },
    uml: {
      ...opts.uml,
      classes: opts.uml.classes.map((c) => ({
        ...c,
        attributes: c.attributes.map((a) => ({ ...a })),
        operations: c.operations.map((o) => ({ ...o })),
        invariants: [...c.invariants],
        states: c.states ? c.states.map((s) => ({ ...s })) : undefined,
      })),
      relations: opts.uml.relations.map((r) => ({ ...r })),
      userStories: (opts.uml.userStories ?? []).map((s) => ({ ...s })),
      ...(opts.uml.visualStories?.length
        ? {
            visualStories: opts.uml.visualStories.map((vs) => ({
              ...vs,
              beats: vs.beats.map((b) => ({ ...b })),
            })),
          }
        : {}),
    },
    spec: {
      version: opts.spec.version,
      score: opts.spec.ratificationScore,
      ratified: opts.spec.ratified,
      roundsCount: opts.spec.rounds.length,
      openQuestions: [...(lastRound?.openQuestions ?? [])],
      resolvedIssues: [...(lastRound?.resolvedIssues ?? [])],
    },
    uxPlan: {
      ...opts.uxPlan,
      recommendedTabs: [...(opts.uxPlan.recommendedTabs ?? [])],
      zones: opts.uxPlan.zones.map((z) => ({ ...z })),
      elements: opts.uxPlan.elements.map((e) => ({ ...e })),
    },
    widgets: opts.widgets.map((w) => ({ ...w })),
    lispLoop: opts.lispLoop,
    handlers: opts.handlers.map((h) => ({ ...h })),
    ...(opts.uxTidy
      ? {
          uxTidy: {
            scoreBefore: opts.uxTidy.scoreBefore,
            scoreAfter: opts.uxTidy.scoreAfter,
            changedCount: opts.uxTidy.changedCount,
            overlapFixes: opts.uxTidy.overlapFixes,
            unwiredInteractiveIds: [...opts.uxTidy.unwiredInteractiveIds],
            danglingHandlerIds: [...opts.uxTidy.danglingHandlerIds],
            summary: opts.uxTidy.summary,
          },
        }
      : {}),
    atoms6nf: opts.atoms6nf.map((a) => ({ ...a })),
    ...(opts.visualReport
      ? {
          visualReport: {
            verdict: opts.visualReport.verdict,
            score: opts.visualReport.score,
            summary: opts.visualReport.summary,
            issueCount: opts.visualReport.issues.length,
            fixCount: opts.visualReport.fixes.length,
            ...(opts.visualReport.httpUrl ? { httpUrl: opts.visualReport.httpUrl } : {}),
          },
        }
      : {}),
    ...(opts.mediaPipeline
      ? {
          mediaPipeline: {
            ...opts.mediaPipeline,
            accelerators: [...opts.mediaPipeline.accelerators],
            recommendations: [...opts.mediaPipeline.recommendations],
          },
        }
      : {}),
    ...(opts.edgeCompute
      ? {
          edgeCompute: {
            ...opts.edgeCompute,
            coreAssignments: opts.edgeCompute.coreAssignments.map((c) => ({ ...c })),
            pinLockoutWarnings: [...opts.edgeCompute.pinLockoutWarnings],
            recommendations: [...opts.edgeCompute.recommendations],
          },
        }
      : {}),
    history: opts.history.map((h) => ({ ...h })),
  };
}

/**
 * Computes exact additive/iterative mutations between two revisions of the
 * canonical project state so users and downstream peers can verify continuity.
 */
export function diffProjectStates(
  before: CumulativeProjectState,
  after: CumulativeProjectState
): StepStateDiff {
  const prevClassMap = new Map(before.uml.classes.map((c) => [c.id, c]));
  let classesAdded = 0;
  let classesUpdated = 0;
  for (const c of after.uml.classes) {
    const old = prevClassMap.get(c.id);
    if (!old) classesAdded += 1;
    else if (JSON.stringify(old) !== JSON.stringify(c)) classesUpdated += 1;
  }

  const countInvs = (m: UmlModel) => m.classes.reduce((acc, c) => acc + c.invariants.length, 0);
  const countStates = (m: UmlModel) => m.classes.reduce((acc, c) => acc + (c.states?.length ?? 0), 0);
  const invariantsAdded = Math.max(0, countInvs(after.uml) - countInvs(before.uml));
  const statesAdded = Math.max(0, countStates(after.uml) - countStates(before.uml));
  const storiesAdded = Math.max(
    0,
    (after.uml.userStories?.length ?? 0) - (before.uml.userStories?.length ?? 0)
  );

  const prevWidgetMap = new Map(before.widgets.map((w) => [w.id, w]));
  let widgetsAdded = 0;
  let widgetsUpdated = 0;
  for (const w of after.widgets) {
    const old = prevWidgetMap.get(w.id);
    if (!old) widgetsAdded += 1;
    else if (JSON.stringify(old) !== JSON.stringify(w)) widgetsUpdated += 1;
  }

  const prevHandlerMap = new Map(before.handlers.map((h) => [h.id, h]));
  let handlersAdded = 0;
  let handlersUpdated = 0;
  for (const h of after.handlers) {
    const old = prevHandlerMap.get(h.id);
    if (!old) handlersAdded += 1;
    else if (JSON.stringify(old) !== JSON.stringify(h)) handlersUpdated += 1;
  }

  const lispChanged = before.lispLoop.trim() !== after.lispLoop.trim();

  const atomKey = (a: NormalizedAtom6nf) =>
    `${normKey(a.entityType)}|${normKey(a.entityId)}|${normKey(a.attr)}`;
  const prevAtomMap = new Map(before.atoms6nf.map((a) => [atomKey(a), a]));
  let atomsAdded = 0;
  let atomsUpdated = 0;
  for (const a of after.atoms6nf) {
    const old = prevAtomMap.get(atomKey(a));
    if (!old) atomsAdded += 1;
    else if (old.value !== a.value || old.valueType !== a.valueType) atomsUpdated += 1;
  }

  const uxPlanUpdated = JSON.stringify(before.uxPlan) !== JSON.stringify(after.uxPlan);
  const uxTidyUpdated = JSON.stringify(before.uxTidy) !== JSON.stringify(after.uxTidy);
  const visualUpdated = JSON.stringify(before.visualReport) !== JSON.stringify(after.visualReport);
  const mediaUpdated = JSON.stringify(before.mediaPipeline) !== JSON.stringify(after.mediaPipeline);
  const edgeUpdated = JSON.stringify(before.edgeCompute) !== JSON.stringify(after.edgeCompute);

  const parts: string[] = [];
  if (classesAdded > 0) parts.push(`+${classesAdded} cls`);
  if (classesUpdated > 0) parts.push(`~${classesUpdated} cls`);
  if (invariantsAdded > 0) parts.push(`+${invariantsAdded} inv`);
  if (statesAdded > 0) parts.push(`+${statesAdded} states`);
  if (storiesAdded > 0) parts.push(`+${storiesAdded} stories`);
  if (uxPlanUpdated) parts.push('~uxPlan');
  if (widgetsAdded > 0) parts.push(`+${widgetsAdded} UI`);
  if (widgetsUpdated > 0) parts.push(`~${widgetsUpdated} UI`);
  if (handlersAdded > 0) parts.push(`+${handlersAdded} HDL`);
  if (handlersUpdated > 0) parts.push(`~${handlersUpdated} HDL`);
  if (lispChanged) parts.push('~lisp');
  if (uxTidyUpdated) parts.push('~tidy');
  if (atomsAdded > 0) parts.push(`+${atomsAdded} 6NF`);
  if (atomsUpdated > 0) parts.push(`~${atomsUpdated} 6NF`);
  if (visualUpdated) parts.push('~fb1');
  if (mediaUpdated) parts.push('~media');
  if (edgeUpdated) parts.push('~epoc');

  const summary =
    parts.length > 0
      ? `v${before.revision}->v${after.revision}: ${parts.join(', ')}`
      : `v${before.revision}->v${after.revision}: verified (state preserved)`;

  return {
    fromRevision: before.revision,
    toRevision: after.revision,
    classesAdded,
    classesUpdated,
    invariantsAdded,
    statesAdded,
    storiesAdded,
    widgetsAdded,
    widgetsUpdated,
    handlersAdded,
    handlersUpdated,
    lispChanged,
    atomsAdded,
    atomsUpdated,
    uxPlanUpdated,
    uxTidyUpdated,
    visualUpdated,
    mediaUpdated,
    edgeUpdated,
    summary,
  };
}

/**
 * Serializes the live end-to-end CumulativeProjectState into a compact JSON
 * block injected into every specialist's prompt so each step builds directly
 * on top of all prior steps' actual IDs, classes, widgets, handlers, Lisp, 6NF,
 * and hardware plans.
 */
export function serializeProjectStateForPrompt(
  state: CumulativeProjectState,
  _targetStage?: ConfigurableStageKey,
  maxChars = 6400
): string {
  const compact = {
    revision: state.revision,
    appName: state.uml.name,
    target: state.target,
    spec: {
      version: state.spec.version,
      score: state.spec.score,
      ratified: state.spec.ratified,
      openQuestions: state.spec.openQuestions.slice(0, 4),
    },
    uml: {
      classes: state.uml.classes.map((c) => ({
        id: c.id,
        name: c.name,
        stereotype: c.stereotype,
        attrs: c.attributes.map((a) => `${a.name}:${a.type}=${a.initialValue}`),
        invariants: c.invariants,
        states: c.states?.map((s) => `${s.from}->${s.to}(${s.event})`),
      })),
      relations: state.uml.relations.map((r) => `${r.fromId}->${r.toId}:${r.label}`),
      userStories: (state.uml.userStories ?? []).slice(0, 8).map((s) => s.text),
    },
    uxPlan: {
      theme: state.uxPlan.theme,
      density: state.uxPlan.density,
      gridUnit: state.uxPlan.gridUnit,
      safeMarginPx: state.uxPlan.safeMarginPx,
      minTouchHeight: state.uxPlan.minTouchHeight,
      zones: state.uxPlan.zones.map((z) => `${z.id}:${z.label}`),
      elementsCount: state.uxPlan.elements.length,
    },
    widgets: state.widgets.map((w) => ({
      id: w.id,
      qtClass: w.qtClass,
      label: w.label,
      value: w.value,
      x: w.x,
      y: w.y,
      w: w.w,
      h: w.h,
      ...(w.partId ? { partId: w.partId } : {}),
      ...(w.action ? { action: w.action } : {}),
    })),
    handlers: state.handlers.map((h) => ({
      id: h.id,
      widgetId: h.widgetId,
      event: h.event,
      fromState: h.fromState,
      targetState: h.targetState,
      expr: h.blocks.map((b) => b.rawExpr || b.kind).join('; ').slice(0, 120),
    })),
    lispLoop: state.lispLoop.slice(0, 1200),
    atoms6nf: state.atoms6nf.map((a) => ({
      entityType: a.entityType,
      entityId: a.entityId,
      attr: a.attr,
      value: a.value,
      valueType: a.valueType,
    })),
    ...(state.mediaPipeline ? { mediaPipeline: state.mediaPipeline } : {}),
    ...(state.edgeCompute ? { edgeCompute: state.edgeCompute } : {}),
    ...(state.visualReport ? { visualReport: state.visualReport } : {}),
    recentHistory: state.history.slice(-6).map((h) => `${h.stage}@v${h.revision}(${h.diffSummary})`),
  };

  const full = JSON.stringify(compact, null, 2);
  if (full.length <= maxChars) return full;

  // Compact single-line JSON fallback if pretty JSON exceeds budget
  const tight = JSON.stringify(compact);
  if (tight.length <= maxChars) return tight;
  return `${tight.slice(0, maxChars - 32)}... /* truncated at ${maxChars}B */`;
}
