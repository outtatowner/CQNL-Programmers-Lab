/**
 * Pure-logic Visual Story Authoring & Playback Engine for Studio 5D.
 *
 * Bridges smoothly with `narrative_3dt.ts` conventions (smoothstep camera fly-throughs,
 * markdown storyboard export, deterministic time sampling) while operating directly on
 * Studio 5D voxels, 3D morphisms, tubes, epochs t=0..3, and drill-down sub-spaces.
 */

import type { VoxelFlowEdge, VoxelWorld } from './voxel_world';
import { computeVoxelFlowEdges, getHolonAt, getVoxel, holonCoordKey, VOXEL_PALETTE } from './voxel_world';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { QtLispHandler } from './lisp_handlers';
import type { UmlModel } from './uml_to_scheme';

export type StoryEasing = 'smoothstep' | 'linear' | 'easeInOutCubic';
export type StoryCodePeekKind = 'lisp' | 'asm' | '6nf' | 'none';
export type Studio5dStorySource = 'manual' | 'auto' | 'ai_explain' | 'deterministic_explain';

export interface Studio5dStoryBeat {
  id: string;
  title: string;
  caption: string;
  durationMs: number;
  easing: StoryEasing;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  epochT: 0 | 1 | 2 | 3;
  drillPath?: string[];
  focusBlockKeys: string[];
  focusTubeIds: string[];
  /** Optional sensor / hardware bus integration annotation for this step. */
  sensorNote?: string;
  /** Optional deterministic timing / latency / epoch scheduling annotation. */
  timingNote?: string;
  injectPulse?: {
    tubeId: string;
    value: string;
  };
  vmStepTrigger?: boolean;
  codePeek?: {
    kind: StoryCodePeekKind;
    snippet: string;
  };
}

export interface Studio5dStory {
  schema: 'cqnl.studio5d.story.v1';
  id: string;
  title: string;
  appName: string;
  updatedAtIso: string;
  /** Original user question when generated via Explain. */
  question?: string;
  /** Scope walked inside () (e.g. selected block, selected tube, or whole app). */
  scopeLabel?: string;
  /** Provenance of the story. */
  source?: Studio5dStorySource;
  /** Optional link to a UML user story annotation id. */
  linkedUmlStoryId?: string;
  beats: Studio5dStoryBeat[];
}

export interface StorySampleState {
  beatIndex: number;
  nextBeatIndex: number;
  localProgress: number; // 0..1 within active beat
  easedProgress: number;
  totalDurationMs: number;
  elapsedMs: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  activeBeat: Studio5dStoryBeat | null;
}

export const STUDIO5D_STORY_STORAGE_KEY = 'cqnl_studio5d_story_v1';

function clamp01(u: number): number {
  return Math.max(0, Math.min(1, u));
}

export function applyStoryEasing(u: number, easing: StoryEasing): number {
  const c = clamp01(u);
  if (easing === 'linear') return c;
  if (easing === 'easeInOutCubic') {
    return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  }
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  u: number
): [number, number, number] {
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
}

export function createEmptyStory(appName = 'CQNL App'): Studio5dStory {
  return {
    schema: 'cqnl.studio5d.story.v1',
    id: `story_${appName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24) || 'app'}`,
    title: `${appName} — 5D Visual Story`,
    appName,
    updatedAtIso: new Date().toISOString(),
    beats: [],
  };
}

export function makeStoryBeatId(story: Studio5dStory): string {
  const used = new Set(story.beats.map((b) => b.id));
  let idx = story.beats.length + 1;
  while (used.has(`beat_${idx}`)) idx += 1;
  return `beat_${idx}`;
}

export function addStoryBeat(story: Studio5dStory, beat: Studio5dStoryBeat): Studio5dStory {
  return {
    ...story,
    updatedAtIso: new Date().toISOString(),
    beats: [...story.beats, beat],
  };
}

export function updateStoryBeat(
  story: Studio5dStory,
  beatId: string,
  patch: Partial<Omit<Studio5dStoryBeat, 'id'>>
): Studio5dStory {
  return {
    ...story,
    updatedAtIso: new Date().toISOString(),
    beats: story.beats.map((b) => (b.id === beatId ? { ...b, ...patch } : b)),
  };
}

export function deleteStoryBeat(story: Studio5dStory, beatId: string): Studio5dStory {
  return {
    ...story,
    updatedAtIso: new Date().toISOString(),
    beats: story.beats.filter((b) => b.id !== beatId),
  };
}

export function duplicateStoryBeat(story: Studio5dStory, beatId: string): Studio5dStory {
  const idx = story.beats.findIndex((b) => b.id === beatId);
  if (idx < 0) return story;
  const orig = story.beats[idx];
  const copy: Studio5dStoryBeat = {
    ...orig,
    id: makeStoryBeatId(story),
    title: `${orig.title} (copy)`,
    cameraPos: [...orig.cameraPos],
    cameraTarget: [...orig.cameraTarget],
    focusBlockKeys: [...orig.focusBlockKeys],
    focusTubeIds: [...orig.focusTubeIds],
    drillPath: orig.drillPath ? [...orig.drillPath] : undefined,
    injectPulse: orig.injectPulse ? { ...orig.injectPulse } : undefined,
    codePeek: orig.codePeek ? { ...orig.codePeek } : undefined,
  };
  const nextBeats = [...story.beats.slice(0, idx + 1), copy, ...story.beats.slice(idx + 1)];
  return {
    ...story,
    updatedAtIso: new Date().toISOString(),
    beats: nextBeats,
  };
}

