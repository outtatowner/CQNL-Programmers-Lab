/**
 * LLM Interposer & Generation Quorum Engine.
 *
 * Every generative / LLM-facing action in CQNL-Programmers-Lab passes through
 * this capability-aware interposer:
 *   1. Resolves the exact attached StudioTeam & specialist member slot by capability.
 *   2. Probes whether a live local LLM (Ollama) is currently present.
 *   3. When an LLM IS present, requires Human-AI Quorum (`quorum_interposer` member)
 *      before generation proceeds — presenting the progress modal with Approve /
 *      Retry / Cancel controls if the vote is contested, risky, or `strict_confirm`.
 *   4. When no LLM is present, records an explicit `offline_bypass` so deterministic
 *      host synthesis proceeds cleanly without blocking offline work.
 *   5. Streams progress, thinking logs, web-search traces, and tuning records to
 *      the global `PipelineProgressModal` host (`LlmInterposerHost.tsx`).
 */

import type { CqnlAiMode } from './cqnl_llm_spec';
import {
  requestMc5dAiAssist,
  requestMc5dAiStream,
  type AiStreamEvent,
  type Mc5dAiContext,
} from './mc5d_ai_client';
import {
  DEFAULT_ACTION_TEAM_MAP,
  DEFAULT_STAGE_STEPS,
  clampStageStep,
  fetchOllamaHealth,
  getStudioTeamById,
  loadOllamaConfig,
  normalizeActionTeamMap,
  normalizeStudioTeams,
  type ActionTeamButtonKey,
  type ActionTeamMap,
  type ConfigurableStageKey,
  type OllamaStudioConfig,
  type PipelineStepSlot,
  type QuorumPolicy,
  type StudioTeam,
  type StudioTeamId,
} from './ollama_config';
import type { PipelineStageStatus } from './recursive_pipeline';
import {
  upsertStepTuningRecord,
  type StepTuningRecord,
  type StepWebSearchTrace,
} from './step_tuning_log';
import {
  compileConstitutionPromptBlock,
  loadPlanetConstitution,
  type PlanetConstitution,
} from './planet_constitution';
import {
  buildMemberDatasetPrompt,
  getDefaultDomainsForStage,
  type TeamKnowledgeDomainId,
} from './team_member_datasets';

export interface CapabilityMeta {
  id: CqnlAiMode;
  label: string;
  shortLabel: string;
  roleTitle: string;
  defaultTeamId: StudioTeamId;
  preferredStage: ConfigurableStageKey;
  scopeDescription: string;
  actionButtonKey?: ActionTeamButtonKey;
}

export const LLM_CAPABILITY_ORDER: ReadonlyArray<CqnlAiMode> = [
  'quorum_interposer',
  'spec_review',
  'uml_draft',
  'uml_critique',
  'explain',
  'ux_pre_layout',
  'ui_synthesize',
  'idea',
  'ux_post_tidy',
  'multimedia_architect',
  'visual_verify',
  'handler',
  'lisp_loop',
  'logic_synthesize',
  '6nf',
  'data_synthesize',
  'edge_compute_architect',
];

