/**
 * Studio-side Ollama model configuration (local only).
 * Persists in localStorage; server reads overrides via request body / headers.
 */

import {
  DEFAULT_HARDWARE_PROFILE,
  normalizeOllamaBaseUrl,
  type OllamaHardwareProfile,
  type OllamaTierId,
} from './ollama_hardware';
import {
  normalizeCqnlSpecMode,
  normalizeCqnlSpecStage,
  sanitizeCustomContextBlock,
  type CqnlAiMode,
  type CqnlSpecMode,
} from './cqnl_llm_spec';
import {
  getDefaultDomainsForStage,
  getDefaultWebSearchForStage,
  normalizeKnowledgeDomains,
  sanitizeMemberCustomDataset,
  type TeamKnowledgeDomainId,
} from './team_member_datasets';

export interface StageRecursionConfig {
  uml_draft: number;
  uml_critique: number;
  ux_pre_layout: number;
  ui_synthesize: number;
  logic_synthesize: number;
  ux_post_tidy: number;
  data_synthesize: number;
  visual_verify: number;
  multimedia_architect: number;
  edge_compute_architect: number;
}

export const STAGE_RECURSION_KEYS: ReadonlyArray<keyof StageRecursionConfig> = [
  'uml_draft',
  'uml_critique',
  'ux_pre_layout',
  'ui_synthesize',
  'logic_synthesize',
  'ux_post_tidy',
  'data_synthesize',
  'visual_verify',
  'multimedia_architect',
  'edge_compute_architect',
];

export const DEFAULT_STAGE_STEPS: StageRecursionConfig = {
  uml_draft: 1,
  uml_critique: 2,
  ux_pre_layout: 1,
  ui_synthesize: 1,
  logic_synthesize: 1,
  ux_post_tidy: 1,
  data_synthesize: 1,
  visual_verify: 1,
  multimedia_architect: 1,
  edge_compute_architect: 1,
};

export function clampStageStep(value: unknown, fallback = 1): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(1, Math.min(5, n));
}

export function normalizeStageSteps(
  raw?: Partial<Record<keyof StageRecursionConfig, unknown>> | null
): StageRecursionConfig {
  return {
    uml_draft: clampStageStep(raw?.uml_draft, DEFAULT_STAGE_STEPS.uml_draft),
    uml_critique: clampStageStep(raw?.uml_critique, DEFAULT_STAGE_STEPS.uml_critique),
    ux_pre_layout: clampStageStep(raw?.ux_pre_layout, DEFAULT_STAGE_STEPS.ux_pre_layout),
    ui_synthesize: clampStageStep(raw?.ui_synthesize, DEFAULT_STAGE_STEPS.ui_synthesize),
    logic_synthesize: clampStageStep(raw?.logic_synthesize, DEFAULT_STAGE_STEPS.logic_synthesize),
    ux_post_tidy: clampStageStep(raw?.ux_post_tidy, DEFAULT_STAGE_STEPS.ux_post_tidy),
    data_synthesize: clampStageStep(raw?.data_synthesize, DEFAULT_STAGE_STEPS.data_synthesize),
    visual_verify: clampStageStep(raw?.visual_verify, DEFAULT_STAGE_STEPS.visual_verify),
    multimedia_architect: clampStageStep(raw?.multimedia_architect, DEFAULT_STAGE_STEPS.multimedia_architect),
    edge_compute_architect: clampStageStep(raw?.edge_compute_architect, DEFAULT_STAGE_STEPS.edge_compute_architect),
  };
}

export type ConfigurableStageKey = keyof StageRecursionConfig;

export interface PipelineStepSlot {
  /** Unique slot ID so repeated back-and-forth stages track independently. */
  id: string;
  /** Specialist stage executed at this slot. */
  stage: ConfigurableStageKey;
  /** Optional model override for this specific step (blank = active tier model). */
  model?: string;
  /** Whether this step runs (defaults to true). */
  enabled?: boolean;
  /** Optional PM/team note or custom pass label (e.g. "UX Audit #2"). */
  label?: string;
  /** Optional per-member specialist instructions passed into the prompt & debug log. */
  notes?: string;
  /** Number of sequential iterations (1–5) this member step executes. */
  iterations?: number;
  /** Selected deep domain reference packs (CQNL/EBBE/4dOS/Qt<T>/ASM/LISP/EPOC) for this member. */
  knowledgeDomains?: TeamKnowledgeDomainId[];
  /** Expanded per-member custom dataset snippets/definitions (up to 8,000 chars). */
  customDataset?: string;
  /** Insist on live web searches to refine definitions & hardware specs when capable. */
  enableWebSearch?: boolean;
  /** Request thinking/reasoning buffer capture for this agent (defaults to true). */
  enableThinking?: boolean;
  /** Specific LLM capability this team member serves (covers all CqnlAiMode actions). */
  capability?: CqnlAiMode;
  /** Whether this slot runs automatically inside the full ()→UML→5D pipeline (default true). */
  pipelineAutoRun?: boolean;
}

export type QuorumPolicy = 'auto_when_llm_present' | 'strict_confirm';

export type StudioTeamId = 'research' | 'ux' | 'dev_test';

export type PipelineTeamSelection = 'all' | StudioTeamId;

export type ActionTeamButtonKey = 'idea' | 'handler' | 'lisp_loop' | '6nf';

export type ActionTeamMap = Record<ActionTeamButtonKey, StudioTeamId>;

export interface StudioTeam {
  id: StudioTeamId;
  name: string;
  shortName: string;
  description: string;
  accent: 'violet' | 'emerald' | 'sky';
  steps: PipelineStepSlot[];
}

