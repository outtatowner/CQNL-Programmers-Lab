/**
 * Planet Constitution Engine — `ebbe_planet` / `ebbe_specialists` / Organs / Final `()` Organelle.
 *
 * Unifies the Studio 5D AI Quorum Interposer with the EPOC 44:16:4 Planet runtime:
 *   - Project  → `ebbe_planet` (epochs t=0 CQNL, t=1 EBBE, t=2 4dOS, t=3 EPOC)
 *   - Teams    → `ebbe_specialists` (concurrent specialists with 44B isolated workspaces)
 *   - Blocks   → Organs (`Qt<T>`, `Lisp`, `ASM`, `6NF`, `T*`, intermediate `()` anchors)
 *   - Final () → Organelle (irreducible terminal `()` unit committing STAS/BOND/THAL/BAN3/HALT)
 *
 * Every generative step evaluated by `llm_interposer.ts` compiles and attaches the
 * active Planet Constitution (seal, articles, quorum law, and live CQNL→EPOC stack audit).
 */

import { QCNL10_OPCODES, QCNL10_SANCTUARY, fmtHex32 } from './cqnl_core';
import {
  BUS_BIND_BYTES,
  BUS_FRAME_BYTES,
  BUS_SELF_STATE_BYTES,
  BUS_WORKSPACE_BYTES,
  getEpocHardwareProfile,
  type EpocCoreId,
  type EpocPlanet,
  type EpocQuorumPolicy,
} from './epoc_planet';
import type { Esp32BoardConfig } from './esp32s3';
import { fnv1a64Hex } from './hwa_cons';
import type { QtLispHandler } from './lisp_handlers';
import type { Datastore6nfDiskState } from './datastore_6nf';
import type { QuorumPolicy, StudioTeam } from './ollama_config';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  VOXEL_EPOCHS,
  VOXEL_GRID,
  VOXEL_PALETTE,
  getHolonAt,
  getVoxel,
  type VoxelBlockId,
  type VoxelWorld,
} from './voxel_world';

export const PLANET_CONSTITUTION_STORAGE_KEY = 'cqnl_planet_constitution_v1';

export type CqnlEpocLayerId =
  | 'cqnl_normative'
  | 'cqnl_lisp_asm'
  | 'covalent_4dos'
  | 'ebbe_organelles'
  | 'hwa_6nf'
  | 'qt_mocless'
  | 'specialist_bus'
  | 'epoc_planet';

export type LayerAuditStatus = 'verified' | 'partial' | 'missing';

export interface ConstitutionArticle {
  id: string;
  numeral: string;
  title: string;
  text: string;
  mandatory: boolean;
}

export interface SpecialistCharterEntry {
  teamId: StudioTeam['id'];
  teamName: string;
  shortName: string;
  specialistSlotId: string;
  memberLabel: string;
  capability: string;
  stage: string;
  core: EpocCoreId;
  threadSlot: number;
  weight: number;
  vetoPower: boolean;
  workspaceBytes: number;
  enabled: boolean;
  pipelineAutoRun: boolean;
}

export interface PlanetConstitution {
  version: number;
  planetName: string;
  projectEntity: 'ebbe_planet';
  teamEntity: 'ebbe_specialists';
  blockEntity: 'organ';
  terminalEntity: 'organelle';
  /** Human-AI LLM interposer quorum mode (synced with OllamaStudioConfig.quorumPolicy). */
  quorumMode: QuorumPolicy;
  /** EPOC 44:16:4 hardware bus quorum rule (synced with EpocPlanet.quorumPolicy). */
  hardwareQuorumPolicy: EpocQuorumPolicy;
  /** Minimum AI interposer confidence (0..100) to auto-pass quorum. */
  minConfidence: number;
  /** Require explicit human co-signature on constitutional changes & contested votes. */
  requiredHumanSignOff: boolean;
  /** Allow veto-holding `ebbe_specialists` to halt quorum on invariant violations. */
  vetoEnabled: boolean;
  /** Mandatory 44-byte zero-share workspace isolation across `ebbe_specialists`. */
  enforceWorkspaceIsolation: boolean;
  /** Mandatory closed `CqnlPrimitiveT` typemap across all organs. */
  enforceClosedCqnlT: boolean;
  /** Mandatory BAN3 sanctuary clamp |x| <= 0x00007000 in Q16.16. */
  enforceQ16Sanctuary: boolean;
  /** Require final `()` organelle to seal STAS/BOND/THAL/HALT. */
  enforceOrganelleSeal: boolean;
  /** Constitutional articles injected into quorum evaluation. */
  articles: ConstitutionArticle[];
  /** Per-team specialist quorum weight & veto overrides. */
  specialistWeights: Record<string, number>;
  specialistVetoes: Record<string, boolean>;
  updatedAt: string;
  sealHex: string;
}

