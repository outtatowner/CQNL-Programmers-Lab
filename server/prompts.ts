/**
 * Structured JSON schema hints and prompt builder for CQNL Studio AI stages.
 */
import type { CqnlAiMode } from '../src/engine/cqnl_llm_spec';

export type AiAssistMode = CqnlAiMode;

export const ALLOWED_AI_MODES = new Set<AiAssistMode>([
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
]);

export const SYSTEM_BASE =
  'You are the CQNL co-author assistant for an ESP32-S3 Studio. ' +
  'You speak in precise, runnable CQNL Lisp and structured JSON only. ' +
  'CRITICAL: Reply with ONE JSON object only. No markdown. No code fences. ' +
  'No preamble, no commentary, no trailing text. First character must be { or [.';

const IDEA_SCHEMA_HINT = `Axiom: self := student. You are * (carrier). Propose only; the student seals. Never claim self. {
  "appName": "string (2-4 words)",
  "summary": "one sentence",
  "lispLoop": "runnable CQNL Lisp with (define ...) (emit ...)",
  "widgets": [{ "qtClass": "QLabel|QLCDNumber|QPushButton|QSlider|QDial|...", "label": "", "value": "", "x":0, "y":0, "w":0, "h":0, "action": "", "partId": "" }],
  "handlers": [{ "label": "", "widgetIndex": 0, "event": "onClick|onChange|onTick", "fromState": "", "targetState": "", "rawExpr": "(emit ...)" }],
  "atoms6nf": [{ "entityType": "", "entityId": "", "attr": "", "value": "", "valueType": "int|q16|text|bool" }]
}`;

const HANDLER_SCHEMA_HINT = `{
  "label": "",
  "event": "onClick|onChange|onToggle|onTick|onBoot|onDbCommit",
  "fromState": "",
  "targetState": "",
  "rawExpr": "(emit ...)",
  "explanation": ""
}`;

const LISP_LOOP_SCHEMA_HINT = `{
  "lispCode": "runnable CQNL Lisp with (define ...) (if ...) (emit ...)",
  "explanation": ""
}`;

const ATOMS_6NF_SCHEMA_HINT = `{
  "atoms": [{ "entityType": "", "entityId": "", "attr": "", "value": "", "valueType": "int|q16|text|bool" }],
  "explanation": ""
}`;

const QUORUM_INTERPOSER_SCHEMA_HINT = `{
  "approved": true,
  "confidence": 85,
  "capability": "idea|handler|lisp_loop|6nf|explain|uml_draft|...",
  "rationale": "concise reason why generation is safe to proceed or why it must pause for human review",
  "rewrittenPrompt": "refined CQNL-grounded instruction for the attached specialist",
  "constraints": ["invariant or pin safety rule to enforce"],
  "risks": []
}`;

const UML_DRAFT_SCHEMA_HINT = `{
  "name": "ShortAppName",
  "description": "one concise sentence",
  "classes": [{
    "name": "ClassName",
    "stereotype": "boundary|state-machine|specialist|entity|contract|actor",
    "attributes": [{ "name": "reading", "type": "int32", "initialValue": "0" }],
    "operations": [{ "name": "step", "params": "", "returnType": "int32", "schemeExpr": "(emit 1)" }],
    "invariants": ["(>= reading 0)"],
    "states": [{ "from": "IDLE", "event": "onTick", "guard": "1", "to": "ACTIVE", "action": "(emit 1)" }]
  }],
  "relations": [{ "from": "ClassA", "to": "ClassB", "kind": "message|composition|association|dependency", "label": "signal" }],
  "userStories": [{ "actor": "operator", "targetClass": "ClassA", "text": "As an operator, when ... it ... so it feels ..." }]
}`;

const UML_CRITIQUE_SCHEMA_HINT = `{
  "score": 85,
  "ratified": true,
  "summary": "one sentence summarizing refinement",
  "invariantsToAdd": [{ "className": "ClassName", "invariant": "(>= reading 0)" }],
  "statesToAdd": [{ "className": "CtrlClass", "from": "ACTIVE", "event": "onFault", "guard": "1", "to": "FAULT_SAFE", "action": "(emit 0)" }],
  "storiesToAdd": [{ "actor": "operator", "text": "clean separated user story" }],
  "resolvedIssues": ["what was tightened"],
  "openQuestions": []
}`;