export const STUDIO_TEAM_ORDER: ReadonlyArray<StudioTeamId> = ['research', 'ux', 'dev_test'];

export const ACTION_TEAM_BUTTONS: ReadonlyArray<{
  key: ActionTeamButtonKey;
  label: string;
  roleHint: string;
}> = [
  { key: 'idea', label: 'Build', roleHint: 'UI / UX / Sensors' },
  { key: 'handler', label: 'Handler', roleHint: 'Logic & Handlers' },
  { key: 'lisp_loop', label: 'Lisp', roleHint: 'Core Logic & Control' },
  { key: '6nf', label: '6NF', roleHint: 'Datastore & Virgin Boot' },
];

export const DEFAULT_ACTION_TEAM_MAP: ActionTeamMap = {
  idea: 'ux',
  handler: 'dev_test',
  lisp_loop: 'dev_test',
  '6nf': 'dev_test',
};

export const STEP_NOTES_MAX_CHARS = 1200;

export const DEFAULT_STUDIO_TEAMS: ReadonlyArray<StudioTeam> = [
  {
    id: 'research',
    name: 'Research',
    shortName: 'Research',
    description: 'Discovery, UML modeling, invariants, user stories & spec ratification.',
    accent: 'violet',
    steps: [
      {
        id: 'team_research_draft_1',
        stage: 'uml_draft',
        enabled: true,
        label: 'UML & Domain Draft',
        notes: 'Capture classes, hardware bindings, datum/factum/qualia stories, and explicit invariants. Use web search to verify sensor/display protocols and edge cases.',
        iterations: 1,
        knowledgeDomains: ['cqnl', 'ebbe', '4dos', 'epoc'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_research_critique_1',
        stage: 'uml_critique',
        capability: 'uml_critique',
        pipelineAutoRun: true,
        enabled: true,
        label: 'Spec Ratification',
        notes: 'Stress-test invariants, edge cases, open questions, and Human-AI ratification readiness. Cross-check domain definitions via web search when uncertain.',
        iterations: 2,
        knowledgeDomains: ['cqnl', 'ebbe', 'lisp', 'epoc'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_research_interposer_1',
        stage: 'uml_critique',
        capability: 'quorum_interposer',
        pipelineAutoRun: false,
        enabled: true,
        label: 'Quorum Interposer',
        notes: 'Interpose every generative step when an LLM is present. Verify scope clarity, closed CqnlPrimitiveT invariants, ESP32 pin lockouts, and Human-AI quorum readiness before generation proceeds.',
        iterations: 1,
        knowledgeDomains: ['cqnl', 'ebbe', '4dos', 'epoc'],
        enableWebSearch: false,
        enableThinking: true,
      },
      {
        id: 'team_research_spec_review_1',
        stage: 'uml_critique',
        capability: 'spec_review',
        pipelineAutoRun: false,
        enabled: true,
        label: 'Spec Query Rewriter',
        notes: 'Review existing SpecificationDocument invariants, bindings, and open questions to rewrite human queries into grounded CQNL specialist instructions.',
        iterations: 1,
        knowledgeDomains: ['cqnl', 'ebbe', '4dos', 'qt_t', 'lisp', 'epoc'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_research_explain_1',
        stage: 'uml_draft',
        capability: 'explain',
        pipelineAutoRun: false,
        enabled: true,
        label: '5D Story Explainer',
        notes: 'Synthesize step-by-step walked 3D visual stories anchored to real blocks, tubes, sensors, timing budgets, and code peeks for Explain mode and UML storage.',
        iterations: 1,
        knowledgeDomains: ['cqnl', 'qt_t', 'lisp', '4dos', 'epoc'],
        enableWebSearch: false,
        enableThinking: true,
      },
    ],
  },
  {
    id: 'ux',
    name: 'UX',
    shortName: 'UX',
    description: 'Information architecture, Qt<T> layout/sensors, bezel safety, tidy & visual audit.',
    accent: 'emerald',
    steps: [
      {
        id: 'team_ux_pre_1',
        stage: 'ux_pre_layout',
        enabled: true,
        label: 'UX Hierarchy Plan',
        notes: 'Define clear zones, readable labels, generous touch targets, and zero-overlap grids strictly adhering to closed Qt<T> CqnlPrimitiveT types.',
        iterations: 1,
        knowledgeDomains: ['qt_t', '4dos', 'cqnl'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_ux_ui_1',
        stage: 'ui_synthesize',
        enabled: true,
        label: 'Qt<T> & Sensors',
        notes: 'Emit complete labeled Qt<T> widgets and native sensor/actuator partIds matching the display and board pinout constraints.',
        iterations: 1,
        knowledgeDomains: ['qt_t', '4dos', 'cqnl', 'epoc'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_ux_post_1',
        stage: 'ux_post_tidy',
        enabled: true,
        label: 'UX Post Tidy',
        notes: 'Audit alignment, contrast, label clipping, and flow after logic/handlers wire up.',
        iterations: 1,
        knowledgeDomains: ['qt_t', '4dos', 'lisp'],
        enableWebSearch: false,
        enableThinking: true,
      },
      {
        id: 'team_ux_multimedia_1',
        stage: 'multimedia_architect',
        capability: 'multimedia_architect',
        pipelineAutoRun: false,
        enabled: true,
        label: 'Multimedia Arch (P4)',
        notes: 'Design ESP32-P4 MIPI-DSI/CSI, ISP, PPA 2D-DMA double-buffered /dev/fb1, H.264/JPEG codec, and PSRAM bandwidth plans.',
        iterations: 1,
        knowledgeDomains: ['4dos', 'qt_t', 'epoc', 'cqnl'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_ux_verify_1',
        stage: 'visual_verify',
        capability: 'visual_verify',
        pipelineAutoRun: true,
        enabled: true,
        label: 'Visual Check (/dev/fb)',
        notes: 'Inspect the /dev/fb1 snapshot for missing grids, overlapping controls, or truncated text.',
        iterations: 1,
        knowledgeDomains: ['qt_t', '4dos', 'cqnl'],
        enableWebSearch: false,
        enableThinking: true,
      },
    ],
  },
  {
    id: 'dev_test',
    name: 'Development / Testing',
    shortName: 'Dev/Test',
    description: 'Lisp core logic, event handlers, 6NF virgin boot state & framebuffer verification.',
    accent: 'sky',
    steps: [
      {
        id: 'team_dev_logic_1',
        stage: 'logic_synthesize',
        enabled: true,
        label: 'Lisp & Handlers',
        notes: 'Write pure-integer/Q16.16 control logic, ASM-compatible bounded ops, and reactive FSM handlers enforcing spec invariants.',
        iterations: 1,
        knowledgeDomains: ['lisp', 'asm', 'cqnl', 'ebbe', 'qt_t'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_dev_data_1',
        stage: 'data_synthesize',
        enabled: true,
        label: '6NF & Virgin Boot',
        notes: 'Emit irreducible 6NF tuples and explicit virgin boot state setup location & defaults respecting N16R8/N32R16V/P4 memory layouts.',
        iterations: 1,
        knowledgeDomains: ['cqnl', '4dos', 'ebbe', 'epoc'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_dev_edge_1',
        stage: 'edge_compute_architect',
        capability: 'edge_compute_architect',
        pipelineAutoRun: false,
        enabled: true,
        label: 'Edge & EPOC Arch (P4)',
        notes: 'Partition HP0/HP1/LP0 cores, 8-slot EPOC 44:16:4 bus, PIE SIMD workloads, PSRAM arenas, and ESP32-C6 SDIO companion wireless links.',
        iterations: 1,
        knowledgeDomains: ['epoc', 'ebbe', 'asm', 'cqnl', '4dos'],
        enableWebSearch: true,
        enableThinking: true,
      },
      {
        id: 'team_dev_verify_1',
        stage: 'visual_verify',
        capability: 'visual_verify',
        pipelineAutoRun: true,
        enabled: true,
        label: 'End-to-End Verify',
        notes: 'Verify end-to-end framebuffer output, state transitions, and fail-closed safety.',
        iterations: 1,
        knowledgeDomains: ['qt_t', '4dos', 'cqnl', 'ebbe'],
        enableWebSearch: false,
        enableThinking: true,
      },
    ],
  },
];

export interface PipelineTeamPreset {
  id: 'fast_1x' | 'balanced' | 'game_ui' | 'deep_ratify';
  label: string;
  description: string;
  steps: ReadonlyArray<{ stage: ConfigurableStageKey; label?: string }>;
}

const VALID_CONFIGURABLE_STAGES = new Set<string>(STAGE_RECURSION_KEYS);

export const PIPELINE_TEAM_PRESETS: ReadonlyArray<PipelineTeamPreset> = [
  {
    id: 'fast_1x',
    label: 'Fast 1×',
    description: 'One linear pass per specialist for quick local tests.',
    steps: [
      { stage: 'uml_draft' },
      { stage: 'uml_critique' },
      { stage: 'ux_pre_layout' },
      { stage: 'ui_synthesize' },
      { stage: 'logic_synthesize' },
      { stage: 'ux_post_tidy' },
      { stage: 'data_synthesize' },
      { stage: 'visual_verify' },
    ],
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Double spec ratification before UX-wrapped UI & logic.',
    steps: [
      { stage: 'uml_draft' },
      { stage: 'uml_critique', label: 'Spec Critique #1' },
      { stage: 'uml_critique', label: 'Spec Ratify #2' },
      { stage: 'ux_pre_layout' },
      { stage: 'ui_synthesize' },
      { stage: 'logic_synthesize' },
      { stage: 'ux_post_tidy' },
      { stage: 'data_synthesize' },
      { stage: 'visual_verify' },
    ],
  },
  {
    id: 'game_ui',
    label: 'Game UI Team',
    description: 'Back-and-forth UX ↔ UI loop to nail grids, labels & controls.',
    steps: [
      { stage: 'uml_draft' },
      { stage: 'uml_critique' },
      { stage: 'ux_pre_layout', label: 'Grid & HUD Plan' },
      { stage: 'ui_synthesize', label: 'Board UI Draft' },
      { stage: 'ux_post_tidy', label: 'Layout Check' },
      { stage: 'logic_synthesize' },
      { stage: 'ui_synthesize', label: 'Control Polish' },
      { stage: 'ux_post_tidy', label: 'Final UX Tidy' },
      { stage: 'data_synthesize' },
      { stage: 'visual_verify' },
    ],
  },
  {
    id: 'deep_ratify',
    label: 'Deep Ratify Loop',
    description: 'Two expert negotiation loops across spec, UI/UX, and /dev/fb.',
    steps: [
      { stage: 'uml_draft', label: 'Draft #1' },
      { stage: 'uml_critique', label: 'Critique #1' },
      { stage: 'uml_draft', label: 'Revise Spec' },
      { stage: 'uml_critique', label: 'Ratify Spec' },
      { stage: 'ux_pre_layout' },
      { stage: 'ui_synthesize', label: 'UI Draft' },
      { stage: 'logic_synthesize' },
      { stage: 'ux_post_tidy', label: 'UX Audit #1' },
      { stage: 'visual_verify', label: 'FB Check #1' },
      { stage: 'ux_post_tidy', label: 'UX Audit #2' },
      { stage: 'data_synthesize' },
      { stage: 'visual_verify', label: 'Final FB Verify' },
    ],
  },
];

export const MAX_PIPELINE_STEPS = 20;

export function makePipelineStepId(stage: ConfigurableStageKey, index: number): string {
  return `step_${stage}_${index + 1}`;
}

export function buildPipelineStepsFromStageSteps(
  stageSteps?: Partial<Record<ConfigurableStageKey, unknown>> | null
): PipelineStepSlot[] {
  const counts = normalizeStageSteps(stageSteps);
  const out: PipelineStepSlot[] = [];
  for (const stage of STAGE_RECURSION_KEYS) {
    const n = counts[stage];
    for (let i = 0; i < n; i += 1) {
      out.push({
        id: makePipelineStepId(stage, out.length),
        stage,
        enabled: true,
        ...(n > 1 ? { label: `Pass ${i + 1}` } : {}),
        knowledgeDomains: getDefaultDomainsForStage(stage),
        enableWebSearch: getDefaultWebSearchForStage(stage),
        enableThinking: true,
      });
    }
  }
  return out.slice(0, MAX_PIPELINE_STEPS);
}

export function buildPresetPipelineSteps(
  presetId: PipelineTeamPreset['id'],
  existingModelsByStage?: Partial<Record<ConfigurableStageKey, string>>
): PipelineStepSlot[] {
  const preset =
    PIPELINE_TEAM_PRESETS.find((p) => p.id === presetId) ?? PIPELINE_TEAM_PRESETS[1];
  return preset.steps.map((s, idx) => {
    const model = existingModelsByStage?.[s.stage]?.trim();
    return {
      id: makePipelineStepId(s.stage, idx),
      stage: s.stage,
      enabled: true,
      ...(s.label ? { label: s.label } : {}),
      ...(model ? { model } : {}),
      knowledgeDomains: getDefaultDomainsForStage(s.stage),
      enableWebSearch: getDefaultWebSearchForStage(s.stage),
      enableThinking: true,
    };
  });
}

export const DEFAULT_PIPELINE_STEPS: PipelineStepSlot[] = buildPresetPipelineSteps('balanced');

export function normalizePipelineSteps(
  raw?: unknown,
  fallbackStageSteps?: Partial<Record<ConfigurableStageKey, unknown>> | null
): PipelineStepSlot[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return buildPipelineStepsFromStageSteps(fallbackStageSteps ?? DEFAULT_STAGE_STEPS);
  }
  const seenIds = new Set<string>();
  const out: PipelineStepSlot[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_PIPELINE_STEPS; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawStage = typeof obj.stage === 'string' ? obj.stage.trim() : '';
    if (!VALID_CONFIGURABLE_STAGES.has(rawStage)) continue;
    const stage = rawStage as ConfigurableStageKey;
    let id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 48)
        : makePipelineStepId(stage, i);
    if (seenIds.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seenIds.add(id);
    const model =
      typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim().slice(0, 80) : undefined;
    const label =
      typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 36) : undefined;
    const notes =
      typeof obj.notes === 'string' && obj.notes.trim()
        ? obj.notes.trim().slice(0, STEP_NOTES_MAX_CHARS)
        : undefined;
    const iterations =
      typeof obj.iterations === 'number' && Number.isFinite(obj.iterations)
        ? clampStageStep(obj.iterations, 1)
        : undefined;
    const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
    const knowledgeDomains =
      obj.knowledgeDomains !== undefined
        ? normalizeKnowledgeDomains(obj.knowledgeDomains, stage)
        : getDefaultDomainsForStage(stage);
    const customDataset = sanitizeMemberCustomDataset(obj.customDataset) || undefined;
    const enableWebSearch =
      typeof obj.enableWebSearch === 'boolean'
        ? obj.enableWebSearch
        : getDefaultWebSearchForStage(stage);
    const enableThinking = typeof obj.enableThinking === 'boolean' ? obj.enableThinking : true;
    const capability =
      typeof obj.capability === 'string' && obj.capability.trim()
        ? (obj.capability.trim() as CqnlAiMode)
        : undefined;
    const pipelineAutoRun =
      typeof obj.pipelineAutoRun === 'boolean' ? obj.pipelineAutoRun : undefined;
    out.push({
      id,
      stage,
      enabled,
      ...(model ? { model } : {}),
      ...(label ? { label } : {}),
      ...(notes ? { notes } : {}),
      ...(iterations && iterations > 1 ? { iterations } : {}),
      knowledgeDomains,
      ...(customDataset ? { customDataset } : {}),
      enableWebSearch,
      enableThinking,
      ...(capability ? { capability } : {}),
      ...(pipelineAutoRun !== undefined ? { pipelineAutoRun } : {}),
    });
  }
  return out.length > 0
    ? out
    : buildPipelineStepsFromStageSteps(fallbackStageSteps ?? DEFAULT_STAGE_STEPS);
}

export function cloneDefaultStudioTeams(): StudioTeam[] {
  return DEFAULT_STUDIO_TEAMS.map((t) => ({
    ...t,
    steps: t.steps.map((s) => ({
      ...s,
      knowledgeDomains: s.knowledgeDomains ? [...s.knowledgeDomains] : getDefaultDomainsForStage(s.stage),
    })),
  }));
}

export function normalizePipelineTeamSelection(raw: unknown): PipelineTeamSelection {
  if (raw === 'research' || raw === 'ux' || raw === 'dev_test' || raw === 'all') {
    return raw;
  }
  return 'all';
}

export function normalizeActionTeamMap(
  raw?: Partial<Record<ActionTeamButtonKey, unknown>> | null
): ActionTeamMap {
  const pick = (v: unknown, fallback: StudioTeamId): StudioTeamId =>
    v === 'research' || v === 'ux' || v === 'dev_test' ? v : fallback;
  return {
    idea: pick(raw?.idea, DEFAULT_ACTION_TEAM_MAP.idea),
    handler: pick(raw?.handler, DEFAULT_ACTION_TEAM_MAP.handler),
    lisp_loop: pick(raw?.lisp_loop, DEFAULT_ACTION_TEAM_MAP.lisp_loop),
    '6nf': pick(raw?.['6nf'], DEFAULT_ACTION_TEAM_MAP['6nf']),
  };
}

export function normalizeStudioTeams(raw?: unknown): StudioTeam[] {
  const byId = new Map<StudioTeamId, Partial<StudioTeam>>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<StudioTeam>;
      if (obj.id === 'research' || obj.id === 'ux' || obj.id === 'dev_test') {
        byId.set(obj.id, obj);
      }
    }
  }
  return DEFAULT_STUDIO_TEAMS.map((def) => {
    const custom = byId.get(def.id);
    const baseSteps =
      custom && Array.isArray(custom.steps) && custom.steps.length > 0
        ? normalizePipelineSteps(custom.steps)
        : def.steps.map((s) => ({ ...s }));
    // Backfill newly introduced on-demand capability specialists into saved teams
    // without overwriting or removing any user-customized steps.
    const steps = [...baseSteps];
    if (custom && Array.isArray(custom.steps) && custom.steps.length > 0) {
      const existingCaps = new Set(steps.map((s) => s.capability).filter(Boolean));
      const existingIds = new Set(steps.map((s) => s.id));
      for (const defStep of def.steps) {
        if (
          defStep.capability &&
          defStep.pipelineAutoRun === false &&
          !existingCaps.has(defStep.capability) &&
          !existingIds.has(defStep.id)
        ) {
          steps.push({
            ...defStep,
            knowledgeDomains: defStep.knowledgeDomains
              ? [...defStep.knowledgeDomains]
              : getDefaultDomainsForStage(defStep.stage),
          });
        }
      }
    }
    return {
      id: def.id,
      name:
        typeof custom?.name === 'string' && custom.name.trim()
          ? custom.name.trim().slice(0, 40)
          : def.name,
      shortName:
        typeof custom?.shortName === 'string' && custom.shortName.trim()
          ? custom.shortName.trim().slice(0, 16)
          : def.shortName,
      description:
        typeof custom?.description === 'string' && custom.description.trim()
          ? custom.description.trim().slice(0, 140)
          : def.description,
      accent: def.accent,
      steps,
    };
  });
}

/**
 * Expands each enabled step slot with `iterations > 1` into sequential passes
 * so the runner gets exact stepper counts, independent handoffs, and per-pass logs.
 */
export function expandStepsByIterations(
  steps: ReadonlyArray<PipelineStepSlot>
): PipelineStepSlot[] {
  const out: PipelineStepSlot[] = [];
  for (const slot of steps) {
    if (slot.enabled === false) continue;
    const count = clampStageStep(slot.iterations, 1);
    for (let k = 1; k <= count; k += 1) {
      if (out.length >= MAX_PIPELINE_STEPS) break;
      const baseLabel = slot.label?.trim();
      const label =
        count > 1
          ? `${(baseLabel || slot.stage).slice(0, 28)} (${k}/${count})`
          : baseLabel;
      out.push({
        ...slot,
        id: count > 1 ? `${slot.id}_it${k}`.slice(0, 48) : slot.id,
        enabled: true,
        iterations: 1,
        ...(label ? { label } : {}),
      });
    }
  }
  return out;
}

export function getStudioTeamById(
  teams: ReadonlyArray<StudioTeam> | undefined,
  id: StudioTeamId
): StudioTeam {
  const normalized = normalizeStudioTeams(teams);
  return normalized.find((t) => t.id === id) ?? normalized[0];
}

export function getTeamDisplayLabel(
  teams: ReadonlyArray<StudioTeam> | undefined,
  selection: PipelineTeamSelection
): string {
  if (selection === 'all') return 'All 3 Teams (Research → UX → Dev/Test)';
  return getStudioTeamById(teams, selection).name;
}

/**
 * Resolves the ordered pipeline roster for either `'all'` (Research → UX → Dev/Test)
 * or a single selected team. Expands member `iterations` into executable slots.
 */
export function resolveTeamPipelineSteps(
  teams: ReadonlyArray<StudioTeam> | undefined,
  selection: PipelineTeamSelection
): PipelineStepSlot[] {
  const normalized = normalizeStudioTeams(teams);
  const rawSteps: PipelineStepSlot[] =
    selection === 'all'
      ? STUDIO_TEAM_ORDER.flatMap((id) => {
          const team = normalized.find((t) => t.id === id);
          return team ? team.steps.filter((s) => s.enabled !== false && s.pipelineAutoRun !== false) : [];
        })
      : (normalized.find((t) => t.id === selection)?.steps ?? []).filter(
          (s) => s.enabled !== false && s.pipelineAutoRun !== false
        );
  const expanded = expandStepsByIterations(rawSteps);
  if (expanded.length > 0) return expanded;
  return DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s }));
}

/**
 * Computes backward-compatible per-stage step counts from an ordered step roster.
 */
export function deriveStageStepsFromPipeline(
  steps: ReadonlyArray<PipelineStepSlot>
): StageRecursionConfig {
  const counts: Record<ConfigurableStageKey, number> = {
    uml_draft: 0,
    uml_critique: 0,
    ux_pre_layout: 0,
    ui_synthesize: 0,
    logic_synthesize: 0,
    ux_post_tidy: 0,
    data_synthesize: 0,
    visual_verify: 0,
    multimedia_architect: 0,
    edge_compute_architect: 0,
  };
  for (const slot of steps) {
    if (slot.enabled === false) continue;
    counts[slot.stage] += 1;
  }
  return {
    uml_draft: Math.max(1, Math.min(5, counts.uml_draft || 1)),
    uml_critique: Math.max(1, Math.min(5, counts.uml_critique || 1)),
    ux_pre_layout: Math.max(1, Math.min(5, counts.ux_pre_layout || 1)),
    ui_synthesize: Math.max(1, Math.min(5, counts.ui_synthesize || 1)),
    logic_synthesize: Math.max(1, Math.min(5, counts.logic_synthesize || 1)),
    ux_post_tidy: Math.max(1, Math.min(5, counts.ux_post_tidy || 1)),
    data_synthesize: Math.max(1, Math.min(5, counts.data_synthesize || 1)),
    visual_verify: Math.max(1, Math.min(5, counts.visual_verify || 1)),
    multimedia_architect: Math.max(1, Math.min(5, counts.multimedia_architect || 1)),
    edge_compute_architect: Math.max(1, Math.min(5, counts.edge_compute_architect || 1)),
  };
}

/** Pure immutable reorder helper used by both drag-and-drop and keyboard arrows. */
export function movePipelineStep(
  steps: ReadonlyArray<PipelineStepSlot>,
  fromIndex: number,
  toIndex: number
): PipelineStepSlot[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= steps.length ||
    toIndex >= steps.length
  ) {
    return [...steps];
  }
  const next = [...steps];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export interface OllamaStudioConfig {
  baseUrl: string;
  /** Active model sent to `/api/mc5d/ai-assist` (tracks active tier). */
  model: string;
  /** Optional vision-capable model override for `/dev/fb` visual verifier. */
  visualModel?: string;
  /** Stream live reasoning/thinking tokens into the progress modal. */
  enableThinkingStream?: boolean;
  /** Append-only error/info/out debug log recorded during pipeline runs & downloadable from the pipeline modal. */
  enableDebugLog?: boolean;
  /** Legacy boolean kept in sync with `specMode !== 'none'`. */
  sendCqnlSpec?: boolean;
  /** 3-mode CQNL System Spec setting: selected + text, stage specific + text, or none (text only). */
  specMode?: CqnlSpecMode;
  /** Which stage spec is attached when `specMode === 'selected'`. */
  selectedSpecStage?: CqnlAiMode;
  /** Optional user-defined context block appended to every LLM request. */
  customContextBlock?: string;
  /** Recursive passes executed per pipeline stage (1–5 each, derived from pipelineSteps). */
  stageSteps?: StageRecursionConfig;
  /** Custom ordered team roster supporting back-and-forth loops & per-step models. */
  pipelineSteps?: PipelineStepSlot[];
  /** Three editable studio teams: Research, UX, and Development / Testing. */
  teams?: StudioTeam[];
  /** Attached team for each single AI action button (Build, Handler, Lisp, 6NF). */
  actionTeamMap?: ActionTeamMap;
  /** Optional per-capability team override for extended LLM actions (Explain, Quorum Interposer, Spec Review, P4). */
  capabilityTeamMap?: Partial<Record<CqnlAiMode, StudioTeamId>>;
  /** Quorum enforcement policy when a live LLM is detected. */
  quorumPolicy?: QuorumPolicy;
  /** Default team selection for `() → UML Spec → 5D Pipeline` ('all' or single team). */
  activePipelineTeam?: PipelineTeamSelection;
  keepAlive: string;
  numPredict: number;
  activeTier?: OllamaTierId;
  tierModels?: Record<OllamaTierId, string>;
  hardware?: OllamaHardwareProfile;
}

const STORAGE_KEY = 'cqnl_ollama_config_v1';

export const DEFAULT_OLLAMA_CONFIG: OllamaStudioConfig = {
  baseUrl: 'http://127.0.0.1:11434',
  model: 'qwen2.5-coder:7b',
  visualModel: '',
  enableThinkingStream: true,
  enableDebugLog: false,
  sendCqnlSpec: true,
  specMode: 'stage_specific',
  selectedSpecStage: 'idea',
  customContextBlock: '',
  stageSteps: { ...DEFAULT_STAGE_STEPS },
  pipelineSteps: DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s })),
  teams: cloneDefaultStudioTeams(),
  actionTeamMap: { ...DEFAULT_ACTION_TEAM_MAP },
  capabilityTeamMap: {},
  quorumPolicy: 'auto_when_llm_present',
  activePipelineTeam: 'all',
  keepAlive: '24h',
  numPredict: 4096,
  activeTier: 'default',
  tierModels: {
    default: 'qwen2.5-coder:7b',
    plan: 'qwen2.5-coder:14b',
    max: 'qwen2.5-coder:32b',
  },
  hardware: DEFAULT_HARDWARE_PROFILE,
};