export const CAPABILITY_META: Record<CqnlAiMode, CapabilityMeta> = {
  quorum_interposer: {
    id: 'quorum_interposer',
    label: 'Quorum Interposer Gate',
    shortLabel: 'Quorum',
    roleTitle: 'Quorum Interposer Specialist',
    defaultTeamId: 'research',
    preferredStage: 'uml_critique',
    scopeDescription: 'Verify Human-AI generation quorum, invariants, pin safety, and scope before any LLM step proceeds',
  },
  spec_review: {
    id: 'spec_review',
    label: 'Spec Review & CQNL Rewrite',
    shortLabel: 'Spec Review',
    roleTitle: 'Spec Query Rewriter',
    defaultTeamId: 'research',
    preferredStage: 'uml_critique',
    scopeDescription: 'Review SpecificationDocument invariants and rewrite human queries into grounded CQNL directives',
  },
  uml_draft: {
    id: 'uml_draft',
    label: 'UML Spec Draft',
    shortLabel: 'UML Draft',
    roleTitle: 'UML Architect',
    defaultTeamId: 'research',
    preferredStage: 'uml_draft',
    scopeDescription: 'Classes, state machines, invariants, and separated datum/factum/qualia user stories',
  },
  uml_critique: {
    id: 'uml_critique',
    label: 'Spec Critique & Ratify',
    shortLabel: 'Critique',
    roleTitle: 'Spec Critic & Ratifier',
    defaultTeamId: 'research',
    preferredStage: 'uml_critique',
    scopeDescription: 'Stress-test invariants, fail-closed states, open questions, and ratification readiness',
  },
  explain: {
    id: 'explain',
    label: 'Explain in 5D Story',
    shortLabel: 'Explain',
    roleTitle: '5D Story Explainer',
    defaultTeamId: 'research',
    preferredStage: 'uml_draft',
    scopeDescription: 'Step-by-step walked 3D visual story with sensor integration, timing notes, and UML storage',
  },
  ux_pre_layout: {
    id: 'ux_pre_layout',
    label: 'UX Pre-Layout Plan',
    shortLabel: 'UX Pre',
    roleTitle: 'UX Pre-Layout Designer',
    defaultTeamId: 'ux',
    preferredStage: 'ux_pre_layout',
    scopeDescription: 'Screen zones, safe-circle bezel margins, touch targets, and ordered Qt<T> element plan',
  },
  ui_synthesize: {
    id: 'ui_synthesize',
    label: 'UI & Sensors Synthesis',
    shortLabel: 'UI & Sensors',
    roleTitle: 'Qt<T> & Sensors Specialist',
    defaultTeamId: 'ux',
    preferredStage: 'ui_synthesize',
    scopeDescription: 'Zero-moc Qt<T> widgets, non-overlapping geometry, and native hardware partIds',
  },
  idea: {
    id: 'idea',
    label: 'Build / Full App Idea',
    shortLabel: 'Build',
    roleTitle: 'UI / UX / Sensors Builder',
    defaultTeamId: 'ux',
    preferredStage: 'ui_synthesize',
    scopeDescription: 'Full app bundle (Qt<T> UI, handlers, CQNL Lisp loop, 6NF atoms, or story enrichment)',
    actionButtonKey: 'idea',
  },
  ux_post_tidy: {
    id: 'ux_post_tidy',
    label: 'UX Post-Tidy Audit',
    shortLabel: 'UX Tidy',
    roleTitle: 'UX Post-Tidy Auditor',
    defaultTeamId: 'ux',
    preferredStage: 'ux_post_tidy',
    scopeDescription: 'Post-logic reflow, clipping fixes, label brevity, accent hierarchy, and dead-control checks',
  },
  multimedia_architect: {
    id: 'multimedia_architect',
    label: 'Multimedia Architect (P4)',
    shortLabel: 'Media P4',
    roleTitle: 'Multimedia & Framebuffer Architect',
    defaultTeamId: 'ux',
    preferredStage: 'multimedia_architect',
    scopeDescription: 'ESP32-P4 MIPI-DSI/CSI, ISP, PPA 2D-DMA double-buffered /dev/fb1, H.264/JPEG codecs, and PSRAM plan',
  },
  visual_verify: {
    id: 'visual_verify',
    label: 'Visual Verify (/dev/fb)',
    shortLabel: 'Visual',
    roleTitle: 'Framebuffer Visual Verifier',
    defaultTeamId: 'ux',
    preferredStage: 'visual_verify',
    scopeDescription: 'Inspect /dev/fb1 snapshot for overlaps, clipping, contrast, and round-bezel safety',
  },
  handler: {
    id: 'handler',
    label: 'Reactive Handler',
    shortLabel: 'Handler',
    roleTitle: 'Logic & Handlers Specialist',
    defaultTeamId: 'dev_test',
    preferredStage: 'logic_synthesize',
    scopeDescription: 'Reactive event handlers (onClick/onChange/onTick/onBoot/onDbCommit) and FSM transitions',
    actionButtonKey: 'handler',
  },
  lisp_loop: {
    id: 'lisp_loop',
    label: 'Lisp Logic Loop',
    shortLabel: 'Lisp',
    roleTitle: 'Core Logic & Control Specialist',
    defaultTeamId: 'dev_test',
    preferredStage: 'logic_synthesize',
    scopeDescription: 'Pure-integer / Q16.16 CQNL Lisp loop, control registers, and fail-closed outputs',
    actionButtonKey: 'lisp_loop',
  },
  logic_synthesize: {
    id: 'logic_synthesize',
    label: 'Lisp & FSM Synthesis',
    shortLabel: 'Logic Synth',
    roleTitle: 'Lisp & Handlers Synthesizer',
    defaultTeamId: 'dev_test',
    preferredStage: 'logic_synthesize',
    scopeDescription: 'Synthesize synchronized CQNL Lisp loop and reactive event handlers grounded in the Spec',
  },
  '6nf': {
    id: '6nf',
    label: '6NF Atomic Tuples',
    shortLabel: '6NF',
    roleTitle: '6NF & Virgin Boot Specialist',
    defaultTeamId: 'dev_test',
    preferredStage: 'data_synthesize',
    scopeDescription: 'Irreducible 6NF tuples and explicit virgin boot state setup defaults',
    actionButtonKey: '6nf',
  },
  data_synthesize: {
    id: 'data_synthesize',
    label: '6NF Data Synthesis',
    shortLabel: 'Data Synth',
    roleTitle: '6NF Datastore Engineer',
    defaultTeamId: 'dev_test',
    preferredStage: 'data_synthesize',
    scopeDescription: 'Persist normalized atomic 6NF schema grounded in spec entities and boot location',
  },
  edge_compute_architect: {
    id: 'edge_compute_architect',
    label: 'Edge Compute & EPOC (P4)',
    shortLabel: 'Edge P4',
    roleTitle: 'Edge-Compute & EPOC Architect',
    defaultTeamId: 'dev_test',
    preferredStage: 'edge_compute_architect',
    scopeDescription: 'HP0/HP1/LP0 core split, 8-slot EPOC 44:16:4 bus, PIE SIMD, and ESP32-C6 SDIO companion link',
  },
};

export interface ResolvedCapabilityMember {
  capability: CqnlAiMode;
  meta: CapabilityMeta;
  team: StudioTeam;
  memberSlot?: PipelineStepSlot;
  memberLabel: string;
  effectiveModel: string;
  notes?: string;
  iterations: number;
  knowledgeDomains: TeamKnowledgeDomainId[];
  enableWebSearch: boolean;
  enableThinking: boolean;
  datasetPrompt: string;
}

/**
 * Resolves the exact StudioTeam and specialist member slot attached to a capability.
 */