export interface CqnlEpocLayerAudit {
  id: CqnlEpocLayerId;
  order: number;
  epochTag: string;
  title: string;
  shortLabel: string;
  specRef: string;
  summary: string;
  status: LayerAuditStatus;
  evidence: string;
  opcodeOrBusTag: string;
}

export interface OrganClassification {
  key: string;
  t: number;
  epochLabel: string;
  x: number;
  y: number;
  z: number;
  blockId: VoxelBlockId;
  blockName: string;
  short: string;
  entityKind: 'organ' | 'organelle';
  isFinalOrganelle: boolean;
  organDomain: string;
  displayLabel: string;
  colorHex: string;
  linkedWidgetId?: string;
  linkedHandlerId?: string;
}

export interface PlanetConstitutionAudit {
  planetName: string;
  sealHex: string;
  epochLabels: ReadonlyArray<string>;
  epochsCovered: number[];
  layers: CqnlEpocLayerAudit[];
  verifiedLayers: number;
  partialLayers: number;
  missingLayers: number;
  coveragePct: number;
  organs: OrganClassification[];
  finalOrganelle: OrganClassification | null;
  organCountsByKind: Record<string, number>;
  specialists: SpecialistCharterEntry[];
  activeSpecialistCount: number;
  requiredAiVotes: number;
  requiredHardwareVotes: number;
  violations: string[];
  compliant: boolean;
}

export const EPOCH_NAMES: ReadonlyArray<string> = [
  't=0 CQNL',
  't=1 EBBE',
  't=2 4dOS',
  't=3 EPOC',
];

export const DEFAULT_CONSTITUTION_ARTICLES: ReadonlyArray<ConstitutionArticle> = [
  {
    id: 'art_planet',
    numeral: 'I',
    title: 'ebbe_planet Sovereignty & Hardware Envelope',
    text: 'The active project constitutes ebbe_planet across four epochs (t=0 CQNL, t=1 EBBE, t=2 4dOS, t=3 EPOC). All generated artifacts must stay within the active ESP32 board SRAM, Flash, PSRAM, and pinout envelope.',
    mandatory: true,
  },
  {
    id: 'art_specialists',
    numeral: 'II',
    title: 'ebbe_specialists Isolation (44B Workspace Charter)',
    text: 'Studio teams and capability members act as concurrent ebbe_specialists. Each owns an isolated 44-byte private workspace frame (:44), exporting only its 16-byte self-state (:16) and 4-byte bind header (:4) on the 64-byte EPOC bus.',
    mandatory: true,
  },
  {
    id: 'art_organs',
    numeral: 'III',
    title: 'Organs (Blocks) & Final () Organelle Seal',
    text: 'Placed 5D blocks represent organs (Qt<T>, Lisp, ASM, 6NF, T*, intermediate () anchors). The final terminal () block is the irreducible organelle committing STAS, BOND, THAL, BAN3, and HALT.',
    mandatory: true,
  },
  {
    id: 'art_stack',
    numeral: 'IV',
    title: 'Full CQNL → EPOC Stack Representation',
    text: 'Every change must preserve end-to-end integrity across all 8 layers: CQNL 1.0 normative math, Lisp/ASM VM, 4dOS covalent pacing, final () organelle seal, 6NF/HWA[] atoms, zero-moc Qt<T>, 10×9 specialist bus, and EPOC 44:16:4.',
    mandatory: true,
  },
  {
    id: 'art_quorum',
    numeral: 'V',
    title: 'Dual Quorum Governance',
    text: 'When a live LLM is present, generation proceeds only after Human-AI quorum co-signature respecting minConfidence, veto rights, and mandatory laws. On hardware, EPOC runtime enforces majority, supermajority, or unanimous votes.',
    mandatory: true,
  },
  {
    id: 'art_sanctuary',
    numeral: 'VI',
    title: 'Fail-Closed Recovery & BAN3 Sanctuary',
    text: 'Numeric control loops operate strictly in fixed-point Q16.16 within BAN3 sanctuary bounds |x| <= 0x00007000. Contested, risky, or unverified states fail closed to safe hold and never silently overwrite live project state.',
    mandatory: true,
  },
];

