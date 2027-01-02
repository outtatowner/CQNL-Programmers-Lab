/**
 * Deep Per-Member Reference Datasets for CQNL / EBBE / 4dOS / Qt<T> / ASM / LISP / EPOC.
 *
 * Each individual team member slot (`PipelineStepSlot`) can select any subset of
 * these 7 canonical domain packs, attach a generous per-member custom dataset
 * (up to 8,000 chars), toggle live Web Search insistence, and enable Thinking
 * Buffer capture for post-run team tuning.
 */

export type TeamKnowledgeDomainId =
  | 'cqnl'
  | 'ebbe'
  | '4dos'
  | 'qt_t'
  | 'asm'
  | 'lisp'
  | 'epoc';

export interface TeamKnowledgeDomainPack {
  id: TeamKnowledgeDomainId;
  shortLabel: string;
  title: string;
  summary: string;
  referenceText: string;
}

export const TEAM_KNOWLEDGE_DOMAIN_IDS: ReadonlyArray<TeamKnowledgeDomainId> = [
  'cqnl',
  'ebbe',
  '4dos',
  'qt_t',
  'asm',
  'lisp',
  'epoc',
];

export const STEP_CUSTOM_DATASET_MAX_CHARS = 8000;
export const MEMBER_DATASET_PROMPT_BUDGET = 14000;

