/**
 * Canonical, stage-scoped CQNL 1.0 / 4dOS system specification passed to LLMs.
 * Pure module with zero DOM or Node-only imports so both browser (`OllamaModelConfig`,
 * `mc5d_ai_client`) and Express server (`server.ts`) share the exact same contract.
 */

export type CqnlAiMode =
  | 'idea'
  | 'handler'
  | 'lisp_loop'
  | '6nf'
  | 'uml_draft'
  | 'uml_critique'
  | 'ux_plan'
  | 'ui_synthesize'
  | 'logic_synthesize'
  | 'ux_polish'
  | 'data_synthesize'
  | 'visual_verify';

export type CqnlSpecSectionId =
  | 'CORE'
  | 'VM_LISP'
  | 'QT_UI'
  | 'UX_DESIGN'
  | 'HW_PINS'
  | 'DATA_6NF'
  | 'UML_R5RS'
  | 'QUORUM'
  | 'DUAL_FB'
  | 'REACT_FSM';

export type CqnlSpecMode = 'stage' | 'selected' | 'none';

export const CQNL_SPEC_VERSION = 'CQNL-1.0/4dOS';
export const CQNL_CUSTOM_CONTEXT_MAX_CHARS = 4000;

export const CQNL_SPEC_SECTION_ORDER: ReadonlyArray<CqnlSpecSectionId> = [
  'CORE',
  'UX_DESIGN',
  'QT_UI',
  'HW_PINS',
  'VM_LISP',
  'REACT_FSM',
  'DATA_6NF',
  'UML_R5RS',
  'QUORUM',
  'DUAL_FB',
];

export const CQNL_SPEC_SECTION_META: Record<CqnlSpecSectionId, { label: string; hint: string }> = {
  CORE: { label: 'Core Substrate', hint: 'Q16.16, opcodes, authorship & JSON rules' },
  UX_DESIGN: { label: 'UX Design', hint: 'Hierarchy, tabs, typography & tap ergonomics' },
  QT_UI: { label: 'Qt<T> Layout', hint: 'Zero-moc widgets, containers & base font' },
  HW_PINS: { label: 'HW PartIds', hint: 'Allowed FNK0082/FNK0083 & net partIds' },
  VM_LISP: { label: 'VM Lisp', hint: 'Deterministic Lisp primitives & loops' },
  REACT_FSM: { label: 'Reactive FSM', hint: 'Event hooks & unique state transitions' },
  DATA_6NF: { label: '6NF Store', hint: 'Atomic disk persistence tuples' },
  UML_R5RS: { label: 'UML / R5RS', hint: 'Contracts, invariants & stories' },
  QUORUM: { label: 'Quorum Seal', hint: 'open_spec <-> contract_sealed rules' },
  DUAL_FB: { label: 'Dual FB', hint: '/dev/fb0 + /dev/fb1 bezel & bounds' },
};

export const DEFAULT_SELECTED_SPEC_SECTIONS: ReadonlyArray<CqnlSpecSectionId> = [
  'CORE',
  'UX_DESIGN',
  'QT_UI',
  'VM_LISP',
];

export const CQNL_AI_MODE_ORDER: ReadonlyArray<CqnlAiMode> = [
  'idea',
  'handler',
  'lisp_loop',
  '6nf',
  'uml_draft',
  'uml_critique',
  'ux_plan',
  'ui_synthesize',
  'logic_synthesize',
  'ux_polish',
  'data_synthesize',
  'visual_verify',
];

