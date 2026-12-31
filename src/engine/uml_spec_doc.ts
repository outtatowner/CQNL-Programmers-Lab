/**
 * UML -> Scheme Specification Document & Recursive Critique Engine
 *
 * Promotes UML->Scheme + User Stories (Datum / Factum / Qualia) into the
 * first-class Specification Document that grounds every downstream AI call:
 *
 *   () -> Idea -> UML Draft -> Recursive Critique/Ratify -> UI -> Logic -> 6NF -> Studio 5D
 *
 * Pure, zero-network module (works in Node tests and browser alike).
 */

import { CQNL_NATIVE_BINDINGS } from './cqnl_native';
import type { EpocPlanet } from './epoc_planet';
import { getEsp32Chip, getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import type { CompiledUmlScheme, UmlClassNode, UmlModel, UmlRelation, UmlStereotype } from './uml_to_scheme';
import {
  aggregateUmlUserStories,
  type AggregatedStoryAnnotations,
  type UmlUserStoryAnnotation,
} from './uml_user_stories';

export interface SpecRefinementRound {
  round: number;
  source: 'llm' | 'fallback' | 'student';
  model?: string;
  score: number;
  ratified: boolean;
  summary: string;
  addedInvariants: number;
  addedStories: number;
  addedStates: number;
  resolvedIssues: string[];
  openQuestions: string[];
  timestamp: string;
}

export interface SpecHardwarePresetSummary {
  chip: string;
  chipLabel: string;
  profile: string;
  profileLabel: string;
  screenSummary: string;
  epocEnabled: boolean;
  epocSummary: string;
}

export interface SpecBindingEntry {
  partId: string;
  label: string;
  hwKind: 'sensor' | 'actuator' | 'display';
  pins: string;
  role: string;
  datumSource: string;
}

export interface SpecificationDocument {
  id: string;
  version: number;
  title: string;
  ideaPrompt: string;
  executiveSummary: string;
  groundingAxiom: string;
  ratified: boolean;
  ratificationScore: number;
  ratificationThreshold: number;
  updatedAt: string;
  hardware: SpecHardwarePresetSummary;
  stories: AggregatedStoryAnnotations;
  classes: Array<{
    name: string;
    stereotype: string;
    core: 0 | 1;
    threadSlot: number;
    attributes: string[];
    operations: string[];
    invariants: string[];
  }>;
  relations: Array<{
    from: string;
    to: string;
    kind: string;
    label: string;
  }>;
  states: Array<{
    owner: string;
    from: string;
    event: string;
    guard: string;
    to: string;
    action: string;
  }>;
  bindings: SpecBindingEntry[];
  verification: {
    allContractsPass: boolean;
    contractCount: number;
    passedCount: number;
    vmOutput: string[];
    vmCycles: number;
    asmOps: number;
    boundaryChecks: string[];
    nonClaims: string[];
  };
  rounds: SpecRefinementRound[];
  markdown: string;
}

export interface SelectedBlockAiContext {
  coord: string;
  blockId: number;
  role: string;
  label: string;
  layer: string;
  linkedWidgetId?: string;
  linkedPartId?: string;
  linkedQtClass?: string;
  neighbors?: string[];
  summary?: string;
}

export const DEFAULT_SPEC_THRESHOLD = 80;

function sanitizeName(raw: string, fallback = 'AppSpec'): string {
  const words = raw
    .trim()
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return words.join('') || fallback;
}

function sanitizeIdent(raw: string, fallback = 'node'): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || fallback
  );
}

function uniqueStr(list: string[], max = 16): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function buildHardwareSummary(config: Esp32BoardConfig, epocPlanet?: EpocPlanet): SpecHardwarePresetSummary {
  const chipMeta = getEsp32Chip(config.chip);
  const profileMeta = getEsp32Profile(config.profile);
  const screenSummary = profileMeta.hasScreen
    ? `${profileMeta.width}×${profileMeta.height} ${profileMeta.shape}`
    : 'Headless / Serial';
  const enabledCount = epocPlanet ? epocPlanet.specialists.filter((s) => s.enabled).length : 0;
  return {
    chip: config.chip ?? 'esp32_s3',
    chipLabel: chipMeta.short,
    profile: config.profile,
    profileLabel: profileMeta.label,
    screenSummary,
    epocEnabled: enabledCount > 0,
    epocSummary: epocPlanet
      ? `${enabledCount}/${epocPlanet.specialists.length} EPOC 44:16:4 specialists active`
      : 'Single-lane () default (presets adjusted before generation)',
  };
}