export function loadOllamaConfig(): OllamaStudioConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_OLLAMA_CONFIG,
        stageSteps: { ...DEFAULT_STAGE_STEPS },
        pipelineSteps: DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s })),
        teams: cloneDefaultStudioTeams(),
        actionTeamMap: { ...DEFAULT_ACTION_TEAM_MAP },
        activePipelineTeam: 'all',
      };
    }
    const parsed = JSON.parse(raw) as Partial<OllamaStudioConfig>;
    const model =
      typeof parsed.model === 'string' && parsed.model.trim()
        ? parsed.model.trim()
        : DEFAULT_OLLAMA_CONFIG.model;
    const activeTier: OllamaTierId =
      parsed.activeTier === 'plan' || parsed.activeTier === 'max' || parsed.activeTier === 'default'
        ? parsed.activeTier
        : 'default';
    const specMode = normalizeCqnlSpecMode(parsed.specMode, parsed.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(parsed.selectedSpecStage, 'idea');
    const normalizedStageSteps = normalizeStageSteps(parsed.stageSteps);
    const teams = normalizeStudioTeams(parsed.teams);
    const actionTeamMap = normalizeActionTeamMap(parsed.actionTeamMap);
    const activePipelineTeam = normalizePipelineTeamSelection(parsed.activePipelineTeam);
    const pipelineSteps = Array.isArray(parsed.teams) && parsed.teams.length > 0
      ? resolveTeamPipelineSteps(teams, activePipelineTeam)
      : normalizePipelineSteps(parsed.pipelineSteps, normalizedStageSteps);
    return {
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? normalizeOllamaBaseUrl(parsed.baseUrl)
          : DEFAULT_OLLAMA_CONFIG.baseUrl,
      model,
      visualModel:
        typeof parsed.visualModel === 'string' ? parsed.visualModel.trim() : '',
      enableThinkingStream:
        typeof parsed.enableThinkingStream === 'boolean'
          ? parsed.enableThinkingStream
          : true,
      enableDebugLog:
        typeof parsed.enableDebugLog === 'boolean'
          ? parsed.enableDebugLog
          : false,
      sendCqnlSpec: specMode !== 'none',
      specMode,
      selectedSpecStage,
      customContextBlock: sanitizeCustomContextBlock(parsed.customContextBlock),
      stageSteps: Array.isArray(parsed.pipelineSteps) && parsed.pipelineSteps.length > 0
        ? deriveStageStepsFromPipeline(pipelineSteps)
        : Array.isArray(parsed.teams) && parsed.teams.length > 0
          ? deriveStageStepsFromPipeline(pipelineSteps)
          : normalizedStageSteps,
      pipelineSteps,
      teams,
      actionTeamMap,
      capabilityTeamMap:
        parsed.capabilityTeamMap && typeof parsed.capabilityTeamMap === 'object'
          ? (parsed.capabilityTeamMap as Partial<Record<CqnlAiMode, StudioTeamId>>)
          : {},
      quorumPolicy:
        parsed.quorumPolicy === 'strict_confirm' ? 'strict_confirm' : 'auto_when_llm_present',
      activePipelineTeam,
      keepAlive:
        typeof parsed.keepAlive === 'string' && parsed.keepAlive.trim()
          ? parsed.keepAlive.trim()
          : DEFAULT_OLLAMA_CONFIG.keepAlive,
      numPredict:
        typeof parsed.numPredict === 'number' && parsed.numPredict > 0
          ? Math.floor(parsed.numPredict)
          : DEFAULT_OLLAMA_CONFIG.numPredict,
      activeTier,
      tierModels: {
        default: parsed.tierModels?.default?.trim() || model,
        plan: parsed.tierModels?.plan?.trim() || DEFAULT_OLLAMA_CONFIG.tierModels!.plan,
        max: parsed.tierModels?.max?.trim() || DEFAULT_OLLAMA_CONFIG.tierModels!.max,
      },
      hardware:
        parsed.hardware && typeof parsed.hardware.systemRamGb === 'number'
          ? parsed.hardware
          : DEFAULT_HARDWARE_PROFILE,
    };
  } catch {
    return {
      ...DEFAULT_OLLAMA_CONFIG,
      stageSteps: { ...DEFAULT_STAGE_STEPS },
      pipelineSteps: DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s })),
      teams: cloneDefaultStudioTeams(),
      actionTeamMap: { ...DEFAULT_ACTION_TEAM_MAP },
      activePipelineTeam: 'all',
    };
  }
}

