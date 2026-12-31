/**
 * Studio Ollama Configuration Panel:
 * - Connection URL + health probe + version + loaded VRAM models (`ps`)
 * - Hardware-aware Default / Plan / Max model recommendations (auto-detect or preset/custom)
 * - Streaming `ollama pull` installer with cancel + CLI fallback when offline
 * - Local installed model manager (assign Default/Plan/Max, inline-confirmed delete)
 * - Generation parameters (`keep_alive`, `num_predict`) persisted in localStorage
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Gauge,
  GripVertical,
  HardDrive,
  Laptop,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_OLLAMA_CONFIG,
  DEFAULT_PIPELINE_STEPS,
  MAX_PIPELINE_STEPS,
  PIPELINE_TEAM_PRESETS,
  STAGE_RECURSION_KEYS,
  buildPresetPipelineSteps,
  deleteOllamaModel,
  deriveStageStepsFromPipeline,
  detectServerHardware,
  fetchOllamaHealth,
  formatModelSize,
  listOllamaModels,
  listRunningOllamaModels,
  loadOllamaConfig,
  makePipelineStepId,
  movePipelineStep,
  normalizePipelineSteps,
  pullOllamaModel,
  saveOllamaConfig,
  type ConfigurableStageKey,
  type OllamaModelInfo,
  type OllamaPullProgress,
  type OllamaRunningModel,
  type OllamaStudioConfig,
  type PipelineStepSlot,
  type PipelineTeamPreset,
  type StageRecursionConfig,
} from '../engine/ollama_config';
import {
  DEFAULT_HARDWARE_PROFILE,
  OLLAMA_HARDWARE_PRESETS,
  isModelInstalled,
  isValidOllamaModelTag,
  normalizeOllamaBaseUrl,
  recommendOllamaModels,
  type ModelFitKind,
  type OllamaHardwareProfile,
  type OllamaTierId,
} from '../engine/ollama_hardware';
import {
  CQNL_AI_MODE_ORDER,
  CQNL_CUSTOM_CONTEXT_MAX_CHARS,
  CQNL_SPEC_MODES,
  CQNL_SPEC_VERSION,
  CQNL_STAGE_META,
  estimateSpecTokens,
  getCqnlStageSpec,
  normalizeCqnlSpecMode,
  normalizeCqnlSpecStage,
  sanitizeCustomContextBlock,
  type CqnlAiMode,
  type CqnlSpecMode,
} from '../engine/cqnl_llm_spec';

interface OllamaModelConfigProps {
  compact?: boolean;
  onSaved?: (cfg: OllamaStudioConfig) => void;
  onClose?: () => void;
}

const STAGE_STEP_LABELS: Record<keyof StageRecursionConfig, { label: string; hint: string }> = {
  uml_draft: { label: 'UML Draft', hint: 'Classes & stories' },
  uml_critique: { label: 'Spec Critique', hint: 'Audit & ratify' },
  ux_pre_layout: { label: 'UX Pre Layout', hint: 'Zones & hierarchy' },
  ui_synthesize: { label: 'UI & Sensors', hint: 'Qt<T> & partIds' },
  logic_synthesize: { label: 'Lisp & Handlers', hint: 'VM loop & events' },
  ux_post_tidy: { label: 'UX Post Tidy', hint: 'Reflow & audit' },
  data_synthesize: { label: '6NF Data', hint: 'Atomic tuples' },
  visual_verify: { label: 'Visual Verify', hint: '/dev/fb LLM pass' },
};

const VISION_SUGGESTIONS = ['qwen2.5vl:7b', 'llava:7b', 'gemma3:12b'];

const TIER_ORDER: ReadonlyArray<OllamaTierId> = ['default', 'plan', 'max'];

const TIER_META: Record<
  OllamaTierId,
  { label: string; short: string; accent: string; ring: string; badge: string }
> = {
  default: {
    label: 'Default',
    short: 'Daily',
    accent: 'text-sky-600 dark:text-sky-400',
    ring: 'border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-500/10',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  plan: {
    label: 'Plan',
    short: 'Reasoning',
    accent: 'text-violet-600 dark:text-violet-400',
    ring: 'border-violet-500 bg-violet-50/70 dark:border-violet-400 dark:bg-violet-500/10',
    badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  max: {
    label: 'Max',
    short: 'Flagship',
    accent: 'text-amber-600 dark:text-amber-400',
    ring: 'border-amber-500 bg-amber-50/70 dark:border-amber-400 dark:bg-amber-500/10',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
};

function fitBadgeClasses(fit: ModelFitKind): string {
  switch (fit) {
    case 'full_vram':
    case 'unified_fit':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'hybrid_offload':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'cpu_only':
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300';
    case 'tight':
    default:
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
  }
}

function formatModifiedDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function OllamaModelConfig({
  compact = false,
  onSaved,
  onClose,
}: OllamaModelConfigProps) {
  const [cfg, setCfg] = useState<OllamaStudioConfig>(() => loadOllamaConfig());
  const [hardware, setHardware] = useState<OllamaHardwareProfile>(
    () => loadOllamaConfig().hardware ?? DEFAULT_HARDWARE_PROFILE
  );
  const [detectedHost, setDetectedHost] = useState<OllamaHardwareProfile | null>(null);
  const [models, setModels] = useState<OllamaModelInfo[]>([]);
  const [runningModels, setRunningModels] = useState<OllamaRunningModel[]>([]);
  const [healthOk, setHealthOk] = useState<boolean | null>(null);
  const [ollamaVersion, setOllamaVersion] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'info' | 'ok' | 'err'; text: string } | null>(null);

  const [pullModelTag, setPullModelTag] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState<OllamaPullProgress | null>(null);
  const pullAbortRef = useRef<AbortController | null>(null);

  const [customTag, setCustomTag] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [showSpecPreview, setShowSpecPreview] = useState(false);
  const [previewStage, setPreviewStage] = useState<CqnlAiMode>(() =>
    normalizeCqnlSpecStage(loadOllamaConfig().selectedSpecStage, 'idea')
  );

  const activeTier: OllamaTierId = cfg.activeTier ?? 'default';
  const tierModels: Record<OllamaTierId, string> = useMemo(
    () => ({
      default: cfg.tierModels?.default || cfg.model || DEFAULT_OLLAMA_CONFIG.model,
      plan: cfg.tierModels?.plan || DEFAULT_OLLAMA_CONFIG.tierModels!.plan,
      max: cfg.tierModels?.max || DEFAULT_OLLAMA_CONFIG.tierModels!.max,
    }),
    [cfg.model, cfg.tierModels]
  );

  const rec = useMemo(() => recommendOllamaModels(hardware), [hardware]);
  const installedNames = useMemo(() => models.map((m) => m.name), [models]);

  const runningSet = useMemo(
    () => new Set(runningModels.map((m) => m.name.toLowerCase())),
    [runningModels]
  );

  const refresh = useCallback(async (overrideBase?: string) => {
    const targetBase = normalizeOllamaBaseUrl(overrideBase ?? cfg.baseUrl);
    setBusy(true);
    setMsg(null);
    try {
      const health = await fetchOllamaHealth(targetBase);
      setHealthOk(health.aiConfigured);
      setOllamaVersion(health.version);
      if (health.aiConfigured) {
        const [list, ps] = await Promise.all([
          listOllamaModels(targetBase),
          listRunningOllamaModels(targetBase),
        ]);
        setModels(list);
        setRunningModels(ps);
        if (list.length === 0) {
          setMsg({
            kind: 'info',
            text: 'Ollama is online, with no local models yet. Pull a recommended tier below.',
          });
        }
      } else {
        setModels([]);
        setRunningModels([]);
        setMsg({
          kind: 'info',
          text: `Ollama is offline at ${targetBase}. You can still pick your hardware tier, save config, or copy the pull commands.`,
        });
      }
    } catch (e) {
      setHealthOk(false);
      setOllamaVersion(undefined);
      setModels([]);
      setRunningModels([]);
      setMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Unable to reach Ollama health route.',
      });
    } finally {
      setBusy(false);
    }
  }, [cfg.baseUrl]);

  useEffect(() => {
    void refresh();
    return () => {
      pullAbortRef.current?.abort();
    };
    // Initial probe on mount; user triggers subsequent probes via Test / Refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDetectHost = async () => {
    setDetecting(true);
    try {
      const host = await detectServerHardware();
      if (host) {
        setDetectedHost(host);
        setHardware(host);
        setMsg({ kind: 'ok', text: `Detected host: ${host.label}` });
      } else {
        setMsg({ kind: 'err', text: 'Could not detect server hardware.' });
      }
    } finally {
      setDetecting(false);
    }
  };

  const handlePresetChange = (presetId: string) => {
    if (presetId === 'detected_host' && detectedHost) {
      setHardware(detectedHost);
      return;
    }
    const found = OLLAMA_HARDWARE_PRESETS.find((p) => p.id === presetId);
    if (found) setHardware({ ...found });
  };

  const updateCustomHw = (patch: Partial<OllamaHardwareProfile>) => {
    setHardware((prev) => {
      const next = { ...prev, ...patch, id: 'custom', source: 'custom' as const };
      if (patch.unifiedMemory) {
        next.vramGb = next.systemRamGb;
      }
      next.label = next.unifiedMemory
        ? `Custom · ${next.systemRamGb}GB Unified`
        : next.vramGb > 0
          ? `Custom · ${next.systemRamGb}GB RAM · ${next.vramGb}GB VRAM`
          : `Custom · ${next.systemRamGb}GB RAM (CPU)`;
      return next;
    });
  };

  const assignTierModel = (tier: OllamaTierId, modelName: string, makeActive = false) => {
    setCfg((prev) => {
      const nextTiers: Record<OllamaTierId, string> = {
        default: prev.tierModels?.default || prev.model || DEFAULT_OLLAMA_CONFIG.model,
        plan: prev.tierModels?.plan || DEFAULT_OLLAMA_CONFIG.tierModels!.plan,
        max: prev.tierModels?.max || DEFAULT_OLLAMA_CONFIG.tierModels!.max,
        [tier]: modelName,
      };
      const nextActive = makeActive ? tier : (prev.activeTier ?? 'default');
      return {
        ...prev,
        activeTier: nextActive,
        tierModels: nextTiers,
        model: nextTiers[nextActive],
        hardware,
      };
    });
    setMsg({
      kind: 'ok',
      text: `Assigned ${modelName} to ${TIER_META[tier].label}${makeActive ? ' (active)' : ''}.`,
    });
  };

  const handleSelectActiveTier = (tier: OllamaTierId) => {
    setCfg((prev) => {
      const nextTiers: Record<OllamaTierId, string> = {
        default: prev.tierModels?.default || prev.model || DEFAULT_OLLAMA_CONFIG.model,
        plan: prev.tierModels?.plan || DEFAULT_OLLAMA_CONFIG.tierModels!.plan,
        max: prev.tierModels?.max || DEFAULT_OLLAMA_CONFIG.tierModels!.max,
      };
      return {
        ...prev,
        activeTier: tier,
        tierModels: nextTiers,
        model: nextTiers[tier],
      };
    });
  };

  const handleApplyAllTiers = () => {
    const nextTiers: Record<OllamaTierId, string> = {
      default: rec.tiers.default.model,
      plan: rec.tiers.plan.model,
      max: rec.tiers.max.model,
    };
    setCfg((prev) => ({
      ...prev,
      tierModels: nextTiers,
      model: nextTiers[prev.activeTier ?? 'default'],
      hardware,
    }));
    setMsg({
      kind: 'ok',
      text: `Applied ${nextTiers.default} / ${nextTiers.plan} / ${nextTiers.max} for ${hardware.label}.`,
    });
  };

  const handlePull = async (tag: string, targetTier?: OllamaTierId) => {
    const cleaned = tag.trim();
    if (!isValidOllamaModelTag(cleaned)) {
      setMsg({
        kind: 'err',
        text: 'Invalid model tag. Use letters, digits, ., _, :, /, - only.',
      });
      return;
    }
    pullAbortRef.current?.abort();
    const controller = new AbortController();
    pullAbortRef.current = controller;
    setPullModelTag(cleaned);
    setPullProgress({ status: 'connecting to Ollama…', percent: 0 });
    setMsg(null);

    try {
      await pullOllamaModel(
        cfg.baseUrl,
        cleaned,
        (prog) => setPullProgress(prog),
        controller.signal
      );
      setPullProgress({ status: 'success', percent: 100 });
      setMsg({ kind: 'ok', text: `Installed ${cleaned}.` });
      if (targetTier) {
        assignTierModel(targetTier, cleaned, targetTier === activeTier);
      }
      setCustomTag('');
      await refresh(cfg.baseUrl);
    } catch (e) {
      if (controller.signal.aborted) {
        setMsg({ kind: 'info', text: `Canceled pull for ${cleaned}.` });
      } else {
        setMsg({
          kind: 'err',
          text: e instanceof Error ? e.message : `Failed to pull ${cleaned}.`,
        });
      }
    } finally {
      setPullModelTag(null);
      pullAbortRef.current = null;
    }
  };

  const handleCancelPull = () => {
    pullAbortRef.current?.abort();
  };

  const handleDelete = async (tag: string) => {
    setDeletingTag(tag);
    setMsg(null);
    try {
      await deleteOllamaModel(cfg.baseUrl, tag);
      setConfirmDelete(null);
      setMsg({ kind: 'ok', text: `Deleted ${tag}.` });
      await refresh(cfg.baseUrl);
    } catch (e) {
      setMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : `Failed to delete ${tag}.`,
      });
    } finally {
      setDeletingTag(null);
    }
  };

  const handleCopyCmd = async (tag: string) => {
    const cmd = `ollama pull ${tag}`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(tag);
      setTimeout(() => setCopiedCmd((prev) => (prev === tag ? null : prev)), 1800);
    } catch {
      setMsg({ kind: 'info', text: `Run locally: ${cmd}` });
    }
  };

  const [dragStepIdx, setDragStepIdx] = useState<number | null>(null);
  const [dropStepIdx, setDropStepIdx] = useState<number | null>(null);
  const [addStagePick, setAddStagePick] = useState<ConfigurableStageKey>('ux_post_tidy');

  const pipelineSteps: PipelineStepSlot[] = useMemo(
    () => normalizePipelineSteps(cfg.pipelineSteps, cfg.stageSteps),
    [cfg.pipelineSteps, cfg.stageSteps]
  );

  const stageSteps: StageRecursionConfig = useMemo(
    () => deriveStageStepsFromPipeline(pipelineSteps),
    [pipelineSteps]
  );

  const updatePipelineSteps = (next: PipelineStepSlot[]) => {
    const trimmed = next.slice(0, MAX_PIPELINE_STEPS);
    setCfg((prev) => ({
      ...prev,
      pipelineSteps: trimmed,
      stageSteps: deriveStageStepsFromPipeline(trimmed),
    }));
  };

  const applyTeamPreset = (presetId: PipelineTeamPreset['id'], label: string) => {
    const existingByStage: Partial<Record<ConfigurableStageKey, string>> = {};
    for (const slot of pipelineSteps) {
      if (slot.model?.trim() && !existingByStage[slot.stage]) {
        existingByStage[slot.stage] = slot.model.trim();
      }
    }
    const next = buildPresetPipelineSteps(presetId, existingByStage);
    updatePipelineSteps(next);
    setMsg({ kind: 'ok', text: `Loaded "${label}" team (${next.length} steps).` });
  };

  const handleStepDrop = (targetIdx: number) => {
    if (dragStepIdx !== null && dragStepIdx !== targetIdx) {
      updatePipelineSteps(movePipelineStep(pipelineSteps, dragStepIdx, targetIdx));
    }
    setDragStepIdx(null);
    setDropStepIdx(null);
  };

  const addPipelineStep = (stage: ConfigurableStageKey, label?: string) => {
    if (pipelineSteps.length >= MAX_PIPELINE_STEPS) {
      setMsg({ kind: 'info', text: `Maximum ${MAX_PIPELINE_STEPS} pipeline steps reached.` });
      return;
    }
    const id = `${makePipelineStepId(stage, pipelineSteps.length)}_${Date.now().toString(36).slice(-3)}`;
    updatePipelineSteps([...pipelineSteps, { id, stage, enabled: true, ...(label ? { label } : {}) }]);
  };

  const addPingPongLoop = (a: ConfigurableStageKey, b: ConfigurableStageKey, aLabel: string, bLabel: string) => {
    if (pipelineSteps.length + 2 > MAX_PIPELINE_STEPS) {
      setMsg({ kind: 'info', text: `Need 2 free slots (max ${MAX_PIPELINE_STEPS} steps).` });
      return;
    }
    const nonce = Date.now().toString(36).slice(-3);
    updatePipelineSteps([
      ...pipelineSteps,
      { id: `${makePipelineStepId(a, pipelineSteps.length)}_${nonce}`, stage: a, enabled: true, label: aLabel },
      { id: `${makePipelineStepId(b, pipelineSteps.length + 1)}_${nonce}`, stage: b, enabled: true, label: bLabel },
    ]);
    setMsg({ kind: 'ok', text: `Added ${aLabel} ↔ ${bLabel} loop.` });
  };

  const duplicateStepAt = (idx: number) => {
    if (pipelineSteps.length >= MAX_PIPELINE_STEPS) return;
    const src = pipelineSteps[idx];
    if (!src) return;
    const copy: PipelineStepSlot = {
      ...src,
      id: `${makePipelineStepId(src.stage, pipelineSteps.length)}_${Date.now().toString(36).slice(-3)}`,
      label: src.label ? `${src.label.slice(0, 30)} #2` : `${STAGE_STEP_LABELS[src.stage].label} #2`,
    };
    const next = [...pipelineSteps];
    next.splice(idx + 1, 0, copy);
    updatePipelineSteps(next);
  };

  const removeStepAt = (idx: number) => {
    if (pipelineSteps.length <= 1) {
      setMsg({ kind: 'info', text: 'Keep at least 1 step in the pipeline.' });
      return;
    }
    updatePipelineSteps(pipelineSteps.filter((_, i) => i !== idx));
  };

  const patchStepAt = (idx: number, patch: Partial<PipelineStepSlot>) => {
    updatePipelineSteps(
      pipelineSteps.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const specMode: CqnlSpecMode = normalizeCqnlSpecMode(cfg.specMode, cfg.sendCqnlSpec);
  const selectedSpecStage: CqnlAiMode = normalizeCqnlSpecStage(cfg.selectedSpecStage, previewStage);
  const effectivePreviewStage: CqnlAiMode = specMode === 'selected' ? selectedSpecStage : previewStage;
  const previewSpec = useMemo(() => getCqnlStageSpec(effectivePreviewStage), [effectivePreviewStage]);
  const customContextValue = cfg.customContextBlock ?? '';
  const customContextTokens = useMemo(
    () => estimateSpecTokens(customContextValue.trim()),
    [customContextValue]
  );

  const handleSave = () => {
    const normalizedBase = normalizeOllamaBaseUrl(cfg.baseUrl);
    const sanitizedCustom = sanitizeCustomContextBlock(cfg.customContextBlock);
    const nextSpecMode = normalizeCqnlSpecMode(cfg.specMode, cfg.sendCqnlSpec);
    const nextSelectedStage = normalizeCqnlSpecStage(cfg.selectedSpecStage, previewStage);
    const nextPipelineSteps = pipelineSteps.length > 0 ? pipelineSteps : DEFAULT_PIPELINE_STEPS;
    const nextCfg: OllamaStudioConfig = {
      ...cfg,
      baseUrl: normalizedBase,
      visualModel: (cfg.visualModel ?? '').trim(),
      enableThinkingStream: cfg.enableThinkingStream !== false,
      enableDebugLog: cfg.enableDebugLog === true,
      specMode: nextSpecMode,
      selectedSpecStage: nextSelectedStage,
      sendCqnlSpec: nextSpecMode !== 'none',
      customContextBlock: sanitizedCustom,
      pipelineSteps: nextPipelineSteps,
      stageSteps: deriveStageStepsFromPipeline(nextPipelineSteps),
      activeTier,
      tierModels,
      model: tierModels[activeTier] || cfg.model,
      hardware,
    };
    setCfg(nextCfg);
    saveOllamaConfig(nextCfg);
    const modeLabel =
      nextSpecMode === 'selected'
        ? `selected (${nextSelectedStage})`
        : nextSpecMode === 'stage_specific'
          ? 'stage-specific'
          : 'user text only';
    setMsg({
      kind: 'ok',
      text: `Saved · ${nextCfg.model} · spec ${modeLabel}${sanitizedCustom ? ' + text' : ''}`,
    });
    onSaved?.(nextCfg);
  };

  return (
    <section
      className={`rounded-xl border border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-100 ${
        compact ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      {/* Header & Connection Status */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                Ollama Configuration
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  healthOk === true
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : healthOk === false
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-slate-500/15 text-slate-500'
                }`}
              >
                <CircleDot className="h-2.5 w-2.5" />
                {healthOk === true ? 'online' : healthOk === false ? 'offline' : 'checking'}
              </span>
              {ollamaVersion && (
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  v{ollamaVersion}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Select local models or install hardware-matched Default / Plan / Max tiers.
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ollama configuration"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Base URL Bar + Running Models */}
      <div className="mb-4 space-y-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-xs">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Ollama Server Address
            </span>
            <input
              type="text"
              value={cfg.baseUrl}
              onChange={(e) => setCfg((c) => ({ ...c, baseUrl: e.target.value }))}
              placeholder="http://127.0.0.1:11434"
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>
          <button
            type="button"
            onClick={() => void refresh(cfg.baseUrl)}
            disabled={busy}
            className="inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Test &amp; Refresh
          </button>
        </div>

        {runningModels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="font-mono uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Loaded in VRAM:
            </span>
            {runningModels.map((rm) => (
              <span
                key={rm.name}
                className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <Zap className="h-2.5 w-2.5" />
                {rm.name}
                {rm.sizeVram ? ` (${formatModelSize(rm.sizeVram)})` : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Active Tier Switcher */}
      <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            Active Studio Tier
          </span>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            Sending <strong className="text-slate-800 dark:text-slate-200">{tierModels[activeTier]}</strong>
          </span>
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {TIER_ORDER.map((tier) => {
            const meta = TIER_META[tier];
            const selected = activeTier === tier;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => handleSelectActiveTier(tier)}
                className={`flex flex-col items-start rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                  selected
                    ? meta.ring
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0E131D] dark:hover:bg-slate-900'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className={`font-mono text-[10px] font-bold uppercase ${meta.accent}`}>
                    {meta.label} · {meta.short}
                  </span>
                  {selected && <Check className={`h-3 w-3 ${meta.accent}`} />}
                </div>
                <span className="mt-0.5 w-full truncate font-mono text-[11px] font-medium text-slate-800 dark:text-slate-100">
                  {tierModels[tier]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Hardware Profile & Recommendations */}
      <div className="mb-4 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Laptop className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
              Hardware Profile &amp; Suggested Tiers
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDetectHost()}
              disabled={detecting}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Gauge className={`h-3 w-3 ${detecting ? 'animate-spin' : ''}`} />
              Auto-Detect Host
            </button>
            <button
              type="button"
              onClick={handleApplyAllTiers}
              className="inline-flex items-center gap-1 rounded bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-500"
            >
              <Sparkles className="h-3 w-3" />
              Apply All 3 Tiers
            </button>
          </div>
        </div>

        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
          <label className="flex flex-col gap-1 text-xs sm:col-span-5">
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              Hardware Preset
            </span>
            <select
              value={hardware.id}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-100"
            >
              {detectedHost && (
                <option value="detected_host">{detectedHost.label}</option>
              )}
              {OLLAMA_HARDWARE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              {hardware.id === 'custom' && (
                <option value="custom">{hardware.label}</option>
              )}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs sm:col-span-2">
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              RAM (GB)
            </span>
            <input
              type="number"
              min={4}
              max={512}
              step={4}
              value={hardware.systemRamGb}
              onChange={(e) =>
                updateCustomHw({ systemRamGb: Math.max(4, Number(e.target.value) || 8) })
              }
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-100"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs sm:col-span-2">
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              VRAM (GB)
            </span>
            <input
              type="number"
              min={0}
              max={192}
              step={2}
              disabled={hardware.unifiedMemory}
              value={hardware.unifiedMemory ? hardware.systemRamGb : hardware.vramGb}
              onChange={(e) =>
                updateCustomHw({ vramGb: Math.max(0, Number(e.target.value) || 0) })
              }
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-100"
            />
          </label>

          <label className="flex items-center gap-2 self-end rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-[#0E131D] sm:col-span-3">
            <input
              type="checkbox"
              checked={hardware.unifiedMemory}
              onChange={(e) => updateCustomHw({ unifiedMemory: e.target.checked })}
              className="h-3.5 w-3.5 rounded accent-violet-600"
            />
            <span className="font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300">
              Unified Memory
            </span>
          </label>
        </div>

        {/* Budget readout */}
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded bg-slate-100/80 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 dark:bg-slate-900/70 dark:text-slate-400">
          <span>
            Class: <strong className="text-slate-900 dark:text-slate-200">{rec.tierClass}</strong>
          </span>
          <span>
            Fast {hardware.unifiedMemory ? 'Unified' : 'VRAM'} Budget:{' '}
            <strong className="text-emerald-700 dark:text-emerald-300">
              {rec.fastBudgetGb} GB
            </strong>
          </span>
          {!hardware.unifiedMemory && (
            <span>
              Hybrid Offload:{' '}
              <strong className="text-sky-700 dark:text-sky-300">
                {rec.hybridBudgetGb} GB
              </strong>
            </span>
          )}
        </div>

        {/* 3 Recommendation Cards */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {TIER_ORDER.map((tier) => {
            const item = rec.tiers[tier];
            const meta = TIER_META[tier];
            const installed = isModelInstalled(item.model, installedNames);
            const isAssigned = tierModels[tier] === item.model;
            const isPullingThis = pullModelTag === item.model;

            return (
              <div
                key={tier}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-[#0E131D]"
              >
                <div>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${meta.badge}`}>
                      {meta.label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${fitBadgeClasses(item.fit)}`}
                    >
                      {item.fitLabel}
                    </span>
                  </div>
                  <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                    {item.model}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    ~{item.approxSizeGb} GB · {item.expectedSpeed}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    {item.rationale}
                  </p>
                </div>

                <div className="mt-2.5 flex items-center gap-1.5">
                  {installed ? (
                    <button
                      type="button"
                      onClick={() => assignTierModel(tier, item.model, true)}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-semibold ${
                        isAssigned
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                          : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                      }`}
                    >
                      <Check className="h-3 w-3" />
                      {isAssigned ? 'Installed · Active' : 'Installed · Use'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(pullModelTag) || healthOk !== true}
                      onClick={() => void handlePull(item.model, tier)}
                      title={
                        healthOk === true
                          ? `Pull ${item.model} via Ollama`
                          : 'Start Ollama or use the copy command button'
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                    >
                      <Download className="h-3 w-3" />
                      {isPullingThis ? 'Pulling…' : 'Install'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyCmd(item.model)}
                    title={`Copy: ollama pull ${item.model}`}
                    className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedCmd === item.model ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Pull Progress */}
      {pullModelTag && pullProgress && (
        <div className="mb-4 rounded-lg border border-sky-300 bg-sky-50/70 p-3 dark:border-sky-500/40 dark:bg-sky-500/10">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-mono text-[11px] font-bold text-sky-900 dark:text-sky-200">
                Pulling {pullModelTag}
              </div>
              <div className="truncate font-mono text-[10px] text-sky-700 dark:text-sky-300">
                {pullProgress.status}
                {pullProgress.total && pullProgress.completed !== undefined
                  ? ` · ${formatModelSize(pullProgress.completed)} / ${formatModelSize(pullProgress.total)}`
                  : ''}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {pullProgress.percent !== undefined && (
                <span className="font-mono text-xs font-bold text-sky-900 dark:text-sky-200">
                  {pullProgress.percent}%
                </span>
              )}
              <button
                type="button"
                onClick={handleCancelPull}
                className="rounded border border-sky-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-[#0B0F17] dark:text-sky-200"
              >
                Cancel
              </button>
            </div>
          </div>
          <progress
            value={pullProgress.percent ?? 12}
            max={100}
            aria-label={`Download progress for ${pullModelTag}`}
            className="h-2 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-sky-600 [&::-webkit-progress-bar]:bg-sky-200/70 [&::-webkit-progress-value]:bg-sky-600 dark:[&::-moz-progress-bar]:bg-sky-400 dark:[&::-webkit-progress-bar]:bg-sky-950 dark:[&::-webkit-progress-value]:bg-sky-400"
          />
        </div>
      )}

      {/* Installed Local Models & Custom Pull */}
      <div className="mb-4 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
              Installed Local Models ({models.length})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={customTag}
              onChange={(e) => setCustomTag(e.target.value)}
              placeholder="e.g. codellama:13b"
              className="w-40 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-100 sm:w-48"
            />
            <button
              type="button"
              disabled={!customTag.trim() || Boolean(pullModelTag) || healthOk !== true}
              onClick={() => void handlePull(customTag)}
              className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-slate-100 dark:text-slate-950"
            >
              <Download className="h-3 w-3" />
              Pull
            </button>
          </div>
        </div>

        {models.length === 0 ? (
          <div className="rounded border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {healthOk === true
              ? 'No models installed on this Ollama host yet. Click Install on a recommended tier or enter a tag above.'
              : 'Connect to a running Ollama host to browse, pull, or delete local models.'}
          </div>
        ) : (
          <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {models.map((m) => {
              const isLoaded = runningSet.has(m.name.toLowerCase());
              const confirming = confirmDelete === m.name;
              return (
                <div
                  key={m.name}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-900/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {m.name}
                      </span>
                      {isLoaded && (
                        <span className="rounded bg-emerald-500/15 px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                          loaded
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {m.size ? formatModelSize(m.size) : 'unknown size'}
                      {m.modifiedAt ? ` · ${formatModifiedDate(m.modifiedAt)}` : ''}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {TIER_ORDER.map((t) => {
                      const assigned = tierModels[t] === m.name;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => assignTierModel(t, m.name, t === activeTier)}
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                            assigned
                              ? TIER_META[t].badge
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          {TIER_META[t].label}
                        </button>
                      );
                    })}
                    {confirming ? (
                      <div className="ml-1 flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingTag === m.name}
                          onClick={() => void handleDelete(m.name)}
                          className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(null)}
                          className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(m.name)}
                        title={`Delete ${m.name}`}
                        aria-label={`Delete ${m.name}`}
                        className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded border border-transparent text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Pipeline Team Order (Drag & Drop + Per-Step Models) */}
      <div className="mb-4 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
              Pipeline Team Order &amp; Per-Step Models
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              Drag steps (or use ↑/↓) to staff back-and-forth expert loops and assign a different Ollama model to any specialist.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
            {PIPELINE_TEAM_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() => applyTeamPreset(preset.id, preset.label)}
                className={`rounded border px-2 py-0.5 transition-colors ${
                  preset.id === 'game_ui'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : preset.id === 'deep_ratify'
                      ? 'border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-300'
                      : preset.id === 'balanced'
                        ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <datalist id="cqnl-step-models">
          {installedNames.map((n) => (
            <option key={`step_inst_${n}`} value={n} />
          ))}
          {VISION_SUGGESTIONS.map((v) => (
            <option key={`step_vis_${v}`} value={v} />
          ))}
        </datalist>

        <div
          className="mb-2.5 space-y-1.5"
          aria-label="Custom ordered pipeline steps"
        >
          {pipelineSteps.map((slot, idx) => {
            const meta = STAGE_STEP_LABELS[slot.stage];
            const isDragging = dragStepIdx === idx;
            const isDropTarget = dropStepIdx === idx && dragStepIdx !== null && dragStepIdx !== idx;
            const enabled = slot.enabled !== false;
            return (
              <div
                key={slot.id}
                draggable
                onDragStart={(e) => {
                  setDragStepIdx(idx);
                  try {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(idx));
                  } catch {
                    /* ignore */
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dropStepIdx !== idx) setDropStepIdx(idx);
                }}
                onDragLeave={() => {
                  if (dropStepIdx === idx) setDropStepIdx(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleStepDrop(idx);
                }}
                onDragEnd={() => {
                  setDragStepIdx(null);
                  setDropStepIdx(null);
                }}
                className={`flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5 transition-colors sm:flex-nowrap ${
                  isDropTarget
                    ? 'border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-500/15'
                    : isDragging
                      ? 'border-violet-400 bg-violet-50/60 opacity-60 dark:border-violet-400 dark:bg-violet-500/15'
                      : enabled
                        ? 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#0E131D]'
                        : 'border-dashed border-slate-200 bg-slate-50/30 opacity-55 dark:border-slate-800 dark:bg-[#0E131D]/40'
                }`}
              >
                <span
                  className="inline-flex cursor-grab items-center text-slate-400 active:cursor-grabbing dark:text-slate-500"
                  title="Drag to reorder"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </span>
                <span className="w-5 shrink-0 text-center font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                  {idx + 1}
                </span>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => patchStepAt(idx, { enabled: e.target.checked })}
                  aria-label={`Enable step ${idx + 1} ${meta.label}`}
                  className="h-3.5 w-3.5 shrink-0 accent-emerald-600"
                />
                <select
                  value={slot.stage}
                  aria-label={`Specialist stage for step ${idx + 1}`}
                  onChange={(e) =>
                    patchStepAt(idx, { stage: e.target.value as ConfigurableStageKey })
                  }
                  className="w-36 shrink-0 rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10.5px] font-semibold text-slate-800 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                >
                  {STAGE_RECURSION_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {STAGE_STEP_LABELS[k].label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={slot.label ?? ''}
                  onChange={(e) => patchStepAt(idx, { label: e.target.value })}
                  placeholder={meta.hint}
                  aria-label={`Custom role label for step ${idx + 1}`}
                  className="w-28 shrink rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-700 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 sm:w-32"
                />
                <input
                  type="text"
                  list="cqnl-step-models"
                  value={slot.model ?? ''}
                  onChange={(e) => patchStepAt(idx, { model: e.target.value })}
                  placeholder={`Default (${tierModels[activeTier]})`}
                  aria-label={`Ollama model override for step ${idx + 1}`}
                  className="min-w-[140px] flex-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <div className="ml-auto flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => updatePipelineSteps(movePipelineStep(pipelineSteps, idx, idx - 1))}
                    title="Move up"
                    aria-label={`Move step ${idx + 1} up`}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === pipelineSteps.length - 1}
                    onClick={() => updatePipelineSteps(movePipelineStep(pipelineSteps, idx, idx + 1))}
                    title="Move down"
                    aria-label={`Move step ${idx + 1} down`}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={pipelineSteps.length >= MAX_PIPELINE_STEPS}
                    onClick={() => duplicateStepAt(idx)}
                    title="Duplicate step for back-and-forth pass"
                    aria-label={`Duplicate step ${idx + 1}`}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-sky-700 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400 dark:hover:text-sky-300"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={pipelineSteps.length <= 1}
                    onClick={() => removeStepAt(idx)}
                    title="Remove step"
                    aria-label={`Remove step ${idx + 1}`}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0B0F17] dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add step / ping-pong loop bar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={addStagePick}
              aria-label="Choose specialist to append"
              onChange={(e) => setAddStagePick(e.target.value as ConfigurableStageKey)}
              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10.5px] text-slate-800 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-100"
            >
              {STAGE_RECURSION_KEYS.map((k) => (
                <option key={k} value={k}>
                  {STAGE_STEP_LABELS[k].label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => addPipelineStep(addStagePick)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[10.5px] font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Plus className="h-3 w-3" />
              Add Step
            </button>
            <button
              type="button"
              onClick={() => addPingPongLoop('ui_synthesize', 'ux_post_tidy', 'UI Polish', 'UX Audit')}
              className="rounded border border-emerald-200 bg-emerald-50/70 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
            >
              + UI ↔ UX Loop
            </button>
            <button
              type="button"
              onClick={() => addPingPongLoop('uml_draft', 'uml_critique', 'Revise Spec', 'Ratify Spec')}
              className="rounded border border-violet-200 bg-violet-50/70 px-2 py-1 font-mono text-[10px] font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300"
            >
              + Draft ↔ Critique
            </button>
          </div>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
            {pipelineSteps.filter((s) => s.enabled !== false).length}/{pipelineSteps.length} active (max {MAX_PIPELINE_STEPS})
          </span>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between">
          <label className="flex flex-1 flex-col gap-1">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Visual Verifier Model (/dev/fb PNG — optional vision override)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                list="cqnl-vision-models"
                value={cfg.visualModel ?? ''}
                onChange={(e) => setCfg((c) => ({ ...c, visualModel: e.target.value }))}
                placeholder={`Leave blank to reuse active (${tierModels[activeTier]})`}
                className="min-w-[210px] flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-100"
              />
              <datalist id="cqnl-vision-models">
                {VISION_SUGGESTIONS.map((v) => (
                  <option key={v} value={v} />
                ))}
                {installedNames.map((n) => (
                  <option key={`inst_${n}`} value={n} />
                ))}
              </datalist>
              {VISION_SUGGESTIONS.slice(0, 2).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setCfg((c) => ({ ...c, visualModel: tag }))}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300"
                >
                  {tag}
                </button>
              ))}
            </div>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200">
              <input
                type="checkbox"
                checked={cfg.enableThinkingStream !== false}
                onChange={(e) => setCfg((c) => ({ ...c, enableThinkingStream: e.target.checked }))}
                className="h-3.5 w-3.5 accent-violet-600"
              />
              Stream Thinking Buffer
            </label>
            <label
              title="Record an append-only error/info/out debug log during pipeline runs and enable Save Log in the 5D Pipeline modal."
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200"
            >
              <input
                type="checkbox"
                checked={cfg.enableDebugLog === true}
                onChange={(e) => setCfg((c) => ({ ...c, enableDebugLog: e.target.checked }))}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              Append-Only Debug Log (error/info/out)
            </label>
          </div>
        </div>
      </div>

      {/* CQNL System Spec & User Custom LLM Context */}
      <div className="mb-4 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
              <FileCode2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              CQNL System Spec &amp; Custom Context
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              Choose whether Ollama receives the selected {CQNL_SPEC_VERSION} spec, the automatic stage-specific spec, or no extra spec alongside your user text.
            </p>
          </div>
        </div>

        {/* 3-Mode Spec Selector */}
        <div
          role="radiogroup"
          aria-label="CQNL System Spec mode"
          className="mb-3 grid grid-cols-1 gap-1.5 sm:grid-cols-3"
        >
          {CQNL_SPEC_MODES.map((opt) => {
            const active = specMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() =>
                  setCfg((c) => ({
                    ...c,
                    specMode: opt.id,
                    sendCqnlSpec: opt.id !== 'none',
                    selectedSpecStage: normalizeCqnlSpecStage(c.selectedSpecStage, previewStage),
                  }))
                }
                className={`flex flex-col items-start rounded-md border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-emerald-500 bg-emerald-50/80 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-emerald-100'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-300 dark:hover:bg-slate-900'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="font-mono text-[10.5px] font-bold">
                    {opt.shortLabel}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
                </div>
                <span className="mt-0.5 text-[10px] leading-snug text-slate-600 dark:text-slate-400">
                  {opt.description}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Spec Picker & Stage Spec Preview Drawer */}
        <div
          className={`mb-3 rounded-md border ${
            specMode === 'none'
              ? 'border-dashed border-slate-200 bg-slate-50/40 opacity-75 dark:border-slate-800 dark:bg-[#0E131D]/50'
              : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#0E131D]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSpecPreview((v) => !v)}
                className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
              >
                {showSpecPreview ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {specMode === 'selected' ? 'Inspect Selected Spec' : 'Inspect Stage Spec'}
              </button>
              <select
                aria-label={specMode === 'selected' ? 'Selected CQNL spec stage' : 'Preview CQNL spec stage'}
                value={effectivePreviewStage}
                onChange={(e) => {
                  const nextStage = e.target.value as CqnlAiMode;
                  setPreviewStage(nextStage);
                  if (specMode === 'selected') {
                    setCfg((c) => ({ ...c, selectedSpecStage: nextStage }));
                  }
                }}
                className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10.5px] text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              >
                {CQNL_AI_MODE_ORDER.map((m) => (
                  <option key={m} value={m}>
                    {CQNL_STAGE_META[m].label} ({m})
                  </option>
                ))}
              </select>
            </div>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              {specMode === 'none'
                ? 'Skipped (user text only)'
                : `${previewSpec.sections.length} modules · ${previewSpec.chars} chars · ~${previewSpec.approxTokens} tok`}
            </span>
          </div>

          {showSpecPreview && (
            <div className="border-t border-slate-200 px-2.5 py-2 dark:border-slate-800">
              {specMode === 'none' ? (
                <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  No CQNL system spec will be prepended. Only the JSON output rule and your Custom Context Block below are sent.
                </p>
              ) : (
                <>
                  <div className="mb-1.5 flex flex-wrap items-center gap-1">
                    {previewSpec.sections.map((sec) => (
                      <span
                        key={sec}
                        className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {sec}
                      </span>
                    ))}
                  </div>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded border border-slate-200 bg-white p-2 font-mono text-[10px] leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
                    {previewSpec.text}
                  </pre>
                </>
              )}
            </div>
          )}
        </div>

        {/* User Custom Context Block */}
        <label className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Custom Context Block (appended to every request)
            </span>
            <div className="flex items-center gap-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
              <span>
                {customContextValue.length}/{CQNL_CUSTOM_CONTEXT_MAX_CHARS} chars · ~{customContextTokens} tok
              </span>
              {customContextValue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCfg((c) => ({ ...c, customContextBlock: '' }))}
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <textarea
            rows={4}
            maxLength={CQNL_CUSTOM_CONTEXT_MAX_CHARS}
            value={customContextValue}
            onChange={(e) =>
              setCfg((c) => ({
                ...c,
                customContextBlock: e.target.value.slice(0, CQNL_CUSTOM_CONTEXT_MAX_CHARS),
              }))
            }
            placeholder="Optional rules, hardware wiring notes, naming conventions, or extra invariants to pass to your LLM on every stage..."
            className="w-full resize-y rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </label>
      </div>

      {/* Runtime Options & Save */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              keep_alive
            </span>
            <input
              type="text"
              value={cfg.keepAlive}
              onChange={(e) => setCfg((c) => ({ ...c, keepAlive: e.target.value }))}
              placeholder="24h"
              className="w-24 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              num_predict
            </span>
            <input
              type="number"
              min={256}
              step={256}
              value={cfg.numPredict}
              onChange={(e) =>
                setCfg((c) => ({
                  ...c,
                  numPredict: Math.max(256, Number(e.target.value) || DEFAULT_OLLAMA_CONFIG.numPredict),
                }))
              }
              className="w-28 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {msg && (
            <span
              className={`max-w-xs truncate font-mono text-[11px] ${
                msg.kind === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : msg.kind === 'err'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
              title={msg.text}
            >
              {msg.text}
            </span>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
          >
            <Save className="h-3.5 w-3.5" />
            Save Configuration
          </button>
        </div>
      </div>
    </section>
  );
}