export function reorderStoryBeat(
  story: Studio5dStory,
  beatId: string,
  direction: 'up' | 'down'
): Studio5dStory {
  const idx = story.beats.findIndex((b) => b.id === beatId);
  if (idx < 0) return story;
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= story.beats.length) return story;
  const nextBeats = story.beats.slice();
  const [item] = nextBeats.splice(idx, 1);
  nextBeats.splice(target, 0, item);
  return {
    ...story,
    updatedAtIso: new Date().toISOString(),
    beats: nextBeats,
  };
}

export function getStoryTotalDurationMs(story: Studio5dStory): number {
  return story.beats.reduce((sum, b) => sum + Math.max(500, b.durationMs), 0);
}

/**
 * Samples camera position, camera target, active beat, and blend factor at `elapsedMs`.
 */
export function sampleStoryAtElapsed(story: Studio5dStory, elapsedMs: number): StorySampleState {
  if (story.beats.length === 0) {
    return {
      beatIndex: -1,
      nextBeatIndex: -1,
      localProgress: 0,
      easedProgress: 0,
      totalDurationMs: 0,
      elapsedMs: 0,
      cameraPos: [7.8, 6.8, 11.8],
      cameraTarget: [0, 1.7, 0],
      activeBeat: null,
    };
  }

  const totalDurationMs = getStoryTotalDurationMs(story);
  const clamped = Math.max(0, Math.min(totalDurationMs, elapsedMs));

  let acc = 0;
  let beatIndex = story.beats.length - 1;
  let localProgress = 1;

  for (let i = 0; i < story.beats.length; i += 1) {
    const dur = Math.max(500, story.beats[i].durationMs);
    if (clamped < acc + dur || i === story.beats.length - 1) {
      beatIndex = i;
      localProgress = clamp01((clamped - acc) / dur);
      break;
    }
    acc += dur;
  }

  const cur = story.beats[beatIndex];
  const nextBeatIndex = Math.min(story.beats.length - 1, beatIndex + 1);
  const nxt = story.beats[nextBeatIndex];
  const easedProgress = applyStoryEasing(localProgress, cur.easing);

  return {
    beatIndex,
    nextBeatIndex,
    localProgress,
    easedProgress,
    totalDurationMs,
    elapsedMs: clamped,
    cameraPos: lerp3(cur.cameraPos, nxt.cameraPos, beatIndex === nextBeatIndex ? 0 : easedProgress),
    cameraTarget: lerp3(cur.cameraTarget, nxt.cameraTarget, beatIndex === nextBeatIndex ? 0 : easedProgress),
    activeBeat: cur,
  };
}

/** Returns a deterministic world-space camera vantage framing a voxel coordinate `(x,y,z)` inside an epoch. */
function cameraForVoxel(x: number, y: number, z: number): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  const wx = Number(((x - 1.5) * 1.12).toFixed(2));
  const wy = Number((y * 1.06 + 0.5).toFixed(2));
  const wz = Number(((z - 1.5) * 1.12).toFixed(2));
  return {
    pos: [Number((wx + 3.6).toFixed(2)), Number((wy + 2.8).toFixed(2)), Number((wz + 5.2).toFixed(2))],
    target: [wx, wy, wz],
  };
}

/**
 * Deterministically generates an initial multi-beat visual story from the live Studio 5D scene:
 * Origin overview → key morphisms → highlighted tube signal flows → synthesis close.
 */
