/**
 * Pure-logic Visual Story Authoring & Playback Engine for Studio 5D.
 *
 * Bridges smoothly with `narrative_3dt.ts` conventions (smoothstep camera fly-throughs,
 * markdown storyboard export, deterministic time sampling) while operating directly on
 * Studio 5D voxels, 3D morphisms, tubes, epochs t=0..3, and drill-down sub-spaces.
 */

import type { VoxelWorld } from './voxel_world';
import { computeVoxelFlowEdges, getHolonAt, getVoxel, holonCoordKey, VOXEL_PALETTE } from './voxel_world';

export type StoryEasing = 'smoothstep' | 'linear' | 'easeInOutCubic';
export type StoryCodePeekKind = 'lisp' | 'asm' | '6nf' | 'none';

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
    `- **Beats:** ${story.beats.length}`,
    `- **Total Duration:** ${(getStoryTotalDurationMs(story) / 1000).toFixed(1)}s`,
    '',
  ];
  story.beats.forEach((b, idx) => {
    lines.push(`## ${idx + 1}. ${b.title} (\`t=${b.epochT}\`, ${(b.durationMs / 1000).toFixed(1)}s)`);
    if (b.caption) lines.push(b.caption);
    lines.push('');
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