function deriveSpecScore(
  model: UmlModel,
  compiled: CompiledUmlScheme,
  aggregated: AggregatedStoryAnnotations,
  priorIssuesCount: number
): number {
  let score = 0;
  if (model.classes.length >= 1) score += 18;
  if (model.classes.length >= 2) score += 10;
  if (model.classes.length >= 3) score += 6;
  if (model.relations.length >= 1) score += 10;
  const totalInvariants = model.classes.reduce((acc, c) => acc + c.invariants.length, 0);
  if (totalInvariants >= 1) score += 12;
  if (totalInvariants >= model.classes.length && model.classes.length > 0) score += 6;
  const totalStates = model.classes.reduce((acc, c) => acc + (c.states?.length ?? 0), 0);
  if (totalStates >= 1) score += 8;
  if (aggregated.storyCount >= 1) score += 10;
  if (aggregated.datum.length > 0 && aggregated.factum.length > 0) score += 6;
  if (aggregated.qualia.length > 0) score += 6;
  if (compiled.allContractsPass && !compiled.compileError && !compiled.vmError) score += 8;
  if (priorIssuesCount > 0) score -= Math.min(14, priorIssuesCount * 3);
  return Math.max(0, Math.min(100, score));
}

export function buildSpecificationDocument(
  model: UmlModel,
  compiled: CompiledUmlScheme,
  config: Esp32BoardConfig,
  opts?: {
    ideaPrompt?: string;
    epocPlanet?: EpocPlanet;
    rounds?: SpecRefinementRound[];
    ratifiedOverride?: boolean;
    version?: number;
    threshold?: number;
    previousId?: string;
  }
): SpecificationDocument {
  const threshold = opts?.threshold ?? DEFAULT_SPEC_THRESHOLD;
  const stories = aggregateUmlUserStories(model.userStories ?? []);
  const hardware = buildHardwareSummary(config, opts?.epocPlanet);
  const rounds = opts?.rounds ?? [];
  const lastRound = rounds[rounds.length - 1];
  const openCount = lastRound?.openQuestions.length ?? 0;

  const computedScore = deriveSpecScore(model, compiled, stories, openCount);
  const score =
    lastRound && typeof lastRound.score === 'number'
      ? Math.max(computedScore, lastRound.score)
      : computedScore;

  const ratified =
    opts?.ratifiedOverride !== undefined
      ? opts.ratifiedOverride
      : Boolean(lastRound?.ratified) || (score >= threshold && compiled.allContractsPass);

  const classById = new Map(model.classes.map((c) => [c.id, c.name]));
  const classes = model.classes.map((c) => ({
    name: c.name,
    stereotype: c.stereotype,
    core: c.core,
    threadSlot: c.threadSlot,
    attributes: c.attributes.map((a) => `${a.visibility}${a.name}: ${a.type} = ${a.initialValue}`),
    operations: c.operations.map(
      (o) =>
        `${o.visibility}${o.name}(${o.params}): ${o.returnType} => ${o.schemeExpr}` +
        (o.preCondition ? ` [pre: ${o.preCondition}]` : '')
    ),
    invariants: [...c.invariants],
  }));

  const relations = model.relations.map((r) => ({
    from: classById.get(r.fromId) ?? r.fromId,
    to: classById.get(r.toId) ?? r.toId,
    kind: r.kind,
    label: r.label,
  }));

  const states = model.classes.flatMap((c) =>
    (c.states ?? []).map((s) => ({
      owner: c.name,
      from: s.from,
      event: s.event,
      guard: s.guard,
      to: s.to,
      action: s.action,
    }))
  );

  const bindings: SpecBindingEntry[] = stories.suggestedPartIds
    .map((pid) => CQNL_NATIVE_BINDINGS.find((b) => b.partId === pid))
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .map((b) => ({
      partId: b.partId,
      label: b.defaultLabel,
      hwKind: b.hwKind === 'sensor' ? 'sensor' : b.hwKind === 'display' ? 'display' : 'actuator',
      pins: b.defaultPins.join(', ') || 'auto',
      role: `${b.qtClass} · ${b.hwInterface}`,
      datumSource:
        b.hwKind === 'sensor'
          ? stories.datum[0] || `Live ${b.defaultLabel} reading`
          : stories.factum[0] || `State/output mapped to ${b.defaultLabel}`,
    }));

  const passedCount = compiled.contracts.filter((c) => c.passed).length;
  const spec: SpecificationDocument = {
    id: opts?.previousId ?? `spec_${sanitizeIdent(model.name, 'app')}`,
    version: opts?.version ?? Math.max(1, rounds.length || 1),
    title: `${model.name} — Specification Document`,
    ideaPrompt: opts?.ideaPrompt?.trim() || model.description || model.name,
    executiveSummary:
      model.description.trim() ||
      `Contract-guided CQNL ESP32 application derived from "${model.name}" across ${model.classes.length} UML classes, ${stories.storyCount} user stories, and ${compiled.contracts.length} invariants.`,
    groundingAxiom: 'self := student · carrier (*) proposes only; student ratifies and seals.',
    ratified,
    ratificationScore: score,
    ratificationThreshold: threshold,
    updatedAt: new Date().toISOString(),
    hardware,
    stories,
    classes,
    relations,
    states,
    bindings,
    verification: {
      allContractsPass: compiled.allContractsPass,
      contractCount: compiled.contracts.length,
      passedCount,
      vmOutput: [...compiled.vmOutput],
      vmCycles: compiled.vmCycles,
      asmOps: compiled.asmOps,
      boundaryChecks: [
        'Gate A boundary byte strictly separates 1 -> ALLOW, 0 -> DENY, else DEFER.',
        'All malformed inputs fail closed with zero state/buffer mutation.',
        'Integer/Q16.16 arithmetic only in freestanding ESP32 VM logic (no heap/malloc/GC).',
      ],
      nonClaims: [
        'Host browser/WASM preview simulates ESP32 GPIO, ST7789, and Qt<T> widgets.',
        'No physical flash verification, native Qt 6 binary parity, or sky130 DRC claimed.',
      ],
    },
    rounds,
    markdown: '',
  };

  spec.markdown = renderSpecificationMarkdown(spec);
  return spec;
}

