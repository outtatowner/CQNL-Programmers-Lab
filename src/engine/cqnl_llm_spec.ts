/**
 * Canonical, stage-scoped CQNL 1.0 / 4dOS system specification passed to LLMs.
 * Pure module with zero DOM or Node-only imports so both browser (`OllamaModelConfig`,
 * `mc5d_ai_client`) and Express server (`server.ts`) share the exact same contract.
 */

import {
  buildComponentsKnowledgeBase,
  renderComponentsLlmPromptDigest,
} from './components_kb';
import {
  MEMBER_DATASET_PROMPT_BUDGET,
  THINKING_BUFFER_DIRECTIVE,
  WEB_SEARCH_INSISTENCE_DIRECTIVE,
} from './team_member_datasets';

export type CqnlAiMode =
  | 'idea'
  | 'handler'
  | 'lisp_loop'
  | '6nf'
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
  | 'spec_review'
  | 'quorum_interposer'
  | 'explain';

export type CqnlSpecMode = 'selected' | 'stage_specific' | 'none';

export const CQNL_SPEC_MODES: ReadonlyArray<{
  id: CqnlSpecMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'selected',
    label: 'Selected Spec + User Text',
    shortLabel: 'Selected + Text',
    description: 'Always attach the single stage spec you choose below alongside your custom text.',
  },
  {
    id: 'stage_specific',
    label: 'Stage Specific + User Text',
    shortLabel: 'Stage Spec + Text',
    description: 'Automatically attach the CQNL spec tailored to each active pipeline stage plus your custom text.',
  },
  {
    id: 'none',
    label: 'No Additional Spec (User Text Only)',
    shortLabel: 'User Text Only',
    description: 'Skip the CQNL system spec and send only the base JSON instruction plus your custom text.',
  },
];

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
  | 'REACT_FSM'
  | 'COMPONENTS_KB';

export const CQNL_SPEC_VERSION = 'CQNL-1.0/4dOS';
export const CQNL_CUSTOM_CONTEXT_MAX_CHARS = 12000;

export const CQNL_AI_MODE_ORDER: ReadonlyArray<CqnlAiMode> = [
  'idea',
  'handler',
  'lisp_loop',
  '6nf',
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
  'spec_review',
  'quorum_interposer',
  'explain',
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
  ux_pre_layout: {
    label: 'UX Expert · Pre Layout',
    summary: 'Pre UI & Sensors layout architecture, visual hierarchy, zones & element plan',
  },
  ui_synthesize: {
    label: 'UI & Sensors',
    summary: 'Zero-moc Qt<T> multi-page layout, base font & allowed partIds',
  },
  logic_synthesize: {
    label: 'Logic Synthesize',
    summary: 'Runnable CQNL Lisp loop & event handlers grounded in the Spec',
  },
  ux_post_tidy: {
    label: 'UX Expert · Post Tidy',
    summary: 'Post Lisp & Handlers cleanup: overlap reflow, bounds, labels & wiring audit',
  },
  data_synthesize: {
    label: 'Data Synthesize',
    summary: '6NF disk persistence atoms grounded in the Spec',
  },
  visual_verify: {
    label: 'Visual Verify',
    summary: '/dev/fb1 framebuffer bounds, bezel safe-circle, font & overlap check',
  },
  multimedia_architect: {
    label: 'Multimedia Architect (P4)',
    summary: 'ESP32-P4 MIPI-DSI/CSI, ISP, PPA 2D-DMA double-buffered /dev/fb1, H.264/JPEG & I2S audio plan',
  },
  edge_compute_architect: {
    label: 'Edge-Compute & EPOC (P4)',
    summary: 'ESP32-P4 HP0/HP1/LP0 core split, 8-slot EPOC 44:16:4 bus, PIE SIMD & C6 SDIO companion plan',
  },
  spec_review: {
    label: 'Spec Review & CQNL Rewrite',
    summary: 'Review existing Specification Document and rewrite human query into a specialist CQNL query',
  },
  quorum_interposer: {
    label: 'Quorum Interposer Gate',
    summary: 'Verify Human-AI generation quorum, invariants, pin safety, and refined capability prompt before executing any LLM step',
  },
  explain: {
    label: 'Explain in 5D Story',
    summary: 'Synthesize a step-by-step 3D walked visual story with sensor, timing, and code commentary',
  },
};