const UI_SYNTH_SCHEMA_HINT = `{
  "appName": "string",
  "summary": "one sentence",
  "widgets": [{ "qtClass": "QLabel|QLCDNumber|QPushButton|QSlider|QDial|QProgressBar", "label": "", "value": "", "x": 10, "y": 40, "w": 100, "h": 44, "action": "(emit 1)", "partId": "potentiometer|push_button|thermistor_ntc|photoresistor_ldr|ultrasonic_hcsr04|rgb_led|active_buzzer|seg7_display|st7789_240|" }]
}`;

const LOGIC_SYNTH_SCHEMA_HINT = `{
  "lispLoop": "runnable integer CQNL Lisp with (define ...) (if ...) (emit ...)",
  "handlers": [{ "label": "", "widgetIndex": 0, "event": "onClick|onChange|onTick", "fromState": "IDLE", "targetState": "ACTIVE", "rawExpr": "(emit 1)" }],
  "explanation": ""
}`;

const UX_PRE_LAYOUT_SCHEMA_HINT = `{
  "theme": "compact_hud|instrument|multipage_console|round_dial",
  "density": "airy|balanced|dense",
  "useTabs": false,
  "recommendedTabs": ["Live", "Controls"],
  "gridUnit": 4,
  "safeMarginPx": 8,
  "minTouchHeight": 28,
  "baseFontSize": 10,
  "rationale": "one crisp UX sentence",
  "zones": [{ "id": "header|primary|controls|status", "label": "", "purpose": "", "yRatio": 0, "heightRatio": 0.2 }],
  "elements": [{ "qtClass": "QLabel|QLCDNumber|QPushButton|QSlider|QDial|QProgressBar|QSwitch|QComboBox", "label": "", "role": "readout|control|status|nav|action", "priority": 1, "partId": "", "accent": "sky|emerald|violet|amber|rose|slate" }]
}`;

const UX_POST_TIDY_SCHEMA_HINT = `{
  "summary": "one crisp sentence describing UX tidy-up changes",
  "uxScore": 92,
  "notes": ["concise tidy action taken"],
  "widgetUpdates": [{ "id": "existing_widget_id", "label": "optional concise label", "color": "sky|emerald|violet|amber|rose|slate", "x": 12, "y": 24, "w": 100, "h": 32, "fontSize": 10 }],
  "flaggedUnwiredIds": ["optional widget id with no handler"]
}`;

const VISUAL_VERIFY_SCHEMA_HINT = `{
  "verdict": "pass|warn|fail",
  "score": 88,
  "summary": "one crisp sentence describing /dev/fb1 visual quality",
  "reasoning": "concise layout/contrast/legibility observations",
  "issues": [{ "severity": "error|warn|info", "widgetId": "optional", "message": "", "fixHint": "" }],
  "widgetFixes": [{ "widgetId": "", "x": 12, "y": 28, "w": 120, "h": 32, "label": "optional" }]
}`;

const SPEC_REVIEW_SCHEMA_HINT = `{
  "cqnlQuery": "concise, precise CQNL-grounded instruction rewritten for the target specialist",
  "specSummary": "one sentence reviewing how the existing spec governs this step",
  "targetSpecialist": "ui_ux_sensors|logic_handlers|core_logic_control|datastore_virgin_boot|full_pipeline_revision",
  "invariantsToHonor": ["(>= reading 0)"],
  "relevantBindings": ["partId or widget/entity reference"],
  "openQuestions": [],
  "rationale": "why this rewrite keeps the step faithful to the spec"
}`;

const MULTIMEDIA_ARCHITECT_SCHEMA_HINT = `{
  "summary": "one crisp sentence describing the display, framebuffer, DMA/PPA, and camera/codec pipeline",
  "framebufferMode": "single_spi_strip|double_psram_dsi|single_oled",
  "displayProfile": "240x240|320x240|800x480|1024x600|1280x800|1920x1080",
  "accelerators": ["PPA_2D_DMA", "MIPI_DSI", "MIPI_CSI_ISP", "H264_JPEG"],
  "psramBudgetKb": 4096,
  "recommendations": ["concise actionable engineering note"]
}`;