export const CQNL_STAGE_META: Record<CqnlAiMode, { label: string; summary: string }> = {
  idea: {
    label: 'Idea Brainstorm',
    summary: 'Full app concept, Qt<T> widgets, handlers, Lisp loop & 6NF schema',
  },
  handler: {
    label: 'Single Handler',
    summary: 'Reactive event handler linked to a Qt<T> widget & FSM state edge',
  },
  lisp_loop: {
    label: 'Lisp Logic Loop',
    summary: 'Deterministic integer/Q16.16 control loop with VM primitives only',
  },
  '6nf': {
    label: '6NF Tuples',
    summary: 'Atomic 6th Normal Form persistence records for disk storage',
  },
  uml_draft: {
    label: 'UML Spec Draft',
    summary: 'Executable UML 2.x model, R5RS expressions & humanist user stories',
  },
  uml_critique: {
    label: 'Spec Critique',
    summary: 'Datum/Factum/Qualia audit, invariants & Human-AI quorum readiness',
  },
  ux_plan: {
    label: 'Designer / UX Plan',
    summary: 'Pre-UI layout architecture, pages/tabs, typography & element plan',
  },
  ui_synthesize: {
    label: 'UI & Sensors',
    summary: 'Zero-moc Qt<T> multi-page layout, base font & allowed partIds',
  },
  logic_synthesize: {
    label: 'Logic Synthesize',
    summary: 'Runnable CQNL Lisp loop & event handlers grounded in the Spec',
  },
  ux_polish: {
    label: 'Designer / UX Tidy',
    summary: 'Post-logic tidy-up for alignment, font scale, labels & unwired controls',
  },
  data_synthesize: {
    label: 'Data Synthesize',
    summary: '6NF disk persistence atoms grounded in the Spec',
  },
  visual_verify: {
    label: 'Visual Verify',
    summary: '/dev/fb1 framebuffer bounds, bezel safe-circle, font & overlap check',
  },
};