export function renderSpecificationMarkdown(spec: SpecificationDocument): string {
  const lines: string[] = [
    `# ${spec.title}`,
    ``,
    `- **Status**: ${spec.ratified ? 'RATIFIED' : 'DRAFT'} (score ${spec.ratificationScore}/${spec.ratificationThreshold})`,
    `- **Version**: v${spec.version}`,
    `- **Axiom**: ${spec.groundingAxiom}`,
    `- **Idea Prompt**: ${spec.ideaPrompt}`,
    ``,
    `## 1. Executive Summary`,
    spec.executiveSummary,
    ``,
    `## 2. Target Hardware & EPOC Preset`,
    `- **MCU**: ${spec.hardware.chipLabel} (\`${spec.hardware.chip}\`)`,
    `- **Display Profile**: ${spec.hardware.profileLabel} (${spec.hardware.screenSummary})`,
    `- **EPOC Runtime**: ${spec.hardware.epocSummary}`,
    ``,
    `## 3. Qualia → Datum / Factum Decomposition`,
    `- **User Stories**: ${spec.stories.storyCount} (${spec.stories.compoundedCount} compounded datum+factum clauses flagged)`,
    ``,
    `### Datum (Observable Inputs & Sensors)`,
    ...(spec.stories.datum.length > 0 ? spec.stories.datum.map((d) => `- ${d}`) : ['- (none extracted yet)']),
    ``,
    `### Factum (Committed Rules, Invariants & 6NF Facts)`,
    ...(spec.stories.factum.length > 0 ? spec.stories.factum.map((f) => `- ${f}`) : ['- (none extracted yet)']),
    ``,
    `### Qualia (Humanist Feel, Pacing & Visual/Haptic Character)`,
    ...(spec.stories.qualia.length > 0 ? spec.stories.qualia.map((q) => `- ${q}`) : ['- (none extracted yet)']),
  ];

  if (spec.stories.compounded.length > 0) {
    lines.push(
      ``,
      `### Compounded Clauses (Separated for Implementation)`,
      ...spec.stories.compounded.map(
        (c) => `- "${c.clause}" → datum: \`${c.datumHint}\` | factum: \`${c.factumHint}\``
      )
    );
  }

  lines.push(``, `## 4. Architecture & UML Model`);
  if (spec.classes.length === 0) {
    lines.push(`- (empty () model)`);
  } else {
    for (const c of spec.classes) {
      lines.push(`### ${c.name} <<${c.stereotype}>> (core ${c.core}, slot ${c.threadSlot})`);
      if (c.attributes.length > 0) lines.push(`- **Attributes**: ${c.attributes.join('; ')}`);
      if (c.operations.length > 0) lines.push(`- **Operations**: ${c.operations.join('; ')}`);
      if (c.invariants.length > 0) lines.push(`- **Invariants**: ${c.invariants.join(' ∧ ')}`);
      lines.push(``);
    }
  }

  if (spec.relations.length > 0) {
    lines.push(
      `### Relations`,
      ...spec.relations.map((r) => `- ${r.from} --(${r.kind}: ${r.label})--> ${r.to}`),
      ``
    );
  }

  if (spec.states.length > 0) {
    lines.push(
      `### State Transitions`,
      ...spec.states.map(
        (s) => `- **${s.owner}**: \`${s.from}\` --[${s.event} / ${s.guard}]--> \`${s.to}\` (${s.action})`
      ),
      ``
    );
  }

  lines.push(`## 5. Hardware & UI Binding Matrix`);
  if (spec.bindings.length === 0) {
    lines.push(`- Bindings will be assigned from Studio 5D palette or LLM UI stage.`);
  } else {
    lines.push(`| Part | Kind | Pins | Qt<T> / Bus | Grounding |`, `| --- | --- | --- | --- | --- |`);
    for (const b of spec.bindings) {
      lines.push(`| ${b.label} (\`${b.partId}\`) | ${b.hwKind} | ${b.pins} | ${b.role} | ${b.datumSource.slice(0, 48)} |`);
    }
  }

  lines.push(
    ``,
    `## 6. Verification & Non-Claims`,
    `- **Contracts**: ${spec.verification.passedCount}/${spec.verification.contractCount} passed (${spec.verification.allContractsPass ? 'PASS' : 'CHECK'})`,
    `- **VM Run**: ${spec.verification.asmOps} ASM ops · ${spec.verification.vmCycles} cycles · output=[${spec.verification.vmOutput.join(', ')}]`,
    ...spec.verification.boundaryChecks.map((b) => `- Boundary: ${b}`),
    ...spec.verification.nonClaims.map((n) => `- Non-claim: ${n}`)
  );

  if (spec.rounds.length > 0) {
    lines.push(``, `## 7. Recursive Refinement History`);
    for (const r of spec.rounds) {
      lines.push(
        `- **Round ${r.round}** (${r.source}${r.model ? `:${r.model}` : ''}) — score ${r.score} ${r.ratified ? '[RATIFIED]' : '[OPEN]'}: ${r.summary}`
      );
      if (r.resolvedIssues.length > 0) lines.push(`  - Resolved: ${r.resolvedIssues.join('; ')}`);
      if (r.openQuestions.length > 0) lines.push(`  - Open: ${r.openQuestions.join('; ')}`);
    }
  }

  return lines.join('\n');
}