export const TEAM_KNOWLEDGE_DOMAINS: ReadonlyArray<TeamKnowledgeDomainPack> = [
  {
    id: 'cqnl',
    shortLabel: 'CQNL',
    title: 'CQNL Core Semantics, Wire Protocol & 6NF Store',
    summary: 'Origin (), Q16.16 fixed-point, CRC32 sealing, Humanist Datum/Factum/Qualia, and irreducible 6NF tuples.',
    referenceText: [
      '=== DOMAIN PACK: CQNL (Closed Quantum-Normal Language) ===',
      '- Axiom: self := student. The AI specialist is * (carrier) and proposes only; the human student seals contracts. Never claim self.',
      '- Bedrock Origin (): every program, FSM, and 5D flow anchors at () and degrades fail-closed toward a safe resting state on fault.',
      '- Determinism Law: zero floating-point drift, zero nondeterministic RNG in control logic. All continuous ratios and sensor scales use signed 32-bit Q16.16 fixed-point (1.0 = 65536, 0.5 = 32768, 0.01 = 655).',
      '- Wire Frame & Integrity: Magic 0x43514E4C ("CQNL"), little-endian framed header + payload + IEEE CRC32 seal. Sealed SpecificationDocuments carry immutable crc32; any edit reopens to open_spec and increments version.',
      '- Humanist UML Decomposition (Datum / Factum / Qualia):',
      '  * Datum  = raw sensor / physical / external input observations (e.g., ADC counts, button press, I2C reading).',
      '  * Factum = deterministic state, guards, Corriveau invariants, and physical/logical laws (e.g., (>= temp_q16 0), fail-closed cutoff).',
      '  * Qualia = experiential feedback felt by the operator (visual clarity, haptic/buzzer cadence, legible turn status).',
      '  * Never collapse Datum + Factum into one tangled sentence; split cleanly.',
      '- Irreducible 6NF Datastore: every persisted fact is ONE atomic tuple { entityType, entityId, attr, value, valueType } where valueType is strictly one of int | q16 | text | bool.',
      '- Virgin Boot State Law: every app with persistence MUST specify explicit virgin boot defaults (e.g., entityType="boot_state", entityId="virgin", attr="setup_location", value="nvs:/cqnl/virgin_boot") so cold flash boots cleanly without uninitialized memory.',
    ].join('\n'),
  },
  {
    id: 'ebbe',
    shortLabel: 'EBBE',
    title: 'EBBE 44:16:4 Bus, Workspace Isolation & Quorum',
    summary: '44:16:4 specialist bus framing, strict isolated workspaces, handoff blackboard, and dual Human-AI quorum.',
    referenceText: [
      '=== DOMAIN PACK: EBBE (Embedded Blackboard & Bus Engine) ===',
      '- 44:16:4 Bus Framing (64-bit deterministic word):',
      '  * Bits [63:20] (44 bits): Typed payload / fixed-point datum / packed quadbit coordinate / compact symbol handle.',
      '  * Bits [19:4]  (16 bits): Channel ID, specialist source/dest tag, sequence nonce, and artifact kind mask.',
      '  * Bits [3:0]   (4 bits):  Routing class, priority, fail-closed fault flag, and quorum vote bit.',
      '- Strict Specialist Workspace Isolation:',
      '  * Each specialist owns an isolated scratch arena and NEVER mutates another specialist workspace directly.',
      '  * Cross-specialist coordination occurs ONLY via immutable typed handoff artifacts on the blackboard (uml_model, spec_digest, critique_notes, ux_plan, widgets, lisp_loop, handlers, ux_tidy, atoms_6nf, fb_frame, visual_report, media_pipeline, edge_compute_plan).',
      '- Dual Human-AI Quorum:',
      '  * Ratification requires BOTH aiApproved (score >= 80, zero openQuestions, Corriveau invariants intact) AND explicit humanApproved signature.',
      '  * If a safety invariant fails, emit a fail-closed state transition (e.g. ACTIVE -> FAULT_SAFE with actuator output = 0) instead of silently ignoring invalid input.',
      '- Peer Handoff Discipline: always read upstream peerHandoffBlock and specDigest first so downstream UI, Logic, and 6NF remain strictly synchronized with ratified names, IDs, and bounds.',
    ].join('\n'),
  },
  {
    id: '4dos',
    shortLabel: '4dOS',
    title: '4dOS Quadbit Folding, HWA Cons Chain & Dual /dev/fb',
    summary: '5D→1D quadbit Hilbert/Morton folding, HWA := (. HWA HWA[]), /dev/fb0 vs /dev/fb1, and bezel geometries.',
    referenceText: [
      '=== DOMAIN PACK: 4dOS (4D/5D Spatial Embedded OS) ===',
      '- HWA Recursive Cons Law: HWA := (. HWA HWA[]) — every hardware abstraction node, widget tree, and sub-space folds recursively into an immutable cons spine without dynamic heap fragmentation.',
      '- 5D -> 1D Quadbit Folding: Studio 5D layers (Origin (), UI/Qt<T>, Logic/Lisp+ASM, Data/6NF, Hardware/EPOC) fold deterministically into a 1D quadbit address stream so visual topology, memory layout, and bytecode stay isomorphic.',
      '- Dual Framebuffer Architecture:',
      '  * /dev/fb0 = Diagnostic / kernel / serial telemetry plane (boot banner, bus counters, fault traces).',
      '  * /dev/fb1 = Primary interactive Qt<T> application surface (rasterized and mirrored over HTTP /api/devfb for visual verification).',
      '- Display & Bezel Geometry Rules:',
      '  * Round bezels (e.g. GC9A01 240x240): keep all interactive hitboxes strictly inside the inscribed safe circle chord (margin >= 18px near top/bottom rows) so corners are never clipped.',
      '  * Rectangular SPI TFTs (240x240, 320x240 ILI9341, 480x320): snap to 4px grid, >= 8px safe outer margin, zero overlapping hitboxes.',
      '  * ESP32-P4 MIPI-DSI panels (800x480, 1024x600, 1280x800, 1920x1080): use double-buffered PSRAM /dev/fb1 with PPA 2D-DMA blitting for tear-free updates.',
      '- Real-Time Tick Budget: non-blocking cooperative tick loop; never call busy-wait delays inside UI or event handlers.',
    ].join('\n'),
  },
  {
    id: 'qt_t',
    shortLabel: 'Qt<T>',
    title: 'Qt<T> Closed Typemap & Zero-MOC C++17 Widget Spine',
    summary: 'Closed CqnlPrimitiveT (nil|bool|int|q16|text|event|ratio|enum), full widget catalog, and touch ergonomics.',
    referenceText: [
      '=== DOMAIN PACK: Qt<T> (Zero-MOC Embedded Qt Spine) ===',
      '- CLOSED CqnlPrimitiveT LAW (INVARIANT — NEVER VIOLATE):',
      '  * Every widget value and signal MUST map strictly to one of the 8 closed primitives:',
      '    nil | bool | int | q16 | text | event | ratio | enum',
      '  * NEVER invent custom types outside CqnlPrimitiveT (no float, double, QVariantMap, arbitrary JS objects).',
      '- Compilation Spine: Qt<T> -> 6NF atomic state -> Quadbit table -> mocless C++17 structs -> /dev/fb1 rasterizer.',
      '- Supported Input & Display Widgets (QtElementClass):',
      '  * Readouts/Display: QLabel (text), QLCDNumber (int|q16), QProgressBar (ratio), QLedIndicator (bool), QChartView (q16), QListWidget (enum|text), QTableWidget (text).',
      '  * Buttons/Selection: QPushButton (event), QToolButton (event), QCommandLinkButton (event), QCheckBox (bool), QSwitch (bool), QRadioButton (enum), QComboBox (enum).',
      '  * Continuous/Numeric Inputs: QSlider (int|ratio), QDial (int|ratio), QSpinBox (int), QDoubleSpinBox (q16), QLineEdit (text).',
      '  * Containers/Layouts: QFrame (nil), QGroupBox (nil), QTabWidget (enum) for multi-page consoles.',
      '- Native Hardware partId Catalog (examples): potentiometer, push_button, rotary_encoder, thermistor_ntc, dht22, bme280, sht31, ds18b20, sgp30, photoresistor_ldr, ultrasonic_hcsr04, mpu6050, pir_hc_sr501, rgb_led, neopixel_strip, active_buzzer, relay_module, servo_sg90, dc_motor_pwm, seg7_display, ssd1306_oled, st7789_240, gc9a01_round, ili9341_320.',
      '- Touch & Visual Ergonomics: minimum interactive button height >= 28px (32px+ on touch TFT), crisp 1-2 word labels, semantic accents (sky/emerald/violet/amber/rose/slate), zero overlap, zero clipping, every interactive control wired to a handler.',
    ].join('\n'),
  },
  {
    id: 'asm',
    shortLabel: 'ASM',
    title: 'CQNL Register Machine ASM ISA & Hardware Execution',
    summary: 'Deterministic 16-register Q16.16 ISA, 9 normative opcodes, saturation math, zero-heap WCET bounds.',
    referenceText: [
      '=== DOMAIN PACK: ASM (CQNL Deterministic Register Machine & Target ISAs) ===',
      '- Register File: R0..R15 (signed 32-bit integer / Q16.16 fixed-point words), R0 = accumulator/return, R14 = frame link, R15 = program counter, FLAGS = { Z, N, C, OVF }.',
      '- 9 Normative Opcodes:',
      '  1. NOP                  — deterministic 1-cycle alignment / pipeline bubble',
      '  2. LOAD  Rd, [addr/#k]  — load immediate 32-bit constant or 6NF slot register',
      '  3. STORE Rs, [addr]     — commit atomic word to bounded 6NF state slot',
      '  4. ADD   Rd, Ra, Rb     — saturating signed 32-bit addition',
      '  5. SUB   Rd, Ra, Rb     — saturating signed 32-bit subtraction',
      '  6. MUL   Rd, Ra, Rb     — 64-bit intermediate signed multiply (pair with ASR #16 for Q16.16)',
      '  7. ASR   Rd, Ra, #imm   — arithmetic right shift (Q16.16 rescaling & sign-preserving division by 2^n)',
      '  8. CMP/JMP/JZ/JNZ       — bounded forward/FSM branch; never emit unbounded back-edge loops',
      '  9. EMIT  Rs / HALT      — publish typed 44:16:4 bus event and yield tick cleanly',
      '- Q16.16 Arithmetic Idiom: product_q16 = (a_q16 * b_q16) >> 16 using 64-bit intermediate so 16.16 * 16.16 never overflows 32-bit prematurely.',
      '- Zero-Heap & WCET Law: NO malloc/free, NO recursion stack growth, NO divide-by-zero (guard divisor != 0 before division/mod).',
      '- Target Silicon Notes: ESP32-S3 = dual Xtensa LX7 240 MHz + vector DSP instructions; ESP32-P4 = dual RISC-V HP 400 MHz (RV32IMAFC + PIE SIMD) + LP RISC-V core 40 MHz.',
    ].join('\n'),
  },
  {
    id: 'lisp',
    shortLabel: 'LISP',
    title: 'CQNL Pure-Integer Lisp & Reactive FSM Handlers',
    summary: 'Exact runnable S-expression subset, Q16.16 idioms, reactive event hooks, and forbidden patterns.',
    referenceText: [
      '=== DOMAIN PACK: LISP (Runnable CQNL S-Expression Dialect) ===',
      '- Exact Runnable Forms:',
      '  * Bindings:    (define sym expr), (let ((a 1) (b 2)) body)',
      '  * Sequencing:  (begin expr1 expr2 ...)',
      '  * Branching:   (if cond then-expr else-expr)',
      '  * Arithmetic:  (+ a b), (- a b), (* a b), (/ a b), (mod a b), (min a b), (max a b), (abs x), (clamp x lo hi)',
      '  * Comparison:  (= a b), (< a b), (<= a b), (> a b), (>= a b), (and a b), (or a b), (not a)',
      '  * Bus Output:  (emit expr) — emits integer/Q16.16 signal to the active 44:16:4 bus & bound widget/actuator',
      '- Reactive Handler Lifecycle Events:',
      '  * onClick (buttons), onChange (sliders/dials/sensors/spinboxes), onToggle (checkbox/switch), onTick (periodic FSM step), onBoot (virgin/warm init), onDbCommit (6NF write hook).',
      '- Worked Idiom (Hysteresis Thermostat in Q16.16 / scaled ints):',
      '  (define temp_c 24)',
      '  (define target_c 22)',
      '  (define hyst 1)',
      '  (if (> temp_c (+ target_c hyst)) (emit 1) (if (< temp_c (- target_c hyst)) (emit 0) (emit 0)))',
      '- Worked Idiom (3x3 Grid Cell Action):',
      '  Each cell button emits its 1-based cell index (emit 1)..(emit 9), while Reset emits (emit 0) and transitions state back to IDLE/X_TURN.',
      '- STRICTLY FORBIDDEN in CQNL Lisp: floating-point decimals (use scaled integers or Q16.16), infinite recursion, eval, set! on undeclared globals, sleep/delay, or raw JS/C syntax inside rawExpr.',
    ].join('\n'),
  },
  {
    id: 'epoc',
    shortLabel: 'EPOC',
    title: 'EPOC Multi-Core Planet & ESP32-S3 / N16R8 / N32R16V / P4 Hardware',
    summary: '4-slot classic, S3 N16R8 6-slot, S3 N32R16V 8-slot 1.8V OPI, and ESP32-P4 8-slot HP0/HP1/LP0 Hex PSRAM.',
    referenceText: [
      '=== DOMAIN PACK: EPOC (Embedded Planet of Cores & Board Profiles) ===',
      '- EPOC Architecture: each specialist runs in a bounded core/memory slot wired onto the 44:16:4 bus with deterministic scheduling and isolated PSRAM/SRAM arenas.',
      '- Hardware Board Tiers & Pin/Memory Laws:',
      '  1. Classic ESP32 / ESP32-S3 (4-8 MB Flash):',
      '     * EPOC preset: quad_planet (4 slots, bind4), dual-core 240 MHz, ~512 KB SRAM.',
      '  2. ESP32-S3 N16R8 (16 MB QIO Flash, 8 MB Octal PSRAM, memory_type = qio_opi):',
      '     * EPOC preset: s3_n16r8_planet (6 slots, bind6). Supports richer Qt<T> framebuffers, 6NF ring logs, and SPI TFT DMA.',
      '     * Reserved PSRAM pins: GPIO35, GPIO36, GPIO37 (Octal PSRAM) — NEVER assign user sensors/LEDs to GPIO35-37!',
      '  3. ESP32-S3 N32R16V (32 MB OPI Flash 1.8V, 16 MB Octal PSRAM, memory_type = opi_opi):',
      '     * EPOC preset: s3_n32r16v_planet (8 slots, bind8). Double-buffered PSRAM /dev/fb1 + deep 6NF history.',
      '     * CRITICAL 1.8V VDD_SPI & Pin Lockout: GPIO33, GPIO34, GPIO35, GPIO36, GPIO37 are permanently reserved for Octal Flash/PSRAM. NEVER wire peripherals to GPIO33-37.',
      '  4. ESP32-P4 (16-32 MB Flash, 16-32 MB Hex/Octal PSRAM, Dual RISC-V HP 400 MHz HP0/HP1 + LP RISC-V LP0):',
      '     * EPOC preset: p4_edge_compute_planet (8 slots, bind8) across 3 logical cores (HP0 UI/MIPI-DSI/PPA, HP1 Compute/PIE SIMD/H.264/JPEG, LP0 Low-Power Always-On Sensor/Watchdog).',
      '     * Accelerators: MIPI-DSI (up to 1080p), MIPI-CSI + ISP, PPA 2D-DMA, H.264/JPEG codecs, PIE SIMD, USB 2.0 HS OTG, Ethernet MAC, SDMMC.',
      '     * Wireless Topology Law: ESP32-P4 has NO integrated Wi-Fi or BLE radio! Wireless features require an external ESP32-C6 companion co-processor over SDIO (esp-hosted). Never assume built-in Wi-Fi on P4.',
    ].join('\n'),
  },
];