export function autoGenerateStoryFromScene(
  world: VoxelWorld,
  appName: string,
  opts: { epochT?: 0 | 1 | 2 | 3; lispSnippet?: string; asmSnippet?: string } = {}
): Studio5dStory {
  const t: 0 | 1 | 2 | 3 = opts.epochT ?? 0;
  const blocks: Array<{ key: string; blockId: number; x: number; y: number; z: number; name: string }> = [];

  for (let z = 0; z < 4; z += 1) {
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const id = getVoxel(world, t, x, y, z);
        if (id === 0) continue;
        const holon = getHolonAt(world, t, x, y, z);
        const pal = VOXEL_PALETTE[id] ?? VOXEL_PALETTE[1];
        blocks.push({
          key: holonCoordKey(t, x, y, z),
          blockId: id,
          x,
          y,
          z,
          name: holon?.holonName || pal.name,
        });
      }
    }
  }

  const edges = computeVoxelFlowEdges(world).filter((e) => e.epochT === t);
  const beats: Studio5dStoryBeat[] = [];

  // Beat 1: Establishing shot of the epoch
  beats.push({
    id: 'beat_1',
    title: `Establishing t=${t} — ${appName}`,
    caption: `Overview of ${blocks.length} active 3D morphism${blocks.length === 1 ? '' : 's'} and ${edges.length} typed signal tube${edges.length === 1 ? '' : 's'} in epoch t=${t}.`,
    durationMs: 3600,
    easing: 'smoothstep',
    cameraPos: [7.8, 6.8, 11.8],
    cameraTarget: [0, 1.5, 0],
    epochT: t,
    focusBlockKeys: blocks.slice(0, 8).map((b) => b.key),
    focusTubeIds: edges.slice(0, 4).map((e) => e.id),
    codePeek: {
      kind: 'lisp',
      snippet: opts.lispSnippet?.split('\n').slice(0, 4).join('\n') || '(. self (. ()))',
    },
  });

  // Up to 3 spotlight morphism beats
  const featured = blocks.slice(0, 3);
  for (let i = 0; i < featured.length; i += 1) {
    const b = featured[i];
    const cam = cameraForVoxel(b.x, b.y, b.z);
    const connected = edges.filter(
      (e) =>
        (e.from.x === b.x && e.from.y === b.y && e.from.z === b.z) ||
        (e.to.x === b.x && e.to.y === b.y && e.to.z === b.z)
    );
    const primaryEdge = connected[0];
    beats.push({
      id: `beat_${beats.length + 1}`,
      title: `Inspect ${b.name}`,
      caption: primaryEdge
        ? `Spotlight on ${b.name} (${b.key}) driving ${primaryEdge.label} along a ${primaryEdge.kind} tube.`
        : `Spotlight on ${b.name} (${b.key}) and its deterministic 3D morphism geometry.`,
      durationMs: 3200,
      easing: 'smoothstep',
      cameraPos: cam.pos,
      cameraTarget: cam.target,
      epochT: t,
      focusBlockKeys: [b.key],
      focusTubeIds: primaryEdge ? [primaryEdge.id] : [],
      ...(primaryEdge ? { injectPulse: { tubeId: primaryEdge.id, value: '42' } } : {}),
      codePeek: {
        kind: b.blockId === 4 ? 'asm' : b.blockId === 5 ? '6nf' : 'lisp',
        snippet:
          b.blockId === 4
            ? opts.asmSnippet?.split('\n').slice(0, 4).join('\n') || 'LOADN R0, 42\nHALT'
            : b.blockId === 5
              ? '(atom entity attr val :open)'
              : opts.lispSnippet?.split('\n').slice(0, 4).join('\n') || '(emit 42)',
      },
    });
  }

  // Final beat: Signal flow summary
  if (edges.length > 0) {
    const lastEdge = edges[edges.length - 1];
    beats.push({
      id: `beat_${beats.length + 1}`,
      title: 'Live Tube Signal Flow',
      caption: `Firing a deterministic test pulse along ${lastEdge.label} (${lastEdge.kind}) closes the observable loop back to ().`,
      durationMs: 3800,
      easing: 'easeInOutCubic',
      cameraPos: [-6.4, 7.2, 10.6],
      cameraTarget: [0, 1.4, 0],
      epochT: t,
      focusBlockKeys: [
        holonCoordKey(t, lastEdge.from.x, lastEdge.from.y, lastEdge.from.z),
        holonCoordKey(t, lastEdge.to.x, lastEdge.to.y, lastEdge.to.z),
      ],
      focusTubeIds: edges.map((e) => e.id),
      injectPulse: { tubeId: lastEdge.id, value: '1' },
      vmStepTrigger: true,
    });
  }

  return {
    schema: 'cqnl.studio5d.story.v1',
    id: `story_${appName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24) || 'app'}_t${t}`,
    title: `${appName} — 5D Visual Story`,
    appName,
    updatedAtIso: new Date().toISOString(),
    beats,
  };
}

export function exportStoryJson(story: Studio5dStory): string {
  return JSON.stringify(story, null, 2);
}

export function importStoryJson(raw: string): Studio5dStory | null {
  try {
    const parsed = JSON.parse(raw) as Partial<Studio5dStory>;
    if (!parsed || !Array.isArray(parsed.beats)) return null;
    const beats: Studio5dStoryBeat[] = parsed.beats
      .filter((b): b is Studio5dStoryBeat => Boolean(b && typeof b.id === 'string' && typeof b.title === 'string'))
      .map((b, idx) => ({
        id: b.id || `beat_${idx + 1}`,
        title: b.title,
        caption: typeof b.caption === 'string' ? b.caption : '',
        durationMs: typeof b.durationMs === 'number' && Number.isFinite(b.durationMs) ? Math.max(500, b.durationMs) : 3200,
        easing: b.easing === 'linear' || b.easing === 'easeInOutCubic' ? b.easing : 'smoothstep',
        cameraPos:
          Array.isArray(b.cameraPos) && b.cameraPos.length === 3
            ? [Number(b.cameraPos[0]) || 0, Number(b.cameraPos[1]) || 0, Number(b.cameraPos[2]) || 0]
            : [7.8, 6.8, 11.8],
        cameraTarget:
          Array.isArray(b.cameraTarget) && b.cameraTarget.length === 3
            ? [Number(b.cameraTarget[0]) || 0, Number(b.cameraTarget[1]) || 0, Number(b.cameraTarget[2]) || 0]
            : [0, 1.5, 0],
        epochT: b.epochT === 1 || b.epochT === 2 || b.epochT === 3 ? b.epochT : 0,
        focusBlockKeys: Array.isArray(b.focusBlockKeys) ? b.focusBlockKeys.filter((k) => typeof k === 'string') : [],
        focusTubeIds: Array.isArray(b.focusTubeIds) ? b.focusTubeIds.filter((k) => typeof k === 'string') : [],
        ...(Array.isArray(b.drillPath) ? { drillPath: b.drillPath.filter((p) => typeof p === 'string') } : {}),
        ...(typeof b.sensorNote === 'string' && b.sensorNote.trim() ? { sensorNote: b.sensorNote.trim() } : {}),
        ...(typeof b.timingNote === 'string' && b.timingNote.trim() ? { timingNote: b.timingNote.trim() } : {}),
        ...(b.injectPulse && typeof b.injectPulse.tubeId === 'string'
          ? { injectPulse: { tubeId: b.injectPulse.tubeId, value: String(b.injectPulse.value ?? '42') } }
          : {}),
        ...(b.vmStepTrigger ? { vmStepTrigger: true } : {}),
        ...(b.codePeek && typeof b.codePeek.snippet === 'string'
          ? { codePeek: { kind: b.codePeek.kind || 'lisp', snippet: b.codePeek.snippet } }
          : {}),
      }));

    return {
      schema: 'cqnl.studio5d.story.v1',
      id: typeof parsed.id === 'string' ? parsed.id : 'story_imported',
      title: typeof parsed.title === 'string' ? parsed.title : 'Imported 5D Story',
      appName: typeof parsed.appName === 'string' ? parsed.appName : 'CQNL App',
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
      ...(typeof parsed.question === 'string' && parsed.question.trim() ? { question: parsed.question.trim() } : {}),
      ...(typeof parsed.scopeLabel === 'string' && parsed.scopeLabel.trim()
        ? { scopeLabel: parsed.scopeLabel.trim() }
        : {}),
      ...(parsed.source === 'manual' ||
      parsed.source === 'auto' ||
      parsed.source === 'ai_explain' ||
      parsed.source === 'deterministic_explain'
        ? { source: parsed.source }
        : {}),
      ...(typeof parsed.linkedUmlStoryId === 'string' && parsed.linkedUmlStoryId.trim()
        ? { linkedUmlStoryId: parsed.linkedUmlStoryId.trim() }
        : {}),
      beats,
    };
  } catch {
    return null;
  }
}