/**
 * Compact grounding digest injected into every downstream AI prompt so TOOL,
 * Block modals, and staged generation stay faithful to the Specification Document.
 */
export function buildSpecGroundingDigest(spec: SpecificationDocument | null | undefined, maxChars = 1100): string {
  if (!spec) return '';
  const parts = [
    `SPEC: "${spec.title}" [${spec.ratified ? 'RATIFIED' : 'DRAFT'} ${spec.ratificationScore}%]`,
    `TARGET: ${spec.hardware.chipLabel} / ${spec.hardware.profileLabel} (${spec.hardware.screenSummary})`,
    spec.stories.datum.length > 0 ? `DATUM: ${spec.stories.datum.slice(0, 4).join('; ')}` : '',
    spec.stories.factum.length > 0 ? `FACTUM: ${spec.stories.factum.slice(0, 4).join('; ')}` : '',
    spec.stories.qualia.length > 0 ? `QUALIA: ${spec.stories.qualia.slice(0, 3).join('; ')}` : '',
    spec.classes.length > 0 ? `CLASSES: ${spec.classes.map((c) => `${c.name}(${c.stereotype})`).join(', ')}` : '',
    spec.bindings.length > 0 ? `PARTS: ${spec.bindings.map((b) => b.partId).join(', ')}` : '',
    spec.classes.some((c) => c.invariants.length > 0)
      ? `INVARIANTS: ${spec.classes.flatMap((c) => c.invariants).slice(0, 4).join(' ; ')}`
      : '',
  ].filter(Boolean);
  return parts.join('\n').slice(0, maxChars);
}

/**
 * Deterministic qualia-aware UML draft builder used when local Ollama is offline
 * or as a safe baseline before recursive LLM refinement.
 */