export function computeConstitutionSealHex(
  c: Omit<PlanetConstitution, 'sealHex'>
): string {
  const payload = JSON.stringify({
    v: c.version,
    planet: c.planetName,
    q: c.quorumMode,
    hq: c.hardwareQuorumPolicy,
    mc: c.minConfidence,
    hs: c.requiredHumanSignOff,
    veto: c.vetoEnabled,
    laws: [
      c.enforceWorkspaceIsolation,
      c.enforceClosedCqnlT,
      c.enforceQ16Sanctuary,
      c.enforceOrganelleSeal,
    ],
    arts: c.articles.map((a) => `${a.numeral}:${a.title}:${a.text}:${a.mandatory ? 1 : 0}`),
    sw: c.specialistWeights,
    sv: c.specialistVetoes,
  });
  return fnv1a64Hex(payload);
}

export function createDefaultPlanetConstitution(
  planetName = 'ebbe_planet'
): PlanetConstitution {
  const base: Omit<PlanetConstitution, 'sealHex'> = {
    version: 1,
    planetName: planetName.trim() || 'ebbe_planet',
    projectEntity: 'ebbe_planet',
    teamEntity: 'ebbe_specialists',
    blockEntity: 'organ',
    terminalEntity: 'organelle',
    quorumMode: 'auto_when_llm_present',
    hardwareQuorumPolicy: 'majority',
    minConfidence: 60,
    requiredHumanSignOff: true,
    vetoEnabled: true,
    enforceWorkspaceIsolation: true,
    enforceClosedCqnlT: true,
    enforceQ16Sanctuary: true,
    enforceOrganelleSeal: true,
    articles: DEFAULT_CONSTITUTION_ARTICLES.map((a) => ({ ...a })),
    specialistWeights: {
      team_research_interposer_1: 2,
      team_research_spec_review_1: 1,
      team_dev_edge_1: 2,
    },
    specialistVetoes: {
      team_research_interposer_1: true,
      team_research_spec_review_1: true,
      team_dev_edge_1: true,
    },
    updatedAt: new Date().toISOString(),
  };
  return {
    ...base,
    sealHex: computeConstitutionSealHex(base),
  };
}

