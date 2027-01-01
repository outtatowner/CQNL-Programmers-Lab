/**
 * Recursive Staged Generative Pipeline (Custom Team Order & Per-Step Models):
 *
 *   () -> Idea -> [User-Ordered Pipeline Step Slots...] -> Studio 5D
 *
 * By default executes:
 *   UML Draft -> Spec Critique (×2) -> UX Pre Layout -> UI & Sensors
 *      -> Lisp & Handlers -> UX Post Tidy -> 6NF Data -> Visual Verify (/dev/fb)
 *
 * Users can drag-and-drop reorder, duplicate, disable, or add steps to create
 * back-and-forth expert ratification loops (e.g. UX ↔ UI, Spec Draft ↔ Critique)
 * and assign a distinct local Ollama model to any individual step.
 * If Ollama is offline or a stage fails, that slot falls back cleanly to
 * deterministic synthesis so the pipeline always finishes.
 */

import type { EpocPlanet } from './epoc_planet';
import type { Esp32BoardConfig } from './esp32s3';
import {
  requestMc5dAiAssist,
  requestMc5dAiStream,
  type AiStreamEvent,
} from './mc5d_ai_client';
import {
  DEFAULT_PIPELINE_STEPS,
  DEFAULT_STAGE_STEPS,
  buildPipelineStepsFromStageSteps,
  deriveStageStepsFromPipeline,
  expandStepsByIterations,
  loadOllamaConfig,
  normalizePipelineSteps,
  normalizeStageSteps,
  type ConfigurableStageKey,
  type PipelineStepSlot,
  type StageRecursionConfig,
} from './ollama_config';
import {
  normalizeAiAppBundle,
  normalizeAiAtoms,
  normalizeAiSingleHandler,
  type NormalizedAtom6nf,
} from './mc5d_block_modal';
import type { QtLispHandler } from './lisp_handlers';
import { buildFb1FrameData } from './qt_fb1';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  compileUmlToScheme,
  materializeUmlToStudio5d,
  type MaterializedUmlBundle,
  type UmlModel,
} from './uml_to_scheme';
import {
  applyEnrichedBundleToMaterialized,
  aggregateUmlUserStories,
  synthesizeFallbackFromStories,
} from './uml_user_stories';
import {
  appendSpecGenerationLog,
  applyLlmUmlCritique,
  applyLlmUmlDraft,
  buildSpecGroundingDigest,
  buildSpecificationDocument,
  deterministicCritiqueAndRefine,
  synthesizeUmlDraftFromIdea,
  type SpecGenerationLogEntry,
  type SpecRefinementRound,
  type SpecificationDocument,
} from './uml_spec_doc';
import {
  applyLlmUxPostTidy,
  applyLlmUxPrePlan,
  buildDeterministicUxPrePlan,
  buildGridBoardWidgets,
  formatUxPlanSummary,
  isGridBoardIdea,
  runDeterministicUxPostTidy,
  type UxLayoutPlan,
  type UxPostTidyResult,
} from './qt_ux_expert';
import {
  applyLlmVisualVerification,
  applyVisualWidgetFixes,
  buildDevFbHttpPayload,
  buildDeterministicVisualReport,
  publishDevFbFrame,
  renderFb1SnapshotDataUrl,
  type VisualVerificationResult,
} from './visual_fb_verifier';
import {
  composePeerContext,
  createSpecialistBlackboard,
  markArtifactsProduced,
  recordHandoff,
  type SpecialistArtifactKind,
  type SpecialistBlackboard,
  type SpecialistHandoff,
} from './specialist_bus';
import {
  appendDebugLog,
  type PipelineDebugLogEntry,
  type PipelineDebugLogLevel,
} from './pipeline_debug_log';
import {
  buildExistingSpecContextSummary,
  runSpecReviewAndRewrite,
  type SpecQueryRewriteResult,
} from './spec_query_rewrite';

export type PipelineStageId =
  | 'init'
  | 'spec_review'
  | 'uml_draft'
  | 'uml_critique'
  | 'ux_pre_layout'
  | 'ui_synthesize'
  | 'logic_synthesize'
  | 'ux_post_tidy'
  | 'data_synthesize'
  | 'visual_verify'
  | 'multimedia_architect'
  | 'edge_compute_architect'
  | 'materialize';

export interface PipelineStageStatus {
  /** Unique slot ID when executing a custom ordered team roster. */
  slotId?: string;
  /** Zero-based position in the executed slot list. */
  slotIndex?: number;
  stage: PipelineStageId;
  label: string;
  state: 'running' | 'streaming' | 'done' | 'fallback' | 'aborted';
  detail: string;
  round?: number;
  step?: number;
  totalSteps?: number;
  model?: string;
  durationMs?: number;
}

export interface RecursivePipelineOptions {
  idea: string;
  config: Esp32BoardConfig;
  epocPlanet?: EpocPlanet;
  existingModel?: UmlModel;
  /** Optional existing SpecificationDocument carried forward as data when re-running the pipeline. */
  existingSpec?: SpecificationDocument | null;
  /** Legacy shorthand for uml_critique steps when stageSteps/pipelineSteps are omitted. */
  maxRounds?: number;
  /** Per-stage recursive step counts (used when pipelineSteps is omitted). */
  stageSteps?: Partial<StageRecursionConfig>;
  /** Custom ordered team roster supporting back-and-forth loops & per-step models. */
  pipelineSteps?: PipelineStepSlot[];
  /** Optional display name of the selected team (e.g. "Research", "UX", "All 3 Teams"). */
  teamLabel?: string;
  /** Optional vision-capable model override for /dev/fb visual verification. */
  visualModel?: string;
  useLlm?: boolean;
  /** Use streaming NDJSON route (/api/mc5d/ai-stream) for live thinking buffer. */
  streamThinking?: boolean;
  /** Override Ollama settings enableDebugLog flag for this run. */
  debugLog?: boolean;
  signal?: AbortSignal;
  onProgress?: (status: PipelineStageStatus) => void;
  onStreamEvent?: (stage: PipelineStageId, step: number, evt: AiStreamEvent) => void;
  onThinkingNote?: (stage: PipelineStageId, step: number, text: string) => void;
  onHandoff?: (handoff: SpecialistHandoff) => void;
  onDebugLog?: (entry: PipelineDebugLogEntry) => void;
}

export interface RecursivePipelineResult {
  model: UmlModel;
  spec: SpecificationDocument;
  bundle: MaterializedUmlBundle;
  specReview?: SpecQueryRewriteResult;
  uxPlan?: UxLayoutPlan;
  uxTidyReport?: UxPostTidyResult;
  visualReport?: VisualVerificationResult;
  handoffs: SpecialistHandoff[];
  debugLogEnabled: boolean;
  debugLogEntries: PipelineDebugLogEntry[];
  stages: PipelineStageStatus[];
  stageSteps: StageRecursionConfig;
  pipelineSteps: PipelineStepSlot[];
  usedLlmStages: number;
  modelLabel: string;
  aborted?: boolean;
}

export interface SingleRefineResult {
  model: UmlModel;
  spec: SpecificationDocument;
  roundLog: SpecRefinementRound;
}

const DEFAULT_STAGE_DISPLAY: Record<ConfigurableStageKey, string> = {
  uml_draft: 'UML Draft',
  uml_critique: 'Spec Critique',
  ux_pre_layout: 'UX Pre Layout',
  ui_synthesize: 'UI & Sensors',
  logic_synthesize: 'Lisp & Handlers',
  ux_post_tidy: 'UX Post Tidy',
  data_synthesize: '6NF Data',
  visual_verify: 'Visual Verify (/dev/fb)',
  multimedia_architect: 'Multimedia (P4)',
  edge_compute_architect: 'Edge Compute / EPOC',
};

function makeModelCompactJson(model: UmlModel): string {
  return JSON.stringify({
    name: model.name,
    classes: model.classes.map((c) => ({
      name: c.name,
      stereotype: c.stereotype,
      attrs: c.attributes.map((a) => `${a.name}:${a.type}=${a.initialValue}`),
      invariants: c.invariants,
      states: c.states?.map((s) => `${s.from}->${s.to}(${s.event})`),
    })),
    relations: model.relations.map((r) => `${r.fromId}->${r.toId}:${r.label}`),
    stories: (model.userStories ?? []).map((s) => s.text).slice(0, 6),
  }).slice(0, 1400);
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return err instanceof DOMException && err.name === 'AbortError';
}