export function synthesizeUmlDraftFromIdea(
  idea: string,
  config: Esp32BoardConfig
): UmlModel {
  const cleaned = idea.trim() || 'Interactive ESP32 Sensor App';
  const appName = sanitizeName(cleaned, 'StudioApp');
  const lower = cleaned.toLowerCase();
  const profile = getEsp32Profile(config.profile);

  const isGame = /tic[\s-]?tac|game|pong|snake|quiz|dice|board/i.test(lower);
  const usesDial = /dial|pot|knob|rotary|slider|encoder/i.test(lower);
  const usesTemp = /temp|thermo|heat|ntc|climate|fan/i.test(lower);
  const usesLight = /light|lux|ldr|lamp|brightness|solar/i.test(lower);
  const usesDist = /dist|sonar|ultra|prox|range|radar/i.test(lower);
  const usesButton = /button|press|tap|click|switch|place|confirm/i.test(lower);
  const usesAudio = /beep|buzzer|alarm|chime|audio|sound|tone/i.test(lower);
  const usesRgb = /rgb|led|glow|beacon|lamp|pulse|color/i.test(lower);

  const inputLabel = usesDial
    ? 'DialInput'
    : usesTemp
      ? 'TempSensor'
      : usesLight
        ? 'LightSensor'
        : usesDist
          ? 'RangeSensor'
          : 'SensorInput';

  const inputAttr = usesDial
    ? { name: 'dialPos', type: 'uint16', init: '0' }
    : usesTemp
      ? { name: 'tempC', type: 'int16', init: '24' }
      : usesLight
        ? { name: 'luxPct', type: 'uint8', init: '50' }
        : usesDist
          ? { name: 'distCm', type: 'uint16', init: '40' }
          : { name: 'reading', type: 'int32', init: '12' };

  const thresholdVal = usesTemp ? '30' : usesLight ? '40' : usesDist ? '20' : isGame ? '8' : '50';

  const classes: UmlClassNode[] = [
    {
      id: 'cls_input',
      name: inputLabel,
      stereotype: 'boundary',
      core: 0,
      threadSlot: 0,
      x: 24,
      y: 30,
      attributes: [
        { visibility: '+', name: inputAttr.name, type: inputAttr.type, initialValue: inputAttr.init },
        { visibility: '+', name: 'triggered', type: 'uint8', initialValue: '0' },
      ],
      operations: [
        {
          visibility: '+',
          name: 'sample',
          params: '',
          returnType: 'int32',
          schemeExpr: `(+ ${inputAttr.name} 1)`,
          preCondition: `(>= ${inputAttr.name} 0)`,
        },
      ],
      invariants: [`(>= ${inputAttr.name} 0)`],
    },
    {
      id: 'cls_ctrl',
      name: `${appName}Ctrl`,
      stereotype: 'state-machine',
      core: 0,
      threadSlot: 1,
      x: 340,
      y: 26,
      attributes: [
        { visibility: '+', name: 'threshold', type: 'int32', initialValue: thresholdVal },
        { visibility: '+', name: 'score', type: 'int32', initialValue: '0' },
      ],
      operations: [
        {
          visibility: '+',
          name: 'step',
          params: '',
          returnType: 'int32',
          schemeExpr: `(+ score 1)`,
          preCondition: `(>= threshold 0)`,
        },
      ],
      invariants: [`(>= threshold 0)`, `(>= score 0)`],
      states: [
        {
          from: 'IDLE',
          event: usesDial ? 'onDialTurn' : usesButton ? 'onPress' : 'onSample',
          guard: `(>= ${inputAttr.name} 0)`,
          to: 'ACTIVE',
          action: '(emit 1)',
        },
        {
          from: 'ACTIVE',
          event: 'onConfirm',
          guard: `(>= ${inputAttr.name} threshold)`,
          to: 'COMMITTED',
          action: '(emit 2)',
        },
        {
          from: 'COMMITTED',
          event: 'onReset',
          guard: '1',
          to: 'IDLE',
          action: '(emit 0)',
        },
      ],
    },
    {
      id: 'cls_view',
      name: profile.hasScreen ? `${appName}UI` : 'TelemetryOut',
      stereotype: 'specialist',
      core: 1,
      threadSlot: 2,
      x: 650,
      y: 34,
      attributes: [
        { visibility: '+', name: 'frameSeq', type: 'uint32', initialValue: '1' },
        { visibility: '+', name: 'alertOn', type: 'uint8', initialValue: '0' },
      ],
      operations: [
        {
          visibility: '+',
          name: 'render',
          params: '',
          returnType: 'int32',
          schemeExpr: '(+ frameSeq 1)',
        },
      ],
      invariants: ['(>= frameSeq 1)'],
    },
  ];

  const relations: UmlRelation[] = [
    {
      id: 'rel_in_ctrl',
      fromId: 'cls_input',
      toId: 'cls_ctrl',
      kind: 'message',
      label: usesDial ? 'dialEvent' : 'sensorReading',
    },
    {
      id: 'rel_ctrl_view',
      fromId: 'cls_ctrl',
      toId: 'cls_view',
      kind: 'composition',
      label: 'stateFrame',
    },
  ];

  const hwParts: string[] = [];
  if (usesDial) hwParts.push('potentiometer');
  if (usesButton || isGame) hwParts.push('push button');
  if (usesTemp) hwParts.push('thermistor');
  if (usesLight) hwParts.push('photoresistor');
  if (usesDist) hwParts.push('ultrasonic sensor');
  if (usesRgb || !usesAudio) hwParts.push('RGB LED');
  if (usesAudio) hwParts.push('buzzer');

  const userStories: UmlUserStoryAnnotation[] = [
    {
      id: 'story_idea_1',
      actor: isGame ? 'player' : 'operator',
      targetClassId: 'cls_input',
      text: `As a ${isGame ? 'player' : 'operator'}, I want to interact with the ${hwParts.slice(0, 2).join(' and ') || 'controls'} to drive "${cleaned}" so input feels tactile and immediate.`,
    },
    {
      id: 'story_idea_2',
      actor: isGame ? 'player' : 'operator',
      targetClassId: 'cls_ctrl',
      text: `When ${inputAttr.name} passes ${thresholdVal}, commit the state transition and store the event atom in 6NF so the rule stays reliable and safe.`,
    },
    {
      id: 'story_idea_3',
      actor: 'user',
      targetClassId: 'cls_view',
      text: profile.hasScreen
        ? `Show a glanceable, calm ${profile.shape} status readout with subtle ${usesRgb ? 'RGB glow' : 'indicator'} feedback and zero lag.`
        : `Emit crisp serial telemetry and ${usesAudio ? 'subtle buzzer chime' : 'LED status'} on every committed transition.`,
    },
  ];

  return {
    id: `uml_${sanitizeIdent(appName, 'app')}`,
    preset: 'empty',
    name: appName,
    description: `Specification model synthesized from idea: "${cleaned}" (${profile.label}).`,
    classes,
    relations,
    userStories,
  };
}

const VALID_STEREOTYPES = new Set<UmlStereotype>([
  'specialist',
  'actor',
  'state-machine',
  'contract',
  'boundary',
  'entity',
]);

/**
 * Normalizes an LLM `uml_draft` JSON response safely onto a fallback UML model.
 */