const EDGE_COMPUTE_ARCHITECT_SCHEMA_HINT = `{
  "summary": "one crisp sentence describing the EPOC core/slot allocation and PSRAM arena plan",
  "epocPreset": "quad_planet|s3_n16r8_planet|s3_n32r16v_planet|p4_edge_compute_planet",
  "busSlots": 8,
  "coreAssignments": [{ "core": "HP0|HP1|LP0|Core0|Core1", "role": "UI/MIPI-DSI|Compute/PIE|Sensor/Watchdog", "arenaKb": 1024 }],
  "wirelessNote": "integrated Wi-Fi/BLE or ESP32-C6 SDIO companion note",
  "pinLockoutWarnings": ["reserved GPIO reminder if applicable"],
  "recommendations": ["concise actionable engineering note"]
}`;

const EXPLAIN_STORY_SCHEMA_HINT = `{
  "title": "Concise 5D Walk Title (4-8 words)",
  "summary": "One sentence summarizing what this walked story explains inside ()",
  "beats": [{
    "title": "Step title (3-6 words)",
    "caption": "Clear, concise on-canvas commentary explaining this step, signal flow, or invariant (1-2 sentences)",
    "durationMs": 3600,
    "epochT": 0,
    "focusBlockKeys": ["t0:x1:y0:z1"],
    "focusTubeIds": ["tube_id_if_relevant"],
    "sensorNote": "Optional hardware/sensor pin, bus, or partId integration note",
    "timingNote": "Optional deterministic cycle, debounce, sample period, or epoch timing note",
    "injectPulse": { "tubeId": "optional_tube_id", "value": "42" },
    "codePeek": { "kind": "lisp|asm|6nf|none", "snippet": "short 1-4 line snippet" }
  }]
}`;