export function resolveTeamMemberForCapability(
  capability: CqnlAiMode,
  opts?: {
    teams?: ReadonlyArray<StudioTeam>;
    actionTeamMap?: Partial<ActionTeamMap>;
    capabilityTeamMap?: Partial<Record<CqnlAiMode, StudioTeamId>>;
    fallbackModel?: string;
  }
): ResolvedCapabilityMember {
  const cfg = typeof window !== 'undefined' && !opts?.teams ? loadOllamaConfig() : null;
  const teams = normalizeStudioTeams(opts?.teams ?? cfg?.teams);
  const actionMap = normalizeActionTeamMap(opts?.actionTeamMap ?? cfg?.actionTeamMap ?? DEFAULT_ACTION_TEAM_MAP);
  const capMap = opts?.capabilityTeamMap ?? cfg?.capabilityTeamMap ?? {};
  const meta = CAPABILITY_META[capability];

  // 1. Explicit per-capability override -> 2. Action button team map -> 3. Default team
  let teamId: StudioTeamId =
    capMap[capability] ??
    (meta.actionButtonKey ? actionMap[meta.actionButtonKey] : undefined) ??
    meta.defaultTeamId;

  // Validate teamId
  if (teamId !== 'research' && teamId !== 'ux' && teamId !== 'dev_test') {
    teamId = meta.defaultTeamId;
  }

  const team = getStudioTeamById(teams, teamId);
  const enabledInTeam = team.steps.filter((s) => s.enabled !== false);
  const allEnabled = teams.flatMap((t) => t.steps.filter((s) => s.enabled !== false));

  // Pick the most exact matching member slot:
  // (a) matching capability in attached team
  // (b) matching capability in any team (if user moved teams around)
  // (c) matching preferredStage in attached team
  // (d) first enabled slot in attached team
  const memberSlot =
    enabledInTeam.find((s) => s.capability === capability) ??
    enabledInTeam.find((s) => s.stage === meta.preferredStage) ??
    allEnabled.find((s) => s.capability === capability) ??
    enabledInTeam[0];

  const memberLabel = memberSlot?.label?.trim() || meta.roleTitle;
  const effectiveModel =
    memberSlot?.model?.trim() || opts?.fallbackModel?.trim() || cfg?.model?.trim() || 'local-ollama';
  const notes = memberSlot?.notes?.trim() || undefined;
  const iterations = clampStageStep(memberSlot?.iterations, 1);
  const compiled = buildMemberDatasetPrompt({
    stage: memberSlot?.capability ?? capability,
    label: memberLabel,
    knowledgeDomains: memberSlot?.knowledgeDomains ?? getDefaultDomainsForStage(capability),
    customDataset: memberSlot?.customDataset,
    notes,
    enableWebSearch: memberSlot?.enableWebSearch,
    enableThinking: memberSlot?.enableThinking ?? true,
  });

  return {
    capability,
    meta,
    team,
    memberSlot,
    memberLabel,
    effectiveModel,
    notes,
    iterations,
    knowledgeDomains: compiled.domains,
    enableWebSearch: compiled.webSearchEnabled,
    enableThinking: compiled.thinkingEnabled,
    datasetPrompt: compiled.text,
  };
}

export interface LlmPresenceInfo {
  present: boolean;
  provider: string;
  model: string;
  baseUrl: string;
  checkedAt: number;
  models?: string[];
  error?: string;
}

let cachedPresence: LlmPresenceInfo | null = null;
const PRESENCE_CACHE_MS = 4000;

export function clearLlmPresenceCache(): void {
  cachedPresence = null;
}

export async function checkLlmPresence(opts?: {
  baseUrl?: string;
  forceRefresh?: boolean;
}): Promise<LlmPresenceInfo> {
  const cfg = typeof window !== 'undefined' ? loadOllamaConfig() : null;
  const baseUrl = opts?.baseUrl ?? cfg?.baseUrl ?? 'http://127.0.0.1:11434';
  if (
    !opts?.forceRefresh &&
    cachedPresence &&
    cachedPresence.baseUrl === baseUrl &&
    Date.now() - cachedPresence.checkedAt < PRESENCE_CACHE_MS
  ) {
    return cachedPresence;
  }
  try {
    const health = await fetchOllamaHealth(baseUrl);
    const info: LlmPresenceInfo = {
      present: Boolean(health.ok && health.aiConfigured),
      provider: health.provider || 'ollama',
      model: health.model || cfg?.model || 'local-ollama',
      baseUrl: health.base || baseUrl,
      checkedAt: Date.now(),
      models: health.models?.map((m) => m.name),
    };
    cachedPresence = info;
    return info;
  } catch (err) {
    const info: LlmPresenceInfo = {
      present: false,
      provider: 'ollama',
      model: cfg?.model || 'offline',
      baseUrl,
      checkedAt: Date.now(),
      error: err instanceof Error ? err.message : String(err),
    };
    cachedPresence = info;
    return info;
  }
}

export type QuorumGateStatus =
  | 'checking'
  | 'offline_bypass'
  | 'voting'
  | 'quorum_reached'
  | 'awaiting_human'
  | 'human_override'
  | 'denied'
  | 'cancelled';

export interface QuorumInterposerState {
  status: QuorumGateStatus;
  capability: CqnlAiMode;
  capabilityLabel: string;
  teamName: string;
  teamShortName: string;
  memberLabel: string;
  interposerTeamName: string;
  interposerMemberLabel: string;
  model: string;
  llmPresent: boolean;
  policy: QuorumPolicy;
  humanApproved: boolean;
  aiApproved: boolean;
  confidence?: number;
  rationale: string;
  constraints: string[];
  risks: string[];
  rewrittenPrompt?: string;
  decidedAt?: string;
}

export interface QuorumTicket {
  proceedAllowed: boolean;
  llmPresent: boolean;
  quorumState: QuorumInterposerState;
  attachedMember: ResolvedCapabilityMember;
  interposerMember: ResolvedCapabilityMember;
  effectivePrompt: string;
  thinking?: string;
  webSearches?: StepWebSearchTrace[];
}