export function saveOllamaConfig(cfg: OllamaStudioConfig): void {
  try {
    const specMode = normalizeCqnlSpecMode(cfg.specMode, cfg.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(cfg.selectedSpecStage, 'idea');
    const teams = normalizeStudioTeams(cfg.teams);
    const actionTeamMap = normalizeActionTeamMap(cfg.actionTeamMap);
    const activePipelineTeam = normalizePipelineTeamSelection(cfg.activePipelineTeam);
    const pipelineSteps = cfg.teams
      ? resolveTeamPipelineSteps(teams, activePipelineTeam)
      : normalizePipelineSteps(cfg.pipelineSteps, cfg.stageSteps);
    const stageSteps = deriveStageStepsFromPipeline(pipelineSteps);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...cfg,
        baseUrl: normalizeOllamaBaseUrl(cfg.baseUrl),
        specMode,
        selectedSpecStage,
        sendCqnlSpec: specMode !== 'none',
        enableDebugLog: cfg.enableDebugLog === true,
        customContextBlock: sanitizeCustomContextBlock(cfg.customContextBlock),
        teams,
        actionTeamMap,
        capabilityTeamMap: cfg.capabilityTeamMap ?? {},
        quorumPolicy:
          cfg.quorumPolicy === 'strict_confirm' ? 'strict_confirm' : 'auto_when_llm_present',
        activePipelineTeam,
        pipelineSteps,
        stageSteps,
      })
    );
  } catch {
    /* ignore */
  }
}