const SPEC_SECTIONS: Record<CqnlSpecSectionId, { heading: string; body: string }> = {
  CORE: {
    heading: 'CORE_SUBSTRATE',
    body: [
      `- Spec: ${CQNL_SPEC_VERSION} | Magic: QNL1 (0x314C4E51 LE) | 4dOS Wire Magic: 0x34644F53 | Version: 0x0100 | Zero-heap deterministic execution.`,
      `- Authorship axiom: self := student. Assistant is * (carrier): propose only; never claim self or unilaterally seal.`,
      `- Fixed-point Q16.16: UNITY=0x00010000 (65536), HALF=0x00008000 (32768), SANCTUARY/BAN3=0x00007000 (7/16=28672), PERMEABILITY=0x0000E000 (0.875), BANACH_GAMMA=0x0000F333 (~0.95), LYAP_DELTA=0x00000100 (256), HOST_MAX_REGS=16.`,
      `- Arithmetic: SMUL uses two's-complement arithmetic right-shift (oracle: mul(-1,1)===-1, NOT trunc-toward-zero). SADD/SSUB saturate to signed int32. Strict decimal parser (parseQ16Strict) admits only positive literals quantizing into [1,65535].`,
      `- 9 normative opcodes: STAS(0x00 identity pre-flight), SADD(0x01), SSUB(0x02), SMUL(0x03), LYAP(0x07 E-=0x0100), BOND(0x0A commit bond), THAL(0x0D thalamic close), HALT(0x0E terminal halt), BAN3(0x0F clamp |x|<=0x7000).`,
      `- Output discipline: emit COMPLETE, valid JSON with whole words and balanced quotes. NEVER truncate tokens mid-word, mid-identifier, or mid-quote.`,
      `- Recursive passes: when step > 1 or priorOutput/openQuestions are supplied, refine and resolve prior gaps explicitly instead of repeating pass 1 verbatim.`,
    ].join('\n'),
  },
  VM_LISP: {
    heading: 'VM_LISP_PRIMITIVES',
    body: [
      `- Allowed primitives ONLY: define, if, emit, +, -, *, /, <, <=, >, >=, =, and, or, not.`,
      `- Forbidden: closures/lambda captures, recursion, dynamic heap allocation, floats, or invented helpers (NEVER emit make-6nf-entity-type, make-6nf-entity-tuple, set-game-state-*, get-game-state-*, makeMove).`,
      `- Keep expressions concise, deterministic integer or Q16.16 forms ending in (emit <expr>).`,
      `- Return ONLY the incremental new lispLoop body; NEVER echo or duplicate the existing base Lisp source or provenance comments.`,
      `- For turn/board games (e.g. tic-tac-toe): model real game state (cellIndex 0-8, turn, moves, board) with QDial cell 0-8, Place button, Reset button, turn label, board label—NOT generic SensorInput or rgb_led.`,
    ].join('\n'),
  },
  REACT_FSM: {
    heading: 'REACTIVE_EVENTS_FSM',
    body: [
      `- Supported event hooks: onClick | onChange | onToggle | onTick | onBoot | onDbCommit.`,
      `- Bind each handler explicitly to an existing widgetIndex/widgetId with deterministic fromState -> targetState transitions.`,
      `- Never emit duplicate (fromState, event, targetState) edges or garbage state names truncated from English clauses.`,
      `- Prefer explicit fail-closed fault/reset transitions (e.g. ACTIVE -> FAULT_SAFE or IDLE).`,
    ].join('\n'),
  },
  QT_UI: {
    heading: 'QT_STATIC_LAYOUT_ALGEBRA',
    body: [
      `- Zero-moc static Qt<T> algebra: HWA := (. HWA HWA[]) (compile-time/static tree, zero heap).`,
      `- Widgets: QLabel, QLCDNumber, QPushButton, QSlider, QDial, QProgressBar, QSwitch, QComboBox, QLineEdit, QChart.`,
      `- Containers/layouts: QVBoxLayout, QHBoxLayout, QGridLayout, QTabWidget, QStackedWidget, QGroupBox, QScrollArea, QSplitter.`,
      `- Multi-page apps: use QTabWidget with clearly named pages (e.g. Live / Controls / Data), weighted spans (layoutWeight, layoutFixedSize), and base font props (fontSize 7..28px, fontBold, fontItalic).`,
      `- Always return a real non-empty appName (never "Untitled ()") and at least 2 domain-specific widgets; clamp all x, y, w, h integers strictly inside active target display bounds.`,
    ].join('\n'),
  },
  UX_DESIGN: {
    heading: 'EMBEDDED_UX_DESIGN_SYSTEM',
    body: [
      `- Hierarchy first: one primary metric/status focus per screen, concise action verbs on buttons (1–2 words), zero redundant chrome or duplicate labels.`,
      `- Navigation: use single_screen for compact OLED (<=128px wide), round_dial with 6%-14% bezel safe-circle inset for round displays, and tabbed_pages (QTabWidget, max 4 short tabs) or split_dashboard when >4 elements need breathing room.`,
      `- Typography scale: keep base fonts strictly 7..28px (headings bold 11–14px, primary metrics bold 14–22px, body 9–11px, subtle hints italic 8–10px).`,
      `- Ergonomics: maintain consistent outer margins (6–16px), vertical gaps (4–10px), zero overlapping sibling rects, and comfortable tap target heights (>=28px on TFT when space allows).`,
      `- Working UI+UX alignment: during post-logic tidy-up, verify every interactive control aligns with an attached handler, flag unwired controls cleanly, preserve valid partIds, and never break bounds or introduce mid-word label truncation.`,
    ].join('\n'),
  },
  HW_PINS: {
    heading: 'ALLOWED_HARDWARE_PARTIDS',
    body: [
      `- Freenove FNK0082/FNK0083 & Studio partId allowlist (NEVER invent pins or partIds outside this set):`,
      `  Sensors: ultrasonic_hcsr04, thermistor_ntc, photoresistor_ldr, joystick, potentiometer, push_button.`,
      `  Displays/LEDs: lcd1602_i2c, seg7_display, led_bar, rgb_led, red_led, green_led, blue_led, st7789_240, ili9341_320, ssd1306_128, gc9a01_240, sh8601_466.`,
      `  Actuators/IO: servo_sg90, dc_motor, motor_driver_l293d, active_buzzer, passive_buzzer, speaker, shift_74hc595, camera_ov2640, microsd_1gb.`,
      `  Network: wifi_client, http_client, ws_client, mqtt_client, ble_gatt, mesh_peer.`,
      `- Leave partId as "" for pure UI widgets (e.g. board game cells, score labels, buttons) with no physical hardware binding.`,
    ].join('\n'),
  },
  DATA_6NF: {
    heading: 'DATASTORE_6NF_INVARIANTS',
    body: [
      `- 6th Normal Form atomic disk persistence tuples: { entityType, entityId, attr, value, valueType }.`,
      `- valueType MUST be one of: "int" | "q16" | "text" | "bool".`,
      `- Exactly one atomic fact per tuple; zero null, composite, truncated, or redundant columns. Complements the HTTP module with deterministic disk save/restore.`,
    ].join('\n'),
  },
  UML_R5RS: {
    heading: 'UML_R5RS_CONTRACT',
    body: [
      `- Stereotypes: boundary | state-machine | specialist | entity | contract | actor.`,
      `- Operations carry pure integer/Lisp schemeExpr; invariants are Design-by-Contract predicates (e.g. "(>= reading 0)").`,
      `- Separate humanist user stories into concise, complete phrases: datum (observable input), factum (deterministic transition/effect), qualia (operator feel/feedback). Never embed the full prompt as a broken quote or cut words.`,
      `- For turn/board games, define game entities/states (e.g. BoardCellInput, PLAYER_X, PLAYER_O, GAME_OVER) rather than SensorInput or rgb_led.`,
      `- Include explicit safety invariants and unique fail-closed state transitions (e.g. onFault -> FAULT_SAFE once, never duplicated).`,
    ].join('\n'),
  },
  QUORUM: {
    heading: 'HUMAN_AI_QUORUM_CONTRACT',
    body: [
      `- Lifecycle states: open_spec (editable draft) <-> contract_sealed (ratified Software Contract).`,
      `- Human-AI quorum seals the contract; carrier * may critique and propose refinements but never unilaterally seal.`,
      `- Set ratified=true ONLY when score >= 80 AND openQuestions is empty. Remove resolved openQuestions rather than repeating them.`,
    ].join('\n'),
  },
  DUAL_FB: {
    heading: 'DUAL_FRAMEBUFFER_TARGET',
    body: [
      `- Dual framebuffer contract: /dev/fb0 = kernel heartbeat/telemetry ring; /dev/fb1 = embedded Qt<T> app surface (RGB565 or 1bpp).`,
      `- For round displays (gc9a01_240, sh8601_466), keep widgets inside the safe-circle inset (6%-14% margin from bezel).`,
      `- Prevent overlap, edge clipping, truncated labels, and undersized touch targets; keep base font legible (7..28px).`,
    ].join('\n'),
  },
};

