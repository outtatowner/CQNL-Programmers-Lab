/**
 * Dedicated Specialist-to-Specialist Interface Mesh & Typed Artifact Bus.
 *
 * Every pipeline specialist (`uml_draft`, `uml_critique`, `ux_pre_layout`,
 * `ui_synthesize`, `logic_synthesize`, `ux_post_tidy`, `data_synthesize`,
 * `visual_verify`) owns an explicit contract stating:
 *   - its goal / responsibility
 *   - which typed artifacts it accepts and produces
 *   - a dedicated interaction channel to every other specialist (all 7 peers)
 *
 * Regardless of the user's custom drag-and-drop team order or back-and-forth
 * loops (e.g. `visual_verify -> ux_post_tidy -> ui_synthesize -> logic_synthesize`),
 * `composePeerContext(target, board)` assembles the exact relevant context,
 * artifacts, open questions, unwired controls, tidy findings, and visual fixes
 * from every peer that has contributed so far.
 */

import {
  getBoardMemoryType,
  getEffectiveFlashMb,
  getEffectivePsramMb,
  getEffectiveVddSpiMv,
  getEsp32BoardModule,
  getEsp32Chip,
  isFullQtUnlocked,
  type Esp32BoardConfig,
} from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import type { NormalizedAtom6nf } from './mc5d_block_modal';
import type { ConfigurableStageKey } from './ollama_config';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { UxLayoutPlan, UxPostTidyResult } from './qt_ux_expert';
import type { UmlModel } from './uml_to_scheme';
import type { SpecificationDocument } from './uml_spec_doc';
import type { VisualVerificationResult } from './visual_fb_verifier';
import {
  serializeProjectStateForPrompt,
  type CumulativeProjectState,
  type EdgeComputePlan,
  type MediaPipelinePlan,
  type StepStateDiff,
} from './pipeline_state';

export type SpecialistArtifactKind =
  | 'idea'
  | 'board_config'
  | 'uml_model'
  | 'spec_digest'
  | 'critique_notes'
  | 'ux_plan'
  | 'widgets'
  | 'lisp_loop'
  | 'handlers'
  | 'ux_tidy'
  | 'atoms_6nf'
  | 'fb_frame'
  | 'visual_report'
  | 'media_pipeline'
  | 'edge_compute_plan'
  | 'epoc_planet_plan';

export interface SpecialistPeerChannel {
  peer: ConfigurableStageKey;
  /** Concise purpose of this peer-to-peer interface. */
  purpose: string;
  /** Typed artifacts transferred from `peer` -> owner when available. */
  artifactsFromPeer: ReadonlyArray<SpecialistArtifactKind>;
}

export interface SpecialistContract {
  id: ConfigurableStageKey;
  title: string;
  goal: string;
  accepts: ReadonlyArray<SpecialistArtifactKind>;
  produces: ReadonlyArray<SpecialistArtifactKind>;
  /** Dedicated interface contract with every other specialist (all 9 peers). */
  interfaces: Record<Exclude<ConfigurableStageKey, never>, SpecialistPeerChannel | undefined>;
}

