/**
 * Spec Review & Human→CQNL Query Rewrite Engine.
 *
 * When a project already has a Specification Document, EVERY subsequent AI action
 * begins with a visible front-door step that:
 *   1. Reviews the existing Spec (classes, invariants, FSM states, sensor bindings,
 *      humanist datum/factum/qualia stories, and prior open questions).
 *   2. Rewrites the human query into a precise CQNL-grounded instruction scoped
 *      to the target specialist:
 *        - Build   (`idea`)      -> UI / UX / Sensors
 *        - Handler (`handler`)   -> Logic & Handlers
 *        - Lisp    (`lisp_loop`) -> Core Logic & Control State
 *        - 6NF     (`6nf`)       -> Datastore & Virgin Boot State Setup
 *        - Pipeline(`pipeline`)  -> Full () -> UML -> Studio 5D Revision (passes existing spec)
 *
 * Also provides `runSingleAiActionWithModal`, which executes Build / Handler / Lisp / 6NF
 * using the exact same staged progress, handoff trace, thinking/token stream,
 * /dev/fb1 visual verify (for Build), and append-only debug log as the full pipeline.
 */

import type { Esp32BoardConfig } from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import {
  normalizeAiAppBundle,
  normalizeAiAtoms,
  normalizeAiSingleHandler,
  type NormalizedAiAppBundle,
  type NormalizedAtom6nf,
} from './mc5d_block_modal';
import {
  requestMc5dAiAssist,
  requestMc5dAiStream,
  type AiStreamEvent,
} from './mc5d_ai_client';
import {
  clampStageStep,
  loadOllamaConfig,
  type ConfigurableStageKey,
  type PipelineStepSlot,
  type StudioTeam,
} from './ollama_config';
import {
  appendDebugLog,
  type PipelineDebugLogEntry,
  type PipelineDebugLogLevel,
} from './pipeline_debug_log';
import { buildFb1FrameData } from './qt_fb1';
import { buildGridBoardWidgets, isGridBoardIdea } from './qt_ux_expert';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { SpecialistHandoff } from './specialist_bus';
import {
  buildSpecGroundingDigest,
  type SelectedBlockAiContext,
  type SpecificationDocument,
} from './uml_spec_doc';
import {
  buildDevFbHttpPayload,
  buildDeterministicVisualReport,
  publishDevFbFrame,
  renderFb1SnapshotDataUrl,
  type VisualVerificationResult,
} from './visual_fb_verifier';
import {
  buildMemberDatasetPrompt,
  getDefaultDomainsForStage,
} from './team_member_datasets';
import {
  upsertStepTuningRecord,
  type StepTuningRecord,
  type StepWebSearchTrace,
} from './step_tuning_log';
import type { ThinkingCaptureStatus } from './thinking_extract';
import {
  evaluateGenerationQuorum,
  type QuorumDecision,
  type QuorumInterposerState,
} from './llm_interposer';

export type AiActionTarget = 'idea' | 'handler' | 'lisp_loop' | '6nf' | 'pipeline';

export type SpecialistTargetId =
  | 'ui_ux_sensors'
  | 'logic_handlers'
  | 'core_logic_control'
  | 'datastore_virgin_boot'
  | 'full_pipeline_revision';

export interface SpecialistTargetMeta {
  id: SpecialistTargetId;
  action: AiActionTarget;
  buttonLabel: string;
  stageTitle: string;
  roleTitle: string;
  scopeDescription: string;
  cqnlFocus: string;
}

export const SPECIALIST_TARGET_META: Record<AiActionTarget, SpecialistTargetMeta> = {
  idea: {
    id: 'ui_ux_sensors',
    action: 'idea',
    buttonLabel: 'Build',
    stageTitle: 'Build · UI/UX/Sensors',
    roleTitle: 'UI / UX / Sensors Specialist',
    scopeDescription: 'Qt<T> widgets, layout hierarchy, bezel-safe sizing, touch targets, and native sensor/actuator partIds',
    cqnlFocus: 'UI/UX/SENSORS',
  },
  handler: {
    id: 'logic_handlers',
    action: 'handler',
    buttonLabel: 'Handler',
    stageTitle: 'Handler · Logic & Handlers',
    roleTitle: 'Logic & Handlers Specialist',
    scopeDescription: 'Reactive event handlers (onClick/onChange/onTick/onBoot/onDbCommit), FSM state transitions, guards, and actions',
    cqnlFocus: 'LOGIC+HANDLERS',
  },
  lisp_loop: {
    id: 'core_logic_control',
    action: 'lisp_loop',
    buttonLabel: 'Lisp',
    stageTitle: 'Lisp · Core Logic & Control',
    roleTitle: 'Core Logic & Control State Specialist',
    scopeDescription: 'Pure-integer / Q16.16 CQNL Lisp loop, state registers, control flow, Corriveau invariants, and fail-closed outputs',
    cqnlFocus: 'CORE_LOGIC+CTRL_STATE',
  },
  '6nf': {
    id: 'datastore_virgin_boot',
    action: '6nf',
    buttonLabel: '6NF',
    stageTitle: '6NF · Datastore & Virgin Boot',
    roleTitle: 'Datastore & Virgin Boot State Specialist',
    scopeDescription: 'Irreducible 6NF atomic tuples, disk datastore persistence keys, and virgin boot state setup location & defaults',
    cqnlFocus: '6NF_DATASTORE+VIRGIN_BOOT',
  },
  pipeline: {
    id: 'full_pipeline_revision',
    action: 'pipeline',
    buttonLabel: 'Pipeline',
    stageTitle: '() → UML Spec → 5D Pipeline',
    roleTitle: 'Full 8-Specialist Revision Team',
    scopeDescription: 'Re-process UML, Spec Critique, UX Pre, UI, Logic, UX Post, 6NF, and /dev/fb Verify while carrying forward the existing spec',
    cqnlFocus: 'FULL_SPEC_REVISION',
  },
};

export interface SpecQueryRewriteResult {
  action: AiActionTarget;
  targetSpecialist: SpecialistTargetId;
  targetRoleTitle: string;
  humanQuery: string;
  cqnlQuery: string;
  specSummary: string;
  invariantsToHonor: string[];
  relevantBindings: string[];
  openQuestions: string[];
  rationale: string;
  source: 'llm' | 'deterministic' | 'no_spec';
  model?: string;
  hasExistingSpec: boolean;
  existingSpecVersion?: number;
  existingSpecStatus?: string;
}

/**
 * Compact structured summary of an existing SpecificationDocument passed as data
 * whenever re-running the full pipeline or reviewing before a targeted AI step.
 */