const DOMAIN_PACK_BY_ID: Record<TeamKnowledgeDomainId, TeamKnowledgeDomainPack> =
  Object.fromEntries(TEAM_KNOWLEDGE_DOMAINS.map((d) => [d.id, d])) as Record<
    TeamKnowledgeDomainId,
    TeamKnowledgeDomainPack
  >;

export const DEFAULT_STAGE_KNOWLEDGE_DOMAINS: Record<string, TeamKnowledgeDomainId[]> = {
  uml_draft: ['cqnl', 'ebbe', '4dos', 'epoc'],
  uml_critique: ['cqnl', 'ebbe', 'lisp', 'epoc'],
  ux_pre_layout: ['qt_t', '4dos', 'cqnl'],
  ui_synthesize: ['qt_t', '4dos', 'cqnl', 'epoc'],
  logic_synthesize: ['lisp', 'asm', 'cqnl', 'ebbe', 'qt_t'],
  ux_post_tidy: ['qt_t', '4dos', 'lisp'],
  data_synthesize: ['cqnl', '4dos', 'ebbe', 'epoc'],
  visual_verify: ['qt_t', '4dos', 'cqnl'],
  multimedia_architect: ['4dos', 'qt_t', 'epoc', 'cqnl'],
  edge_compute_architect: ['epoc', 'ebbe', 'asm', 'cqnl', '4dos'],
  spec_review: ['cqnl', 'ebbe', '4dos', 'qt_t', 'lisp', 'epoc'],
  quorum_interposer: ['cqnl', 'ebbe', '4dos', 'epoc'],
  explain: ['cqnl', 'qt_t', 'lisp', '4dos', 'epoc'],
  idea: ['cqnl', 'qt_t', '4dos', 'lisp', 'epoc'],
  handler: ['lisp', 'cqnl', 'ebbe', 'qt_t'],
  lisp_loop: ['lisp', 'asm', 'cqnl', 'ebbe'],
  '6nf': ['cqnl', '4dos', 'epoc'],
};