export interface OllamaModelInfo {
  name: string;
  size?: number;
  modifiedAt?: string;
  digest?: string;
}

export interface OllamaRunningModel {
  name: string;
  size?: number;
  sizeVram?: number;
  expiresAt?: string;
}

export interface OllamaHealth {
  ok: boolean;
  aiConfigured: boolean;
  provider: string;
  model: string;
  base: string;
  version?: string;
  models?: OllamaModelInfo[];
}

export interface OllamaPullProgress {
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
  percent?: number;
  error?: string;
}

/** Probe Studio /api/health (server → Ollama at specified base URL). */
export async function fetchOllamaHealth(baseUrl?: string): Promise<OllamaHealth> {
  const qs = baseUrl ? `?base=${encodeURIComponent(normalizeOllamaBaseUrl(baseUrl))}` : '';
  const res = await fetch(`/api/health${qs}`);
  const data = (await res.json().catch(() => ({}))) as OllamaHealth;
  return {
    ok: Boolean(data.ok),
    aiConfigured: Boolean(data.aiConfigured),
    provider: data.provider ?? 'ollama',
    model: data.model ?? '',
    base: data.base ?? '',
    version: data.version,
    models: Array.isArray(data.models) ? data.models : undefined,
  };
}

/** Detect server host hardware (CPU, RAM, GPU) for recommending Default/Plan/Max models. */
export async function detectServerHardware(): Promise<OllamaHardwareProfile | null> {
  try {
    const res = await fetch('/api/system/hardware');
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<OllamaHardwareProfile> & { ok?: boolean };
    if (!data || typeof data.systemRamGb !== 'number') return null;
    return {
      id: 'detected_host',
      label: data.label || 'Detected Server Host',
      cpuSummary: data.cpuSummary || 'Host CPU',
      systemRamGb: data.systemRamGb,
      vramGb: typeof data.vramGb === 'number' ? data.vramGb : 0,
      unifiedMemory: Boolean(data.unifiedMemory),
      gpuName: data.gpuName || (data.vramGb ? `${data.vramGb}GB GPU` : 'CPU only'),
      source: 'detected',
    };
  } catch {
    return null;
  }
}