const ALL_SPECIALISTS: ReadonlyArray<ConfigurableStageKey> = [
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

function buildPeerMap(
  self: ConfigurableStageKey,
  entries: Record<string, { purpose: string; artifacts: SpecialistArtifactKind[] }>
): Record<ConfigurableStageKey, SpecialistPeerChannel | undefined> {
  const map = {} as Record<ConfigurableStageKey, SpecialistPeerChannel | undefined>;
  for (const peer of ALL_SPECIALISTS) {
    if (peer === self) {
      map[peer] = undefined;
      continue;
    }
    const spec = entries[peer];
    if (!spec) {
      throw new Error(`Missing dedicated interface ${self} <- ${peer}`);
    }
    map[peer] = {
      peer,
      purpose: spec.purpose,
      artifactsFromPeer: spec.artifacts,
    };
  }
  return map;
}

/** Complete 10×9 directed specialist interface registry. */
export const SPECIALIST_CONTRACTS: Record<ConfigurableStageKey, SpecialistContract> = {
  uml_draft: {
    id: 'uml_draft',
    title: 'UML Architect',
    goal: 'Model classes, state machines, invariants, and separated datum/factum/qualia user stories.',
    accepts: ['idea', 'board_config', 'critique_notes', 'ux_plan', 'widgets', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'media_pipeline', 'edge_compute_plan', 'epoc_planet_plan'],
    produces: ['uml_model', 'spec_digest'],
    interfaces: buildPeerMap('uml_draft', {
      uml_critique: { purpose: 'Incorporate open questions, missing invariants, and fail-closed states into revised UML.', artifacts: ['critique_notes', 'spec_digest'] },
      ux_pre_layout: { purpose: 'Align UML actor/view classes with planned screen zones and interaction roles.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Reconcile UML boundary classes with concrete Qt<T> widgets and hardware partIds.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Reflect implemented Lisp transitions and events back into UML state machines.', artifacts: ['lisp_loop', 'handlers'] },
      ux_post_tidy: { purpose: 'Capture UX wiring anomalies (unwired or dangling controls) as model gaps.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Ensure UML entity attributes match irreducible 6NF atom schemas.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Address hardware display/constraint findings surfaced on /dev/fb1.', artifacts: ['visual_report'] },
      multimedia_architect: { purpose: 'Model camera/ISP/codec/MIPI-DSI streams and PSRAM DMA ownership as UML components.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Model HP0/HP1/LP0 core partitioning, PIE SIMD tasks, and EPOC quorum actors.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  uml_critique: {
    id: 'uml_critique',
    title: 'Spec Critic & Ratifier',
    goal: 'Audit invariants, split compounded datum+factum stories, add fail-closed states, and score readiness.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'media_pipeline', 'edge_compute_plan', 'epoc_planet_plan'],
    produces: ['uml_model', 'spec_digest', 'critique_notes'],
    interfaces: buildPeerMap('uml_critique', {
      uml_draft: { purpose: 'Inspect drafted classes, relations, invariants, and stories for completeness.', artifacts: ['uml_model', 'spec_digest'] },
      ux_pre_layout: { purpose: 'Verify UX layout zones cover every required actor flow and safety alert.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Check that synthesized widgets satisfy datum inputs and display factum state.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Audit Lisp loop & handlers against Corriveau invariants and fail-closed rules.', artifacts: ['lisp_loop', 'handlers'] },
      ux_post_tidy: { purpose: 'Flag dangling handlers or unwired interactive controls as ratification blockers.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Verify 6NF tuples preserve single-fact irreducibility and datum/factum separation.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Factor /dev/fb1 legibility/clipping verdict into spec ratification score.', artifacts: ['visual_report'] },
      multimedia_architect: { purpose: 'Audit PSRAM buffer bounds, PPA 2D-DMA safety, and codec backpressure invariants.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Verify strict 44:16:4 workspace isolation, LP0 watchdog coverage, and C6 radio guards.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  ux_pre_layout: {
    id: 'ux_pre_layout',
    title: 'UX Pre-Layout Designer',
    goal: 'Define screen theme, density, safe margins, touch targets, zones, and ordered Qt<T> element plan.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'widgets', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'media_pipeline', 'edge_compute_plan'],
    produces: ['ux_plan'],
    interfaces: buildPeerMap('ux_pre_layout', {
      uml_draft: { purpose: 'Derive screens, controls, and status zones from UML boundary/entity classes.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Reserve space for ratified safety states, warnings, and open-question hints.', artifacts: ['critique_notes'] },
      ui_synthesize: { purpose: 'Inspect prior synthesized widgets to refine grouping, grid alignment, and hierarchy.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Match interactive controls and indicators to active events and state outputs.', artifacts: ['handlers', 'lisp_loop'] },
      ux_post_tidy: { purpose: 'Feed back overlap, touch-height, and label-length fixes into the layout blueprint.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Expose readouts/status badges for persisted 6NF datum/factum/qualia keys.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Re-plan margins, density, and safe bezel insets from /dev/fb1 visual defects.', artifacts: ['visual_report'] },
      multimedia_architect: { purpose: 'Reserve MIPI-DSI preview, camera viewfinder, and codec status zones on high-res panels.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Allocate multi-core EPOC slot, PSRAM arena, and PIE telemetry panes on Full Qt<T>.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  ui_synthesize: {
    id: 'ui_synthesize',
    title: 'UI & Sensors Engineer',
    goal: 'Emit non-overlapping Qt<T> widgets (including Full Qt<T> multi-pane views on P4) with valid CQNL native partIds.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'media_pipeline', 'edge_compute_plan'],
    produces: ['widgets'],
    interfaces: buildPeerMap('ui_synthesize', {
      uml_draft: { purpose: 'Bind UI inputs, outputs, and indicators to UML class attributes & stories.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Surface ratified fail-closed/alarm states and resolved story requirements in UI.', artifacts: ['critique_notes'] },
      ux_pre_layout: { purpose: 'Build widgets strictly following planned theme, zones, gridUnit, and element list.', artifacts: ['ux_plan'] },
      logic_synthesize: { purpose: 'Ensure widget IDs, classes, and actions support every handler event & Lisp target.', artifacts: ['handlers', 'lisp_loop'] },
      ux_post_tidy: { purpose: 'Apply UX tidy findings (overlap, touch size, labels, unwired IDs) in next UI pass.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Provide readout/display widgets for key 6NF entity attributes.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Repair clipped, overlapping, or unreadable controls reported on /dev/fb1.', artifacts: ['visual_report', 'fb_frame'] },
      multimedia_architect: { purpose: 'Instantiate QFramebufferView / camera / codec controls sized for MIPI-DSI resolution.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Expose telemetry views for HP0/HP1/LP0 load, PSRAM arenas, and C6 link status.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  logic_synthesize: {
    id: 'logic_synthesize',
    title: 'Lisp & Handlers Engineer',
    goal: 'Compile pure-integer CQNL Lisp loop and reactive event handlers matching widgets and invariants.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'media_pipeline', 'edge_compute_plan', 'epoc_planet_plan'],
    produces: ['lisp_loop', 'handlers'],
    interfaces: buildPeerMap('logic_synthesize', {
      uml_draft: { purpose: 'Translate UML operations, guards, and state transitions into Lisp & handlers.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Enforce ratified invariants and newly added fail-closed/fault transitions.', artifacts: ['critique_notes'] },
      ux_pre_layout: { purpose: 'Align event feedback and pacing with planned UX interaction roles.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Bind onClick/onChange/onTick handlers directly to synthesized widget IDs.', artifacts: ['widgets'] },
      ux_post_tidy: { purpose: 'Wire any unwired interactive widgets and fix dangling handler references.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Persist and emit factum/datum transitions matching 6NF tuple keys.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Adjust emitted display values/labels when /dev/fb1 flags empty or overflowing text.', artifacts: ['visual_report'] },
      multimedia_architect: { purpose: 'Wire capture/record/snapshot triggers to ISP/H.264/JPEG pipeline commands.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Emit deterministic Q16.16 rules respecting EPOC core affinity and quorum votes.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  ux_post_tidy: {
    id: 'ux_post_tidy',
    title: 'UX Post-Tidy Auditor',
    goal: 'Polish bounds, overlaps, grid snapping, touch sizes, labels, accents, and audit handler wiring.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'atoms_6nf', 'visual_report', 'media_pipeline', 'edge_compute_plan'],
    produces: ['widgets', 'ux_tidy'],
    interfaces: buildPeerMap('ux_post_tidy', {
      uml_draft: { purpose: 'Keep polished labels faithful to domain terms and humanist qualia intent.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Preserve visibility of ratified safety/status indicators during tidy pass.', artifacts: ['critique_notes'] },
      ux_pre_layout: { purpose: 'Audit final widget geometry against planned gridUnit, margins, and minTouchHeight.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Inspect and clean up raw synthesized widget positions, sizes, and labels.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Cross-check handlers against widget IDs to flag dangling or unwired controls.', artifacts: ['handlers', 'lisp_loop'] },
      data_synthesize: { purpose: 'Verify displayed value labels remain concise for stored 6NF fields.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Prioritize /dev/fb1 clipping, contrast, and crowding issues during final tidy.', artifacts: ['visual_report', 'fb_frame'] },
      multimedia_architect: { purpose: 'Keep video/camera viewport aspect ratio intact while snapping overlay controls.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Keep multi-pane EPOC / PIE telemetry cards balanced on wide MIPI-DSI screens.', artifacts: ['edge_compute_plan'] },
    }),
  },
  data_synthesize: {
    id: 'data_synthesize',
    title: '6NF Data Architect',
    goal: 'Emit irreducible 6NF atomic tuples capturing datum inputs, factum state/rules, and qualia prefs.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'media_pipeline', 'edge_compute_plan', 'epoc_planet_plan'],
    produces: ['atoms_6nf'],
    interfaces: buildPeerMap('data_synthesize', {
      uml_draft: { purpose: 'Normalize UML class attributes and stories into irreducible 1-fact tuples.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Include newly split datum/factum invariants and fault states as 6NF records.', artifacts: ['critique_notes'] },
      ux_pre_layout: { purpose: 'Store theme/density/tab preferences as qualia tuples when relevant.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Capture sensor/partId calibration and default values for bound widgets.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Match db_put entity/attr names written by handlers and Lisp loops.', artifacts: ['handlers', 'lisp_loop'] },
      ux_post_tidy: { purpose: 'Persist UX health metadata and omit dangling widget attributes.', artifacts: ['ux_tidy'] },
      visual_verify: { purpose: 'Record final /dev/fb1 verdict metadata if relevant to app telemetry.', artifacts: ['visual_report'] },
      multimedia_architect: { purpose: 'Normalize codec settings, resolution, and SDMMC clip metadata as 6NF atoms.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Store per-specialist PSRAM arena caps, core pins, and quorum seals in 6NF.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  visual_verify: {
    id: 'visual_verify',
    title: 'Visual /dev/fb Verifier',
    goal: 'Inspect rasterized /dev/fb1 framebuffer for clipping, overlap, legibility, missing grid/labels, and fixes.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'ux_tidy', 'atoms_6nf', 'fb_frame', 'media_pipeline', 'edge_compute_plan'],
    produces: ['fb_frame', 'visual_report'],
    interfaces: buildPeerMap('visual_verify', {
      uml_draft: { purpose: 'Verify required domain elements (e.g. game board, status) appear on screen.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Confirm ratified safety/status states are visually legible on /dev/fb1.', artifacts: ['critique_notes'] },
      ux_pre_layout: { purpose: 'Check rendered screen against planned zones, safe margins, and touch sizes.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Audit exact rendered coordinates and labels for every Qt<T> widget.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Flag interactive handlers whose widgets appear blank, tiny, or clipped.', artifacts: ['handlers', 'lisp_loop'] },
      ux_post_tidy: { purpose: 'Confirm tidy pass resolved overlaps and verify residual visual defects.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Check that key telemetry/6NF fields fit without text overflow.', artifacts: ['atoms_6nf'] },
      multimedia_architect: { purpose: 'Validate double-buffered PSRAM /dev/fb1 PPA 2D-DMA budget on MIPI-DSI panels.', artifacts: ['media_pipeline'] },
      edge_compute_architect: { purpose: 'Confirm EPOC quorum / multi-core status panels stay crisp at target resolution.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  multimedia_architect: {
    id: 'multimedia_architect',
    title: 'Multimedia Architect (ESP32-P4)',
    goal: 'Plan MIPI-DSI/CSI, hardware ISP, PPA 2D-DMA double-buffered /dev/fb1, H.264/JPEG codecs, and I2S audio budgets.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'edge_compute_plan', 'epoc_planet_plan'],
    produces: ['media_pipeline'],
    interfaces: buildPeerMap('multimedia_architect', {
      uml_draft: { purpose: 'Translate camera/display/audio actors into deterministic hardware media graphs.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Enforce memory ceilings and fail-closed codec/drop-frame states.', artifacts: ['critique_notes'] },
      ux_pre_layout: { purpose: 'Align MIPI-DSI panel timing, color format, and Full Qt<T> viewport zones.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Size QFramebufferView, media sliders, and transport buttons for target DPI.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Coordinate start/stop/snapshot Lisp commands with codec DMA state machine.', artifacts: ['lisp_loop', 'handlers'] },
      ux_post_tidy: { purpose: 'Confirm overlay controls do not obscure live camera or video viewports.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Persist frame rate, bitrate, and SDMMC capture ledger schemas in 6NF.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Consume /dev/fb1 PSRAM double-buffer validation reports to tune layer counts.', artifacts: ['visual_report', 'fb_frame'] },
      edge_compute_architect: { purpose: 'Share PSRAM arena totals and HP0/HP1 DMA bandwidth budget with compute planner.', artifacts: ['edge_compute_plan', 'epoc_planet_plan'] },
    }),
  },
  edge_compute_architect: {
    id: 'edge_compute_architect',
    title: 'Edge-Compute & EPOC Architect',
    goal: 'Partition ESP32-P4 workloads across HP0/HP1/LP0 cores, up to 8 EPOC slots, PIE SIMD ×8, PSRAM arenas, and C6 SDIO.',
    accepts: ['idea', 'board_config', 'uml_model', 'spec_digest', 'critique_notes', 'ux_plan', 'widgets', 'lisp_loop', 'handlers', 'ux_tidy', 'atoms_6nf', 'visual_report', 'media_pipeline'],
    produces: ['edge_compute_plan', 'epoc_planet_plan'],
    interfaces: buildPeerMap('edge_compute_architect', {
      uml_draft: { purpose: 'Map concurrent domain actors onto isolated EPOC ebbe_specialist slots.', artifacts: ['uml_model', 'spec_digest'] },
      uml_critique: { purpose: 'Verify quorum policy, LP0 watchdog supervision, and 44:16:4 isolation.', artifacts: ['critique_notes'] },
      ux_pre_layout: { purpose: 'Expose slot health, core affinity, and PSRAM arena usage in layout plan.', artifacts: ['ux_plan'] },
      ui_synthesize: { purpose: 'Bind Full Qt<T> telemetry gauges/tables to live EPOC specialist states.', artifacts: ['widgets'] },
      logic_synthesize: { purpose: 'Assign deterministic Q16.16 Lisp tasks to HP0, HP1, or LP0 cores.', artifacts: ['lisp_loop', 'handlers'] },
      ux_post_tidy: { purpose: 'Flag unwired fault/heal/quorum controls during concurrency audit.', artifacts: ['ux_tidy'] },
      data_synthesize: { purpose: 'Align 6NF persistence specialist with immutable audit & SDMMC flushing.', artifacts: ['atoms_6nf'] },
      visual_verify: { purpose: 'Keep rendered EPOC status dashboard legible across target display size.', artifacts: ['visual_report'] },
      multimedia_architect: { purpose: 'Coordinate PSRAM partitioning between CSI/H.264/fb1 and PIE SIMD tensors.', artifacts: ['media_pipeline'] },
    }),
  },
};

export function getAllSpecialistIds(): ReadonlyArray<ConfigurableStageKey> {
  return ALL_SPECIALISTS;
}

export function getSpecialistContract(stage: ConfigurableStageKey): SpecialistContract {
  return SPECIALIST_CONTRACTS[stage];
}

export function getPeerChannel(
  from: ConfigurableStageKey,
  to: ConfigurableStageKey
): SpecialistPeerChannel | undefined {
  return SPECIALIST_CONTRACTS[to]?.interfaces[from];
}

/** Verifies every specialist defines a dedicated interface to all 9 peers. */
export function validateFullSpecialistMesh(): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const target of ALL_SPECIALISTS) {
    const contract = SPECIALIST_CONTRACTS[target];
    if (!contract) {
      missing.push(`${target} (no contract)`);
      continue;
    }
    for (const peer of ALL_SPECIALISTS) {
      if (peer === target) continue;
      if (!contract.interfaces[peer]) {
        missing.push(`${target} <- ${peer}`);
      }
    }
  }
  return { ok: missing.length === 0, missing };
}

export interface SpecialistHandoff {
  seq: number;
  timestamp: string;
  from: ConfigurableStageKey | 'init';
  to: ConfigurableStageKey | 'materialize';
  slotId?: string;
  artifacts: SpecialistArtifactKind[];
  summary: string;
  /** End-to-end CumulativeProjectState revision carried across this handoff. */
  stateRevision?: number;
  /** Compact additive diff summary emitted by the producing step. */
  stateDiffSummary?: string;
  /** Structured additive diff metrics when available. */
  stateDiff?: StepStateDiff;
  /** Snapshot counts of the live stateful project at handoff time. */
  stateCounts?: {
    classes: number;
    widgets: number;
    handlers: number;
    atoms6nf: number;
    stories: number;
  };
}

export interface SpecialistBlackboard {
  idea: string;
  config: Esp32BoardConfig;
  umlModel?: UmlModel;
  spec?: SpecificationDocument;
  specDigest?: string;
  critiqueNotes?: {
    score: number;
    ratified: boolean;
    summary: string;
    openQuestions: string[];
    resolvedIssues: string[];
  };
  uxPlan?: UxLayoutPlan;
  widgets: QtCanvasWidget[];
  lispLoop: string;
  handlers: QtLispHandler[];
  uxTidyReport?: UxPostTidyResult;
  atoms6nf: NormalizedAtom6nf[];
  fb1Summary?: string;
  visualReport?: VisualVerificationResult;
  mediaPipelineSummary?: string;
  mediaPipelinePlan?: MediaPipelinePlan;
  edgeComputeSummary?: string;
  edgeComputePlan?: EdgeComputePlan;
  epocPlanetSummary?: string;
  /** Canonical end-to-end stateful project document evolving across all steps. */
  projectState?: CumulativeProjectState;
  lastProducerByArtifact: Partial<Record<SpecialistArtifactKind, ConfigurableStageKey>>;
  handoffs: SpecialistHandoff[];
}

export interface ComposedPeerContext {
  target: ConfigurableStageKey;
  goal: string;
  activePeers: Array<{
    from: ConfigurableStageKey;
    purpose: string;
    artifacts: SpecialistArtifactKind[];
    summary: string;
  }>;
  promptBlock: string;
  /** Serialized end-to-end CumulativeProjectState JSON carried into the target specialist. */
  cumulativeProjectJson: string;
  stateRevision: number;
  structured: Record<string, unknown>;
}

export function createSpecialistBlackboard(
  idea: string,
  config: Esp32BoardConfig
): SpecialistBlackboard {
  return {
    idea,
    config,
    widgets: [],
    lispLoop: '',
    handlers: [],
    atoms6nf: [],
    lastProducerByArtifact: {},
    handoffs: [],
  };
}

export function markArtifactsProduced(
  board: SpecialistBlackboard,
  producer: ConfigurableStageKey,
  artifacts: ReadonlyArray<SpecialistArtifactKind>
): void {
  for (const kind of artifacts) {
    board.lastProducerByArtifact[kind] = producer;
  }
}

export function recordHandoff(
  board: SpecialistBlackboard,
  from: ConfigurableStageKey | 'init',
  to: ConfigurableStageKey | 'materialize',
  artifacts: SpecialistArtifactKind[],
  summary: string,
  slotId?: string,
  stateMeta?: { stateRevision?: number; stateDiff?: StepStateDiff }
): SpecialistHandoff {
  const rev = stateMeta?.stateRevision ?? board.projectState?.revision;
  const counts = board.projectState
    ? {
        classes: board.projectState.uml.classes.length,
        widgets: board.projectState.widgets.length,
        handlers: board.projectState.handlers.length,
        atoms6nf: board.projectState.atoms6nf.length,
        stories: board.projectState.uml.userStories?.length ?? 0,
      }
    : undefined;
  const handoff: SpecialistHandoff = {
    seq: board.handoffs.length + 1,
    timestamp: new Date().toISOString(),
    from,
    to,
    ...(slotId ? { slotId } : {}),
    artifacts,
    summary: summary.slice(0, 220),
    ...(rev !== undefined ? { stateRevision: rev } : {}),
    ...(stateMeta?.stateDiff ? { stateDiff: stateMeta.stateDiff, stateDiffSummary: stateMeta.stateDiff.summary } : {}),
    ...(counts ? { stateCounts: counts } : {}),
  };
  board.handoffs.push(handoff);
  return handoff;
}

function summarizeArtifactForPeer(
  board: SpecialistBlackboard,
  kind: SpecialistArtifactKind
): string {
  switch (kind) {
    case 'uml_model':
      return board.umlModel
        ? `UML "${board.umlModel.name}": ${board.umlModel.classes.length} classes (${board.umlModel.classes.map((c) => c.name).slice(0, 5).join(', ')}), ${board.umlModel.userStories?.length ?? 0} stories`
        : '';
    case 'spec_digest':
      return board.spec
        ? `Spec v${board.spec.version} (${board.spec.ratificationScore}%${board.spec.ratified ? ' RATIFIED' : ''})`
        : '';
    case 'critique_notes':
      return board.critiqueNotes
        ? `Critique ${board.critiqueNotes.score}% (${board.critiqueNotes.ratified ? 'ratified' : 'open'}): ${board.critiqueNotes.summary.slice(0, 100)}${board.critiqueNotes.openQuestions.length ? ` | Open: ${board.critiqueNotes.openQuestions.slice(0, 3).join('; ')}` : ''}`
        : '';
    case 'ux_plan':
      return board.uxPlan
        ? `UX Plan: ${board.uxPlan.theme}/${board.uxPlan.density}, grid=${board.uxPlan.gridUnit}px, margin=${board.uxPlan.safeMarginPx}px, minTouch=${board.uxPlan.minTouchHeight}px, ${board.uxPlan.elements.length} planned elements`
        : '';
    case 'widgets':
      return board.widgets.length > 0
        ? `Widgets (${board.widgets.length}): ${board.widgets.slice(0, 13).map((w) => `${w.id}:${w.qtClass}("${w.label}")`).join(', ')}`
        : '';
    case 'lisp_loop':
      return board.lispLoop.trim()
        ? `Lisp loop (${board.lispLoop.trim().length} chars): ${board.lispLoop.trim().replace(/\s+/g, ' ').slice(0, 140)}`
        : '';
    case 'handlers':
      return board.handlers.length > 0
        ? `Handlers (${board.handlers.length}): ${board.handlers.slice(0, 8).map((h) => `#${h.widgetId}.${h.event}->${h.targetState}`).join(', ')}`
        : '';
    case 'ux_tidy':
      return board.uxTidyReport
        ? `UX Tidy ${board.uxTidyReport.scoreBefore}%->${board.uxTidyReport.scoreAfter}% (changed=${board.uxTidyReport.changedCount}, overlaps=${board.uxTidyReport.overlapFixes}, dangling=${board.uxTidyReport.danglingHandlerIds.length}, unwired=${board.uxTidyReport.unwiredInteractiveIds.length}${board.uxTidyReport.unwiredInteractiveIds.length ? ` [${board.uxTidyReport.unwiredInteractiveIds.slice(0, 5).join(',')}]` : ''})`
        : '';
    case 'atoms_6nf':
      return board.atoms6nf.length > 0
        ? `6NF Atoms (${board.atoms6nf.length}): ${board.atoms6nf.slice(0, 6).map((a) => `${a.entityType}.${a.attr}=${a.value}`).join(', ')}`
        : '';
    case 'fb_frame':
      return board.fb1Summary || '';
    case 'visual_report':
      return board.visualReport
        ? `Visual /dev/fb ${board.visualReport.verdict.toUpperCase()} (${board.visualReport.score}%): ${board.visualReport.issues.slice(0, 3).map((i) => `${i.severity}:${i.message}`).join(' | ') || 'clean'}${board.visualReport.fixes.length ? ` | fixes=${board.visualReport.fixes.length}` : ''}`
        : '';
    case 'media_pipeline':
      return board.mediaPipelineSummary || '';
    case 'edge_compute_plan':
      return board.edgeComputeSummary || '';
    case 'epoc_planet_plan':
      return board.epocPlanetSummary || '';
    default:
      return '';
  }
}

function buildTargetCapabilityLine(config: Esp32BoardConfig): string {
  const chip = getEsp32Chip(config.chip);
  const mod = getEsp32BoardModule(config.boardModule);
  const parts: string[] = [
    mod ? `${chip.short.toUpperCase()} (${mod.short})` : chip.short.toUpperCase(),
    config.profile,
  ];
  const psramMb = getEffectivePsramMb(config);
  const flashMb = getEffectiveFlashMb(config);
  const memType = getBoardMemoryType(config);
  const vddMv = getEffectiveVddSpiMv(config);
  if (psramMb > 0) parts.push(`${psramMb}MB PSRAM (${memType})`);
  parts.push(`${flashMb}MB Flash`);
  if (vddMv === 1800) parts.push('1.8V VDD_SPI');
  if (chip.hasMipiDsi) parts.push('MIPI-DSI');
  if (chip.hasMipiCsi) parts.push('MIPI-CSI');
  if (chip.hasIsp) parts.push('ISP');
  if (chip.hasPpa2dDma) parts.push('PPA 2D-DMA');
  if (chip.hasH264Codec || chip.hasJpegCodec) parts.push('H.264/JPEG');
  if (chip.hasPieSimd) parts.push(`PIE SIMD×${chip.simdLanes}`);
  if (isFullQtUnlocked(config)) parts.push('Full Qt<T>');
  if (mod && mod.epocMaxSlots > 4) {
    parts.push(`${mod.epocMaxSlots}-slot EPOC Planet`);
  } else if (chip.id === 'esp32_p4') {
    parts.push('8-slot EPOC Planet');
  }
  if (config.companionC6 && !chip.hasWifi) parts.push('C6 companion SDIO');
  return parts.join(' · ');
}

/**
 * Assembles the exact typed peer-to-peer context packet for `targetStage`
 * from every other specialist that has already published artifacts onto `board`.
 */
export function composePeerContext(
  targetStage: ConfigurableStageKey,
  board: SpecialistBlackboard
): ComposedPeerContext {
  const contract = SPECIALIST_CONTRACTS[targetStage];
  const activePeers: ComposedPeerContext['activePeers'] = [];

  for (const peer of ALL_SPECIALISTS) {
    if (peer === targetStage) continue;
    const channel = contract.interfaces[peer];
    if (!channel) continue;

    const matchingArtifacts = channel.artifactsFromPeer.filter(
      (kind) => board.lastProducerByArtifact[kind] !== undefined
    );
    const lines = matchingArtifacts
      .map((kind) => summarizeArtifactForPeer(board, kind))
      .filter(Boolean);

    if (lines.length === 0) continue;

    activePeers.push({
      from: peer,
      purpose: channel.purpose,
      artifacts: matchingArtifacts,
      summary: lines.join(' · '),
    });
  }

  const stateRev = board.projectState?.revision ?? 0;
  const promptBlockLines = [
    `SPECIALIST ROLE: ${contract.title} (${contract.id})`,
    `GOAL: ${contract.goal}`,
    `TARGET: ${buildTargetCapabilityLine(board.config)}`,
    `STATEFUL PROJECT LEDGER: revision v${stateRev} (${board.umlModel?.classes.length ?? 0} classes · ${board.widgets.length} widgets · ${board.handlers.length} handlers · ${board.atoms6nf.length} 6NF atoms) — WORK ADDITIVELY & ITERATIVELY; NEVER WIPE PRIOR WORK`,
  ];
  if (activePeers.length > 0) {
    promptBlockLines.push('PEER HANDOFFS:');
    for (const p of activePeers) {
      promptBlockLines.push(`- from ${p.from} (${p.artifacts.join(', ')}): ${p.summary}`);
    }
  } else {
    promptBlockLines.push('PEER HANDOFFS: (lead pass — bootstrapping from user idea)');
  }

  const promptBlock = promptBlockLines.join('\n').slice(0, 2200);
  const cumulativeProjectJson = board.projectState
    ? serializeProjectStateForPrompt(board.projectState, targetStage)
    : '';

  return {
    target: targetStage,
    goal: contract.goal,
    activePeers,
    promptBlock,
    cumulativeProjectJson,
    stateRevision: stateRev,
    structured: {
      role: contract.title,
      goal: contract.goal,
      stateRevision: stateRev,
      peers: activePeers.map((p) => ({
        from: p.from,
        artifacts: p.artifacts,
        summary: p.summary,
      })),
    },
  };
}