export const DEFAULT_STAGE_WEB_SEARCH: Record<string, boolean> = {
  uml_draft: true,
  uml_critique: true,
  ux_pre_layout: true,
  ui_synthesize: true,
  logic_synthesize: true,
  ux_post_tidy: false,
  data_synthesize: true,
  visual_verify: false,
  multimedia_architect: true,
  edge_compute_architect: true,
  spec_review: true,
  quorum_interposer: false,
  explain: false,
  idea: true,
  handler: true,
  lisp_loop: true,
  '6nf': true,
};

export function getKnowledgeDomainPack(id: TeamKnowledgeDomainId): TeamKnowledgeDomainPack {
  return DOMAIN_PACK_BY_ID[id];
}

export function getDefaultDomainsForStage(stage: string): TeamKnowledgeDomainId[] {
  const list = DEFAULT_STAGE_KNOWLEDGE_DOMAINS[stage];
  return list ? [...list] : ['cqnl', 'ebbe', '4dos'];
}

export function getDefaultWebSearchForStage(stage: string): boolean {
  return DEFAULT_STAGE_WEB_SEARCH[stage] ?? true;
}

export function normalizeKnowledgeDomains(
  raw: unknown,
  stage: string
): TeamKnowledgeDomainId[] {
  if (!Array.isArray(raw)) {
    return getDefaultDomainsForStage(stage);
  }
  const valid = new Set<string>(TEAM_KNOWLEDGE_DOMAIN_IDS);
  const out: TeamKnowledgeDomainId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && valid.has(item) && !out.includes(item as TeamKnowledgeDomainId)) {
      out.push(item as TeamKnowledgeDomainId);
    }
  }
  return out;
}