export const CQNL_STAGE_SECTIONS: Record<CqnlAiMode, ReadonlyArray<CqnlSpecSectionId>> = {
  idea: ['CORE', 'VM_LISP', 'QT_UI', 'UX_DESIGN', 'HW_PINS', 'DATA_6NF', 'REACT_FSM', 'DUAL_FB'],
  handler: ['CORE', 'VM_LISP', 'REACT_FSM', 'DATA_6NF'],
  lisp_loop: ['CORE', 'VM_LISP', 'REACT_FSM'],
  '6nf': ['CORE', 'DATA_6NF'],
  uml_draft: ['CORE', 'UML_R5RS', 'HW_PINS', 'DATA_6NF', 'QUORUM'],
  uml_critique: ['CORE', 'UML_R5RS', 'QUORUM'],
  ux_plan: ['CORE', 'UX_DESIGN', 'QT_UI', 'HW_PINS', 'DUAL_FB'],
  ui_synthesize: ['CORE', 'QT_UI', 'UX_DESIGN', 'HW_PINS', 'DUAL_FB'],
  logic_synthesize: ['CORE', 'VM_LISP', 'REACT_FSM', 'DATA_6NF'],
  ux_polish: ['CORE', 'UX_DESIGN', 'QT_UI', 'REACT_FSM', 'DUAL_FB'],
  data_synthesize: ['CORE', 'DATA_6NF'],
  visual_verify: ['CORE', 'QT_UI', 'UX_DESIGN', 'DUAL_FB'],
};

export interface CqnlStageSpecBundle {
  mode: CqnlAiMode;
  version: string;
  title: string;
  sections: ReadonlyArray<CqnlSpecSectionId>;
  text: string;
  chars: number;
  approxTokens: number;
}

/**
 * Normalizes and bounds a user-supplied custom LLM context block.
 * Safe for both client storage and server prompt injection.
 */
export function sanitizeCustomContextBlock(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > CQNL_CUSTOM_CONTEXT_MAX_CHARS
    ? cleaned.slice(0, CQNL_CUSTOM_CONTEXT_MAX_CHARS)
    : cleaned;
}

/**
 * Normalizes a user-chosen list of CQNL spec section IDs in canonical order.
 */
export function sanitizeSelectedSpecSections(raw: unknown): CqnlSpecSectionId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SELECTED_SPEC_SECTIONS];
  const allowed = new Set<string>(CQNL_SPEC_SECTION_ORDER);
  const picked = new Set<CqnlSpecSectionId>();
  for (const item of raw) {
    if (typeof item === 'string' && allowed.has(item)) {
      picked.add(item as CqnlSpecSectionId);
    }
  }
  return CQNL_SPEC_SECTION_ORDER.filter((id) => picked.has(id));
}