export function parseQuorumInterposerPayload(
  raw: unknown,
  capability: CqnlAiMode,
  fallbackPrompt: string
): {
  approved: boolean;
  confidence: number;
  rationale: string;
  constraints: string[];
  risks: string[];
  rewrittenPrompt: string;
} {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const confidenceRaw = typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
    ? Math.max(0, Math.min(100, Math.round(obj.confidence)))
    : 80;
  const risks = Array.isArray(obj.risks)
    ? obj.risks.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((s) => s.trim()).slice(0, 6)
    : [];
  const constraints = Array.isArray(obj.constraints)
    ? obj.constraints.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((s) => s.trim()).slice(0, 8)
    : [];
  const approvedFlag = typeof obj.approved === 'boolean' ? obj.approved : confidenceRaw >= 60 && risks.length === 0;
  const rationale =
    typeof obj.rationale === 'string' && obj.rationale.trim()
      ? obj.rationale.trim().slice(0, 320)
      : approvedFlag
        ? `Quorum co-signed for ${CAPABILITY_META[capability].label} (${confidenceRaw}% confidence).`
        : `Quorum paused for human review (${confidenceRaw}% confidence, ${risks.length} risk${risks.length === 1 ? '' : 's'}).`;
  const rewrittenPrompt =
    typeof obj.rewrittenPrompt === 'string' && obj.rewrittenPrompt.trim()
      ? obj.rewrittenPrompt.trim().slice(0, 1400)
      : fallbackPrompt;
  return {
    approved: approvedFlag,
    confidence: confidenceRaw,
    rationale,
    constraints,
    risks,
    rewrittenPrompt,
  };
}

export interface QuorumEvaluationOptions {
  capability: CqnlAiMode;
  prompt: string;
  appName?: string;
  context?: Mc5dAiContext;
  policy?: QuorumPolicy;
  constitutionOverride?: PlanetConstitution;
  presenceOverride?: LlmPresenceInfo;
  configOverride?: Partial<OllamaStudioConfig>;
  signal?: AbortSignal;
  streamThinking?: boolean;
  onStreamEvent?: (evt: AiStreamEvent) => void;
  /** Optional unit-test seam replacing the live LLM call. */
  interposerCallOverride?: (args: {
    prompt: string;
    context: Mc5dAiContext;
    member: ResolvedCapabilityMember;
  }) => Promise<{ data: unknown; model?: string; thinking?: string; webSearches?: StepWebSearchTrace[] }>;
}

/**
 * Evaluates generation quorum via the attached `quorum_interposer` team member.
 * - Offline (no LLM present): returns `offline_bypass` with `proceedAllowed: true`.
 * - Live LLM present: invokes the Quorum Interposer specialist and enforces quorum
 *   (`humanApproved && aiApproved`, pausing on `strict_confirm` or contested votes).
 */