export function sanitizeMemberCustomDataset(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim();
  if (!cleaned) return '';
  return cleaned.length > STEP_CUSTOM_DATASET_MAX_CHARS
    ? cleaned.slice(0, STEP_CUSTOM_DATASET_MAX_CHARS)
    : cleaned;
}

export function estimateDatasetTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export interface CompiledMemberDataset {
  domains: TeamKnowledgeDomainId[];
  text: string;
  charCount: number;
  approxTokens: number;
  webSearchEnabled: boolean;
  thinkingEnabled: boolean;
}

/**
 * Builds the complete, role-specific reference dataset block injected into a
 * single team member's prompt. Combines all enabled canonical domain packs
 * (CQNL / EBBE / 4dOS / Qt<T> / ASM / LISP / EPOC) plus that member's custom
 * dataset snippets and notes.
 */
export function buildMemberDatasetPrompt(opts: {
  stage: string;
  label?: string;
  knowledgeDomains?: ReadonlyArray<TeamKnowledgeDomainId>;
  customDataset?: string;
  notes?: string;
  enableWebSearch?: boolean;
  enableThinking?: boolean;
}): CompiledMemberDataset {
  const domains =
    opts.knowledgeDomains !== undefined
      ? normalizeKnowledgeDomains(opts.knowledgeDomains, opts.stage)
      : getDefaultDomainsForStage(opts.stage);
  const webSearchEnabled =
    typeof opts.enableWebSearch === 'boolean'
      ? opts.enableWebSearch
      : getDefaultWebSearchForStage(opts.stage);
  const thinkingEnabled = opts.enableThinking !== false;

  const sections: string[] = [];
  const headerTag = opts.label?.trim() ? `${opts.label.trim()} (${opts.stage})` : opts.stage;

  if (domains.length > 0) {
    sections.push(
      `=== TEAM MEMBER REFERENCE DATASET [${headerTag}] (${domains.map((d) => DOMAIN_PACK_BY_ID[d].shortLabel).join(' + ')}) ===`
    );
    for (const id of domains) {
      sections.push(DOMAIN_PACK_BY_ID[id].referenceText);
    }
  }

  const custom = sanitizeMemberCustomDataset(opts.customDataset);
  if (custom) {
    sections.push(`=== MEMBER CUSTOM DATASET [${headerTag}] ===\n${custom}`);
  }

  const notes = typeof opts.notes === 'string' ? opts.notes.trim() : '';
  if (notes) {
    sections.push(`=== MEMBER TUNING DIRECTIVES [${headerTag}] ===\n${notes}`);
  }

  if (domains.length > 0 || custom || notes) {
    sections.push(`=== END TEAM MEMBER DATASET [${headerTag}] ===`);
  }

  let text = sections.join('\n\n');
  if (text.length > MEMBER_DATASET_PROMPT_BUDGET) {
    text = `${text.slice(0, MEMBER_DATASET_PROMPT_BUDGET - 48)}\n... [truncated to member dataset budget]`;
  }

  return {
    domains,
    text,
    charCount: text.length,
    approxTokens: estimateDatasetTokens(text),
    webSearchEnabled,
    thinkingEnabled,
  };
}

