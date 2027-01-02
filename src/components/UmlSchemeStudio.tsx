import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Cpu,
  Film,
  GitBranch,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Esp32BoardConfig } from '../engine/esp32s3';
import { requestMc5dAiStream } from '../engine/mc5d_ai_client';
import { invokeLlmWithInterposer } from '../engine/llm_interposer';
import type { PipelineDebugLogEntry } from '../engine/pipeline_debug_log';
import type { SpecialistHandoff } from '../engine/specialist_bus';
import { normalizeAiAppBundle } from '../engine/mc5d_block_modal';
import {
  compileUmlToScheme,
  exportUmlToTextDsl,
  materializeUmlToStudio5d,
  parseUmlTextDsl,
  type MaterializedUmlBundle,
  type UmlAttribute,
  type UmlClassNode,
  type UmlModel,
  type UmlOperation,
  type UmlRelationKind,
  type UmlStereotype,
} from '../engine/uml_to_scheme';
import {
  aggregateUmlUserStories,
  applyEnrichedBundleToMaterialized,
  buildUserStoryLlmPrompt,
  synthesizeFallbackFromStories,
  type UmlUserStoryAnnotation,
} from '../engine/uml_user_stories';
import {
  approveContractByAi,
  approveContractByHuman,
  buildSpecificationDocument,
  reopenContractAsWorkingSpec,
  type SpecificationDocument,
} from '../engine/uml_spec_doc';
import { buildPrintableSpecHtml } from '../engine/cqnl_project_bundle';
import {
  DEFAULT_PIPELINE_STEPS,
  DEFAULT_STAGE_STEPS,
  deriveStageStepsFromPipeline,
  getTeamDisplayLabel,
  loadOllamaConfig,
  normalizePipelineTeamSelection,
  normalizeStudioTeams,
  resolveTeamPipelineSteps,
  saveOllamaConfig,
  type PipelineStepSlot,
  type PipelineTeamSelection,
  type StageRecursionConfig,
  type StudioTeam,
} from '../engine/ollama_config';
import {
  runRecursiveAppPipeline,
  runSpecRefinementRound,
  type PipelineStageStatus,
} from '../engine/recursive_pipeline';
import type { VisualVerificationResult } from '../engine/visual_fb_verifier';
import type { SpecQueryRewriteResult } from '../engine/spec_query_rewrite';
import { CodeHighlight, type CodeLang } from './CodeHighlight';
import {
  type QuorumDecision,
  type QuorumInterposerState,
} from '../engine/llm_interposer';
import { PipelineProgressModal } from './PipelineProgressModal';
import {
  upsertStepTuningRecord,
  type StepTuningRecord,
} from '../engine/step_tuning_log';
import {
  exportStoryJson,
  getStoryTotalDurationMs,
  removeVisualStoryFromUmlModel,
  type Studio5dStory,
} from '../engine/studio5d_story';
import { SpecDocumentPanel } from './SpecDocumentPanel';

interface UmlSchemeStudioProps {
  config: Esp32BoardConfig;
  model: UmlModel;
  onChangeModel: (next: UmlModel) => void;
  specDoc?: SpecificationDocument | null;
  onChangeSpecDoc?: (next: SpecificationDocument) => void;
  onMaterializeToStudio: (
    bundle: MaterializedUmlBundle,
    targetView: 'studio' | 'epoc' | 'wysiwyg',
    spec?: SpecificationDocument
  ) => void;
  onPresentVisualStory?: (story: Studio5dStory) => void;
  onBackToStudio?: () => void;
}

type CodeViewTab = 'r5rs' | 'cqnl' | 'asm' | 'epoc_cpp' | 'perl5005';

const CODE_TABS: Array<{ id: CodeViewTab; label: string; lang: CodeLang }> = [
  { id: 'r5rs', label: 'R5RS Scheme', lang: 'lisp' },
  { id: 'cqnl', label: 'CQNL Static', lang: 'lisp' },
  { id: 'asm', label: 'ASM', lang: 'asm' },
  { id: 'epoc_cpp', label: 'EPOC 44:16:4', lang: 'cpp' },
  { id: 'perl5005', label: 'Wire Bridge', lang: 'plain' },
];

const STEREOTYPES: UmlStereotype[] = [
  'specialist',
  'state-machine',
  'contract',
  'actor',
  'boundary',
  'entity',
];

const STEREO_ACCENT: Record<UmlStereotype, string> = {
  specialist: 'border-sky-400/70 bg-sky-50/90 text-sky-900 dark:border-sky-500/60 dark:bg-sky-500/15 dark:text-sky-200',
  'state-machine': 'border-violet-400/70 bg-violet-50/90 text-violet-900 dark:border-violet-500/60 dark:bg-violet-500/15 dark:text-violet-200',
  contract: 'border-emerald-400/70 bg-emerald-50/90 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-200',
  actor: 'border-amber-400/70 bg-amber-50/90 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/15 dark:text-amber-200',
  boundary: 'border-cyan-400/70 bg-cyan-50/90 text-cyan-900 dark:border-cyan-500/60 dark:bg-cyan-500/15 dark:text-cyan-200',
  entity: 'border-slate-400/70 bg-slate-100 text-slate-900 dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-100',
};

const CARD_W = 238;
const CARD_H = 164;

const RELATION_KINDS: UmlRelationKind[] = [
  'message',
  'inheritance',
  'composition',
  'association',
  'dependency',
];