export function buildExistingSpecContextSummary(
  spec: SpecificationDocument | null | undefined
): string {
  if (!spec) return '';
  const latestRound = spec.rounds[spec.rounds.length - 1];
  const invariants = spec.classes.flatMap((c) => c.invariants.map((inv) => `${c.name}: ${inv}`)).slice(0, 8);
  const states = spec.states.map((s) => `${s.owner}:${s.from}->${s.to}(${s.event})`).slice(0, 8);
  const bindings = spec.bindings.map((b) => `${b.partId}[${b.hwKind}@${b.pins}]`).slice(0, 8);
  const openQ = latestRound?.openQuestions?.slice(0, 4) ?? [];
  const sealNote =
    spec.status === 'contract_sealed' && spec.contractSeal
      ? `SEALED crc32=${spec.contractSeal.crc32}`
      : 'OPEN_SPEC';
  return [
    `EXISTING SPEC "${spec.title}" v${spec.version} (${sealNote}, score=${spec.ratificationScore}%, rounds=${spec.rounds.length})`,
    `Original Idea: ${spec.ideaPrompt}`,
    `Summary: ${spec.executiveSummary}`,
    `Classes (${spec.classes.length}): ${spec.classes.map((c) => `${c.name}<${c.stereotype}>`).join(', ')}`,
    invariants.length ? `Invariants: ${invariants.join(' | ')}` : '',
    states.length ? `FSM Edges: ${states.join(' | ')}` : '',
    bindings.length ? `Bindings: ${bindings.join(', ')}` : '',
    `Stories: datum=${spec.stories.datum.length} factum=${spec.stories.factum.length} qualia=${spec.stories.qualia.length}`,
    openQ.length ? `Open Questions: ${openQ.join(' ; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1800);
}

export function synthesizeDeterministicCqnlRewrite(opts: {
  action: AiActionTarget;
  humanQuery: string;
  spec?: SpecificationDocument | null;
  config: Esp32BoardConfig;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  handlers?: ReadonlyArray<QtLispHandler>;
  lispCode?: string;
  atomCount?: number;
  selectedBlock?: SelectedBlockAiContext;
}): SpecQueryRewriteResult {
  const meta = SPECIALIST_TARGET_META[opts.action];
  const humanQuery = opts.humanQuery.trim() || opts.spec?.ideaPrompt || 'ESP32 Studio app';
  const spec = opts.spec ?? null;
  const blockTag = opts.selectedBlock
    ? ` [FOCUS ${opts.selectedBlock.layer}:${opts.selectedBlock.label} ${opts.selectedBlock.coord}]`
    : '';

  if (!spec) {
    return {
      action: opts.action,
      targetSpecialist: meta.id,
      targetRoleTitle: meta.roleTitle,
      humanQuery,
      cqnlQuery: `(${meta.cqnlFocus} "${humanQuery}" :target ${opts.config.chip ?? 'esp32_s3'}/${opts.config.profile}${blockTag})`,
      specSummary: 'No existing specification document yet — routing direct CQNL query.',
      invariantsToHonor: [],
      relevantBindings: (opts.widgets ?? [])
        .map((w) => w.partId || w.id)
        .filter(Boolean)
        .slice(0, 6),
      openQuestions: [],
      rationale: 'Direct pass (run () → UML Spec → 5D Pipeline first to anchor a formal spec).',
      source: 'no_spec',
      hasExistingSpec: false,
    };
  }

  const latestRound = spec.rounds[spec.rounds.length - 1];
  const invariants = spec.classes
    .flatMap((c) => c.invariants.map((inv) => `${c.name}:${inv}`))
    .slice(0, 6);
  const openQuestions = latestRound?.openQuestions?.slice(0, 4) ?? [];
  const hwBindings = spec.bindings.map((b) => `${b.partId}@${b.pins}`).slice(0, 6);
  const widgetIds = (opts.widgets ?? []).map((w) => `${w.id}:${w.qtClass}`).slice(0, 8);
  const fsmEdges = spec.states.map((s) => `${s.from}--${s.event}-->${s.to}`).slice(0, 5);
  const trimHint = (text: string, maxChars: number): string => {
    const cleaned = text.trim();
    if (cleaned.length <= maxChars) return cleaned;
    const sliced = cleaned.slice(0, maxChars);
    const lastSpace = sliced.lastIndexOf(' ');
    return (lastSpace >= Math.floor(maxChars * 0.5) ? sliced.slice(0, lastSpace) : sliced).trim();
  };
  const datumHints = spec.stories.datum.slice(0, 6);
  const factumHints = spec.stories.factum.slice(0, 6);
  const qualiaHints = spec.stories.qualia.slice(0, 4);

  let relevantBindings: string[] = [];
  let directive = '';

  if (opts.action === 'idea') {
    relevantBindings = [...hwBindings, ...widgetIds].slice(0, 8);
    directive = [
      `spec="${spec.title}:v${spec.version}"`,
      `target=${opts.config.chip ?? 'esp32_s3'}/${opts.config.profile}`,
      hwBindings.length ? `sensors=[${hwBindings.join(', ')}]` : '',
      widgetIds.length ? `existing_ui=[${widgetIds.slice(0, 6).join(', ')}]` : '',
      qualiaHints.length ? `qualia="${trimHint(qualiaHints.join(' | '), 360)}"` : '',
      `goal="Synthesize non-overlapping Qt<T> UI, bezel-safe UX hierarchy, and native sensor/actuator bindings for: ${humanQuery}"`,
    ]
      .filter(Boolean)
      .join(' ');
  } else if (opts.action === 'handler') {
    relevantBindings = [...widgetIds.slice(0, 4), ...fsmEdges.slice(0, 4)];
    directive = [
      `spec="${spec.title}:v${spec.version}"`,
      widgetIds.length ? `widgets=[${widgetIds.slice(0, 6).join(', ')}]` : '',
      fsmEdges.length ? `fsm=[${fsmEdges.join('; ')}]` : '',
      factumHints.length ? `factum="${trimHint(factumHints.join(' | '), 360)}"` : '',
      `goal="Emit reactive event handler (onClick/onChange/onTick/onBoot/onDbCommit) enforcing guards & invariants for: ${humanQuery}"`,
    ]
      .filter(Boolean)
      .join(' ');
  } else if (opts.action === 'lisp_loop') {
    relevantBindings = [
      ...spec.classes.map((c) => `${c.name}(core${c.core})`).slice(0, 4),
      ...fsmEdges.slice(0, 3),
    ];
    directive = [
      `spec="${spec.title}:v${spec.version}"`,
      `vm=pure_int_q16`,
      invariants.length ? `invariants=[${invariants.slice(0, 4).join('; ')}]` : '',
      fsmEdges.length ? `ctrl_state=[${fsmEdges.slice(0, 4).join('; ')}]` : '',
      `goal="Compile deterministic core logic & control-state CQNL Lisp loop ((define ...) (if ...) (emit ...)) with fail-closed behavior for: ${humanQuery}"`,
    ]
      .filter(Boolean)
      .join(' ');
  } else if (opts.action === '6nf') {
    relevantBindings = [
      ...hwBindings.slice(0, 3),
      ...spec.classes.filter((c) => c.stereotype === 'entity' || c.attributes.length > 0).map((c) => c.name).slice(0, 4),
      'boot_location=virgin_boot_state',
    ];
    directive = [
      `spec="${spec.title}:v${spec.version}"`,
      `datastore=6NF_irreducible`,
      `virgin_boot_setup=entityType:boot_state,entityId:virgin,attr:init_mode`,
      `existing_atoms=${opts.atomCount ?? 0}`,
      datumHints.length ? `datum="${trimHint(datumHints.join(' | '), 360)}"` : '',
      `goal="Emit normalized 6NF datastore tuples and explicit virgin boot state setup location/defaults (int|q16|text|bool) for: ${humanQuery}"`,
    ]
      .filter(Boolean)
      .join(' ');
  } else {
    relevantBindings = [...hwBindings, ...spec.classes.map((c) => c.name).slice(0, 4)].slice(0, 8);
    directive = [
      `revise_spec="${spec.title}:v${spec.version}(${spec.status},score=${spec.ratificationScore}%)"`,
      `preserve_rounds=${spec.rounds.length}`,
      openQuestions.length ? `resolve_open=[${trimHint(openQuestions.join('; '), 320)}]` : '',
      invariants.length ? `keep_invariants=[${invariants.slice(0, 3).join('; ')}]` : '',
      `goal="Re-process full ()->UML->5D pipeline carrying forward existing spec v${spec.version} for: ${humanQuery}"`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  return {
    action: opts.action,
    targetSpecialist: meta.id,
    targetRoleTitle: meta.roleTitle,
    humanQuery,
    cqnlQuery: `(${meta.cqnlFocus} ${directive}${blockTag})`,
    specSummary: `Reviewed Spec "${spec.title}" v${spec.version} (${spec.status === 'contract_sealed' ? 'SEALED' : 'OPEN'}, ${spec.ratificationScore}%, ${spec.classes.length} classes, ${invariants.length} invariants, ${spec.bindings.length} bindings).`,
    invariantsToHonor: invariants,
    relevantBindings,
    openQuestions,
    rationale: `Rewritten for ${meta.roleTitle}: ${meta.scopeDescription}.`,
    source: 'deterministic',
    hasExistingSpec: true,
    existingSpecVersion: spec.version,
    existingSpecStatus: spec.status,
  };
}

export function applyLlmSpecQueryRewrite(
  raw: unknown,
  fallback: SpecQueryRewriteResult,
  model?: string
): SpecQueryRewriteResult {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cqnlQuery =
    typeof obj.cqnlQuery === 'string' && obj.cqnlQuery.trim()
      ? obj.cqnlQuery.trim().slice(0, 900)
      : fallback.cqnlQuery;
  const specSummary =
    typeof obj.specSummary === 'string' && obj.specSummary.trim()
      ? obj.specSummary.trim().slice(0, 320)
      : fallback.specSummary;
  const rationale =
    typeof obj.rationale === 'string' && obj.rationale.trim()
      ? obj.rationale.trim().slice(0, 260)
      : fallback.rationale;
  const invariantsToHonor = Array.isArray(obj.invariantsToHonor)
    ? obj.invariantsToHonor.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 8)
    : fallback.invariantsToHonor;
  const relevantBindings = Array.isArray(obj.relevantBindings)
    ? obj.relevantBindings.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 8)
    : fallback.relevantBindings;
  const openQuestions = Array.isArray(obj.openQuestions)
    ? obj.openQuestions.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 6)
    : fallback.openQuestions;

  return {
    ...fallback,
    cqnlQuery,
    specSummary,
    invariantsToHonor: invariantsToHonor.length > 0 ? invariantsToHonor : fallback.invariantsToHonor,
    relevantBindings: relevantBindings.length > 0 ? relevantBindings : fallback.relevantBindings,
    openQuestions,
    rationale,
    source: 'llm',
    model,
  };
}

export async function runSpecReviewAndRewrite(opts: {
  action: AiActionTarget;
  humanQuery: string;
  spec?: SpecificationDocument | null;
  config: Esp32BoardConfig;
  widgets?: ReadonlyArray<QtCanvasWidget>;
  handlers?: ReadonlyArray<QtLispHandler>;
  lispCode?: string;
  atomCount?: number;
  selectedBlock?: SelectedBlockAiContext;
  useLlm?: boolean;
  streamThinking?: boolean;
  enableWebSearch?: boolean;
  enableThinking?: boolean;
  memberDatasetBlock?: string;
  signal?: AbortSignal;
  onStreamEvent?: (evt: AiStreamEvent) => void;
}): Promise<{
  result: SpecQueryRewriteResult;
  errorMessage?: string;
  thinking?: string;
  thinkingStatus?: ThinkingCaptureStatus;
  webSearches?: StepWebSearchTrace[];
  rawOutput?: string;
  rawJson?: unknown;
}> {
  const baseline = synthesizeDeterministicCqnlRewrite(opts);
  if (!opts.spec || !opts.useLlm || opts.signal?.aborted) {
    return { result: baseline, rawJson: baseline };
  }

  const meta = SPECIALIST_TARGET_META[opts.action];
  const existingSpecBlock = buildExistingSpecContextSummary(opts.spec);
  const specDigest = buildSpecGroundingDigest(opts.spec);
  const compiledDataset = opts.memberDatasetBlock
    ? { text: opts.memberDatasetBlock, webSearchEnabled: opts.enableWebSearch ?? true, thinkingEnabled: opts.enableThinking !== false }
    : buildMemberDatasetPrompt({
        stage: 'spec_review',
        label: 'Spec Review & CQNL Rewrite',
        enableWebSearch: opts.enableWebSearch ?? true,
        enableThinking: opts.enableThinking ?? true,
      });

  try {
    const prompt = `Review existing Spec "${opts.spec.title}" v${opts.spec.version} and rewrite the human query "${baseline.humanQuery}" into a crisp CQNL query for ${meta.roleTitle} (${meta.scopeDescription}).`;
    const ctx = {
      appName: opts.spec.title,
      chip: opts.config.chip,
      profile: opts.config.profile,
      specDigest,
      existingSpecBlock,
      targetSpecialist: meta.id,
      targetScope: meta.scopeDescription,
      selectedBlock: opts.selectedBlock,
      atomCount: opts.atomCount,
      widgets: opts.widgets,
    };
    const resp = opts.streamThinking
      ? await requestMc5dAiStream('spec_review', prompt, ctx, {
          signal: opts.signal,
          enableThinking: compiledDataset.thinkingEnabled,
          enableWebSearch: compiledDataset.webSearchEnabled,
          memberDatasetBlock: compiledDataset.text,
          onEvent: opts.onStreamEvent,
        })
      : await requestMc5dAiAssist('spec_review', prompt, ctx, {
          signal: opts.signal,
          enableThinking: compiledDataset.thinkingEnabled,
          enableWebSearch: compiledDataset.webSearchEnabled,
          memberDatasetBlock: compiledDataset.text,
        });
    const applied = applyLlmSpecQueryRewrite(resp.data, baseline, resp.model);
    return {
      result: applied,
      thinking: resp.thinking,
      thinkingStatus: resp.thinkingStatus,
      webSearches: resp.webSearches ?? [],
      rawOutput: resp.raw,
      rawJson: resp.data ?? applied,
    };
  } catch (err) {
    if (opts.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    return {
      result: baseline,
      rawJson: baseline,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface SingleActionProgressStatus {
  slotId: string;
  slotIndex: number;
  stage: 'init' | 'spec_review' | 'ui_synthesize' | 'logic_synthesize' | 'data_synthesize' | 'materialize';
  label: string;
  state: 'running' | 'streaming' | 'done' | 'fallback' | 'aborted';
  detail: string;
  step: number;
  totalSteps: number;
  model?: string;
  durationMs?: number;
}

export interface SingleAiActionResult {
  action: 'idea' | 'handler' | 'lisp_loop' | '6nf';
  rewrite: SpecQueryRewriteResult;
  bundle?: NormalizedAiAppBundle;
  handler?: QtLispHandler;
  lispCode?: string;
  atoms?: NormalizedAtom6nf[];
  visualReport?: VisualVerificationResult;
  usedLlm: boolean;
  source: 'llm' | 'fallback';
  modelLabel: string;
  stages: SingleActionProgressStatus[];
  handoffs: SpecialistHandoff[];
  debugLogEnabled: boolean;
  debugLogEntries: PipelineDebugLogEntry[];
  stepTuningRecords: StepTuningRecord[];
  aborted?: boolean;
}

function buildFallbackHandler(
  humanQuery: string,
  rewrite: SpecQueryRewriteResult,
  widgets: ReadonlyArray<QtCanvasWidget>
): QtLispHandler {
  const interactive = widgets.find(
    (w) => w.qtClass === 'QPushButton' || w.qtClass === 'QDial' || w.qtClass === 'QSlider' || w.qtClass === 'QCheckBox'
  ) ?? widgets[0];
  const widgetId = interactive?.id ?? 'btn_action';
  const event =
    interactive?.qtClass === 'QDial' || interactive?.qtClass === 'QSlider'
      ? 'onChange'
      : interactive?.qtClass === 'QCheckBox'
        ? 'onToggle'
        : 'onClick';
  const cleanLabel = humanQuery.split(/\s+/).slice(0, 3).join(' ') || 'Spec Action';
  return normalizeAiSingleHandler(
    {
      label: cleanLabel,
      widgetId,
      event,
      fromState: 'IDLE',
      targetState: 'ACTIVE',
      rawExpr: '(emit 1)',
      explanation: `Deterministic handler synthesized from ${rewrite.targetSpecialist} CQNL rewrite.`,
    },
    [...widgets]
  );
}

function buildFallbackLisp(
  humanQuery: string,
  currentLisp: string,
  spec?: SpecificationDocument | null
): string {
  if (currentLisp.trim() && currentLisp.trim() !== '()') {
    return currentLisp.trim();
  }
  const appTag = (spec?.title ?? humanQuery).replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'ctrl';
  return [
    `;; CQNL Core Logic & Control State (${appTag})`,
    `(define state_mode 0)`,
    `(define datum_in 1)`,
    `(if (> datum_in 0) (begin (define state_mode 1) (emit 1)) (emit 0))`,
  ].join('\n');
}

function buildFallback6nfAtoms(
  humanQuery: string,
  spec?: SpecificationDocument | null
): NormalizedAtom6nf[] {
  const entity = (spec?.title ?? humanQuery).replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase().slice(0, 18) || 'app_node';
  return normalizeAiAtoms([
    {
      entityType: 'boot_state',
      entityId: 'virgin',
      attr: 'setup_location',
      value: 'nvs:/cqnl/virgin_boot',
      valueType: 'text',
    },
    {
      entityType: 'boot_state',
      entityId: 'virgin',
      attr: 'initialized',
      value: 'false',
      valueType: 'bool',
    },
    {
      entityType: entity,
      entityId: 'main',
      attr: 'spec_version',
      value: String(spec?.version ?? 1),
      valueType: 'int',
    },
    {
      entityType: entity,
      entityId: 'main',
      attr: 'control_mode',
      value: '0',
      valueType: 'int',
    },
  ]);
}

function buildFallbackBundle(
  humanQuery: string,
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  spec?: SpecificationDocument | null
): NormalizedAiAppBundle {
  const isBoard = isGridBoardIdea(humanQuery) || isGridBoardIdea(spec?.title ?? '');
  const nextWidgets = isBoard
    ? buildGridBoardWidgets(config, `${spec?.title ?? ''} ${humanQuery}`)
    : widgets.length > 0
      ? [...widgets]
      : normalizeAiAppBundle(
          {
            appName: spec?.title || 'StudioApp',
            summary: `Deterministic UI/UX/Sensors layout for: ${humanQuery}`,
            widgets: [
              { qtClass: 'QLabel', label: 'Status', value: 'READY', x: 10, y: 12, w: 120, h: 24, action: '(emit 0)', partId: '' },
              { qtClass: 'QLCDNumber', label: 'Value', value: '0', x: 10, y: 44, w: 120, h: 40, action: '(emit 1)', partId: 'potentiometer' },
              { qtClass: 'QPushButton', label: 'Run', value: 'GO', x: 10, y: 96, w: 100, h: 36, action: '(emit 1)', partId: 'push_button' },
            ],
            handlers: [{ label: 'Run Action', widgetIndex: 2, event: 'onClick', fromState: 'IDLE', targetState: 'ACTIVE', rawExpr: '(emit 1)' }],
            atoms6nf: buildFallback6nfAtoms(humanQuery, spec),
          },
          config.profile
        ).widgets;

  const built = normalizeAiAppBundle(
    {
      appName: spec?.title || humanQuery.split(/\s+/).slice(0, 3).join(' ') || 'StudioApp',
      summary: `Deterministic Build for: ${humanQuery}`,
      lispLoop: buildFallbackLisp(humanQuery, '', spec),
      widgets: nextWidgets,
      handlers: [
        {
          label: 'Trigger',
          widgetIndex: Math.min(2, Math.max(0, nextWidgets.length - 1)),
          event: 'onClick',
          fromState: 'IDLE',
          targetState: 'ACTIVE',
          rawExpr: '(emit 1)',
        },
      ],
      atoms6nf: buildFallback6nfAtoms(humanQuery, spec),
    },
    config.profile
  );
  return built;
}

function resolveActionTeamSlot(
  action: 'idea' | 'handler' | 'lisp_loop' | '6nf',
  team?: StudioTeam
): PipelineStepSlot | undefined {
  if (!team) return undefined;
  const enabled = team.steps.filter((s) => s.enabled !== false);
  if (enabled.length === 0) return undefined;
  const preferred: ConfigurableStageKey[] =
    action === 'idea'
      ? ['ui_synthesize', 'ux_pre_layout', 'ux_post_tidy']
      : action === '6nf'
        ? ['data_synthesize']
        : ['logic_synthesize'];
  for (const st of preferred) {
    const found = enabled.find((s) => s.stage === st);
    if (found) return found;
  }
  return enabled[0];
}

/**
 * Runs Build / Handler / Lisp / 6NF visibly with the exact same staged progress,
 * front-door Spec Review & CQNL Query Rewrite, peer handoffs, and append-only debug log
 * as the full `() -> UML Spec -> 5D Pipeline`.
 */
export async function runSingleAiActionWithModal(opts: {
  action: 'idea' | 'handler' | 'lisp_loop' | '6nf';
  humanQuery: string;
  config: Esp32BoardConfig;
  appName: string;
  spec?: SpecificationDocument | null;
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  lispCode: string;
  atomCount: number;
  selectedBlock?: SelectedBlockAiContext;
  /** Attached studio team whose matching member step supplies LLM model, notes, and # iterations. */
  team?: StudioTeam;
  useLlm?: boolean;
  streamThinking?: boolean;
  debugLog?: boolean;
  signal?: AbortSignal;
  onProgress?: (status: SingleActionProgressStatus) => void;
  onStreamEvent?: (stage: string, step: number, evt: AiStreamEvent) => void;
  onThinkingNote?: (stage: string, step: number, text: string) => void;
  onHandoff?: (handoff: SpecialistHandoff) => void;
  onDebugLog?: (entry: PipelineDebugLogEntry) => void;
  onStepTuning?: (record: StepTuningRecord) => void;
  onQuorumState?: (state: QuorumInterposerState, awaiting: boolean) => void;
  waitForQuorumDecision?: (state: QuorumInterposerState) => Promise<QuorumDecision>;
}): Promise<SingleAiActionResult> {
  const {
    action,
    config,
    appName,
    spec,
    widgets,
    handlers,
    lispCode,
    atomCount,
    selectedBlock,
    useLlm = true,
    streamThinking = true,
    signal,
    onProgress,
    onStreamEvent,
    onThinkingNote,
    onHandoff,
    onDebugLog,
    onStepTuning,
  } = opts;

  const savedCfg = typeof window !== 'undefined' ? loadOllamaConfig() : null;
  const debugLogEnabled = opts.debugLog ?? (savedCfg?.enableDebugLog === true);
  const meta = SPECIALIST_TARGET_META[action];
  const targetStageId =
    action === 'idea' ? 'ui_synthesize' : action === '6nf' ? 'data_synthesize' : 'logic_synthesize';
  const targetStageKey =
    action === 'idea' ? 'ui_synthesize' : action === '6nf' ? 'data_synthesize' : 'logic_synthesize';

  const stages: SingleActionProgressStatus[] = [];
  const handoffs: SpecialistHandoff[] = [];
  let debugLogEntries: PipelineDebugLogEntry[] = [];
  let stepTuningRecords: StepTuningRecord[] = [];
  let usedLlm = false;
  let modelLabel = 'deterministic-fallback';
  let aborted = false;

  const recordStepTuning = (rec: Omit<StepTuningRecord, 'seq'>) => {
    stepTuningRecords = upsertStepTuningRecord(stepTuningRecords, { ...rec, seq: 0 });
    const latest = stepTuningRecords.find((r) => r.slotId === rec.slotId);
    if (latest) onStepTuning?.(latest);
  };

  const logDebug = (
    level: PipelineDebugLogLevel,
    stage: string,
    message: string,
    extra?: { slotId?: string; model?: string; detail?: string }
  ) => {
    if (!debugLogEnabled) return;
    debugLogEntries = appendDebugLog(debugLogEntries, level, stage, message, extra);
    onDebugLog?.(debugLogEntries[debugLogEntries.length - 1]);
  };

  const emit = (s: SingleActionProgressStatus) => {
    const idx = stages.findIndex((x) => x.slotId === s.slotId);
    if (idx >= 0) stages[idx] = s;
    else stages.push(s);
    onProgress?.(s);
  };

  const pushHandoff = (
    from: SpecialistHandoff['from'],
    to: SpecialistHandoff['to'],
    artifacts: SpecialistHandoff['artifacts'],
    summary: string,
    slotId?: string
  ) => {
    const h: SpecialistHandoff = {
      seq: handoffs.length + 1,
      timestamp: new Date().toISOString(),
      from,
      to,
      ...(slotId ? { slotId } : {}),
      artifacts,
      summary: summary.slice(0, 220),
    };
    handoffs.push(h);
    onHandoff?.(h);
    logDebug('info', to, `Handoff #${h.seq}: ${from} -> ${to}`, {
      slotId,
      detail: `artifacts=[${artifacts.join(', ')}] · ${summary}`,
    });
  };

  const cleanHumanQuery = opts.humanQuery.trim() || spec?.ideaPrompt || appName || 'ESP32 sensor node';
  const team = opts.team;
  const teamSlot = resolveActionTeamSlot(action, team);
  const totalIterations = clampStageStep(teamSlot?.iterations, 1);
  const slotModelOverride = teamSlot?.model?.trim() || undefined;
  const slotNotes = teamSlot?.notes?.trim() || undefined;
  const teamNotesSummary = team
    ? team.steps
        .filter((s) => s.enabled !== false && s.notes?.trim())
        .map((s) => `${s.label || s.stage}: ${s.notes!.trim()}`)
        .join(' | ')
        .slice(0, 500)
    : '';
  const memberNotes = slotNotes || (teamNotesSummary || undefined);
  const effectiveModel = slotModelOverride ?? savedCfg?.model;

  const initDetail = spec
    ? `Anchored to Spec "${spec.title}" v${spec.version} (${spec.ratificationScore}%) · Target: ${meta.roleTitle}${team ? ` · Team: ${team.name} (${totalIterations} pass${totalIterations === 1 ? '' : 'es'})` : ''}`
    : `No formal spec yet · Direct target: ${meta.roleTitle}${team ? ` · Team: ${team.name} (${totalIterations} pass${totalIterations === 1 ? '' : 'es'})` : ''}`;

  emit({
    slotId: '__init__',
    slotIndex: 0,
    stage: 'init',
    label: spec ? `() Spec v${spec.version}` : '() Studio Anchor',
    state: 'done',
    step: 1,
    totalSteps: 1,
    model: effectiveModel,
    detail: initDetail,
  });
  logDebug('info', 'init', initDetail, {
    slotId: '__init__',
    model: effectiveModel,
    detail: `Human query: ${cleanHumanQuery}${memberNotes ? ` | Notes: ${memberNotes}` : ''}`,
  });

  // Step 1.5: Quorum Interposer Gate (required whenever an LLM is present)
  if (useLlm && !signal?.aborted) {
    let quorumDone = false;
    while (!quorumDone && !aborted) {
      const qStart = Date.now();
      emit({
        slotId: '__quorum__',
        slotIndex: 0.5,
        stage: 'spec_review',
        label: 'Quorum Interposer Gate',
        state: 'running',
        step: 1,
        totalSteps: 1,
        model: effectiveModel,
        detail: `Checking LLM presence & requesting quorum for ${meta.roleTitle}…`,
      });
      const qTicket = await evaluateGenerationQuorum({
        capability: action,
        prompt: cleanHumanQuery,
        appName,
        context: { appName, chip: config.chip, profile: config.profile, widgets, selectedBlock, currentLisp: lispCode },
        signal,
        streamThinking,
        onStreamEvent: (evt) => onStreamEvent?.('spec_review', 0, evt),
      });
      if (qTicket.proceedAllowed) {
        opts.onQuorumState?.(qTicket.quorumState, false);
        emit({
          slotId: '__quorum__',
          slotIndex: 0.5,
          stage: 'spec_review',
          label: 'Quorum Interposer Gate',
          state: qTicket.llmPresent ? 'done' : 'fallback',
          step: 1,
          totalSteps: 1,
          model: qTicket.quorumState.model,
          durationMs: Date.now() - qStart,
          detail: qTicket.llmPresent
            ? `Quorum reached (${qTicket.quorumState.confidence ?? 80}%) · ${qTicket.interposerMember.memberLabel}`
            : 'Offline bypass (no LLM present) — deterministic mode.',
        });
        logDebug('out', 'quorum_interposer', qTicket.quorumState.rationale, {
          slotId: '__quorum__',
          model: qTicket.quorumState.model,
        });
        quorumDone = true;
      } else if (opts.waitForQuorumDecision) {
        opts.onQuorumState?.(qTicket.quorumState, true);
        emit({
          slotId: '__quorum__',
          slotIndex: 0.5,
          stage: 'spec_review',
          label: 'Quorum Interposer Gate',
          state: 'fallback',
          step: 1,
          totalSteps: 1,
          model: qTicket.quorumState.model,
          durationMs: Date.now() - qStart,
          detail: 'Awaiting human quorum decision (Approve / Retry / Cancel).',
        });
        const decision = await opts.waitForQuorumDecision(qTicket.quorumState);
        if (decision === 'approve') {
          opts.onQuorumState?.({ ...qTicket.quorumState, status: 'human_override', humanApproved: true }, false);
          emit({
            slotId: '__quorum__',
            slotIndex: 0.5,
            stage: 'spec_review',
            label: 'Quorum Interposer Gate',
            state: 'done',
            step: 1,
            totalSteps: 1,
            model: qTicket.quorumState.model,
            durationMs: Date.now() - qStart,
            detail: 'Human co-signed quorum override.',
          });
          quorumDone = true;
        } else if (decision === 'retry') {
          continue;
        } else {
          opts.onQuorumState?.({ ...qTicket.quorumState, status: 'cancelled' }, false);
          aborted = true;
          emit({
            slotId: '__quorum__',
            slotIndex: 0.5,
            stage: 'spec_review',
            label: 'Quorum Interposer Gate',
            state: 'aborted',
            step: 1,
            totalSteps: 1,
            detail: 'Generation cancelled at quorum gate.',
          });
        }
      } else {
        // Non-interactive headless caller: record contested quorum clearly and stop
        opts.onQuorumState?.({ ...qTicket.quorumState, status: 'denied' }, false);
        aborted = true;
        emit({
          slotId: '__quorum__',
          slotIndex: 0.5,
          stage: 'spec_review',
          label: 'Quorum Interposer Gate',
          state: 'aborted',
          step: 1,
          totalSteps: 1,
          detail: `Quorum not reached: ${qTicket.quorumState.rationale}`,
        });
      }
    }
  }

  // Step 2: Front-door Spec Review & Human→CQNL Query Rewrite
  const tReview = Date.now();
  emit({
    slotId: '__spec_review__',
    slotIndex: 1,
    stage: 'spec_review',
    label: 'Spec Review & CQNL Rewrite',
    state: 'running',
    step: 1,
    totalSteps: 1,
    model: savedCfg?.model,
    detail: spec
      ? `Reviewing Spec v${spec.version} and rewriting query for ${meta.roleTitle}…`
      : `Preparing CQNL query for ${meta.roleTitle}…`,
  });

  let rewrite = synthesizeDeterministicCqnlRewrite({
    action,
    humanQuery: cleanHumanQuery,
    spec,
    config,
    widgets,
    handlers,
    lispCode,
    atomCount,
    selectedBlock,
  });

  if (spec && useLlm && !signal?.aborted) {
    try {
      const reviewed = await runSpecReviewAndRewrite({
        action,
        humanQuery: cleanHumanQuery,
        spec,
        config,
        widgets,
        handlers,
        lispCode,
        atomCount,
        selectedBlock,
        useLlm: true,
        streamThinking,
        signal,
        onStreamEvent: (evt) => onStreamEvent?.('spec_review', 1, evt),
      });
      rewrite = reviewed.result;
      if (reviewed.errorMessage) {
        logDebug('error', 'spec_review', `Spec Review LLM failed; used deterministic CQNL rewrite: ${reviewed.errorMessage}`, {
          slotId: '__spec_review__',
          model: savedCfg?.model,
          detail: rewrite.cqnlQuery,
        });
      } else {
        usedLlm = true;
        if (rewrite.model) modelLabel = rewrite.model;
        logDebug('out', 'spec_review', `Rewrote query via ${rewrite.model ?? savedCfg?.model ?? 'ollama'}`, {
          slotId: '__spec_review__',
          model: rewrite.model ?? savedCfg?.model,
          detail: rewrite.cqnlQuery,
        });
      }
      onThinkingNote?.('spec_review', 1, `[${rewrite.source}] ${rewrite.specSummary}\nCQNL → ${rewrite.cqnlQuery}`);
      recordStepTuning({
        slotId: '__spec_review__',
        stage: 'spec_review',
        label: 'Spec Review & CQNL Rewrite',
        step: 1,
        totalSteps: 1,
        model: rewrite.model ?? savedCfg?.model ?? 'deterministic',
        source: rewrite.source === 'llm' ? 'llm' : 'fallback',
        status: rewrite.source === 'llm' ? 'done' : 'fallback',
        startedAt: new Date(tReview).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - tReview,
        thinkingStatus: reviewed.thinkingStatus ?? 'fallback_note',
        thinking: reviewed.thinking || `[${rewrite.source}] ${rewrite.specSummary}\nCQNL → ${rewrite.cqnlQuery}`,
        jsonOutput: reviewed.rawJson ?? rewrite,
        rawOutput: reviewed.rawOutput,
        webSearches: reviewed.webSearches ?? [],
        knowledgeDomains: getDefaultDomainsForStage('spec_review'),
        webSearchRequested: true,
        ...(reviewed.errorMessage ? { error: reviewed.errorMessage } : {}),
      });
      emit({
        slotId: '__spec_review__',
        slotIndex: 1,
        stage: 'spec_review',
        label: 'Spec Review & CQNL Rewrite',
        state: rewrite.source === 'llm' ? 'done' : 'fallback',
        step: 1,
        totalSteps: 1,
        model: rewrite.model ?? savedCfg?.model,
        durationMs: Date.now() - tReview,
        detail: `${rewrite.source === 'llm' ? 'Rewritten' : 'Deterministic rewrite'} → ${meta.roleTitle}`,
      });
    } catch (err) {
      aborted = true;
      logDebug('error', 'spec_review', 'Aborted during Spec Review & CQNL Rewrite.', { slotId: '__spec_review__' });
      emit({
        slotId: '__spec_review__',
        slotIndex: 1,
        stage: 'spec_review',
        label: 'Spec Review & CQNL Rewrite',
        state: 'aborted',
        step: 1,
        totalSteps: 1,
        detail: 'Stopped by user.',
      });
    }
  } else {
    logDebug('out', 'spec_review', rewrite.specSummary, {
      slotId: '__spec_review__',
      detail: rewrite.cqnlQuery,
    });
    onThinkingNote?.('spec_review', 1, `[${rewrite.source}] ${rewrite.specSummary}\nCQNL → ${rewrite.cqnlQuery}`);
    recordStepTuning({
      slotId: '__spec_review__',
      stage: 'spec_review',
      label: 'Spec Review & CQNL Rewrite',
      step: 1,
      totalSteps: 1,
      model: 'deterministic',
      source: useLlm ? 'fallback' : 'offline',
      status: spec ? 'fallback' : 'done',
      startedAt: new Date(tReview).toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - tReview,
      thinkingStatus: 'fallback_note',
      thinking: `[${rewrite.source}] ${rewrite.specSummary}\nCQNL → ${rewrite.cqnlQuery}`,
      jsonOutput: rewrite,
      webSearches: [],
      knowledgeDomains: getDefaultDomainsForStage('spec_review'),
      webSearchRequested: false,
    });
    emit({
      slotId: '__spec_review__',
      slotIndex: 1,
      stage: 'spec_review',
      label: 'Spec Review & CQNL Rewrite',
      state: spec ? 'fallback' : 'done',
      step: 1,
      totalSteps: 1,
      durationMs: Date.now() - tReview,
      detail: spec ? `Deterministic CQNL rewrite → ${meta.roleTitle}` : `Direct query → ${meta.roleTitle}`,
    });
  }

  pushHandoff(
    'init',
    targetStageKey,
    spec ? ['spec_digest', 'idea'] : ['idea'],
    `Spec Review → ${meta.roleTitle}: ${rewrite.cqnlQuery.slice(0, 140)}`,
    '__spec_review__'
  );

  // Step 3: Target Specialist Execution
  let bundle: NormalizedAiAppBundle | undefined;
  let handler: QtLispHandler | undefined;
  let nextLispCode: string | undefined;
  let atoms: NormalizedAtom6nf[] | undefined;
  let visualReport: VisualVerificationResult | undefined;
  let stepSource: 'llm' | 'fallback' = 'fallback';

  if (!aborted) {
    const specDigest = buildSpecGroundingDigest(spec);
    const existingSpecBlock = buildExistingSpecContextSummary(spec);
    let currentLispDraft = lispCode;
    let currentWidgetsDraft: QtCanvasWidget[] = [...widgets];

    for (let iter = 1; iter <= totalIterations && !aborted; iter += 1) {
      const slotId = totalIterations > 1 ? `__${action}_it${iter}__` : `__${action}__`;
      const slotIndex = 1 + iter;
      const stepLabel =
        totalIterations > 1
          ? `${team?.shortName ? `${team.shortName} · ` : ''}${meta.stageTitle} (${iter}/${totalIterations})`
          : team?.shortName
            ? `${team.shortName} · ${meta.stageTitle}`
            : meta.stageTitle;
      const tTarget = Date.now();
      let iterSource: 'llm' | 'fallback' = 'fallback';

      const iterationPrompt = [
        rewrite.cqnlQuery,
        memberNotes ? `[TEAM NOTES — ${team?.name ?? 'Team'}]: ${memberNotes}` : '',
        totalIterations > 1
          ? `[ITERATION ${iter}/${totalIterations}]: ${iter > 1 ? 'Refine and tighten the previous pass output.' : 'Establish complete initial output.'}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      emit({
        slotId,
        slotIndex,
        stage: targetStageId,
        label: stepLabel,
        state: 'running',
        step: iter,
        totalSteps: totalIterations,
        model: effectiveModel,
        detail: `Executing ${meta.roleTitle}${totalIterations > 1 ? ` pass ${iter}/${totalIterations}` : ''}${memberNotes ? ' with team notes' : ''}…`,
      });
      if (memberNotes && iter === 1) {
        onThinkingNote?.(action, iter, `[team:${team?.name ?? 'custom'} notes] ${memberNotes}`);
      }

      const ctx = {
        chip: config.chip,
        profile: config.profile,
        appName,
        widgets: currentWidgetsDraft,
        activeBlock: selectedBlock?.layer,
        selectedBlock,
        specDigest,
        existingSpecBlock,
        rewrittenQuery: iterationPrompt,
        stepNotes: memberNotes,
        targetSpecialist: meta.id,
        targetScope: meta.scopeDescription,
        currentLisp: currentLispDraft,
        atomCount,
      };

      const compiledDataset = buildMemberDatasetPrompt({
        stage: teamSlot?.stage ?? action,
        label: stepLabel,
        knowledgeDomains: teamSlot?.knowledgeDomains,
        customDataset: teamSlot?.customDataset,
        notes: memberNotes,
        enableWebSearch: teamSlot?.enableWebSearch,
        enableThinking: teamSlot?.enableThinking ?? true,
      });
      const stepStartedIso = new Date(tTarget).toISOString();
      let liveThinking = memberNotes ? `[notes] ${memberNotes}\n` : '';
      const liveSearches: StepWebSearchTrace[] = [];
      let iterError: string | undefined;

      if (useLlm && !signal?.aborted) {
        logDebug('info', action, `Requesting ${meta.roleTitle} (pass ${iter}/${totalIterations})`, {
          slotId,
          model: effectiveModel,
          detail: iterationPrompt.slice(0, 400),
        });
        try {
          let tokenBuf = '';
          const resp = streamThinking
            ? await requestMc5dAiStream(action, iterationPrompt, ctx, {
                signal,
                modelOverride: slotModelOverride,
                enableThinking: compiledDataset.thinkingEnabled && savedCfg?.enableThinkingStream !== false,
                enableWebSearch: compiledDataset.webSearchEnabled,
                memberDatasetBlock: compiledDataset.text,
                onEvent: (evt) => {
                  onStreamEvent?.(action, iter, evt);
                  if (evt.type === 'token') tokenBuf += evt.text;
                  if (evt.type === 'thinking') liveThinking += evt.text;
                  if (evt.type === 'search') {
                    liveSearches.push({
                      query: evt.query,
                      source: evt.source,
                      via: evt.via,
                      elapsedMs: evt.elapsedMs,
                      error: evt.error,
                      results: evt.results,
                    });
                  }
                  if (evt.type === 'thinking' || evt.type === 'token' || evt.type === 'search') {
                    emit({
                      slotId,
                      slotIndex,
                      stage: targetStageId,
                      label: stepLabel,
                      state: 'streaming',
                      step: iter,
                      totalSteps: totalIterations,
                      model: effectiveModel,
                      durationMs: Date.now() - tTarget,
                      detail:
                        evt.type === 'search'
                          ? `Searching web: "${evt.query.slice(0, 48)}" (${evt.results.length} hits)…`
                          : evt.type === 'thinking'
                            ? `Thinking in ${meta.roleTitle} (${iter}/${totalIterations})…`
                            : `Streaming ${action} JSON (${iter}/${totalIterations})…`,
                    });
                  }
                },
              })
            : await requestMc5dAiAssist(action, iterationPrompt, ctx, {
                signal,
                modelOverride: slotModelOverride,
                enableThinking: compiledDataset.thinkingEnabled && savedCfg?.enableThinkingStream !== false,
                enableWebSearch: compiledDataset.webSearchEnabled,
                memberDatasetBlock: compiledDataset.text,
              });

          const data = (resp.data ?? {}) as Record<string, unknown>;
          usedLlm = true;
          iterSource = 'llm';
          stepSource = 'llm';
          modelLabel = resp.model;
          logDebug('out', action, `${meta.roleTitle} pass ${iter}/${totalIterations} completed in ${Date.now() - tTarget}ms`, {
            slotId,
            model: resp.model,
            detail: (tokenBuf || JSON.stringify(data)).slice(0, 500),
          });
          recordStepTuning({
            slotId,
            stage: targetStageId,
            label: stepLabel,
            step: iter,
            totalSteps: totalIterations,
            model: resp.model,
            source: 'llm',
            status: 'done',
            startedAt: stepStartedIso,
            completedAt: new Date().toISOString(),
            durationMs: Date.now() - tTarget,
            thinkingStatus: resp.thinkingStatus ?? (resp.thinking ? 'native' : 'not_emitted'),
            thinking: resp.thinking || liveThinking,
            jsonOutput: resp.data ?? data,
            rawOutput: resp.raw ?? (tokenBuf || undefined),
            webSearches: resp.webSearches && resp.webSearches.length > 0 ? resp.webSearches : liveSearches,
            knowledgeDomains: compiledDataset.domains,
            memberNotes,
            customDatasetChars: teamSlot?.customDataset?.length ?? 0,
            webSearchRequested: compiledDataset.webSearchEnabled,
          });

          if (action === 'idea') {
            bundle = normalizeAiAppBundle(data, config.profile);
            if (isGridBoardIdea(cleanHumanQuery) && bundle.widgets.filter((w) => w.qtClass === 'QPushButton').length < 9) {
              bundle = { ...bundle, widgets: buildGridBoardWidgets(config, `${appName} ${cleanHumanQuery}`) };
            }
            currentWidgetsDraft = bundle.widgets;
            emit({
              slotId,
              slotIndex,
              stage: targetStageId,
              label: stepLabel,
              state: 'done',
              step: iter,
              totalSteps: totalIterations,
              model: resp.model,
              durationMs: Date.now() - tTarget,
              detail: `${bundle.widgets.length} UI · ${bundle.handlers.length} HDL · ${bundle.atoms6nf.length} 6NF via ${resp.model}`,
            });
          } else if (action === 'handler') {
            handler = normalizeAiSingleHandler(data, currentWidgetsDraft);
            emit({
              slotId,
              slotIndex,
              stage: targetStageId,
              label: stepLabel,
              state: 'done',
              step: iter,
              totalSteps: totalIterations,
              model: resp.model,
              durationMs: Date.now() - tTarget,
              detail: `Handler #${handler.widgetId}.${handler.event} → ${handler.targetState} via ${resp.model}`,
            });
          } else if (action === 'lisp_loop') {
            const code = typeof data.lispCode === 'string' ? data.lispCode.trim() : '';
            nextLispCode = code || buildFallbackLisp(cleanHumanQuery, currentLispDraft, spec);
            currentLispDraft = nextLispCode;
            emit({
              slotId,
              slotIndex,
              stage: targetStageId,
              label: stepLabel,
              state: 'done',
              step: iter,
              totalSteps: totalIterations,
              model: resp.model,
              durationMs: Date.now() - tTarget,
              detail: `Updated Lisp loop (${nextLispCode.length} chars) via ${resp.model}`,
            });
          } else {
            const parsed = normalizeAiAtoms(data.atoms ?? data.atoms6nf ?? data);
            atoms = parsed.length > 0 ? parsed : buildFallback6nfAtoms(cleanHumanQuery, spec);
            emit({
              slotId,
              slotIndex,
              stage: targetStageId,
              label: stepLabel,
              state: 'done',
              step: iter,
              totalSteps: totalIterations,
              model: resp.model,
              durationMs: Date.now() - tTarget,
              detail: `${atoms.length} 6NF tuples (+ virgin boot setup) via ${resp.model}`,
            });
          }
        } catch (err) {
          if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            aborted = true;
            logDebug('error', action, `Aborted by user during ${meta.roleTitle} (pass ${iter}/${totalIterations}).`, { slotId });
            emit({
              slotId,
              slotIndex,
              stage: targetStageId,
              label: stepLabel,
              state: 'aborted',
              step: iter,
              totalSteps: totalIterations,
              detail: 'Stopped by user.',
            });
          } else {
            const msg = err instanceof Error ? err.message : String(err);
            iterError = msg;
            logDebug('error', action, `${meta.roleTitle} pass ${iter}/${totalIterations} LLM failed; using deterministic synthesis: ${msg}`, {
              slotId,
              model: effectiveModel,
            });
            onThinkingNote?.(action, iter, `[fallback] ${msg}`);
          }
        }
      }

      if (!aborted && iterSource === 'fallback') {
        let fallbackJson: unknown = null;
        if (action === 'idea') {
          bundle = buildFallbackBundle(cleanHumanQuery, config, currentWidgetsDraft, spec);
          currentWidgetsDraft = bundle.widgets;
          fallbackJson = bundle;
          emit({
            slotId,
            slotIndex,
            stage: targetStageId,
            label: stepLabel,
            state: 'fallback',
            step: iter,
            totalSteps: totalIterations,
            model: effectiveModel,
            durationMs: Date.now() - tTarget,
            detail: `${bundle.widgets.length} UI · ${bundle.handlers.length} HDL · ${bundle.atoms6nf.length} 6NF (deterministic)`,
          });
        } else if (action === 'handler') {
          handler = buildFallbackHandler(cleanHumanQuery, rewrite, currentWidgetsDraft);
          fallbackJson = handler;
          emit({
            slotId,
            slotIndex,
            stage: targetStageId,
            label: stepLabel,
            state: 'fallback',
            step: iter,
            totalSteps: totalIterations,
            model: effectiveModel,
            durationMs: Date.now() - tTarget,
            detail: `Handler #${handler.widgetId}.${handler.event} → ${handler.targetState} (deterministic)`,
          });
        } else if (action === 'lisp_loop') {
          nextLispCode = buildFallbackLisp(cleanHumanQuery, currentLispDraft, spec);
          currentLispDraft = nextLispCode;
          fallbackJson = { lispCode: nextLispCode };
          emit({
            slotId,
            slotIndex,
            stage: targetStageId,
            label: stepLabel,
            state: 'fallback',
            step: iter,
            totalSteps: totalIterations,
            model: effectiveModel,
            durationMs: Date.now() - tTarget,
            detail: `Retained/compiled pure-integer Lisp (${nextLispCode.length} chars, deterministic)`,
          });
        } else {
          atoms = buildFallback6nfAtoms(cleanHumanQuery, spec);
          fallbackJson = { atoms };
          emit({
            slotId,
            slotIndex,
            stage: targetStageId,
            label: stepLabel,
            state: 'fallback',
            step: iter,
            totalSteps: totalIterations,
            model: effectiveModel,
            durationMs: Date.now() - tTarget,
            detail: `${atoms.length} 6NF tuples + virgin boot setup (deterministic)`,
          });
        }
        recordStepTuning({
          slotId,
          stage: targetStageId,
          label: stepLabel,
          step: iter,
          totalSteps: totalIterations,
          model: effectiveModel ?? 'deterministic',
          source: useLlm ? 'fallback' : 'offline',
          status: 'fallback',
          startedAt: stepStartedIso,
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - tTarget,
          thinkingStatus: 'fallback_note',
          thinking: `${liveThinking}${iterError ? `[fallback] ${iterError}` : `[deterministic] Synthesized ${action} output offline.`}`.trim(),
          jsonOutput: fallbackJson,
          webSearches: liveSearches,
          knowledgeDomains: compiledDataset.domains,
          memberNotes,
          customDatasetChars: teamSlot?.customDataset?.length ?? 0,
          webSearchRequested: compiledDataset.webSearchEnabled,
          ...(iterError ? { error: iterError } : {}),
        });
        logDebug('out', action, `Deterministic fallback produced output for ${meta.roleTitle} (pass ${iter}/${totalIterations}).`, {
          slotId,
          model: effectiveModel,
        });
      }
    }
  }

  // Optional /dev/fb1 visual snapshot check when Build produced widgets
  if (!aborted && action === 'idea' && bundle) {
    const fb1Frame = buildFb1FrameData(config, bundle.widgets, bundle.appName, 0);
    const snap = renderFb1SnapshotDataUrl(config, bundle.widgets, bundle.appName, '0');
    const httpPayload = buildDevFbHttpPayload(
      config,
      bundle.widgets,
      fb1Frame,
      bundle.appName,
      '0',
      snap?.dataUrl
    );
    const httpUrl = (await publishDevFbFrame(httpPayload)) ?? '/api/devfb';
    visualReport = buildDeterministicVisualReport(config, bundle.widgets, fb1Frame, {
      pngDataUrl: snap?.dataUrl,
      httpUrl,
    });
  }

  const finalSummary = aborted
    ? 'Stopped by user.'
    : action === 'idea' && bundle
      ? `Applied "${bundle.appName}" (${bundle.widgets.length} UI · ${bundle.handlers.length} HDL · ${bundle.atoms6nf.length} 6NF)`
      : action === 'handler' && handler
        ? `Added handler #${handler.widgetId}.${handler.event} → ${handler.targetState}`
        : action === 'lisp_loop' && nextLispCode
          ? `Updated core Lisp loop (${nextLispCode.length} chars)`
          : atoms
            ? `Added ${atoms.length} 6NF atoms (including virgin boot state)`
            : 'Complete';

  const matArtifacts: SpecialistHandoff['artifacts'] =
    action === 'idea'
      ? ['widgets', 'handlers', 'lisp_loop', 'atoms_6nf', ...(visualReport ? (['visual_report'] as const) : [])]
      : action === 'handler'
        ? ['handlers']
        : action === 'lisp_loop'
          ? ['lisp_loop']
          : ['atoms_6nf'];

  pushHandoff(targetStageKey, 'materialize', matArtifacts, finalSummary, '__materialize__');
  logDebug('out', 'materialize', finalSummary, {
    slotId: '__materialize__',
    model: modelLabel,
    detail: `action=${action}, source=${stepSource}, hasSpec=${Boolean(spec)}`,
  });
  emit({
    slotId: '__materialize__',
    slotIndex: 3,
    stage: 'materialize',
    label: 'Apply to Studio 5D',
    state: aborted ? 'aborted' : 'done',
    step: 1,
    totalSteps: 1,
    detail: finalSummary,
  });

  return {
    action,
    rewrite,
    bundle,
    handler,
    lispCode: nextLispCode,
    atoms,
    visualReport,
    usedLlm,
    source: usedLlm ? 'llm' : 'fallback',
    modelLabel,
    stages,
    handoffs,
    debugLogEnabled,
    debugLogEntries,
    stepTuningRecords,
    aborted,
  };
}