function resolvePipelinePlan(opts: RecursivePipelineOptions): {
  activeSlots: PipelineStepSlot[];
  stageSteps: StageRecursionConfig;
} {
  if (opts.pipelineSteps && opts.pipelineSteps.length > 0) {
    const normalized = normalizePipelineSteps(opts.pipelineSteps);
    const expanded = expandStepsByIterations(normalized);
    const effective = expanded.length > 0 ? expanded : DEFAULT_PIPELINE_STEPS;
    return {
      activeSlots: effective,
      stageSteps: deriveStageStepsFromPipeline(effective),
    };
  }

  if (opts.stageSteps || opts.maxRounds !== undefined) {
    const steps = normalizeStageSteps({
      ...DEFAULT_STAGE_STEPS,
      ...(opts.maxRounds !== undefined ? { uml_critique: opts.maxRounds } : {}),
      ...(opts.stageSteps ?? {}),
    });
    return {
      activeSlots: buildPipelineStepsFromStageSteps(steps),
      stageSteps: steps,
    };
  }

  const saved = typeof window !== 'undefined' ? loadOllamaConfig() : null;
  if (saved?.pipelineSteps && saved.pipelineSteps.length > 0) {
    const normalized = normalizePipelineSteps(saved.pipelineSteps, saved.stageSteps);
    const expanded = expandStepsByIterations(normalized);
    const effective = expanded.length > 0 ? expanded : DEFAULT_PIPELINE_STEPS;
    return {
      activeSlots: effective,
      stageSteps: deriveStageStepsFromPipeline(effective),
    };
  }

  const fallbackSteps = normalizeStageSteps(saved?.stageSteps ?? DEFAULT_STAGE_STEPS);
  return {
    activeSlots: buildPipelineStepsFromStageSteps(fallbackSteps),
    stageSteps: fallbackSteps,
  };
}

/**
 * Runs a single UML critique & refinement round (streaming LLM when reachable,
 * otherwise deterministic contract/story hardening).
 */
export async function runSpecRefinementRound(opts: {
  model: UmlModel;
  config: Esp32BoardConfig;
  epocPlanet?: EpocPlanet;
  existingSpec?: SpecificationDocument | null;
  ideaPrompt?: string;
  roundNumber?: number;
  totalSteps?: number;
  modelOverride?: string;
  rewrittenQuery?: string;
  existingSpecBlock?: string;
  peerHandoffBlock?: string;
  peerArtifacts?: Record<string, unknown>;
  useLlm?: boolean;
  streamThinking?: boolean;
  signal?: AbortSignal;
  onStreamEvent?: (evt: AiStreamEvent) => void;
}): Promise<SingleRefineResult> {
  const {
    model,
    config,
    epocPlanet,
    existingSpec,
    ideaPrompt,
    modelOverride,
    rewrittenQuery,
    existingSpecBlock,
    peerHandoffBlock,
    peerArtifacts,
    useLlm = true,
    streamThinking = false,
    signal,
    onStreamEvent,
  } = opts;
  const round = opts.roundNumber ?? (existingSpec?.rounds.length ?? 0) + 1;
  const compiledBefore = compileUmlToScheme(model, config);
  const specBefore =
    existingSpec ?? buildSpecificationDocument(model, compiledBefore, config, { ideaPrompt, epocPlanet });
  const digest = buildSpecGroundingDigest(specBefore);
  const openQuestions = specBefore.rounds[specBefore.rounds.length - 1]?.openQuestions ?? [];

  let nextModel = model;
  let roundLog: SpecRefinementRound;

  if (useLlm && !signal?.aborted) {
    try {
      const prompt = `Audit and refine UML Specification "${model.name}" (round ${round}${opts.totalSteps ? `/${opts.totalSteps}` : ''}). Split compounded datum+factum user stories, add missing safety/fail-closed transitions and Corriveau invariants, and rate readiness 0-100.`;
      const ctx = {
        appName: model.name,
        chip: config.chip,
        profile: config.profile,
        specDigest: digest,
        round,
        step: round,
        totalSteps: opts.totalSteps,
        openQuestions,
        modelJson: makeModelCompactJson(model),
        ...(rewrittenQuery ? { rewrittenQuery } : {}),
        ...(existingSpecBlock ? { existingSpecBlock } : {}),
        ...(peerHandoffBlock ? { peerHandoffBlock } : {}),
        ...(peerArtifacts ? { peerArtifacts } : {}),
      };
      const resp = streamThinking
        ? await requestMc5dAiStream('uml_critique', prompt, ctx, {
            signal,
            modelOverride,
            onEvent: onStreamEvent,
          })
        : await requestMc5dAiAssist('uml_critique', prompt, ctx, {
            signal,
            modelOverride,
          });
      const applied = applyLlmUmlCritique(resp.data, model, compiledBefore, round, resp.model);
      nextModel = applied.model;
      roundLog = applied.roundLog;
    } catch (err) {
      if (isAbortError(err, signal)) throw err;
      const fallback = deterministicCritiqueAndRefine(model, compiledBefore, round);
      nextModel = fallback.model;
      roundLog = fallback.roundLog;
    }
  } else {
    const fallback = deterministicCritiqueAndRefine(model, compiledBefore, round);
    nextModel = fallback.model;
    roundLog = fallback.roundLog;
  }

  const compiledAfter = compileUmlToScheme(nextModel, config);
  const priorReopenHistory = existingSpec?.reopenHistory ? [...existingSpec.reopenHistory] : [];
  if (existingSpec?.status === 'contract_sealed' && existingSpec.contractSeal) {
    priorReopenHistory.push({
      fromVersion: existingSpec.version,
      previousSealCrc32: existingSpec.contractSeal.crc32,
      reason: `Refinement round ${round} applied (${roundLog.source})`,
      reopenedBy: roundLog.model ?? roundLog.source,
      reopenedAt: roundLog.timestamp,
    });
  }
  const rounds = [...(existingSpec?.rounds ?? []), roundLog];
  let refineLogs = appendSpecGenerationLog(existingSpec?.generationLogs, {
    level: roundLog.source === 'llm' ? 'out' : 'info',
    stage: 'uml_critique',
    actor: roundLog.model ? `ollama:${roundLog.model}` : roundLog.source,
    message: `Refinement round ${round}: ${roundLog.summary}`,
    detail: `score=${roundLog.score}%, ratified=${roundLog.ratified}, +inv=${roundLog.addedInvariants}, +states=${roundLog.addedStates}, +stories=${roundLog.addedStories}${roundLog.resolvedIssues.length ? ` | resolved=${roundLog.resolvedIssues.join('; ')}` : ''}${roundLog.openQuestions.length ? ` | open=${roundLog.openQuestions.join('; ')}` : ''}`,
    timestamp: roundLog.timestamp,
  });
  const spec = buildSpecificationDocument(nextModel, compiledAfter, config, {
    ideaPrompt: ideaPrompt ?? existingSpec?.ideaPrompt ?? model.description,
    epocPlanet,
    rounds,
    version: (existingSpec?.version ?? 0) + 1,
    previousId: existingSpec?.id,
    reopenHistory: priorReopenHistory,
    generationLogs: refineLogs,
    status: 'open_spec',
    contractSeal: null,
    quorum: {
      humanApproved: false,
      humanSigner: null,
      humanApprovedAt: null,
      aiApproved: roundLog.ratified,
      aiSigner: roundLog.ratified ? (roundLog.model ? `ollama:${roundLog.model}` : 'cqnl-verifier') : null,
      aiApprovedAt: roundLog.ratified ? roundLog.timestamp : null,
      quorumReached: false,
    },
  });

  return { model: nextModel, spec, roundLog };
}

/**
 * Full end-to-end recursive pipeline executing the user's custom ordered step
 * roster (supporting back-and-forth expert loops & per-step model assignment),
 * live thinking buffer streaming, and a visual verifier LLM pass on HTTP /dev/fb1.
 */