/**
 * Resolves the active 3-mode CQNL spec setting with backward compatibility for
 * legacy `sendCqnlSpec: boolean` payloads/configs.
 */
export function resolveCqnlSpecMode(
  rawMode: unknown,
  legacySendCqnlSpec?: unknown
): CqnlSpecMode {
  if (rawMode === 'stage' || rawMode === 'selected' || rawMode === 'none') {
    return rawMode;
  }
  if (legacySendCqnlSpec === false) return 'none';
  return 'stage';
}

export function estimateSpecTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

function buildSpecTextFromSections(
  sections: ReadonlyArray<CqnlSpecSectionId>,
  headerSuffix: string
): string {
  if (sections.length === 0) return '';
  const body = sections
    .map((id) => {
      const sec = SPEC_SECTIONS[id];
      return `[${sec.heading}]\n${sec.body}`;
    })
    .join('\n\n');
  return [
    `=== ${CQNL_SPEC_VERSION} SPEC (${headerSuffix}) ===`,
    body,
    `=== END ${CQNL_SPEC_VERSION} SPEC ===`,
  ].join('\n');
}

/**
 * Builds the canonical deterministic CQNL system spec scoped strictly to the requested LLM stage.
 */
export function getCqnlStageSpec(mode: CqnlAiMode): CqnlStageSpecBundle {
  const safeMode: CqnlAiMode = CQNL_STAGE_SECTIONS[mode] ? mode : 'idea';
  const sections = CQNL_STAGE_SECTIONS[safeMode];
  const meta = CQNL_STAGE_META[safeMode];
  const text = buildSpecTextFromSections(sections, `STAGE: ${safeMode}`);

  return {
    mode: safeMode,
    version: CQNL_SPEC_VERSION,
    title: meta.label,
    sections,
    text,
    chars: text.length,
    approxTokens: estimateSpecTokens(text),
  };
}

/**
 * Builds a deterministic CQNL spec bundle from an explicit user-selected section list.
 */
export function getCqnlCustomSectionSpec(
  sections: ReadonlyArray<CqnlSpecSectionId>,
  mode: CqnlAiMode = 'idea'
): CqnlStageSpecBundle {
  const cleanSections = sanitizeSelectedSpecSections(sections);
  const text = buildSpecTextFromSections(
    cleanSections,
    cleanSections.length > 0 ? `SELECTED: ${cleanSections.join(', ')}` : 'SELECTED: NONE'
  );
  return {
    mode,
    version: CQNL_SPEC_VERSION,
    title: 'Selected Spec Modules',
    sections: cleanSections,
    text,
    chars: text.length,
    approxTokens: estimateSpecTokens(text),
  };
}

export interface ComposeSystemPromptOptions {
  cqnlSpecMode?: CqnlSpecMode;
  selectedSpecSections?: ReadonlyArray<CqnlSpecSectionId>;
  /** Legacy boolean fallback; `false` maps to `cqnlSpecMode: 'none'`. */
  sendCqnlSpec?: boolean;
  customContextBlock?: unknown;
}

/**
 * Composes the final system prompt sent to Ollama for any stage:
 *   - 'stage'    : Stage-specific CQNL spec + user custom context block
 *   - 'selected' : User-selected CQNL spec sections + user custom context block
 *   - 'none'     : Base JSON instruction only (no additional spec and no user text)
 */
export function buildCqnlStageSystemPrompt(
  mode: CqnlAiMode,
  baseSystemPrompt: string,
  opts?: ComposeSystemPromptOptions
): string {
  const parts: string[] = [baseSystemPrompt.trim()];
  const specMode = resolveCqnlSpecMode(opts?.cqnlSpecMode, opts?.sendCqnlSpec);

  if (specMode === 'none') {
    return parts.filter(Boolean).join('\n\n');
  }

  if (specMode === 'selected') {
    const customSpec = getCqnlCustomSectionSpec(opts?.selectedSpecSections, mode);
    if (customSpec.text) parts.push(customSpec.text);
  } else {
    parts.push(getCqnlStageSpec(mode).text);
  }

  const custom = sanitizeCustomContextBlock(opts?.customContextBlock);
  if (custom) {
    parts.push(`=== USER CUSTOM CONTEXT ===\n${custom}\n=== END USER CUSTOM CONTEXT ===`);
  }
  return parts.filter(Boolean).join('\n\n');
}
