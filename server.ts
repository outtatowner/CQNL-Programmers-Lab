/**
 * CQNL Studio server — local Ollama AI assist (no cloud keys).
 * Drop-in replacement for the Gemini-backed server.ts
 */
import { execFileSync } from 'child_process';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildCqnlStageSystemPrompt,
  normalizeCqnlSpecMode,
  normalizeCqnlSpecStage,
  sanitizeCustomContextBlock,
  type CqnlAiMode,
  type CqnlSpecMode,
} from './src/engine/cqnl_llm_spec';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const OLLAMA_BASE = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  '100.100.100.200',
  'fd00:ec2::254',
  '[fd00:ec2::254]',
]);

function parseSafeOllamaBase(raw: unknown): string | null {
  if (raw === undefined || raw === null) return OLLAMA_BASE;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return OLLAMA_BASE;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.search || parsed.hash) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host) return null;
  if (BLOCKED_METADATA_HOSTS.has(host) || host.startsWith('169.254.')) return null;
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${cleanPath}`;
}

function isValidModelTag(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || s.includes('..')) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(s);
}

interface DetectedHardware {
  label: string;
  cpuSummary: string;
  systemRamGb: number;
  vramGb: number;
  unifiedMemory: boolean;
  gpuName: string;
  platform: string;
  arch: string;
  gpuDetected: boolean;
}

function detectHostHardware(): DetectedHardware {
  const cpus = os.cpus();
  const cpuModel = (cpus[0]?.model || `${os.arch()} CPU`).trim().replace(/\s+/g, ' ');
  const coreCount = cpus.length || 1;
  const totalRamGb = Math.max(1, Math.round(os.totalmem() / 1024 ** 3));
  const platform = os.platform();
  const arch = os.arch();
  const isAppleSilicon = platform === 'darwin' && arch === 'arm64';

  let gpuName = isAppleSilicon ? 'Apple Silicon Unified GPU' : 'None detected (CPU / unknown GPU)';
  let vramGb = isAppleSilicon ? totalRamGb : 0;
  let gpuDetected = isAppleSilicon;

  if (!isAppleSilicon) {
    try {
      const out = execFileSync(
        'nvidia-smi',
        ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'],
        { timeout: 2000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      ).trim();
      const firstLine = out.split(/\r?\n/)[0]?.trim() || '';
      if (firstLine) {
        const parts = firstLine.split(',');
        const name = parts[0]?.trim() || 'NVIDIA GPU';
        const memMib = Number(parts[1]?.trim() || 0);
        gpuName = name;
        vramGb = memMib > 0 ? Math.max(1, Math.round(memMib / 1024)) : 0;
        gpuDetected = true;
      }
    } catch {
      /* nvidia-smi absent or unavailable in container — non-fatal */
    }
  }

  const label = isAppleSilicon
    ? `Detected · ${cpuModel} · ${totalRamGb}GB Unified`
    : gpuDetected && vramGb > 0
      ? `Detected · ${totalRamGb}GB RAM · ${gpuName}`
      : `Detected · ${coreCount}C · ${totalRamGb}GB RAM`;

  return {
    label,
    cpuSummary: `${cpuModel} (${coreCount} threads, ${arch})`,
    systemRamGb: totalRamGb,
    vramGb,
    unifiedMemory: isAppleSilicon,
    gpuName,
    platform,
    arch,
    gpuDetected,
  };
}

type AiAssistMode = CqnlAiMode;

const ALLOWED_AI_MODES = new Set<AiAssistMode>([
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
  'spec_review',
]);

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeBase64Image(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^data:image\/(?:png|jpeg|webp);base64,/i, '');
  if (!cleaned || cleaned.length > 2_800_000) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) return null;
  return cleaned;
}

const SYSTEM_BASE =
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

function buildAiUserPrompt(mode: AiAssistMode, prompt: string, ctx: Record<string, unknown>): string {
  const specDigest = typeof ctx.specDigest === 'string' ? ctx.specDigest.trim().slice(0, 1400) : '';
  const peerHandoffBlock =
    typeof ctx.peerHandoffBlock === 'string' ? ctx.peerHandoffBlock.trim().slice(0, 1800) : '';
  const existingSpecBlock =
    typeof ctx.existingSpecBlock === 'string' ? ctx.existingSpecBlock.trim().slice(0, 1800) : '';
  const rewrittenQuery =
    typeof ctx.rewrittenQuery === 'string' ? ctx.rewrittenQuery.trim().slice(0, 1000) : '';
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
  const ctxSummary = JSON.stringify(safeCtx).slice(0, 1600);
  const groundingPrefix = [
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
  return (
    `${groundingPrefix ? `${groundingPrefix}\n\n` : ''}` +
    `Generate 4 to 8 normalized 6NF atomic tuples for: "${prompt}".\n` +
    `Current context: ${ctxSummary}\n` +
    `Respond with JSON only matching this shape:\n${ATOMS_6NF_SCHEMA_HINT}`
  );
}

interface StoredDevFbFrame {
  appName: string;
  chip: string;
  profile: string;
  driver: string;
  shape: 'rect' | 'round';
  width: number;
  height: number;
  bpp: number;
  checksumHex: string;
  displayValue: string;
  widgets: Array<{
    id: string;
    qtClass: string;
    label: string;
    value: string;
    x: number;
    y: number;
    w: number;
    h: number;
    accent?: string;
    partId?: string;
  }>;
  pngBuffer?: Buffer;
  updatedAt: string;
}

interface DevFbInputEvent {
  seq: number;
  type: string;
  x?: number;
  y?: number;
  button?: number;
  buttons?: number;
  dy?: number;
  key?: string;
  code?: string;
  ts: string;
}

function renderDevFbWrapperHtml(frame: StoredDevFbFrame | null): string {
  const title = escapeHtml(frame?.appName || 'CQNL /dev/fb Live Surface');
  const w = Math.max(64, Math.min(800, frame?.width || 240));
  const h = Math.max(64, Math.min(800, frame?.height || 240));
  const driver = escapeHtml(frame?.driver || 'ST7789 / Virtual');
  const isRound = frame?.shape === 'round';
  const radius = isRound ? '50%' : '10px';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} — /dev/fb HTTP Wrapper</title>
  <style>
    body{margin:0;min-height:100vh;background:#050a14;color:#e2e8f0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:18px;box-sizing:border-box}
    .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;font-size:12px}
    .btn{background:#0f172a;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:5px 10px;cursor:pointer;font-family:inherit;font-size:11px}
    .btn:hover{border-color:#38bdf8;color:#fff}
    .wrap{position:relative;display:inline-flex;align-items:center;justify-content:center;padding:12px;background:#0b1220;border:1px solid #1e293b;border-radius:14px}
    canvas{border:2px solid #334155;border-radius:${radius};image-rendering:pixelated;cursor:crosshair;outline:none;max-width:90vw;height:auto;display:block}
    canvas:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.2)}
    .meta{color:#7dd3fc;font-size:11px;text-align:center}
    .log{width:min(560px,92vw);max-height:120px;overflow:auto;background:#020617;border:1px solid #1e293b;border-radius:8px;padding:8px 10px;font-size:11px;color:#86efac;white-space:pre-wrap}
  </style>
</head>
<body>
  <div class="bar">
    <strong>${title}</strong>
    <span style="color:#64748b">· ${driver} (${w}×${h}${isRound ? ' round' : ''})</span>
    <button class="btn" id="btnRefresh" type="button">Refresh (R)</button>
    <button class="btn" id="btnGrid" type="button">Grid (G)</button>
    <button class="btn" id="btnPause" type="button">Pause (P)</button>
  </div>
  <div class="wrap">
    <canvas id="fb" width="${w}" height="${h}" tabindex="0" aria-label="/dev/fb interactive canvas"></canvas>
  </div>
  <div class="meta" id="meta">Waiting for /api/devfb/state…</div>
  <div class="log" id="log">Mouse &amp; keyboard active: click/move/wheel the canvas or press keys (Arrows, Enter, Space, G grid, R refresh, P pause).</div>
  <script>
    (function () {
      const cv = document.getElementById('fb');
      const ctx = cv.getContext('2d');
      const metaEl = document.getElementById('meta');
      const logEl = document.getElementById('log');
      let showGrid = false;
      let paused = false;
      let lastCursor = null;
      let latestState = null;
      const lines = [];
      function pushLog(msg) {
        lines.unshift(msg);
        if (lines.length > 10) lines.pop();
        logEl.textContent = lines.join('\\n');
      }
      function toFbCoord(ev) {
        const r = cv.getBoundingClientRect();
        const cw = cv.width || ${w};
        const ch = cv.height || ${h};
        return {
          x: Math.max(0, Math.min(cw - 1, Math.round((ev.clientX - r.left) * (cw / Math.max(1, r.width))))),
          y: Math.max(0, Math.min(ch - 1, Math.round((ev.clientY - r.top) * (ch / Math.max(1, r.height)))))
        };
      }
      function sendInput(payload) {
        const tag = payload.type + (payload.x != null ? ' (' + payload.x + ',' + payload.y + ')' : '') + (payload.key ? ' key=' + payload.key : '') + (payload.dy != null ? ' dy=' + payload.dy : '');
        pushLog('[' + new Date().toLocaleTimeString() + '] ' + tag);
        fetch('/api/devfb/input', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).catch(function () {});
      }
      function drawFallback(st) {
        const cw = cv.width, ch = cv.height;
        ctx.fillStyle = '#060c18';
        ctx.fillRect(0, 0, cw, ch);
        const widgets = (st && Array.isArray(st.widgets)) ? st.widgets : [];
        for (const wd of widgets) {
          ctx.fillStyle = wd.qtClass === 'QPushButton' ? '#1e293b' : '#0f172a';
          ctx.fillRect(wd.x, wd.y, wd.w, wd.h);
          ctx.strokeStyle = wd.accent || '#38bdf8';
          ctx.strokeRect(wd.x + 0.5, wd.y + 0.5, Math.max(1, wd.w - 1), Math.max(1, wd.h - 1));
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '10px monospace';
          ctx.fillText(String(wd.label || wd.value || wd.qtClass).slice(0, 18), wd.x + 4, wd.y + Math.min(wd.h - 4, 14));
        }
        if (widgets.length === 0) {
          ctx.fillStyle = '#38bdf8';
          ctx.font = '12px monospace';
          ctx.fillText('/dev/fb () ready', 16, 40);
        }
      }
      function drawOverlay() {
        const cw = cv.width, ch = cv.height;
        if (showGrid) {
          ctx.save();
          ctx.strokeStyle = 'rgba(56,189,248,0.22)';
          ctx.lineWidth = 1;
          for (let x = 20; x < cw; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch); ctx.stroke(); }
          for (let y = 20; y < ch; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke(); }
          ctx.restore();
        }
        if (lastCursor) {
          ctx.save();
          ctx.strokeStyle = 'rgba(134,239,172,0.75)';
          ctx.beginPath();
          ctx.arc(lastCursor.x, lastCursor.y, 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      async function refresh() {
        try {
          const stRes = await fetch('/api/devfb/state');
          if (!stRes.ok) return;
          latestState = await stRes.json();
          if (latestState.width && latestState.height && (cv.width !== latestState.width || cv.height !== latestState.height)) {
            cv.width = latestState.width;
            cv.height = latestState.height;
          }
          metaEl.textContent = (latestState.appName || 'CQNL') + ' · ' + (latestState.width || ${w}) + 'x' + (latestState.height || ${h}) + ' · widgets=' + ((latestState.widgets || []).length) + ' · CRC=' + (latestState.checksumHex || 'n/a') + ' · inputs=' + (latestState.inputCount || 0);
          if (latestState.hasPng) {
            const img = new Image();
            img.onload = function () { ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height); drawOverlay(); };
            img.src = '/api/devfb/fb1.png?t=' + Date.now();
          } else {
            drawFallback(latestState);
            drawOverlay();
          }
        } catch (_) {}
      }
      let moveTs = 0;
      cv.addEventListener('mousemove', function (e) {
        const now = Date.now();
        lastCursor = toFbCoord(e);
        if (now - moveTs < 75) return;
        moveTs = now;
        sendInput({ type: 'mousemove', x: lastCursor.x, y: lastCursor.y, buttons: e.buttons });
      });
      cv.addEventListener('mousedown', function (e) { cv.focus(); const p = toFbCoord(e); lastCursor = p; sendInput({ type: 'mousedown', x: p.x, y: p.y, button: e.button }); });
      cv.addEventListener('mouseup', function (e) { const p = toFbCoord(e); lastCursor = p; sendInput({ type: 'mouseup', x: p.x, y: p.y, button: e.button }); });
      cv.addEventListener('click', function (e) { const p = toFbCoord(e); lastCursor = p; sendInput({ type: 'click', x: p.x, y: p.y, button: e.button }); });
      cv.addEventListener('wheel', function (e) { e.preventDefault(); const p = toFbCoord(e); sendInput({ type: 'wheel', x: p.x, y: p.y, dy: Math.round(e.deltaY) }); }, { passive: false });
      window.addEventListener('keydown', function (e) {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key === 'g' || e.key === 'G') { showGrid = !showGrid; refresh(); }
        else if (e.key === 'r' || e.key === 'R') { refresh(); }
        else if (e.key === 'p' || e.key === 'P') { paused = !paused; document.getElementById('btnPause').textContent = paused ? 'Resume (P)' : 'Pause (P)'; }
        sendInput({ type: 'keydown', key: e.key, code: e.code });
      });
      window.addEventListener('keyup', function (e) {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        sendInput({ type: 'keyup', key: e.key, code: e.code });
      });
      document.getElementById('btnRefresh').addEventListener('click', refresh);
      document.getElementById('btnGrid').addEventListener('click', function () { showGrid = !showGrid; refresh(); });
      document.getElementById('btnPause').addEventListener('click', function () {
        paused = !paused;
        this.textContent = paused ? 'Resume (P)' : 'Pause (P)';
      });
      refresh();
      setInterval(function () { if (!paused) refresh(); }, 1000);
    })();
  </script>
</body>
</html>`;
}

