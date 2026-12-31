/**
 * Recursive Staged Generative Pipeline:
 *
 *   () -> Idea -> UML Draft (1..N) -> UML Critique/Ratify (1..N)
 *      -> UI & Sensors (1..N) -> Lisp & Handlers (1..N) -> 6NF Data (1..N)
 *      -> Visual Verifier /dev/fb (1..N) -> Studio 5D
 *
 * Each stage executes its own dedicated local Ollama LLM call (optionally
 * repeated for its configured recursive step count), compounding previous
 * outputs and streaming live thinking/output tokens into the progress modal.
 * If Ollama is offline or a stage fails, that stage falls back cleanly to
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
  DEFAULT_STAGE_STEPS,
  loadOllamaConfig,
  normalizeStageSteps,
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
  applyLlmUmlCritique,
  applyLlmUmlDraft,
  buildSpecGroundingDigest,
  buildSpecificationDocument,
  deterministicCritiqueAndRefine,
  synthesizeUmlDraftFromIdea,
  type SpecRefinementRound,
  type SpecificationDocument,
} from './uml_spec_doc';
import {
  applyLlmUxPostTidy,
  applyLlmUxPrePlan,
  buildDeterministicUxPrePlan,
  formatUxPlanSummary,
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

export type PipelineStageId =
  | 'init'
  | 'uml_draft'
  | 'uml_critique'
  | 'ux_pre_layout'
  | 'ui_synthesize'
  | 'logic_synthesize'
  | 'ux_post_tidy'
  | 'data_synthesize'
  | 'visual_verify'
  | 'materialize';

export interface PipelineStageStatus {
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
  /** Legacy shorthand for uml_critique steps when stageSteps is omitted. */
  maxRounds?: number;
  /** Per-stage recursive step counts (1–5 per stage). */
  stageSteps?: Partial<StageRecursionConfig>;
  /** Optional vision-capable model override for /dev/fb visual verification. */
  visualModel?: string;
  useLlm?: boolean;
  /** Use streaming NDJSON route (/api/mc5d/ai-stream) for live thinking buffer. */
  streamThinking?: boolean;
  signal?: AbortSignal;
  onProgress?: (status: PipelineStageStatus) => void;
  onStreamEvent?: (stage: PipelineStageId, step: number, evt: AiStreamEvent) => void;
  onThinkingNote?: (stage: PipelineStageId, step: number, text: string) => void;
}

export interface RecursivePipelineResult {
  model: UmlModel;
  spec: SpecificationDocument;
  bundle: MaterializedUmlBundle;
  uxPlan?: UxLayoutPlan;
  uxTidyReport?: UxPostTidyResult;
  visualReport?: VisualVerificationResult;
  stages: PipelineStageStatus[];
  stageSteps: StageRecursionConfig;
  usedLlmStages: number;
  modelLabel: string;
  aborted?: boolean;
}

export interface SingleRefineResult {
  model: UmlModel;
  spec: SpecificationDocument;
  roundLog: SpecRefinementRound;
}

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