export function normalizePlanetConstitution(
  raw: unknown,
  fallbackPlanetName = 'ebbe_planet'
): PlanetConstitution {
  const defaults = createDefaultPlanetConstitution(fallbackPlanetName);
  if (!raw || typeof raw !== 'object') return defaults;
  const o = raw as Record<string, unknown>;
  const planetName =
    typeof o.planetName === 'string' && o.planetName.trim()
      ? o.planetName.trim().slice(0, 48)
      : defaults.planetName;
  const quorumMode: QuorumPolicy =
    o.quorumMode === 'strict_confirm' ? 'strict_confirm' : 'auto_when_llm_present';
  const hardwareQuorumPolicy: EpocQuorumPolicy =
    o.hardwareQuorumPolicy === 'supermajority' || o.hardwareQuorumPolicy === 'unanimous'
      ? o.hardwareQuorumPolicy
      : 'majority';
  const minConfidence =
    typeof o.minConfidence === 'number' && Number.isFinite(o.minConfidence)
      ? Math.max(20, Math.min(99, Math.round(o.minConfidence)))
      : defaults.minConfidence;

  const articles: ConstitutionArticle[] = Array.isArray(o.articles)
    ? o.articles
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((a, idx) => ({
          id: typeof a.id === 'string' && a.id.trim() ? a.id.trim() : `art_${idx + 1}`,
          numeral:
            typeof a.numeral === 'string' && a.numeral.trim()
              ? a.numeral.trim().slice(0, 8)
              : String(idx + 1),
          title:
            typeof a.title === 'string' && a.title.trim()
              ? a.title.trim().slice(0, 96)
              : `Article ${idx + 1}`,
          text:
            typeof a.text === 'string' ? a.text.trim().slice(0, 600) : '',
          mandatory: Boolean(a.mandatory),
        }))
        .filter((a) => a.title.length > 0)
    : defaults.articles;

  const specialistWeights: Record<string, number> = {};
  if (o.specialistWeights && typeof o.specialistWeights === 'object') {
    for (const [k, v] of Object.entries(o.specialistWeights as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        specialistWeights[k] = Math.max(1, Math.min(5, Math.round(v)));
      }
    }
  } else {
    Object.assign(specialistWeights, defaults.specialistWeights);
  }

  const specialistVetoes: Record<string, boolean> = {};
  if (o.specialistVetoes && typeof o.specialistVetoes === 'object') {
    for (const [k, v] of Object.entries(o.specialistVetoes as Record<string, unknown>)) {
      specialistVetoes[k] = Boolean(v);
    }
  } else {
    Object.assign(specialistVetoes, defaults.specialistVetoes);
  }

  const nextBase: Omit<PlanetConstitution, 'sealHex'> = {
    version: typeof o.version === 'number' && o.version >= 1 ? Math.round(o.version) : 1,
    planetName,
    projectEntity: 'ebbe_planet',
    teamEntity: 'ebbe_specialists',
    blockEntity: 'organ',
    terminalEntity: 'organelle',
    quorumMode,
    hardwareQuorumPolicy,
    minConfidence,
    requiredHumanSignOff:
      typeof o.requiredHumanSignOff === 'boolean'
        ? o.requiredHumanSignOff
        : defaults.requiredHumanSignOff,
    vetoEnabled: typeof o.vetoEnabled === 'boolean' ? o.vetoEnabled : defaults.vetoEnabled,
    enforceWorkspaceIsolation:
      typeof o.enforceWorkspaceIsolation === 'boolean'
        ? o.enforceWorkspaceIsolation
        : defaults.enforceWorkspaceIsolation,
    enforceClosedCqnlT:
      typeof o.enforceClosedCqnlT === 'boolean'
        ? o.enforceClosedCqnlT
        : defaults.enforceClosedCqnlT,
    enforceQ16Sanctuary:
      typeof o.enforceQ16Sanctuary === 'boolean'
        ? o.enforceQ16Sanctuary
        : defaults.enforceQ16Sanctuary,
    enforceOrganelleSeal:
      typeof o.enforceOrganelleSeal === 'boolean'
        ? o.enforceOrganelleSeal
        : defaults.enforceOrganelleSeal,
    articles: articles.length > 0 ? articles : defaults.articles,
    specialistWeights,
    specialistVetoes,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : defaults.updatedAt,
  };

  return {
    ...nextBase,
    sealHex: computeConstitutionSealHex(nextBase),
  };
}

export function loadPlanetConstitution(fallbackPlanetName = 'ebbe_planet'): PlanetConstitution {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultPlanetConstitution(fallbackPlanetName);
  }
  try {
    const raw = window.localStorage.getItem(PLANET_CONSTITUTION_STORAGE_KEY);
    if (!raw) return createDefaultPlanetConstitution(fallbackPlanetName);
    return normalizePlanetConstitution(JSON.parse(raw), fallbackPlanetName);
  } catch {
    return createDefaultPlanetConstitution(fallbackPlanetName);
  }
}

export function savePlanetConstitution(constitution: PlanetConstitution): PlanetConstitution {
  const normalized = normalizePlanetConstitution(
    { ...constitution, updatedAt: new Date().toISOString() },
    constitution.planetName
  );
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(PLANET_CONSTITUTION_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      /* ignore quota errors */
    }
  }
  return normalized;
}

export function requiredVotesForPolicy(count: number, policy: EpocQuorumPolicy): number {
  const n = Math.max(0, count);
  if (n === 0) return 0;
  if (policy === 'unanimous') return n;
  if (policy === 'supermajority') return Math.max(1, Math.ceil((n * 2) / 3));
  return Math.floor(n / 2) + 1;
}