const SPEC_SECTIONS: Record<CqnlSpecSectionId, { heading: string; body: string }> = {
  CORE: {
    heading: 'CORE_SUBSTRATE',
    body: [
      `- Spec: ${CQNL_SPEC_VERSION} | Magic: QNL1 (0x314C4E51 LE) | 4dOS wire magic: 0x34644F53 | Version: 0x0100 | Zero-heap deterministic execution.`,
      `- Authorship axiom: self := student. Assistant is * (carrier): propose only; never claim self or unilaterally seal.`,
      `- Fixed-point Q16.16: UNITY=0x00010000 (65536), HALF=0x00008000 (32768), SANCTUARY/BAN3=0x00007000 (7/16=28672), PERMEABILITY=0x0000E000 (0.875), BANACH_GAMMA=0x0000F333 (~0.95), LYAP_DELTA=0x00000100 (256), HOST_MAX_REGS=16.`,
      `- Arithmetic: SMUL uses two's-complement arithmetic right-shift (oracle: mul(-1,1)===-1, NOT trunc-toward-zero). SADD/SSUB saturate to signed int32. Strict decimal parser (parseQ16Strict) admits only positive literals quantizing into [1,65535].`,
      `- 9 normative opcodes: STAS(0x00 identity pre-flight), SADD(0x01), SSUB(0x02), SMUL(0x03), LYAP(0x07 E-=0x0100), BOND(0x0A commit bond), THAL(0x0D thalamic close), HALT(0x0E terminal halt), BAN3(0x0F clamp |x|<=0x7000).`,
    ].join('\n'),
  },
  VM_LISP: {
    heading: 'VM_LISP_PRIMITIVES',
    body: [
      `- Allowed primitives ONLY: define, if, emit, +, -, *, /, <, <=, >, >=, =, and, or, not.`,
      `- Forbidden: closures/lambda captures, recursion, dynamic heap allocation, floats, or invented helpers (NEVER emit make-6nf-entity-type, make-6nf-entity-tuple, set-game-state-*, get-game-state-*, makeMove).`,
      `- Keep expressions concise, deterministic integer or Q16.16 forms ending in (emit <expr>). NEVER echo or duplicate the existing base Lisp.`,
      `- For dial/board games (e.g. tic-tac-toe): prefer QDial cell 0-8, Place button, Reset button, turn label, board label.`,
    ].join('\n'),
  },
  REACT_FSM: {
    heading: 'REACTIVE_EVENTS_FSM',
    body: [
      `- Supported event hooks: onClick | onChange | onToggle | onTick | onBoot | onDbCommit.`,
      `- Bind each handler explicitly to an existing widgetIndex/widgetId with deterministic fromState -> targetState transitions.`,
      `- Never emit duplicate (fromState, event, targetState) edges. Prefer explicit fail-closed fault/reset transitions (e.g. ACTIVE -> FAULT_SAFE or IDLE).`,
    ].join('\n'),
  },
  QT_UI: {
    heading: 'QT_STATIC_LAYOUT_ALGEBRA',
    body: [
      `- Zero-moc static Qt<T> algebra: HWA := (. HWA HWA[]) (compile-time/static tree, zero heap).`,
      `- Widgets: QLabel, QLCDNumber, QPushButton, QSlider, QDial, QProgressBar, QSwitch, QComboBox, QLineEdit, QChart.`,
      `- Containers/layouts: QVBoxLayout, QHBoxLayout, QGridLayout, QTabWidget, QStackedWidget, QGroupBox, QScrollArea, QSplitter.`,
      `- Multi-page apps: use QTabWidget with clearly named pages (e.g. Live / Controls / Data), weighted spans (layoutWeight, layoutFixedSize), and base font props (fontSize 7..28px, fontBold, fontItalic).`,
      `- Clamp all widget x, y, w, h integers strictly inside the active target display bounds.`,
    ].join('\n'),
  },
  UX_DESIGN: {
    heading: 'UX_EXPERT_DESIGN_SYSTEM',
    body: [
      `- Role: Embedded Designer/UX Expert optimizing tiny ESP32 panels (128x64 OLED, 240x240 rect/round, 320x240 TFT, 466x466 AMOLED).`,
      `- Pre UI & Sensors: establish a calm 3-zone hierarchy (header status, primary readout, action/control deck), 4px grid alignment, generous touch targets (buttons >= 28px tall on >= 240px panels), and round-bezel safe-circle inset (10%-14%).`,
      `- Group >5 controls inside QTabWidget or nested QVBoxLayout/QHBoxLayout containers instead of crowding one canvas.`,
      `- Post Lisp & Handlers tidy-up: eliminate overlapping siblings, clamp off-screen geometry, shorten verbose labels (<= 16 chars on narrow panels), ensure consistent accent hierarchy (sky=primary, emerald=ok/live, amber=warn/adjust, rose=reset/fault), and flag dead/unwired controls.`,
    ].join('\n'),
  },
  HW_PINS: {
    heading: 'ALLOWED_HARDWARE_PARTIDS',
    body: [
      `- Freenove FNK0082/FNK0083 & ESP32 Ecosystem partId allowlist (NEVER invent pins or partIds outside this set):`,
      `  Sensors (Kit): ultrasonic_hcsr04, thermistor_ntc, photoresistor_ldr, joystick, potentiometer, push_button.`,
      `  Environmental/Air: dht11, dht22, bme280, bmp280, sht31, sht40, ds18b20, sgp30, ens160, ccs811, mq2_gas, mq135_gas, soil_moisture_cap, water_level_sensor.`,
      `  Motion/Range/Input/GNSS: mpu6050, icm20948, bno055, vl53l0x, vl53l1x, pir_hcsr501, ld2410_mmwave, rotary_ec11, cap_touch_pad, hall_sensor, gps_neo6m.`,
      `  Optical/Power/Analog: bh1750, tcs34725, ina219, ina226, ads1115, hx711.`,
      `  Displays/LEDs/Touch: lcd1602_i2c, seg7_display, led_bar, rgb_led, red_led, green_led, blue_led, st7735_160, st7789_240, st7789_320, ili9341_320, st7796_480, ili9488_480, gc9a01_240, sh8601_466, ssd1306_128, ssd1306_32, sh1106_128, ssd1351_128, epd_213, epd_290, epd_420, ws2812b_strip, max7219_matrix, tm1637_seg, touch_xpt2046, touch_ft6336, touch_cst816s, touch_gt911.`,
      `  Actuators/IO: servo_sg90, dc_motor, motor_driver_l293d, active_buzzer, passive_buzzer, speaker, shift_74hc595, camera_ov2640, microsd_1gb.`,
      `  Network: wifi_client, http_client, ws_client, mqtt_client, ble_gatt, mesh_peer.`,
      `- Leave partId as "" for pure UI widgets with no physical hardware binding.`,
    ].join('\n'),
  },
  DATA_6NF: {
    heading: 'DATASTORE_6NF_INVARIANTS',
    body: [
      `- 6th Normal Form atomic disk persistence tuples: { entityType, entityId, attr, value, valueType }.`,
      `- valueType MUST be one of: "int" | "q16" | "text" | "bool".`,
      `- Exactly one atomic fact per tuple; zero null, composite, or redundant columns. Complements the HTTP module with deterministic disk save/restore.`,
    ].join('\n'),
  },
  UML_R5RS: {
    heading: 'UML_R5RS_CONTRACT',
    body: [
      `- Stereotypes: boundary | state-machine | specialist | entity | contract | actor.`,
      `- Operations carry pure integer/Lisp schemeExpr; invariants are Design-by-Contract predicates (e.g. "(>= reading 0)").`,
      `- Separate humanist user stories into: datum (observable input), factum (deterministic transition/effect), qualia (operator feel/feedback). Avoid compounded clauses. NEVER truncate tokens mid-word.`,
      `- For grid/board games (e.g. tic-tac-toe), model explicit BoardCellInput boundary controls rather than generic SensorInput.`,
      `- Include explicit safety invariants and fail-closed state transitions (e.g. onFault -> FAULT_SAFE).`,
    ].join('\n'),
  },
  QUORUM: {
    heading: 'HUMAN_AI_QUORUM_CONTRACT',
    body: [
      `- Lifecycle states: open_spec (editable draft) <-> contract_sealed (ratified Software Contract).`,
      `- Human-AI quorum seals the contract; carrier * may critique and propose refinements but never unilaterally seal.`,
      `- Set ratified=true ONLY when score >= 80 AND openQuestions is empty.`,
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
  COMPONENTS_KB: {
    heading: 'COMPONENTS_HWA_UML_SCHEME_KB',
    body: renderComponentsLlmPromptDigest(buildComponentsKnowledgeBase(), { compact: true }),
  },
};

export const CQNL_STAGE_SECTIONS: Record<CqnlAiMode, ReadonlyArray<CqnlSpecSectionId>> = {
  idea: ['CORE', 'VM_LISP', 'QT_UI', 'UX_DESIGN', 'HW_PINS', 'DATA_6NF', 'REACT_FSM', 'DUAL_FB', 'COMPONENTS_KB'],
  handler: ['CORE', 'VM_LISP', 'REACT_FSM', 'DATA_6NF'],
  lisp_loop: ['CORE', 'VM_LISP', 'REACT_FSM'],
  '6nf': ['CORE', 'DATA_6NF'],
  uml_draft: ['CORE', 'UML_R5RS', 'HW_PINS', 'DATA_6NF', 'QUORUM', 'COMPONENTS_KB'],
  uml_critique: ['CORE', 'UML_R5RS', 'QUORUM'],
  ux_pre_layout: ['CORE', 'QT_UI', 'UX_DESIGN', 'HW_PINS', 'DUAL_FB', 'COMPONENTS_KB'],
  ui_synthesize: ['CORE', 'QT_UI', 'UX_DESIGN', 'HW_PINS', 'DUAL_FB', 'COMPONENTS_KB'],
  logic_synthesize: ['CORE', 'VM_LISP', 'REACT_FSM', 'DATA_6NF'],
  ux_post_tidy: ['CORE', 'QT_UI', 'UX_DESIGN', 'REACT_FSM', 'DUAL_FB', 'COMPONENTS_KB'],
  data_synthesize: ['CORE', 'DATA_6NF'],
  visual_verify: ['CORE', 'QT_UI', 'DUAL_FB', 'COMPONENTS_KB'],
  multimedia_architect: ['CORE', 'QT_UI', 'HW_PINS', 'DUAL_FB', 'COMPONENTS_KB'],
  edge_compute_architect: ['CORE', 'VM_LISP', 'HW_PINS', 'QUORUM', 'DATA_6NF'],
  spec_review: ['CORE', 'UML_R5RS', 'QT_UI', 'VM_LISP', 'DATA_6NF', 'QUORUM', 'COMPONENTS_KB'],
  quorum_interposer: ['CORE', 'QUORUM', 'UML_R5RS', 'HW_PINS', 'DATA_6NF'],
  explain: ['CORE', 'UML_R5RS', 'QT_UI', 'VM_LISP', 'HW_PINS', 'DATA_6NF', 'REACT_FSM'],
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

export function estimateSpecTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Builds the canonical deterministic CQNL system spec scoped strictly to the requested LLM stage.
 */
export function getCqnlStageSpec(mode: CqnlAiMode): CqnlStageSpecBundle {
  const safeMode: CqnlAiMode = CQNL_STAGE_SECTIONS[mode] ? mode : 'idea';
  const sections = CQNL_STAGE_SECTIONS[safeMode];
  const meta = CQNL_STAGE_META[safeMode];
  const body = sections
    .map((id) => {
      const sec = SPEC_SECTIONS[id];
      return `[${sec.heading}]\n${sec.body}`;
    })
    .join('\n\n');
  const text = [
    `=== ${CQNL_SPEC_VERSION} SPEC (STAGE: ${safeMode}) ===`,
    body,
    `=== END ${CQNL_SPEC_VERSION} SPEC ===`,
  ].join('\n');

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

export interface ComposeSystemPromptOptions {
  /** Legacy boolean toggle (mapped to 'stage_specific' when true, 'none' when false if specMode omitted). */
  sendCqnlSpec?: boolean;
  /** 3-way CQNL System Spec mode: selected + user text, stage specific + user text, or none (user text only). */
  specMode?: CqnlSpecMode;
  /** Stage spec to attach when specMode === 'selected'. */
  selectedSpecStage?: CqnlAiMode;
  customContextBlock?: unknown;
  /** Expanded per-member CQNL/EBBE/4dOS/Qt<T>/ASM/LISP/EPOC reference dataset block. */
  memberDatasetBlock?: unknown;
  /** Insist on live web search refinement when the team member is capable. */
  insistWebSearch?: boolean;
  /** Encourage structured thinking-buffer reasoning alongside strict JSON output. */
  enableThinking?: boolean;
}

export function normalizeCqnlSpecMode(
  raw: unknown,
  legacySendCqnlSpec?: boolean
): CqnlSpecMode {
  if (raw === 'selected' || raw === 'stage_specific' || raw === 'none') {
    return raw;
  }
  if (legacySendCqnlSpec === false) return 'none';
  return 'stage_specific';
}

export function normalizeCqnlSpecStage(
  raw: unknown,
  fallback: CqnlAiMode = 'idea'
): CqnlAiMode {
  if (typeof raw === 'string' && Object.prototype.hasOwnProperty.call(CQNL_STAGE_SECTIONS, raw)) {
    return raw as CqnlAiMode;
  }
  return fallback;
}

/**
 * Composes the final system prompt sent to Ollama for any stage, preserving the
 * base JSON-only instruction while attaching the selected spec, stage-scoped spec,
 * expanded per-member domain dataset, web-research mandate, thinking guidance,
 * and the user's custom Ollama context block.
 */
export function buildCqnlStageSystemPrompt(
  mode: CqnlAiMode,
  baseSystemPrompt: string,
  opts?: ComposeSystemPromptOptions
): string {
  const parts: string[] = [baseSystemPrompt.trim()];
  const specMode = normalizeCqnlSpecMode(opts?.specMode, opts?.sendCqnlSpec);

  if (specMode === 'stage_specific') {
    parts.push(getCqnlStageSpec(mode).text);
  } else if (specMode === 'selected') {
    const targetStage = normalizeCqnlSpecStage(opts?.selectedSpecStage, mode);
    parts.push(getCqnlStageSpec(targetStage).text);
  }

  if (typeof opts?.memberDatasetBlock === 'string') {
    const cleanedMember = opts.memberDatasetBlock
      .replace(/\u0000/g, '')
      .replace(/\r\n?/g, '\n')
      .trim()
      .slice(0, MEMBER_DATASET_PROMPT_BUDGET);
    if (cleanedMember) {
      parts.push(cleanedMember);
    }
  }

  if (opts?.insistWebSearch) {
    parts.push(WEB_SEARCH_INSISTENCE_DIRECTIVE);
  }

  if (opts?.enableThinking !== false) {
    parts.push(THINKING_BUFFER_DIRECTIVE);
  }

  const custom = sanitizeCustomContextBlock(opts?.customContextBlock);
  if (custom) {
    parts.push(`=== USER CUSTOM CONTEXT ===\n${custom}\n=== END USER CUSTOM CONTEXT ===`);
  }
  return parts.filter(Boolean).join('\n\n');
}