export async function runRecursiveAppPipeline(
  opts: RecursivePipelineOptions
): Promise<RecursivePipelineResult> {
  const {
    idea,
    config,
    epocPlanet,
    existingModel,
    existingSpec = null,
    useLlm = true,
    streamThinking = true,
    signal,
    onProgress,
    onStreamEvent,
    onThinkingNote,
    onHandoff,
    onDebugLog,
  } = opts;

  const savedCfg = typeof window !== 'undefined' ? loadOllamaConfig() : null;
  const debugLogEnabled = opts.debugLog ?? (savedCfg?.enableDebugLog === true);
  const { activeSlots, stageSteps } = resolvePipelinePlan(opts);
  const visualModelOverride = (opts.visualModel ?? savedCfg?.visualModel ?? '').trim() || undefined;
  const trimmedIdea =
    idea.trim() ||
    existingSpec?.ideaPrompt ||
    existingModel?.description ||
    existingModel?.name ||
    'Interactive ESP32 Sensor App';
  const boardGameMode =
    isGridBoardIdea(trimmedIdea) ||
    isGridBoardIdea(existingModel?.name ?? '') ||
    isGridBoardIdea(existingSpec?.title ?? '');
  const existingSpecBlock = buildExistingSpecContextSummary(existingSpec);
  const priorReopenHistory = existingSpec?.reopenHistory ? [...existingSpec.reopenHistory] : [];
  if (existingSpec?.status === 'contract_sealed' && existingSpec.contractSeal) {
    priorReopenHistory.push({
      fromVersion: existingSpec.version,
      previousSealCrc32: existingSpec.contractSeal.crc32,
      reason: `Full () -> UML Spec -> 5D pipeline re-run with revision query: "${trimmedIdea.slice(0, 120)}"`,
      reopenedBy: savedCfg?.model ? `ollama:${savedCfg.model}` : 'pipeline-revision',
      reopenedAt: new Date().toISOString(),
    });
  }
  let specReview: SpecQueryRewriteResult | undefined;

  const stages: PipelineStageStatus[] = [];
  let debugLogEntries: PipelineDebugLogEntry[] = [];
  let specGenerationLogs: SpecGenerationLogEntry[] = existingSpec?.generationLogs
    ? [...existingSpec.generationLogs]
    : [];
  let usedLlmStages = 0;
  let lastModelLabel = 'deterministic-fallback';
  let aborted = false;

  const logDebug = (
    level: PipelineDebugLogLevel,
    stage: string,
    message: string,
    meta?: { slotId?: string; model?: string; detail?: string; durationMs?: number }
  ) => {
    specGenerationLogs = appendSpecGenerationLog(specGenerationLogs, {
      level,
      stage,
      actor: meta?.model ? `ollama:${meta.model}` : 'pipeline',
      slotId: meta?.slotId,
      message,
      detail: meta?.detail,
      durationMs: meta?.durationMs,
    });
    if (!debugLogEnabled) return;
    debugLogEntries = appendDebugLog(debugLogEntries, level, stage, message, meta);
    onDebugLog?.(debugLogEntries[debugLogEntries.length - 1]);
  };

  const formatErr = (err: unknown): string =>
    err instanceof Error ? err.message : String(err);

  const emit = (s: PipelineStageStatus) => {
    const idx = stages.findIndex((x) =>
      s.slotId && x.slotId
        ? x.slotId === s.slotId
        : x.stage === s.stage && x.step === s.step && x.round === s.round
    );
    if (idx >= 0) stages[idx] = s;
    else stages.push(s);
    onProgress?.(s);
  };

  const callStage = async (
    slot: PipelineStepSlot,
    slotIndex: number,
    step: number,
    totalSteps: number,
    label: string,
    prompt: string,
    context: Parameters<typeof requestMc5dAiStream>[2],
    modelOverride?: string
  ) => {
    const t0 = Date.now();
    const activeModel = modelOverride ?? savedCfg?.model;
    const slotNotes = slot.notes?.trim();
    const effectivePrompt = slotNotes
      ? `${prompt}\n\n[MEMBER NOTES — ${label}]: ${slotNotes}`
      : prompt;
    const groundedContext = {
      ...(context ?? {}),
      ...(specReview?.cqnlQuery && !context?.rewrittenQuery
        ? { rewrittenQuery: specReview.cqnlQuery }
        : {}),
      ...(existingSpecBlock && !context?.existingSpecBlock
        ? { existingSpecBlock }
        : {}),
      ...(slotNotes ? { stepNotes: slotNotes } : {}),
    };
    logDebug('info', slot.stage, `Requesting LLM pass ${step}/${totalSteps}`, {
      slotId: slot.id,
      model: activeModel,
      detail: slotNotes ? `[notes: ${slotNotes}] ${prompt.slice(0, 600)}` : prompt.slice(0, 600),
    });
    if (slotNotes) {
      onThinkingNote?.(slot.stage, step, `[notes] ${slotNotes}`);
    }
    if (streamThinking) {
      let tokenBuf = '';
      const resp = await requestMc5dAiStream(slot.stage, effectivePrompt, groundedContext, {
        signal,
        modelOverride,
        enableThinking: savedCfg?.enableThinkingStream !== false,
        onEvent: (evt) => {
          onStreamEvent?.(slot.stage, step, evt);
          if (evt.type === 'token') {
            tokenBuf += evt.text;
          }
          if (evt.type === 'thinking' || evt.type === 'token') {
            emit({
              slotId: slot.id,
              slotIndex,
              stage: slot.stage,
              label,
              state: 'streaming',
              step,
              totalSteps,
              round: slot.stage === 'uml_critique' ? step : undefined,
              model: activeModel,
              detail:
                evt.type === 'thinking'
                  ? `Thinking locally on pass ${step}/${totalSteps}…`
                  : `Streaming JSON output (${step}/${totalSteps})…`,
              durationMs: Date.now() - t0,
            });
          }
        },
      });
      const dur = Date.now() - t0;
      logDebug('out', slot.stage, `LLM stream completed in ${dur}ms`, {
        slotId: slot.id,
        model: resp.model,
        durationMs: dur,
        detail: (tokenBuf || JSON.stringify(resp.data ?? {})).slice(0, 800),
      });
      return resp;
    }
    const resp = await requestMc5dAiAssist(slot.stage, effectivePrompt, groundedContext, { signal, modelOverride });
    const dur = Date.now() - t0;
    logDebug('out', slot.stage, `LLM response received in ${dur}ms`, {
      slotId: slot.id,
      model: resp.model,
      durationMs: dur,
      detail: JSON.stringify(resp.data ?? {}).slice(0, 800),
    });
    return resp;
  };

  // Pre-compute per-stage occurrence totals for clean (k/N) badges
  const totalByStage: Partial<Record<ConfigurableStageKey, number>> = {};
  for (const s of activeSlots) {
    totalByStage[s.stage] = (totalByStage[s.stage] ?? 0) + 1;
  }
  const seenByStage: Partial<Record<ConfigurableStageKey, number>> = {};

  // Stage 0: () preset anchor
  const initDetail = `Anchored to ${config.chip ?? 'esp32_s3'} · ${config.profile}${opts.teamLabel ? ` · Team: ${opts.teamLabel}` : ''} · ${activeSlots.length} step(s)${existingSpec ? ` · revising Spec v${existingSpec.version}` : ''}${boardGameMode ? ' · 3×3 board detected' : ''}`;
  emit({
    slotId: '__init__',
    slotIndex: -2,
    stage: 'init',
    label: '() Preset',
    state: 'done',
    step: 1,
    totalSteps: 1,
    detail: initDetail,
  });
  logDebug('info', 'init', initDetail, {
    slotId: '__init__',
    detail: `Team: ${activeSlots.map((s) => `${s.stage}${s.model ? `(${s.model})` : ''}${s.notes ? '[notes]' : ''}`).join(' -> ')}${existingSpec ? ` | existingSpec="${existingSpec.title}" v${existingSpec.version}` : ''}`,
  });

  // Shared mutable state carried across ANY custom ordered / looping specialist sequence
  let currentModel: UmlModel =
    existingModel && existingModel.classes.length > 0
      ? existingModel
      : synthesizeUmlDraftFromIdea(trimmedIdea, config);
  let draftSource: 'llm' | 'fallback' = 'fallback';
  let compiled = compileUmlToScheme(currentModel, config);
  let spec = buildSpecificationDocument(currentModel, compiled, config, {
    ideaPrompt: trimmedIdea,
    epocPlanet,
    rounds: existingSpec ? [...existingSpec.rounds] : [],
    version: existingSpec?.version ?? 1,
    previousId: existingSpec?.id,
    reopenHistory: priorReopenHistory,
  });
  let baseBundle = materializeUmlToStudio5d(currentModel, config);
  let aggregated = aggregateUmlUserStories(currentModel.userStories ?? []);
  let fallbackBundle = synthesizeFallbackFromStories(currentModel, baseBundle, aggregated, config);
  let specDigest = buildSpecGroundingDigest(spec);

  const ensureBoardWidgets = (widgets: QtCanvasWidget[]): QtCanvasWidget[] => {
    if (!boardGameMode) return widgets;
    const buttonCount = widgets.filter((w) => w.qtClass === 'QPushButton').length;
    if (widgets.length >= 9 && buttonCount >= 9) return widgets;
    return buildGridBoardWidgets(config, `${currentModel.name} ${trimmedIdea}`);
  };

  let uxPlan: UxLayoutPlan = buildDeterministicUxPrePlan(
    config,
    currentModel.name || trimmedIdea,
    ensureBoardWidgets(fallbackBundle.widgets)
  );
  let uxPlanSummary = formatUxPlanSummary(uxPlan);
  let finalWidgets: QtCanvasWidget[] = ensureBoardWidgets(fallbackBundle.widgets);
  let finalLispLoop = fallbackBundle.lispCode;
  let finalHandlers: QtLispHandler[] = fallbackBundle.handlers ?? [];
  let uxTidyReport: UxPostTidyResult | undefined;
  let finalAtoms: NormalizedAtom6nf[] = fallbackBundle.atoms6nf ?? [];
  let visualReport: VisualVerificationResult | undefined;

  const refreshSpecGrounding = () => {
    compiled = compileUmlToScheme(currentModel, config);
    spec = buildSpecificationDocument(currentModel, compiled, config, {
      ideaPrompt: trimmedIdea,
      epocPlanet,
      rounds: spec.rounds,
      version: spec.version,
      previousId: existingSpec?.id ?? spec.id,
      reopenHistory: priorReopenHistory,
      generationLogs: specGenerationLogs,
    });
    baseBundle = materializeUmlToStudio5d(currentModel, config);
    aggregated = aggregateUmlUserStories(currentModel.userStories ?? []);
    fallbackBundle = synthesizeFallbackFromStories(currentModel, baseBundle, aggregated, config);
    specDigest = buildSpecGroundingDigest(spec);
  };

  // Track whether any downstream model edits already ran so refreshing UML keeps them
  let uiCustomized = false;
  let logicCustomized = false;
  let dataCustomized = false;

  // Dedicated 8×7 specialist blackboard & handoff tracker
  const board: SpecialistBlackboard = createSpecialistBlackboard(trimmedIdea, config);
  const syncBoard = () => {
    board.umlModel = currentModel;
    board.spec = spec;
    board.specDigest = specDigest;
    board.uxPlan = uxPlan;
    board.widgets = finalWidgets;
    board.lispLoop = finalLispLoop;
    board.handlers = finalHandlers;
    board.uxTidyReport = uxTidyReport;
    board.atoms6nf = finalAtoms;
    board.visualReport = visualReport;
  };
  syncBoard();

  let lastProducer: ConfigurableStageKey | 'init' = 'init';
  const emitHandoff = (
    from: ConfigurableStageKey | 'init',
    to: ConfigurableStageKey | 'materialize',
    artifacts: SpecialistArtifactKind[],
    summary: string,
    slotId?: string
  ) => {
    const h = recordHandoff(board, from, to, artifacts, summary, slotId);
    onHandoff?.(h);
    logDebug('info', to, `Handoff #${h.seq}: ${from} -> ${to}`, {
      slotId,
      detail: `artifacts=[${artifacts.join(', ')}] · ${summary}`,
    });
  };

  // Stage 0.5: Front-door Spec Review & Human→CQNL Query Rewrite (when revising an existing spec)
  if (existingSpec && !aborted) {
    const revStart = Date.now();
    emit({
      slotId: '__spec_review__',
      slotIndex: -1,
      stage: 'spec_review',
      label: 'Spec Review & CQNL',
      state: 'running',
      step: 1,
      totalSteps: 1,
      model: savedCfg?.model,
      detail: `Reviewing Spec "${existingSpec.title}" v${existingSpec.version} & rewriting query into CQNL…`,
    });
    logDebug('info', 'spec_review', `Reviewing existing Spec "${existingSpec.title}" v${existingSpec.version} before full pipeline revision`, {
      slotId: '__spec_review__',
      model: savedCfg?.model,
      detail: `Human query: ${trimmedIdea.slice(0, 200)}`,
    });
    try {
      const reviewResp = await runSpecReviewAndRewrite({
        action: 'pipeline',
        humanQuery: trimmedIdea,
        spec: existingSpec,
        config,
        widgets: finalWidgets,
        handlers: finalHandlers,
        lispCode: finalLispLoop,
        atomCount: finalAtoms.length,
        useLlm,
        streamThinking,
        signal,
        onStreamEvent: (evt) => {
          onStreamEvent?.('spec_review', 1, evt);
          if (evt.type === 'thinking' || evt.type === 'token') {
            emit({
              slotId: '__spec_review__',
              slotIndex: -1,
              stage: 'spec_review',
              label: 'Spec Review & CQNL',
              state: 'streaming',
              step: 1,
              totalSteps: 1,
              model: savedCfg?.model,
              detail:
                evt.type === 'thinking'
                  ? 'Reviewing existing spec invariants & open questions…'
                  : 'Rewriting human query into CQNL revision query…',
              durationMs: Date.now() - revStart,
            });
          }
        },
      });
      specReview = reviewResp.result;
      if (reviewResp.result.source === 'llm') {
        usedLlmStages += 1;
        if (reviewResp.result.model) lastModelLabel = reviewResp.result.model;
        logDebug('out', 'spec_review', `LLM rewrote query for full pipeline revision (Spec v${existingSpec.version})`, {
          slotId: '__spec_review__',
          model: reviewResp.result.model,
          detail: reviewResp.result.cqnlQuery.slice(0, 400),
        });
      } else {
        if (reviewResp.errorMessage) {
          logDebug('error', 'spec_review', `Spec review LLM unavailable; used deterministic CQNL rewrite: ${reviewResp.errorMessage}`, {
            slotId: '__spec_review__',
            model: savedCfg?.model,
          });
        } else {
          logDebug('out', 'spec_review', `Deterministic CQNL rewrite prepared for Spec v${existingSpec.version}`, {
            slotId: '__spec_review__',
            detail: reviewResp.result.cqnlQuery.slice(0, 400),
          });
        }
        onThinkingNote?.('spec_review', 1, `[${reviewResp.result.source}] ${reviewResp.result.cqnlQuery}`);
      }
      emit({
        slotId: '__spec_review__',
        slotIndex: -1,
        stage: 'spec_review',
        label: 'Spec Review & CQNL',
        state: reviewResp.result.source === 'llm' ? 'done' : 'fallback',
        step: 1,
        totalSteps: 1,
        model: reviewResp.result.model ?? savedCfg?.model,
        durationMs: Date.now() - revStart,
        detail: `v${existingSpec.version} -> v${existingSpec.version + 1} · ${reviewResp.result.invariantsToHonor.length} invariants · ${reviewResp.result.source}`,
      });
      const firstStage = activeSlots[0]?.stage ?? 'materialize';
      emitHandoff(
        'init',
        firstStage,
        ['spec_digest'],
        `Spec Review (v${existingSpec.version}) rewrote human query -> CQNL: ${reviewResp.result.cqnlQuery.slice(0, 140)}`,
        '__spec_review__'
      );
    } catch (err) {
      if (isAbortError(err, signal)) {
        aborted = true;
        logDebug('error', 'spec_review', 'Aborted by user during Spec Review.', { slotId: '__spec_review__' });
        emit({
          slotId: '__spec_review__',
          slotIndex: -1,
          stage: 'spec_review',
          label: 'Spec Review & CQNL',
          state: 'aborted',
          step: 1,
          totalSteps: 1,
          detail: 'Stopped by user.',
        });
      }
    }
  }

  // Execute every enabled specialist slot in the user's exact custom order
  for (let slotIndex = 0; slotIndex < activeSlots.length && !aborted; slotIndex += 1) {
    if (signal?.aborted) {
      aborted = true;
      logDebug('error', 'pipeline', 'Pipeline aborted by caller signal before slot start.');
      break;
    }

    const slot = activeSlots[slotIndex];
    const step = (seenByStage[slot.stage] ?? 0) + 1;
    seenByStage[slot.stage] = step;
    const totalSteps = totalByStage[slot.stage] ?? 1;
    const baseLabel = slot.label?.trim() || DEFAULT_STAGE_DISPLAY[slot.stage];
    const label = totalSteps > 1 && !slot.label?.trim() ? `${baseLabel} (${step}/${totalSteps})` : baseLabel;
    const stepModel =
      slot.model?.trim() ||
      (slot.stage === 'visual_verify' ? visualModelOverride : undefined);
    const activeDisplayModel = stepModel ?? savedCfg?.model;
    const t0 = Date.now();

    syncBoard();
    const peerCtx = composePeerContext(slot.stage, board);
    const incomingArtifacts = Array.from(
      new Set(peerCtx.activePeers.flatMap((p) => p.artifacts))
    );
    emitHandoff(
      lastProducer,
      slot.stage,
      incomingArtifacts,
      peerCtx.activePeers.length > 0
        ? `Received context from ${peerCtx.activePeers.map((p) => p.from).join(', ')}`
        : 'Lead pass bootstrapping from user idea & board config',
      slot.id
    );

    if (slot.stage === 'uml_draft') {
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        step,
        totalSteps,
        model: activeDisplayModel,
        detail:
          step === 1
            ? 'Drafting classes, states, invariants, and Datum/Factum/Qualia stories…'
            : `Revising UML draft pass ${step}/${totalSteps} from current spec & feedback…`,
      });

      if (useLlm) {
        try {
          const resp = await callStage(
            slot,
            slotIndex,
            step,
            totalSteps,
            label,
            step === 1
              ? `Design an executable UML 2.x model with classes, relations, state transitions, Corriveau invariants, and humanist user stories (datum, factum, qualia) for: "${trimmedIdea}".`
              : `Deepen and refine pass ${step}/${totalSteps} of the UML model for "${trimmedIdea}". Improve state completeness, class responsibilities, and datum/factum/qualia clarity based on prior critique.`,
            {
              appName: currentModel.name,
              chip: config.chip,
              profile: config.profile,
              step,
              totalSteps,
              specDigest: step > 1 || peerCtx.activePeers.length > 0 ? specDigest : undefined,
              priorOutput: step > 1 ? makeModelCompactJson(currentModel) : undefined,
              peerHandoffBlock: peerCtx.promptBlock,
              peerArtifacts: peerCtx.structured,
              epocSummary: epocPlanet
                ? `${epocPlanet.specialists.filter((s) => s.enabled).length} EPOC specialists active`
                : 'default single-lane ()',
            },
            stepModel
          );
          currentModel = applyLlmUmlDraft(resp.data, currentModel);
          refreshSpecGrounding();
          if (!uiCustomized) finalWidgets = ensureBoardWidgets(fallbackBundle.widgets);
          if (!logicCustomized) {
            finalLispLoop = fallbackBundle.lispCode;
            finalHandlers = fallbackBundle.handlers ?? [];
          }
          if (!dataCustomized) finalAtoms = fallbackBundle.atoms6nf ?? [];
          draftSource = 'llm';
          usedLlmStages += 1;
          lastModelLabel = resp.model;
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'done',
            step,
            totalSteps,
            model: resp.model,
            durationMs: Date.now() - t0,
            detail: `${currentModel.classes.length} classes · ${currentModel.userStories?.length ?? 0} stories via ${resp.model}`,
          });
        } catch (err) {
          if (isAbortError(err, signal)) {
            aborted = true;
            logDebug('error', slot.stage, 'Aborted by user during UML draft.', { slotId: slot.id, model: activeDisplayModel });
            emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user; keeping current draft.' });
            break;
          }
          logDebug('error', slot.stage, `LLM failed; using deterministic draft: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
          onThinkingNote?.(
            slot.stage,
            step,
            `[fallback] Ollama unavailable or returned invalid JSON — using deterministic qualia draft (${currentModel.classes.length} classes).`
          );
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'fallback',
            step,
            totalSteps,
            model: activeDisplayModel,
            durationMs: Date.now() - t0,
            detail: `${currentModel.classes.length} classes · ${currentModel.userStories?.length ?? 0} stories (deterministic draft)`,
          });
        }
      } else {
        logDebug('out', slot.stage, `Offline deterministic UML draft "${currentModel.name}" (${currentModel.classes.length} classes).`, { slotId: slot.id });
        onThinkingNote?.(slot.stage, step, `[offline] Synthesized deterministic UML model "${currentModel.name}".`);
        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: 'fallback',
          step,
          totalSteps,
          durationMs: Date.now() - t0,
          detail: `${currentModel.classes.length} classes · ${currentModel.userStories?.length ?? 0} stories (offline draft)`,
        });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['uml_model', 'spec_digest']);
      lastProducer = slot.stage;
      continue;
    }

    if (slot.stage === 'uml_critique') {
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        round: step,
        step,
        totalSteps,
        model: activeDisplayModel,
        detail: `Re-engaging ${draftSource === 'llm' ? 'LLM' : 'refiner'} to audit invariants, edge states, and qualia splits…`,
      });

      try {
        const refined = await runSpecRefinementRound({
          model: currentModel,
          config,
          epocPlanet,
          existingSpec: spec,
          ideaPrompt: trimmedIdea,
          roundNumber: spec.rounds.length + 1,
          totalSteps,
          modelOverride: stepModel,
          rewrittenQuery: specReview?.cqnlQuery,
          existingSpecBlock: existingSpecBlock || undefined,
          peerHandoffBlock: peerCtx.promptBlock,
          peerArtifacts: peerCtx.structured,
          useLlm,
          streamThinking,
          signal,
          onStreamEvent: (evt) => {
            onStreamEvent?.('uml_critique', step, evt);
            if (evt.type === 'thinking' || evt.type === 'token') {
              emit({
                slotId: slot.id,
                slotIndex,
                stage: slot.stage,
                label,
                state: 'streaming',
                round: step,
                step,
                totalSteps,
                model: activeDisplayModel,
                detail: evt.type === 'thinking' ? `Auditing invariants (pass ${step})…` : 'Streaming critique JSON…',
                durationMs: Date.now() - t0,
              });
            }
          },
        });
        currentModel = refined.model;
        spec = refined.spec;
        compiled = compileUmlToScheme(currentModel, config);
        baseBundle = materializeUmlToStudio5d(currentModel, config);
        aggregated = aggregateUmlUserStories(currentModel.userStories ?? []);
        fallbackBundle = synthesizeFallbackFromStories(currentModel, baseBundle, aggregated, config);
        specDigest = buildSpecGroundingDigest(spec);
        if (!uiCustomized) finalWidgets = ensureBoardWidgets(fallbackBundle.widgets);

        board.critiqueNotes = {
          score: spec.ratificationScore,
          ratified: refined.roundLog.ratified,
          summary: refined.roundLog.summary,
          openQuestions: refined.roundLog.openQuestions ?? [],
          resolvedIssues: refined.roundLog.resolvedIssues ?? [],
        };

        if (refined.roundLog.source === 'llm') {
          usedLlmStages += 1;
          if (refined.roundLog.model) lastModelLabel = refined.roundLog.model;
          logDebug('out', slot.stage, `Critique round ${step}: score ${spec.ratificationScore}% (${refined.roundLog.ratified ? 'ratified' : 'open'})`, {
            slotId: slot.id,
            model: refined.roundLog.model ?? activeDisplayModel,
            detail: refined.roundLog.summary,
          });
        } else {
          if (useLlm) {
            logDebug('error', slot.stage, `Critique LLM unavailable; deterministic refiner used.`, {
              slotId: slot.id,
              model: activeDisplayModel,
              detail: refined.roundLog.summary,
            });
          } else {
            logDebug('out', slot.stage, `Offline critique round ${step}: score ${spec.ratificationScore}%`, {
              slotId: slot.id,
              detail: refined.roundLog.summary,
            });
          }
          onThinkingNote?.('uml_critique', step, `[fallback] ${refined.roundLog.summary}`);
        }

        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: refined.roundLog.source === 'llm' ? 'done' : 'fallback',
          round: step,
          step,
          totalSteps,
          model: refined.roundLog.model ?? activeDisplayModel,
          durationMs: Date.now() - t0,
          detail: `Score ${spec.ratificationScore}% ${spec.ratified ? '· RATIFIED' : '· refining'}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          logDebug('error', slot.stage, 'Aborted by user during Spec Critique.', { slotId: slot.id, model: activeDisplayModel });
          emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', round: step, step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user.' });
          break;
        }
        logDebug('error', slot.stage, `Spec Critique error: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['uml_model', 'spec_digest', 'critique_notes']);
      lastProducer = slot.stage;
      continue;
    }

    if (slot.stage === 'ux_pre_layout') {
      uxPlan = buildDeterministicUxPrePlan(
        config,
        `${currentModel.name} ${trimmedIdea}`,
        finalWidgets
      );
      uxPlanSummary = formatUxPlanSummary(uxPlan);

      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        step,
        totalSteps,
        model: activeDisplayModel,
        detail: 'Planning visual hierarchy, safe margins, touch targets & element zones…',
      });

      if (useLlm) {
        try {
          const preResp = await callStage(
            slot,
            slotIndex,
            step,
            totalSteps,
            label,
            step === 1
              ? `Define the Designer/UX layout blueprint (theme, density, zones, safe margins, touch targets, and ordered Qt<T> elements) for "${currentModel.name}" (${trimmedIdea}).`
              : `Refine UX layout plan pass ${step}/${totalSteps} for "${currentModel.name}" to improve clarity, touch ergonomics, and sensor/button grouping.`,
            {
              appName: currentModel.name,
              chip: config.chip,
              profile: config.profile,
              specDigest,
              widgets: finalWidgets,
              uxPlanJson: uxPlanSummary,
              peerHandoffBlock: peerCtx.promptBlock,
              peerArtifacts: peerCtx.structured,
              step,
              totalSteps,
            },
            stepModel
          );
          uxPlan = applyLlmUxPrePlan(preResp.data, uxPlan, preResp.model);
          uxPlanSummary = formatUxPlanSummary(uxPlan);
          usedLlmStages += 1;
          lastModelLabel = preResp.model;
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'done',
            step,
            totalSteps,
            model: preResp.model,
            durationMs: Date.now() - t0,
            detail: `${uxPlan.theme} · ${uxPlan.zones.length} zones · ${uxPlan.elements.length} elements via ${preResp.model}`,
          });
        } catch (err) {
          if (isAbortError(err, signal)) {
            aborted = true;
            logDebug('error', slot.stage, 'Aborted by user during UX Pre Layout.', { slotId: slot.id, model: activeDisplayModel });
            emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user.' });
            break;
          }
          logDebug('error', slot.stage, `UX Pre Layout LLM failed; using deterministic plan: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
          onThinkingNote?.('ux_pre_layout', step, `[fallback] ${uxPlan.rationale}`);
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'fallback',
            step,
            totalSteps,
            model: activeDisplayModel,
            durationMs: Date.now() - t0,
            detail: `${uxPlan.theme} · ${uxPlan.density} · ${uxPlan.minTouchHeight}px touch (deterministic UX plan)`,
          });
        }
      } else {
        logDebug('out', slot.stage, `Offline deterministic UX plan (${uxPlan.theme}/${uxPlan.density}, ${uxPlan.elements.length} elements).`, { slotId: slot.id });
        onThinkingNote?.('ux_pre_layout', step, `[offline] ${uxPlan.rationale}`);
        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: 'fallback',
          step,
          totalSteps,
          durationMs: Date.now() - t0,
          detail: `${uxPlan.theme} · ${uxPlan.density} · ${uxPlan.zones.length} zones`,
        });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['ux_plan']);
      lastProducer = slot.stage;
      continue;
    }

    if (slot.stage === 'ui_synthesize') {
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        step,
        totalSteps,
        model: activeDisplayModel,
        detail: 'Synthesizing Qt<T> layout and native sensor/actuator bindings from UX plan & Spec…',
      });

      if (useLlm) {
        try {
          const uiResp = await callStage(
            slot,
            slotIndex,
            step,
            totalSteps,
            label,
            step === 1
              ? `Generate Qt<T> widgets and valid CQNL native partId sensor/actuator bindings for "${currentModel.name}" (${trimmedIdea}) following the Designer/UX Pre-Layout plan and Specification Document.`
              : `Refine pass ${step}/${totalSteps}: improve spacing, ensure every required grid cell / label / button is visible, avoid overlap, honor bezel bounds, and verify partId bindings for "${currentModel.name}".`,
            {
              appName: currentModel.name,
              chip: config.chip,
              profile: config.profile,
              widgets: finalWidgets,
              specDigest,
              uxPlanJson: uxPlanSummary,
              peerHandoffBlock: peerCtx.promptBlock,
              peerArtifacts: peerCtx.structured,
              step,
              totalSteps,
              priorOutput: JSON.stringify(
                finalWidgets.map((w) => ({
                  id: w.id,
                  qtClass: w.qtClass,
                  label: w.label,
                  x: w.x,
                  y: w.y,
                  w: w.w,
                  h: w.h,
                  partId: w.partId,
                }))
              ).slice(0, 1400),
            },
            stepModel
          );
          const norm = normalizeAiAppBundle(uiResp.data, config.profile);
          if (norm.widgets.length > 0) {
            if (
              boardGameMode &&
              norm.widgets.filter((w) => w.qtClass === 'QPushButton').length < 9
            ) {
              // Small local models occasionally omit the 3x3 board buttons — keep the guaranteed grid!
              finalWidgets = ensureBoardWidgets(finalWidgets);
              logDebug('info', 'ui_synthesize', `Board guard preserved 3x3 grid (${finalWidgets.length} widgets); LLM returned ${norm.widgets.length}.`, { slotId: slot.id, model: uiResp.model });
              onThinkingNote?.(
                'ui_synthesize',
                step,
                `[guard] ${uiResp.model} returned only ${norm.widgets.length} widget(s) without a 3×3 button grid — preserved complete 3×3 board layout.`
              );
            } else {
              finalWidgets = norm.widgets;
              uiCustomized = true;
            }
          }
          usedLlmStages += 1;
          lastModelLabel = uiResp.model;
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'done',
            step,
            totalSteps,
            model: uiResp.model,
            durationMs: Date.now() - t0,
            detail: `${finalWidgets.length} widgets bound via ${uiResp.model}`,
          });
        } catch (err) {
          if (isAbortError(err, signal)) {
            aborted = true;
            logDebug('error', slot.stage, 'Aborted by user during UI synthesis.', { slotId: slot.id, model: activeDisplayModel });
            emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user.' });
            break;
          }
          logDebug('error', slot.stage, `UI LLM failed; kept Spec-synthesized widgets: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
          onThinkingNote?.('ui_synthesize', step, `[fallback] Kept ${finalWidgets.length} Spec-synthesized Qt<T> widgets.`);
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'fallback',
            step,
            totalSteps,
            model: activeDisplayModel,
            durationMs: Date.now() - t0,
            detail: `${finalWidgets.length} widgets synthesized from Spec bindings`,
          });
        }
      } else {
        finalWidgets = ensureBoardWidgets(finalWidgets);
        logDebug('out', slot.stage, `Offline UI synthesis bound ${finalWidgets.length} widgets.`, { slotId: slot.id });
        onThinkingNote?.('ui_synthesize', step, `[offline] Bound ${finalWidgets.length} widgets from Spec matrix.`);
        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: 'fallback',
          step,
          totalSteps,
          durationMs: Date.now() - t0,
          detail: `${finalWidgets.length} widgets synthesized from Spec bindings`,
        });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['widgets']);
      lastProducer = slot.stage;
      continue;
    }

    if (slot.stage === 'logic_synthesize') {
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        step,
        totalSteps,
        model: activeDisplayModel,
        detail: 'Compounding Spec + UI into runnable CQNL Lisp loop and handlers…',
      });

      if (useLlm) {
        try {
          const logicResp = await callStage(
            slot,
            slotIndex,
            step,
            totalSteps,
            label,
            step === 1
              ? `Generate a runnable integer CQNL Lisp loop and reactive widget handlers for "${currentModel.name}", honoring all Factum invariants and Qualia feedback from the Spec.`
              : `Refine pass ${step}/${totalSteps}: verify pure integer VM ops, wire missing widget events, and tighten Lisp loop for "${currentModel.name}".`,
            {
              appName: currentModel.name,
              chip: config.chip,
              profile: config.profile,
              widgets: finalWidgets,
              specDigest,
              currentLisp: finalLispLoop,
              peerHandoffBlock: peerCtx.promptBlock,
              peerArtifacts: peerCtx.structured,
              step,
              totalSteps,
            },
            stepModel
          );
          const data = (logicResp.data ?? {}) as Record<string, unknown>;
          if (typeof data.lispLoop === 'string' && data.lispLoop.trim()) {
            finalLispLoop = data.lispLoop.trim();
            logicCustomized = true;
          } else if (typeof data.lispCode === 'string' && data.lispCode.trim()) {
            finalLispLoop = data.lispCode.trim();
            logicCustomized = true;
          }
          if (Array.isArray(data.handlers) && data.handlers.length > 0) {
            finalHandlers = data.handlers.slice(0, 14).map((h) => normalizeAiSingleHandler(h, finalWidgets));
            logicCustomized = true;
          }
          usedLlmStages += 1;
          lastModelLabel = logicResp.model;
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'done',
            step,
            totalSteps,
            model: logicResp.model,
            durationMs: Date.now() - t0,
            detail: `${finalHandlers.length} handlers + Lisp loop via ${logicResp.model}`,
          });
        } catch (err) {
          if (isAbortError(err, signal)) {
            aborted = true;
            logDebug('error', slot.stage, 'Aborted by user during Lisp & Handlers synthesis.', { slotId: slot.id, model: activeDisplayModel });
            emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user.' });
            break;
          }
          logDebug('error', slot.stage, `Logic LLM failed; kept deterministic Lisp & handlers: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
          onThinkingNote?.('logic_synthesize', step, `[fallback] Retained ${finalHandlers.length} deterministic handlers and Lisp loop.`);
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'fallback',
            step,
            totalSteps,
            model: activeDisplayModel,
            durationMs: Date.now() - t0,
            detail: `${finalHandlers.length} handlers + Lisp synthesized deterministically`,
          });
        }
      } else {
        logDebug('out', slot.stage, `Offline Lisp & Handlers synthesis (${finalHandlers.length} handlers).`, { slotId: slot.id });
        onThinkingNote?.('logic_synthesize', step, `[offline] Compiled ${finalHandlers.length} reactive handlers + Lisp loop.`);
        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: 'fallback',
          step,
          totalSteps,
          durationMs: Date.now() - t0,
          detail: `${finalHandlers.length} handlers + Lisp synthesized deterministically`,
        });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['lisp_loop', 'handlers']);
      lastProducer = slot.stage;
      continue;
    }

    if (slot.stage === 'ux_post_tidy') {
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        step,
        totalSteps,
        model: activeDisplayModel,
        detail: 'Tidying bounds, overlaps, labels, touch targets & handler wiring…',
      });

      const deterministicTidy = runDeterministicUxPostTidy(config, finalWidgets, finalHandlers, uxPlan);
      finalWidgets = deterministicTidy.widgets;
      uxTidyReport = deterministicTidy;

      if (useLlm) {
        try {
          const handlersSummary = finalHandlers
            .slice(0, 14)
            .map((h) => `#${h.widgetId}.${h.event}->${h.targetState}`)
            .join(', ');
          const tidyResp = await callStage(
            slot,
            slotIndex,
            step,
            totalSteps,
            label,
            `Perform UX tidy-up on "${currentModel.name}" (pass ${step}/${totalSteps}). Polish concise labels, accent hierarchy, touch sizing, preserve intentional grid layouts, and flag unwired controls.`,
            {
              appName: currentModel.name,
              chip: config.chip,
              profile: config.profile,
              widgets: finalWidgets,
              uxPlanJson: uxPlanSummary,
              handlersSummary,
              currentLisp: finalLispLoop.slice(0, 600),
              specDigest,
              peerHandoffBlock: peerCtx.promptBlock,
              peerArtifacts: peerCtx.structured,
              step,
              totalSteps,
            },
            stepModel
          );
          uxTidyReport = applyLlmUxPostTidy(tidyResp.data, deterministicTidy, config, finalHandlers, tidyResp.model);
          finalWidgets = uxTidyReport.widgets;
          usedLlmStages += 1;
          lastModelLabel = tidyResp.model;
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'done',
            step,
            totalSteps,
            model: tidyResp.model,
            durationMs: Date.now() - t0,
            detail: `UX ${uxTidyReport.scoreBefore}%→${uxTidyReport.scoreAfter}% · ${uxTidyReport.changedCount} polish edit(s) via ${tidyResp.model}`,
          });
        } catch (err) {
          if (isAbortError(err, signal)) {
            aborted = true;
            logDebug('error', slot.stage, 'Aborted by user during UX Post Tidy.', { slotId: slot.id, model: activeDisplayModel });
            emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user.' });
            break;
          }
          logDebug('error', slot.stage, `UX Post Tidy LLM failed; kept deterministic tidy: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
          onThinkingNote?.('ux_post_tidy', step, `[fallback] ${deterministicTidy.summary}`);
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'fallback',
            step,
            totalSteps,
            model: activeDisplayModel,
            durationMs: Date.now() - t0,
            detail: `UX ${deterministicTidy.scoreBefore}%→${deterministicTidy.scoreAfter}% · ${deterministicTidy.changedCount} tidy fix(es)`,
          });
        }
      } else {
        logDebug('out', slot.stage, `Offline UX Post Tidy: ${deterministicTidy.scoreBefore}%->${deterministicTidy.scoreAfter}%`, { slotId: slot.id, detail: deterministicTidy.summary });
        onThinkingNote?.('ux_post_tidy', step, `[offline] ${deterministicTidy.summary}`);
        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: 'fallback',
          step,
          totalSteps,
          durationMs: Date.now() - t0,
          detail: `UX ${deterministicTidy.scoreBefore}%→${deterministicTidy.scoreAfter}% · ${deterministicTidy.changedCount} tidy fix(es)`,
        });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['widgets', 'ux_tidy']);
      lastProducer = slot.stage;
      continue;
    }

    if (slot.stage === 'data_synthesize') {
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        step,
        totalSteps,
        model: activeDisplayModel,
        detail: 'Compounding Spec + UI + Logic into normalized 6NF persistence atoms…',
      });

      if (useLlm) {
        try {
          const dataResp = await callStage(
            slot,
            slotIndex,
            step,
            totalSteps,
            label,
            step === 1
              ? `Generate 4 to 8 normalized 6NF atomic tuples capturing Datum inputs, Factum state/rules, and Qualia preferences for "${currentModel.name}".`
              : `Audit pass ${step}/${totalSteps}: ensure every atom is strictly irreducible (1 fact per tuple) and covers all Spec Datum/Factum/Qualia entities.`,
            {
              appName: currentModel.name,
              chip: config.chip,
              profile: config.profile,
              widgets: finalWidgets,
              specDigest,
              currentLisp: finalLispLoop,
              peerHandoffBlock: peerCtx.promptBlock,
              peerArtifacts: peerCtx.structured,
              step,
              totalSteps,
              priorOutput: JSON.stringify(finalAtoms).slice(0, 1000),
            },
            stepModel
          );
          const dataObj = (dataResp.data ?? {}) as Record<string, unknown>;
          const parsed = normalizeAiAtoms(dataObj.atoms ?? dataObj.atoms6nf ?? dataResp.data);
          if (parsed.length > 0) {
            finalAtoms = parsed;
            dataCustomized = true;
          }
          usedLlmStages += 1;
          lastModelLabel = dataResp.model;
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'done',
            step,
            totalSteps,
            model: dataResp.model,
            durationMs: Date.now() - t0,
            detail: `${finalAtoms.length} 6NF atoms via ${dataResp.model}`,
          });
        } catch (err) {
          if (isAbortError(err, signal)) {
            aborted = true;
            logDebug('error', slot.stage, 'Aborted by user during 6NF synthesis.', { slotId: slot.id, model: activeDisplayModel });
            emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user.' });
            break;
          }
          logDebug('error', slot.stage, `6NF Data LLM failed; kept deterministic atoms: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
          onThinkingNote?.('data_synthesize', step, `[fallback] Kept ${finalAtoms.length} deterministic 6NF atoms.`);
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'fallback',
            step,
            totalSteps,
            model: activeDisplayModel,
            durationMs: Date.now() - t0,
            detail: `${finalAtoms.length} 6NF atoms synthesized from Datum/Factum/Qualia`,
          });
        }
      } else {
        logDebug('out', slot.stage, `Offline 6NF synthesis emitted ${finalAtoms.length} atoms.`, { slotId: slot.id });
        onThinkingNote?.('data_synthesize', step, `[offline] Emitted ${finalAtoms.length} normalized 6NF atoms.`);
        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: 'fallback',
          step,
          totalSteps,
          durationMs: Date.now() - t0,
          detail: `${finalAtoms.length} 6NF atoms synthesized from Datum/Factum/Qualia`,
        });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['atoms_6nf']);
      lastProducer = slot.stage;
      continue;
    }

    if (slot.stage === 'visual_verify') {
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'running',
        step,
        totalSteps,
        model: activeDisplayModel,
        detail: 'Rasterizing /dev/fb1 snapshot & publishing over HTTP /api/devfb…',
      });

      const fb1Frame = buildFb1FrameData(config, finalWidgets, currentModel.name, 0);
      const snap = renderFb1SnapshotDataUrl(config, finalWidgets, currentModel.name, '0');
      const httpPayload = buildDevFbHttpPayload(
        config,
        finalWidgets,
        fb1Frame,
        currentModel.name,
        '0',
        snap?.dataUrl
      );
      const httpUrl = (await publishDevFbFrame(httpPayload)) ?? '/api/devfb';
      const baseline = buildDeterministicVisualReport(config, finalWidgets, fb1Frame, {
        pngDataUrl: snap?.dataUrl,
        httpUrl,
      });
      board.fb1Summary = `${httpPayload.width}x${httpPayload.height} ${httpPayload.shape} (${httpPayload.driver}) · ${finalWidgets.length} widgets at ${httpUrl}`;
      const hasDownstreamPeer = slotIndex < activeSlots.length - 1;

      if (useLlm) {
        try {
          const fbReportJson = JSON.stringify({
            screen: `${httpPayload.width}x${httpPayload.height} ${httpPayload.shape} (${httpPayload.driver})`,
            verdict: baseline.verdict,
            score: baseline.score,
            issues: baseline.issues,
            widgets: httpPayload.widgets,
          }).slice(0, 1500);

          const vResp = await callStage(
            slot,
            slotIndex,
            step,
            totalSteps,
            label,
            `Visually inspect /dev/fb1 (${httpPayload.width}x${httpPayload.height} ${httpPayload.shape}) exposed at ${httpUrl}. Identify clipped, overlapping, unreadable, missing grid/labels, or cramped controls and propose concrete widgetFixes coordinates/sizes.`,
            {
              appName: currentModel.name,
              chip: config.chip,
              profile: config.profile,
              widgets: finalWidgets,
              specDigest,
              fbReportJson,
              fbImageBase64: stepModel ? snap?.base64 : undefined,
              fbHttpUrl: httpUrl,
              peerHandoffBlock: peerCtx.promptBlock,
              peerArtifacts: peerCtx.structured,
              step,
              totalSteps,
            },
            stepModel
          );

          visualReport = applyLlmVisualVerification(
            vResp.data,
            baseline,
            vResp.model,
            Boolean(stepModel && snap?.base64)
          );
          usedLlmStages += 1;
          lastModelLabel = vResp.model;
          if (visualReport.fixes.length > 0 && hasDownstreamPeer) {
            finalWidgets = applyVisualWidgetFixes(finalWidgets, visualReport.fixes, config);
            logDebug('info', 'visual_verify', `Applied ${visualReport.fixes.length} widget fix(es) for downstream peer.`, { slotId: slot.id, model: vResp.model });
            onThinkingNote?.(
              'visual_verify',
              step,
              `[auto-fix] Applied ${visualReport.fixes.length} widget coordinate/size fix(es) for downstream specialist.`
            );
          }
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'done',
            step,
            totalSteps,
            model: vResp.model,
            durationMs: Date.now() - t0,
            detail: `${visualReport.verdict.toUpperCase()} (${visualReport.score}%) · ${visualReport.issues.length} issue(s) via ${vResp.model}`,
          });
        } catch (err) {
          if (isAbortError(err, signal)) {
            aborted = true;
            logDebug('error', slot.stage, 'Aborted by user during /dev/fb verification.', { slotId: slot.id, model: activeDisplayModel });
            emit({ slotId: slot.id, slotIndex, stage: slot.stage, label, state: 'aborted', step, totalSteps, model: activeDisplayModel, detail: 'Stopped by user.' });
            break;
          }
          visualReport = baseline;
          if (baseline.fixes.length > 0 && hasDownstreamPeer) {
            finalWidgets = applyVisualWidgetFixes(finalWidgets, baseline.fixes, config);
            logDebug('info', 'visual_verify', `Applied ${baseline.fixes.length} deterministic /dev/fb fix(es) for downstream peer.`, { slotId: slot.id });
          }
          logDebug('error', slot.stage, `Visual verifier LLM failed; used deterministic /dev/fb check: ${formatErr(err)}`, { slotId: slot.id, model: activeDisplayModel });
          onThinkingNote?.('visual_verify', step, `[fallback] ${baseline.summary}`);
          emit({
            slotId: slot.id,
            slotIndex,
            stage: slot.stage,
            label,
            state: 'fallback',
            step,
            totalSteps,
            model: activeDisplayModel,
            durationMs: Date.now() - t0,
            detail: `${baseline.verdict.toUpperCase()} (${baseline.score}%) · ${baseline.issues.length} issue(s) (deterministic /dev/fb check)`,
          });
        }
      } else {
        visualReport = baseline;
        if (baseline.fixes.length > 0 && hasDownstreamPeer) {
          finalWidgets = applyVisualWidgetFixes(finalWidgets, baseline.fixes, config);
        }
        logDebug('out', slot.stage, `Offline /dev/fb verify: ${baseline.verdict.toUpperCase()} (${baseline.score}%)`, { slotId: slot.id, detail: baseline.summary });
        onThinkingNote?.('visual_verify', step, `[offline] ${baseline.summary}`);
        emit({
          slotId: slot.id,
          slotIndex,
          stage: slot.stage,
          label,
          state: 'fallback',
          step,
          totalSteps,
          durationMs: Date.now() - t0,
          detail: `${baseline.verdict.toUpperCase()} (${baseline.score}%) · ${baseline.issues.length} issue(s)`,
        });
      }
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['fb_frame', 'visual_report']);
      lastProducer = slot.stage;
    }

    if (slot.stage === 'multimedia_architect') {
      const t0 = Date.now();
      const summary =
        config.chip === 'esp32_p4'
          ? `P4 media plan: ${config.profile} · double-buffered PSRAM /dev/fb1 (PPA 2D-DMA) · MIPI-CSI/ISP -> H.264/JPEG`
          : `Media plan (${config.chip ?? 'esp32_s3'}): ${config.profile} · software/strip DMA fallback (no P4 MIPI-CSI/H.264)`;
      board.mediaPipelineSummary = summary;
      logDebug('out', slot.stage, summary, { slotId: slot.id });
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'fallback',
        step,
        totalSteps,
        durationMs: Date.now() - t0,
        detail: summary,
      });
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['media_pipeline']);
      lastProducer = slot.stage;
    }

    if (slot.stage === 'edge_compute_architect') {
      const t0 = Date.now();
      const summary =
        config.chip === 'esp32_p4'
          ? `P4 EPOC plan: 8-slot 44:16:4 bus · HP0/HP1/LP0 cores · PIE SIMD ×8 · PSRAM arenas isolated${config.companionC6 ? ' · C6 hosted SDIO' : ''}`
          : `EPOC plan (${config.chip ?? 'esp32_s3'}): classic 4-slot 44:16:4 bus`;
      board.edgeComputeSummary = summary;
      board.epocPlanetSummary = config.chip === 'esp32_p4' ? 'p4_edge_compute_planet (6 slots, bind8)' : 'quad_planet (4 slots, bind4)';
      logDebug('out', slot.stage, summary, { slotId: slot.id });
      emit({
        slotId: slot.id,
        slotIndex,
        stage: slot.stage,
        label,
        state: 'fallback',
        step,
        totalSteps,
        durationMs: Date.now() - t0,
        detail: summary,
      });
      syncBoard();
      markArtifactsProduced(board, slot.stage, ['edge_compute_plan', 'epoc_planet_plan']);
      lastProducer = slot.stage;
    }
  }

  // Final Materialization into Studio 5D
  const finalSource: 'llm' | 'fallback' = usedLlmStages > 0 ? 'llm' : 'fallback';
  const finalBundle = applyEnrichedBundleToMaterialized(
    baseBundle,
    {
      appName: currentModel.name,
      summary: spec.executiveSummary,
      lispLoop: finalLispLoop,
      widgets: finalWidgets,
      handlers: finalHandlers,
      atoms6nf: finalAtoms,
    },
    aggregated,
    finalSource,
    finalSource === 'llm' ? lastModelLabel : undefined
  );

  const matDetail = `${aborted ? 'Stopped early · ' : ''}Loaded "${finalBundle.appName}" (${finalWidgets.length} UI · ${finalHandlers.length} HDL · ${finalAtoms.length} 6NF${existingSpec ? ` · Spec v${existingSpec.version + 1}` : ''}${visualReport ? ` · FB ${visualReport.score}%` : ''})`;
  const producedKinds = Object.keys(board.lastProducerByArtifact) as SpecialistArtifactKind[];
  emitHandoff(lastProducer, 'materialize', producedKinds, matDetail, '__materialize__');
  logDebug('out', 'materialize', matDetail, {
    slotId: '__materialize__',
    model: finalSource === 'llm' ? lastModelLabel : 'deterministic-fallback',
    detail: `usedLlmStages=${usedLlmStages}, handoffs=${board.handoffs.length}, specVersion=${existingSpec ? existingSpec.version + 1 : spec.version}`,
  });

  compiled = compileUmlToScheme(currentModel, config);
  spec = buildSpecificationDocument(currentModel, compiled, config, {
    ideaPrompt: trimmedIdea,
    epocPlanet,
    rounds: spec.rounds,
    version: existingSpec ? existingSpec.version + 1 : spec.version,
    previousId: existingSpec?.id ?? spec.id,
    reopenHistory: priorReopenHistory,
    generationLogs: specGenerationLogs,
  });

  emit({
    slotId: '__materialize__',
    slotIndex: activeSlots.length,
    stage: 'materialize',
    label: 'Studio 5D',
    state: aborted ? 'aborted' : 'done',
    step: 1,
    totalSteps: 1,
    detail: matDetail,
  });

  return {
    model: currentModel,
    spec,
    bundle: finalBundle,
    specReview,
    uxPlan,
    uxTidyReport,
    visualReport,
    handoffs: board.handoffs,
    debugLogEnabled,
    debugLogEntries,
    stages,
    stageSteps,
    pipelineSteps: activeSlots,
    usedLlmStages,
    modelLabel: finalSource === 'llm' ? lastModelLabel : 'deterministic-fallback',
    aborted,
  };
}