export function buildAiUserPrompt(mode: AiAssistMode, prompt: string, ctx: Record<string, unknown>): string {
  const specDigest = typeof ctx.specDigest === 'string' ? ctx.specDigest.trim().slice(0, 1400) : '';
  const peerHandoffBlock =
    typeof ctx.peerHandoffBlock === 'string' ? ctx.peerHandoffBlock.trim().slice(0, 2200) : '';
  const existingSpecBlock =
    typeof ctx.existingSpecBlock === 'string' ? ctx.existingSpecBlock.trim().slice(0, 1800) : '';
  const rewrittenQuery =
    typeof ctx.rewrittenQuery === 'string' ? ctx.rewrittenQuery.trim().slice(0, 1000) : '';
  const webSearchBlock =
    typeof ctx.webSearchBlock === 'string' ? ctx.webSearchBlock.trim().slice(0, 3200) : '';
  const cumulativeProjectJson =
    typeof ctx.cumulativeProjectJson === 'string'
      ? ctx.cumulativeProjectJson.trim().slice(0, 6800)
      : '';
  const stateRevision =
    typeof ctx.stateRevision === 'number' && Number.isFinite(ctx.stateRevision)
      ? ctx.stateRevision
      : undefined;
  const blockCtx =
    ctx.selectedBlock && typeof ctx.selectedBlock === 'object'
      ? JSON.stringify(ctx.selectedBlock).slice(0, 420)
      : '';
  const safeCtx: Record<string, unknown> = { ...ctx };
  delete safeCtx.fbImageBase64;
  delete safeCtx.peerHandoffBlock;
  delete safeCtx.peerArtifacts;
  delete safeCtx.existingSpecBlock;
  delete safeCtx.rewrittenQuery;
  delete safeCtx.webSearchBlock;
  delete safeCtx.cumulativeProjectJson;
  const ctxSummary = JSON.stringify(safeCtx).slice(0, 1600);
  const additiveStateBlock = cumulativeProjectJson
    ? [
        `=== END-TO-END CUMULATIVE PROJECT STATE (REVISION v${stateRevision ?? 0}) ===`,
        'ADDITIVE & ITERATIVE CHAIN LAW (CRITICAL):',
        '- You are iterating on a LIVE, SHARED project JSON built by prior specialists.',
        '- PRESERVE all existing UML classes, invariants, states, widget IDs, handlers, Lisp (define ...) helpers, 6NF atoms (including virgin boot tuples), UX zones, and hardware plans unless you are explicitly fixing a documented defect.',
        '- Reuse exact existing widget `id` values when updating widgets or binding handlers so downstream wiring never breaks.',
        '- Add new items or refine existing ones iteratively; your output will be merged additively onto this state ledger.',
        cumulativeProjectJson,
        '=== END CUMULATIVE PROJECT STATE ===',
      ].join('\n')
    : '';
  const groundingPrefix = [
    webSearchBlock ? `${webSearchBlock}` : '',
    additiveStateBlock,
    rewrittenQuery ? `CQNL REWRITTEN QUERY (from Spec Review):\n${rewrittenQuery}` : '',
    peerHandoffBlock ? `${peerHandoffBlock}` : '',
    existingSpecBlock ? `EXISTING PROJECT SPEC (revise & build upon this):\n${existingSpecBlock}` : '',
    specDigest ? `RATIFIED SPEC DOCUMENT:\n${specDigest}` : '',
    blockCtx ? `FOCUSED 5D BLOCK CONTEXT:\n${blockCtx}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (mode === 'spec_review') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Review the existing Specification Document and rewrite the human query into a precise CQNL specialist query for: "${prompt}".\n` +
      `Target specialist role: ${String(ctx.targetSpecialist ?? 'full_pipeline_revision')} (${String(ctx.targetScope ?? 'full project')}).\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${SPEC_REVIEW_SCHEMA_HINT}`
    );
  }
  if (mode === 'idea') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Design a complete CQNL ESP32 app idea for: "${prompt}".\n` +
      `Current context: ${ctxSummary}\n` +
      `Wire widgets, handlers, lispLoop, and 6NF atoms.\n` +
      `Respond with JSON only matching this shape:\n${IDEA_SCHEMA_HINT}`
    );
  }
  if (mode === 'handler') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Design one reactive CQNL Lisp handler for: "${prompt}".\n` +
      `Current context: ${ctxSummary}\n` +
      `Keep rawExpr clean and runnable, e.g. (emit (+ 20 22)).\n` +
      `Respond with JSON only matching this shape:\n${HANDLER_SCHEMA_HINT}`
    );
  }
  if (mode === 'lisp_loop') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Design a concise runnable CQNL Lisp logic loop for: "${prompt}".\n` +
      `Current context: ${ctxSummary}\n` +
      `Use (define ...) (if ...) arithmetic and (emit ...).\n` +
      `Respond with JSON only matching this shape:\n${LISP_LOOP_SCHEMA_HINT}`
    );
  }
  if (mode === 'uml_draft') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Draft an executable UML 2.x specification model with humanist user stories (datum, factum, qualia) for: "${prompt}".\n` +
      `Hardware & EPOC context: ${ctxSummary}\n` +
      `Keep schemeExpr pure integer Lisp. Include safety invariants and state transitions.\n` +
      `Respond with JSON only matching this shape:\n${UML_DRAFT_SCHEMA_HINT}`
    );
  }
  if (mode === 'uml_critique') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Critique and refine this UML Specification Document: "${prompt}".\n` +
      `Current UML & open questions: ${ctxSummary}\n` +
      `Split compounded datum/factum clauses, add missing invariants or fail-closed states, and set ratified=true only when ready (score >= 80 and openQuestions empty).\n` +
      `Respond with JSON only matching this shape:\n${UML_CRITIQUE_SCHEMA_HINT}`
    );
  }
  if (mode === 'ux_pre_layout') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `You are the Qt<T> Designer/UX Expert running BEFORE UI & Sensors synthesis.\n` +
      `Plan the layout architecture, visual hierarchy, touch targets, safe margins, and ordered element/sensor list (up to 16 widgets) for: "${prompt}".\n` +
      `For board/grid games (e.g. tic-tac-toe), explicitly plan a turn-status QLabel, all 9 labeled 3x3 QPushButton cells (X/O/·), and action controls (Dial/Place/Reset).\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${UX_PRE_LAYOUT_SCHEMA_HINT}`
    );
  }
  if (mode === 'ui_synthesize') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Synthesize up to 16 non-overlapping Qt<T> UI widgets and valid CQNL native sensor/actuator partIds for: "${prompt}".\n` +
      `Every interactive button, sensor, and readout must have a concise readable label and non-overlapping coordinates strictly inside display bounds.\n` +
      `For board/grid games (e.g. tic-tac-toe), ALWAYS emit: 1 status QLabel (turn/player), 9 QPushButton grid cells arranged in 3x3 rows×cols labeled X/O/· with distinct actions (emit 1)..(emit 9), plus Dial/Place/Reset controls.\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${UI_SYNTH_SCHEMA_HINT}`
    );
  }
  if (mode === 'logic_synthesize') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `Synthesize runnable integer CQNL Lisp loop and reactive handlers grounded in the Spec and UI widgets for: "${prompt}".\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${LOGIC_SYNTH_SCHEMA_HINT}`
    );
  }
  if (mode === 'ux_post_tidy') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `You are the Qt<T> Designer/UX Expert running AFTER Lisp & Handlers synthesis.\n` +
      `Perform a final tidy-up on the working UI+UX model for: "${prompt}".\n` +
      `Fix overlapping coordinates, edge clipping, cramped touch targets, inconsistent accents, verbose labels, and flag unwired controls.\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${UX_POST_TIDY_SCHEMA_HINT}`
    );
  }
  if (mode === 'visual_verify') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `You are the /dev/fb1 visual verifier LLM inspecting an ESP32 framebuffer UI exposed over HTTP.\n` +
      `Task: "${prompt}".\n` +
      `Framebuffer & widget telemetry: ${ctxSummary}\n` +
      `Check clipping, round-bezel margins, widget overlaps, legibility, label truncation, and touch-target sizing. Provide concrete widgetFixes with clamped integer coordinates when needed.\n` +
      `Respond with JSON only matching this shape:\n${VISUAL_VERIFY_SCHEMA_HINT}`
    );
  }
  if (mode === 'multimedia_architect') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `You are the Multimedia & Framebuffer Architect designing the /dev/fb1, display DMA/PPA, camera/codec, and PSRAM pipeline for: "${prompt}".\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${MULTIMEDIA_ARCHITECT_SCHEMA_HINT}`
    );
  }
  if (mode === 'edge_compute_architect') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `You are the EPOC & Edge Compute Architect allocating 44:16:4 specialist bus slots, core assignments (Core0/Core1 or HP0/HP1/LP0), PSRAM arenas, and pinout lockouts for: "${prompt}".\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${EDGE_COMPUTE_ARCHITECT_SCHEMA_HINT}`
    );
  }
  if (mode === 'quorum_interposer') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `You are the CQNL LLM Quorum Interposer gating a generative step BEFORE execution.\n` +
      `Axiom: self := student. You are * (carrier). You never unilaterally seal or overwrite user work — you co-sign or raise risks so Human-AI quorum decides.\n` +
      `Target Capability: ${String(ctx.targetSpecialist ?? ctx.activeBlock ?? 'generative_step')}.\n` +
      `Attached Team Member: ${String(ctx.targetScope ?? 'specialist')}.\n` +
      `Proposed User Prompt: "${prompt}".\n` +
      `Inspect scope, closed CqnlPrimitiveT invariants, ESP32 pin lockouts (GPIO33-37 on N32R16V, GPIO35-37 on N16R8, no built-in Wi-Fi on P4), and whether the prompt is clear and safe to execute.\n` +
      `Set approved=true and confidence>=60 when the request can safely proceed; set approved=false with concrete risks[] if ambiguous, destructive, or violating invariants.\n` +
      `Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${QUORUM_INTERPOSER_SCHEMA_HINT}`
    );
  }
  if (mode === 'explain') {
    return (
      `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
      `You are the Studio 5D Walk Narrator synthesizing an interactive step-by-step 3D Visual Story inside () to answer: "${prompt}".\n` +
      `Active Scope: ${String(ctx.scopeLabel ?? 'Whole App in ()')}.\n` +
      `Ground every beat in the real 3D blocks (focusBlockKeys), signal tubes (focusTubeIds), hardware sensors/pins, timing budgets, and code snippets provided below.\n` +
      `Produce 3 to 6 crisp, pedagogical beats that walk the user visually through the scope and directly answer the question, with clear on-canvas captions plus sensorNote and timingNote whenever sensors or timing are relevant.\n` +
      `Scene & Model Context: ${ctxSummary}\n` +
      `Respond with JSON only matching this shape:\n${EXPLAIN_STORY_SCHEMA_HINT}`
    );
  }
  return (
    `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
    `Generate 4 to 8 normalized 6NF atomic tuples for: "${prompt}".\n` +
    `Current context: ${ctxSummary}\n` +
    `Respond with JSON only matching this shape:\n${ATOMS_6NF_SCHEMA_HINT}`
  );
}