export async function evaluateGenerationQuorum(
  opts: QuorumEvaluationOptions
): Promise<QuorumTicket> {
  const cfg = typeof window !== 'undefined' ? loadOllamaConfig() : null;
  const constitution = opts.constitutionOverride ?? loadPlanetConstitution(opts.appName || 'ebbe_planet');
  const policy: QuorumPolicy =
    opts.policy ?? opts.configOverride?.quorumPolicy ?? constitution.quorumMode ?? cfg?.quorumPolicy ?? 'auto_when_llm_present';
  const minConfidence = constitution.minConfidence ?? 60;
  const constitutionBlock = compileConstitutionPromptBlock(constitution);
  const constitutionLaws: string[] = [
    `Constitution: ${constitution.planetName} (${constitution.sealHex.slice(0, 8)})`,
    ...(constitution.enforceWorkspaceIsolation ? ['44B isolated ebbe_specialists workspaces'] : []),
    ...(constitution.enforceClosedCqnlT ? ['Closed CqnlPrimitiveT typemap'] : []),
    ...(constitution.enforceQ16Sanctuary ? ['Q16.16 BAN3 sanctuary |x|<=0x7000'] : []),
    ...(constitution.enforceOrganelleSeal ? ['Final () organelle seal (STAS/BOND/THAL/HALT)'] : []),
  ];

  const attachedMember = resolveTeamMemberForCapability(opts.capability, {
    teams: opts.configOverride?.teams ?? cfg?.teams,
    actionTeamMap: opts.configOverride?.actionTeamMap ?? cfg?.actionTeamMap,
    capabilityTeamMap: opts.configOverride?.capabilityTeamMap ?? cfg?.capabilityTeamMap,
    fallbackModel: opts.configOverride?.model ?? cfg?.model,
  });
  const interposerMember = resolveTeamMemberForCapability('quorum_interposer', {
    teams: opts.configOverride?.teams ?? cfg?.teams,
    actionTeamMap: opts.configOverride?.actionTeamMap ?? cfg?.actionTeamMap,
    capabilityTeamMap: opts.configOverride?.capabilityTeamMap ?? cfg?.capabilityTeamMap,
    fallbackModel: opts.configOverride?.model ?? cfg?.model,
  });

  const presence = opts.presenceOverride ?? (await checkLlmPresence({ baseUrl: opts.configOverride?.baseUrl ?? cfg?.baseUrl }));

  if (!presence.present) {
    return {
      proceedAllowed: true,
      llmPresent: false,
      attachedMember,
      interposerMember,
      effectivePrompt: opts.prompt,
      quorumState: {
        status: 'offline_bypass',
        capability: opts.capability,
        capabilityLabel: attachedMember.meta.label,
        teamName: attachedMember.team.name,
        teamShortName: attachedMember.team.shortName,
        memberLabel: attachedMember.memberLabel,
        interposerTeamName: interposerMember.team.name,
        interposerMemberLabel: interposerMember.memberLabel,
        model: 'offline-deterministic',
        llmPresent: false,
        policy,
        humanApproved: true,
        aiApproved: false,
        rationale: `No local LLM detected — ${constitution.planetName} (${constitution.articles.length} articles) proceeds with deterministic host synthesis.`,
        constraints: constitutionLaws,
        risks: [],
        decidedAt: new Date().toISOString(),
      },
    };
  }

  const existingDigest = typeof opts.context?.specDigest === 'string' && opts.context.specDigest.trim()
    ? `${opts.context.specDigest}\n\n${constitutionBlock}`
    : constitutionBlock;

  const interposerCtx: Mc5dAiContext = {
    ...(opts.context ?? {}),
    appName: opts.appName ?? opts.context?.appName ?? constitution.planetName,
    specDigest: existingDigest,
    targetSpecialist: opts.capability,
    targetScope: `${attachedMember.team.name} · ${attachedMember.memberLabel} (ebbe_planet=${constitution.planetName})`,
    stepNotes: interposerMember.notes,
  };

  try {
    let rawResp: {
      data: unknown;
      model?: string;
      thinking?: string;
      webSearches?: StepWebSearchTrace[];
    };
    if (opts.interposerCallOverride) {
      rawResp = await opts.interposerCallOverride({
        prompt: opts.prompt,
        context: interposerCtx,
        member: interposerMember,
      });
    } else if (opts.streamThinking !== false) {
      rawResp = await requestMc5dAiStream('quorum_interposer', opts.prompt, interposerCtx, {
        signal: opts.signal,
        modelOverride: interposerMember.effectiveModel,
        enableThinking: interposerMember.enableThinking && (cfg?.enableThinkingStream !== false),
        enableWebSearch: interposerMember.enableWebSearch,
        memberDatasetBlock: interposerMember.datasetPrompt,
        onEvent: opts.onStreamEvent,
      });
    } else {
      rawResp = await requestMc5dAiAssist('quorum_interposer', opts.prompt, interposerCtx, {
        signal: opts.signal,
        modelOverride: interposerMember.effectiveModel,
        enableThinking: interposerMember.enableThinking && (cfg?.enableThinkingStream !== false),
        enableWebSearch: interposerMember.enableWebSearch,
        memberDatasetBlock: interposerMember.datasetPrompt,
      });
    }

    const parsed = parseQuorumInterposerPayload(rawResp.data, opts.capability, opts.prompt);
    const needsHumanDecision =
      policy === 'strict_confirm' ||
      !parsed.approved ||
      parsed.confidence < minConfidence;
    const status: QuorumGateStatus = needsHumanDecision ? 'awaiting_human' : 'quorum_reached';
    const mergedConstraints = Array.from(new Set([...constitutionLaws, ...parsed.constraints])).slice(0, 10);

    return {
      proceedAllowed: !needsHumanDecision,
      llmPresent: true,
      attachedMember,
      interposerMember,
      effectivePrompt: parsed.rewrittenPrompt,
      thinking: rawResp.thinking,
      webSearches: rawResp.webSearches ?? [],
      quorumState: {
        status,
        capability: opts.capability,
        capabilityLabel: attachedMember.meta.label,
        teamName: attachedMember.team.name,
        teamShortName: attachedMember.team.shortName,
        memberLabel: attachedMember.memberLabel,
        interposerTeamName: interposerMember.team.name,
        interposerMemberLabel: interposerMember.memberLabel,
        model: rawResp.model || interposerMember.effectiveModel,
        llmPresent: true,
        policy,
        humanApproved: policy !== 'strict_confirm',
        aiApproved: parsed.approved,
        confidence: parsed.confidence,
        rationale: parsed.rationale,
        constraints: mergedConstraints,
        risks: parsed.risks,
        rewrittenPrompt: parsed.rewrittenPrompt,
        decidedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    if (opts.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      proceedAllowed: false,
      llmPresent: true,
      attachedMember,
      interposerMember,
      effectivePrompt: opts.prompt,
      quorumState: {
        status: 'awaiting_human',
        capability: opts.capability,
        capabilityLabel: attachedMember.meta.label,
        teamName: attachedMember.team.name,
        teamShortName: attachedMember.team.shortName,
        memberLabel: attachedMember.memberLabel,
        interposerTeamName: interposerMember.team.name,
        interposerMemberLabel: interposerMember.memberLabel,
        model: interposerMember.effectiveModel,
        llmPresent: true,
        policy,
        humanApproved: true,
        aiApproved: false,
        confidence: 0,
        rationale: `LLM quorum interposer failed: ${msg}. Human co-sign required to proceed or cancel.`,
        constraints: ['Verify output carefully against CQNL invariants'],
        risks: [msg],
        decidedAt: new Date().toISOString(),
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Global UI Progress Modal Bridge (mounted once by <LlmInterposerHost />)
// ---------------------------------------------------------------------------

export type QuorumDecision = 'approve' | 'retry' | 'cancel';

export interface InterposerModalSnapshot {
  open: boolean;
  running: boolean;
  title: string;
  idea: string;
  chip?: string;
  profile?: string;
  modelLabel: string;
  stages: PipelineStageStatus[];
  thinkingLog: string;
  tokenLog: string;
  stepTuningRecords: StepTuningRecord[];
  startedAtMs: number;
  error?: string | null;
  quorumState: QuorumInterposerState | null;
  attachedTeamLabel?: string;
  awaitingDecision: boolean;
}

export interface InterposerUiHost {
  update: (snap: InterposerModalSnapshot) => void;
  close: () => void;
  setHandlers: (handlers: {
    onStop?: () => void;
    onQuorumDecision?: (decision: QuorumDecision) => void;
  }) => void;
}

let activeUiHost: InterposerUiHost | null = null;

export function registerInterposerUiHost(host: InterposerUiHost | null): void {
  activeUiHost = host;
}

export function createIdleInterposerSnapshot(): InterposerModalSnapshot {
  return {
    open: false,
    running: false,
    title: '',
    idea: '',
    modelLabel: 'local-ollama',
    stages: [],
    thinkingLog: '',
    tokenLog: '',
    stepTuningRecords: [],
    startedAtMs: 0,
    error: null,
    quorumState: null,
    awaitingDecision: false,
  };
}

export { DEFAULT_STAGE_STEPS };

export interface InvokeWithInterposerOptions<T> {
  capability: CqnlAiMode;
  title?: string;
  prompt: string;
  appName?: string;
  chip?: string;
  profile?: string;
  context?: Mc5dAiContext;
  /** Keep modal open briefly on completion or close immediately (default: keep open if contested/error, else auto-close after brief delay or let user inspect). */
  autoCloseOnSuccessMs?: number;
  /** Skip opening global modal when the caller is already presenting PipelineProgressModal directly. */
  suppressGlobalModal?: boolean;
  /** Optional external AbortSignal. */
  signal?: AbortSignal;
  /** Execute the capability step once quorum is reached (or bypassed offline). */
  execute: (args: {
    ticket: QuorumTicket;
    member: ResolvedCapabilityMember;
    signal: AbortSignal;
    onStreamEvent: (evt: AiStreamEvent) => void;
    appendThinking: (text: string) => void;
    appendToken: (text: string) => void;
  }) => Promise<T>;
  /** Optional fallback executed when offline OR user approves fallback. */
  onSummary?: (result: T, ticket: QuorumTicket) => string;
}

export interface InvokeWithInterposerResult<T> {
  cancelled: boolean;
  value?: T;
  ticket: QuorumTicket;
  error?: string;
}

/**
 * Full end-to-end LLM interposer wrapper used by every generative UI button
 * across Studio 5D, BlockInternalsModal, UmlSchemeStudio, QtWysiwygEditor, and
 * VoxelMinecraftIdePanel.
 *
 * Guarantees:
 *   - Correct team member is attached by capability.
 *   - Global Progress Modal opens whenever an LLM-facing function is invoked.
 *   - If an LLM is present, Human-AI Quorum must be reached (or explicitly
 *     overridden by the user) before `execute()` is allowed to run.
 */
export async function invokeLlmWithInterposer<T>(
  opts: InvokeWithInterposerOptions<T>
): Promise<InvokeWithInterposerResult<T>> {
  const host = opts.suppressGlobalModal ? null : activeUiHost;
  const controller = new AbortController();
  const signal = opts.signal ?? controller.signal;
  const startedAtMs = Date.now();
  const cfg = typeof window !== 'undefined' ? loadOllamaConfig() : null;

  const attachedMember = resolveTeamMemberForCapability(opts.capability, {
    teams: cfg?.teams,
    actionTeamMap: cfg?.actionTeamMap,
    capabilityTeamMap: cfg?.capabilityTeamMap,
    fallbackModel: cfg?.model,
  });
  const interposerMember = resolveTeamMemberForCapability('quorum_interposer', {
    teams: cfg?.teams,
    actionTeamMap: cfg?.actionTeamMap,
    capabilityTeamMap: cfg?.capabilityTeamMap,
    fallbackModel: cfg?.model,
  });

  const modalTitle =
    opts.title || `${attachedMember.meta.label} · ${attachedMember.team.shortName} (${attachedMember.memberLabel})`;
  const stages: PipelineStageStatus[] = [];
  let thinkingLog = '';
  let tokenLog = '';
  let stepTuningRecords: StepTuningRecord[] = [];
  let quorumState: QuorumInterposerState | null = null;
  let awaitingDecision = false;
  let modelLabel = attachedMember.effectiveModel;
  let errorMsg: string | null = null;

  const pushStage = (st: PipelineStageStatus) => {
    const idx = stages.findIndex((s) => s.slotId === st.slotId);
    if (idx >= 0) stages[idx] = st;
    else stages.push(st);
  };

  const syncUi = (running: boolean) => {
    if (!host) return;
    host.update({
      open: true,
      running,
      title: modalTitle,
      idea: opts.prompt,
      chip: opts.chip,
      profile: opts.profile,
      modelLabel,
      stages: [...stages],
      thinkingLog,
      tokenLog,
      stepTuningRecords: [...stepTuningRecords],
      startedAtMs,
      error: errorMsg,
      quorumState,
      attachedTeamLabel: `${attachedMember.team.name} · ${attachedMember.memberLabel}`,
      awaitingDecision,
    });
  };

  const appendThinking = (text: string) => {
    thinkingLog = (thinkingLog + text).slice(-48000);
  };
  const appendToken = (text: string) => {
    tokenLog = (tokenLog + text).slice(-48000);
  };

  const waitForQuorumDecision = (): Promise<QuorumDecision> =>
    new Promise((resolve) => {
      if (!host) {
        // Headless fallback: never deadlock when no UI host is mounted
        resolve('cancel');
        return;
      }
      awaitingDecision = true;
      host.setHandlers({
        onStop: () => {
          awaitingDecision = false;
          controller.abort();
          resolve('cancel');
        },
        onQuorumDecision: (decision) => {
          awaitingDecision = false;
          resolve(decision);
        },
      });
      syncUi(true);
    });

  if (host) {
    host.setHandlers({
      onStop: () => controller.abort(),
    });
  }

  // Stage 0: Presence probe
  pushStage({
    slotId: '__presence__',
    slotIndex: 0,
    stage: 'init',
    label: `LLM Probe · ${attachedMember.team.shortName}`,
    state: 'running',
    step: 1,
    totalSteps: 1,
    model: attachedMember.effectiveModel,
    detail: `Checking LLM presence & attaching ${attachedMember.team.name} → ${attachedMember.memberLabel}…`,
  });
  syncUi(true);

  const presence = await checkLlmPresence({ baseUrl: cfg?.baseUrl });
  pushStage({
    slotId: '__presence__',
    slotIndex: 0,
    stage: 'init',
    label: presence.present ? `LLM Live · ${presence.model}` : 'Offline Deterministic Mode',
    state: presence.present ? 'done' : 'fallback',
    step: 1,
    totalSteps: 1,
    model: presence.present ? presence.model : 'offline',
    detail: presence.present
      ? `LLM detected (${presence.provider}). Quorum interposer required before generation.`
      : 'No local LLM detected. Bypassing quorum into deterministic synthesis.',
  });
  appendThinking(
    `[interposer] Capability=${opts.capability} | Team=${attachedMember.team.name} | Member=${attachedMember.memberLabel} | Model=${attachedMember.effectiveModel}\n` +
    `[interposer] LLM Present=${presence.present} (${presence.baseUrl})\n`
  );
  syncUi(true);

  // Stage 1: Quorum Interposer Gate (loop supports Retry)
  let ticket: QuorumTicket | null = null;
  let cancelled = false;
  while (!ticket && !cancelled) {
    const qStart = Date.now();
    pushStage({
      slotId: '__quorum__',
      slotIndex: 1,
      stage: 'spec_review',
      label: `Quorum Gate · ${interposerMember.memberLabel}`,
      state: 'running',
      step: 1,
      totalSteps: 1,
      model: presence.present ? interposerMember.effectiveModel : 'offline',
      detail: presence.present
        ? `Requesting quorum co-signature from ${interposerMember.team.shortName} · ${interposerMember.memberLabel}…`
        : 'Offline bypass (no LLM present).',
    });
    quorumState = {
      status: presence.present ? 'voting' : 'offline_bypass',
      capability: opts.capability,
      capabilityLabel: attachedMember.meta.label,
      teamName: attachedMember.team.name,
      teamShortName: attachedMember.team.shortName,
      memberLabel: attachedMember.memberLabel,
      interposerTeamName: interposerMember.team.name,
      interposerMemberLabel: interposerMember.memberLabel,
      model: presence.present ? interposerMember.effectiveModel : 'offline',
      llmPresent: presence.present,
      policy: cfg?.quorumPolicy ?? 'auto_when_llm_present',
      humanApproved: true,
      aiApproved: false,
      rationale: presence.present ? 'Evaluating invariants, pinout safety, and prompt clarity…' : 'Offline bypass.',
      constraints: [],
      risks: [],
    };
    syncUi(true);

    try {
      const evaluated = await evaluateGenerationQuorum({
        capability: opts.capability,
        prompt: opts.prompt,
        appName: opts.appName,
        context: opts.context,
        presenceOverride: presence,
        signal,
        onStreamEvent: (evt) => {
          if (evt.type === 'thinking') {
            appendThinking(evt.text);
            syncUi(true);
          } else if (evt.type === 'token') {
            appendToken(evt.text);
            syncUi(true);
          }
        },
      });
      quorumState = evaluated.quorumState;
      if (evaluated.quorumState.model && evaluated.llmPresent) {
        modelLabel = evaluated.quorumState.model;
      }

      stepTuningRecords = upsertStepTuningRecord(stepTuningRecords, {
        seq: 0,
        slotId: '__quorum__',
        stage: 'spec_review',
        label: `Quorum Gate · ${interposerMember.memberLabel}`,
        step: 1,
        totalSteps: 1,
        model: evaluated.quorumState.model,
        source: evaluated.llmPresent ? 'llm' : 'offline',
        status: evaluated.proceedAllowed ? 'done' : 'fallback',
        startedAt: new Date(qStart).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - qStart,
        thinkingStatus: evaluated.thinking ? 'native' : 'fallback_note',
        thinking: evaluated.thinking || evaluated.quorumState.rationale,
        jsonOutput: evaluated.quorumState,
        webSearches: evaluated.webSearches ?? [],
        knowledgeDomains: interposerMember.knowledgeDomains,
        webSearchRequested: interposerMember.enableWebSearch,
      });

      if (evaluated.proceedAllowed) {
        pushStage({
          slotId: '__quorum__',
          slotIndex: 1,
          stage: 'spec_review',
          label: `Quorum Gate · ${interposerMember.memberLabel}`,
          state: evaluated.llmPresent ? 'done' : 'fallback',
          step: 1,
          totalSteps: 1,
          model: evaluated.quorumState.model,
          durationMs: Date.now() - qStart,
          detail: evaluated.llmPresent
            ? `Quorum reached (${evaluated.quorumState.confidence ?? 80}%) — proceeding to ${attachedMember.memberLabel}.`
            : 'Offline bypass — proceeding with deterministic host synthesis.',
        });
        appendThinking(`[quorum:${evaluated.quorumState.status}] ${evaluated.quorumState.rationale}\n`);
        ticket = evaluated;
      } else {
        pushStage({
          slotId: '__quorum__',
          slotIndex: 1,
          stage: 'spec_review',
          label: `Quorum Gate · ${interposerMember.memberLabel}`,
          state: 'fallback',
          step: 1,
          totalSteps: 1,
          model: evaluated.quorumState.model,
          durationMs: Date.now() - qStart,
          detail: 'Quorum awaiting human decision (Approve / Retry / Cancel).',
        });
        appendThinking(`[quorum:awaiting_human] ${evaluated.quorumState.rationale}\n`);
        const decision = await waitForQuorumDecision();
        if (decision === 'approve') {
          quorumState = {
            ...evaluated.quorumState,
            status: 'human_override',
            humanApproved: true,
            decidedAt: new Date().toISOString(),
          };
          ticket = {
            ...evaluated,
            proceedAllowed: true,
            quorumState,
          };
          pushStage({
            slotId: '__quorum__',
            slotIndex: 1,
            stage: 'spec_review',
            label: `Quorum Gate · ${interposerMember.memberLabel}`,
            state: 'done',
            step: 1,
            totalSteps: 1,
            model: evaluated.quorumState.model,
            durationMs: Date.now() - qStart,
            detail: 'Human co-signed quorum override — proceeding.',
          });
        } else if (decision === 'retry') {
          continue;
        } else {
          cancelled = true;
          quorumState = { ...evaluated.quorumState, status: 'cancelled' };
          ticket = { ...evaluated, proceedAllowed: false, quorumState };
          pushStage({
            slotId: '__quorum__',
            slotIndex: 1,
            stage: 'spec_review',
            label: `Quorum Gate · ${interposerMember.memberLabel}`,
            state: 'aborted',
            step: 1,
            totalSteps: 1,
            detail: 'Generation cancelled at quorum gate.',
          });
          syncUi(false);
          return { cancelled: true, ticket };
        }
      }
    } catch (err) {
      cancelled = true;
      errorMsg = err instanceof Error ? err.message : String(err);
      pushStage({
        slotId: '__quorum__',
        slotIndex: 1,
        stage: 'spec_review',
        label: `Quorum Gate · ${interposerMember.memberLabel}`,
        state: 'aborted',
        step: 1,
        totalSteps: 1,
        detail: 'Aborted.',
      });
      syncUi(false);
      return {
        cancelled: true,
        error: errorMsg,
        ticket: {
          proceedAllowed: false,
          llmPresent: presence.present,
          attachedMember,
          interposerMember,
          effectivePrompt: opts.prompt,
          quorumState: quorumState!,
        },
      };
    }
  }

  // Stage 2: Execute capability with attached team member
  const execStart = Date.now();
  const execSlotId = `__cap_${opts.capability}__`;
  pushStage({
    slotId: execSlotId,
    slotIndex: 2,
    stage: attachedMember.meta.preferredStage,
    label: `${attachedMember.meta.shortLabel} · ${attachedMember.memberLabel}`,
    state: 'running',
    step: 1,
    totalSteps: attachedMember.iterations,
    model: ticket!.llmPresent ? attachedMember.effectiveModel : 'deterministic',
    detail: `Running ${attachedMember.team.name} → ${attachedMember.memberLabel}…`,
  });
  syncUi(true);

  try {
    const value = await opts.execute({
      ticket: ticket!,
      member: attachedMember,
      signal,
      onStreamEvent: (evt) => {
        if (evt.type === 'start') {
          modelLabel = evt.model;
        } else if (evt.type === 'thinking') {
          appendThinking(evt.text);
        } else if (evt.type === 'token') {
          appendToken(evt.text);
        } else if (evt.type === 'search') {
          appendThinking(`\n[web-search] "${evt.query}" (${evt.results.length} hits)\n`);
        }
        syncUi(true);
      },
      appendThinking: (t) => {
        appendThinking(t);
        syncUi(true);
      },
      appendToken: (t) => {
        appendToken(t);
        syncUi(true);
      },
    });

    const summary = opts.onSummary ? opts.onSummary(value, ticket!) : `Completed ${attachedMember.meta.label}.`;
    pushStage({
      slotId: execSlotId,
      slotIndex: 2,
      stage: attachedMember.meta.preferredStage,
      label: `${attachedMember.meta.shortLabel} · ${attachedMember.memberLabel}`,
      state: ticket!.llmPresent ? 'done' : 'fallback',
      step: attachedMember.iterations,
      totalSteps: attachedMember.iterations,
      model: ticket!.llmPresent ? modelLabel : 'deterministic',
      durationMs: Date.now() - execStart,
      detail: summary,
    });
    stepTuningRecords = upsertStepTuningRecord(stepTuningRecords, {
      seq: 0,
      slotId: execSlotId,
      stage: attachedMember.meta.preferredStage,
      label: `${attachedMember.meta.shortLabel} · ${attachedMember.memberLabel}`,
      step: 1,
      totalSteps: 1,
      model: ticket!.llmPresent ? modelLabel : 'deterministic',
      source: ticket!.llmPresent ? 'llm' : 'offline',
      status: ticket!.llmPresent ? 'done' : 'fallback',
      startedAt: new Date(execStart).toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - execStart,
      thinkingStatus: thinkingLog ? 'native' : 'fallback_note',
      thinking: thinkingLog,
      jsonOutput: value ?? { summary },
      rawOutput: tokenLog || undefined,
      webSearches: [],
      knowledgeDomains: attachedMember.knowledgeDomains,
      memberNotes: attachedMember.notes,
      webSearchRequested: attachedMember.enableWebSearch,
    });
    syncUi(false);

    if (host && opts.autoCloseOnSuccessMs && opts.autoCloseOnSuccessMs > 0) {
      window.setTimeout(() => host.close(), opts.autoCloseOnSuccessMs);
    }

    return { cancelled: false, value, ticket: ticket! };
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : String(err);
    pushStage({
      slotId: execSlotId,
      slotIndex: 2,
      stage: attachedMember.meta.preferredStage,
      label: `${attachedMember.meta.shortLabel} · ${attachedMember.memberLabel}`,
      state: signal.aborted ? 'aborted' : 'fallback',
      step: 1,
      totalSteps: 1,
      model: modelLabel,
      durationMs: Date.now() - execStart,
      detail: signal.aborted ? 'Cancelled by user.' : errorMsg,
    });
    syncUi(false);
    return {
      cancelled: signal.aborted,
      error: errorMsg,
      ticket: ticket!,
    };
  }
}
