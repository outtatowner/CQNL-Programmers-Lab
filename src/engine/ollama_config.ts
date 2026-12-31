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

export interface StageRecursionConfig {
  uml_draft: number;
  uml_critique: number;
  ux_pre_layout: number;
  ui_synthesize: number;
  logic_synthesize: number;
  ux_post_tidy: number;
  data_synthesize: number;
  visual_verify: number;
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
}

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
    const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
    out.push({
      id,
      stage,
      enabled,
      ...(model ? { model } : {}),
      ...(label ? { label } : {}),
    });
  }
  return out.length > 0
    ? out
    : buildPipelineStepsFromStageSteps(fallbackStageSteps ?? DEFAULT_STAGE_STEPS);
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
    const pipelineSteps = normalizePipelineSteps(parsed.pipelineSteps, normalizedStageSteps);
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
        : normalizedStageSteps,
      pipelineSteps,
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
    };
  }
}

export function saveOllamaConfig(cfg: OllamaStudioConfig): void {
  try {
    const specMode = normalizeCqnlSpecMode(cfg.specMode, cfg.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(cfg.selectedSpecStage, 'idea');
    const pipelineSteps = normalizePipelineSteps(cfg.pipelineSteps, cfg.stageSteps);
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
