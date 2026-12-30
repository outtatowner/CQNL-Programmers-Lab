/**
 * Pure-logic 3D+t Narrative Development Engine across ()
 *
 * Structures the entire CQNL ESP32* development lifecycle as a calm, human-readable
 * journey across seven moments in time (t = 0 .. 6), starting at the empty unit ()
 * and closing the loop back to ():
 *
 *   t=0  () Origin    — calm empty unit, STAS (0x00), zero conflicts
 *   t=1  Intent       — human brief & target hardware identity
 *   t=2  Form Qt<T>   — visible widgets clamped to the real screen
 *   t=3  Behavior     — Lisp rules & FSM reactions
 *   t=4  Motion       — lowered ASM instructions & cycle execution
 *   t=5  Memory 6NF   — atomic open datums vs closed historical factums
 *   t=6  Seal -> ()   — portable Flash ZIP & folded 128-bit quadbit seal
 */

import type { Datastore6nfDiskState } from './datastore_6nf';
import type { GuideIdeTab } from './esp32_guide';
import { getEsp32Chip, getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';
import { computeLatticeMetrics, type QuadbitLattice5D } from './quadbit_5d';

export type NarrativePhase = 'origin' | 'unfold' | 'live' | 'seal';

export interface NarrativeArtifactToken {
  id: string;
  label: string;
  sublabel: string;
  kind: 'seed' | 'widget' | 'handler' | 'op' | 'datum' | 'factum' | 'bundle';
  localPos: [number, number, number];
  accentHex: string;
}

export interface NarrativeMetricChip {
  label: string;
  value: string;
}

export interface NarrativeChapter {
  t: number; // 0..6
  id: string;
  phase: NarrativePhase;
  symbol: string;
  shortTitle: string;
  title: string;
  headline: string;
  humanStory: string;
  whyItMatters: string;
  checkpointPrompt: string;
  codeLang: 'lisp' | 'asm' | 'cpp' | 'json' | 'plain';
  codePeek: string;
  targetTab: Exclude<GuideIdeTab, 'narrative'>;
  targetTabLabel: string;
  accentHex: string;
  worldX: number; // X axis represents time (t)
  worldY: number; // gentle architectural arc in Y
  worldZ: number; // Z axis carries spatial depth
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  metrics: NarrativeMetricChip[];
  artifacts: NarrativeArtifactToken[];
  populated: boolean;
}

export interface Narrative3dtInput {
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
  quadbitLattice: QuadbitLattice5D;
  checksumHex: string;
  flashFileCount: number;
  fsmStateId: string;
}

export interface Narrative3dtTimeline {
  appName: string;
  isEmptyApp: boolean;
  targetLabel: string;
  profileLabel: string;
  checksumHex: string;
  merkle64: string;
  tMin: number;
  tMax: number;
  chapters: NarrativeChapter[];
}

export interface NarrativeSample {
  t: number; // clamped 0..6
  activeIndex: number; // nearest chapter 0..6
  floorIndex: number;
  ceilIndex: number;
  blend: number; // 0..1 between floor and ceil
  timeLabel: string;
  progressPct: number; // 0..100
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  pulseX: number;
  pulseY: number;
  pulseZ: number;
}

export interface NarrativeNote {
  chapterId: string;
  text: string;
  updatedAtIso: string;
}

export const NARRATIVE_NOTES_STORAGE_KEY = 'cqnl_narrative_3dt_notes_v1';
export const NARRATIVE_CHECKS_STORAGE_KEY = 'cqnl_narrative_3dt_checks_v1';

// Spacing along the X (time) axis for the 7 story plinths
export const CHAPTER_SPACING_X = 5.4;
const CHAPTER_START_X = -((6 * CHAPTER_SPACING_X) / 2); // -16.2 .. +16.2

function arcY(t: number): number {
  // Subtle lifted bow so the human eye reads departure from () and return to ()
  const norm = (t - 3) / 3; // -1..+1
  return Number((0.9 * (1 - norm * norm)).toFixed(3));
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

function smoothstep(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
}

function spreadLocalPositions(
  count: number,
  radiusX = 1.45,
  yBase = 0.55
): Array<[number, number, number]> {
  if (count <= 0) return [];
  if (count === 1) return [[0, yBase, 0]];
  const out: Array<[number, number, number]> = [];
  const cols = Math.min(3, count);
  const rows = Math.ceil(count / cols);
  for (let i = 0; i < count; i += 1) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const rowCols = r === rows - 1 ? count - r * cols : cols;
    const x = rowCols === 1 ? 0 : ((c / (rowCols - 1)) - 0.5) * radiusX * 2;
    const z = rows === 1 ? 0 : ((r / (rows - 1)) - 0.5) * 1.9;
    out.push([Number(x.toFixed(2)), yBase + (i % 2) * 0.14, Number(z.toFixed(2))]);
  }
  return out;
}

export function buildNarrative3dtTimeline(input: Narrative3dtInput): Narrative3dtTimeline {
  const chip = getEsp32Chip(input.config.chip);
  const profile = getEsp32Profile(input.config.profile);
  const qMetrics = computeLatticeMetrics(input.quadbitLattice);
  const activeAtoms = input.disk.atoms.filter((a) => a.validToEpoch === null);
  const closedAtoms = input.disk.atoms.filter((a) => a.validToEpoch !== null);
  const isEmptyApp = input.widgets.length === 0 && input.handlers.length === 0;
  const safeName = input.appName.trim() || 'Empty () App';
  const cleanPrompt =
    input.ideaPrompt.trim() ||
    (isEmptyApp
      ? 'Start from the calm empty unit (), then describe a device or load a starter template.'
      : `Build "${safeName}" targeting ${chip.label} with ${profile.label}.`);

  const lispSnippet = input.lispCode.trim().split('\n').slice(0, 12).join('\n') || '(emit ())';
  const asmSnippet =
    input.asmLines.slice(0, 12).join('\n') || 'NOP ; awaiting Lisp lowering\nHALT';

  // Build artifact tokens per chapter (max 6 per deck so 3D silhouettes stay clean & legible)
  const widgetTokens: NarrativeArtifactToken[] =
    input.widgets.length > 0
      ? (() => {
          const shown = input.widgets.slice(0, 6);
          const pos = spreadLocalPositions(shown.length, 1.3, 0.52);
          return shown.map((w, idx) => ({
            id: `w-${w.id}`,
            label: w.id,
            sublabel: w.qtClass,
            kind: 'widget' as const,
            localPos: pos[idx],
            accentHex: '#10B981',
          }));
        })()
      : [
          {
            id: 'w-empty',
            label: 'Canvas ()',
            sublabel: profile.hasScreen ? `${profile.width}x${profile.height}` : 'Headless',
            kind: 'seed',
            localPos: [0, 0.55, 0],
            accentHex: '#10B981',
          },
        ];

  const handlerTokens: NarrativeArtifactToken[] =
    input.handlers.length > 0
      ? (() => {
          const shown = input.handlers.slice(0, 6);
          const pos = spreadLocalPositions(shown.length, 1.3, 0.54);
          return shown.map((h, idx) => ({
            id: `h-${h.id}`,
            label: `${h.widgetId}.${h.event}`,
            sublabel: `-> ${h.targetState}`,
            kind: 'handler' as const,
            localPos: pos[idx],
            accentHex: '#8B5CF6',
          }));
        })()
      : [
          {
            id: 'h-seed',
            label: '(. asm (. lisp ()))',
            sublabel: 'pure unit rule',
            kind: 'seed',
            localPos: [0, 0.58, 0],
            accentHex: '#8B5CF6',
          },
        ];

  const opSamples = input.asmLines.length > 0 ? input.asmLines.slice(0, 6) : ['STAS 0x00', 'HALT'];
  const opPos = spreadLocalPositions(opSamples.length, 1.35, 0.5);
  const asmTokens: NarrativeArtifactToken[] = opSamples.map((line, idx) => {
    const clean = line.replace(/;.*$/, '').trim();
    const mnemonic = clean.split(/\s+/)[0] || 'OP';
    return {
      id: `op-${idx}`,
      label: mnemonic,
      sublabel: clean.slice(0, 18),
      kind: 'op' as const,
      localPos: opPos[idx],
      accentHex: '#F59E0B',
    };
  });

  const shownAtoms = [...activeAtoms.slice(0, 3), ...closedAtoms.slice(0, 3)];
  const dbTokens: NarrativeArtifactToken[] =
    shownAtoms.length > 0
      ? (() => {
          const pos = spreadLocalPositions(shownAtoms.length, 1.3, 0.5);
          return shownAtoms.map((a, idx) => {
            const isOpen = a.validToEpoch === null;
            return {
              id: `db-${a.id}`,
              label: `${a.entityId}.${a.attr}`,
              sublabel: isOpen ? `open: ${a.value}` : `sealed: ${a.value}`,
              kind: isOpen ? ('datum' as const) : ('factum' as const),
              localPos: pos[idx],
              accentHex: isOpen ? '#EC4899' : '#94A3B8',
            };
          });
        })()
      : [
          {
            id: 'db-empty',
            label: '6NF ()',
            sublabel: 'zero NULL rows',
            kind: 'seed',
            localPos: [0, 0.55, 0],
            accentHex: '#EC4899',
          },
        ];

  const sealTokens: NarrativeArtifactToken[] = [
    {
      id: 'seal-zip',
      label: 'Flash ZIP',
      sublabel: `${input.flashFileCount} files`,
      kind: 'bundle',
      localPos: [-1.05, 0.58, 0.4],
      accentHex: '#0EA5E9',
    },
    {
      id: 'seal-lib',
      label: 'QT<T> Lib',
      sublabel: chip.short,
      kind: 'bundle',
      localPos: [1.05, 0.58, 0.4],
      accentHex: '#10B981',
    },
    {
      id: 'seal-q5',
      label: '5D->1D 16B',
      sublabel: `taut ${qMetrics.tautologyPct}%`,
      kind: 'bundle',
      localPos: [0, 0.85, -0.55],
      accentHex: '#6366F1',
    },
  ];

  const mkPos = (t: number): { x: number; y: number; z: number } => ({
    x: Number((CHAPTER_START_X + t * CHAPTER_SPACING_X).toFixed(3)),
    y: arcY(t),
    z: 0,
  });

  const chapters: NarrativeChapter[] = [
    {
      t: 0,
      id: 'ch-0-origin',
      phase: 'origin',
      symbol: '()',
      shortTitle: '() Origin',
      title: 'Start at () — Calm Empty Unit',
      headline: 'Every system begins in silence as the empty pair ().',
      humanStory:
        'Before placing a single button or writing a line of logic, you stand at (). Nothing is hidden, nothing leaks, and the chip boot contract (STAS 0x00) guarantees a clean starting slate you can always return to.',
      whyItMatters:
        'When you begin from (), you know every pixel, rule, and wire in the final device exists because a human intentionally put it there.',
      checkpointPrompt: 'Verify your target board and display profile match the hardware on your desk.',
      codeLang: 'lisp',
      codePeek: `; t = 0 · origin stasis\n()\n; STAS 0x00 · BAN3 ±0x7000 · ${chip.short}`,
      targetTab: 'hwa',
      targetTabLabel: 'Open HWA Edit',
      accentHex: '#38BDF8',
      worldX: mkPos(0).x,
      worldY: mkPos(0).y,
      worldZ: mkPos(0).z,
      cameraPos: [mkPos(0).x - 2.6, mkPos(0).y + 4.0, 9.6],
      cameraTarget: [mkPos(0).x + 0.6, mkPos(0).y + 0.5, 0],
      metrics: [
        { label: 'State', value: 'STAS 0x00' },
        { label: 'Target', value: chip.short },
        { label: 'Screen', value: profile.hasScreen ? `${profile.width}×${profile.height}` : 'Headless' },
      ],
      artifacts: [
        {
          id: 'origin-unit',
          label: '()',
          sublabel: 'empty unit',
          kind: 'seed',
          localPos: [0, 0.72, 0],
          accentHex: '#38BDF8',
        },
      ],
      populated: true,
    },
    {
      t: 1,
      id: 'ch-1-intent',
      phase: 'unfold',
      symbol: 'Be <>',
      shortTitle: 'Intent',
      title: 'Name the Human Intent',
      headline: `"${safeName}" turns a plain-English goal into a traceable plan.`,
      humanStory: `${cleanPrompt} In this step you move out of () into a concrete blueprint: deciding what the screen should show, what inputs a person will touch, and which ESP32* features are needed.`,
      whyItMatters:
        'A clear one-sentence intent acts as the anchor for every downstream stage — UI, rules, memory, and export can all be judged against it.',
      checkpointPrompt: 'Read the app goal aloud. Could another human tell what success looks like on the device?',
      codeLang: 'plain',
      codePeek: `App: ${safeName}\nTarget: ${chip.label}\nDisplay: ${profile.label}\nIntent: ${cleanPrompt}`,
      targetTab: 'idea',
      targetTabLabel: 'Open Idea Studio',
      accentHex: '#0EA5E9',
      worldX: mkPos(1).x,
      worldY: mkPos(1).y,
      worldZ: mkPos(1).z,
      cameraPos: [mkPos(1).x - 1.4, mkPos(1).y + 4.1, 9.8],
      cameraTarget: [mkPos(1).x + 0.2, mkPos(1).y + 0.5, 0],
      metrics: [
        { label: 'App', value: safeName.slice(0, 14) },
        { label: 'Mode', value: isEmptyApp ? 'Seed ()' : 'Blueprint' },
        { label: 'PSRAM', value: input.config.psramOctal ? 'Octal' : 'Off' },
      ],
      artifacts: [
        {
          id: 'intent-core',
          label: 'Be <>',
          sublabel: safeName.slice(0, 16),
          kind: 'seed',
          localPos: [0, 0.72, 0],
          accentHex: '#0EA5E9',
        },
        {
          id: 'intent-chip',
          label: chip.short,
          sublabel: profile.short,
          kind: 'bundle',
          localPos: [-1.1, 0.45, 0.55],
          accentHex: '#38BDF8',
        },
      ],
      populated: !isEmptyApp || input.ideaPrompt.trim().length > 0,
    },
    {
      t: 2,
      id: 'ch-2-form',
      phase: 'unfold',
      symbol: 'Qt<T>',
      shortTitle: 'Qt<T> UI',
      title: 'Shape Visible Form with Zero-Moc Qt<T>',
      headline:
        input.widgets.length > 0
          ? `${input.widgets.length} typed widget${input.widgets.length === 1 ? '' : 's'} sit safely inside ${profile.short}.`
          : 'No widgets placed yet — add controls to give the app a face.',
      humanStory:
        'Now intent becomes something a human can see and touch. Each Qt<T> control (labels, numbers, buttons, bars, or bound sensors) is laid out with real pixel coordinates and zero runtime reflection overhead.',
      whyItMatters:
        'Because every widget compiles to plain C++17 structs, what you see on the canvas is guaranteed to fit inside the microcontroller RAM and screen bounds.',
      checkpointPrompt: 'Check that every interactive control has a clear ID and fits inside the display frame.',
      codeLang: 'cpp',
      codePeek:
        input.widgets.length > 0
          ? input.widgets
              .slice(0, 6)
              .map(
                (w) =>
                  `cqnl::qt::${w.qtClass} ${w.id}{ .x=${w.x}, .y=${w.y}, .w=${w.w}, .h=${w.h} };`
              )
              .join('\n')
          : '// No Qt<T> widgets yet.\n// Open Qt<T> to place controls or load a starter template.',
      targetTab: 'wysiwyg',
      targetTabLabel: 'Open Qt<T> Editor',
      accentHex: '#10B981',
      worldX: mkPos(2).x,
      worldY: mkPos(2).y,
      worldZ: mkPos(2).z,
      cameraPos: [mkPos(2).x - 0.8, mkPos(2).y + 4.0, 9.6],
      cameraTarget: [mkPos(2).x, mkPos(2).y + 0.5, 0],
      metrics: [
        { label: 'Widgets', value: String(input.widgets.length) },
        { label: 'Canvas', value: profile.short },
        { label: 'DMA', value: input.config.stripDma ? 'Strip On' : 'Full' },
      ],
      artifacts: widgetTokens,
      populated: input.widgets.length > 0,
    },
    {
      t: 3,
      id: 'ch-3-behavior',
      phase: 'live',
      symbol: 'Lisp',
      shortTitle: 'Behavior',
      title: 'Wire Behavior with (. asm (. lisp ()))',
      headline:
        input.handlers.length > 0
          ? `${input.handlers.length} event handler${input.handlers.length === 1 ? '' : 's'} drive state from ${input.fsmStateId}.`
          : 'Pure Lisp source stands ready for interactive event handlers.',
      humanStory:
        'A pretty screen does nothing until events flow. Here you express cause and effect in small, readable Lisp rules — when a person taps a button or a sensor updates, the state machine steps deterministically to its next state.',
      whyItMatters:
        'Small composable rules are far easier for a human to audit, test, and trust than tangled callback spaghetti.',
      checkpointPrompt: 'Trace one action from user touch or sensor read to the resulting screen update.',
      codeLang: 'lisp',
      codePeek: lispSnippet,
      targetTab: 'handlers',
      targetTabLabel: 'Open FSM & Handlers',
      accentHex: '#8B5CF6',
      worldX: mkPos(3).x,
      worldY: mkPos(3).y,
      worldZ: mkPos(3).z,
      cameraPos: [mkPos(3).x, mkPos(3).y + 4.1, 9.8],
      cameraTarget: [mkPos(3).x, mkPos(3).y + 0.5, 0],
      metrics: [
        { label: 'Handlers', value: String(input.handlers.length) },
        { label: 'FSM State', value: input.fsmStateId },
        { label: 'Heap', value: `${input.heapCells} cells` },
      ],
      artifacts: handlerTokens,
      populated: input.handlers.length > 0 || input.lispCode.trim().length > 20,
    },
    {
      t: 4,
      id: 'ch-4-motion',
      phase: 'live',
      symbol: 'ASM',
      shortTitle: 'Motion',
      title: 'Watch It Move in ASM & VM Cycles',
      headline: `Your rules lower to ${input.asmLines.length} instruction${input.asmLines.length === 1 ? '' : 's'} running in ${input.cycles} cycle${input.cycles === 1 ? '' : 's'}.`,
      humanStory:
        'Here ideas meet silicon. Every Lisp expression lowers into predictable register instructions that you can step through forward and backward — with BAN3 fixed-point clamps preventing spikes from escaping safe limits.',
      whyItMatters:
        'Seeing the exact machine steps removes guesswork: you verify performance, outputs, and safety before ever flashing a board.',
      checkpointPrompt: 'Confirm the VM output matches what you expect and cycle count stays lean.',
      codeLang: 'asm',
      codePeek: asmSnippet,
      targetTab: 'debug',
      targetTabLabel: 'Open VM Debugger',
      accentHex: '#F59E0B',
      worldX: mkPos(4).x,
      worldY: mkPos(4).y,
      worldZ: mkPos(4).z,
      cameraPos: [mkPos(4).x + 0.8, mkPos(4).y + 4.0, 9.6],
      cameraTarget: [mkPos(4).x, mkPos(4).y + 0.5, 0],
      metrics: [
        { label: 'ASM Ops', value: String(input.asmLines.length) },
        { label: 'Cycles', value: String(input.cycles) },
        { label: 'Out', value: input.vmOutput[input.vmOutput.length - 1] ?? '()' },
      ],
      artifacts: asmTokens,
      populated: input.asmLines.length > 0,
    },
    {
      t: 5,
      id: 'ch-5-memory',
      phase: 'live',
      symbol: '6NF',
      shortTitle: 'Memory',
      title: 'Remember Honestly in 6NF Time',
      headline: `${activeAtoms.length} open datum${activeAtoms.length === 1 ? '' : 's'} and ${closedAtoms.length} sealed historical factum${closedAtoms.length === 1 ? '' : 's'}.`,
      humanStory:
        'Instead of silently overwriting the past, every change closes the old fact with an end epoch and appends the new one. You can walk backward in time and understand exactly why the device behaved the way it did.',
      whyItMatters:
        'Honest history means zero NULL holes, reproducible debugging, and crystal-clear provenance when an app runs on real sensors.',
      checkpointPrompt: 'Distinguish what is true right now (open datum) from what used to be true (closed factum).',
      codeLang: 'json',
      codePeek: JSON.stringify(
        {
          epoch: input.disk.currentEpoch,
          openDatums: activeAtoms.length,
          closedFactums: closedAtoms.length,
          sample: activeAtoms.slice(0, 3).map((a) => ({
            entity: `${a.entityType}.${a.entityId}`,
            attr: a.attr,
            val: a.value,
          })),
        },
        null,
        2
      ),
      targetTab: 'datastore',
      targetTabLabel: 'Open 6NF Store',
      accentHex: '#EC4899',
      worldX: mkPos(5).x,
      worldY: mkPos(5).y,
      worldZ: mkPos(5).z,
      cameraPos: [mkPos(5).x + 1.4, mkPos(5).y + 4.1, 9.8],
      cameraTarget: [mkPos(5).x - 0.2, mkPos(5).y + 0.5, 0],
      metrics: [
        { label: 'Datums', value: String(activeAtoms.length) },
        { label: 'Factums', value: String(closedAtoms.length) },
        { label: 'Epoch', value: String(input.disk.currentEpoch) },
      ],
      artifacts: dbTokens,
      populated: input.disk.atoms.length > 0,
    },
    {
      t: 6,
      id: 'ch-6-seal',
      phase: 'seal',
      symbol: 'ZIP → ()',
      shortTitle: '() Seal',
      title: 'Seal & Return to ()',
      headline: `${input.flashFileCount} firmware files + 16-byte quadbit proof close the loop back to ().`,
      humanStory:
        'Everything you shaped across space and time compresses cleanly into a single portable archive: firmware source, the ESP32_CQNL_QT<T> library, 6NF dataset, and the lossless 5D→1D quadbit header. You can flash it, share it, or fold peacefully back to () to begin the next cycle.',
      whyItMatters:
        'A closed loop gives a human confidence to ship: nothing stays trapped inside a proprietary editor, and every artifact carries a verifiable checksum.',
      checkpointPrompt: 'Verify the checksum seal and export your Flash ZIP (or download this story summary).',
      codeLang: 'plain',
      codePeek: `Bundle: ${input.flashFileCount} files\nCRC32: ${input.checksumHex}\nMerkle64: ${qMetrics.merkle64}\nQuadbits: ${qMetrics.wordsHex.join(' ')}\nLoop: () -> Intent -> Qt<T> -> Lisp -> ASM -> 6NF -> ()`,
      targetTab: 'package',
      targetTabLabel: 'Open Flash ZIP',
      accentHex: '#6366F1',
      worldX: mkPos(6).x,
      worldY: mkPos(6).y,
      worldZ: mkPos(6).z,
      cameraPos: [mkPos(6).x + 2.6, mkPos(6).y + 4.0, 9.6],
      cameraTarget: [mkPos(6).x - 0.6, mkPos(6).y + 0.5, 0],
      metrics: [
        { label: 'Bundle', value: `${input.flashFileCount} files` },
        { label: 'CRC', value: input.checksumHex.slice(2, 8) },
        { label: 'Taut*', value: `${qMetrics.tautologyPct}%` },
      ],
      artifacts: sealTokens,
      populated: true,
    },
  ];

  return {
    appName: safeName,
    isEmptyApp,
    targetLabel: chip.label,
    profileLabel: profile.label,
    checksumHex: input.checksumHex,
    merkle64: qMetrics.merkle64,
    tMin: 0,
    tMax: 6,
    chapters,
  };
}

export function sampleNarrativeAtTime(
  timeline: Narrative3dtTimeline,
  rawT: number
): NarrativeSample {
  const clamped = Math.max(timeline.tMin, Math.min(timeline.tMax, rawT));
  const floorIndex = Math.min(timeline.chapters.length - 1, Math.floor(clamped));
  const ceilIndex = Math.min(timeline.chapters.length - 1, Math.ceil(clamped));
  const rawBlend = clamped - floorIndex;
  const blend = smoothstep(rawBlend);
  const activeIndex = Math.max(
    0,
    Math.min(timeline.chapters.length - 1, Math.round(clamped))
  );

  const a = timeline.chapters[floorIndex];
  const b = timeline.chapters[ceilIndex];

  const cameraPos = lerp3(a.cameraPos, b.cameraPos, blend);
  const cameraTarget = lerp3(a.cameraTarget, b.cameraTarget, blend);
  const pulseX = lerp(a.worldX, b.worldX, rawBlend);
  const pulseY = lerp(a.worldY, b.worldY, rawBlend);
  const pulseZ = lerp(a.worldZ, b.worldZ, rawBlend);

  const active = timeline.chapters[activeIndex];
  const progressPct = Math.round((clamped / timeline.tMax) * 100);
  const timeLabel = `t = ${clamped.toFixed(1)} · ${active.shortTitle}`;

  return {
    t: clamped,
    activeIndex,
    floorIndex,
    ceilIndex,
    blend,
    timeLabel,
    progressPct,
    cameraPos,
    cameraTarget,
    pulseX,
    pulseY,
    pulseZ,
  };
}

export function evaluateNarrativeCompletion(
  timeline: Narrative3dtTimeline,
  checkedIds: ReadonlyArray<string>
): { checkedCount: number; totalCount: number; percent: number } {
  const totalCount = timeline.chapters.length;
  const validIds = new Set(timeline.chapters.map((c) => c.id));
  const checkedCount = checkedIds.filter((id) => validIds.has(id)).length;
  return {
    checkedCount,
    totalCount,
    percent: totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0,
  };
}

export function exportNarrativeMarkdown(
  timeline: Narrative3dtTimeline,
  checkedIds: ReadonlyArray<string>,
  notes: Record<string, NarrativeNote>
): string {
  const doneSet = new Set(checkedIds);
  const lines: string[] = [
    `# 3D+t Narrative Build Log — ${timeline.appName}`,
    '',
    `- **Target:** ${timeline.targetLabel}`,
    `- **Display:** ${timeline.profileLabel}`,
    `- **CRC Seal:** \`${timeline.checksumHex}\``,
    `- **Quadbit Merkle64:** \`${timeline.merkle64}\``,
    '',
    'Journey across `()`: `() → Intent → Qt<T> → Lisp → ASM → 6NF → ()`',
    '',
  ];

  for (const ch of timeline.chapters) {
    const check = doneSet.has(ch.id) ? '[x]' : '[ ]';
    lines.push(`## ${check} t=${ch.t} · ${ch.title}`);
    lines.push(`> ${ch.headline}`);
    lines.push('');
    lines.push(ch.humanStory);
    lines.push('');
    lines.push(`- **Checkpoint:** ${ch.checkpointPrompt}`);
    lines.push(
      `- **Snapshot:** ${ch.metrics.map((m) => `${m.label}: ${m.value}`).join(' · ')}`
    );
    const note = notes[ch.id]?.text?.trim();
    if (note) {
      lines.push(`- **Author Note:** ${note}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function loadNarrativeNotes(): Record<string, NarrativeNote> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(NARRATIVE_NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, NarrativeNote>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveNarrativeNotes(notes: Record<string, NarrativeNote>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NARRATIVE_NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadNarrativeChecks(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NARRATIVE_CHECKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveNarrativeChecks(checks: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NARRATIVE_CHECKS_STORAGE_KEY, JSON.stringify(checks));
  } catch {
    // Ignore storage quota issues
  }
}