/**
 * Directive injected into the system prompt whenever a team member is configured
 * to insist on live web searches for refining definitions, protocols, or hardware facts.
 */
export const WEB_SEARCH_INSISTENCE_DIRECTIVE = [
  '=== WEB RESEARCH & DEFINITION REFINEMENT MANDATE ===',
  '- You MUST insist on verifying technical definitions, sensor/display datasheets, pin constraints, protocols, and domain semantics using web search whenever you are capable of invoking the `web_search` tool or when live web search findings are attached below.',
  '- If `web_search` tool is available to you, call `web_search` FIRST (1-2 focused queries) to refine ambiguous hardware specs, protocol registers, or domain definitions before emitting your final JSON.',
  '- Cross-check every retrieved web fact against the closed CQNL / EBBE / 4dOS / Qt<T> / ASM / LISP / EPOC invariants above — never violate closed CqnlPrimitiveT or ESP32 pin lockouts even if a web snippet suggests float or reserved GPIO pins.',
  '- Still return ONE valid JSON object as your final assistant reply (no markdown fences or commentary outside JSON).',
  '=== END WEB RESEARCH MANDATE ===',
].join('\n');

export const THINKING_BUFFER_DIRECTIVE = [
  '=== REASONING / THINKING BUFFER GUIDANCE ===',
  '- Use your internal thinking/reasoning buffer thoroughly to verify invariants, check pinouts/bounds, cross-check domain definitions, and plan every field before emitting JSON.',
  '- Your thinking trace is saved alongside your JSON output so the team engineer can inspect and tune your prompt and dataset.',
  '- Keep the final assistant message strictly a single valid JSON object.',
  '=== END REASONING GUIDANCE ===',
].join('\n');