export function exportStoryMarkdown(story: Studio5dStory): string {
  const lines: string[] = [
    `# ${story.title}`,
    '',
    `- **App:** ${story.appName}`,
    ...(story.scopeLabel ? [`- **Scope in ():** ${story.scopeLabel}`] : []),
    ...(story.question ? [`- **Question:** ${story.question}`] : []),
    `- **Beats:** ${story.beats.length}`,
    `- **Total Duration:** ${(getStoryTotalDurationMs(story) / 1000).toFixed(1)}s`,
    '',
  ];
  story.beats.forEach((b, idx) => {
    lines.push(`## ${idx + 1}. ${b.title} (\`t=${b.epochT}\`, ${(b.durationMs / 1000).toFixed(1)}s)`);
    if (b.caption) lines.push(b.caption);
    lines.push('');
    if (b.sensorNote) lines.push(`- **Sensor / Hardware:** ${b.sensorNote}`);
    if (b.timingNote) lines.push(`- **Timing / Schedule:** ${b.timingNote}`);
    lines.push(
      `- **Camera:** \`[${b.cameraPos.join(', ')}]\` → \`[${b.cameraTarget.join(', ')}]\` (${b.easing})`
    );
    if (b.focusBlockKeys.length > 0) lines.push(`- **Focus Morphisms:** ${b.focusBlockKeys.join(', ')}`);
    if (b.focusTubeIds.length > 0) lines.push(`- **Focus Tubes:** ${b.focusTubeIds.join(', ')}`);
    if (b.injectPulse) lines.push(`- **Pulse Trigger:** \`${b.injectPulse.tubeId}\` = \`${b.injectPulse.value}\``);
    if (b.codePeek?.snippet) {
      lines.push('');
      lines.push(`\`\`\`${b.codePeek.kind}`);
      lines.push(b.codePeek.snippet);
      lines.push('```');
    }
    lines.push('');
  });
  return lines.join('\n');
}

export interface ExplainStoryScopeInput {
  question: string;
  scopeLabel?: string;
  epochT?: 0 | 1 | 2 | 3;
  selectedBlockKey?: string | null;
  selectedBlockName?: string | null;
  selectedTubeId?: string | null;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  handlers?: ReadonlyArray<QtLispHandler>;
  lispSnippet?: string;
  asmSnippet?: string;
  umlModel?: UmlModel | null;
}

interface SceneBlockInfo {
  key: string;
  blockId: number;
  x: number;
  y: number;
  z: number;
  t: 0 | 1 | 2 | 3;
  name: string;
  role: string;
  partId?: string;
}

function collectEpochBlocks(world: VoxelWorld, epochT: 0 | 1 | 2 | 3): SceneBlockInfo[] {
  const out: SceneBlockInfo[] = [];
  for (let z = 0; z < 4; z += 1) {
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const id = getVoxel(world, epochT, x, y, z);
        if (id === 0) continue;
        const holon = getHolonAt(world, epochT, x, y, z);
        const pal = VOXEL_PALETTE[id] ?? VOXEL_PALETTE[1];
        out.push({
          key: holonCoordKey(epochT, x, y, z),
          blockId: id,
          x,
          y,
          z,
          t: epochT,
          name: holon?.holonName || pal.name,
          role: pal.role,
          partId: holon?.linkedPartId ?? holon?.linkedWidgetId,
        });
      }
    }
  }
  return out;
}

function cameraForEdge(edge: VoxelFlowEdge): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  const mx = (edge.from.x + edge.to.x) * 0.5;
  const my = (edge.from.y + edge.to.y) * 0.5;
  const mz = (edge.from.z + edge.to.z) * 0.5;
  const wx = Number(((mx - 1.5) * 1.12).toFixed(2));
  const wy = Number((my * 1.06 + 0.55).toFixed(2));
  const wz = Number(((mz - 1.5) * 1.12).toFixed(2));
  return {
    pos: [Number((wx + 4.1).toFixed(2)), Number((wy + 3.0).toFixed(2)), Number((wz + 5.6).toFixed(2))],
    target: [wx, wy, wz],
  };
}

