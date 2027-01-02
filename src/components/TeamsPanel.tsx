/**
 * Dedicated TEAMs Panel:
 * - Manage 3 editable teams: Research, UX, and Development / Testing.
 * - Configure every member step's specialist stage, label, LLM model, notes, and # iterations (1–5).
 * - Drag-and-drop or arrow reorder, duplicate, remove, enable/disable, or append ping-pong loops.
 * - Attach teams to Build / Handler / Lisp / 6NF and set default team for () → UML Spec → 5D Pipeline.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Globe,
  GripVertical,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import type { CqnlAiMode } from '../engine/cqnl_llm_spec';
import {
  CAPABILITY_META,
  LLM_CAPABILITY_ORDER,
} from '../engine/llm_interposer';
import {
  ACTION_TEAM_BUTTONS,
  DEFAULT_ACTION_TEAM_MAP,
  MAX_PIPELINE_STEPS,
  STAGE_RECURSION_KEYS,
  STEP_NOTES_MAX_CHARS,
  clampStageStep,
  cloneDefaultStudioTeams,
  listOllamaModels,
  loadOllamaConfig,
  makePipelineStepId,
  movePipelineStep,
  normalizeActionTeamMap,
  normalizePipelineTeamSelection,
  normalizeStudioTeams,
  resolveTeamPipelineSteps,
  saveOllamaConfig,
  type ActionTeamButtonKey,
  type ActionTeamMap,
  type ConfigurableStageKey,
  type OllamaStudioConfig,
  type PipelineStepSlot,
  type PipelineTeamSelection,
  type QuorumPolicy,
  type StageRecursionConfig,
  type StudioTeam,
  type StudioTeamId,
} from '../engine/ollama_config';
import {
  STEP_CUSTOM_DATASET_MAX_CHARS,
  TEAM_KNOWLEDGE_DOMAINS,
  buildMemberDatasetPrompt,
  getDefaultDomainsForStage,
  getDefaultWebSearchForStage,
  type TeamKnowledgeDomainId,
} from '../engine/team_member_datasets';

export interface TeamsPanelProps {
  onBackToStudio?: () => void;
  onOpenOllama?: () => void;
  onSaved?: (cfg: OllamaStudioConfig) => void;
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
  multimedia_architect: { label: 'Multimedia (P4)', hint: 'DSI/CSI/ISP/H.264' },
  edge_compute_architect: { label: 'Edge Compute', hint: 'HP0/HP1/LP0 & EPOC' },
};

const VISION_SUGGESTIONS = ['qwen2.5vl:7b', 'llava:7b', 'gemma3:12b'];

const TEAM_ACCENT_STYLES: Record<
  StudioTeam['accent'],
  { border: string; activeCard: string; badge: string; dot: string }
> = {
  violet: {
    border: 'border-violet-300 dark:border-violet-500/40',
    activeCard: 'border-violet-500 bg-violet-50/80 dark:border-violet-400 dark:bg-violet-500/15',
    badge: 'bg-violet-500/15 text-violet-800 dark:text-violet-200',
    dot: 'bg-violet-500',
  },
  emerald: {
    border: 'border-emerald-300 dark:border-emerald-500/40',
    activeCard: 'border-emerald-500 bg-emerald-50/80 dark:border-emerald-400 dark:bg-emerald-500/15',
    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
    dot: 'bg-emerald-500',
  },
  sky: {
    border: 'border-sky-300 dark:border-sky-500/40',
    activeCard: 'border-sky-500 bg-sky-50/80 dark:border-sky-400 dark:bg-sky-500/15',
    badge: 'bg-sky-500/15 text-sky-800 dark:text-sky-200',
    dot: 'bg-sky-500',
  },
};

function countTeamIterations(team: StudioTeam): number {
  return team.steps
    .filter((s) => s.enabled !== false)
    .reduce((sum, s) => sum + clampStageStep(s.iterations, 1), 0);
}

export function TeamsPanel({ onBackToStudio, onOpenOllama, onSaved }: TeamsPanelProps) {
  const [cfg, setCfg] = useState<OllamaStudioConfig>(() => loadOllamaConfig());
  const [teams, setTeams] = useState<StudioTeam[]>(() => normalizeStudioTeams(loadOllamaConfig().teams));
  const [actionTeamMap, setActionTeamMap] = useState<ActionTeamMap>(() =>
    normalizeActionTeamMap(loadOllamaConfig().actionTeamMap)
  );
  const [activePipelineTeam, setActivePipelineTeam] = useState<PipelineTeamSelection>(() =>
    normalizePipelineTeamSelection(loadOllamaConfig().activePipelineTeam)
  );
  const [capabilityTeamMap, setCapabilityTeamMap] = useState<
    Partial<Record<CqnlAiMode, StudioTeamId>>
  >(() => loadOllamaConfig().capabilityTeamMap ?? {});
  const [quorumPolicy, setQuorumPolicy] = useState<QuorumPolicy>(() =>
    loadOllamaConfig().quorumPolicy === 'strict_confirm'
      ? 'strict_confirm'
      : 'auto_when_llm_present'
  );
  const [selectedTeamId, setSelectedTeamId] = useState<StudioTeamId>('research');
  const [installedModels, setInstalledModels] = useState<string[]>([]);
  const [dragStepIdx, setDragStepIdx] = useState<number | null>(null);
  const [dropStepIdx, setDropStepIdx] = useState<number | null>(null);
  const [addStagePick, setAddStagePick] = useState<ConfigurableStageKey>('ux_post_tidy');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'info'; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    const base = loadOllamaConfig().baseUrl;
    listOllamaModels(base)
      .then((list) => {
        if (!alive) return;
        setInstalledModels(list.map((m) => m.name).filter(Boolean));
      })
      .catch(() => {
        /* ignore offline Ollama */
      });
    return () => {
      alive = false;
    };
  }, []);

  const activeTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId) ?? teams[0],
    [teams, selectedTeamId]
  );

  const persistState = (
    nextTeams: StudioTeam[],
    nextActionMap: ActionTeamMap,
    nextPipelineTeam: PipelineTeamSelection,
    message?: string,
    nextCapabilityMap: Partial<Record<CqnlAiMode, StudioTeamId>> = capabilityTeamMap,
    nextQuorumPolicy: QuorumPolicy = quorumPolicy
  ) => {
    const latest = loadOllamaConfig();
    const resolvedSteps = resolveTeamPipelineSteps(nextTeams, nextPipelineTeam);
    const nextCfg: OllamaStudioConfig = {
      ...latest,
      teams: nextTeams,
      actionTeamMap: nextActionMap,
      activePipelineTeam: nextPipelineTeam,
      capabilityTeamMap: nextCapabilityMap,
      quorumPolicy: nextQuorumPolicy,
      pipelineSteps: resolvedSteps,
    };
    saveOllamaConfig(nextCfg);
    setCfg(nextCfg);
    onSaved?.(nextCfg);
    if (message) setNotice({ kind: 'ok', text: message });
  };

  const updateActiveTeamSteps = (updater: (steps: PipelineStepSlot[]) => PipelineStepSlot[]) => {
    setTeams((prev) => {
      const next = prev.map((team) => {
        if (team.id !== selectedTeamId) return team;
        const updated = updater(team.steps).slice(0, MAX_PIPELINE_STEPS);
        return { ...team, steps: updated };
      });
      return next;
    });
    setNotice(null);
  };

  const patchStepAt = (idx: number, patch: Partial<PipelineStepSlot>) => {
    updateActiveTeamSteps((steps) =>
      steps.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const handleStepDrop = (targetIdx: number) => {
    if (dragStepIdx !== null && dragStepIdx !== targetIdx) {
      updateActiveTeamSteps((steps) => movePipelineStep(steps, dragStepIdx, targetIdx));
    }
    setDragStepIdx(null);
    setDropStepIdx(null);
  };

  const [expandedDatasetSlotId, setExpandedDatasetSlotId] = useState<string | null>(null);
  const [previewCompiledSlotId, setPreviewCompiledSlotId] = useState<string | null>(null);

  const toggleDomainForStep = (idx: number, domainId: TeamKnowledgeDomainId) => {
    const step = activeTeam.steps[idx];
    if (!step) return;
    const current = step.knowledgeDomains ?? getDefaultDomainsForStage(step.stage);
    const next = current.includes(domainId)
      ? current.filter((d) => d !== domainId)
      : [...current, domainId];
    patchStepAt(idx, { knowledgeDomains: next });
  };

  const addMemberStep = (stage: ConfigurableStageKey, label?: string) => {
    if (activeTeam.steps.length >= MAX_PIPELINE_STEPS) {
      setNotice({ kind: 'info', text: `Maximum ${MAX_PIPELINE_STEPS} member steps per team.` });
      return;
    }
    const id = `team_${activeTeam.id}_${makePipelineStepId(stage, activeTeam.steps.length)}_${Date.now()
      .toString(36)
      .slice(-3)}`;
    updateActiveTeamSteps((steps) => [
      ...steps,
      {
        id,
        stage,
        enabled: true,
        iterations: 1,
        knowledgeDomains: getDefaultDomainsForStage(stage),
        enableWebSearch: getDefaultWebSearchForStage(stage),
        enableThinking: true,
        ...(label ? { label } : {}),
      },
    ]);
  };

  const addPingPongLoop = (
    a: ConfigurableStageKey,
    b: ConfigurableStageKey,
    aLabel: string,
    bLabel: string
  ) => {
    if (activeTeam.steps.length + 2 > MAX_PIPELINE_STEPS) {
      setNotice({ kind: 'info', text: `Need 2 free slots (max ${MAX_PIPELINE_STEPS}).` });
      return;
    }
    const nonce = Date.now().toString(36).slice(-3);
    updateActiveTeamSteps((steps) => [
      ...steps,
      {
        id: `team_${activeTeam.id}_${a}_${nonce}`,
        stage: a,
        enabled: true,
        label: aLabel,
        iterations: 1,
        knowledgeDomains: getDefaultDomainsForStage(a),
        enableWebSearch: getDefaultWebSearchForStage(a),
        enableThinking: true,
      },
      {
        id: `team_${activeTeam.id}_${b}_${nonce}`,
        stage: b,
        enabled: true,
        label: bLabel,
        iterations: 1,
        knowledgeDomains: getDefaultDomainsForStage(b),
        enableWebSearch: getDefaultWebSearchForStage(b),
        enableThinking: true,
      },
    ]);
    setNotice({ kind: 'ok', text: `Added ${aLabel} ↔ ${bLabel} loop to ${activeTeam.name}.` });
  };

  const duplicateStepAt = (idx: number) => {
    if (activeTeam.steps.length >= MAX_PIPELINE_STEPS) return;
    const src = activeTeam.steps[idx];
    if (!src) return;
    const copy: PipelineStepSlot = {
      ...src,
      id: `team_${activeTeam.id}_${src.stage}_${Date.now().toString(36).slice(-3)}`,
      label: src.label ? `${src.label.slice(0, 30)} #2` : `${STAGE_STEP_LABELS[src.stage].label} #2`,
    };
    updateActiveTeamSteps((steps) => {
      const next = [...steps];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const removeStepAt = (idx: number) => {
    if (activeTeam.steps.length <= 1) {
      setNotice({ kind: 'info', text: 'Keep at least 1 member step in each team.' });
      return;
    }
    updateActiveTeamSteps((steps) => steps.filter((_, i) => i !== idx));
  };

  const handleActionMapChange = (key: ActionTeamButtonKey, teamId: StudioTeamId) => {
    const nextMap = { ...actionTeamMap, [key]: teamId };
    setActionTeamMap(nextMap);
    persistState(teams, nextMap, activePipelineTeam, `Attached ${key.toUpperCase()} to ${teams.find((t) => t.id === teamId)?.name ?? teamId}.`);
  };

  const handleCapabilityMapChange = (cap: CqnlAiMode, teamId: StudioTeamId) => {
    const nextCapMap: Partial<Record<CqnlAiMode, StudioTeamId>> = {
      ...capabilityTeamMap,
      [cap]: teamId,
    };
    setCapabilityTeamMap(nextCapMap);
    persistState(
      teams,
      actionTeamMap,
      activePipelineTeam,
      `Attached ${CAPABILITY_META[cap].shortLabel} to ${teams.find((t) => t.id === teamId)?.name ?? teamId}.`,
      nextCapMap,
      quorumPolicy
    );
  };

  const handleQuorumPolicyChange = (nextPolicy: QuorumPolicy) => {
    setQuorumPolicy(nextPolicy);
    persistState(
      teams,
      actionTeamMap,
      activePipelineTeam,
      nextPolicy === 'strict_confirm'
        ? 'Quorum policy set to Strict Human Confirm for every LLM step.'
        : 'Quorum policy set to Auto when LLM is present (pauses on risk/hold).',
      capabilityTeamMap,
      nextPolicy
    );
  };

  const handlePipelineTeamChange = (next: PipelineTeamSelection) => {
    setActivePipelineTeam(next);
    persistState(
      teams,
      actionTeamMap,
      next,
      next === 'all'
        ? 'Default pipeline set to All 3 Teams (Research → UX → Dev/Test).'
        : `Default pipeline set to ${teams.find((t) => t.id === next)?.name ?? next}.`
    );
  };

  const handleSave = () => {
    persistState(
      teams,
      actionTeamMap,
      activePipelineTeam,
      'Saved all 3 teams, quorum policy & capability attachments.'
    );
  };

  const handleRestoreDefaults = () => {
    const defaults = cloneDefaultStudioTeams();
    const defaultMap = { ...DEFAULT_ACTION_TEAM_MAP };
    setTeams(defaults);
    setActionTeamMap(defaultMap);
    setCapabilityTeamMap({});
    setQuorumPolicy('auto_when_llm_present');
    setActivePipelineTeam('all');
    persistState(
      defaults,
      defaultMap,
      'all',
      'Restored Research, UX, and Development / Testing defaults.',
      {},
      'auto_when_llm_present'
    );
  };

  const activeTierModel = cfg.tierModels?.[cfg.activeTier ?? 'default'] || cfg.model;
  const totalPipelinePasses = useMemo(
    () => resolveTeamPipelineSteps(teams, activePipelineTeam).length,
    [teams, activePipelineTeam]
  );

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-4 overflow-y-auto px-4 py-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#0D121C]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-600/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-mono text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              TEAMs · Specialist Rosters &amp; Attachments
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Staff Research, UX, and Development / Testing with per-member LLM, notes, and iteration counts, then attach them to Studio actions.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenOllama && (
            <button
              type="button"
              onClick={onOpenOllama}
              className="rounded-md border border-violet-300 bg-violet-50 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
            >
              Ollama Models
            </button>
          )}
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Studio 5D
            </button>
          )}
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-violet-500"
          >
            <Save className="h-3.5 w-3.5" />
            Save Teams
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-[11px] ${
            notice.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
          }`}
        >
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* 3 Team Selector Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3" role="tablist" aria-label="Studio teams">
        {teams.map((team) => {
          const style = TEAM_ACCENT_STYLES[team.accent];
          const active = team.id === selectedTeamId;
          const enabledCount = team.steps.filter((s) => s.enabled !== false).length;
          const iterCount = countTeamIterations(team);
          const attachedButtons = ACTION_TEAM_BUTTONS.filter(
            (b) => actionTeamMap[b.key] === team.id
          ).map((b) => b.label);
          return (
            <button
              key={team.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedTeamId(team.id)}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                active
                  ? style.activeCard
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D121C] dark:hover:bg-slate-900/60'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${style.dot}`} />
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                    {team.name}
                  </span>
                </div>
                <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${style.badge}`}>
                  {enabledCount} step{enabledCount === 1 ? '' : 's'} · {iterCount} pass{iterCount === 1 ? '' : 'es'}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                {team.description}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1 font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                {attachedButtons.length > 0 ? (
                  attachedButtons.map((lbl) => (
                    <span
                      key={lbl}
                      className="rounded border border-slate-200 bg-white/80 px-1.5 py-0.5 font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
                    >
                      {lbl}
                    </span>
                  ))
                ) : (
                  <span className="italic opacity-75">Pipeline only (not bound to a quick button)</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Action Attachments + Default Pipeline Selector */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0D121C] lg:col-span-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
              Action Team Attachments (Build / Handler / Lisp / 6NF)
            </div>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              Auto-saved
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ACTION_TEAM_BUTTONS.map((btn) => (
              <label
                key={btn.key}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 dark:border-slate-800 dark:bg-[#0B0F17]"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    {btn.label}
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {btn.roleHint}
                  </div>
                </div>
                <select
                  aria-label={`Team attached to ${btn.label}`}
                  value={actionTeamMap[btn.key]}
                  onChange={(e) => handleActionMapChange(btn.key, e.target.value as StudioTeamId)}
                  className="shrink-0 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-800 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.shortName}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0D121C] lg:col-span-2">
          <div>
            <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
              <Workflow className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              () → UML Spec → 5D Pipeline
            </div>
            <p className="mb-2 text-[10.5px] text-slate-500 dark:text-slate-400">
              Default team executed when clicking the full pipeline button in Studio 5D, UML→Scheme, or landing page.
            </p>
            <select
              aria-label="Default pipeline team"
              value={activePipelineTeam}
              onChange={(e) => handlePipelineTeamChange(e.target.value as PipelineTeamSelection)}
              className="w-full rounded-md border border-violet-300 bg-violet-50/70 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-violet-900 focus:border-violet-500 focus:outline-none dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-100"
            >
              <option value="all">All 3 Teams (Research → UX → Dev/Test)</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} only ({countTeamIterations(t)} passes)
                </option>
              ))}
            </select>
          </div>
          <div className="mt-2 font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
            Expanded executable passes: {totalPipelinePasses} (max {MAX_PIPELINE_STEPS})
          </div>
        </div>
      </div>

      {/* Quorum Interposer Policy & Full Capability -> Team Attachments */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0D121C]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2.5 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-slate-900 dark:text-slate-100">
                LLM Quorum Interposer &amp; Capability → Team Attachments ({LLM_CAPABILITY_ORDER.length} Capabilities)
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Every generative step checks whether a live LLM is present and attaches its matching team &amp; specialist member. Offline calls bypass cleanly.
              </p>
            </div>
          </div>
          <label className="flex shrink-0 items-center gap-2 rounded-lg border border-emerald-300/80 bg-emerald-50/70 px-2.5 py-1.5 dark:border-emerald-500/35 dark:bg-emerald-500/10">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-emerald-900 dark:text-emerald-200">
              Quorum Policy
            </span>
            <select
              aria-label="LLM quorum interposer policy"
              value={quorumPolicy}
              onChange={(e) => handleQuorumPolicyChange(e.target.value as QuorumPolicy)}
              className="rounded border border-emerald-300 bg-white px-2 py-0.5 font-mono text-[10.5px] font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-emerald-500/40 dark:bg-[#0D121C] dark:text-slate-100"
            >
              <option value="auto_when_llm_present">Auto when LLM present (pause on risk/hold)</option>
              <option value="strict_confirm">Strict human confirm every LLM step</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {LLM_CAPABILITY_ORDER.filter((cap) => !CAPABILITY_META[cap].actionButtonKey).map((cap) => {
            const meta = CAPABILITY_META[cap];
            const selectedTeam = capabilityTeamMap[cap] ?? meta.defaultTeamId;
            return (
              <label
                key={cap}
                title={meta.scopeDescription}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-[10.5px] font-bold text-slate-800 dark:text-slate-100">
                    {meta.label}
                  </div>
                  <div className="truncate font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                    {cap} · {meta.roleTitle}
                  </div>
                </div>
                <select
                  aria-label={`Team attached to capability ${meta.label}`}
                  value={selectedTeam}
                  onChange={(e) => handleCapabilityMapChange(cap, e.target.value as StudioTeamId)}
                  className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] font-semibold text-slate-800 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.shortName}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>

      {/* Selected Team Member Steps Builder */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0D121C]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-slate-100">
              <span className={`h-2.5 w-2.5 rounded-full ${TEAM_ACCENT_STYLES[activeTeam.accent].dot}`} />
              <span>{activeTeam.name} · Member Steps</span>
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              Drag steps (or use ↑/↓) to reorder. Each member step supports its own Ollama LLM, custom notes, and 1–5 sequential iterations.
            </p>
          </div>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
            {activeTeam.steps.filter((s) => s.enabled !== false).length}/{activeTeam.steps.length} active ·{' '}
            {countTeamIterations(activeTeam)} total passes
          </span>
        </div>

        <datalist id="cqnl-team-step-models">
          {installedModels.map((n) => (
            <option key={`tm_inst_${n}`} value={n} />
          ))}
          {VISION_SUGGESTIONS.map((v) => (
            <option key={`tm_vis_${v}`} value={v} />
          ))}
        </datalist>

        <div className="mb-3 space-y-2" aria-label={`${activeTeam.name} member steps`}>
          {activeTeam.steps.map((slot, idx) => {
            const meta = STAGE_STEP_LABELS[slot.stage];
            const isDragging = dragStepIdx === idx;
            const isDropTarget = dropStepIdx === idx && dragStepIdx !== null && dragStepIdx !== idx;
            const enabled = slot.enabled !== false;
            const iterations = clampStageStep(slot.iterations, 1);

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
                className={`rounded-lg border p-2.5 transition-colors ${
                  isDropTarget
                    ? 'border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-500/15'
                    : isDragging
                      ? 'border-violet-400 bg-violet-50/60 opacity-60 dark:border-violet-400 dark:bg-violet-500/15'
                      : enabled
                        ? 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#0B0F17]'
                        : 'border-dashed border-slate-200 bg-slate-50/30 opacity-55 dark:border-slate-800 dark:bg-[#0B0F17]/40'
                }`}
              >
                {/* Row 1: Order, Enable, Specialist, Label, LLM, Iterations, Actions */}
                <div className="flex flex-wrap items-center gap-1.5">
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
                    aria-label={`Enable ${activeTeam.name} step ${idx + 1}`}
                    className="h-3.5 w-3.5 shrink-0 accent-emerald-600"
                  />
                  <select
                    value={slot.stage}
                    aria-label={`Specialist stage for ${activeTeam.name} step ${idx + 1}`}
                    onChange={(e) =>
                      patchStepAt(idx, { stage: e.target.value as ConfigurableStageKey })
                    }
                    className="w-36 shrink-0 rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10.5px] font-semibold text-slate-800 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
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
                    aria-label={`Role label for ${activeTeam.name} step ${idx + 1}`}
                    className="w-32 shrink rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-700 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-200"
                  />
                  <input
                    type="text"
                    list="cqnl-team-step-models"
                    value={slot.model ?? ''}
                    onChange={(e) => patchStepAt(idx, { model: e.target.value })}
                    placeholder={`LLM (${activeTierModel})`}
                    aria-label={`LLM model for ${activeTeam.name} step ${idx + 1}`}
                    className="min-w-[140px] flex-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
                  />
                  <label className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-300">
                    <span className="uppercase tracking-wide opacity-75">Iter</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={iterations}
                      aria-label={`Iterations for ${activeTeam.name} step ${idx + 1}`}
                      onChange={(e) =>
                        patchStepAt(idx, { iterations: clampStageStep(Number(e.target.value), 1) })
                      }
                      className="w-10 rounded bg-slate-50 px-1 py-0.5 text-center font-bold text-slate-900 tabular-nums focus:outline-none dark:bg-slate-800 dark:text-slate-100"
                    />
                  </label>
                  <div className="ml-auto flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        updateActiveTeamSteps((steps) => movePipelineStep(steps, idx, idx - 1))
                      }
                      title="Move up"
                      aria-label={`Move step ${idx + 1} up`}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-400 dark:hover:text-slate-100"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeTeam.steps.length - 1}
                      onClick={() =>
                        updateActiveTeamSteps((steps) => movePipelineStep(steps, idx, idx + 1))
                      }
                      title="Move down"
                      aria-label={`Move step ${idx + 1} down`}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-400 dark:hover:text-slate-100"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={activeTeam.steps.length >= MAX_PIPELINE_STEPS}
                      onClick={() => duplicateStepAt(idx)}
                      title="Duplicate step"
                      aria-label={`Duplicate step ${idx + 1}`}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-sky-700 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-400 dark:hover:text-sky-300"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={activeTeam.steps.length <= 1}
                      onClick={() => removeStepAt(idx)}
                      title="Remove step"
                      aria-label={`Remove step ${idx + 1}`}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35 dark:border-slate-700 dark:bg-[#0D121C] dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Row 2: Notes + Capability & Pipeline/On-Demand controls */}
                <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-6">
                  <span className="shrink-0 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Notes
                  </span>
                  <input
                    type="text"
                    maxLength={STEP_NOTES_MAX_CHARS}
                    value={slot.notes ?? ''}
                    onChange={(e) => patchStepAt(idx, { notes: e.target.value })}
                    placeholder="Instructions injected into this member's LLM prompt & tuning log..."
                    aria-label={`Notes for ${activeTeam.name} step ${idx + 1}`}
                    className="min-w-[180px] flex-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-700 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-200"
                  />
                  <select
                    aria-label={`Capability binding for ${activeTeam.name} step ${idx + 1}`}
                    value={slot.capability ?? ''}
                    onChange={(e) =>
                      patchStepAt(idx, {
                        capability: e.target.value ? (e.target.value as CqnlAiMode) : undefined,
                      })
                    }
                    title="Optional explicit LLM capability this specialist handles"
                    className={`shrink-0 rounded border px-1.5 py-1 font-mono text-[9.5px] font-semibold focus:border-violet-500 focus:outline-none ${
                      slot.capability
                        ? 'border-violet-400/70 bg-violet-500/10 text-violet-800 dark:border-violet-500/40 dark:text-violet-200'
                        : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-400'
                    }`}
                  >
                    <option value="">Cap: by stage</option>
                    {LLM_CAPABILITY_ORDER.map((cap) => (
                      <option key={cap} value={cap}>
                        Cap: {CAPABILITY_META[cap].shortLabel}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-pressed={slot.pipelineAutoRun === false}
                    onClick={() =>
                      patchStepAt(idx, {
                        pipelineAutoRun: slot.pipelineAutoRun === false ? true : false,
                      })
                    }
                    title={
                      slot.pipelineAutoRun === false
                        ? 'On-Demand: invoked when its capability runs, skipped in default pipeline sweep.'
                        : 'Pipeline: runs automatically in full pipeline sweeps.'
                    }
                    className={`shrink-0 rounded border px-1.5 py-1 font-mono text-[9.5px] font-semibold transition-colors ${
                      slot.pipelineAutoRun === false
                        ? 'border-amber-400/70 bg-amber-500/15 text-amber-800 dark:border-amber-500/40 dark:text-amber-200'
                        : 'border-emerald-400/60 bg-emerald-500/10 text-emerald-800 dark:border-emerald-500/35 dark:text-emerald-200'
                    }`}
                  >
                    {slot.pipelineAutoRun === false ? 'On-Demand' : 'Pipeline'}
                  </button>
                </div>

                {/* Row 3: Per-Member Domain Dataset Packs + Thinking & Web Search Controls */}
                {(() => {
                  const activeDomains = slot.knowledgeDomains ?? getDefaultDomainsForStage(slot.stage);
                  const webSearchOn =
                    typeof slot.enableWebSearch === 'boolean'
                      ? slot.enableWebSearch
                      : getDefaultWebSearchForStage(slot.stage);
                  const thinkingOn = slot.enableThinking !== false;
                  const compiled = buildMemberDatasetPrompt({
                    stage: slot.stage,
                    label: slot.label,
                    knowledgeDomains: activeDomains,
                    customDataset: slot.customDataset,
                    notes: slot.notes,
                    enableWebSearch: webSearchOn,
                    enableThinking: thinkingOn,
                  });
                  const isExpanded = expandedDatasetSlotId === slot.id;
                  const isPreviewOpen = previewCompiledSlotId === slot.id;

                  return (
                    <div className="mt-2 space-y-1.5 pl-6">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="shrink-0 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                          Dataset
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {TEAM_KNOWLEDGE_DOMAINS.map((pack) => {
                            const selected = activeDomains.includes(pack.id);
                            return (
                              <button
                                key={pack.id}
                                type="button"
                                onClick={() => toggleDomainForStep(idx, pack.id)}
                                title={`${pack.title}: ${pack.summary}`}
                                aria-pressed={selected}
                                className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold transition-colors ${
                                  selected
                                    ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-200'
                                    : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-500 dark:hover:text-slate-200'
                                }`}
                              >
                                {pack.shortLabel}
                              </button>
                            );
                          })}
                        </div>

                        <div className="ml-auto flex flex-wrap items-center gap-1.5">
                          <label
                            title="Request thinking/reasoning buffer capture for this agent (gracefully falls back when a model does not emit reasoning tokens)."
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-sky-700 dark:text-sky-300"
                          >
                            <input
                              type="checkbox"
                              checked={thinkingOn}
                              onChange={(e) => patchStepAt(idx, { enableThinking: e.target.checked })}
                              className="h-3 w-3 accent-sky-500"
                            />
                            <Brain className="h-3 w-3" />
                            <span>Think</span>
                          </label>
                          <label
                            title="Insist on live web searches to refine technical definitions, pinouts, and protocols when this member is capable."
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            <input
                              type="checkbox"
                              checked={webSearchOn}
                              onChange={(e) => patchStepAt(idx, { enableWebSearch: e.target.checked })}
                              className="h-3 w-3 accent-emerald-500"
                            />
                            <Globe className="h-3 w-3" />
                            <span>Web Search</span>
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDatasetSlotId(isExpanded ? null : slot.id)
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3 w-3" />
                            ) : (
                              <ChevronRight className="h-3 w-3" />
                            )}
                            <BookOpen className="h-3 w-3" />
                            <span className="tabular-nums">~{compiled.approxTokens} tok</span>
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="space-y-2 rounded-lg border border-slate-200 bg-white/80 p-2.5 dark:border-slate-800 dark:bg-[#080B12]">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              Member Custom Reference Dataset ({slot.label || meta.label})
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400 tabular-nums">
                                {(slot.customDataset?.length ?? 0)}/{STEP_CUSTOM_DATASET_MAX_CHARS} chars · total ~{compiled.approxTokens} tok
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewCompiledSlotId(isPreviewOpen ? null : slot.id)
                                }
                                className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                              >
                                {isPreviewOpen ? 'Hide Compiled Pack' : 'Inspect Full Pack'}
                              </button>
                            </div>
                          </div>
                          <textarea
                            rows={4}
                            maxLength={STEP_CUSTOM_DATASET_MAX_CHARS}
                            value={slot.customDataset ?? ''}
                            onChange={(e) =>
                              patchStepAt(idx, {
                                customDataset: e.target.value.slice(0, STEP_CUSTOM_DATASET_MAX_CHARS),
                              })
                            }
                            placeholder="Paste member-specific CQNL/EBBE/4dOS/Qt<T>/ASM/LISP/EPOC examples, pinout tables, calibration constants, or JSON tuning exemplars..."
                            aria-label={`Custom reference dataset for ${activeTeam.name} step ${idx + 1}`}
                            className="w-full rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10.5px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-200"
                          />
                          {isPreviewOpen && (
                            <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded border border-slate-200 bg-slate-100 p-2 font-mono text-[10px] leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#05080F] dark:text-slate-300">
                              {compiled.text || '(No domain packs or custom dataset enabled for this member.)'}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>

        {/* Add step / ping-pong helpers */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={addStagePick}
              aria-label="Choose specialist to append"
              onChange={(e) => setAddStagePick(e.target.value as ConfigurableStageKey)}
              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10.5px] text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            >
              {STAGE_RECURSION_KEYS.map((k) => (
                <option key={k} value={k}>
                  {STAGE_STEP_LABELS[k].label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => addMemberStep(addStagePick)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[10.5px] font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Plus className="h-3 w-3" />
              Add Member Step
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
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            Save Teams to apply across Pipeline, Build, Handler, Lisp &amp; 6NF.
          </span>
        </div>
      </div>
    </div>
  );
}