function organDomainForBlock(blockId: VoxelBlockId): string {
  switch (blockId) {
    case 1:
      return 'Boundary / Closure Anchor';
    case 2:
      return 'Qt<T> Sensory-UI Organ';
    case 3:
      return 'Lisp Reactive Control Organ';
    case 4:
      return 'ASM Register Compute Organ';
    case 5:
      return '6NF Atomic Memory Organ';
    case 6:
      return 'T* Tautology Mediator Organ';
    default:
      return 'Void';
  }
}

export interface AuditConstitutionParams {
  world: VoxelWorld;
  config?: Esp32BoardConfig;
  epocPlanet?: EpocPlanet;
  teams: StudioTeam[];
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  disk6nf?: Datastore6nfDiskState;
  lispCode?: string;
  asmCode?: string;
}

/**
 * Audits the entire live project (`ebbe_planet`) against the Planet Constitution:
 * - Classifies every placed block as an Organ, designating the final `()` as Organelle.
 * - Maps all Studio Team members into `ebbe_specialists` charter slots.
 * - Verifies coverage across all 8 layers of the CQNL → EPOC architecture stack.
 */
export function auditPlanetConstitution(
  constitution: PlanetConstitution,
  params: AuditConstitutionParams
): PlanetConstitutionAudit {
  const hw = getEpocHardwareProfile(params.config);
  const organs: OrganClassification[] = [];
  const epochsSet = new Set<number>();
  const organCountsByKind: Record<string, number> = {};

  for (let t = 0; t < VOXEL_EPOCHS; t++) {
    for (let y = 0; y < VOXEL_GRID; y++) {
      for (let z = 0; z < VOXEL_GRID; z++) {
        for (let x = 0; x < VOXEL_GRID; x++) {
          const id = getVoxel(params.world, t, x, y, z) as VoxelBlockId;
          if (id === 0) continue;
          epochsSet.add(t);
          const meta = VOXEL_PALETTE[id] ?? VOXEL_PALETTE[1];
          const holon = getHolonAt(params.world, t, x, y, z);
          const displayLabel = holon?.holonName || meta.name;
          organs.push({
            key: `${t}:${x}:${y}:${z}`,
            t,
            epochLabel: EPOCH_NAMES[t] ?? `t=${t}`,
            x,
            y,
            z,
            blockId: id,
            blockName: meta.name,
            short: meta.short,
            entityKind: 'organ',
            isFinalOrganelle: false,
            organDomain: organDomainForBlock(id),
            displayLabel,
            colorHex: meta.colorHex,
            linkedWidgetId: holon?.linkedWidgetId,
            linkedHandlerId: holon?.linkedHandlerId,
          });
        }
      }
    }
  }

  // Designate the final `()` block (highest epoch t, then highest y, z, x) as the irreducible Organelle.
  const stoneBlocks = organs.filter((o) => o.blockId === 1);
  let finalOrganelle: OrganClassification | null = null;
  if (stoneBlocks.length > 0) {
    stoneBlocks.sort((a, b) => b.t - a.t || b.y - a.y || b.z - a.z || b.x - a.x);
    finalOrganelle = stoneBlocks[0];
    finalOrganelle.entityKind = 'organelle';
    finalOrganelle.isFinalOrganelle = true;
    finalOrganelle.organDomain = 'Final () Irreducible Organelle (STAS/BOND/THAL/HALT)';
  }

  for (const o of organs) {
    const label = o.isFinalOrganelle ? '() Organelle' : o.short;
    organCountsByKind[label] = (organCountsByKind[label] ?? 0) + 1;
  }

  // Map Studio Teams -> `ebbe_specialists` charter entries
  const specialists: SpecialistCharterEntry[] = [];
  let slotCursor = 0;
  for (const team of params.teams) {
    for (const step of team.steps) {
      const enabled = step.enabled !== false;
      const core: EpocCoreId =
        hw.supportsLpCore && (step.capability === 'quorum_interposer' || step.capability === 'edge_compute_architect')
          ? 2
          : team.id === 'dev_test'
            ? 1
            : 0;
      const weight = constitution.specialistWeights[step.id] ?? 1;
      const vetoPower = Boolean(constitution.specialistVetoes[step.id]);
      specialists.push({
        teamId: team.id,
        teamName: team.name,
        shortName: team.shortName,
        specialistSlotId: step.id,
        memberLabel: step.label || step.stage,
        capability: step.capability || step.stage,
        stage: step.stage,
        core,
        threadSlot: slotCursor % hw.maxSpecialists,
        weight,
        vetoPower,
        workspaceBytes: BUS_WORKSPACE_BYTES,
        enabled,
        pipelineAutoRun: step.pipelineAutoRun !== false,
      });
      slotCursor += 1;
    }
  }

  const activeSpecialists = specialists.filter((s) => s.enabled);
  const totalAiWeight = activeSpecialists.reduce((acc, s) => acc + s.weight, 0);
  const requiredAiVotes = requiredVotesForPolicy(totalAiWeight, constitution.hardwareQuorumPolicy);

  const hwSpecialistsCount = params.epocPlanet
    ? params.epocPlanet.specialists.filter((s) => s.enabled).length
    : Math.min(activeSpecialists.length, hw.maxSpecialists);
  const requiredHardwareVotes = requiredVotesForPolicy(
    hwSpecialistsCount,
    constitution.hardwareQuorumPolicy
  );

  // Audit all 8 layers of the CQNL -> EPOC stack
  const lispTrim = (params.lispCode ?? '').trim();
  const asmTrim = (params.asmCode ?? '').trim();
  const atomCount = params.disk6nf?.atoms?.length ?? 0;
  const widgetCount = params.widgets.length;
  const handlerCount = params.handlers.length;
  const hasTStar = organs.some((o) => o.blockId === 6);
  const hasLispOrAsmBlock = organs.some((o) => o.blockId === 3 || o.blockId === 4);
  const has6nfBlock = organs.some((o) => o.blockId === 5);
  const hasQtBlock = organs.some((o) => o.blockId === 2);

  const epocSlots = params.epocPlanet?.specialists.length ?? 0;
  const epocEnabled = params.epocPlanet?.specialists.filter((s) => s.enabled).length ?? 0;

  const layers: CqnlEpocLayerAudit[] = [
    {
      id: 'cqnl_normative',
      order: 1,
      epochTag: 't=0 CQNL',
      title: 'CQNL 1.0 Normative Substrate',
      shortLabel: 'CQNL 1.0',
      specRef: 'qcnl10.h · Q16.16 · BAN3',
      summary: `${QCNL10_OPCODES.length} normative opcodes, saturating arithmetic ASR multiply, and BAN3 sanctuary ${fmtHex32(QCNL10_SANCTUARY)}.`,
      status: constitution.enforceQ16Sanctuary ? 'verified' : 'partial',
      evidence: `${QCNL10_OPCODES.length} opcodes · BAN3 ${constitution.enforceQ16Sanctuary ? 'ON' : 'OFF'} · |x|≤${fmtHex32(QCNL10_SANCTUARY)}`,
      opcodeOrBusTag: 'STAS/SMUL/BAN3',
    },
    {
      id: 'cqnl_lisp_asm',
      order: 2,
      epochTag: 't=0 CQNL',
      title: 'Lisp → CQNL VM / ASM Organs',
      shortLabel: 'Lisp/ASM',
      specRef: 'cqnl_vm · zero-heap core',
      summary: 'Deterministic s-expression handlers and register ASM executing inside closed Q16.16 VM limits.',
      status:
        lispTrim.length > 2 || asmTrim.length > 0 || hasLispOrAsmBlock
          ? lispTrim.length > 2 && (asmTrim.length > 0 || hasLispOrAsmBlock)
            ? 'verified'
            : 'partial'
          : 'missing',
      evidence: `${lispTrim.length}B Lisp · ${asmTrim.length}B ASM · ${handlerCount} handlers`,
      opcodeOrBusTag: 'SADD/SSUB/LYAP',
    },
    {
      id: 'covalent_4dos',
      order: 3,
      epochTag: 't=2 4dOS',
      title: '4dOS Covalent Pacing & T* Mediator',
      shortLabel: '4dOS',
      specRef: 'cqnl_gamma_pacing.h',
      summary: 'Lyapunov energy-budgeted step pacing without preemptive timer jitter, mediated by T* tautology beacons.',
      status: hasTStar || epochsSet.has(2) ? 'verified' : organs.length > 0 ? 'partial' : 'missing',
      evidence: `${organs.filter((o) => o.blockId === 6).length} T* beacons · Epoch t=2 ${epochsSet.has(2) ? 'populated' : 'empty'}`,
      opcodeOrBusTag: 'LYAP 0x07',
    },
    {
      id: 'ebbe_organelles',
      order: 4,
      epochTag: 't=1 EBBE',
      title: 'Final () Organelle Bond & Seal',
      shortLabel: '() Organelle',
      specRef: 'organelle_apply_once · FNV-1a',
      summary: 'Irreducible terminal () closure unit sealing the organ graph with STAS, BOND, THAL, and HALT.',
      status: finalOrganelle
        ? constitution.enforceOrganelleSeal
          ? 'verified'
          : 'partial'
        : 'missing',
      evidence: finalOrganelle
        ? `(${finalOrganelle.t}:${finalOrganelle.x}:${finalOrganelle.y}:${finalOrganelle.z}) ${finalOrganelle.displayLabel}`
        : 'No () organelle block placed',
      opcodeOrBusTag: 'BOND/THAL/HALT',
    },
    {
      id: 'hwa_6nf',
      order: 5,
      epochTag: 't=1 EBBE',
      title: '6NF Atoms & HWA[] Datastore',
      shortLabel: '6NF/HWA[]',
      specRef: 'irreducible atomic tuples',
      summary: 'Normalized 6NF datastore with explicit virgin boot state defaults and fail-closed replay integrity.',
      status: atomCount > 0 || has6nfBlock ? (atomCount > 0 ? 'verified' : 'partial') : 'missing',
      evidence: `${atomCount} atoms · ${organs.filter((o) => o.blockId === 5).length} 6NF organs`,
      opcodeOrBusTag: 'HWA[] 6NF',
    },
    {
      id: 'qt_mocless',
      order: 6,
      epochTag: 't=2 4dOS',
      title: 'Zero-moc Qt<T> & /dev/fb1 Organs',
      shortLabel: 'Qt<T>',
      specRef: 'QT_T_MAP · closed CqnlPrimitiveT',
      summary: 'Static zero-moc Qt<T> UI organs mapped strictly through the closed CqnlPrimitiveT typemap law.',
      status:
        widgetCount > 0 || hasQtBlock
          ? constitution.enforceClosedCqnlT
            ? 'verified'
            : 'partial'
          : 'missing',
      evidence: `${widgetCount} widgets · ${organs.filter((o) => o.blockId === 2).length} Qt<T> organs · CqnlT ${constitution.enforceClosedCqnlT ? 'CLOSED' : 'OPEN'}`,
      opcodeOrBusTag: 'Qt<T> /dev/fb1',
    },
    {
      id: 'specialist_bus',
      order: 7,
      epochTag: 't=3 EPOC',
      title: 'Studio ebbe_specialists Mesh (10×9)',
      shortLabel: 'Specialists',
      specRef: 'Research · UX · Dev/Test · 17 caps',
      summary: 'Team roster acting as concurrent ebbe_specialists with isolated workspaces and capability quorum gates.',
      status:
        activeSpecialists.length > 0
          ? constitution.enforceWorkspaceIsolation
            ? 'verified'
            : 'partial'
          : 'missing',
      evidence: `${activeSpecialists.length}/${specialists.length} active · ${params.teams.length} teams · 44B iso ${constitution.enforceWorkspaceIsolation ? 'ON' : 'OFF'}`,
      opcodeOrBusTag: '10×9 Mesh',
    },
    {
      id: 'epoc_planet',
      order: 8,
      epochTag: 't=3 EPOC',
      title: `EPOC ${constitution.planetName} 44:16:4 Bus`,
      shortLabel: 'EPOC 44:16:4',
      specRef: `${hw.boardBadge} · ${BUS_FRAME_BYTES}B frame`,
      summary: `Cache-line aligned ${BUS_WORKSPACE_BYTES}:${BUS_SELF_STATE_BYTES}:${BUS_BIND_BYTES} byte bus uniting all ebbe_specialists on-chip under ${constitution.hardwareQuorumPolicy} quorum.`,
      status: epocEnabled > 0 ? 'verified' : epocSlots > 0 ? 'partial' : 'missing',
      evidence: `${epocEnabled}/${epocSlots} slots enabled (max ${hw.maxSpecialists}) · ${constitution.hardwareQuorumPolicy}`,
      opcodeOrBusTag: `44:16:4 (${hw.useBind8 ? 'bind8' : 'bind4'})`,
    },
  ];

  const verifiedLayers = layers.filter((l) => l.status === 'verified').length;
  const partialLayers = layers.filter((l) => l.status === 'partial').length;
  const missingLayers = layers.filter((l) => l.status === 'missing').length;
  const coveragePct = Math.round(
    ((verifiedLayers + partialLayers * 0.5) / layers.length) * 100
  );

  const violations: string[] = [];
  if (constitution.enforceOrganelleSeal && !finalOrganelle) {
    violations.push('Missing final () organelle anchor block in the 5D world.');
  }
  if (constitution.enforceWorkspaceIsolation && activeSpecialists.length === 0) {
    violations.push('No active ebbe_specialists configured.');
  }
  if (epocEnabled === 0) {
    violations.push('EPOC 44:16:4 planet has zero enabled specialist slots — click Sync to ebbe_planet.');
  }

  return {
    planetName: constitution.planetName,
    sealHex: constitution.sealHex,
    epochLabels: EPOCH_NAMES,
    epochsCovered: Array.from(epochsSet).sort((a, b) => a - b),
    layers,
    verifiedLayers,
    partialLayers,
    missingLayers,
    coveragePct,
    organs,
    finalOrganelle,
    organCountsByKind,
    specialists,
    activeSpecialistCount: activeSpecialists.length,
    requiredAiVotes,
    requiredHardwareVotes,
    violations,
    compliant: violations.length === 0,
  };
}

