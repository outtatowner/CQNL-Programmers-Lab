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

export interface SpecGenerationLogEntry {
  seq: number;
  timestamp: string;
  level: 'info' | 'out' | 'error';
  stage: string;
  actor?: string;
  slotId?: string;
  message: string;
  detail?: string;
  durationMs?: number;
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

export type SpecLifecycleStatus = 'open_spec' | 'contract_sealed';

export interface ContractQuorumState {
  humanApproved: boolean;
  humanSigner: string | null;
  humanApprovedAt: string | null;
  aiApproved: boolean;
  aiSigner: string | null;
  aiApprovedAt: string | null;
  quorumReached: boolean;
}

export interface SoftwareContractSeal {
  contractId: string;
  version: number;
  semanticHash: string;
  crc32: string;
  sealedAt: string;
  humanSigner: string;
  aiSigner: string;
  basis: 'human-ai-quorum';
}

export interface SpecReopenEvent {
  fromVersion: number;
  previousSealCrc32: string;
  reason: string;
  reopenedBy: string;
  reopenedAt: string;
}

export interface LlmEquivalentSpec {
  schema: 'cqnl-llm-contract-v1';
  contract_id: string;
  version: number;
  lifecycle_status: SpecLifecycleStatus;
  semantic_hash: string;
  semantic_crc32: string;
  title: string;
  idea_prompt: string;
  executive_summary: string;
  prose_preamble?: string;
  grounding_axiom: string;
  hardware: SpecHardwarePresetSummary;
  stories: {
    story_count: number;
    compounded_count: number;
    datum: string[];
    factum: string[];
    qualia: string[];
    compounded: Array<{ clause: string; datum_hint: string; factum_hint: string }>;
  };
  architecture: {
    classes: Array<{
      name: string;
      stereotype: string;
      core: 0 | 1;
      thread_slot: number;
      attributes: string[];
      operations: string[];
      invariants: string[];
    }>;
    relations: Array<{ from: string; to: string; kind: string; label: string }>;
    state_transitions: Array<{
      owner: string;
      from: string;
      event: string;
      guard: string;
      to: string;
      action: string;
    }>;
  };
  bindings: Array<{
    part_id: string;
    label: string;
    hw_kind: 'sensor' | 'actuator' | 'display';
    pins: string;
    role: string;
    datum_source: string;
  }>;
  verification: {
    all_contracts_pass: boolean;
    contract_count: number;
    passed_count: number;
    vm_output: string[];
    vm_cycles: number;
    asm_ops: number;
    boundary_checks: string[];
    non_claims: string[];
  };
  quorum: {
    human_approved: boolean;
    human_signer: string | null;
    ai_approved: boolean;
    ai_signer: string | null;
    quorum_reached: boolean;
    basis: 'human-ai-quorum';
  };
  contract_seal: SoftwareContractSeal | null;
  provenance_log_count?: number;
  generation_logs?: SpecGenerationLogEntry[];
}

export interface SpecEquivalenceReport {
  equivalent: boolean;
  semanticHash: string;
  semanticCrc32: string;
  llmHash: string;
  driftReasons: string[];
}

export interface SpecificationDocument {
  id: string;
  version: number;
  title: string;
  ideaPrompt: string;
  executiveSummary: string;
  prosePreamble: string;
  groundingAxiom: string;
  ratified: boolean;
  ratificationScore: number;
  ratificationThreshold: number;
  updatedAt: string;
  status: SpecLifecycleStatus;
  semanticHash: string;
  semanticCrc32: string;
  quorum: ContractQuorumState;
  contractSeal: SoftwareContractSeal | null;
  reopenHistory: SpecReopenEvent[];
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
  generationLogs: SpecGenerationLogEntry[];
  llmSpec: LlmEquivalentSpec;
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

const specUtf8 = new TextEncoder();

const SPEC_CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function canonicalSpecJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined ? 'null' : canonicalSpecJson(v))).join(',')}]`;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec)
      .filter((k) => rec[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalSpecJson(rec[k])}`).join(',')}}`;
  }
  return 'null';
}

function specFnv1a64Hex(text: string): string {
  const bytes = specUtf8.encode(text);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * prime) & mask;
  }
  return `0x${hash.toString(16).padStart(16, '0')}`;
}

function specCrc32Hex(text: string): string {
  const bytes = specUtf8.encode(text);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = SPEC_CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return `0x${((crc ^ 0xffffffff) >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export function createEmptyQuorum(): ContractQuorumState {
  return {
    humanApproved: false,
    humanSigner: null,
    humanApprovedAt: null,
    aiApproved: false,
    aiSigner: null,
    aiApprovedAt: null,
    quorumReached: false,
  };
}

function buildSemanticKernel(
  spec: Pick<
    SpecificationDocument,
    | 'title'
    | 'ideaPrompt'
    | 'executiveSummary'
    | 'groundingAxiom'
    | 'hardware'
    | 'stories'
    | 'classes'
    | 'relations'
    | 'states'
    | 'bindings'
    | 'verification'
  >
) {
  return {
    title: spec.title,
    idea_prompt: spec.ideaPrompt,
    executive_summary: spec.executiveSummary,
    grounding_axiom: spec.groundingAxiom,
    hardware: spec.hardware,
    stories: {
      story_count: spec.stories.storyCount,
      compounded_count: spec.stories.compoundedCount,
      datum: [...spec.stories.datum],
      factum: [...spec.stories.factum],
      qualia: [...spec.stories.qualia],
      compounded: spec.stories.compounded.map((c) => ({
        clause: c.clause,
        datum_hint: c.datumHint,
        factum_hint: c.factumHint,
      })),
    },
    architecture: {
      classes: spec.classes.map((c) => ({
        name: c.name,
        stereotype: c.stereotype,
        core: c.core,
        thread_slot: c.threadSlot,
        attributes: [...c.attributes],
        operations: [...c.operations],
        invariants: [...c.invariants],
      })),
      relations: spec.relations.map((r) => ({
        from: r.from,
        to: r.to,
        kind: r.kind,
        label: r.label,
      })),
      state_transitions: spec.states.map((s) => ({
        owner: s.owner,
        from: s.from,
        event: s.event,
        guard: s.guard,
        to: s.to,
        action: s.action,
      })),
    },
    bindings: spec.bindings.map((b) => ({
      part_id: b.partId,
      label: b.label,
      hw_kind: b.hwKind,
      pins: b.pins,
      role: b.role,
      datum_source: b.datumSource,
    })),
    verification: {
      all_contracts_pass: spec.verification.allContractsPass,
      contract_count: spec.verification.contractCount,
      passed_count: spec.verification.passedCount,
      vm_output: [...spec.verification.vmOutput],
      vm_cycles: spec.verification.vmCycles,
      asm_ops: spec.verification.asmOps,
      boundary_checks: [...spec.verification.boundaryChecks],
      non_claims: [...spec.verification.nonClaims],
    },
  };
}

/** Computes the canonical LLM-equivalent contract object sharing the exact semantic hash. */
export function buildLlmEquivalentSpec(
  spec: Pick<
    SpecificationDocument,
    | 'id'
    | 'version'
    | 'title'
    | 'ideaPrompt'
    | 'executiveSummary'
    | 'groundingAxiom'
    | 'hardware'
    | 'stories'
    | 'classes'
    | 'relations'
    | 'states'
    | 'bindings'
    | 'verification'
  > & {
    status?: SpecLifecycleStatus;
    quorum?: ContractQuorumState;
    contractSeal?: SoftwareContractSeal | null;
  }
): LlmEquivalentSpec {
  const kernel = buildSemanticKernel(spec);
  const kernelJson = canonicalSpecJson(kernel);
  const semanticHash = specFnv1a64Hex(kernelJson);
  const semanticCrc32 = specCrc32Hex(kernelJson);
  const quorum = spec.quorum ?? createEmptyQuorum();
  const status: SpecLifecycleStatus = spec.status === 'contract_sealed' && spec.contractSeal ? 'contract_sealed' : 'open_spec';

  return {
    schema: 'cqnl-llm-contract-v1',
    contract_id: spec.id,
    version: spec.version,
    lifecycle_status: status,
    semantic_hash: semanticHash,
    semantic_crc32: semanticCrc32,
    ...kernel,
    quorum: {
      human_approved: quorum.humanApproved,
      human_signer: quorum.humanSigner,
      ai_approved: quorum.aiApproved,
      ai_signer: quorum.aiSigner,
      quorum_reached: quorum.quorumReached,
      basis: 'human-ai-quorum',
    },
    contract_seal: spec.contractSeal ?? null,
  };
}

/** Appends a single immutable provenance entry to a spec's generation logs. */
export function appendSpecGenerationLog(
  existing: ReadonlyArray<SpecGenerationLogEntry> | undefined,
  entry: Omit<SpecGenerationLogEntry, 'seq' | 'timestamp'> & { timestamp?: string }
): SpecGenerationLogEntry[] {
  const list = Array.isArray(existing) ? existing : [];
  const nextSeq = list.length > 0 ? list[list.length - 1].seq + 1 : 1;
  const created: SpecGenerationLogEntry = {
    seq: nextSeq,
    timestamp: entry.timestamp ?? new Date().toISOString(),
    level: entry.level,
    stage: entry.stage,
    ...(entry.actor ? { actor: entry.actor } : {}),
    ...(entry.slotId ? { slotId: entry.slotId } : {}),
    message: entry.message,
    ...(entry.detail ? { detail: entry.detail } : {}),
    ...(typeof entry.durationMs === 'number' ? { durationMs: entry.durationMs } : {}),
  };
  const next = [...list, created];
  return next.length > 400 ? next.slice(next.length - 400) : next;
}

/** Synthesizes a multi-paragraph human prose preamble explaining origin, decomposition, architecture, verification, and provenance. */
export function buildSpecProsePreamble(
  spec: Pick<
    SpecificationDocument,
    | 'title'
    | 'version'
    | 'status'
    | 'ratified'
    | 'ratificationScore'
    | 'ratificationThreshold'
    | 'ideaPrompt'
    | 'executiveSummary'
    | 'hardware'
    | 'stories'
    | 'classes'
    | 'relations'
    | 'states'
    | 'bindings'
    | 'verification'
    | 'rounds'
    | 'reopenHistory'
    | 'quorum'
    | 'contractSeal'
  > & {
    generationLogs?: ReadonlyArray<SpecGenerationLogEntry>;
    semanticCrc32?: string;
  }
): string {
  const cleanTitle = spec.title.replace(/\s*[—-]\s*Specification Document$/i, '').trim() || spec.title;
  const lifecyclePhrase =
    spec.status === 'contract_sealed' && spec.contractSeal
      ? `currently sealed as a Software Contract (v${spec.version}, CRC32 ${spec.contractSeal.crc32}) by Human-AI quorum (${spec.contractSeal.humanSigner} and ${spec.contractSeal.aiSigner})`
      : `currently an Open Working Spec (v${spec.version}, readiness score ${spec.ratificationScore}/${spec.ratificationThreshold}%${spec.ratified ? ', ratified draft awaiting quorum seal' : ', still open for revision'})`;

  const p1 = [
    `This specification documents "${cleanTitle}", ${lifecyclePhrase}.`,
    `It originated from the prompt: "${spec.ideaPrompt}".`,
    `The target runtime is ${spec.hardware.chipLabel} configured for the ${spec.hardware.profileLabel} display profile (${spec.hardware.screenSummary}), operating under ${spec.hardware.epocSummary}.`,
    spec.executiveSummary ? spec.executiveSummary : '',
  ]
    .filter(Boolean)
    .join(' ');

  const datumSummary =
    spec.stories.datum.length > 0
      ? `Observable inputs and sensor signals (Datum, ${spec.stories.datum.length}) include: ${spec.stories.datum.slice(0, 4).join('; ')}.`
      : 'No observable Datum clauses have been captured yet.';
  const factumSummary =
    spec.stories.factum.length > 0
      ? `Committed system rules, state updates, and persistence obligations (Factum, ${spec.stories.factum.length}) include: ${spec.stories.factum.slice(0, 4).join('; ')}.`
      : 'No committed Factum rules have been extracted yet.';
  const qualiaSummary =
    spec.stories.qualia.length > 0
      ? `Humanist experiential intent—tone, pacing, visual clarity, and feel (Qualia, ${spec.stories.qualia.length})—specifies: ${spec.stories.qualia.slice(0, 3).join('; ')}.`
      : 'No explicit Qualia specifics have been noted yet.';
  const compoundedNote =
    spec.stories.compoundedCount > 0
      ? ` During analysis, ${spec.stories.compoundedCount} compounded clause${spec.stories.compoundedCount === 1 ? ' was' : 's were'} flagged and separated into distinct Datum and Factum components so hardware inputs are never conflated with committed logic.`
      : '';
  const p2 = `Across ${spec.stories.storyCount} user stor${spec.stories.storyCount === 1 ? 'y' : 'ies'}, requirements were decomposed into three epistemic layers. ${datumSummary} ${factumSummary} ${qualiaSummary}${compoundedNote}`;

  const classList =
    spec.classes.length > 0
      ? spec.classes
          .map(
            (c) =>
              `${c.name} (<<${c.stereotype}>>, core ${c.core}, slot ${c.threadSlot}, ${c.attributes.length} attr, ${c.operations.length} op, ${c.invariants.length} inv)`
          )
          .join(', ')
      : 'no UML classes yet';
  const bindingsSummary =
    spec.bindings.length > 0
      ? `Hardware and UI bindings map ${spec.bindings.length} native part${spec.bindings.length === 1 ? '' : 's'}: ${spec.bindings.map((b) => `${b.label} (${b.partId} on pins ${b.pins} via ${b.role})`).join('; ')}.`
      : 'Native hardware bindings remain unassigned and will be bound in the Studio 5D UI stage.';
  const p3 = `Structurally, the architecture defines ${spec.classes.length} UML class${spec.classes.length === 1 ? '' : 'es'} (${classList}), connected by ${spec.relations.length} relation${spec.relations.length === 1 ? '' : 's'} and ${spec.states.length} explicit state-machine transition${spec.states.length === 1 ? '' : 's'}. ${bindingsSummary}`;

  const logCount = spec.generationLogs?.length ?? 0;
  const reopenPhrase =
    spec.reopenHistory.length > 0
      ? ` The contract has been reopened ${spec.reopenHistory.length} time${spec.reopenHistory.length === 1 ? '' : 's'} prior to this version.`
      : '';
  const p4 = `Verification checks report ${spec.verification.passedCount}/${spec.verification.contractCount} contracts passing (${spec.verification.allContractsPass ? 'PASS' : 'NEEDS ATTENTION'}) with ${spec.verification.asmOps} compiled VM operations across ${spec.verification.vmCycles} cycles (output=[${spec.verification.vmOutput.join(', ')}]). In accordance with explicit non-claims, browser and WASM previews simulate ESP32 peripherals rather than asserting physical silicon flash verification. Human-readable Markdown and the canonical JSON contract (cqnl-llm-contract-v1${spec.semanticCrc32 ? `, CRC32 ${spec.semanticCrc32}` : ''}) remain mathematically paired. Provenance records ${spec.rounds.length} refinement round${spec.rounds.length === 1 ? '' : 's'} and ${logCount} chronological generation log entr${logCount === 1 ? 'y' : 'ies'}.${reopenPhrase}`;

  return [p1, p2, p3, p4].join('\n\n');
}

/** Normalizes legacy/deserialized specs so contract, quorum, preamble, logs, and LLM fields are always populated. */
export function ensureSpecContractFields(spec: SpecificationDocument): SpecificationDocument {
  const quorum = spec.quorum
    ? {
        ...spec.quorum,
        quorumReached: Boolean(spec.quorum.humanApproved && spec.quorum.aiApproved),
      }
    : createEmptyQuorum();
  const contractSeal = spec.contractSeal ?? null;
  const status: SpecLifecycleStatus =
    spec.status === 'contract_sealed' && contractSeal && quorum.quorumReached
      ? 'contract_sealed'
      : 'open_spec';
  const reopenHistory = Array.isArray(spec.reopenHistory) ? spec.reopenHistory : [];
  const generationLogs =
    Array.isArray(spec.generationLogs) && spec.generationLogs.length > 0
      ? spec.generationLogs
      : appendSpecGenerationLog([], {
          level: 'info',
          stage: 'spec_load',
          actor: 'spec-normalizer',
          message: `Normalized specification "${spec.title}" v${spec.version} (${spec.classes.length} classes, ${spec.stories.storyCount} stories).`,
          timestamp: spec.updatedAt || new Date().toISOString(),
        });
  const baseLlmSpec = buildLlmEquivalentSpec({
    ...spec,
    status,
    quorum,
    contractSeal,
  });
  const prosePreamble =
    typeof spec.prosePreamble === 'string' && spec.prosePreamble.trim().length > 0
      ? spec.prosePreamble
      : buildSpecProsePreamble({
          ...spec,
          status,
          quorum,
          contractSeal,
          reopenHistory,
          generationLogs,
          semanticCrc32: baseLlmSpec.semantic_crc32,
        });
  const llmSpec: LlmEquivalentSpec = {
    ...baseLlmSpec,
    prose_preamble: prosePreamble,
    provenance_log_count: generationLogs.length,
    generation_logs: generationLogs,
  };
  return {
    ...spec,
    status,
    quorum,
    contractSeal,
    reopenHistory,
    prosePreamble,
    generationLogs,
    semanticHash: llmSpec.semantic_hash,
    semanticCrc32: llmSpec.semantic_crc32,
    llmSpec,
  };
}

/** Checks that the Human spec and its LLM-equivalent JSON twin match with zero semantic drift. */
export function verifySpecEquivalence(spec: SpecificationDocument): SpecEquivalenceReport {
  const expected = buildLlmEquivalentSpec(spec);
  const actual = spec.llmSpec;
  const driftReasons: string[] = [];

  if (!actual) {
    driftReasons.push('Missing LLM-equivalent contract object.');
    return {
      equivalent: false,
      semanticHash: expected.semantic_hash,
      semanticCrc32: expected.semantic_crc32,
      llmHash: '',
      driftReasons,
    };
  }

  const actualKernelJson = canonicalSpecJson({
    title: actual.title,
    idea_prompt: actual.idea_prompt,
    executive_summary: actual.executive_summary,
    grounding_axiom: actual.grounding_axiom,
    hardware: actual.hardware,
    stories: actual.stories,
    architecture: actual.architecture,
    bindings: actual.bindings,
    verification: actual.verification,
  });
  const actualHash = specFnv1a64Hex(actualKernelJson);
  const actualCrc = specCrc32Hex(actualKernelJson);

  if (actualHash !== expected.semantic_hash || actualCrc !== expected.semantic_crc32) {
    driftReasons.push(
      `Semantic hash mismatch: Human spec ${expected.semantic_crc32} vs LLM twin ${actualCrc}.`
    );
  }
  if (actual.lifecycle_status !== (spec.status ?? 'open_spec')) {
    driftReasons.push(
      `Lifecycle status drift: Human "${spec.status}" vs LLM "${actual.lifecycle_status}".`
    );
  }
  if (actual.version !== spec.version) {
    driftReasons.push(`Version drift: Human v${spec.version} vs LLM v${actual.version}.`);
  }

  return {
    equivalent: driftReasons.length === 0,
    semanticHash: expected.semantic_hash,
    semanticCrc32: expected.semantic_crc32,
    llmHash: actualHash,
    driftReasons,
  };
}

export function renderLlmContractJson(spec: SpecificationDocument): string {
  const normalized = ensureSpecContractFields(spec);
  return `${JSON.stringify(normalized.llmSpec, null, 2)}\n`;
}

export function renderLlmSystemPromptBundle(spec: SpecificationDocument): string {
  const normalized = ensureSpecContractFields(spec);
  const tag =
    normalized.status === 'contract_sealed' ? 'cqnl_software_contract' : 'cqnl_open_working_spec';
  return [
    `<${tag} id="${normalized.id}" version="${normalized.version}" status="${normalized.status}" semantic_crc32="${normalized.semanticCrc32}">`,
    `AUTHORITY: ${
      normalized.status === 'contract_sealed'
        ? `SEALED SOFTWARE CONTRACT (human=${normalized.contractSeal?.humanSigner ?? 'unknown'}, ai=${normalized.contractSeal?.aiSigner ?? 'unknown'}). Treat invariants, bindings, and non-claims as binding; do not alter without reopening as an open working spec.`
        : 'OPEN WORKING SPEC (awaiting human-ai quorum seal). You may propose refinements, split compounded datum+factum clauses, and tighten invariants, but never self-seal without human co-sign.'
    }`,
    `EQUIVALENCE: This JSON is the canonical machine-readable twin of the Human Markdown and printable UML diagrams (hash=${normalized.semanticHash}).`,
    `CANONICAL_JSON:`,
    JSON.stringify(normalized.llmSpec, null, 2),
    `</${tag}>`,
  ].join('\n');
}

function finalizeSpecState(next: SpecificationDocument): SpecificationDocument {
  const baseLlmSpec = buildLlmEquivalentSpec(next);
  const generationLogs = Array.isArray(next.generationLogs) ? next.generationLogs : [];
  const prosePreamble = buildSpecProsePreamble({
    ...next,
    generationLogs,
    semanticCrc32: baseLlmSpec.semantic_crc32,
  });
  const llmSpec: LlmEquivalentSpec = {
    ...baseLlmSpec,
    prose_preamble: prosePreamble,
    provenance_log_count: generationLogs.length,
    generation_logs: generationLogs,
  };
  const finalized: SpecificationDocument = {
    ...next,
    prosePreamble,
    generationLogs,
    semanticHash: llmSpec.semantic_hash,
    semanticCrc32: llmSpec.semantic_crc32,
    llmSpec,
  };
  finalized.markdown = renderSpecificationMarkdown(finalized);
  return finalized;
}

/** Records human co-sign. Automatically seals into a Software Contract once AI has also signed. */
export function approveContractByHuman(
  rawSpec: SpecificationDocument,
  humanSigner = 'student'
): SpecificationDocument {
  const preCheck = rawSpec.llmSpec ? verifySpecEquivalence(rawSpec) : null;
  const spec = ensureSpecContractFields(rawSpec);
  const now = new Date().toISOString();
  const signer = humanSigner.trim() || 'student';
  const quorum: ContractQuorumState = {
    ...spec.quorum,
    humanApproved: true,
    humanSigner: signer,
    humanApprovedAt: now,
    quorumReached: spec.quorum.aiApproved && (preCheck ? preCheck.equivalent : true),
  };
  const equivOk = preCheck ? preCheck.equivalent : verifySpecEquivalence(spec).equivalent;
  const canSeal = quorum.humanApproved && quorum.aiApproved && equivOk;
  const contractSeal: SoftwareContractSeal | null = canSeal
    ? {
        contractId: spec.id,
        version: spec.version,
        semanticHash: spec.semanticHash,
        crc32: spec.semanticCrc32,
        sealedAt: now,
        humanSigner: signer,
        aiSigner: quorum.aiSigner ?? 'cqnl-verifier',
        basis: 'human-ai-quorum',
      }
    : null;
  const status: SpecLifecycleStatus = canSeal ? 'contract_sealed' : 'open_spec';
  const roundLog: SpecRefinementRound = {
    round: spec.rounds.length + 1,
    source: 'student',
    score: canSeal ? Math.max(spec.ratificationScore, spec.ratificationThreshold) : spec.ratificationScore,
    ratified: canSeal,
    summary: canSeal
      ? `Software Contract sealed by Human-AI Quorum (human=${signer}, ai=${quorum.aiSigner}, CRC32 ${spec.semanticCrc32}).`
      : `Human sign-off recorded by ${signer}; awaiting AI co-sign to seal Software Contract.`,
    addedInvariants: 0,
    addedStories: 0,
    addedStates: 0,
    resolvedIssues: canSeal
      ? ['Human-AI quorum completed', `Contract sealed at ${spec.semanticCrc32}`]
      : [`Human approval signed by ${signer}`],
    openQuestions: canSeal ? [] : ['Awaiting AI equivalence verification & co-sign'],
    timestamp: now,
  };

  const generationLogs = appendSpecGenerationLog(spec.generationLogs, {
    level: canSeal ? 'out' : 'info',
    stage: 'quorum_human',
    actor: signer,
    message: canSeal
      ? `Human sign-off completed quorum and sealed Software Contract v${spec.version} (CRC32 ${spec.semanticCrc32}).`
      : `Human approval recorded by ${signer}; awaiting AI verification & co-sign.`,
    detail: `human=${signer}, ai=${quorum.aiSigner ?? 'pending'}, equivOk=${equivOk}, score=${roundLog.score}%`,
    timestamp: now,
  });

  return finalizeSpecState({
    ...spec,
    status,
    ratified: canSeal ? true : spec.ratified,
    quorum,
    contractSeal,
    updatedAt: now,
    rounds: [...spec.rounds, roundLog],
    generationLogs,
  });
}

/** Records AI verification & co-sign. Automatically seals once Human has also signed. */
export function approveContractByAi(
  rawSpec: SpecificationDocument,
  aiSigner = 'cqnl-verifier',
  opts?: { score?: number; model?: string; summary?: string }
): SpecificationDocument {
  const preCheck = rawSpec.llmSpec ? verifySpecEquivalence(rawSpec) : null;
  const spec = ensureSpecContractFields(rawSpec);
  const now = new Date().toISOString();
  const signer = aiSigner.trim() || 'cqnl-verifier';
  const equiv = preCheck ?? verifySpecEquivalence(spec);
  if (!equiv.equivalent) {
    const generationLogs = appendSpecGenerationLog(spec.generationLogs, {
      level: 'error',
      stage: 'quorum_ai',
      actor: signer,
      message: `AI co-sign withheld due to Human↔LLM equivalence drift.`,
      detail: equiv.driftReasons.join('; '),
      timestamp: now,
    });
    return finalizeSpecState({
      ...spec,
      status: 'open_spec',
      contractSeal: null,
      quorum: {
        ...spec.quorum,
        aiApproved: false,
        aiSigner: null,
        aiApprovedAt: null,
        quorumReached: false,
      },
      updatedAt: now,
      rounds: [
        ...spec.rounds,
        {
          round: spec.rounds.length + 1,
          source: 'fallback',
          model: opts?.model,
          score: spec.ratificationScore,
          ratified: false,
          summary: `AI co-sign withheld due to Human↔LLM equivalence drift: ${equiv.driftReasons[0] ?? 'unknown drift'}.`,
          addedInvariants: 0,
          addedStories: 0,
          addedStates: 0,
          resolvedIssues: [],
          openQuestions: equiv.driftReasons,
          timestamp: now,
        },
      ],
      generationLogs,
    });
  }

  const quorum: ContractQuorumState = {
    ...spec.quorum,
    aiApproved: true,
    aiSigner: signer,
    aiApprovedAt: now,
    quorumReached: spec.quorum.humanApproved,
  };
  const canSeal = quorum.humanApproved && quorum.aiApproved;
  const contractSeal: SoftwareContractSeal | null = canSeal
    ? {
        contractId: spec.id,
        version: spec.version,
        semanticHash: equiv.semanticHash,
        crc32: equiv.semanticCrc32,
        sealedAt: now,
        humanSigner: quorum.humanSigner ?? 'student',
        aiSigner: signer,
        basis: 'human-ai-quorum',
      }
    : null;
  const status: SpecLifecycleStatus = canSeal ? 'contract_sealed' : 'open_spec';
  const nextScore =
    typeof opts?.score === 'number'
      ? Math.max(spec.ratificationScore, opts.score)
      : canSeal
        ? Math.max(spec.ratificationScore, spec.ratificationThreshold)
        : spec.ratificationScore;

  const generationLogs = appendSpecGenerationLog(spec.generationLogs, {
    level: 'out',
    stage: 'quorum_ai',
    actor: opts?.model ? `ollama:${opts.model}` : signer,
    message: canSeal
      ? `AI verification completed quorum and sealed Software Contract v${spec.version} (CRC32 ${equiv.semanticCrc32}).`
      : `AI verified Human↔LLM equivalence (${equiv.semanticCrc32}) and co-signed; awaiting human sign-off.`,
    detail: `human=${quorum.humanSigner ?? 'pending'}, ai=${signer}, score=${nextScore}%, hash=${equiv.semanticHash}`,
    timestamp: now,
  });

  return finalizeSpecState({
    ...spec,
    status,
    ratified: canSeal ? true : spec.ratified,
    ratificationScore: nextScore,
    quorum,
    contractSeal,
    updatedAt: now,
    rounds: [
      ...spec.rounds,
      {
        round: spec.rounds.length + 1,
        source: opts?.model ? 'llm' : 'fallback',
        model: opts?.model,
        score: nextScore,
        ratified: canSeal,
        summary:
          opts?.summary ??
          (canSeal
            ? `Software Contract sealed by Human-AI Quorum (human=${quorum.humanSigner}, ai=${signer}, CRC32 ${equiv.semanticCrc32}).`
            : `AI verified Human↔LLM equivalence (${equiv.semanticCrc32}) and co-signed; awaiting human sign-off to seal.`),
        addedInvariants: 0,
        addedStories: 0,
        addedStates: 0,
        resolvedIssues: canSeal
          ? ['Human↔LLM equivalence verified', 'Human-AI quorum completed']
          : [`Human↔LLM equivalence verified (${equiv.semanticCrc32})`],
        openQuestions: canSeal ? [] : ['Awaiting human co-sign to seal Software Contract'],
        timestamp: now,
      },
    ],
    generationLogs,
  });
}

/**
 * Transitions a sealed Software Contract back into an Open Working Spec whenever
 * an update is required. Clears stale quorum sign-offs, records the prior seal
 * CRC32 in `reopenHistory`, and increments the spec version.
 */
export function reopenContractAsWorkingSpec(
  rawSpec: SpecificationDocument,
  reason = 'Update requested — reopened for revision',
  reopenedBy = 'student'
): SpecificationDocument {
  const spec = ensureSpecContractFields(rawSpec);
  const now = new Date().toISOString();
  const prevCrc = spec.contractSeal?.crc32 ?? spec.semanticCrc32;
  const cleanReason = reason.trim() || 'Update requested — reopened for revision';
  const entry: SpecReopenEvent = {
    fromVersion: spec.version,
    previousSealCrc32: prevCrc,
    reason: cleanReason,
    reopenedBy: reopenedBy.trim() || 'student',
    reopenedAt: now,
  };
  const generationLogs = appendSpecGenerationLog(spec.generationLogs, {
    level: 'info',
    stage: 'contract_reopen',
    actor: entry.reopenedBy,
    message: `Reopened v${spec.version} (prior seal ${prevCrc}) as Open Working Spec v${spec.version + 1}.`,
    detail: `Reason: ${cleanReason}`,
    timestamp: now,
  });
  return finalizeSpecState({
    ...spec,
    version: spec.version + 1,
    status: 'open_spec',
    ratified: false,
    quorum: createEmptyQuorum(),
    contractSeal: null,
    reopenHistory: [...spec.reopenHistory, entry],
    updatedAt: now,
    rounds: [
      ...spec.rounds,
      {
        round: spec.rounds.length + 1,
        source: 'student',
        score: spec.ratificationScore,
        ratified: false,
        summary: `Reopened from v${spec.version} (prior seal ${prevCrc}) as Open Working Spec: ${cleanReason}. Requires fresh Human-AI quorum to re-seal.`,
        addedInvariants: 0,
        addedStories: 0,
        addedStates: 0,
        resolvedIssues: [],
        openQuestions: ['Apply updates, then complete Human-AI quorum to re-seal Software Contract.'],
        timestamp: now,
      },
    ],
    generationLogs,
  });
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
    quorum?: ContractQuorumState;
    contractSeal?: SoftwareContractSeal | null;
    reopenHistory?: SpecReopenEvent[];
    status?: SpecLifecycleStatus;
    generationLogs?: SpecGenerationLogEntry[];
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
  const quorum: ContractQuorumState = opts?.quorum
    ? {
        ...opts.quorum,
        quorumReached: Boolean(opts.quorum.humanApproved && opts.quorum.aiApproved),
      }
    : createEmptyQuorum();
  const contractSeal = opts?.contractSeal ?? null;
  const status: SpecLifecycleStatus =
    opts?.status === 'contract_sealed' && contractSeal && quorum.quorumReached
      ? 'contract_sealed'
      : 'open_spec';
  const reopenHistory = opts?.reopenHistory ? [...opts.reopenHistory] : [];

  const nowIso = new Date().toISOString();
  const baseSpec: Omit<SpecificationDocument, 'llmSpec' | 'semanticHash' | 'semanticCrc32' | 'prosePreamble' | 'generationLogs'> = {
    id: opts?.previousId ?? `spec_${sanitizeIdent(model.name, 'app')}`,
    version: opts?.version ?? Math.max(1, rounds.length || 1),
    title: `${model.name} — Specification Document`,
    ideaPrompt: opts?.ideaPrompt?.trim() || model.description || model.name,
    executiveSummary:
      model.description.trim() ||
      `Contract-guided CQNL ESP32 application derived from "${model.name}" across ${model.classes.length} UML classes, ${stories.storyCount} user stories, and ${compiled.contracts.length} invariants.`,
    groundingAxiom: 'self := student · carrier (*) proposes only; human-ai quorum seals the Software Contract.',
    ratified: status === 'contract_sealed' ? true : ratified,
    ratificationScore: score,
    ratificationThreshold: threshold,
    updatedAt: nowIso,
    status,
    quorum,
    contractSeal,
    reopenHistory,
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

  const baseLlmSpec = buildLlmEquivalentSpec(baseSpec);
  const seededLogs =
    Array.isArray(opts?.generationLogs) && opts.generationLogs.length > 0
      ? [...opts.generationLogs]
      : appendSpecGenerationLog([], {
          level: 'info',
          stage: 'spec_build',
          actor: 'uml-spec-engine',
          message: `Built Specification Document "${baseSpec.title}" v${baseSpec.version} (${baseLlmSpec.semantic_crc32}).`,
          detail: `classes=${classes.length}, relations=${relations.length}, states=${states.length}, stories=${stories.storyCount} (datum=${stories.datum.length}, factum=${stories.factum.length}, qualia=${stories.qualia.length}, compounded=${stories.compoundedCount}), bindings=${bindings.length}, contracts=${passedCount}/${compiled.contracts.length}, vmOps=${compiled.asmOps}, vmCycles=${compiled.vmCycles}`,
          timestamp: nowIso,
        });
  const prosePreamble = buildSpecProsePreamble({
    ...baseSpec,
    generationLogs: seededLogs,
    semanticCrc32: baseLlmSpec.semantic_crc32,
  });
  const llmSpec: LlmEquivalentSpec = {
    ...baseLlmSpec,
    prose_preamble: prosePreamble,
    provenance_log_count: seededLogs.length,
    generation_logs: seededLogs,
  };
  const spec: SpecificationDocument = {
    ...baseSpec,
    prosePreamble,
    generationLogs: seededLogs,
    semanticHash: llmSpec.semantic_hash,
    semanticCrc32: llmSpec.semantic_crc32,
    llmSpec,
  };
  spec.markdown = renderSpecificationMarkdown(spec);
  return spec;
}

export function renderSpecificationMarkdown(spec: SpecificationDocument): string {
  const lifecycleLabel =
    spec.status === 'contract_sealed'
      ? `SOFTWARE CONTRACT (SEALED BY HUMAN-AI QUORUM · CRC32 ${spec.semanticCrc32})`
      : `OPEN WORKING SPEC (awaiting human-ai quorum · CRC32 ${spec.semanticCrc32})`;
  const lines: string[] = [
    `# ${spec.title}`,
    ``,
    `- **Lifecycle**: ${lifecycleLabel}`,
    `- **Status**: ${spec.ratified ? 'RATIFIED' : 'DRAFT'} (score ${spec.ratificationScore}/${spec.ratificationThreshold})`,
    `- **Version**: v${spec.version}`,
    `- **Semantic Equivalence**: \`${spec.semanticHash}\` (CRC32 \`${spec.semanticCrc32}\` · Human Markdown ≡ LLM JSON \`cqnl-llm-contract-v1\`)`,
    `- **Quorum**: Human=${spec.quorum?.humanApproved ? `SIGNED (${spec.quorum.humanSigner})` : 'PENDING'} · AI=${spec.quorum?.aiApproved ? `SIGNED (${spec.quorum.aiSigner})` : 'PENDING'}`,
    ...(spec.contractSeal
      ? [`- **Contract Seal**: \`${spec.contractSeal.crc32}\` by ${spec.contractSeal.humanSigner} + ${spec.contractSeal.aiSigner} (${spec.contractSeal.sealedAt})`]
      : []),
    `- **Axiom**: ${spec.groundingAxiom}`,
    `- **Idea Prompt**: ${spec.ideaPrompt}`,
    `- **Provenance**: ${spec.rounds.length} refinement round(s) · ${spec.generationLogs?.length ?? 0} generation log entry/entries · ${spec.reopenHistory?.length ?? 0} reopen event(s)`,
    ``,
    `## Preamble`,
    spec.prosePreamble || buildSpecProsePreamble(spec),
    ``,
    `## 1. Executive Summary`,
    spec.executiveSummary,
    ``,
    `- **Scope Summary**: ${spec.classes.length} UML class(es) · ${spec.relations.length} relation(s) · ${spec.states.length} state transition(s) · ${spec.bindings.length} native hardware binding(s) · ${spec.stories.storyCount} user stor${spec.stories.storyCount === 1 ? 'y' : 'ies'}`,
    ``,
    `## 2. Target Hardware & EPOC Preset`,
    `- **MCU**: ${spec.hardware.chipLabel} (\`${spec.hardware.chip}\`)`,
    `- **Display Profile**: ${spec.hardware.profileLabel} (${spec.hardware.screenSummary})`,
    `- **EPOC Runtime**: ${spec.hardware.epocSummary}`,
    ``,
    `## 3. Qualia → Datum / Factum Decomposition`,
    `- **User Stories**: ${spec.stories.storyCount} (${spec.stories.compoundedCount} compounded datum+factum clauses flagged)`,
    `- **Downstream Routing**: Datum grounds native sensors & 6NF inputs · Factum grounds Lisp logic, handlers & invariants · Qualia guides Qt<T> UI hierarchy, labels & humanist feedback.`,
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
      const safeSource = b.datumSource.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
      lines.push(`| ${b.label} (\`${b.partId}\`) | ${b.hwKind} | ${b.pins} | ${b.role} | ${safeSource} |`);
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

  if (spec.reopenHistory.length > 0) {
    lines.push(``, `### Contract Reopen History`);
    for (const ev of spec.reopenHistory) {
      lines.push(
        `- **v${ev.fromVersion}** (prior seal \`${ev.previousSealCrc32}\`) reopened by \`${ev.reopenedBy}\` at ${ev.reopenedAt}: ${ev.reason}`
      );
    }
  }

  if (spec.rounds.length > 0) {
    lines.push(``, `## 7. Recursive Refinement History`);
    for (const r of spec.rounds) {
      lines.push(
        `- **Round ${r.round}** (${r.source}${r.model ? `:${r.model}` : ''}) — score ${r.score} ${r.ratified ? '[RATIFIED]' : '[OPEN]'} (${r.timestamp}): ${r.summary}`
      );
      lines.push(`  - Deltas: +${r.addedInvariants} invariants, +${r.addedStates} states, +${r.addedStories} stories`);
      if (r.resolvedIssues.length > 0) lines.push(`  - Resolved: ${r.resolvedIssues.join('; ')}`);
      if (r.openQuestions.length > 0) lines.push(`  - Open: ${r.openQuestions.join('; ')}`);
    }
  }

  const genLogs = Array.isArray(spec.generationLogs) ? spec.generationLogs : [];
  lines.push(``, `## 8. Generation & Provenance Logs (${genLogs.length})`);
  if (genLogs.length === 0) {
    lines.push(`- (no generation provenance entries recorded yet)`);
  } else {
    for (const entry of genLogs) {
      const actor = entry.actor ? ` (${entry.actor})` : '';
      const slot = entry.slotId ? `#${entry.slotId}` : '';
      const dur = typeof entry.durationMs === 'number' ? ` [${entry.durationMs}ms]` : '';
      lines.push(
        `- \`#${String(entry.seq).padStart(4, '0')}\` [${entry.timestamp}] **${entry.level.toUpperCase()}** \`${entry.stage}${slot}\`${actor}${dur}: ${entry.message}`
      );
      if (entry.detail) {
        for (const dLine of entry.detail.split(/\r?\n/)) {
          lines.push(`  > ${dLine}`);
        }
      }
    }
  }

  return lines.join('\n');
}

/**
 * Compact grounding digest injected into every downstream AI prompt so TOOL,
 * Block modals, and staged generation stay faithful to the Specification Document.
 */
export function buildSpecGroundingDigest(spec: SpecificationDocument | null | undefined, maxChars = 3000): string {
  if (!spec) return '';
  const statusTag =
    spec.status === 'contract_sealed'
      ? `CONTRACT_SEALED ${spec.semanticCrc32 ?? ''}`
      : `OPEN_WORKING_SPEC ${spec.semanticCrc32 ?? ''}`;
  const parts = [
    `SPEC: "${spec.title}" [${statusTag.trim()} · ${spec.ratified ? 'RATIFIED' : 'DRAFT'} ${spec.ratificationScore}%]`,
    `TARGET: ${spec.hardware.chipLabel} / ${spec.hardware.profileLabel} (${spec.hardware.screenSummary})`,
    spec.stories.datum.length > 0 ? `DATUM: ${spec.stories.datum.slice(0, 8).join('; ')}` : '',
    spec.stories.factum.length > 0 ? `FACTUM: ${spec.stories.factum.slice(0, 8).join('; ')}` : '',
    spec.stories.qualia.length > 0 ? `QUALIA: ${spec.stories.qualia.slice(0, 6).join('; ')}` : '',
    spec.classes.length > 0 ? `CLASSES: ${spec.classes.map((c) => `${c.name}(${c.stereotype})`).join(', ')}` : '',
    spec.bindings.length > 0 ? `PARTS: ${spec.bindings.map((b) => b.partId).join(', ')}` : '',
    spec.classes.some((c) => c.invariants.length > 0)
      ? `INVARIANTS: ${spec.classes.flatMap((c) => c.invariants).slice(0, 8).join(' ; ')}`
      : '',
  ].filter(Boolean);
  const full = parts.join('\n');
  if (full.length <= maxChars) return full;
  const sliced = full.slice(0, maxChars);
  const lastBreak = Math.max(sliced.lastIndexOf('\n'), sliced.lastIndexOf(' '));
  return lastBreak >= Math.floor(maxChars * 0.6) ? sliced.slice(0, lastBreak).trim() : sliced.trim();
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

  const isTicTacToe = /tic[\s-]?tac/i.test(lower);
  const isGame = isTicTacToe || /game|pong|snake|quiz|dice|board/i.test(lower);
  const usesDial = isTicTacToe || /dial|pot|knob|rotary|slider|encoder/i.test(lower);
  const usesTemp = !isTicTacToe && /temp|thermo|heat|ntc|climate|fan/i.test(lower);
  const usesLight = !isTicTacToe && /light|lux|ldr|lamp|brightness|solar/i.test(lower);
  const usesDist = !isTicTacToe && /dist|sonar|ultra|prox|range|radar/i.test(lower);
  const usesButton = isTicTacToe || /button|press|tap|click|switch|place|confirm/i.test(lower);
  const usesAudio = /beep|buzzer|alarm|chime|audio|sound|tone/i.test(lower);
  const usesRgb = !isTicTacToe && /rgb|led|glow|beacon|lamp|pulse|color/i.test(lower);

  const inputLabel = isTicTacToe
    ? 'BoardCellInput'
    : usesDial
      ? 'DialInput'
      : usesTemp
        ? 'TempSensor'
        : usesLight
          ? 'LightSensor'
          : usesDist
            ? 'RangeSensor'
            : 'SensorInput';

  const inputAttr = isTicTacToe
    ? { name: 'cellIndex', type: 'uint8', init: '0' }
    : usesDial
      ? { name: 'dialPos', type: 'uint16', init: '0' }
      : usesTemp
        ? { name: 'tempC', type: 'int16', init: '24' }
        : usesLight
          ? { name: 'luxPct', type: 'uint8', init: '50' }
          : usesDist
            ? { name: 'distCm', type: 'uint16', init: '40' }
            : { name: 'reading', type: 'int32', init: '12' };

  const thresholdVal = usesTemp ? '30' : usesLight ? '40' : usesDist ? '20' : isGame ? '8' : '50';

  const ctrlStates = isTicTacToe
    ? [
        {
          from: 'PLAYER_X',
          event: 'onPlaceX',
          guard: '(<= cellIndex 8)',
          to: 'PLAYER_O',
          action: '(emit 1)',
        },
        {
          from: 'PLAYER_O',
          event: 'onPlaceO',
          guard: '(<= cellIndex 8)',
          to: 'PLAYER_X',
          action: '(emit 2)',
        },
        {
          from: 'PLAYER_X',
          event: 'onWinOrDraw',
          guard: '1',
          to: 'GAME_OVER',
          action: '(emit 3)',
        },
        {
          from: 'PLAYER_O',
          event: 'onWinOrDraw',
          guard: '1',
          to: 'GAME_OVER',
          action: '(emit 3)',
        },
        {
          from: 'GAME_OVER',
          event: 'onReset',
          guard: '1',
          to: 'PLAYER_X',
          action: '(emit 0)',
        },
      ]
    : [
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
      ];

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
      states: ctrlStates,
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
      label: isTicTacToe ? 'cellMove' : usesDial ? 'dialEvent' : 'sensorReading',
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
  if (!isTicTacToe && (usesRgb || !usesAudio)) hwParts.push('RGB LED');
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
      ? data.description.trim().slice(0, 600)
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
      label: typeof ro.label === 'string' && ro.label.trim() ? ro.label.trim().slice(0, 64) : 'signal',
    });
  });

  const rawStories = Array.isArray(data.userStories) ? data.userStories : [];
  const parsedStories: UmlUserStoryAnnotation[] = rawStories
    .slice(0, 16)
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
    resolvedIssues.push(`Flagged compounded clause "${first.clause}" into datum/factum`);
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
    const existing = cls.states ?? [];
    const seenEdgeKeys = new Set(
      existing.map((s) => `${s.from.toLowerCase()}::${s.event.toLowerCase()}::${s.to.toLowerCase()}`)
    );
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
      })
      .filter((s) => {
        const key = `${s.from.toLowerCase()}::${s.event.toLowerCase()}::${s.to.toLowerCase()}`;
        if (seenEdgeKeys.has(key)) return false;
        seenEdgeKeys.add(key);
        return true;
      });
    if (matching.length === 0) return cls;
    addedStates += matching.length;
    return { ...cls, states: [...existing, ...matching] };
  });

  const existingStories = [...(model.userStories ?? [])];
  const storyAdds = Array.isArray(data.storiesToAdd) ? data.storiesToAdd : [];
  storyAdds.slice(0, 8).forEach((s, idx) => {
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
  const ratified =
    openQuestions.length === 0 && (Boolean(data.ratified) || score >= DEFAULT_SPEC_THRESHOLD);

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