async function ollamaAvailable(base = OLLAMA_BASE): Promise<boolean> {
  try {
    // Short probe only — does not constrain generation.
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Local models often emit prose, fences, or trailing commentary even with format:json.
 * Peel layers until a parseable object/array remains.
 */
function extractJson(text: string): unknown {
  let candidate = text.trim();
  if (!candidate) throw new Error('Empty model output.');

  // Strip markdown fences (greedy + non-greedy)
  const fenceMatch = candidate.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch) candidate = fenceMatch[1].trim();

  // Strip common leading labels
  candidate = candidate.replace(/^(?:here(?:'s| is)|output|result|json)\s*[:\-]?\s*/i, '');

  // Direct parse first
  try {
    return JSON.parse(candidate);
  } catch {
    /* fall through */
  }

  // Locate first { or [
  const startObj = candidate.indexOf('{');
  const startArr = candidate.indexOf('[');
  let start = -1;
  if (startObj >= 0 && (startArr < 0 || startObj < startArr)) start = startObj;
  else if (startArr >= 0) start = startArr;
  if (start < 0) throw new Error('No JSON object/array found in model output.');

  const slice = candidate.slice(start);

  // Balanced scan: walk until braces/brackets balance (string-aware)
  const open = slice[0];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if (inStr) {
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }

  const attempts: string[] = [];
  if (end > 0) attempts.push(slice.slice(0, end));
  attempts.push(slice);

  // Progressive shrink as last resort
  for (let len = slice.length; len > 1; len--) {
    attempts.push(slice.slice(0, len));
  }

  let lastErr: unknown;
  const seen = new Set<string>();
  for (const a of attempts) {
    if (seen.has(a)) continue;
    seen.add(a);
    try {
      return JSON.parse(a);
    } catch (e) {
      lastErr = e;
    }
  }

  // Repair common local-model damage: trailing commas
  for (const a of attempts.slice(0, 3)) {
    const repaired = a
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/'/g, '"'); // single-quoted keys/strings (best-effort)
    try {
      return JSON.parse(repaired);
    } catch (e) {
      lastErr = e;
    }
  }

  const hint = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(`Failed to parse JSON from model output (${hint}).`);
}

/**
 * Local generation: wall-clock time is free.
 * No AbortSignal / fetch timeout — leave for the night, return to finished work.
 * Express default request timeout is also disabled for the AI route.
 */
async function callOllama(
  system: string,
  user: string,
  opts?: { base?: string; model?: string; keepAlive?: string; numPredict?: number }
): Promise<string> {
  const base = (opts?.base || OLLAMA_BASE).replace(/\/$/, '');
  const model = (opts?.model || OLLAMA_MODEL).trim() || OLLAMA_MODEL;
  const numPredict = opts?.numPredict ?? Number(process.env.OLLAMA_NUM_PREDICT || 4096);
  const keepAlive = opts?.keepAlive || process.env.OLLAMA_KEEP_ALIVE || '24h';

  // Intentionally no AbortSignal.timeout — local inference may run for hours.
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      keep_alive: keepAlive,
      options: {
        temperature: 0.2,
        num_predict: Number.isFinite(numPredict) && numPredict > 0 ? numPredict : 4096,
      },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw Object.assign(new Error(`Ollama error ${res.status}: ${body.slice(0, 300)}`), {
      status: res.status >= 400 && res.status < 600 ? res.status : 502,
    });
  }

  const payload = (await res.json()) as {
    message?: { content?: string };
    response?: string;
  };
  const text = payload.message?.content ?? payload.response ?? '';
  if (!text.trim()) {
    throw Object.assign(new Error('Ollama returned an empty response.'), { status: 502 });
  }
  return text;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  let latestDevFbFrame: StoredDevFbFrame | null = null;
  const devFbInputs: DevFbInputEvent[] = [];
  let devFbInputSeq = 0;

  // Live host /dev/fb HTTP wrapper endpoints (keyboard + mouse handlers)
  app.post('/api/devfb/frame', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const width = Math.max(64, Math.min(800, Number(body.width) || 240));
    const height = Math.max(64, Math.min(800, Number(body.height) || 240));
    const widgets = Array.isArray(body.widgets)
      ? body.widgets.slice(0, 32).map((w) => {
          const wo = (w ?? {}) as Record<string, unknown>;
          return {
            id: String(wo.id ?? '').slice(0, 48),
            qtClass: String(wo.qtClass ?? 'QLabel').slice(0, 32),
            label: String(wo.label ?? '').slice(0, 64),
            value: String(wo.value ?? '').slice(0, 64),
            x: Number.isFinite(Number(wo.x)) ? Math.round(Number(wo.x)) : 0,
            y: Number.isFinite(Number(wo.y)) ? Math.round(Number(wo.y)) : 0,
            w: Number.isFinite(Number(wo.w)) ? Math.round(Number(wo.w)) : 40,
            h: Number.isFinite(Number(wo.h)) ? Math.round(Number(wo.h)) : 24,
            accent: typeof wo.accent === 'string' ? wo.accent.slice(0, 24) : undefined,
            partId: typeof wo.partId === 'string' ? wo.partId.slice(0, 40) : undefined,
          };
        })
      : [];
    const safeB64 = sanitizeBase64Image(body.pngDataUrl);
    latestDevFbFrame = {
      appName: String(body.appName ?? 'CQNL App').slice(0, 64),
      chip: String(body.chip ?? 'esp32_s3').slice(0, 24),
      profile: String(body.profile ?? 'st7789_240').slice(0, 32),
      driver: String(body.driver ?? 'ST7789').slice(0, 32),
      shape: body.shape === 'round' ? 'round' : 'rect',
      width,
      height,
      bpp: Number(body.bpp) === 1 ? 1 : 16,
      checksumHex: String(body.checksumHex ?? '').slice(0, 20),
      displayValue: String(body.displayValue ?? '').slice(0, 64),
      widgets,
      pngBuffer: safeB64 ? Buffer.from(safeB64, 'base64') : undefined,
      updatedAt: new Date().toISOString(),
    };
    res.json({ ok: true, url: '/api/devfb', hasPng: Boolean(latestDevFbFrame.pngBuffer) });
  });

  app.get('/api/devfb', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(renderDevFbWrapperHtml(latestDevFbFrame));
  });

  app.get('/api/devfb/fb1.png', (_req, res) => {
    if (!latestDevFbFrame?.pngBuffer) {
      res.status(404).json({ error: 'No /dev/fb1 PNG snapshot published yet.' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(latestDevFbFrame.pngBuffer);
  });

  app.get('/api/devfb/state', (_req, res) => {
    res.json({
      ok: true,
      appName: latestDevFbFrame?.appName ?? 'CQNL App',
      chip: latestDevFbFrame?.chip ?? 'esp32_s3',
      profile: latestDevFbFrame?.profile ?? 'st7789_240',
      driver: latestDevFbFrame?.driver ?? 'ST7789',
      shape: latestDevFbFrame?.shape ?? 'rect',
      width: latestDevFbFrame?.width ?? 240,
      height: latestDevFbFrame?.height ?? 240,
      bpp: latestDevFbFrame?.bpp ?? 16,
      checksumHex: latestDevFbFrame?.checksumHex ?? '',
      displayValue: latestDevFbFrame?.displayValue ?? '',
      widgets: latestDevFbFrame?.widgets ?? [],
      hasPng: Boolean(latestDevFbFrame?.pngBuffer),
      updatedAt: latestDevFbFrame?.updatedAt ?? null,
      inputCount: devFbInputs.length,
      recentInputs: devFbInputs.slice(0, 12),
    });
  });

  const ALLOWED_INPUT_TYPES = new Set([
    'mousemove',
    'mousedown',
    'mouseup',
    'click',
    'wheel',
    'keydown',
    'keyup',
  ]);

  app.post('/api/devfb/input', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const type = typeof body.type === 'string' && ALLOWED_INPUT_TYPES.has(body.type) ? body.type : '';
    if (!type) {
      res.status(400).json({ error: 'Invalid input event type.' });
      return;
    }
    devFbInputSeq += 1;
    const evt: DevFbInputEvent = {
      seq: devFbInputSeq,
      type,
      x: Number.isFinite(Number(body.x)) ? Math.round(Number(body.x)) : undefined,
      y: Number.isFinite(Number(body.y)) ? Math.round(Number(body.y)) : undefined,
      button: Number.isFinite(Number(body.button)) ? Math.round(Number(body.button)) : undefined,
      buttons: Number.isFinite(Number(body.buttons)) ? Math.round(Number(body.buttons)) : undefined,
      dy: Number.isFinite(Number(body.dy)) ? Math.round(Number(body.dy)) : undefined,
      key: typeof body.key === 'string' ? body.key.slice(0, 24) : undefined,
      code: typeof body.code === 'string' ? body.code.slice(0, 32) : undefined,
      ts: new Date().toISOString(),
    };
    devFbInputs.unshift(evt);
    if (devFbInputs.length > 50) devFbInputs.pop();
    res.json({ ok: true, seq: evt.seq, evt });
  });

  app.get('/api/devfb/input', (_req, res) => {
    res.json({ ok: true, events: devFbInputs });
  });

  app.get('/api/health', async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ ok: false, error: 'Invalid Ollama base URL (http/https only, no query or metadata hosts).' });
      return;
    }
    const up = await ollamaAvailable(base);
    let models: unknown[] = [];
    let version: string | undefined;
    if (up) {
      try {
        const [tagsRes, verRes] = await Promise.all([
          fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5000) }),
          fetch(`${base}/api/version`, { signal: AbortSignal.timeout(3000) }).catch(() => null),
        ]);
        if (tagsRes.ok) {
          const j = (await tagsRes.json()) as { models?: unknown[] };
          models = j.models ?? [];
        }
        if (verRes && verRes.ok) {
          const v = (await verRes.json()) as { version?: string };
          if (typeof v.version === 'string') version = v.version;
        }
      } catch {
        /* ignore */
      }
    }
    res.json({
      ok: true,
      aiConfigured: up,
      provider: 'ollama',
      model: OLLAMA_MODEL,
      base,
      version,
      models,
    });
  });

  // Detect host CPU / RAM / GPU (non-fatal when GPU tools are unavailable)
  app.get('/api/system/hardware', (_req, res) => {
    res.json({ ok: true, ...detectHostHardware() });
  });

  // Proxy tags so the browser avoids CORS when listing models
  app.get('/api/ollama/tags', async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.', models: [] });
      return;
    }
    try {
      const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(8000) });
      const body = await r.text();
      res.status(r.status).type('json').send(body);
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : 'Ollama tags failed',
        models: [],
      });
    }
  });

  // Proxy currently loaded VRAM/RAM models
  app.get('/api/ollama/ps', async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.', models: [] });
      return;
    }
    try {
      const r = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(5000) });
      const body = await r.text();
      res.status(r.status).type('json').send(body);
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : 'Ollama ps failed',
        models: [],
      });
    }
  });

  // Streaming NDJSON proxy for `ollama pull`
  app.post('/api/ollama/pull', async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = (req.body ?? {}) as { baseUrl?: unknown; model?: unknown };
    const base = parseSafeOllamaBase(body.baseUrl);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    if (!isValidModelTag(body.model)) {
      res.status(400).json({ error: 'Invalid model tag. Use letters, digits, ., _, :, /, - only.' });
      return;
    }
    const model = body.model.trim();
    const controller = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);

    try {
      const upstream = await fetch(`${base}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: model, stream: true }),
        signal: controller.signal,
      });

      if (!upstream.ok || !upstream.body) {
        const text = await upstream.text().catch(() => '');
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: text.slice(0, 300) || `Ollama pull failed (${upstream.status}).`,
        });
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.flushHeaders?.();

      const reader = upstream.body.getReader();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (res.writableEnded) break;
        res.write(Buffer.from(value));
      }
      if (!res.writableEnded) res.end();
    } catch (e) {
      if (controller.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      if (!res.headersSent) {
        res.status(503).json({
          error: e instanceof Error ? e.message : `Ollama is not reachable at ${base}.`,
        });
      } else if (!res.writableEnded) {
        res.write(JSON.stringify({ error: e instanceof Error ? e.message : 'Pull stream interrupted' }) + '\n');
        res.end();
      }
    } finally {
      res.off('close', onClose);
    }
  });

  // Delete a local model from Ollama
  app.delete('/api/ollama/model', async (req, res) => {
    const body = (req.body ?? {}) as { baseUrl?: unknown; model?: unknown };
    const base = parseSafeOllamaBase(body.baseUrl);
    if (!base) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    if (!isValidModelTag(body.model)) {
      res.status(400).json({ error: 'Invalid model tag.' });
      return;
    }
    const model = body.model.trim();
    try {
      const upstream = await fetch(`${base}/api/delete`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: model }),
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        const text = await upstream.text().catch(() => '');
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: text.slice(0, 300) || `Delete failed (${upstream.status}).`,
        });
        return;
      }
      res.json({ ok: true, model });
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : `Ollama delete failed at ${base}.`,
      });
    }
  });

  app.post('/api/mc5d/ai-assist', async (req, res) => {
    // Infinite wall-clock budget for local co-author runs (overnight-safe).
    req.setTimeout(0);
    res.setTimeout(0);
    const body = req.body as {
      mode?: AiAssistMode;
      prompt?: string;
      context?: Record<string, unknown>;
      ollama?: {
        baseUrl?: string;
        model?: string;
        keepAlive?: string;
        numPredict?: number;
        specMode?: CqnlSpecMode;
        selectedSpecStage?: CqnlAiMode;
        sendCqnlSpec?: boolean;
        customContextBlock?: unknown;
      };
    };

    const mode: AiAssistMode =
      typeof body.mode === 'string' && ALLOWED_AI_MODES.has(body.mode as AiAssistMode)
        ? (body.mode as AiAssistMode)
        : 'idea';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }

    // Studio-saved overrides (per request) — fall back to env defaults
    const reqBase = parseSafeOllamaBase(body.ollama?.baseUrl);
    if (!reqBase) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    const rawModel = body.ollama?.model ?? OLLAMA_MODEL;
    if (!isValidModelTag(rawModel)) {
      res.status(400).json({ error: 'Invalid Ollama model tag.' });
      return;
    }
    const reqModel = rawModel.trim();
    const reqKeepAlive =
      typeof body.ollama?.keepAlive === 'string' && body.ollama.keepAlive.trim()
        ? body.ollama.keepAlive.trim()
        : process.env.OLLAMA_KEEP_ALIVE || '24h';
    const reqNumPredict =
      typeof body.ollama?.numPredict === 'number' && body.ollama.numPredict > 0
        ? Math.floor(body.ollama.numPredict)
        : Number(process.env.OLLAMA_NUM_PREDICT || 4096);

    if (!(await ollamaAvailable(reqBase))) {
      res.status(503).json({
        error: `Ollama is not reachable at ${reqBase}. Start it with: ollama serve`,
      });
      return;
    }

    const specMode = normalizeCqnlSpecMode(body.ollama?.specMode, body.ollama?.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(body.ollama?.selectedSpecStage, mode);
    const customContextBlock = sanitizeCustomContextBlock(body.ollama?.customContextBlock);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      sendCqnlSpec: specMode !== 'none',
      customContextBlock,
    });

    const ctx = (body.context ?? {}) as Record<string, unknown>;
    const userInput = buildAiUserPrompt(mode, prompt, ctx);

    try {
      const text = await callOllama(systemPrompt, userInput, {
        base: reqBase,
        model: reqModel,
        keepAlive: reqKeepAlive,
        numPredict: reqNumPredict,
      });
      let parsed: unknown;
      try {
        parsed = extractJson(text);
      } catch (e) {
        res.status(502).json({
          error: 'Ollama returned non-JSON output.',
          raw: text.slice(0, 800),
          detail: e instanceof Error ? e.message : String(e),
          hint: 'Try a stronger instruct model (e.g. qwen2.5-coder:7b, llama3.2) or re-run; local models sometimes add prose.',
        });
        return;
      }
      res.json({ ok: true, mode, model: reqModel, data: parsed });
    } catch (err) {
      const e = err as { status?: number; message?: string };
      const status = typeof e.status === 'number' ? e.status : 502;
      res.status(status).json({
        error: e.message || 'Ollama request failed.',
      });
    }
  });

  // Streaming NDJSON AI proxy — emits live `thinking` and `token` deltas as Ollama computes.
  app.post('/api/mc5d/ai-stream', async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = (req.body ?? {}) as {
      mode?: AiAssistMode;
      prompt?: string;
      think?: boolean;
      context?: Record<string, unknown>;
      ollama?: {
        baseUrl?: string;
        model?: string;
        keepAlive?: string;
        numPredict?: number;
        specMode?: CqnlSpecMode;
        selectedSpecStage?: CqnlAiMode;
        sendCqnlSpec?: boolean;
        customContextBlock?: unknown;
      };
    };

    const mode: AiAssistMode =
      typeof body.mode === 'string' && ALLOWED_AI_MODES.has(body.mode as AiAssistMode)
        ? (body.mode as AiAssistMode)
        : 'idea';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }

    const reqBase = parseSafeOllamaBase(body.ollama?.baseUrl);
    if (!reqBase) {
      res.status(400).json({ error: 'Invalid Ollama base URL.' });
      return;
    }
    const rawModel = body.ollama?.model ?? OLLAMA_MODEL;
    if (!isValidModelTag(rawModel)) {
      res.status(400).json({ error: 'Invalid Ollama model tag.' });
      return;
    }
    const reqModel = rawModel.trim();
    const reqKeepAlive =
      typeof body.ollama?.keepAlive === 'string' && body.ollama.keepAlive.trim()
        ? body.ollama.keepAlive.trim()
        : process.env.OLLAMA_KEEP_ALIVE || '24h';
    const reqNumPredict =
      typeof body.ollama?.numPredict === 'number' && body.ollama.numPredict > 0
        ? Math.floor(body.ollama.numPredict)
        : Number(process.env.OLLAMA_NUM_PREDICT || 4096);

    if (!(await ollamaAvailable(reqBase))) {
      res.status(503).json({
        error: `Ollama is not reachable at ${reqBase}. Start it with: ollama serve`,
      });
      return;
    }

    const specMode = normalizeCqnlSpecMode(body.ollama?.specMode, body.ollama?.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(body.ollama?.selectedSpecStage, mode);
    const customContextBlock = sanitizeCustomContextBlock(body.ollama?.customContextBlock);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      sendCqnlSpec: specMode !== 'none',
      customContextBlock,
    });

    const ctx = (body.context ?? {}) as Record<string, unknown>;
    const userInput = buildAiUserPrompt(mode, prompt, ctx);
    const visionImg = mode === 'visual_verify' ? sanitizeBase64Image(ctx.fbImageBase64) : null;
    const wantThink = body.think !== false;

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvt = (obj: Record<string, unknown>) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(obj)}\n`);
    };

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const t0 = Date.now();
    writeEvt({ type: 'start', mode, model: reqModel, base: reqBase });

    const doFetch = async (includeThink: boolean) => {
      const userMsg: Record<string, unknown> = { role: 'user', content: userInput };
      if (visionImg) userMsg.images = [visionImg];
      const payload: Record<string, unknown> = {
        model: reqModel,
        stream: true,
        format: 'json',
        keep_alive: reqKeepAlive,
        options: {
          temperature: 0.2,
          num_predict: Number.isFinite(reqNumPredict) && reqNumPredict > 0 ? reqNumPredict : 4096,
        },
        messages: [{ role: 'system', content: systemPrompt }, userMsg],
      };
      if (includeThink) payload.think = true;
      return fetch(`${reqBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    };

    try {
      let upstream = await doFetch(wantThink);
      // Gracefully retry without `think` flag on older Ollama builds/models
      if (!upstream.ok && wantThink && upstream.status === 400) {
        const errText = await upstream.text().catch(() => '');
        if (/think/i.test(errText)) {
          upstream = await doFetch(false);
        } else {
          writeEvt({ type: 'error', status: 400, error: errText.slice(0, 300) || 'Ollama rejected request.' });
          res.end();
          return;
        }
      }

      if (!upstream.ok || !upstream.body) {
        const errText = await upstream.text().catch(() => '');
        writeEvt({
          type: 'error',
          status: upstream.status,
          error: `Ollama error ${upstream.status}: ${errText.slice(0, 300)}`,
        });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let thinkingAcc = '';
      let contentAcc = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const chunk = JSON.parse(trimmed) as {
              message?: { content?: string; thinking?: string };
              response?: string;
              error?: string;
            };
            if (chunk.error) {
              writeEvt({ type: 'error', error: chunk.error });
              res.end();
              return;
            }
            const th = chunk.message?.thinking;
            if (typeof th === 'string' && th) {
              thinkingAcc += th;
              writeEvt({ type: 'thinking', text: th });
            }
            const tok = chunk.message?.content ?? chunk.response;
            if (typeof tok === 'string' && tok) {
              contentAcc += tok;
              writeEvt({ type: 'token', text: tok });
            }
          } catch {
            /* ignore partial line */
          }
        }
      }

      if (controller.signal.aborted) {
        res.end();
        return;
      }

      let parsed: unknown;
      try {
        parsed = extractJson(contentAcc);
      } catch (e) {
        writeEvt({
          type: 'error',
          status: 502,
          error: `Ollama returned non-JSON output: ${e instanceof Error ? e.message : String(e)}`,
        });
        res.end();
        return;
      }

      writeEvt({
        type: 'done',
        mode,
        model: reqModel,
        data: parsed,
        thinking: thinkingAcc.slice(0, 8000),
        raw: contentAcc.slice(0, 2000),
        durationMs: Date.now() - t0,
      });
      res.end();
    } catch (err) {
      if (!controller.signal.aborted) {
        writeEvt({
          type: 'error',
          status: 502,
          error: err instanceof Error ? err.message : 'Ollama stream failed.',
        });
      }
      if (!res.writableEnded) res.end();
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const rootDir = path.resolve(process.cwd());
  const publicDir = path.resolve(rootDir, 'public');
  const distDir = path.resolve(rootDir, 'dist');

  const ROOT_DOC_ALLOWLIST = new Set([
    'README.md',
    'COAUTHOR.md',
    'CORNERSTONE_5D.md',
    'EMIT_T_SPINE.md',
    'GENERATOR_TTT_DIAL_2P.md',
    'OLLAMA.md',
    'QT_T_TYPEMAP.md',
    'STUDENT_SELF.md',
    'STUDIO_OLLAMA_UI.md',
    'slice-manifest.json',
    'SHA256SUMS.txt',
  ]);

  const MIME_BY_EXT: Record<string, string> = {
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.gz': 'application/gzip',
    '.hpp': 'text/plain; charset=utf-8',
    '.cpp': 'text/plain; charset=utf-8',
    '.asm': 'text/plain; charset=utf-8',
    '.lisp': 'text/plain; charset=utf-8',
    '.ini': 'text/plain; charset=utf-8',
  };

  function resolveConfinedFile(baseDir: string, relPath: string): string | null {
    let decoded: string;
    try {
      decoded = decodeURIComponent(relPath);
    } catch {
      return null;
    }
    if (!decoded || decoded.includes('\0')) return null;
    const normalized = decoded.replace(/^\/+/, '');
    if (!normalized) return null;
    const resolved = path.resolve(baseDir, normalized);
    if (!resolved.startsWith(baseDir + path.sep)) return null;
    return resolved;
  }

  function sendDirectMirror(
    res: express.Response,
    absPath: string,
    opts?: { attachment?: boolean }
  ): void {
    const ext = absPath.endsWith('.tar.gz')
      ? '.gz'
      : path.extname(absPath).toLowerCase();
    const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (opts?.attachment) {
      const safeName = path.basename(absPath).replace(/[^A-Za-z0-9._-]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.status(200).sendFile(absPath);
  }

  // Expose machine-readable Markdown/text alternates via HTTP Link headers on HTML entrypoints
  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (req.path === '/' || req.path === '/index.html') {
        res.setHeader(
          'Link',
          [
            '</llms.txt>; rel="alternate"; type="text/plain"; title="LLM entry map (llms.txt)"',
            '</README.md>; rel="alternate"; type="text/markdown"; title="Repository README"',
            '</doc/>; rel="alternate"; type="text/html"; title="No-JS documentation index"',
          ].join(', ')
        );
      }
    }
    next();
  });

  // Direct text/Markdown/manifest mirrors (never SPA soft-404 fallbacks)
  app.get('/llms.txt', (_req, res) => {
    const file = path.resolve(publicDir, 'llms.txt');
    if (!fs.existsSync(file)) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('llms.txt not found');
      return;
    }
    sendDirectMirror(res, file);
  });

  app.get(/^\/([A-Za-z0-9_.-]+\.(?:md|txt|json))$/, (req, res, next) => {
    const filename = req.params[0];
    if (ROOT_DOC_ALLOWLIST.has(filename)) {
      const file = resolveConfinedFile(rootDir, filename);
      if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
        sendDirectMirror(res, file);
        return;
      }
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send(`${filename} not found`);
      return;
    }
    // Let Vite/dist handle other public assets like manifest.webmanifest; real 404 for unknown *.md/*.txt
    if (filename.endsWith('.md') || filename.endsWith('.txt')) {
      const pubFile = resolveConfinedFile(publicDir, filename);
      if (pubFile && fs.existsSync(pubFile) && fs.statSync(pubFile).isFile()) {
        sendDirectMirror(res, pubFile);
        return;
      }
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send(`${filename} not found`);
      return;
    }
    next();
  });

  app.get(/^\/doc(?:\/(.*))?$/, (req, res) => {
    const sub = (req.params[0] || 'index.html').replace(/^\/+/, '') || 'index.html';
    const docBase = path.resolve(publicDir, 'doc');
    const file = resolveConfinedFile(docBase, sub);
    if (!file || !fs.existsSync(file)) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Documentation path not found');
      return;
    }
    const stat = fs.statSync(file);
    if (stat.isDirectory()) {
      const idx = path.join(file, 'index.html');
      if (fs.existsSync(idx)) {
        sendDirectMirror(res, idx);
        return;
      }
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Directory index not found');
      return;
    }
    sendDirectMirror(res, file);
  });

  app.get(/^\/assets\/aistudio\/(.+)$/, (req, res) => {
    const assetsBase = path.resolve(publicDir, 'assets', 'aistudio');
    const file = resolveConfinedFile(assetsBase, req.params[0]);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Asset not found');
      return;
    }
    sendDirectMirror(res, file);
  });

  app.get(/^\/downloads\/(.+)$/, (req, res) => {
    const dlBase = path.resolve(publicDir, 'downloads');
    const file = resolveConfinedFile(dlBase, req.params[0]);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.status(404).setHeader('X-Content-Type-Options', 'nosniff').type('text/plain').send('Download artifact not found');
      return;
    }
    sendDirectMirror(res, file, { attachment: file.endsWith('.tar.gz') });
  });

  if (isProd && fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff');
        },
      })
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CQNL Studio (Ollama) running on http://localhost:${PORT}`);
    console.log(`  model=${OLLAMA_MODEL}  base=${OLLAMA_BASE}`);
    console.log(`  AI route timeout: none (local overnight-safe)`);
  });
  // Node HTTP server: no request / headers timeout on long Ollama generations
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.timeout = 0;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