/**
 * Compiles the active Planet Constitution into a concise, structured directive block
 * injected into every LLM Quorum Interposer prompt.
 */
export function compileConstitutionPromptBlock(
  constitution: PlanetConstitution,
  audit?: Pick<PlanetConstitutionAudit, 'verifiedLayers' | 'layers' | 'organs' | 'finalOrganelle' | 'activeSpecialistCount'>
): string {
  const laws = [
    constitution.enforceWorkspaceIsolation ? '44B-isolated-workspaces' : null,
    constitution.enforceClosedCqnlT ? 'closed-CqnlPrimitiveT' : null,
    constitution.enforceQ16Sanctuary ? 'Q16.16-BAN3-0x7000' : null,
    constitution.enforceOrganelleSeal ? 'final-()-organelle-seal' : null,
  ]
    .filter(Boolean)
    .join(', ');
  const articleLines = constitution.articles
    .map((a) => `  Art.${a.numeral} [${a.mandatory ? 'MANDATORY' : 'ADVISORY'}] ${a.title}: ${a.text}`)
    .join('\n');
  const topologyLine = audit
    ? `Topology: ${audit.activeSpecialistCount} ebbe_specialists | ${audit.organs.length} organs | final () organelle: ${audit.finalOrganelle ? `(${audit.finalOrganelle.t}:${audit.finalOrganelle.x}:${audit.finalOrganelle.y}:${audit.finalOrganelle.z})` : 'MISSING'} | CQNL->EPOC ${audit.verifiedLayers}/${audit.layers.length} verified`
    : 'Topology: live project audited at runtime';
  return [
    `=== PLANET CONSTITUTION (${constitution.planetName} · seal ${constitution.sealHex.slice(0, 10)}) ===`,
    `Entities: project=ebbe_planet | teams=ebbe_specialists | blocks=organs | final()=organelle`,
    `Quorum: llmMode=${constitution.quorumMode} | hwPolicy=${constitution.hardwareQuorumPolicy} | minConfidence=${constitution.minConfidence}% | humanSignOff=${constitution.requiredHumanSignOff} | veto=${constitution.vetoEnabled}`,
    `Laws: ${laws || 'none'}`,
    topologyLine,
    articleLines,
  ].join('\n');
}

/**
 * Non-destructively synchronizes an existing `EpocPlanet` with the constitution's
 * `planetName` (`ebbe_planet`) and `hardwareQuorumPolicy`.
 */
export function applyConstitutionToEpocPlanet(
  planet: EpocPlanet,
  constitution: PlanetConstitution
): EpocPlanet {
  return {
    ...planet,
    name: constitution.planetName || 'ebbe_planet',
    quorumPolicy: constitution.hardwareQuorumPolicy,
  };
}