function resolveSteps(opts: RecursivePipelineOptions): StageRecursionConfig {
  const saved = typeof window !== 'undefined' ? loadOllamaConfig().stageSteps : undefined;
  return normalizeStageSteps({
    ...DEFAULT_STAGE_STEPS,
    ...saved,
    ...(opts.maxRounds !== undefined ? { uml_critique: opts.maxRounds } : {}),
    ...(opts.stageSteps ?? {}),
  });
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
      };
      const resp = streamThinking
        ? await requestMc5dAiStream('uml_critique', prompt, ctx, { signal, onEvent: onStreamEvent })
        : await requestMc5dAiAssist('uml_critique', prompt, ctx, { signal });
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
  const spec = buildSpecificationDocument(nextModel, compiledAfter, config, {
    ideaPrompt: ideaPrompt ?? existingSpec?.ideaPrompt ?? model.description,
    epocPlanet,
    rounds,
    version: (existingSpec?.version ?? 0) + 1,
    previousId: existingSpec?.id,
    reopenHistory: priorReopenHistory,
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
 * Full end-to-end recursive pipeline with per-stage step counts, live thinking
 * buffer streaming, and a visual verifier LLM pass on HTTP-exposed /dev/fb1.
 */
export async function runRecursiveAppPipeline(
  opts: RecursivePipelineOptions
): Promise<RecursivePipelineResult> {
  const {
    idea,
    config,
    epocPlanet,
    existingModel,
    useLlm = true,
    streamThinking = true,
    signal,
    onProgress,
    onStreamEvent,
    onThinkingNote,
  } = opts;

  const savedCfg = typeof window !== 'undefined' ? loadOllamaConfig() : null;
  const stageSteps = resolveSteps(opts);
  const visualModelOverride = (opts.visualModel ?? savedCfg?.visualModel ?? '').trim() || undefined;
  const trimmedIdea = idea.trim() || existingModel?.description || existingModel?.name || 'Interactive ESP32 Sensor App';
  const stages: PipelineStageStatus[] = [];
  let usedLlmStages = 0;
  let lastModelLabel = 'deterministic-fallback';
  let aborted = false;

  const emit = (s: PipelineStageStatus) => {
    const idx = stages.findIndex((x) => x.stage === s.stage && x.step === s.step && x.round === s.round);
    if (idx >= 0) stages[idx] = s;
    else stages.push(s);
    onProgress?.(s);
  };

  const callStage = async (
    stage: PipelineStageId,
    step: number,
    totalSteps: number,
    label: string,
    mode:
      | 'uml_draft'
      | 'uml_critique'
      | 'ux_pre_layout'
      | 'ui_synthesize'
      | 'logic_synthesize'
      | 'ux_post_tidy'
      | 'data_synthesize'
      | 'visual_verify',
    prompt: string,
    context: Parameters<typeof requestMc5dAiStream>[2],
    modelOverride?: string
  ) => {
    const t0 = Date.now();
    if (streamThinking) {
      return requestMc5dAiStream(mode, prompt, context, {
        signal,
        modelOverride,
        enableThinking: savedCfg?.enableThinkingStream !== false,
        onEvent: (evt) => {
          onStreamEvent?.(stage, step, evt);
          if (evt.type === 'thinking' || evt.type === 'token') {
            emit({
              stage,
              label,
              state: 'streaming',
              step,
              totalSteps,
              round: stage === 'uml_critique' ? step : undefined,
              model: modelOverride ?? savedCfg?.model,
              detail:
                evt.type === 'thinking'
                  ? `Thinking locally on step ${step}/${totalSteps}…`
                  : `Streaming JSON output (${step}/${totalSteps})…`,
              durationMs: Date.now() - t0,
            });
          }
        },
      });
    }
    return requestMc5dAiAssist(mode, prompt, context, { signal, modelOverride });
  };

  // Stage 0: () preset anchor
  emit({
    stage: 'init',
    label: '() Preset',
    state: 'done',
    step: 1,
    totalSteps: 1,
    detail: `Anchored to ${config.chip ?? 'esp32_s3'} · ${config.profile} · steps ${stageSteps.uml_draft}/${stageSteps.uml_critique}/${stageSteps.ux_pre_layout}/${stageSteps.ui_synthesize}/${stageSteps.logic_synthesize}/${stageSteps.ux_post_tidy}/${stageSteps.data_synthesize}/${stageSteps.visual_verify}`,
  });

  // Stage 1: UML Draft (1..stageSteps.uml_draft)
  const baselineModel =
    existingModel && existingModel.classes.length > 0
      ? existingModel
      : synthesizeUmlDraftFromIdea(trimmedIdea, config);
  let currentModel = baselineModel;
  let draftSource: 'llm' | 'fallback' = 'fallback';

  for (let step = 1; step <= stageSteps.uml_draft; step += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    emit({
      stage: 'uml_draft',
      label: stageSteps.uml_draft > 1 ? `UML Draft (${step}/${stageSteps.uml_draft})` : 'UML Draft',
      state: 'running',
      step,
      totalSteps: stageSteps.uml_draft,
      detail:
        step === 1
          ? 'Drafting classes, states, invariants, and Datum/Factum/Qualia stories…'
          : `Refining UML draft pass ${step}/${stageSteps.uml_draft} from previous structure…`,
    });

    if (useLlm) {
      try {
        const resp = await callStage(
          'uml_draft',
          step,
          stageSteps.uml_draft,
          stageSteps.uml_draft > 1 ? `UML Draft (${step}/${stageSteps.uml_draft})` : 'UML Draft',
          'uml_draft',
          step === 1
            ? `Design an executable UML 2.x model with classes, relations, state transitions, Corriveau invariants, and humanist user stories (datum, factum, qualia) for: "${trimmedIdea}".`
            : `Deepen and refine pass ${step}/${stageSteps.uml_draft} of the UML model for "${trimmedIdea}". Improve state completeness, class responsibilities, and datum/factum/qualia clarity.`,
          {
            appName: currentModel.name,
            chip: config.chip,
            profile: config.profile,
            step,
            totalSteps: stageSteps.uml_draft,
            priorOutput: step > 1 ? makeModelCompactJson(currentModel) : undefined,
            epocSummary: epocPlanet
              ? `${epocPlanet.specialists.filter((s) => s.enabled).length} EPOC specialists active`
              : 'default single-lane ()',
          }
        );
        currentModel = applyLlmUmlDraft(resp.data, currentModel);
        draftSource = 'llm';
        usedLlmStages += 1;
        lastModelLabel = resp.model;
        emit({
          stage: 'uml_draft',
          label: stageSteps.uml_draft > 1 ? `UML Draft (${step}/${stageSteps.uml_draft})` : 'UML Draft',
          state: 'done',
          step,
          totalSteps: stageSteps.uml_draft,
          model: resp.model,
          durationMs: Date.now() - t0,
          detail: `${currentModel.classes.length} classes · ${currentModel.userStories?.length ?? 0} stories via ${resp.model}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          emit({
            stage: 'uml_draft',
            label: 'UML Draft',
            state: 'aborted',
            step,
            totalSteps: stageSteps.uml_draft,
            detail: 'Stopped by user; keeping current draft.',
          });
          break;
        }
        onThinkingNote?.(
          'uml_draft',
          step,
          `[fallback] Ollama unavailable or returned invalid JSON — using deterministic qualia draft (${currentModel.classes.length} classes).`
        );
        emit({
          stage: 'uml_draft',
          label: stageSteps.uml_draft > 1 ? `UML Draft (${step}/${stageSteps.uml_draft})` : 'UML Draft',
          state: 'fallback',
          step,
          totalSteps: stageSteps.uml_draft,
          durationMs: Date.now() - t0,
          detail: `${currentModel.classes.length} classes · ${currentModel.userStories?.length ?? 0} stories (deterministic qualia draft)`,
        });
        break;
      }
    } else {
      onThinkingNote?.('uml_draft', step, `[offline] Synthesized deterministic UML model "${currentModel.name}".`);
      emit({
        stage: 'uml_draft',
        label: stageSteps.uml_draft > 1 ? `UML Draft (${step}/${stageSteps.uml_draft})` : 'UML Draft',
        state: 'fallback',
        step,
        totalSteps: stageSteps.uml_draft,
        durationMs: Date.now() - t0,
        detail: `${currentModel.classes.length} classes · ${currentModel.userStories?.length ?? 0} stories (offline draft)`,
      });
    }
  }

  let compiled = compileUmlToScheme(currentModel, config);
  let spec = buildSpecificationDocument(currentModel, compiled, config, {
    ideaPrompt: trimmedIdea,
    epocPlanet,
    rounds: [],
  });

  // Stage 2: Recursive UML Critique / Refinement loop (1..stageSteps.uml_critique)
  for (let round = 1; round <= stageSteps.uml_critique && !aborted; round += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    const label = `Spec Critique (${round}/${stageSteps.uml_critique})`;
    emit({
      stage: 'uml_critique',
      label,
      state: 'running',
      round,
      step: round,
      totalSteps: stageSteps.uml_critique,
      detail: `Re-engaging ${draftSource === 'llm' ? 'LLM' : 'refiner'} to audit invariants, edge states, and qualia splits…`,
    });

    try {
      const refined = await runSpecRefinementRound({
        model: currentModel,
        config,
        epocPlanet,
        existingSpec: spec,
        ideaPrompt: trimmedIdea,
        roundNumber: round,
        totalSteps: stageSteps.uml_critique,
        useLlm,
        streamThinking,
        signal,
        onStreamEvent: (evt) => {
          onStreamEvent?.('uml_critique', round, evt);
          if (evt.type === 'thinking' || evt.type === 'token') {
            emit({
              stage: 'uml_critique',
              label,
              state: 'streaming',
              round,
              step: round,
              totalSteps: stageSteps.uml_critique,
              detail: evt.type === 'thinking' ? `Auditing invariants (round ${round})…` : `Streaming critique JSON…`,
              durationMs: Date.now() - t0,
            });
          }
        },
      });
      currentModel = refined.model;
      spec = refined.spec;

      if (refined.roundLog.source === 'llm') {
        usedLlmStages += 1;
        if (refined.roundLog.model) lastModelLabel = refined.roundLog.model;
      } else {
        onThinkingNote?.('uml_critique', round, `[fallback] ${refined.roundLog.summary}`);
      }

      emit({
        stage: 'uml_critique',
        label,
        state: refined.roundLog.source === 'llm' ? 'done' : 'fallback',
        round,
        step: round,
        totalSteps: stageSteps.uml_critique,
        model: refined.roundLog.model,
        durationMs: Date.now() - t0,
        detail: `Score ${spec.ratificationScore}% ${spec.ratified ? '· RATIFIED' : '· refining'}`,
      });

      if (spec.ratified && stageSteps.uml_critique <= 2) break;
    } catch (err) {
      if (isAbortError(err, signal)) {
        aborted = true;
        emit({ stage: 'uml_critique', label, state: 'aborted', round, step: round, totalSteps: stageSteps.uml_critique, detail: 'Stopped by user.' });
        break;
      }
    }
  }

  // Build deterministic base bundle from current UML model & stories
  const baseBundle = materializeUmlToStudio5d(currentModel, config);
  const aggregated = aggregateUmlUserStories(currentModel.userStories ?? []);
  const fallbackBundle = synthesizeFallbackFromStories(currentModel, baseBundle, aggregated, config);
  const specDigest = buildSpecGroundingDigest(spec);

  // Stage 2.5: Designer/UX Expert Pre-Layout (runs BEFORE UI & Sensors)
  let uxPlan: UxLayoutPlan = buildDeterministicUxPrePlan(
    config,
    currentModel.name || trimmedIdea,
    fallbackBundle.widgets
  );
  for (let step = 1; step <= stageSteps.ux_pre_layout && !aborted; step += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    const label =
      stageSteps.ux_pre_layout > 1 ? `UX Pre Layout (${step}/${stageSteps.ux_pre_layout})` : 'UX Pre Layout';
    emit({
      stage: 'ux_pre_layout',
      label,
      state: 'running',
      step,
      totalSteps: stageSteps.ux_pre_layout,
      detail: 'Planning visual hierarchy, safe margins, touch targets & element zones…',
    });

    if (useLlm) {
      try {
        const preResp = await callStage(
          'ux_pre_layout',
          step,
          stageSteps.ux_pre_layout,
          label,
          'ux_pre_layout',
          step === 1
            ? `Define the Designer/UX layout blueprint (theme, density, zones, safe margins, touch targets, and ordered Qt<T> elements) for "${currentModel.name}" before UI & Sensors synthesis.`
            : `Refine UX layout plan pass ${step}/${stageSteps.ux_pre_layout} for "${currentModel.name}" to improve clarity, touch ergonomics, and sensor grouping.`,
          {
            appName: currentModel.name,
            chip: config.chip,
            profile: config.profile,
            specDigest,
            widgets: fallbackBundle.widgets,
            uxPlanJson: formatUxPlanSummary(uxPlan),
            step,
            totalSteps: stageSteps.ux_pre_layout,
          }
        );
        uxPlan = applyLlmUxPrePlan(preResp.data, uxPlan, preResp.model);
        usedLlmStages += 1;
        lastModelLabel = preResp.model;
        emit({
          stage: 'ux_pre_layout',
          label,
          state: 'done',
          step,
          totalSteps: stageSteps.ux_pre_layout,
          model: preResp.model,
          durationMs: Date.now() - t0,
          detail: `${uxPlan.theme} · ${uxPlan.zones.length} zones · ${uxPlan.elements.length} elements via ${preResp.model}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          emit({ stage: 'ux_pre_layout', label, state: 'aborted', step, totalSteps: stageSteps.ux_pre_layout, detail: 'Stopped by user.' });
          break;
        }
        onThinkingNote?.('ux_pre_layout', step, `[fallback] ${uxPlan.rationale}`);
        emit({
          stage: 'ux_pre_layout',
          label,
          state: 'fallback',
          step,
          totalSteps: stageSteps.ux_pre_layout,
          durationMs: Date.now() - t0,
          detail: `${uxPlan.theme} · ${uxPlan.density} · ${uxPlan.minTouchHeight}px touch (deterministic UX plan)`,
        });
        break;
      }
    } else {
      onThinkingNote?.('ux_pre_layout', step, `[offline] ${uxPlan.rationale}`);
      emit({
        stage: 'ux_pre_layout',
        label,
        state: 'fallback',
        step,
        totalSteps: stageSteps.ux_pre_layout,
        durationMs: Date.now() - t0,
        detail: `${uxPlan.theme} · ${uxPlan.density} · ${uxPlan.zones.length} zones`,
      });
    }
  }
  const uxPlanSummary = formatUxPlanSummary(uxPlan);

  // Stage 3: UI & Sensor synthesis (1..stageSteps.ui_synthesize)
  let finalWidgets: QtCanvasWidget[] = fallbackBundle.widgets;
  for (let step = 1; step <= stageSteps.ui_synthesize && !aborted; step += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    const label = stageSteps.ui_synthesize > 1 ? `UI & Sensors (${step}/${stageSteps.ui_synthesize})` : 'UI & Sensors';
    emit({
      stage: 'ui_synthesize',
      label,
      state: 'running',
      step,
      totalSteps: stageSteps.ui_synthesize,
      detail: 'Synthesizing Qt<T> layout and native sensor/actuator bindings from UX plan & Spec…',
    });

    if (useLlm) {
      try {
        const uiResp = await callStage(
          'ui_synthesize',
          step,
          stageSteps.ui_synthesize,
          label,
          'ui_synthesize',
          step === 1
            ? `Generate Qt<T> widgets and valid CQNL native partId sensor/actuator bindings for "${currentModel.name}" following the Designer/UX Pre-Layout plan and Specification Document.`
            : `Refine pass ${step}/${stageSteps.ui_synthesize}: improve spacing, avoid overlap, honor round/rect bezel bounds, and verify partId bindings for "${currentModel.name}".`,
          {
            appName: currentModel.name,
            chip: config.chip,
            profile: config.profile,
            widgets: finalWidgets,
            specDigest,
            uxPlanJson: uxPlanSummary,
            step,
            totalSteps: stageSteps.ui_synthesize,
            priorOutput: JSON.stringify(finalWidgets.map((w) => ({ id: w.id, qtClass: w.qtClass, label: w.label, x: w.x, y: w.y, w: w.w, h: w.h, partId: w.partId }))).slice(0, 1200),
          }
        );
        const norm = normalizeAiAppBundle(uiResp.data, config.profile);
        if (norm.widgets.length > 0) finalWidgets = norm.widgets;
        usedLlmStages += 1;
        lastModelLabel = uiResp.model;
        emit({
          stage: 'ui_synthesize',
          label,
          state: 'done',
          step,
          totalSteps: stageSteps.ui_synthesize,
          model: uiResp.model,
          durationMs: Date.now() - t0,
          detail: `${finalWidgets.length} widgets bound via ${uiResp.model}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          emit({ stage: 'ui_synthesize', label, state: 'aborted', step, totalSteps: stageSteps.ui_synthesize, detail: 'Stopped by user.' });
          break;
        }
        onThinkingNote?.('ui_synthesize', step, `[fallback] Kept ${finalWidgets.length} Spec-synthesized Qt<T> widgets.`);
        emit({
          stage: 'ui_synthesize',
          label,
          state: 'fallback',
          step,
          totalSteps: stageSteps.ui_synthesize,
          durationMs: Date.now() - t0,
          detail: `${finalWidgets.length} widgets synthesized from Spec bindings`,
        });
        break;
      }
    } else {
      onThinkingNote?.('ui_synthesize', step, `[offline] Bound ${finalWidgets.length} widgets from Spec matrix.`);
      emit({
        stage: 'ui_synthesize',
        label,
        state: 'fallback',
        step,
        totalSteps: stageSteps.ui_synthesize,
        durationMs: Date.now() - t0,
        detail: `${finalWidgets.length} widgets synthesized from Spec bindings`,
      });
    }
  }

  // Stage 4: Logic (Lisp loop + reactive handlers) (1..stageSteps.logic_synthesize)
  let finalLispLoop = fallbackBundle.lispCode;
  let finalHandlers: QtLispHandler[] = fallbackBundle.handlers ?? [];
  for (let step = 1; step <= stageSteps.logic_synthesize && !aborted; step += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    const label = stageSteps.logic_synthesize > 1 ? `Lisp & Handlers (${step}/${stageSteps.logic_synthesize})` : 'Lisp & Handlers';
    emit({
      stage: 'logic_synthesize',
      label,
      state: 'running',
      step,
      totalSteps: stageSteps.logic_synthesize,
      detail: 'Compounding Spec + UI into runnable CQNL Lisp loop and handlers…',
    });

    if (useLlm) {
      try {
        const logicResp = await callStage(
          'logic_synthesize',
          step,
          stageSteps.logic_synthesize,
          label,
          'logic_synthesize',
          step === 1
            ? `Generate a runnable integer CQNL Lisp loop and reactive widget handlers for "${currentModel.name}", honoring all Factum invariants and Qualia feedback from the Spec.`
            : `Refine pass ${step}/${stageSteps.logic_synthesize}: verify pure integer VM ops, wire missing widget events, and tighten Lisp loop for "${currentModel.name}".`,
          {
            appName: currentModel.name,
            chip: config.chip,
            profile: config.profile,
            widgets: finalWidgets,
            specDigest,
            currentLisp: finalLispLoop,
            step,
            totalSteps: stageSteps.logic_synthesize,
          }
        );
        const data = (logicResp.data ?? {}) as Record<string, unknown>;
        if (typeof data.lispLoop === 'string' && data.lispLoop.trim()) {
          finalLispLoop = data.lispLoop.trim();
        } else if (typeof data.lispCode === 'string' && data.lispCode.trim()) {
          finalLispLoop = data.lispCode.trim();
        }
        if (Array.isArray(data.handlers) && data.handlers.length > 0) {
          finalHandlers = data.handlers.slice(0, 8).map((h) => normalizeAiSingleHandler(h, finalWidgets));
        }
        usedLlmStages += 1;
        lastModelLabel = logicResp.model;
        emit({
          stage: 'logic_synthesize',
          label,
          state: 'done',
          step,
          totalSteps: stageSteps.logic_synthesize,
          model: logicResp.model,
          durationMs: Date.now() - t0,
          detail: `${finalHandlers.length} handlers + Lisp loop via ${logicResp.model}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          emit({ stage: 'logic_synthesize', label, state: 'aborted', step, totalSteps: stageSteps.logic_synthesize, detail: 'Stopped by user.' });
          break;
        }
        onThinkingNote?.('logic_synthesize', step, `[fallback] Retained ${finalHandlers.length} deterministic handlers and Lisp loop.`);
        emit({
          stage: 'logic_synthesize',
          label,
          state: 'fallback',
          step,
          totalSteps: stageSteps.logic_synthesize,
          durationMs: Date.now() - t0,
          detail: `${finalHandlers.length} handlers + Lisp synthesized deterministically`,
        });
        break;
      }
    } else {
      onThinkingNote?.('logic_synthesize', step, `[offline] Compiled ${finalHandlers.length} reactive handlers + Lisp loop.`);
      emit({
        stage: 'logic_synthesize',
        label,
        state: 'fallback',
        step,
        totalSteps: stageSteps.logic_synthesize,
        durationMs: Date.now() - t0,
        detail: `${finalHandlers.length} handlers + Lisp synthesized deterministically`,
      });
    }
  }

  // Stage 4.5: Designer/UX Expert Post-Tidy (runs AFTER Lisp & Handlers)
  let uxTidyReport: UxPostTidyResult | undefined;
  for (let step = 1; step <= stageSteps.ux_post_tidy && !aborted; step += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    const label =
      stageSteps.ux_post_tidy > 1 ? `UX Post Tidy (${step}/${stageSteps.ux_post_tidy})` : 'UX Post Tidy';
    emit({
      stage: 'ux_post_tidy',
      label,
      state: 'running',
      step,
      totalSteps: stageSteps.ux_post_tidy,
      detail: 'Tidying bounds, overlaps, labels, touch targets & handler wiring…',
    });

    const deterministicTidy = runDeterministicUxPostTidy(config, finalWidgets, finalHandlers, uxPlan);
    finalWidgets = deterministicTidy.widgets;
    uxTidyReport = deterministicTidy;

    if (useLlm) {
      try {
        const handlersSummary = finalHandlers
          .slice(0, 12)
          .map((h) => `#${h.widgetId}.${h.event}->${h.targetState}`)
          .join(', ');
        const tidyResp = await callStage(
          'ux_post_tidy',
          step,
          stageSteps.ux_post_tidy,
          label,
          'ux_post_tidy',
          `Perform final UX tidy-up on "${currentModel.name}" after Lisp & Handlers wiring (pass ${step}/${stageSteps.ux_post_tidy}). Polish concise labels, accent hierarchy, touch sizing, and flag unwired controls.`,
          {
            appName: currentModel.name,
            chip: config.chip,
            profile: config.profile,
            widgets: finalWidgets,
            uxPlanJson: uxPlanSummary,
            handlersSummary,
            currentLisp: finalLispLoop.slice(0, 600),
            specDigest,
            step,
            totalSteps: stageSteps.ux_post_tidy,
          }
        );
        uxTidyReport = applyLlmUxPostTidy(tidyResp.data, deterministicTidy, config, finalHandlers, tidyResp.model);
        finalWidgets = uxTidyReport.widgets;
        usedLlmStages += 1;
        lastModelLabel = tidyResp.model;
        emit({
          stage: 'ux_post_tidy',
          label,
          state: 'done',
          step,
          totalSteps: stageSteps.ux_post_tidy,
          model: tidyResp.model,
          durationMs: Date.now() - t0,
          detail: `UX ${uxTidyReport.scoreBefore}%→${uxTidyReport.scoreAfter}% · ${uxTidyReport.changedCount} polish edit(s) via ${tidyResp.model}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          emit({ stage: 'ux_post_tidy', label, state: 'aborted', step, totalSteps: stageSteps.ux_post_tidy, detail: 'Stopped by user.' });
          break;
        }
        onThinkingNote?.('ux_post_tidy', step, `[fallback] ${deterministicTidy.summary}`);
        emit({
          stage: 'ux_post_tidy',
          label,
          state: 'fallback',
          step,
          totalSteps: stageSteps.ux_post_tidy,
          durationMs: Date.now() - t0,
          detail: `UX ${deterministicTidy.scoreBefore}%→${deterministicTidy.scoreAfter}% · ${deterministicTidy.changedCount} tidy fix(es)`,
        });
        break;
      }
    } else {
      onThinkingNote?.('ux_post_tidy', step, `[offline] ${deterministicTidy.summary}`);
      emit({
        stage: 'ux_post_tidy',
        label,
        state: 'fallback',
        step,
        totalSteps: stageSteps.ux_post_tidy,
        durationMs: Date.now() - t0,
        detail: `UX ${deterministicTidy.scoreBefore}%→${deterministicTidy.scoreAfter}% · ${deterministicTidy.changedCount} tidy fix(es)`,
      });
    }
  }

  // Stage 5: 6NF Data Atoms (1..stageSteps.data_synthesize)
  let finalAtoms: NormalizedAtom6nf[] = fallbackBundle.atoms6nf ?? [];
  for (let step = 1; step <= stageSteps.data_synthesize && !aborted; step += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    const label = stageSteps.data_synthesize > 1 ? `6NF Data (${step}/${stageSteps.data_synthesize})` : '6NF Data';
    emit({
      stage: 'data_synthesize',
      label,
      state: 'running',
      step,
      totalSteps: stageSteps.data_synthesize,
      detail: 'Compounding Spec + UI + Logic into normalized 6NF persistence atoms…',
    });

    if (useLlm) {
      try {
        const dataResp = await callStage(
          'data_synthesize',
          step,
          stageSteps.data_synthesize,
          label,
          'data_synthesize',
          step === 1
            ? `Generate 4 to 8 normalized 6NF atomic tuples capturing Datum inputs, Factum state/rules, and Qualia preferences for "${currentModel.name}".`
            : `Audit pass ${step}/${stageSteps.data_synthesize}: ensure every atom is strictly irreducible (1 fact per tuple) and covers all Spec Datum/Factum/Qualia entities.`,
          {
            appName: currentModel.name,
            chip: config.chip,
            profile: config.profile,
            widgets: finalWidgets,
            specDigest,
            currentLisp: finalLispLoop,
            step,
            totalSteps: stageSteps.data_synthesize,
            priorOutput: JSON.stringify(finalAtoms).slice(0, 1000),
          }
        );
        const dataObj = (dataResp.data ?? {}) as Record<string, unknown>;
        const parsed = normalizeAiAtoms(dataObj.atoms ?? dataObj.atoms6nf ?? dataResp.data);
        if (parsed.length > 0) finalAtoms = parsed;
        usedLlmStages += 1;
        lastModelLabel = dataResp.model;
        emit({
          stage: 'data_synthesize',
          label,
          state: 'done',
          step,
          totalSteps: stageSteps.data_synthesize,
          model: dataResp.model,
          durationMs: Date.now() - t0,
          detail: `${finalAtoms.length} 6NF atoms via ${dataResp.model}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          emit({ stage: 'data_synthesize', label, state: 'aborted', step, totalSteps: stageSteps.data_synthesize, detail: 'Stopped by user.' });
          break;
        }
        onThinkingNote?.('data_synthesize', step, `[fallback] Kept ${finalAtoms.length} deterministic 6NF atoms.`);
        emit({
          stage: 'data_synthesize',
          label,
          state: 'fallback',
          step,
          totalSteps: stageSteps.data_synthesize,
          durationMs: Date.now() - t0,
          detail: `${finalAtoms.length} 6NF atoms synthesized from Datum/Factum/Qualia`,
        });
        break;
      }
    } else {
      onThinkingNote?.('data_synthesize', step, `[offline] Emitted ${finalAtoms.length} normalized 6NF atoms.`);
      emit({
        stage: 'data_synthesize',
        label,
        state: 'fallback',
        step,
        totalSteps: stageSteps.data_synthesize,
        durationMs: Date.now() - t0,
        detail: `${finalAtoms.length} 6NF atoms synthesized from Datum/Factum/Qualia`,
      });
    }
  }

  // Stage 6: Visual Verifier LLM over /dev/fb1 + HTTP wrapper (1..stageSteps.visual_verify)
  let visualReport: VisualVerificationResult | undefined;
  for (let step = 1; step <= stageSteps.visual_verify && !aborted; step += 1) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const t0 = Date.now();
    const label =
      stageSteps.visual_verify > 1 ? `Visual Verify (${step}/${stageSteps.visual_verify})` : 'Visual Verify (/dev/fb)';
    emit({
      stage: 'visual_verify',
      label,
      state: 'running',
      step,
      totalSteps: stageSteps.visual_verify,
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
          'visual_verify',
          step,
          stageSteps.visual_verify,
          label,
          'visual_verify',
          `Visually inspect /dev/fb1 (${httpPayload.width}x${httpPayload.height} ${httpPayload.shape}) exposed at ${httpUrl}. Identify clipped, overlapping, unreadable, or cramped controls and propose concrete widgetFixes coordinates/sizes.`,
          {
            appName: currentModel.name,
            chip: config.chip,
            profile: config.profile,
            widgets: finalWidgets,
            specDigest,
            fbReportJson,
            fbImageBase64: visualModelOverride ? snap?.base64 : undefined,
            fbHttpUrl: httpUrl,
            step,
            totalSteps: stageSteps.visual_verify,
          },
          visualModelOverride
        );

        visualReport = applyLlmVisualVerification(
          vResp.data,
          baseline,
          vResp.model,
          Boolean(visualModelOverride && snap?.base64)
        );
        usedLlmStages += 1;
        lastModelLabel = vResp.model;
        if (visualReport.fixes.length > 0 && step < stageSteps.visual_verify) {
          finalWidgets = applyVisualWidgetFixes(finalWidgets, visualReport.fixes, config);
          onThinkingNote?.(
            'visual_verify',
            step,
            `[auto-fix] Applied ${visualReport.fixes.length} widget coordinate/size fix(es) before re-verifying.`
          );
        }
        emit({
          stage: 'visual_verify',
          label,
          state: 'done',
          step,
          totalSteps: stageSteps.visual_verify,
          model: vResp.model,
          durationMs: Date.now() - t0,
          detail: `${visualReport.verdict.toUpperCase()} (${visualReport.score}%) · ${visualReport.issues.length} issue(s) via ${vResp.model}`,
        });
      } catch (err) {
        if (isAbortError(err, signal)) {
          aborted = true;
          emit({ stage: 'visual_verify', label, state: 'aborted', step, totalSteps: stageSteps.visual_verify, detail: 'Stopped by user.' });
          break;
        }
        visualReport = baseline;
        if (baseline.fixes.length > 0 && step < stageSteps.visual_verify) {
          finalWidgets = applyVisualWidgetFixes(finalWidgets, baseline.fixes, config);
        }
        onThinkingNote?.('visual_verify', step, `[fallback] ${baseline.summary}`);
        emit({
          stage: 'visual_verify',
          label,
          state: 'fallback',
          step,
          totalSteps: stageSteps.visual_verify,
          durationMs: Date.now() - t0,
          detail: `${baseline.verdict.toUpperCase()} (${baseline.score}%) · ${baseline.issues.length} issue(s) (deterministic /dev/fb check)`,
        });
        break;
      }
    } else {
      visualReport = baseline;
      if (baseline.fixes.length > 0 && step < stageSteps.visual_verify) {
        finalWidgets = applyVisualWidgetFixes(finalWidgets, baseline.fixes, config);
      }
      onThinkingNote?.('visual_verify', step, `[offline] ${baseline.summary}`);
      emit({
        stage: 'visual_verify',
        label,
        state: 'fallback',
        step,
        totalSteps: stageSteps.visual_verify,
        durationMs: Date.now() - t0,
        detail: `${baseline.verdict.toUpperCase()} (${baseline.score}%) · ${baseline.issues.length} issue(s)`,
      });
    }
  }

  // Stage 7: Final Materialization into Studio 5D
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

  compiled = compileUmlToScheme(currentModel, config);
  spec = buildSpecificationDocument(currentModel, compiled, config, {
    ideaPrompt: trimmedIdea,
    epocPlanet,
    rounds: spec.rounds,
    version: spec.version,
    previousId: spec.id,
  });

  emit({
    stage: 'materialize',
    label: 'Studio 5D',
    state: aborted ? 'aborted' : 'done',
    step: 1,
    totalSteps: 1,
    detail: `${aborted ? 'Stopped early · ' : ''}Loaded "${finalBundle.appName}" (${finalWidgets.length} UI · ${finalHandlers.length} HDL · ${finalAtoms.length} 6NF${visualReport ? ` · FB ${visualReport.score}%` : ''})`,
  });

  return {
    model: currentModel,
    spec,
    bundle: finalBundle,
    uxPlan,
    uxTidyReport,
    visualReport,
    stages,
    stageSteps,
    usedLlmStages,
    modelLabel: finalSource === 'llm' ? lastModelLabel : 'deterministic-fallback',
    aborted,
  };
}