/** List installed models via Studio proxy (`/api/ollama/tags`). */
export async function listOllamaModels(baseUrl?: string): Promise<OllamaModelInfo[]> {
  const base = normalizeOllamaBaseUrl(baseUrl || loadOllamaConfig().baseUrl);
  try {
    const res = await fetch(`/api/ollama/tags?base=${encodeURIComponent(base)}`);
    if (res.ok) {
      const data = (await res.json()) as {
        models?: Array<{ name: string; size?: number; modified_at?: string; digest?: string }>;
      };
      return (data.models ?? []).map((m) => ({
        name: m.name,
        size: m.size,
        modifiedAt: m.modified_at,
        digest: m.digest,
      }));
    }
  } catch {
    /* fall through */
  }
  return [];
}

/** List currently loaded models in VRAM/RAM via `/api/ollama/ps`. */
export async function listRunningOllamaModels(baseUrl?: string): Promise<OllamaRunningModel[]> {
  const base = normalizeOllamaBaseUrl(baseUrl || loadOllamaConfig().baseUrl);
  try {
    const res = await fetch(`/api/ollama/ps?base=${encodeURIComponent(base)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name: string; size?: number; size_vram?: number; expires_at?: string }>;
    };
    return (data.models ?? []).map((m) => ({
      name: m.name,
      size: m.size,
      sizeVram: m.size_vram,
      expiresAt: m.expires_at,
    }));
  } catch {
    return [];
  }
}

/**
 * Instruct Ollama to pull/install a model via Studio streaming proxy (`/api/ollama/pull`).
 */
export async function pullOllamaModel(
  baseUrl: string,
  model: string,
  onProgress: (p: OllamaPullProgress) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch('/api/ollama/pull', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: normalizeOllamaBaseUrl(baseUrl),
      model: model.trim(),
    }),
    signal,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Pull request failed (${res.status}).`);
  }

  if (!res.body) {
    onProgress({ status: 'success', percent: 100 });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const evt = JSON.parse(trimmed) as {
          status?: string;
          digest?: string;
          total?: number;
          completed?: number;
          error?: string;
        };
        if (evt.error) {
          throw new Error(evt.error);
        }
        const percent =
          typeof evt.total === 'number' && evt.total > 0 && typeof evt.completed === 'number'
            ? Math.min(100, Math.round((evt.completed / evt.total) * 100))
            : evt.status === 'success'
              ? 100
              : undefined;
        onProgress({
          status: evt.status || 'pulling',
          digest: evt.digest,
          total: evt.total,
          completed: evt.completed,
          percent,
        });
      } catch (err) {
        if (err instanceof Error && !(err instanceof SyntaxError)) {
          throw err;
        }
      }
    }
  }
}

/** Delete a local model via Studio proxy (`/api/ollama/model`). */
export async function deleteOllamaModel(baseUrl: string, model: string): Promise<void> {
  const res = await fetch('/api/ollama/model', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: normalizeOllamaBaseUrl(baseUrl),
      model: model.trim(),
    }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Delete failed (${res.status}).`);
  }
}

export function formatModelSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / 1024 ** 2;
  return `${mb.toFixed(0)} MB`;
}