export function UmlSchemeStudio({
  config,
  model,
  onChangeModel,
  specDoc,
  onChangeSpecDoc,
  onMaterializeToStudio,
  onPresentVisualStory,
  onBackToStudio,
}: UmlSchemeStudioProps) {
  const [selectedClassId, setSelectedClassId] = useState<string | null>(
    () => model.classes[0]?.id ?? null
  );
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'diagram' | 'dsl'>('diagram');
  const [dslDraft, setDslDraft] = useState<string>(() => exportUmlToTextDsl(model));
  const [dslErrors, setDslErrors] = useState<string[]>([]);
  const [codeTab, setCodeTab] = useState<CodeViewTab>('r5rs');
  const [copied, setCopied] = useState(false);
  const [materializedNotice, setMaterializedNotice] = useState<{
    tone: 'ok' | 'fallback';
    text: string;
  } | null>(null);
  const [isMaterializing, setIsMaterializing] = useState(false);
  const [useLlmEnrichment, setUseLlmEnrichment] = useState(true);
  const [newStoryText, setNewStoryText] = useState('');
  const [newStoryActor, setNewStoryActor] = useState('');
  const [newStoryTarget, setNewStoryTarget] = useState('');
  const [specIdeaInput, setSpecIdeaInput] = useState('');
  const [specBusy, setSpecBusy] = useState<'draft' | 'refine' | 'pipeline' | null>(null);
  const [pipeTeamPick, setPipeTeamPick] = useState<PipelineTeamSelection>(() =>
    normalizePipelineTeamSelection(loadOllamaConfig().activePipelineTeam)
  );
  const [pipeTeams] = useState<StudioTeam[]>(() => normalizeStudioTeams(loadOllamaConfig().teams));
  const [pipeModalOpen, setPipeModalOpen] = useState(false);
  const [pipeStages, setPipeStages] = useState<PipelineStageStatus[]>([]);
  const [pipeThinking, setPipeThinking] = useState('');
  const [pipeTokens, setPipeTokens] = useState('');
  const [pipeVisual, setPipeVisual] = useState<VisualVerificationResult | null>(null);
  const [pipeSpecReview, setPipeSpecReview] = useState<SpecQueryRewriteResult | null>(null);
  const [pipeHandoffs, setPipeHandoffs] = useState<SpecialistHandoff[]>([]);
  const [pipeDebugEnabled, setPipeDebugEnabled] = useState(false);
  const [pipeDebugEntries, setPipeDebugEntries] = useState<PipelineDebugLogEntry[]>([]);
  const [pipeStepTuningRecords, setPipeStepTuningRecords] = useState<StepTuningRecord[]>([]);
  const [pipeStartedAt, setPipeStartedAt] = useState(0);
  const [pipeSteps, setPipeSteps] = useState<StageRecursionConfig>(() => ({ ...DEFAULT_STAGE_STEPS }));
  const [pipeRoster, setPipeRoster] = useState<PipelineStepSlot[]>(() =>
    DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s }))
  );
  const [pipeModel, setPipeModel] = useState('local-ollama');
  const [pipeErr, setPipeErr] = useState<string | null>(null);
  const [pipeQuorumState, setPipeQuorumState] = useState<QuorumInterposerState | null>(null);
  const [pipeAwaitingDecision, setPipeAwaitingDecision] = useState(false);
  const [pipeAttachedTeamLabel, setPipeAttachedTeamLabel] = useState<string | null>(null);
  const pipeQuorumResolverRef = useRef<((d: QuorumDecision) => void) | null>(null);
  const pipeAbortRef = useRef<AbortController | null>(null);
  const [showSpecPanel, setShowSpecPanel] = useState(false);
  const [localSpec, setLocalSpec] = useState<SpecificationDocument | null>(null);

  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const compiled = useMemo(() => compileUmlToScheme(model, config), [model, config]);
  const userStories = useMemo(() => model.userStories ?? [], [model.userStories]);
  const aggregatedStories = useMemo(
    () => aggregateUmlUserStories(userStories),
    [userStories]
  );
  const selectedClass = model.classes.find((c) => c.id === selectedClassId) ?? model.classes[0] ?? null;
  const selectedRel = model.relations.find((r) => r.id === selectedRelId) ?? null;

  const lastLocalModelRef = useRef<UmlModel | null>(null);

  useEffect(() => {
    setSelectedClassId((prev) => {
      if (prev && model.classes.some((c) => c.id === prev)) return prev;
      return model.classes[0]?.id ?? null;
    });
    setSelectedRelId((prev) => {
      if (prev && model.relations.some((r) => r.id === prev)) return prev;
      return null;
    });
    if (lastLocalModelRef.current !== model) {
      setDslDraft(exportUmlToTextDsl(model));
      setDslErrors([]);
    }
  }, [model]);

  const commitModel = (next: UmlModel) => {
    lastLocalModelRef.current = next;
    onChangeModel(next);
    setDslDraft(exportUmlToTextDsl(next));
    setDslErrors([]);
  };

  const handleAddStory = () => {
    const text = newStoryText.trim();
    if (!text) return;
    const isRel = newStoryTarget.startsWith('rel:');
    const nextStory: UmlUserStoryAnnotation = {
      id: `story_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
      text,
      ...(newStoryActor.trim() ? { actor: newStoryActor.trim() } : {}),
      ...(newStoryTarget && !isRel ? { targetClassId: newStoryTarget } : {}),
      ...(isRel ? { targetRelationId: newStoryTarget.slice(4) } : {}),
    };
    commitModel({
      ...model,
      userStories: [...userStories, nextStory],
    });
    setNewStoryText('');
    setNewStoryActor('');
  };

  const handleUpdateStory = (storyId: string, patch: Partial<UmlUserStoryAnnotation>) => {
    commitModel({
      ...model,
      userStories: userStories.map((s) => (s.id === storyId ? { ...s, ...patch } : s)),
    });
  };

  const handleDeleteStory = (storyId: string) => {
    commitModel({
      ...model,
      userStories: userStories.filter((s) => s.id !== storyId),
    });
  };

  const handleAddClass = () => {
    const idx = model.classes.length;
    const slot = (idx % 4) as 0 | 1 | 2 | 3;
    const core = (slot >= 2 ? 1 : 0) as 0 | 1;
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const newCls: UmlClassNode = {
      id: `cls_custom_${Date.now().toString(36).slice(-4)}`,
      name: `Specialist${idx + 1}`,
      stereotype: 'specialist',
      core,
      threadSlot: slot,
      x: 24 + col * 292,
      y: 26 + row * 204,
      attributes: [{ visibility: '+', name: 'level', type: 'int16', initialValue: '42' }],
      operations: [
        {
          visibility: '+',
          name: 'step',
          params: '',
          returnType: 'int32',
          schemeExpr: '(+ level 1)',
        },
      ],
      invariants: ['(>= level 1)'],
    };
    const next: UmlModel = { ...model, classes: [...model.classes, newCls] };
    commitModel(next);
    setSelectedClassId(newCls.id);
  };

  const handleUpdateClass = (classId: string, patch: Partial<UmlClassNode>) => {
    commitModel({
      ...model,
      classes: model.classes.map((c) => (c.id === classId ? { ...c, ...patch } : c)),
    });
  };

  const handleDeleteClass = (classId: string) => {
    const nextClasses = model.classes.filter((c) => c.id !== classId);
    const nextRelations = model.relations.filter(
      (r) => r.fromId !== classId && r.toId !== classId
    );
    commitModel({ ...model, classes: nextClasses, relations: nextRelations });
    setSelectedClassId(nextClasses[0]?.id ?? null);
  };

  const handleDslChange = (raw: string) => {
    setDslDraft(raw);
    const parsed = parseUmlTextDsl(raw, model);
    setDslErrors(parsed.errors);
    if (parsed.errors.length === 0) {
      onChangeModel(parsed.model);
    }
  };

  const handleAutoLayout = () => {
    const nextClasses = model.classes.map((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      return {
        ...c,
        x: 24 + col * 292,
        y: 26 + row * 204,
      };
    });
    commitModel({ ...model, classes: nextClasses });
  };

  const handleUpdateRelation = (
    relId: string,
    patch: Partial<{ kind: UmlRelationKind; label: string }>
  ) => {
    commitModel({
      ...model,
      relations: model.relations.map((r) => (r.id === relId ? { ...r, ...patch } : r)),
    });
  };

  const handleDeleteRelation = (relId: string) => {
    commitModel({
      ...model,
      relations: model.relations.filter((r) => r.id !== relId),
    });
    if (selectedRelId === relId) setSelectedRelId(null);
  };

  const handleAddAttribute = (cls: UmlClassNode) => {
    const idx = cls.attributes.length + 1;
    const nextAttr: UmlAttribute = {
      visibility: '+',
      name: `val${idx}`,
      type: 'int16',
      initialValue: '0',
    };
    handleUpdateClass(cls.id, { attributes: [...cls.attributes, nextAttr] });
  };

  const handleAddOperation = (cls: UmlClassNode) => {
    const idx = cls.operations.length + 1;
    const refAttr = cls.attributes[0]?.name || '0';
    const nextOp: UmlOperation = {
      visibility: '+',
      name: `op${idx}`,
      params: '',
      returnType: 'int32',
      schemeExpr: `(+ ${refAttr} 1)`,
    };
    handleUpdateClass(cls.id, { operations: [...cls.operations, nextOp] });
  };

  const handleAddInvariant = (cls: UmlClassNode) => {
    const refAttr = cls.attributes[0]?.name || '0';
    handleUpdateClass(cls.id, {
      invariants: [...cls.invariants, `(>= ${refAttr} 0)`],
    });
  };

  const handlePointerDownCard = (e: React.PointerEvent, cls: UmlClassNode) => {
    e.stopPropagation();
    if (editingClassId === cls.id) return;
    if (linkMode) {
      if (!linkSourceId) {
        setLinkSourceId(cls.id);
        setSelectedClassId(cls.id);
        setSelectedRelId(null);
        return;
      }
      if (linkSourceId !== cls.id) {
        const fromCls = model.classes.find((c) => c.id === linkSourceId);
        const nextRel = {
          id: `rel_${Date.now().toString(36).slice(-4)}`,
          fromId: linkSourceId,
          toId: cls.id,
          kind: 'message' as UmlRelationKind,
          label: `<<44:16:4>> ${fromCls?.operations[0]?.name ?? 'sync'}()`,
        };
        commitModel({ ...model, relations: [...model.relations, nextRel] });
        setSelectedRelId(nextRel.id);
      }
      setLinkSourceId(null);
      setLinkMode(false);
      return;
    }
    setSelectedClassId(cls.id);
    setSelectedRelId(null);
    dragRef.current = {
      id: cls.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: cls.x,
      origY: cls.y,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const nx = Math.max(8, Math.min(540, Math.round((drag.origX + dx) / 8) * 8));
    const ny = Math.max(8, Math.min(340, Math.round((drag.origY + dy) / 8) * 8));
    onChangeModel({
      ...model,
      classes: model.classes.map((c) => (c.id === drag.id ? { ...c, x: nx, y: ny } : c)),
    });
  };

  const handleCanvasPointerUp = () => {
    if (dragRef.current) {
      setDslDraft(exportUmlToTextDsl(model));
    }
    dragRef.current = null;
  };

  const liveSpec = useMemo(() => {
    const baseSpec = specDoc ?? localSpec;
    return buildSpecificationDocument(model, compiled, config, {
      ideaPrompt: specIdeaInput.trim() || baseSpec?.ideaPrompt || model.description || model.name,
      rounds: baseSpec?.rounds ?? [],
      ratifiedOverride: baseSpec?.ratified,
      version: baseSpec?.version ?? 1,
      previousId: baseSpec?.id,
      status: baseSpec?.status,
      quorum: baseSpec?.quorum,
      contractSeal: baseSpec?.contractSeal,
      reopenHistory: baseSpec?.reopenHistory,
    });
  }, [compiled, config, localSpec, model, specDoc, specIdeaInput]);

  const commitSpec = (next: SpecificationDocument) => {
    setLocalSpec(next);
    onChangeSpecDoc?.(next);
  };

  const handleRunRecursivePipelineHere = async (targetView: 'studio' | 'spec') => {
    if (specBusy) return;
    const idea = specIdeaInput.trim() || model.description || model.name || 'Interactive ESP32 Sensor App';
    const ollamaCfg = loadOllamaConfig();
    const latestTeams = normalizeStudioTeams(ollamaCfg.teams);
    const teamLabel = getTeamDisplayLabel(latestTeams, pipeTeamPick);
    const roster = resolveTeamPipelineSteps(latestTeams, pipeTeamPick);
    const steps = deriveStageStepsFromPipeline(roster);
    pipeAbortRef.current?.abort();
    const controller = new AbortController();
    pipeAbortRef.current = controller;
    setSpecBusy(targetView === 'studio' ? 'pipeline' : 'draft');
    setPipeErr(null);
    setPipeStages([]);
    setPipeThinking('');
    setPipeTokens('');
    setPipeVisual(null);
    setPipeSpecReview(null);
    setPipeHandoffs([]);
    setPipeDebugEnabled(ollamaCfg.enableDebugLog === true);
    setPipeDebugEntries([]);
    setPipeStepTuningRecords([]);
    setPipeSteps(steps);
    setPipeRoster(roster);
    setPipeQuorumState(null);
    setPipeAwaitingDecision(false);
    setPipeAttachedTeamLabel(teamLabel);
    setPipeModel(ollamaCfg.model || 'local-ollama');
    setPipeStartedAt(Date.now());
    setPipeModalOpen(true);
    try {
      const activeSpec = specDoc ?? localSpec;
      const result = await runRecursiveAppPipeline({
        idea,
        config,
        existingModel: model.classes.length > 0 && !specIdeaInput.trim() ? model : undefined,
        existingSpec: activeSpec,
        stageSteps: steps,
        pipelineSteps: roster,
        teamLabel,
        visualModel: ollamaCfg.visualModel,
        useLlm: useLlmEnrichment,
        streamThinking: true,
        debugLog: ollamaCfg.enableDebugLog === true,
        signal: controller.signal,
        onProgress: (st) => {
          if (st.model) setPipeModel(st.model);
          setPipeStages((prev) => {
            const idx = prev.findIndex((p) =>
              st.slotId && p.slotId
                ? p.slotId === st.slotId
                : p.stage === st.stage && p.step === st.step && p.round === st.round
            );
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = st;
              return copy;
            }
            return [...prev, st];
          });
        },
        onStreamEvent: (stage, step, evt) => {
          if (evt.type === 'start') {
            setPipeModel(evt.model);
            setPipeThinking((prev) => `${prev}${prev ? '\n' : ''}── [${stage} #${step}] ${evt.model} ──\n`);
          } else if (evt.type === 'search') {
            setPipeThinking((prev) =>
              `${prev}${prev ? '\n' : ''}[web-search:${stage} #${step}] "${evt.query}" (${evt.results.length} hits via ${evt.source})\n`.slice(-48000)
            );
          } else if (evt.type === 'thinking') {
            setPipeThinking((prev) => (prev + evt.text).slice(-48000));
          } else if (evt.type === 'token') {
            setPipeTokens((prev) => (prev + evt.text).slice(-48000));
          }
        },
        onThinkingNote: (stage, step, text) => {
          setPipeThinking((prev) => `${prev}${prev ? '\n' : ''}[${stage} #${step}] ${text}\n`.slice(-48000));
        },
        onHandoff: (h) => {
          setPipeHandoffs((prev) => [...prev, h]);
        },
        onDebugLog: (entry) => {
          setPipeDebugEntries((prev) => [...prev, entry]);
        },
        onStepTuning: (rec) => {
          setPipeStepTuningRecords((prev) => upsertStepTuningRecord(prev, rec));
        },
        onQuorumState: (qs) => {
          setPipeQuorumState(qs);
        },
        waitForQuorumDecision: (qs) => {
          setPipeQuorumState(qs);
          setPipeAwaitingDecision(true);
          return new Promise<QuorumDecision>((resolve) => {
            pipeQuorumResolverRef.current = (decision) => {
              pipeQuorumResolverRef.current = null;
              setPipeAwaitingDecision(false);
              resolve(decision);
            };
          });
        },
      });
      setPipeVisual(result.visualReport ?? null);
      setPipeSpecReview(result.specReview ?? null);
      setPipeHandoffs(result.handoffs);
      setPipeDebugEnabled(result.debugLogEnabled);
      setPipeDebugEntries(result.debugLogEntries);
      setPipeStepTuningRecords(result.stepTuningRecords);
      setPipeModel(result.modelLabel);
      onChangeModel(result.model);
      setDslDraft(exportUmlToTextDsl(result.model));
      commitSpec(result.spec);
      if (targetView === 'studio') {
        onMaterializeToStudio(result.bundle, 'studio', result.spec);
      } else {
        setShowSpecPanel(true);
      }
      setMaterializedNotice({
        tone: result.usedLlmStages > 0 ? 'ok' : 'fallback',
        text: `Pipeline complete (${result.usedLlmStages} LLM stages · ${result.spec.ratified ? 'RATIFIED' : `DRAFT ${result.spec.ratificationScore}%`})`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pipeline failed';
      setPipeErr(msg);
      setMaterializedNotice({
        tone: 'fallback',
        text: msg,
      });
    } finally {
      setSpecBusy(null);
    }
  };

  const handleRefineSpecRound = async () => {
    if (specBusy) return;
    setSpecBusy('refine');
    try {
      const res = await runSpecRefinementRound({
        model,
        config,
        existingSpec: liveSpec,
        ideaPrompt: specIdeaInput.trim() || liveSpec.ideaPrompt,
        useLlm: useLlmEnrichment,
      });
      onChangeModel(res.model);
      setDslDraft(exportUmlToTextDsl(res.model));
      commitSpec(res.spec);
      setShowSpecPanel(true);
      setMaterializedNotice({
        tone: res.roundLog.source === 'llm' ? 'ok' : 'fallback',
        text: res.roundLog.summary,
      });
    } finally {
      setSpecBusy(null);
    }
  };

  const handleHumanApproveSpec = () => {
    const next = approveContractByHuman(liveSpec, 'student');
    commitSpec(next);
    setMaterializedNotice({
      tone: 'ok',
      text:
        next.status === 'contract_sealed'
          ? `Software Contract v${next.version} sealed by Human-AI Quorum (${next.contractSeal?.crc32}).`
          : `Human sign-off recorded on v${next.version}; awaiting AI co-sign.`,
    });
  };

  const handleAiApproveSpec = () => {
    const next = approveContractByAi(liveSpec, 'cqnl-verifier');
    commitSpec(next);
    setMaterializedNotice({
      tone: next.quorum.aiApproved ? 'ok' : 'fallback',
      text:
        next.status === 'contract_sealed'
          ? `Software Contract v${next.version} sealed by Human-AI Quorum (${next.contractSeal?.crc32}).`
          : next.quorum.aiApproved
            ? `AI verified Human↔LLM equivalence (${next.semanticCrc32}); awaiting human co-sign.`
            : 'AI withheld co-sign due to Human↔LLM equivalence drift.',
    });
  };

  const handleReopenSpec = (reason: string) => {
    const reopened = reopenContractAsWorkingSpec(liveSpec, reason, 'student');
    commitSpec(reopened);
    setMaterializedNotice({
      tone: 'fallback',
      text: `Reopened as Open Working Spec v${reopened.version} until re-sealed by Human-AI Quorum.`,
    });
  };

  const handleDownloadPrintableSpec = () => {
    const html = buildPrintableSpecHtml(liveSpec);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${liveSpec.id || 'cqnl_spec'}_uml_spec.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRatifySpec = handleHumanApproveSpec;

  const handleMaterialize = async (targetView: 'studio' | 'epoc' | 'wysiwyg') => {
    if (isMaterializing) return;
    const base = materializeUmlToStudio5d(model, config);
    const viewLabel =
      targetView === 'studio'
        ? 'Studio 5D'
        : targetView === 'epoc'
          ? 'EPOC Planet'
          : 'Qt<T> Static UI';

    if (userStories.length === 0 || !useLlmEnrichment) {
      const finalBundle =
        userStories.length > 0
          ? synthesizeFallbackFromStories(model, base, aggregatedStories, config)
          : base;
      commitSpec(liveSpec);
      onMaterializeToStudio(finalBundle, targetView, liveSpec);
      setShowSpecPanel(true);
      setMaterializedNotice({
        tone: userStories.length > 0 ? 'fallback' : 'ok',
        text:
          userStories.length > 0
            ? `Materialized ${Math.min(4, model.classes.length)} UML specialists + ${userStories.length} user stor${userStories.length === 1 ? 'y' : 'ies'} into ${viewLabel} (deterministic datum/factum/qualia synthesis)`
            : `Materialized ${Math.min(4, model.classes.length)} UML specialists into ${viewLabel}`,
      });
      return;
    }

    setIsMaterializing(true);
    try {
      const prompt = buildUserStoryLlmPrompt(model, userStories, aggregatedStories);
      const wrapped = await invokeLlmWithInterposer({
        capability: 'idea',
        title: `UML Story Enrichment · ${model.name}`,
        prompt,
        appName: model.name,
        chip: config.chip,
        profile: config.profile,
        context: {
          appName: model.name,
          chip: config.chip,
          profile: config.profile,
          specDigest: liveSpec.markdown.slice(0, 1200),
          currentLisp: base.lispCode,
        },
        execute: async ({ ticket, member, signal, onStreamEvent }) => {
          if (!ticket.llmPresent) {
            return {
              bundle: synthesizeFallbackFromStories(model, base, aggregatedStories, config),
              source: 'fallback' as const,
              model: 'offline-deterministic',
            };
          }
          const resp = await requestMc5dAiStream(
            'idea',
            ticket.effectivePrompt,
            {
              appName: model.name,
              chip: config.chip,
              profile: config.profile,
              specDigest: liveSpec.markdown.slice(0, 1200),
              currentLisp: base.lispCode,
              stepNotes: member.notes,
            },
            {
              signal,
              modelOverride: member.effectiveModel,
              enableThinking: member.enableThinking,
              enableWebSearch: member.enableWebSearch,
              memberDatasetBlock: member.datasetPrompt,
              onEvent: onStreamEvent,
            }
          );
          const normalized = normalizeAiAppBundle(resp.data, config.profile);
          return {
            bundle: applyEnrichedBundleToMaterialized(
              base,
              normalized,
              aggregatedStories,
              'llm',
              resp.model
            ),
            source: 'llm' as const,
            model: resp.model,
          };
        },
        onSummary: (r) => `${r.bundle.widgets.length} widgets · ${r.bundle.handlers?.length ?? 0} handlers (${r.source})`,
      });
      if (wrapped.cancelled) {
        setMaterializedNotice({
          tone: 'fallback',
          text: 'Materialization cancelled at LLM quorum gate — live model untouched.',
        });
        return;
      }
      if (wrapped.error || !wrapped.value) {
        const reason = wrapped.error || 'LLM unreachable';
        const fallbackBundle = synthesizeFallbackFromStories(model, base, aggregatedStories, config);
        commitSpec(liveSpec);
        onMaterializeToStudio(fallbackBundle, targetView, liveSpec);
        setShowSpecPanel(true);
        setMaterializedNotice({
          tone: 'fallback',
          text: `Deterministic fallback used (LLM offline: ${reason.slice(0, 72)}) — materialized ${fallbackBundle.widgets.length} widgets, ${fallbackBundle.handlers?.length ?? 0} handlers, ${fallbackBundle.atoms6nf?.length ?? 0} 6NF atoms → ${viewLabel}`,
        });
        return;
      }
      commitSpec(liveSpec);
      onMaterializeToStudio(wrapped.value.bundle, targetView, liveSpec);
      setShowSpecPanel(true);
      setMaterializedNotice({
        tone: wrapped.value.source === 'llm' ? 'ok' : 'fallback',
        text:
          wrapped.value.source === 'llm'
            ? `LLM-enriched via ${wrapped.value.model} using ${userStories.length} stor${userStories.length === 1 ? 'y' : 'ies'} (${aggregatedStories.datum.length} datum · ${aggregatedStories.factum.length} factum · ${aggregatedStories.qualia.length} qualia) → ${viewLabel}`
            : `Deterministic synthesis (no LLM present) materialized ${wrapped.value.bundle.widgets.length} widgets → ${viewLabel}`,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'LLM unreachable';
      const fallbackBundle = synthesizeFallbackFromStories(model, base, aggregatedStories, config);
      commitSpec(liveSpec);
      onMaterializeToStudio(fallbackBundle, targetView, liveSpec);
      setShowSpecPanel(true);
      setMaterializedNotice({
        tone: 'fallback',
        text: `Deterministic fallback used (LLM offline: ${reason.slice(0, 72)}) — materialized ${fallbackBundle.widgets.length} widgets, ${fallbackBundle.handlers?.length ?? 0} handlers, ${fallbackBundle.atoms6nf?.length ?? 0} 6NF atoms → ${viewLabel}`,
      });
    } finally {
      setIsMaterializing(false);
    }
  };

  const activeCodeText =
    codeTab === 'r5rs'
      ? compiled.r5rsScheme
      : codeTab === 'cqnl'
        ? compiled.cqnlScheme
        : codeTab === 'asm'
          ? compiled.compiledAsm
          : codeTab === 'epoc_cpp'
            ? compiled.epocCppHeader
            : compiled.perl5005Wire;

  const activeCodeLang = CODE_TABS.find((t) => t.id === codeTab)?.lang ?? 'lisp';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCodeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard restriction in iframe
    }
  };

  const contractsByClass = useMemo(() => {
    const map = new Map<string, typeof compiled.contracts>();
    for (const c of compiled.contracts) {
      const arr = map.get(c.classId);
      if (arr) arr.push(c);
      else map.set(c.classId, [c]);
    }
    return map;
  }, [compiled.contracts]);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2">
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1 rounded-md border border-sky-500/50 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Studio 5D TOOL</span>
            </button>
          )}
          <div className="flex items-center gap-1.5">
            <GitBranch className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              UML 2.x → Executable Scheme
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-300/80 bg-emerald-50/80 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200">
            <span>Live Project</span>
            <span className="text-emerald-600/80 dark:text-emerald-300/80">·</span>
            <span className="tabular-nums">
              {model.classes.length}C / {model.relations.length}R
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-[#0B0F17]">
            <button
              type="button"
              onClick={() => setEditorMode('diagram')}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                editorMode === 'diagram'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Diagram
            </button>
            <button
              type="button"
              onClick={() => {
                setDslDraft(exportUmlToTextDsl(model));
                setEditorMode('dsl');
              }}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                editorMode === 'dsl'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              UML DSL
            </button>
          </div>

          <button
            type="button"
            onClick={handleAddClass}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3 w-3" />
            <span>Class</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (linkMode) {
                setLinkMode(false);
                setLinkSourceId(null);
              } else {
                setLinkMode(true);
                setLinkSourceId(null);
              }
            }}
            disabled={model.classes.length < 2}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-45 ${
              linkMode
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Link2 className="h-3 w-3" />
            <span>{linkMode ? (linkSourceId ? 'Pick Target…' : 'Pick Source…') : 'Draw Link'}</span>
          </button>

          <button
            type="button"
            onClick={handleAutoLayout}
            disabled={model.classes.length === 0}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LayoutGrid className="h-3 w-3" />
            <span>Auto-Layout</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSpecPanel((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold ${
              showSpecPanel || liveSpec.ratified
                ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/50 dark:bg-emerald-500/15 dark:text-emerald-200'
                : 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            <span>Spec {liveSpec.ratificationScore}%</span>
          </button>

          <button
            type="button"
            onClick={() => void handleMaterialize('epoc')}
            disabled={model.classes.length === 0 || isMaterializing}
            className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
          >
            <Cpu className="h-3 w-3" />
            <span>→ EPOC</span>
          </button>

          <button
            type="button"
            onClick={() => void handleMaterialize('studio')}
            disabled={(model.classes.length === 0 && userStories.length === 0) || isMaterializing}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            {isMaterializing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{isMaterializing ? 'Materializing…' : 'Materialize → Studio 5D'}</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Recursive Idea -> UML Spec -> Critique Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200/80 bg-violet-50/50 px-3 py-2 dark:border-violet-500/30 dark:bg-violet-950/20">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
          () → Spec Loop
        </span>
        <input
          type="text"
          value={specIdeaInput}
          onChange={(e) => setSpecIdeaInput(e.target.value)}
          placeholder="Type app idea to draft UML + User Stories & recurse until ratified…"
          className="min-w-[220px] flex-1 rounded border border-violet-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-violet-700/60 dark:bg-[#0B0F17] dark:text-slate-100"
        />
        <button
          type="button"
          disabled={Boolean(specBusy)}
          onClick={() => void handleRunRecursivePipelineHere('spec')}
          className="inline-flex items-center gap-1 rounded border border-violet-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50 dark:bg-[#0B0F17] dark:text-violet-200"
        >
          {specBusy === 'draft' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
          <span>Draft &amp; Recurse Spec</span>
        </button>
        <button
          type="button"
          disabled={Boolean(specBusy)}
          onClick={() => void handleRefineSpecRound()}
          className="inline-flex items-center gap-1 rounded border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50 dark:bg-[#0B0F17] dark:text-sky-200"
        >
          {specBusy === 'refine' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
          <span>Refine Round</span>
        </button>
        <select
          aria-label="Pipeline team selector"
          value={pipeTeamPick}
          onChange={(e) => {
            const next = e.target.value as PipelineTeamSelection;
            setPipeTeamPick(next);
            const latest = loadOllamaConfig();
            const teams = normalizeStudioTeams(latest.teams);
            saveOllamaConfig({
              ...latest,
              teams,
              activePipelineTeam: next,
              pipelineSteps: resolveTeamPipelineSteps(teams, next),
            });
          }}
          className="rounded border border-violet-300 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-violet-900 focus:border-violet-500 focus:outline-none dark:border-violet-600 dark:bg-[#0B0F17] dark:text-violet-200"
        >
          <option value="all">All 3 Teams</option>
          {pipeTeams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={Boolean(specBusy)}
          onClick={() => void handleRunRecursivePipelineHere('studio')}
          className="inline-flex items-center gap-1 rounded bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          {specBusy === 'pipeline' ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />}
          <span>Full Pipeline → 5D</span>
        </button>
      </div>

      {showSpecPanel && (
        <SpecDocumentPanel
          compact
          spec={liveSpec}
          refining={specBusy === 'refine'}
          onRefineRound={() => void handleRefineSpecRound()}
          onHumanApprove={handleHumanApproveSpec}
          onAiApprove={handleAiApproveSpec}
          onReopenSpec={handleReopenSpec}
          onRatify={handleRatifySpec}
          onDownloadPrintable={handleDownloadPrintableSpec}
          onSendToStudio={() => void handleMaterialize('studio')}
          onClose={() => setShowSpecPanel(false)}
        />
      )}

      {materializedNotice && (
        <div
          className={`flex items-center justify-between rounded-md border px-3 py-1.5 font-mono text-[11px] ${
            materializedNotice.tone === 'fallback'
              ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
              : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {materializedNotice.tone === 'fallback' ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{materializedNotice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setMaterializedNotice(null)}
            className="ml-2 shrink-0 text-[10px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 2-Column Workspace: Interactive UML Diagram/DSL (Left) + Live Inspector & Scheme/VM (Right) */}
      <div className="grid min-w-0 gap-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* Left: UML Canvas + 1999 vs 2026 EPOC Proof Bar */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 dark:border-slate-800">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {model.name}
              </div>
              <div className="truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                {model.description}
              </div>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                compiled.allContractsPass && !compiled.compileError && !compiled.vmError
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
              }`}
            >
              {compiled.allContractsPass ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              <span>
                Contracts {compiled.contracts.filter((c) => c.passed).length}/{compiled.contracts.length}
              </span>
            </span>
          </div>

          {editorMode === 'diagram' ? (
            <div
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerUp}
              className="relative min-h-[430px] flex-1 overflow-auto bg-slate-50/90 p-3 dark:bg-[#080C12]"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)',
                backgroundSize: '18px 18px',
              }}
            >
              {model.classes.length === 0 ? (
                <div className="flex h-[420px] flex-col items-center justify-center gap-3 text-center">
                  <div className="font-mono text-sm font-bold text-slate-700 dark:text-slate-200">
                    () Empty UML Model
                  </div>
                  <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">
                    No classes are defined in this live project yet. Add a class, edit UML DSL, or describe your architecture in the Spec Loop above.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddClass}
                      className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Class</span>
                    </button>
                  </div>
                </div>
              ) : (
              <div className="relative h-[420px] min-w-[590px]">
                {/* SVG UML Relationship Connectors */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                  aria-hidden="true"
                >
                  <defs>
                    <marker
                      id="uml-arrow-msg"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284c7" />
                    </marker>
                    <marker
                      id="uml-arrow-inherit"
                      viewBox="0 0 12 12"
                      refX="10"
                      refY="6"
                      markerWidth="9"
                      markerHeight="9"
                      orient="auto"
                    >
                      <path
                        d="M 1 1 L 11 6 L 1 11 z"
                        fill="#ffffff"
                        stroke="#7c3aed"
                        strokeWidth="1.6"
                      />
                    </marker>
                    <marker
                      id="uml-arrow-comp"
                      viewBox="0 0 12 12"
                      refX="2"
                      refY="6"
                      markerWidth="9"
                      markerHeight="9"
                      orient="auto"
                    >
                      <path d="M 0 6 L 6 2 L 12 6 L 6 10 z" fill="#059669" />
                    </marker>
                  </defs>

                  {model.relations.map((rel) => {
                    const from = model.classes.find((c) => c.id === rel.fromId);
                    const to = model.classes.find((c) => c.id === rel.toId);
                    if (!from || !to) return null;
                    const fx = from.x + CARD_W / 2;
                    const fy = from.y + CARD_H / 2;
                    const tx = to.x + CARD_W / 2;
                    const ty = to.y + CARD_H / 2;
                    const dx = tx - fx;
                    const dy = ty - fy;
                    const isHoriz = Math.abs(dx) > Math.abs(dy) * 1.4;
                    const sx = isHoriz
                      ? dx >= 0
                        ? from.x + CARD_W + 2
                        : from.x - 2
                      : fx;
                    const sy = isHoriz
                      ? fy
                      : dy >= 0
                        ? from.y + CARD_H + 2
                        : from.y - 2;
                    const ex = isHoriz
                      ? dx >= 0
                        ? to.x - 4
                        : to.x + CARD_W + 4
                      : tx;
                    const ey = isHoriz
                      ? ty
                      : dy >= 0
                        ? to.y - 4
                        : to.y + CARD_H + 4;

                    const stroke =
                      rel.kind === 'inheritance'
                        ? '#7c3aed'
                        : rel.kind === 'composition'
                          ? '#059669'
                          : '#0284c7';

                    return (
                      <line
                        key={rel.id}
                        x1={sx}
                        y1={sy}
                        x2={ex}
                        y2={ey}
                        stroke={stroke}
                        strokeWidth={2}
                        strokeDasharray={rel.kind === 'dependency' ? '5 4' : undefined}
                        markerStart={rel.kind === 'composition' ? 'url(#uml-arrow-comp)' : undefined}
                        markerEnd={
                          rel.kind === 'inheritance'
                            ? 'url(#uml-arrow-inherit)'
                            : 'url(#uml-arrow-msg)'
                        }
                      />
                    );
                  })}
                </svg>

                {/* Unoccluded UML Relation Label Layer (clickable to edit/delete relation) */}
                <svg
                  className="pointer-events-none absolute inset-0 z-30 h-full w-full"
                  aria-label="UML relationship labels"
                >
                  {model.relations.map((rel) => {
                    const from = model.classes.find((c) => c.id === rel.fromId);
                    const to = model.classes.find((c) => c.id === rel.toId);
                    if (!from || !to) return null;
                    const fx = from.x + CARD_W / 2;
                    const fy = from.y + CARD_H / 2;
                    const tx = to.x + CARD_W / 2;
                    const ty = to.y + CARD_H / 2;
                    const dx = tx - fx;
                    const dy = ty - fy;
                    const isHoriz = Math.abs(dx) > Math.abs(dy) * 1.4;
                    const sx = isHoriz ? (dx >= 0 ? from.x + CARD_W : from.x) : fx;
                    const sy = isHoriz ? fy : dy >= 0 ? from.y + CARD_H : from.y;
                    const ex = isHoriz ? (dx >= 0 ? to.x : to.x + CARD_W) : tx;
                    const ey = isHoriz ? ty : dy >= 0 ? to.y : to.y + CARD_H;
                    const mx = (sx + ex) / 2;
                    const my = isHoriz ? (sy + ey) / 2 - 14 : (sy + ey) / 2;
                    const text = rel.label.slice(0, 22);
                    const pillW = Math.min(138, Math.max(66, Math.round(text.length * 6.2) + 14));
                    const isRelSel = selectedRelId === rel.id;

                    return (
                      <g
                        key={`lbl_${rel.id}`}
                        className="pointer-events-auto cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRelId(rel.id);
                        }}
                      >
                        <rect
                          x={mx - pillW / 2}
                          y={my - 9}
                          width={pillW}
                          height={18}
                          rx={4}
                          fill={isRelSel ? '#0284c7' : '#0f172a'}
                          fillOpacity={0.95}
                          stroke={isRelSel ? '#f8fafc' : '#38bdf8'}
                          strokeOpacity={isRelSel ? 0.95 : 0.45}
                          strokeWidth={isRelSel ? 1.4 : 0.75}
                        />
                        <text
                          x={mx}
                          y={my + 3}
                          textAnchor="middle"
                          fontSize="9.2"
                          fontFamily="monospace"
                          fill="#f0f9ff"
                        >
                          {text}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {/* Draggable UML 2.x 3-Compartment Class Cards */}
                {model.classes.map((cls) => {
                  const isSel = selectedClass?.id === cls.id;
                  const clsContracts = contractsByClass.get(cls.id) ?? [];
                  const allOk = clsContracts.every((c) => c.passed);

                  return (
                    <div
                      key={cls.id}
                      onPointerDown={(e) => handlePointerDownCard(e, cls)}
                      style={{
                        left: cls.x,
                        top: cls.y,
                        width: CARD_W,
                      }}
                      className={`absolute select-none overflow-hidden rounded-md border bg-white shadow-sm transition-shadow dark:bg-[#0E1523] ${
                        linkMode
                          ? linkSourceId === cls.id
                            ? 'z-20 cursor-crosshair border-amber-500 ring-2 ring-amber-400/70'
                            : 'z-10 cursor-crosshair border-sky-400 hover:border-amber-500'
                          : isSel
                            ? 'z-20 cursor-grab border-sky-500 ring-2 ring-sky-400/50 active:cursor-grabbing'
                            : 'z-10 cursor-grab border-slate-300 hover:border-sky-400 active:cursor-grabbing dark:border-slate-700'
                      }`}
                    >
                      {/* Compartment 1: Stereotype + Inline-Editable Class Name + EPOC Core/Slot */}
                      <div
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingClassId(cls.id);
                        }}
                        title="Double-click to rename class"
                        className={`flex items-center justify-between gap-1 border-b px-2 py-1 ${STEREO_ACCENT[cls.stereotype]}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-[9px] leading-none opacity-80">
                            &laquo;{cls.stereotype}&raquo;
                          </div>
                          {editingClassId === cls.id ? (
                            <input
                              type="text"
                              autoFocus
                              aria-label="Rename UML class inline"
                              value={cls.name}
                              onChange={(e) => handleUpdateClass(cls.id, { name: e.target.value })}
                              onBlur={() => setEditingClassId(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') {
                                  setEditingClassId(null);
                                }
                              }}
                              onPointerDown={(e) => e.stopPropagation()}
                              className="mt-0.5 w-full rounded border border-sky-500 bg-white px-1 py-px font-mono text-xs font-bold text-slate-950 focus:outline-none"
                            />
                          ) : (
                            <div className="truncate font-mono text-xs font-bold leading-tight">
                              {cls.name}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 rounded bg-slate-950/80 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-sky-300 tabular-nums">
                          C{cls.core}·S{cls.threadSlot}
                        </span>
                      </div>

                      {/* Compartment 2: Attributes */}
                      <div className="border-b border-slate-200 px-2 py-1 font-mono text-[10px] text-slate-700 dark:border-slate-800 dark:text-slate-300">
                        {cls.attributes.map((a, idx) => (
                          <div key={a.name + idx} className="flex items-center justify-between gap-1 truncate">
                            <span className="truncate">
                              {a.visibility}
                              {a.name}: <span className="text-slate-400">{a.type}</span>
                            </span>
                            <span className="font-semibold text-sky-700 tabular-nums dark:text-sky-300">
                              = {a.initialValue}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Compartment 3: Operations & Contract Invariants */}
                      <div className="flex flex-col gap-0.5 px-2 py-1 font-mono text-[10px]">
                        {cls.operations.map((op, idx) => (
                          <div
                            key={op.name + idx}
                            className="truncate text-slate-800 dark:text-slate-200"
                          >
                            {op.visibility}
                            {op.name}({op.params}):{' '}
                            <span className="text-violet-600 dark:text-violet-300">
                              {op.returnType}
                            </span>
                          </div>
                        ))}
                        {clsContracts.length > 0 && (
                          <div className="mt-0.5 flex flex-wrap gap-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                            {clsContracts.map((ct, idx) => (
                              <span
                                key={ct.invariant + idx}
                                title={`Evaluated: ${ct.evaluatedValue}`}
                                className={`inline-flex items-center gap-0.5 rounded px-1 py-px text-[9px] font-medium ${
                                  ct.passed
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                    : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                }`}
                              >
                                {ct.passed ? '✓' : '✗'} inv {ct.invariant}
                              </span>
                            ))}
                          </div>
                        )}
                        {cls.states && cls.states.length > 0 && (
                          <div className="truncate text-[9px] text-violet-600 dark:text-violet-300">
                            FSM: {cls.states.map((s) => `${s.from}→${s.to}`).join(' · ')}
                          </div>
                        )}
                      </div>

                      {/* Bottom status stripe */}
                      <div
                        className={`h-0.5 w-full ${allOk ? 'bg-emerald-500/70' : 'bg-rose-500'}`}
                      />
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          ) : (
            <div className="flex min-h-[430px] flex-1 flex-col gap-1.5 bg-slate-50 p-2.5 dark:bg-[#080C12]">
              <textarea
                aria-label="UML text DSL editor"
                value={dslDraft}
                onChange={(e) => handleDslChange(e.target.value)}
                spellCheck={false}
                className="min-h-[380px] flex-1 resize-none rounded border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
              {dslErrors.length > 0 ? (
                <div className="rounded border border-rose-300 bg-rose-50 px-2 py-1 font-mono text-[10.5px] text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
                  {dslErrors[0]}
                </div>
              ) : (
                <div className="font-mono text-[10.5px] text-emerald-700 dark:text-emerald-300">
                  UML DSL synced live → R5RS Scheme + CQNL Static VM + EPOC 44:16:4
                </div>
              )}
            </div>
          )}

          {/* 1999 Single-Core Closure Scheme vs 2026 Studio 5D EPOC 44:16:4 Proof Bar */}
          <div className="grid gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 sm:grid-cols-2 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Dynamic Single-Core Closure Scheme
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-300">
                {(compiled.benchmark.legacy1999HeapBytes / 1024).toFixed(1)} KB heap ·{' '}
                {compiled.benchmark.legacy1999Closures} closures · ~
                {compiled.benchmark.legacy1999SingleCoreCycles} cyc · 1 core
              </div>
            </div>
            <div className="rounded border border-emerald-300/70 bg-emerald-50/70 px-2.5 py-1.5 dark:border-emerald-500/35 dark:bg-emerald-500/10">
              <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                <span>2026 Studio 5D · EPOC 44:16:4</span>
                <span>
                  {compiled.benchmark.ramReductionPct}% less RAM · {compiled.benchmark.speedupFactor}× faster
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-semibold text-emerald-950 tabular-nums dark:text-emerald-100">
                {compiled.benchmark.epoc2026StaticBytes} B static · 0 B heap · 0 GC ·{' '}
                {compiled.benchmark.epoc2026ParallelCores} core
                {compiled.benchmark.epoc2026ParallelCores > 1 ? 's' : ''} · {compiled.vmCycles} VM cyc
              </div>
            </div>
          </div>
        </section>

        {/* Right: Class Inspector + Multi-Target Scheme / ASM / EPOC / Perl 5.005 Output */}
        <section className="flex min-w-0 flex-col gap-2">
          {/* Selected UML Class Live Editor */}
          {selectedClass && (
            <div className="rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
              <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 dark:border-slate-800">
                <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Edit &laquo;{selectedClass.stereotype}&raquo; {selectedClass.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteClass(selectedClass.id)}
                  aria-label={`Delete class ${selectedClass.name}`}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Remove</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <label className="col-span-2 flex flex-col gap-0.5">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Class Name</span>
                  <input
                    type="text"
                    value={selectedClass.name}
                    onChange={(e) => handleUpdateClass(selectedClass.id, { name: e.target.value })}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Stereotype</span>
                  <select
                    value={selectedClass.stereotype}
                    onChange={(e) =>
                      handleUpdateClass(selectedClass.id, {
                        stereotype: e.target.value as UmlStereotype,
                      })
                    }
                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  >
                    {STEREOTYPES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-1">
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Core</span>
                    <select
                      value={selectedClass.core}
                      onChange={(e) =>
                        handleUpdateClass(selectedClass.id, {
                          core: (Number(e.target.value) === 1 ? 1 : 0) as 0 | 1,
                        })
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-1 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                    >
                      <option value={0}>C0</option>
                      <option value={1}>C1</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Slot</span>
                    <select
                      value={selectedClass.threadSlot}
                      onChange={(e) =>
                        handleUpdateClass(selectedClass.id, {
                          threadSlot: (Number(e.target.value) & 3) as 0 | 1 | 2 | 3,
                        })
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-1 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                    >
                      <option value={0}>S0</option>
                      <option value={1}>S1</option>
                      <option value={2}>S2</option>
                      <option value={3}>S3</option>
                    </select>
                  </label>
                </div>
              </div>

          {/* Selected Relation Editor */}
          {selectedRel && (
            <div className="rounded-md border border-sky-400/60 bg-sky-50/70 p-2.5 font-mono text-xs dark:border-sky-500/50 dark:bg-sky-500/10">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-sky-900 dark:text-sky-200">
                  <Link2 className="h-3.5 w-3.5" />
                  <span>
                    {model.classes.find((c) => c.id === selectedRel.fromId)?.name ?? '?'} →{' '}
                    {model.classes.find((c) => c.id === selectedRel.toId)?.name ?? '?'}
                  </span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDeleteRelation(selectedRel.id)}
                    aria-label="Delete relation"
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRelId(null)}
                    aria-label="Close relation editor"
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-[140px_1fr]">
                <select
                  aria-label="Relation kind"
                  value={selectedRel.kind}
                  onChange={(e) =>
                    handleUpdateRelation(selectedRel.id, { kind: e.target.value as UmlRelationKind })
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                >
                  {RELATION_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="Relation label"
                  value={selectedRel.label}
                  onChange={(e) => handleUpdateRelation(selectedRel.id, { label: e.target.value })}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {/* Editable Attributes CRUD */}
              <div className="mt-2 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Attributes ({selectedClass.attributes.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddAttribute(selectedClass)}
                    className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    <span>Attr</span>
                  </button>
                </div>
                {selectedClass.attributes.map((attr, idx) => (
                  <div key={idx} className="flex min-w-0 items-center gap-1">
                    <select
                      aria-label={`Attribute ${idx + 1} visibility`}
                      value={attr.visibility}
                      onChange={(e) => {
                        const nextAttrs = selectedClass.attributes.map((a, i) =>
                          i === idx ? { ...a, visibility: e.target.value as '+' | '-' | '#' } : a
                        );
                        handleUpdateClass(selectedClass.id, { attributes: nextAttrs });
                      }}
                      className="w-9 rounded border border-slate-200 bg-slate-50 px-0.5 py-0.5 text-center font-mono text-[10.5px] dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                    >
                      <option value="+">+</option>
                      <option value="-">-</option>
                      <option value="#">#</option>
                    </select>
                    <input
                      type="text"
                      aria-label={`Attribute ${idx + 1} name`}
                      value={attr.name}
                      onChange={(e) => {
                        const nextAttrs = selectedClass.attributes.map((a, i) =>
                          i === idx ? { ...a, name: e.target.value } : a
                        );
                        handleUpdateClass(selectedClass.id, { attributes: nextAttrs });
                      }}
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                    />
                    <input
                      type="text"
                      aria-label={`Attribute ${idx + 1} type`}
                      value={attr.type}
                      onChange={(e) => {
                        const nextAttrs = selectedClass.attributes.map((a, i) =>
                          i === idx ? { ...a, type: e.target.value } : a
                        );
                        handleUpdateClass(selectedClass.id, { attributes: nextAttrs });
                      }}
                      className="w-16 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
                    />
                    <input
                      type="text"
                      aria-label={`${selectedClass.name} ${attr.name} value`}
                      value={attr.initialValue}
                      onChange={(e) => {
                        const nextAttrs = selectedClass.attributes.map((a, i) =>
                          i === idx ? { ...a, initialValue: e.target.value } : a
                        );
                        handleUpdateClass(selectedClass.id, { attributes: nextAttrs });
                      }}
                      className="w-16 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-right font-mono text-[10.5px] text-slate-900 tabular-nums dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      aria-label={`Delete attribute ${attr.name}`}
                      onClick={() => {
                        handleUpdateClass(selectedClass.id, {
                          attributes: selectedClass.attributes.filter((_, i) => i !== idx),
                        });
                      }}
                      className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Editable Operations CRUD */}
              <div className="mt-2 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Operations & Scheme Bodies ({selectedClass.operations.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddOperation(selectedClass)}
                    className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    <span>Op</span>
                  </button>
                </div>
                {selectedClass.operations.map((op, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-1 rounded border border-slate-200/80 bg-slate-50/60 p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]/60"
                  >
                    <div className="flex min-w-0 items-center gap-1">
                      <input
                        type="text"
                        aria-label={`Operation ${idx + 1} name`}
                        value={op.name}
                        onChange={(e) => {
                          const nextOps = selectedClass.operations.map((o, i) =>
                            i === idx ? { ...o, name: e.target.value } : o
                          );
                          handleUpdateClass(selectedClass.id, { operations: nextOps });
                        }}
                        className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                      />
                      <input
                        type="text"
                        placeholder="params"
                        aria-label={`Operation ${idx + 1} params`}
                        value={op.params}
                        onChange={(e) => {
                          const nextOps = selectedClass.operations.map((o, i) =>
                            i === idx ? { ...o, params: e.target.value } : o
                          );
                          handleUpdateClass(selectedClass.id, { operations: nextOps });
                        }}
                        className="w-20 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-300"
                      />
                      <input
                        type="text"
                        aria-label={`Operation ${idx + 1} return type`}
                        value={op.returnType}
                        onChange={(e) => {
                          const nextOps = selectedClass.operations.map((o, i) =>
                            i === idx ? { ...o, returnType: e.target.value } : o
                          );
                          handleUpdateClass(selectedClass.id, { operations: nextOps });
                        }}
                        className="w-14 rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] text-violet-700 dark:border-slate-700 dark:bg-[#0F141F] dark:text-violet-300"
                      />
                      <button
                        type="button"
                        aria-label={`Delete operation ${op.name}`}
                        onClick={() => {
                          handleUpdateClass(selectedClass.id, {
                            operations: selectedClass.operations.filter((_, i) => i !== idx),
                          });
                        }}
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <input
                      type="text"
                      aria-label={`Operation ${idx + 1} Scheme expression`}
                      value={op.schemeExpr}
                      onChange={(e) => {
                        const nextOps = selectedClass.operations.map((o, i) =>
                          i === idx ? { ...o, schemeExpr: e.target.value } : o
                        );
                        handleUpdateClass(selectedClass.id, { operations: nextOps });
                      }}
                      className="w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-sky-800 dark:border-slate-700 dark:bg-[#0F141F] dark:text-sky-300"
                    />
                  </div>
                ))}
              </div>

              {/* Executable Contract Invariants CRUD */}
              <div className="mt-2 flex min-w-0 flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Executable Contracts (inv)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddInvariant(selectedClass)}
                    className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    <span>Inv</span>
                  </button>
                </div>
                {selectedClass.invariants.map((inv, idx) => {
                  const audit = (contractsByClass.get(selectedClass.id) ?? [])[idx];
                  return (
                    <div key={idx} className="flex min-w-0 items-center gap-1 pr-1">
                      <input
                        type="text"
                        aria-label={`${selectedClass.name} invariant ${idx + 1}`}
                        value={inv}
                        onChange={(e) => {
                          const nextInvs = selectedClass.invariants.map((v, i) =>
                            i === idx ? e.target.value : v
                          );
                          handleUpdateClass(selectedClass.id, { invariants: nextInvs });
                        }}
                        className={`min-w-0 flex-1 rounded border px-1.5 py-0.5 font-mono text-[10.5px] focus:outline-none ${
                          audit?.passed
                            ? 'border-emerald-300 bg-emerald-50/50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200'
                            : 'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-200'
                        }`}
                      />
                      <span className="shrink-0 font-mono text-[10px] font-bold">
                        {audit?.passed ? '✓' : '✗'}
                      </span>
                      <button
                        type="button"
                        aria-label={`Delete invariant ${idx + 1}`}
                        onClick={() => {
                          handleUpdateClass(selectedClass.id, {
                            invariants: selectedClass.invariants.filter((_, i) => i !== idx),
                          });
                        }}
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Multi-Target Generated Code + Live VM Proof */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1">
                <Code2 className="mr-0.5 h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                {CODE_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCodeTab(t.id)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      codeTab === t.id
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <CodeHighlight
              code={activeCodeText}
              lang={activeCodeLang}
              className="max-h-[460px] flex-1 p-2.5 text-[11px]"
            />

            {/* Live VM Verification Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0B0F17]">
              <span
                className={
                  compiled.compileError || compiled.vmError
                    ? 'font-semibold text-rose-600 dark:text-rose-400'
                    : 'font-semibold text-emerald-700 dark:text-emerald-300'
                }
              >
                {compiled.compileError
                  ? `ERR: ${compiled.compileError}`
                  : compiled.vmError
                    ? `VM ERR: ${compiled.vmError}`
                    : `VM HALT OK · ${compiled.asmOps} ops · ${compiled.vmCycles} cyc`}
              </span>
              <span className="truncate text-slate-600 tabular-nums dark:text-slate-300">
                OUT: [{compiled.vmOutput.join(', ')}]
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* User Story Annotation Superset: Datum / Factum / Qualia Filter */}
      <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <BookOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              User Stories · Annotation Superset ({userStories.length})
            </span>
            <span className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
              Datum: {aggregatedStories.datum.length}
            </span>
            <span className="rounded bg-violet-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
              Factum: {aggregatedStories.factum.length}
            </span>
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
              Qualia: {aggregatedStories.qualia.length}
            </span>
            {aggregatedStories.compoundedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                Compounded: {aggregatedStories.compoundedCount}
              </span>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10.5px] text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={useLlmEnrichment}
              onChange={(e) => setUseLlmEnrichment(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            <span>Pass through LLM on Materialize</span>
          </label>
        </div>

        {/* Add Story Form */}
        <div className="grid gap-1.5 md:grid-cols-[150px_130px_minmax(0,1fr)_auto]">
          <select
            aria-label="Story target UML element"
            value={newStoryTarget}
            onChange={(e) => setNewStoryTarget(e.target.value)}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
          >
            <option value="">Whole Model</option>
            {model.classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                @{cls.name}
              </option>
            ))}
            {model.relations.map((rel) => (
              <option key={rel.id} value={`rel:${rel.id}`}>
                -&gt;{rel.label.slice(0, 18)}
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Story actor"
            placeholder="Actor (optional)"
            value={newStoryActor}
            onChange={(e) => setNewStoryActor(e.target.value)}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
          />

          <input
            type="text"
            aria-label="User story text"
            placeholder="As a user, when I turn the dial past 50 it glows warm and locks my move so feedback feels tactile…"
            value={newStoryText}
            onChange={(e) => setNewStoryText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddStory();
              }
            }}
            className="min-w-0 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
          />

          <button
            type="button"
            onClick={handleAddStory}
            disabled={!newStoryText.trim()}
            className="inline-flex items-center justify-center gap-1 rounded bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-sky-500 dark:text-slate-950"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Story</span>
          </button>
        </div>

        {/* Attached Stories + Live Datum / Factum / Qualia Separation */}
        {userStories.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {userStories.map((story, idx) => {
              const entry = aggregatedStories.perStory[idx];
              const breakdown = entry?.breakdown;
              const targetClass = story.targetClassId
                ? model.classes.find((c) => c.id === story.targetClassId)
                : undefined;
              const targetRel = story.targetRelationId
                ? model.relations.find((r) => r.id === story.targetRelationId)
                : undefined;
              const scopeLabel = targetClass
                ? `@${targetClass.name}`
                : targetRel
                  ? `->${targetRel.label.slice(0, 18)}`
                  : '@model';

              return (
                <div
                  key={story.id}
                  className="flex flex-col gap-1.5 rounded border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#0B0F17]/80"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-sky-300 dark:bg-slate-800">
                        {scopeLabel}
                      </span>
                      {(story.actor || entry?.actor) && (
                        <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                          {story.actor || entry?.actor}
                        </span>
                      )}
                      <input
                        type="text"
                        aria-label={`Edit user story ${idx + 1}`}
                        value={story.text}
                        onChange={(e) => handleUpdateStory(story.id, { text: e.target.value })}
                        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-[11px] text-slate-900 hover:border-slate-300 focus:border-sky-500 focus:bg-white focus:outline-none dark:text-slate-100 dark:hover:border-slate-700 dark:focus:bg-[#0F141F]"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete story ${idx + 1}`}
                      onClick={() => handleDeleteStory(story.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {breakdown && (
                    <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                      {breakdown.datum.map((d, i) => (
                        <span
                          key={`d_${i}`}
                          className="max-w-full break-words rounded border border-sky-300/70 bg-sky-50 px-1.5 py-0.5 leading-snug text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                        >
                          DATUM: {d}
                        </span>
                      ))}
                      {breakdown.factum.map((f, i) => (
                        <span
                          key={`f_${i}`}
                          className="max-w-full break-words rounded border border-violet-300/70 bg-violet-50 px-1.5 py-0.5 leading-snug text-violet-900 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200"
                        >
                          FACTUM: {f}
                        </span>
                      ))}
                      {breakdown.qualia.map((q, i) => (
                        <span
                          key={`q_${i}`}
                          className="max-w-full break-words rounded border border-emerald-300/70 bg-emerald-50 px-1.5 py-0.5 leading-snug text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                        >
                          QUALIA: {q}
                        </span>
                      ))}
                      {breakdown.suggestedPartIds.map((pid) => (
                        <span
                          key={`p_${pid}`}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-slate-700 dark:border-slate-600 dark:bg-[#0F141F] dark:text-slate-300"
                        >
                          HW: {pid}
                        </span>
                      ))}
                    </div>
                  )}

                  {breakdown && breakdown.compounded.length > 0 && (
                    <div className="flex flex-col gap-0.5 rounded border border-amber-300/80 bg-amber-50/90 px-2 py-1 font-mono text-[10px] text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                      {breakdown.compounded.map((c, ci) => (
                        <div key={ci} className="flex flex-wrap items-center gap-1.5 break-words leading-snug">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span className="font-semibold">Compounded datum+factum split:</span>
                          <span className="break-words">datum=&quot;{c.datumHint}&quot;</span>
                          <span className="opacity-60">|</span>
                          <span className="break-words">factum=&quot;{c.factumHint}&quot;</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Walked 5D Visual Stories Stored Alongside UML (Sensor & Timing Walkthroughs in ()) */}
        <div className="mt-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="h-3.5 w-3.5 text-fuchsia-600 dark:text-fuchsia-400" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Walked 5D Stories in () ({model.visualStories?.length ?? 0})
              </span>
              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                User stories walked step-by-step for sensor integration &amp; timing verification
              </span>
            </div>
          </div>

          {(!model.visualStories || model.visualStories.length === 0) ? (
            <div className="rounded border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17]/60 dark:text-slate-400">
              No walked 5D stories stored on this UML model yet. In Studio 5D, use the <strong className="text-slate-700 dark:text-slate-200">Explain</strong> AI button (or Story authoring drawer) and click <strong className="text-slate-700 dark:text-slate-200">Save to UML</strong> to couple walked sensor &amp; timing stories directly to this contract.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {model.visualStories.map((vStory) => {
                const durSec = (getStoryTotalDurationMs(vStory) / 1000).toFixed(1);
                const sensorNotesCount = vStory.beats.filter((b) => Boolean(b.sensorNote)).length;
                const timingNotesCount = vStory.beats.filter((b) => Boolean(b.timingNote)).length;
                return (
                  <div
                    key={vStory.id}
                    className="flex flex-col gap-1.5 rounded border border-fuchsia-200/80 bg-fuchsia-50/40 p-2.5 dark:border-fuchsia-500/30 dark:bg-fuchsia-950/15"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {vStory.title}
                          </span>
                          {vStory.scopeLabel && (
                            <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-fuchsia-300 dark:bg-slate-800">
                              {vStory.scopeLabel}
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {vStory.beats.length} steps · {durSec}s
                            {sensorNotesCount > 0 ? ` · ${sensorNotesCount} sensor` : ''}
                            {timingNotesCount > 0 ? ` · ${timingNotesCount} timing` : ''}
                          </span>
                        </div>
                        {vStory.question && (
                          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            Q: &ldquo;{vStory.question}&rdquo;
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {onPresentVisualStory && (
                          <button
                            type="button"
                            onClick={() => onPresentVisualStory(vStory)}
                            title="Open in Studio 5D and present this walked story step-by-step"
                            className="inline-flex items-center gap-1 rounded bg-fuchsia-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-fuchsia-700 dark:bg-fuchsia-500 dark:text-slate-950 dark:hover:bg-fuchsia-400"
                          >
                            <Play className="h-3 w-3" />
                            <span>Present in 5D</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              void navigator.clipboard?.writeText(exportStoryJson(vStory));
                            } catch {
                              // ignore clipboard restrictions
                            }
                          }}
                          title="Copy walked story JSON"
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove walked story ${vStory.title}`}
                          title="Remove walked story from UML model"
                          onClick={() => onChangeModel(removeVisualStoryFromUmlModel(model, vStory.id))}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Step-by-step sensor & timing walk summary */}
                    <div className="grid gap-1 sm:grid-cols-2">
                      {vStory.beats.slice(0, 4).map((beat, bIdx) => (
                        <div
                          key={beat.id}
                          className="rounded border border-slate-200/80 bg-white/80 px-2 py-1.5 text-[10.5px] dark:border-slate-800 dark:bg-[#0B0F17]/80"
                        >
                          <div className="flex items-center justify-between gap-1 font-semibold text-slate-800 dark:text-slate-200">
                            <span className="truncate">
                              {bIdx + 1}. {beat.title}
                            </span>
                            <span className="shrink-0 font-mono text-[9.5px] text-slate-400">
                              t={beat.epochT} · {(beat.durationMs / 1000).toFixed(1)}s
                            </span>
                          </div>
                          {beat.caption && (
                            <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-600 dark:text-slate-400">
                              {beat.caption}
                            </p>
                          )}
                          {(beat.sensorNote || beat.timingNote) && (
                            <div className="mt-1 flex flex-col gap-0.5 font-mono text-[9.5px]">
                              {beat.sensorNote && (
                                <div className="flex items-start gap-1 text-emerald-700 dark:text-emerald-300">
                                  <Cpu className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                                  <span className="line-clamp-1">{beat.sensorNote}</span>
                                </div>
                              )}
                              {beat.timingNote && (
                                <div className="flex items-start gap-1 text-amber-700 dark:text-amber-300">
                                  <Clock className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                                  <span className="line-clamp-1">{beat.timingNote}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <PipelineProgressModal
        open={pipeModalOpen}
        running={specBusy === 'pipeline' || specBusy === 'draft'}
        title={(specDoc ?? localSpec) ? `Revise Spec v${(specDoc ?? localSpec)?.version} → Studio 5D` : '() → UML Spec → 5D Pipeline'}
        idea={specIdeaInput.trim() || model.description || model.name}
        chip={config.chip}
        profile={config.profile}
        modelLabel={pipeModel}
        stageSteps={pipeSteps}
        pipelineSteps={pipeRoster}
        stages={pipeStages}
        thinkingLog={pipeThinking}
        tokenLog={pipeTokens}
        specReview={pipeSpecReview}
        existingSpecVersion={(specDoc ?? localSpec)?.version ?? null}
        visualReport={pipeVisual}
        handoffs={pipeHandoffs}
        debugLogEnabled={pipeDebugEnabled}
        debugLogEntries={pipeDebugEntries}
        stepTuningRecords={pipeStepTuningRecords}
        quorumState={pipeQuorumState}
        attachedTeamLabel={pipeAttachedTeamLabel ?? undefined}
        awaitingDecision={pipeAwaitingDecision}
        onQuorumDecision={(d) => pipeQuorumResolverRef.current?.(d)}
        startedAtMs={pipeStartedAt}
        error={pipeErr}
        onStop={() => {
          pipeQuorumResolverRef.current?.('cancel');
          pipeAbortRef.current?.abort();
        }}
        onClose={() => setPipeModalOpen(false)}
      />
    </div>
  );
}