function makeExplainStoryId(appName: string, scopeLabel: string, question: string): string {
  const slug = `${appName}_${scopeLabel}_${question}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  let hash = 2166136261;
  const seed = `${appName}|${scopeLabel}|${question}`;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).slice(0, 6);
  return `explain_${slug || 'walk'}_${hex}`;
}

/**
 * Builds a compact, grounded scene + UML + hardware context payload for the `explain` AI mode.
 */
export function buildExplainContextDigest(
  world: VoxelWorld,
  appName: string,
  opts: ExplainStoryScopeInput
): Record<string, unknown> {
  const epochT: 0 | 1 | 2 | 3 = opts.epochT ?? 0;
  const blocks = collectEpochBlocks(world, epochT);
  const edges = computeVoxelFlowEdges(world).filter((e) => e.epochT === epochT);
  const sensorWidgets = (opts.widgets ?? [])
    .filter((w) => w.partId || /sensor|temp|adc|dial|slider|button|switch|led|buzzer|servo/i.test(`${w.qtClass} ${w.label}`))
    .slice(0, 10)
    .map((w) => ({
      id: w.id,
      qtClass: w.qtClass,
      label: w.label,
      partId: w.partId || '',
      action: w.action || '',
    }));

  return {
    appName,
    epochT,
    scopeLabel:
      opts.scopeLabel ||
      (opts.selectedBlockName
        ? `Block: ${opts.selectedBlockName} (${opts.selectedBlockKey ?? ''})`
        : opts.selectedTubeId
          ? `Tube: ${opts.selectedTubeId}`
          : `Whole App (${appName}) in ()`),
    selectedBlockKey: opts.selectedBlockKey ?? null,
    selectedTubeId: opts.selectedTubeId ?? null,
    blocks: blocks.slice(0, 18).map((b) => ({
      key: b.key,
      name: b.name,
      role: b.role,
      coords: [b.x, b.y, b.z],
    })),
    tubes: edges.slice(0, 16).map((e) => ({
      id: e.id,
      label: e.label,
      kind: e.kind,
      from: holonCoordKey(e.epochT, e.from.x, e.from.y, e.from.z),
      to: holonCoordKey(e.epochT, e.to.x, e.to.y, e.to.z),
    })),
    sensorsAndWidgets: sensorWidgets,
    handlers: (opts.handlers ?? []).slice(0, 8).map((h) => ({
      label: h.label,
      event: h.event,
      fromState: h.fromState,
      targetState: h.targetState,
    })),
    umlClasses: (opts.umlModel?.classes ?? []).slice(0, 8).map((c) => ({
      name: c.name,
      stereotype: c.stereotype,
      invariants: c.invariants.slice(0, 2),
      states: (c.states ?? []).slice(0, 3).map((s) => `${s.from}->${s.to}(${s.event})`),
    })),
  };
}

/**
 * Deterministically synthesizes a rich, scope-and-question-aware 5D walked visual story
 * inside () with sensor integration and timing annotations. Used both as the offline/fallback
 * engine for the `Explain` AI button and as a verifiable deterministic oracle.
 */
export function synthesizeExplainStoryDeterministic(
  world: VoxelWorld,
  appName: string,
  opts: ExplainStoryScopeInput
): Studio5dStory {
  const epochT: 0 | 1 | 2 | 3 = opts.epochT ?? 0;
  const question = opts.question.trim() || `Walk how ${appName} processes inputs, timing, and state inside ()`;
  const blocks = collectEpochBlocks(world, epochT);
  const blockByKey = new Map(blocks.map((b) => [b.key, b]));
  const edges = computeVoxelFlowEdges(world).filter((e) => e.epochT === epochT);
  const edgeById = new Map(edges.map((e) => [e.id, e]));

  const selectedBlock = opts.selectedBlockKey ? blockByKey.get(opts.selectedBlockKey) ?? null : null;
  const selectedEdge = opts.selectedTubeId ? edgeById.get(opts.selectedTubeId) ?? null : null;
  const scopeLabel =
    opts.scopeLabel?.trim() ||
    (selectedBlock
      ? `Block ${selectedBlock.name} (${selectedBlock.key})`
      : selectedEdge
        ? `Tube ${selectedEdge.label} (${selectedEdge.kind})`
        : `${appName} · Epoch t=${epochT}`);

  const sensorWidgets = (opts.widgets ?? []).filter((w) => Boolean(w.partId));
  const sensorSummary =
    sensorWidgets.length > 0
      ? sensorWidgets
          .slice(0, 3)
          .map((w) => `${w.label} [${w.partId}]`)
          .join(', ')
      : 'Simulated Qt<T> input boundary (assign partId in Hardware Pins to bind physical GPIO/I2C/SPI)';

  const handlers = opts.handlers ?? [];
  const tickHandler = handlers.find((h) => h.event === 'onTick');
  const firstHandler = tickHandler ?? handlers[0];
  const lispPreview =
    opts.lispSnippet?.split('\n').filter((l) => l.trim()).slice(0, 4).join('\n') || '(. self (. ()))';
  const asmPreview =
    opts.asmSnippet?.split('\n').filter((l) => l.trim()).slice(0, 4).join('\n') || 'STAS R0\nLOADN R1, 42\nHALT';

  const beats: Studio5dStoryBeat[] = [];

  // Beat 1: Question + Scope entry
  const entryCam = selectedBlock
    ? cameraForVoxel(selectedBlock.x, selectedBlock.y, selectedBlock.z)
    : selectedEdge
      ? cameraForEdge(selectedEdge)
      : { pos: [7.8, 6.8, 11.8] as [number, number, number], target: [0, 1.5, 0] as [number, number, number] };

  beats.push({
    id: 'beat_1',
    title: `Scope Entry · ${selectedBlock ? selectedBlock.name : selectedEdge ? selectedEdge.label : appName}`,
    caption: `Walking "${question}" starting at ${scopeLabel}. ${blocks.length} active 3D morphism${blocks.length === 1 ? '' : 's'} and ${edges.length} typed signal tube${edges.length === 1 ? '' : 's'} are live in epoch t=${epochT}.`,
    durationMs: 4200,
    easing: 'smoothstep',
    cameraPos: entryCam.pos,
    cameraTarget: entryCam.target,
    epochT,
    focusBlockKeys: selectedBlock
      ? [selectedBlock.key]
      : selectedEdge
        ? [
            holonCoordKey(epochT, selectedEdge.from.x, selectedEdge.from.y, selectedEdge.from.z),
            holonCoordKey(epochT, selectedEdge.to.x, selectedEdge.to.y, selectedEdge.to.z),
          ]
        : blocks.slice(0, 6).map((b) => b.key),
    focusTubeIds: selectedEdge ? [selectedEdge.id] : edges.slice(0, 3).map((e) => e.id),
    sensorNote: `Active hardware boundary: ${sensorSummary}`,
    timingNote: `Epoch t=${epochT} · deterministic zero-heap step cycle (no GC jitter)`,
    codePeek: { kind: 'lisp', snippet: lispPreview },
  });

  // Beat 2: Sensor / Input Boundary & Morphism walk
  const boundaryBlock =
    selectedBlock ??
    blocks.find((b) => b.blockId === 1 || b.blockId === 2 || /sensor|input|button|dial|slider|qt/i.test(`${b.name} ${b.role}`)) ??
    blocks[0];

  if (boundaryBlock) {
    const cam = cameraForVoxel(boundaryBlock.x, boundaryBlock.y, boundaryBlock.z);
    const outgoing = edges.find(
      (e) =>
        e.from.x === boundaryBlock.x &&
        e.from.y === boundaryBlock.y &&
        e.from.z === boundaryBlock.z
    );
    beats.push({
      id: `beat_${beats.length + 1}`,
      title: `Input & Sensor Boundary · ${boundaryBlock.name}`,
      caption: outgoing
        ? `${boundaryBlock.name} (${boundaryBlock.key}) captures typed Qt<T> input and routes "${outgoing.label}" along a ${outgoing.kind} tube without inventing types outside CqnlPrimitiveT.`
        : `${boundaryBlock.name} (${boundaryBlock.key}) anchors the input boundary for "${question}" inside the closed CqnlPrimitiveT contract.`,
      durationMs: 3900,
      easing: 'smoothstep',
      cameraPos: cam.pos,
      cameraTarget: cam.target,
      epochT,
      focusBlockKeys: [boundaryBlock.key],
      focusTubeIds: outgoing ? [outgoing.id] : [],
      ...(outgoing ? { injectPulse: { tubeId: outgoing.id, value: '1' } } : {}),
      sensorNote:
        sensorWidgets[0]
          ? `${sensorWidgets[0].qtClass} "${sensorWidgets[0].label}" -> partId=${sensorWidgets[0].partId}`
          : `Boundary role: ${boundaryBlock.role} (bind physical sensor partId in Hardware Pins)`,
      timingNote: firstHandler
        ? `Trigger: ${firstHandler.event} (${firstHandler.fromState} -> ${firstHandler.targetState}) · debounce/sample window aligned to VM tick`
        : `Sampled synchronously at epoch t=${epochT} boundary`,
      codePeek: { kind: 'lisp', snippet: lispPreview },
    });
  }

  // Beat 3: Signal Propagation / Logic & Timing Walk
  const primaryEdge =
    selectedEdge ??
    edges.find((e) => e.kind === 'wiring' || e.kind === 'logic') ??
    edges[0];
  const logicBlock =
    blocks.find((b) => b.blockId === 3 || b.blockId === 4 || /lisp|asm|vm|logic|ctrl/i.test(`${b.name} ${b.role}`)) ??
    blocks[Math.min(1, blocks.length - 1)];

  if (primaryEdge || logicBlock) {
    const cam = primaryEdge
      ? cameraForEdge(primaryEdge)
      : cameraForVoxel(logicBlock.x, logicBlock.y, logicBlock.z);
    const focusKeys = primaryEdge
      ? [
          holonCoordKey(epochT, primaryEdge.from.x, primaryEdge.from.y, primaryEdge.from.z),
          holonCoordKey(epochT, primaryEdge.to.x, primaryEdge.to.y, primaryEdge.to.z),
        ]
      : [logicBlock.key];
    beats.push({
      id: `beat_${beats.length + 1}`,
      title: primaryEdge ? `Signal & Timing Walk · ${primaryEdge.label}` : `Logic Execution · ${logicBlock.name}`,
      caption: primaryEdge
        ? `Injecting a live test pulse across "${primaryEdge.label}" (${primaryEdge.kind}) demonstrates deterministic propagation and bounded execution latency for "${question}".`
        : `${logicBlock.name} executes pure integer/Q16.16 opcodes with bounded cycle counts so sensor sampling and display refresh never starve.`,
      durationMs: 4100,
      easing: 'easeInOutCubic',
      cameraPos: cam.pos,
      cameraTarget: cam.target,
      epochT,
      focusBlockKeys: focusKeys,
      focusTubeIds: primaryEdge ? [primaryEdge.id] : [],
      ...(primaryEdge ? { injectPulse: { tubeId: primaryEdge.id, value: '42' } } : {}),
      vmStepTrigger: true,
      sensorNote:
        sensorWidgets.length > 1
          ? `Downstream actuator/sensor link: ${sensorWidgets[1].label} [${sensorWidgets[1].partId}]`
          : `Zero-copy typed tube transport (Quadbit / Q16.16 fixed-point)`,
      timingNote: `Deterministic VM step · bounded opcode budget (< 16ms /dev/fb1 frame window)`,
      codePeek: { kind: logicBlock?.blockId === 4 ? 'asm' : 'lisp', snippet: logicBlock?.blockId === 4 ? asmPreview : lispPreview },
    });
  }

  // Beat 4: Persistence / 6NF & UML Contract Closure back to ()
  const dataBlock =
    blocks.find((b) => b.blockId === 5 || /6nf|data|store|uml|contract/i.test(`${b.name} ${b.role}`)) ??
    blocks[blocks.length - 1];
  const umlClassNames = (opts.umlModel?.classes ?? []).slice(0, 3).map((c) => c.name);
  const closeCam = dataBlock
    ? {
        pos: [-6.4, 7.0, 10.6] as [number, number, number],
        target: [
          Number(((dataBlock.x - 1.5) * 1.12).toFixed(2)),
          Number((dataBlock.y * 1.06 + 0.5).toFixed(2)),
          Number(((dataBlock.z - 1.5) * 1.12).toFixed(2)),
        ] as [number, number, number],
      }
    : { pos: [-6.4, 7.2, 10.6] as [number, number, number], target: [0, 1.4, 0] as [number, number, number] };

  beats.push({
    id: `beat_${beats.length + 1}`,
    title: '6NF Closure & UML Verification in ()',
    caption:
      umlClassNames.length > 0
        ? `State commits atomically to 6NF tuples and aligns with UML classes (${umlClassNames.join(', ')}). Save this walked story to UML to keep sensor and timing expectations coupled to the contract.`
        : `State commits atomically to 6NF tuples and closes back to Origin (). Save this walked story alongside UML to preserve this sensor & timing walkthrough.`,
    durationMs: 4200,
    easing: 'smoothstep',
    cameraPos: closeCam.pos,
    cameraTarget: closeCam.target,
    epochT,
    focusBlockKeys: dataBlock ? [dataBlock.key] : blocks.slice(0, 4).map((b) => b.key),
    focusTubeIds: edges.slice(0, 6).map((e) => e.id),
    sensorNote: `End-to-end sensor->Qt<T>->Lisp->6NF contract verified in SIMULATED_HOST_MODEL`,
    timingNote: `Epoch t=${epochT} closed · ready for temporal replay across t=0..3`,
    codePeek: { kind: '6nf', snippet: '(atom scope timing_verified true :open)' },
  });

  return {
    schema: 'cqnl.studio5d.story.v1',
    id: makeExplainStoryId(appName, scopeLabel, question),
    title: `Explain: ${question.slice(0, 56)}${question.length > 56 ? '…' : ''}`,
    appName,
    updatedAtIso: new Date().toISOString(),
    question,
    scopeLabel,
    source: 'deterministic_explain',
    beats,
  };
}

/**
 * Normalizes LLM JSON output from `mode: 'explain'` into a camera-safe, tube-validated
 * `Studio5dStory`. Falls back to `synthesizeExplainStoryDeterministic` if the AI payload
 * has no usable beats.
 */
export function normalizeAiExplainStory(
  rawData: Record<string, unknown> | null | undefined,
  world: VoxelWorld,
  appName: string,
  opts: ExplainStoryScopeInput
): Studio5dStory {
  const fallback = synthesizeExplainStoryDeterministic(world, appName, opts);
  if (!rawData || !Array.isArray(rawData.beats) || rawData.beats.length === 0) {
    return fallback;
  }

  const epochT: 0 | 1 | 2 | 3 = opts.epochT ?? 0;
  const blocks = collectEpochBlocks(world, epochT);
  const blockByKey = new Map(blocks.map((b) => [b.key, b]));
  const edges = computeVoxelFlowEdges(world).filter((e) => e.epochT === epochT);
  const edgeById = new Map(edges.map((e) => [e.id, e]));

  const normalizedBeats: Studio5dStoryBeat[] = [];
  const rawBeats = rawData.beats.slice(0, 8);

  rawBeats.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const item = rawItem as Record<string, unknown>;
    const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : `Step ${idx + 1}`;
    const caption =
      typeof item.caption === 'string' && item.caption.trim()
        ? item.caption.trim()
        : typeof item.comment === 'string' && item.comment.trim()
          ? item.comment.trim()
          : '';
    if (!caption) return;

    const beatEpoch: 0 | 1 | 2 | 3 =
      item.epochT === 0 || item.epochT === 1 || item.epochT === 2 || item.epochT === 3 ? item.epochT : epochT;

    const rawFocusBlocks = Array.isArray(item.focusBlockKeys)
      ? item.focusBlockKeys.filter((k): k is string => typeof k === 'string' && blockByKey.has(k))
      : [];
    const rawFocusTubes = Array.isArray(item.focusTubeIds)
      ? item.focusTubeIds.filter((k): k is string => typeof k === 'string' && edgeById.has(k))
      : [];

    // Ground camera deterministically on the first focused block/tube, falling back to an orbital vantage
    const anchorBlock =
      (rawFocusBlocks[0] ? blockByKey.get(rawFocusBlocks[0]) : undefined) ??
      blocks[idx % Math.max(1, blocks.length)];
    const anchorEdge =
      (rawFocusTubes[0] ? edgeById.get(rawFocusTubes[0]) : undefined) ??
      (edges.length > 0 ? edges[idx % edges.length] : undefined);

    const cam =
      idx === 0 && rawFocusBlocks.length === 0 && rawFocusTubes.length === 0
        ? { pos: [7.8, 6.8, 11.8] as [number, number, number], target: [0, 1.5, 0] as [number, number, number] }
        : anchorBlock
          ? cameraForVoxel(anchorBlock.x, anchorBlock.y, anchorBlock.z)
          : anchorEdge
            ? cameraForEdge(anchorEdge)
            : { pos: [7.8, 6.8, 11.8] as [number, number, number], target: [0, 1.5, 0] as [number, number, number] };

    const rawPulse =
      item.injectPulse && typeof item.injectPulse === 'object'
        ? (item.injectPulse as Record<string, unknown>)
        : null;
    const pulseTubeId =
      rawPulse && typeof rawPulse.tubeId === 'string' && edgeById.has(rawPulse.tubeId)
        ? rawPulse.tubeId
        : undefined;

    const rawCodePeek =
      item.codePeek && typeof item.codePeek === 'object'
        ? (item.codePeek as Record<string, unknown>)
        : null;
    const peekKindRaw = rawCodePeek?.kind;
    const peekKind: StoryCodePeekKind =
      peekKindRaw === 'lisp' || peekKindRaw === 'asm' || peekKindRaw === '6nf' || peekKindRaw === 'none'
        ? peekKindRaw
        : 'lisp';
    const peekSnippet =
      rawCodePeek && typeof rawCodePeek.snippet === 'string' ? rawCodePeek.snippet.trim() : '';

    const durationRaw = typeof item.durationMs === 'number' && Number.isFinite(item.durationMs) ? item.durationMs : 4000;

    normalizedBeats.push({
      id: `beat_${normalizedBeats.length + 1}`,
      title,
      caption,
      durationMs: Math.max(1800, Math.min(12000, Math.round(durationRaw))),
      easing: idx === rawBeats.length - 1 ? 'easeInOutCubic' : 'smoothstep',
      cameraPos: cam.pos,
      cameraTarget: cam.target,
      epochT: beatEpoch,
      focusBlockKeys: rawFocusBlocks.length > 0 ? rawFocusBlocks : anchorBlock ? [anchorBlock.key] : [],
      focusTubeIds: rawFocusTubes.length > 0 ? rawFocusTubes : pulseTubeId ? [pulseTubeId] : [],
      ...(typeof item.sensorNote === 'string' && item.sensorNote.trim()
        ? { sensorNote: item.sensorNote.trim() }
        : {}),
      ...(typeof item.timingNote === 'string' && item.timingNote.trim()
        ? { timingNote: item.timingNote.trim() }
        : {}),
      ...(pulseTubeId
        ? { injectPulse: { tubeId: pulseTubeId, value: String(rawPulse?.value ?? '42') } }
        : {}),
      ...(idx > 0 && pulseTubeId ? { vmStepTrigger: true } : {}),
      ...(peekSnippet ? { codePeek: { kind: peekKind, snippet: peekSnippet } } : {}),
    });
  });

  if (normalizedBeats.length === 0) {
    return fallback;
  }

  const aiTitle =
    typeof rawData.title === 'string' && rawData.title.trim() ? rawData.title.trim() : fallback.title;

  return {
    schema: 'cqnl.studio5d.story.v1',
    id: makeExplainStoryId(appName, fallback.scopeLabel || appName, opts.question || aiTitle),
    title: aiTitle,
    appName,
    updatedAtIso: new Date().toISOString(),
    question: opts.question.trim() || fallback.question,
    scopeLabel: fallback.scopeLabel,
    source: 'ai_explain',
    beats: normalizedBeats,
  };
}

/**
 * Pure helper: stores or updates a walked 5D Visual Story directly on a `UmlModel`
 * (preserving existing stories and updating in place when `story.id` matches).
 */
export function upsertVisualStoryOnUmlModel(model: UmlModel, story: Studio5dStory): UmlModel {
  const existing = model.visualStories ?? [];
  const stamped: Studio5dStory = {
    ...story,
    updatedAtIso: new Date().toISOString(),
    beats: story.beats.map((b) => ({
      ...b,
      cameraPos: [...b.cameraPos] as [number, number, number],
      cameraTarget: [...b.cameraTarget] as [number, number, number],
      focusBlockKeys: [...b.focusBlockKeys],
      focusTubeIds: [...b.focusTubeIds],
      ...(b.drillPath ? { drillPath: [...b.drillPath] } : {}),
      ...(b.injectPulse ? { injectPulse: { ...b.injectPulse } } : {}),
      ...(b.codePeek ? { codePeek: { ...b.codePeek } } : {}),
    })),
  };
  const idx = existing.findIndex((s) => s.id === stamped.id);
  const nextStories =
    idx >= 0
      ? existing.map((s, i) => (i === idx ? stamped : s))
      : [stamped, ...existing];
  return {
    ...model,
    visualStories: nextStories,
  };
}

/**
 * Pure helper: removes a stored walked 5D Visual Story from a `UmlModel` by ID.
 */
export function removeVisualStoryFromUmlModel(model: UmlModel, storyId: string): UmlModel {
  const existing = model.visualStories ?? [];
  return {
    ...model,
    visualStories: existing.filter((s) => s.id !== storyId),
  };
}

export function loadStudio5dStory(): Studio5dStory | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STUDIO5D_STORY_STORAGE_KEY);
    return raw ? importStoryJson(raw) : null;
  } catch {
    return null;
  }
}

export function saveStudio5dStory(story: Studio5dStory): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDIO5D_STORY_STORAGE_KEY, exportStoryJson(story));
  } catch {
    // ignore quota errors
  }
}