export function applyLlmUmlDraft(raw: unknown, fallbackModel: UmlModel): UmlModel {
  const data = (raw ?? {}) as Record<string, unknown>;
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 40) : fallbackModel.name;
  const description =
    typeof data.description === 'string' && data.description.trim()
      ? data.description.trim().slice(0, 240)
      : fallbackModel.description;

  const rawClasses = Array.isArray(data.classes) ? data.classes : [];
  const parsedClasses: UmlClassNode[] = [];
  rawClasses.slice(0, 6).forEach((entry, idx) => {
    const c = (entry ?? {}) as Record<string, unknown>;
    const clsName = typeof c.name === 'string' && c.name.trim() ? sanitizeName(c.name, `Node${idx + 1}`) : '';
    if (!clsName) return;
    const stereoRaw = typeof c.stereotype === 'string' ? c.stereotype.toLowerCase() : 'specialist';
    const stereotype: UmlStereotype = VALID_STEREOTYPES.has(stereoRaw as UmlStereotype)
      ? (stereoRaw as UmlStereotype)
      : 'specialist';
    const attrs = Array.isArray(c.attributes)
      ? c.attributes.slice(0, 5).map((a, ai) => {
          const ao = (a ?? {}) as Record<string, unknown>;
          return {
            visibility: '+' as const,
            name: sanitizeIdent(typeof ao.name === 'string' ? ao.name : `val_${ai + 1}`, `val_${ai + 1}`),
            type: typeof ao.type === 'string' && ao.type.trim() ? ao.type.trim() : 'int32',
            initialValue:
              ao.initialValue !== undefined ? String(ao.initialValue).trim() || '0' : '0',
          };
        })
      : [];
    const ops = Array.isArray(c.operations)
      ? c.operations.slice(0, 4).map((o, oi) => {
          const oo = (o ?? {}) as Record<string, unknown>;
          const schemeExpr =
            typeof oo.schemeExpr === 'string' && oo.schemeExpr.trim().startsWith('(')
              ? oo.schemeExpr.trim()
              : '(emit 1)';
          return {
            visibility: '+' as const,
            name: sanitizeIdent(typeof oo.name === 'string' ? oo.name : `op_${oi + 1}`, `op_${oi + 1}`),
            params: typeof oo.params === 'string' ? oo.params : '',
            returnType: typeof oo.returnType === 'string' ? oo.returnType : 'int32',
            schemeExpr,
          };
        })
      : [];
    const invariants = Array.isArray(c.invariants)
      ? c.invariants.filter((i): i is string => typeof i === 'string' && i.trim().length > 0).slice(0, 4)
      : [];
    const states = Array.isArray(c.states)
      ? c.states.slice(0, 6).map((s) => {
          const so = (s ?? {}) as Record<string, unknown>;
          return {
            from: typeof so.from === 'string' ? so.from.trim() || 'IDLE' : 'IDLE',
            event: typeof so.event === 'string' ? so.event.trim() || 'onTick' : 'onTick',
            guard: typeof so.guard === 'string' ? so.guard.trim() || '1' : '1',
            to: typeof so.to === 'string' ? so.to.trim() || 'ACTIVE' : 'ACTIVE',
            action: typeof so.action === 'string' ? so.action.trim() || '(emit 1)' : '(emit 1)',
          };
        })
      : undefined;

    parsedClasses.push({
      id: `cls_llm_${idx + 1}`,
      name: clsName,
      stereotype,
      core: (idx % 2) as 0 | 1,
      threadSlot: (idx % 4) as 0 | 1 | 2 | 3,
      x: 24 + (idx % 3) * 310,
      y: 28 + Math.floor(idx / 3) * 210,
      attributes: attrs.length > 0 ? attrs : [{ visibility: '+', name: 'value', type: 'int32', initialValue: '1' }],
      operations: ops.length > 0 ? ops : [{ visibility: '+', name: 'tick', params: '', returnType: 'int32', schemeExpr: '(emit 1)' }],
      invariants: invariants.length > 0 ? invariants : ['(>= value 0)'],
      states,
    });
  });

  const classes = parsedClasses.length >= 2 ? parsedClasses : fallbackModel.classes;
  const idByName = new Map(classes.map((c) => [c.name.toLowerCase(), c.id]));

  const rawRels = Array.isArray(data.relations) ? data.relations : [];
  const parsedRels: UmlRelation[] = [];
  rawRels.slice(0, 8).forEach((r, idx) => {
    const ro = (r ?? {}) as Record<string, unknown>;
    const fromId = idByName.get(String(ro.from ?? '').trim().toLowerCase());
    const toId = idByName.get(String(ro.to ?? '').trim().toLowerCase());
    if (!fromId || !toId || fromId === toId) return;
    const kindRaw = String(ro.kind ?? 'message').toLowerCase();
    const kind =
      kindRaw === 'composition' ||
      kindRaw === 'inheritance' ||
      kindRaw === 'association' ||
      kindRaw === 'dependency'
        ? kindRaw
        : 'message';
    parsedRels.push({
      id: `rel_llm_${idx + 1}`,
      fromId,
      toId,
      kind,
      label: typeof ro.label === 'string' && ro.label.trim() ? ro.label.trim().slice(0, 28) : 'signal',
    });
  });

  const rawStories = Array.isArray(data.userStories) ? data.userStories : [];
  const parsedStories: UmlUserStoryAnnotation[] = rawStories
    .slice(0, 8)
    .map((s, idx) => {
      const so = (s ?? {}) as Record<string, unknown>;
      const text = typeof s === 'string' ? s.trim() : typeof so.text === 'string' ? so.text.trim() : '';
      if (!text) return null;
      const targetName = typeof so.targetClass === 'string' ? so.targetClass.trim().toLowerCase() : '';
      return {
        id: `story_llm_${idx + 1}`,
        actor: typeof so.actor === 'string' && so.actor.trim() ? so.actor.trim() : undefined,
        targetClassId: targetName ? idByName.get(targetName) : undefined,
        text,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  return {
    ...fallbackModel,
    name,
    description,
    classes,
    relations:
      parsedRels.length > 0
        ? parsedRels
        : classes.length >= 2
          ? [{ id: 'rel_llm_auto', fromId: classes[0].id, toId: classes[1].id, kind: 'message', label: 'flow' }]
          : fallbackModel.relations,
    userStories: parsedStories.length > 0 ? parsedStories : fallbackModel.userStories,
  };
}

/**
 * Deterministic critique & refinement pass (used when Ollama is offline, or
 * to guarantee forward progress between recursive rounds).
 */
export function deterministicCritiqueAndRefine(
  model: UmlModel,
  compiled: CompiledUmlScheme,
  round: number
): { model: UmlModel; roundLog: SpecRefinementRound } {
  const existingStories = [...(model.userStories ?? [])];
  const agg = aggregateUmlUserStories(existingStories);
  let addedInvariants = 0;
  let addedStories = 0;
  let addedStates = 0;
  const resolvedIssues: string[] = [];
  const openQuestions: string[] = [];

  const nextClasses = model.classes.map((cls) => {
    const invs = [...cls.invariants];
    const firstAttr = cls.attributes[0]?.name;
    if (invs.length === 0 && firstAttr) {
      invs.push(`(>= ${firstAttr} 0)`);
      addedInvariants += 1;
      resolvedIssues.push(`Added safety invariant (>= ${firstAttr} 0) on ${cls.name}`);
    }
    const nextStates = cls.states ? [...cls.states] : undefined;
    if (cls.stereotype === 'state-machine' && nextStates && !nextStates.some((s) => s.to === 'FAULT_SAFE')) {
      nextStates.push({
        from: 'ACTIVE',
        event: 'onInvalidFrame',
        guard: '1',
        to: 'FAULT_SAFE',
        action: '(emit 0)',
      });
      addedStates += 1;
      resolvedIssues.push(`Added fail-closed FAULT_SAFE transition on ${cls.name}`);
    }
    return { ...cls, invariants: invs, states: nextStates };
  });

  if (existingStories.length === 0) {
    existingStories.push({
      id: `story_refine_${round}_1`,
      actor: 'operator',
      text: `As an operator, I want ${model.name} to sample inputs safely, commit valid state to 6NF, and stay responsive and calm.`,
    });
    addedStories += 1;
    resolvedIssues.push('Added baseline Datum/Factum/Qualia user story');
  } else if (agg.compoundedCount > 0 && round === 1) {
    const first = agg.compounded[0];
    resolvedIssues.push(`Flagged compounded clause "${first.clause.slice(0, 38)}" into datum/factum`);
    openQuestions.push('Confirm fail-closed behavior when sensor frame is stale or out of range.');
  }

  if (nextClasses.length >= 2 && model.relations.length === 0) {
    openQuestions.push('Add explicit relation between input boundary and controller class.');
  }

  if (!compiled.allContractsPass) {
    openQuestions.push('Resolve failing Corriveau contract invariant before sealing.');
  }

  const nextModel: UmlModel = {
    ...model,
    classes: nextClasses,
    userStories: existingStories,
  };

  const nextAgg = aggregateUmlUserStories(existingStories);
  const score = deriveSpecScore(nextModel, compiled, nextAgg, openQuestions.length);
  const ratified = score >= DEFAULT_SPEC_THRESHOLD && (openQuestions.length === 0 || round >= 2);

  return {
    model: nextModel,
    roundLog: {
      round,
      source: 'fallback',
      score,
      ratified,
      summary: ratified
        ? `Spec ratified deterministically at round ${round} (score ${score}%).`
        : `Refined UML & contracts in round ${round} (+${addedInvariants} inv, +${addedStates} states, +${addedStories} stories).`,
      addedInvariants,
      addedStories,
      addedStates,
      resolvedIssues,
      openQuestions,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Merges an LLM `uml_critique` response safely onto the current UML model and
 * emits a structured refinement round entry.
 */
export function applyLlmUmlCritique(
  raw: unknown,
  model: UmlModel,
  compiled: CompiledUmlScheme,
  round: number,
  modelLabel?: string
): { model: UmlModel; roundLog: SpecRefinementRound } {
  const data = (raw ?? {}) as Record<string, unknown>;
  let addedInvariants = 0;
  let addedStories = 0;
  let addedStates = 0;

  const invAdds = Array.isArray(data.invariantsToAdd) ? data.invariantsToAdd : [];
  const nextClasses = model.classes.map((cls) => {
    const extraInvs = invAdds
      .filter((entry) => {
        const e = (entry ?? {}) as Record<string, unknown>;
        return String(e.className ?? '').trim().toLowerCase() === cls.name.toLowerCase();
      })
      .map((entry) => String((entry as Record<string, unknown>).invariant ?? '').trim())
      .filter((inv) => inv.startsWith('(') && !cls.invariants.includes(inv));
    addedInvariants += extraInvs.length;
    return extraInvs.length > 0 ? { ...cls, invariants: [...cls.invariants, ...extraInvs] } : cls;
  });

  const stateAdds = Array.isArray(data.statesToAdd) ? data.statesToAdd : [];
  const classesWithStates = nextClasses.map((cls) => {
    const matching = stateAdds
      .filter((entry) => {
        const e = (entry ?? {}) as Record<string, unknown>;
        return String(e.className ?? '').trim().toLowerCase() === cls.name.toLowerCase();
      })
      .map((entry) => {
        const e = entry as Record<string, unknown>;
        return {
          from: String(e.from ?? 'ACTIVE').trim() || 'ACTIVE',
          event: String(e.event ?? 'onFault').trim() || 'onFault',
          guard: String(e.guard ?? '1').trim() || '1',
          to: String(e.to ?? 'FAULT_SAFE').trim() || 'FAULT_SAFE',
          action: String(e.action ?? '(emit 0)').trim() || '(emit 0)',
        };
      });
    if (matching.length === 0) return cls;
    addedStates += matching.length;
    return { ...cls, states: [...(cls.states ?? []), ...matching] };
  });

  const existingStories = [...(model.userStories ?? [])];
  const storyAdds = Array.isArray(data.storiesToAdd) ? data.storiesToAdd : [];
  storyAdds.slice(0, 4).forEach((s, idx) => {
    const so = (s ?? {}) as Record<string, unknown>;
    const text = typeof s === 'string' ? s.trim() : typeof so.text === 'string' ? so.text.trim() : '';
    if (!text) return;
    if (existingStories.some((e) => e.text.toLowerCase() === text.toLowerCase())) return;
    existingStories.push({
      id: `story_crit_${round}_${idx + 1}`,
      actor: typeof so.actor === 'string' && so.actor.trim() ? so.actor.trim() : undefined,
      text,
    });
    addedStories += 1;
  });

  const resolvedIssues = uniqueStr(
    Array.isArray(data.resolvedIssues) ? data.resolvedIssues.map((x) => String(x)) : [],
    6
  );
  const openQuestions = uniqueStr(
    Array.isArray(data.openQuestions) ? data.openQuestions.map((x) => String(x)) : [],
    6
  );

  const nextModel: UmlModel = {
    ...model,
    classes: classesWithStates,
    userStories: existingStories,
  };

  const baseScore = deriveSpecScore(nextModel, compiled, aggregateUmlUserStories(existingStories), openQuestions.length);
  const llmScore = typeof data.score === 'number' && Number.isFinite(data.score) ? Math.round(data.score) : baseScore;
  const score = Math.max(0, Math.min(100, Math.max(baseScore, llmScore)));
  const ratified = Boolean(data.ratified) || (score >= DEFAULT_SPEC_THRESHOLD && openQuestions.length === 0);

  return {
    model: nextModel,
    roundLog: {
      round,
      source: 'llm',
      model: modelLabel,
      score,
      ratified,
      summary:
        typeof data.summary === 'string' && data.summary.trim()
          ? data.summary.trim()
          : `LLM critique round ${round}: score ${score}% (${ratified ? 'ratified' : 'needs refinement'}).`,
      addedInvariants,
      addedStories,
      addedStates,
      resolvedIssues,
      openQuestions,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Formats selected 5D block metadata into a clean context string for TOOL AI prompts.
 */
export function formatBlockContextPrompt(ctx: SelectedBlockAiContext | null | undefined): string {
  if (!ctx) return '';
  return [
    `SELECTED BLOCK: ${ctx.coord} ${ctx.label} (${ctx.role}, layer=${ctx.layer})`,
    ctx.linkedPartId ? `LINKED PART: ${ctx.linkedPartId}` : '',
    ctx.linkedWidgetId ? `LINKED WIDGET: ${ctx.linkedWidgetId}${ctx.linkedQtClass ? ` (${ctx.linkedQtClass})` : ''}` : '',
    ctx.neighbors && ctx.neighbors.length > 0 ? `NEIGHBORS: ${ctx.neighbors.join(', ')}` : '',
    ctx.summary ? `BLOCK NOTE: ${ctx.summary}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
}
