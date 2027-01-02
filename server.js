// server.ts
import dotenv from "dotenv";
import express from "express";
import fs3 from "fs";
import path3 from "path";
import { fileURLToPath } from "url";

// server/config.ts
import { execFileSync } from "child_process";
import os from "os";

// src/engine/thinking_extract.ts
var OPEN_TAGS = ["<think>", "<thought>", "<reasoning>"];
var CLOSE_TAGS = ["</think>", "</thought>", "</reasoning>"];
var MAX_THINKING_BUFFER_CHARS = 65536;
function extractChunkThinking(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const obj = chunk;
  const msg = obj.message && typeof obj.message === "object" ? obj.message : void 0;
  const candidates = [
    msg?.thinking,
    msg?.reasoning,
    msg?.reasoning_content,
    obj.thinking,
    obj.reasoning,
    obj.reasoning_content
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.length > 0) {
      return c;
    }
  }
  return "";
}
function extractInlineThinkingFromText(raw) {
  if (!raw) {
    return { thinking: "", content: "", foundInlineTag: false };
  }
  const thinkingParts = [];
  let foundInlineTag = false;
  let remaining = raw.replace(
    /<(think|thought|reasoning)>([\s\S]*?)<\/\1>/gi,
    (_m, _tag, inner) => {
      foundInlineTag = true;
      if (inner.trim()) thinkingParts.push(inner.trim());
      return "";
    }
  );
  const unclosedMatch = remaining.match(/<(think|thought|reasoning)>([\s\S]*)$/i);
  if (unclosedMatch && typeof unclosedMatch.index === "number") {
    foundInlineTag = true;
    const inner = unclosedMatch[2] ?? "";
    if (inner.trim()) thinkingParts.push(inner.trim());
    remaining = remaining.slice(0, unclosedMatch.index);
  }
  return {
    thinking: thinkingParts.join("\n\n").slice(0, MAX_THINKING_BUFFER_CHARS),
    content: remaining.trim(),
    foundInlineTag
  };
}
function createStreamingThinkExtractor() {
  let inThink = false;
  let activeCloseTag = "</think>";
  let pending = "";
  let detectedInline = false;
  const findNextOpenTag = (s) => {
    const lower = s.toLowerCase();
    let bestIdx = -1;
    let bestOpenLen = 0;
    let bestClose = "</think>";
    for (let i = 0; i < OPEN_TAGS.length; i += 1) {
      const idx = lower.indexOf(OPEN_TAGS[i]);
      if (idx >= 0 && (bestIdx < 0 || idx < bestIdx)) {
        bestIdx = idx;
        bestOpenLen = OPEN_TAGS[i].length;
        bestClose = CLOSE_TAGS[i];
      }
    }
    return bestIdx >= 0 ? { index: bestIdx, openLen: bestOpenLen, closeTag: bestClose } : null;
  };
  const trailingPartialTagLength = (s, tags) => {
    const lower = s.toLowerCase();
    const maxLen = Math.max(...tags.map((t) => t.length)) - 1;
    const checkStart = Math.max(0, lower.length - maxLen);
    for (let i = checkStart; i < lower.length; i += 1) {
      const suffix = lower.slice(i);
      if (tags.some((t) => t.startsWith(suffix))) {
        return suffix.length;
      }
    }
    return 0;
  };
  const push = (chunk) => {
    if (!chunk) {
      return { thinkingDelta: "", contentDelta: "", sawInlineTag: detectedInline };
    }
    pending += chunk;
    let thinkingDelta = "";
    let contentDelta = "";
    while (pending.length > 0) {
      if (!inThink) {
        const hit = findNextOpenTag(pending);
        if (hit) {
          if (hit.index > 0) contentDelta += pending.slice(0, hit.index);
          pending = pending.slice(hit.index + hit.openLen);
          inThink = true;
          activeCloseTag = hit.closeTag;
          detectedInline = true;
          continue;
        }
        const hold = trailingPartialTagLength(pending, OPEN_TAGS);
        if (hold < pending.length) {
          contentDelta += pending.slice(0, pending.length - hold);
          pending = pending.slice(pending.length - hold);
        }
        break;
      } else {
        const lower = pending.toLowerCase();
        const closeIdx = lower.indexOf(activeCloseTag);
        if (closeIdx >= 0) {
          if (closeIdx > 0) thinkingDelta += pending.slice(0, closeIdx);
          pending = pending.slice(closeIdx + activeCloseTag.length);
          inThink = false;
          continue;
        }
        const hold = trailingPartialTagLength(pending, [activeCloseTag]);
        if (hold < pending.length) {
          thinkingDelta += pending.slice(0, pending.length - hold);
          pending = pending.slice(pending.length - hold);
        }
        break;
      }
    }
    return { thinkingDelta, contentDelta, sawInlineTag: detectedInline };
  };
  const flush = () => {
    if (!pending) {
      return { thinkingDelta: "", contentDelta: "", sawInlineTag: detectedInline };
    }
    const rest = pending;
    pending = "";
    return inThink ? { thinkingDelta: rest, contentDelta: "", sawInlineTag: detectedInline } : { thinkingDelta: "", contentDelta: rest, sawInlineTag: detectedInline };
  };
  return {
    push,
    flush,
    sawInlineTag: () => detectedInline
  };
}

// server/config.ts
var PORT = Number(process.env.PORT || 3e3);
var OLLAMA_BASE = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
var OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2";
var BLOCKED_METADATA_HOSTS = /* @__PURE__ */ new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "100.100.100.200",
  "fd00:ec2::254",
  "[fd00:ec2::254]"
]);
function parseSafeOllamaBase(raw) {
  if (raw === void 0 || raw === null) return OLLAMA_BASE;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return OLLAMA_BASE;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.search || parsed.hash) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host) return null;
  if (BLOCKED_METADATA_HOSTS.has(host) || host.startsWith("169.254.")) return null;
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.protocol}//${parsed.host}${cleanPath}`;
}
function isValidModelTag(raw) {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s || s.includes("..")) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(s);
}
function detectHostHardware() {
  const cpus = os.cpus();
  const cpuModel = (cpus[0]?.model || `${os.arch()} CPU`).trim().replace(/\s+/g, " ");
  const coreCount = cpus.length || 1;
  const totalRamGb = Math.max(1, Math.round(os.totalmem() / 1024 ** 3));
  const platform = os.platform();
  const arch = os.arch();
  const isAppleSilicon = platform === "darwin" && arch === "arm64";
  let gpuName = isAppleSilicon ? "Apple Silicon Unified GPU" : "None detected (CPU / unknown GPU)";
  let vramGb = isAppleSilicon ? totalRamGb : 0;
  let gpuDetected = isAppleSilicon;
  if (!isAppleSilicon) {
    try {
      const out = execFileSync(
        "nvidia-smi",
        ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
        { timeout: 2e3, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
      ).trim();
      const firstLine = out.split(/\r?\n/)[0]?.trim() || "";
      if (firstLine) {
        const parts = firstLine.split(",");
        const name = parts[0]?.trim() || "NVIDIA GPU";
        const memMib = Number(parts[1]?.trim() || 0);
        gpuName = name;
        vramGb = memMib > 0 ? Math.max(1, Math.round(memMib / 1024)) : 0;
        gpuDetected = true;
      }
    } catch {
    }
  }
  const label = isAppleSilicon ? `Detected \xB7 ${cpuModel} \xB7 ${totalRamGb}GB Unified` : gpuDetected && vramGb > 0 ? `Detected \xB7 ${totalRamGb}GB RAM \xB7 ${gpuName}` : `Detected \xB7 ${coreCount}C \xB7 ${totalRamGb}GB RAM`;
  return {
    label,
    cpuSummary: `${cpuModel} (${coreCount} threads, ${arch})`,
    systemRamGb: totalRamGb,
    vramGb,
    unifiedMemory: isAppleSilicon,
    gpuName,
    platform,
    arch,
    gpuDetected
  };
}
function escapeHtml(raw) {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function sanitizeBase64Image(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^data:image\/(?:png|jpeg|webp);base64,/i, "");
  if (!cleaned || cleaned.length > 28e5) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) return null;
  return cleaned;
}
async function ollamaAvailable(base = OLLAMA_BASE) {
  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3e3) });
    return res.ok;
  } catch {
    return false;
  }
}
function extractJson(text) {
  let candidate = extractInlineThinkingFromText(text).content.trim();
  if (!candidate) throw new Error("Empty model output.");
  const fenceMatch = candidate.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch) candidate = fenceMatch[1].trim();
  candidate = candidate.replace(/^(?:here(?:'s| is)|output|result|json)\s*[:\-]?\s*/i, "");
  try {
    return JSON.parse(candidate);
  } catch {
  }
  const startObj = candidate.indexOf("{");
  const startArr = candidate.indexOf("[");
  let start = -1;
  if (startObj >= 0 && (startArr < 0 || startObj < startArr)) start = startObj;
  else if (startArr >= 0) start = startArr;
  if (start < 0) throw new Error("No JSON object/array found in model output.");
  const slice = candidate.slice(start);
  const open = slice[0];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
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
  const attempts = [];
  if (end > 0) attempts.push(slice.slice(0, end));
  attempts.push(slice);
  for (let len = slice.length; len > 1; len--) {
    attempts.push(slice.slice(0, len));
  }
  let lastErr;
  const seen = /* @__PURE__ */ new Set();
  for (const a of attempts) {
    if (seen.has(a)) continue;
    seen.add(a);
    try {
      return JSON.parse(a);
    } catch (e) {
      lastErr = e;
    }
  }
  for (const a of attempts.slice(0, 3)) {
    const repaired = a.replace(/,\s*([}\]])/g, "$1").replace(/'/g, '"');
    try {
      return JSON.parse(repaired);
    } catch (e) {
      lastErr = e;
    }
  }
  const hint = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(`Failed to parse JSON from model output (${hint}).`);
}
async function callOllamaWithThinking(system, user, opts) {
  const base = (opts?.base || OLLAMA_BASE).replace(/\/$/, "");
  const model = (opts?.model || OLLAMA_MODEL).trim() || OLLAMA_MODEL;
  const numPredict = opts?.numPredict ?? Number(process.env.OLLAMA_NUM_PREDICT || 4096);
  const keepAlive = opts?.keepAlive || process.env.OLLAMA_KEEP_ALIVE || "24h";
  const wantThinking = opts?.enableThinking !== false;
  const postChat = (withThink) => {
    const bodyObj = {
      model,
      stream: false,
      format: "json",
      keep_alive: keepAlive,
      options: {
        temperature: 0.2,
        num_predict: Number.isFinite(numPredict) && numPredict > 0 ? numPredict : 4096
      },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ]
    };
    if (withThink) {
      bodyObj.think = true;
    }
    return fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyObj)
    });
  };
  let usedThinkFallback = false;
  let res = await postChat(wantThinking);
  if (!res.ok && wantThinking && res.status === 400) {
    const errText = await res.text().catch(() => "");
    if (/think/i.test(errText)) {
      usedThinkFallback = true;
      res = await postChat(false);
    } else {
      throw Object.assign(new Error(`Ollama error ${res.status}: ${errText.slice(0, 300)}`), {
        status: res.status
      });
    }
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw Object.assign(new Error(`Ollama error ${res.status}: ${body.slice(0, 300)}`), {
      status: res.status >= 400 && res.status < 600 ? res.status : 502
    });
  }
  const payload = await res.json();
  const nativeThinking = extractChunkThinking(payload);
  const rawContent = payload.message?.content ?? payload.response ?? "";
  const inlineParsed = extractInlineThinkingFromText(rawContent);
  const combinedThinking = [nativeThinking, inlineParsed.thinking].filter(Boolean).join("\n\n").slice(0, MAX_THINKING_BUFFER_CHARS);
  const text = inlineParsed.content || rawContent;
  if (!text.trim()) {
    throw Object.assign(new Error("Ollama returned an empty response."), { status: 502 });
  }
  const thinkingStatus = !wantThinking ? "disabled" : nativeThinking ? "native" : inlineParsed.foundInlineTag ? "inline_tag" : usedThinkFallback ? "unsupported_fallback" : "not_emitted";
  return {
    text,
    thinking: combinedThinking,
    thinkingStatus
  };
}

// server/routes/devfb.ts
var ALLOWED_INPUT_TYPES = /* @__PURE__ */ new Set([
  "mousemove",
  "mousedown",
  "mouseup",
  "click",
  "wheel",
  "keydown",
  "keyup"
]);
function renderDevFbWrapperHtml(frame) {
  const title = escapeHtml(frame?.appName || "CQNL /dev/fb Live Surface");
  const w = Math.max(64, Math.min(800, frame?.width || 240));
  const h = Math.max(64, Math.min(800, frame?.height || 240));
  const driver = escapeHtml(frame?.driver || "ST7789 / Virtual");
  const isRound = frame?.shape === "round";
  const radius = isRound ? "50%" : "10px";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} \u2014 /dev/fb HTTP Wrapper</title>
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
    <span style="color:#64748b">\xB7 ${driver} (${w}\xD7${h}${isRound ? " round" : ""})</span>
    <button class="btn" id="btnRefresh" type="button">Refresh (R)</button>
    <button class="btn" id="btnGrid" type="button">Grid (G)</button>
    <button class="btn" id="btnPause" type="button">Pause (P)</button>
  </div>
  <div class="wrap">
    <canvas id="fb" width="${w}" height="${h}" tabindex="0" aria-label="/dev/fb interactive canvas"></canvas>
  </div>
  <div class="meta" id="meta">Waiting for /api/devfb/state\u2026</div>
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
          metaEl.textContent = (latestState.appName || 'CQNL') + ' \xB7 ' + (latestState.width || ${w}) + 'x' + (latestState.height || ${h}) + ' \xB7 widgets=' + ((latestState.widgets || []).length) + ' \xB7 CRC=' + (latestState.checksumHex || 'n/a') + ' \xB7 inputs=' + (latestState.inputCount || 0);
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
function registerDevFbRoutes(app) {
  let latestDevFbFrame = null;
  const devFbInputs = [];
  let devFbInputSeq = 0;
  app.post("/api/devfb/frame", (req, res) => {
    const body = req.body ?? {};
    const width = Math.max(64, Math.min(800, Number(body.width) || 240));
    const height = Math.max(64, Math.min(800, Number(body.height) || 240));
    const widgets = Array.isArray(body.widgets) ? body.widgets.slice(0, 32).map((w) => {
      const wo = w ?? {};
      return {
        id: String(wo.id ?? "").slice(0, 48),
        qtClass: String(wo.qtClass ?? "QLabel").slice(0, 32),
        label: String(wo.label ?? "").slice(0, 64),
        value: String(wo.value ?? "").slice(0, 64),
        x: Number.isFinite(Number(wo.x)) ? Math.round(Number(wo.x)) : 0,
        y: Number.isFinite(Number(wo.y)) ? Math.round(Number(wo.y)) : 0,
        w: Number.isFinite(Number(wo.w)) ? Math.round(Number(wo.w)) : 40,
        h: Number.isFinite(Number(wo.h)) ? Math.round(Number(wo.h)) : 24,
        accent: typeof wo.accent === "string" ? wo.accent.slice(0, 24) : void 0,
        partId: typeof wo.partId === "string" ? wo.partId.slice(0, 40) : void 0
      };
    }) : [];
    const safeB64 = sanitizeBase64Image(body.pngDataUrl);
    latestDevFbFrame = {
      appName: String(body.appName ?? "CQNL App").slice(0, 64),
      chip: String(body.chip ?? "esp32_s3").slice(0, 24),
      profile: String(body.profile ?? "st7789_240").slice(0, 32),
      driver: String(body.driver ?? "ST7789").slice(0, 32),
      shape: body.shape === "round" ? "round" : "rect",
      width,
      height,
      bpp: Number(body.bpp) === 1 ? 1 : 16,
      checksumHex: String(body.checksumHex ?? "").slice(0, 20),
      displayValue: String(body.displayValue ?? "").slice(0, 64),
      widgets,
      pngBuffer: safeB64 ? Buffer.from(safeB64, "base64") : void 0,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    res.json({ ok: true, url: "/api/devfb", hasPng: Boolean(latestDevFbFrame.pngBuffer) });
  });
  app.get("/api/devfb", (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.send(renderDevFbWrapperHtml(latestDevFbFrame));
  });
  app.get("/api/devfb/fb1.png", (_req, res) => {
    if (!latestDevFbFrame?.pngBuffer) {
      res.status(404).json({ error: "No /dev/fb1 PNG snapshot published yet." });
      return;
    }
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.send(latestDevFbFrame.pngBuffer);
  });
  app.get("/api/devfb/state", (_req, res) => {
    res.json({
      ok: true,
      appName: latestDevFbFrame?.appName ?? "CQNL App",
      chip: latestDevFbFrame?.chip ?? "esp32_s3",
      profile: latestDevFbFrame?.profile ?? "st7789_240",
      driver: latestDevFbFrame?.driver ?? "ST7789",
      shape: latestDevFbFrame?.shape ?? "rect",
      width: latestDevFbFrame?.width ?? 240,
      height: latestDevFbFrame?.height ?? 240,
      bpp: latestDevFbFrame?.bpp ?? 16,
      checksumHex: latestDevFbFrame?.checksumHex ?? "",
      displayValue: latestDevFbFrame?.displayValue ?? "",
      widgets: latestDevFbFrame?.widgets ?? [],
      hasPng: Boolean(latestDevFbFrame?.pngBuffer),
      updatedAt: latestDevFbFrame?.updatedAt ?? null,
      inputCount: devFbInputs.length,
      recentInputs: devFbInputs.slice(0, 12)
    });
  });
  app.post("/api/devfb/input", (req, res) => {
    const body = req.body ?? {};
    const type = typeof body.type === "string" && ALLOWED_INPUT_TYPES.has(body.type) ? body.type : "";
    if (!type) {
      res.status(400).json({ error: "Invalid input event type." });
      return;
    }
    devFbInputSeq += 1;
    const evt = {
      seq: devFbInputSeq,
      type,
      x: Number.isFinite(Number(body.x)) ? Math.round(Number(body.x)) : void 0,
      y: Number.isFinite(Number(body.y)) ? Math.round(Number(body.y)) : void 0,
      button: Number.isFinite(Number(body.button)) ? Math.round(Number(body.button)) : void 0,
      buttons: Number.isFinite(Number(body.buttons)) ? Math.round(Number(body.buttons)) : void 0,
      dy: Number.isFinite(Number(body.dy)) ? Math.round(Number(body.dy)) : void 0,
      key: typeof body.key === "string" ? body.key.slice(0, 24) : void 0,
      code: typeof body.code === "string" ? body.code.slice(0, 32) : void 0,
      ts: (/* @__PURE__ */ new Date()).toISOString()
    };
    devFbInputs.unshift(evt);
    if (devFbInputs.length > 50) devFbInputs.pop();
    res.json({ ok: true, seq: evt.seq, evt });
  });
  app.get("/api/devfb/input", (_req, res) => {
    res.json({ ok: true, events: devFbInputs });
  });
}

// server/routes/esp32_flash.ts
import {
  execFile as nodeExecFile,
  spawn as nodeSpawn
} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
var ALLOWED_BAUD_RATES = [
  9600,
  19200,
  38400,
  57600,
  115200,
  230400,
  460800,
  921600
];
var ALLOWED_BUILD_EXTENSIONS = /* @__PURE__ */ new Set([
  ".ini",
  ".h",
  ".hpp",
  ".c",
  ".cpp",
  ".ino",
  ".lisp",
  ".asm",
  ".csv",
  ".json",
  ".md",
  ".txt"
]);
var PORT_REGEX = /^(?:\/dev\/tty(?:USB|ACM|S)\d+|\/dev\/cu\.[\w.-]+|COM\d{1,3})$/;
var ENV_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
var PROJECT_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
var MAX_FILES = 256;
var MAX_FILE_BYTES = 2 * 1024 * 1024;
function defaultExecFile(cmd, args, opts) {
  return new Promise((resolve) => {
    nodeExecFile(
      cmd,
      args,
      {
        cwd: opts?.cwd,
        timeout: opts?.timeoutMs ?? 8e3,
        shell: false,
        maxBuffer: 2 * 1024 * 1024
      },
      (err, stdout, stderr) => {
        if (err) {
          const code = typeof err.code === "number" ? err.code : 1;
          resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? err.message), exitCode: code });
        } else {
          resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? ""), exitCode: 0 });
        }
      }
    );
  });
}
function defaultScanDevPorts() {
  if (process.platform === "win32") return [];
  try {
    return fs.readdirSync("/dev").filter((name) => /^(?:ttyUSB\d+|ttyACM\d+|cu\.usb[\w.-]*|cu\.SLAB[\w.-]*|cu\.wchusbserial[\w.-]*)$/.test(name)).map((name) => `/dev/${name}`).sort();
  } catch {
    return [];
  }
}
var DEFAULT_DEPS = {
  execFile: defaultExecFile,
  spawn: (cmd, args, opts) => nodeSpawn(cmd, args, { cwd: opts.cwd, shell: false, stdio: ["pipe", "pipe", "pipe"] }),
  scanDevPorts: defaultScanDevPorts,
  existsSync: (p) => fs.existsSync(p)
};
function validateSerialPort(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return PORT_REGEX.test(trimmed) ? trimmed : null;
}
function validatePioEnv(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return ENV_REGEX.test(trimmed) ? trimmed : null;
}
function validateBaudRate(raw) {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number.parseInt(raw, 10) : NaN;
  return ALLOWED_BAUD_RATES.includes(num) ? num : null;
}
function sanitizeProjectId(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("/") || trimmed.includes("\\")) return null;
  return PROJECT_ID_REGEX.test(trimmed) ? trimmed : null;
}
function detectEsp32ChipFromHwid(hwid, description = "") {
  const hay = `${hwid} ${description}`.toUpperCase();
  if (hay.includes("303A:1001") || hay.includes("ESP32-S3")) return "ESP32-S3 (Native USB)";
  if (hay.includes("303A:0002") || hay.includes("ESP32-S2")) return "ESP32-S2 (Native USB)";
  if (hay.includes("ESP32-C6")) return "ESP32-C6";
  if (hay.includes("ESP32-C3")) return "ESP32-C3";
  if (hay.includes("10C4:EA60") || hay.includes("CP210")) return "ESP32 / CP210x UART";
  if (hay.includes("1A86:7523") || hay.includes("1A86:55D4") || hay.includes("CH340") || hay.includes("CH9102")) {
    return "ESP32 / CH34x UART";
  }
  if (hay.includes("0403:6001") || hay.includes("FTDI")) return "ESP32 / FTDI UART";
  if (hay.includes("303A:")) return "ESP32* (Espressif USB)";
  return "Unknown USB Serial";
}
function parsePioMemoryUsage(output) {
  const parseLine = (label) => {
    const re = new RegExp(`${label}:\\s*\\[[=\\s]*\\]\\s*([0-9.]+)%\\s*\\(used\\s*(\\d+)\\s*bytes\\s*from\\s*(\\d+)\\s*bytes\\)`, "i");
    const m = output.match(re);
    if (!m) return null;
    return {
      percent: Number.parseFloat(m[1]),
      usedBytes: Number.parseInt(m[2], 10),
      totalBytes: Number.parseInt(m[3], 10)
    };
  };
  return {
    ram: parseLine("RAM"),
    flash: parseLine("Flash")
  };
}
function parseUploadProgressPercent(line) {
  const m = line.match(/Writing at 0x[0-9a-fA-F]+\.{0,3}\s*\((\d{1,3})\s*%\)/);
  if (!m) return null;
  const pct = Number.parseInt(m[1], 10);
  return Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : null;
}
function writeProjectFilesSafely(buildRoot, projectId, files) {
  const safeId = sanitizeProjectId(projectId);
  if (!safeId) throw new Error("Invalid projectId (must match ^[A-Za-z0-9_-]{1,64}$).");
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("At least one project file is required.");
  }
  if (files.length > MAX_FILES) {
    throw new Error(`Too many files (max ${MAX_FILES}).`);
  }
  const rootResolved = path.resolve(buildRoot);
  const projectDir = path.resolve(rootResolved, safeId);
  if (!projectDir.startsWith(rootResolved + path.sep)) {
    throw new Error("Resolved project directory escapes build root.");
  }
  fs.mkdirSync(projectDir, { recursive: true });
  let writtenCount = 0;
  for (const file of files) {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string") {
      throw new Error("Each file entry must include string path and content.");
    }
    const rel = file.path.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!rel || rel.includes("\0") || rel.split("/").includes("..")) {
      throw new Error(`Rejected unsafe file path: ${file.path}`);
    }
    const ext = path.extname(rel).toLowerCase();
    if (!ALLOWED_BUILD_EXTENSIONS.has(ext)) {
      throw new Error(`Disallowed file extension for build workspace: ${ext || "(none)"}`);
    }
    if (Buffer.byteLength(file.content, "utf8") > MAX_FILE_BYTES) {
      throw new Error(`File exceeds ${MAX_FILE_BYTES} bytes limit: ${rel}`);
    }
    const target = path.resolve(projectDir, rel);
    if (!target.startsWith(projectDir + path.sep)) {
      throw new Error(`Path traversal rejected: ${file.path}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, "utf8");
    writtenCount += 1;
  }
  return { projectDir, writtenCount };
}
function findBuiltBinaries(projectDir, env) {
  const out = [];
  const pioBuildDir = path.join(projectDir, ".pio", "build", env);
  if (!fs.existsSync(pioBuildDir)) return out;
  for (const name of ["bootloader.bin", "partitions.bin", "firmware.bin"]) {
    const abs = path.join(pioBuildDir, name);
    if (fs.existsSync(abs)) {
      out.push(path.relative(projectDir, abs).replace(/\\/g, "/"));
    }
  }
  return out;
}
function initSse(res) {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  return (event, data) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
  };
}
async function resolveBinaryPath(cmd, deps) {
  const locator = process.platform === "win32" ? "where" : "which";
  const r = await deps.execFile(locator, [cmd], { timeoutMs: 3e3 });
  if (r.exitCode !== 0) return null;
  const firstLine = r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return firstLine ?? null;
}
async function probeToolchain(deps) {
  const specs = [
    {
      id: "pio",
      label: "PlatformIO CLI",
      candidates: [{ cmd: "pio", verArgs: ["--version"] }],
      installHint: "pip install platformio"
    },
    {
      id: "arduino-cli",
      label: "Arduino CLI",
      candidates: [{ cmd: "arduino-cli", verArgs: ["version"] }],
      installHint: "brew install arduino-cli (or see arduino.github.io/arduino-cli)"
    },
    {
      id: "esptool",
      label: "esptool.py",
      candidates: [
        { cmd: "esptool.py", verArgs: ["version"] },
        { cmd: "esptool", verArgs: ["version"] }
      ],
      installHint: "pip install esptool"
    },
    {
      id: "idf.py",
      label: "ESP-IDF",
      candidates: [{ cmd: "idf.py", verArgs: ["--version"] }],
      installHint: "Source ESP-IDF export.sh from docs.espressif.com"
    },
    {
      id: "python3",
      label: "Python 3",
      candidates: [{ cmd: "python3", verArgs: ["--version"] }],
      installHint: "Install Python 3.9+ from python.org"
    }
  ];
  const results = [];
  for (const spec of specs) {
    let found = null;
    for (const c of spec.candidates) {
      const resolvedPath = await resolveBinaryPath(c.cmd, deps);
      if (!resolvedPath) continue;
      const verRes = await deps.execFile(c.cmd, c.verArgs, { timeoutMs: 4e3 });
      const verLine = `${verRes.stdout}
${verRes.stderr}`.split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? null;
      found = {
        id: spec.id,
        label: spec.label,
        available: true,
        command: c.cmd,
        resolvedPath,
        version: verLine,
        installHint: spec.installHint
      };
      break;
    }
    results.push(
      found ?? {
        id: spec.id,
        label: spec.label,
        available: false,
        command: spec.candidates[0].cmd,
        resolvedPath: null,
        version: null,
        installHint: spec.installHint
      }
    );
  }
  return results;
}
async function enumerateSerialPorts(deps) {
  const pioRes = await deps.execFile("pio", ["device", "list", "--json-output"], { timeoutMs: 5e3 });
  if (pioRes.exitCode === 0 && pioRes.stdout.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(pioRes.stdout);
      const ports2 = parsed.filter((item) => typeof item.port === "string" && validateSerialPort(item.port)).map((item) => {
        const port = item.port;
        const desc = item.description ?? "USB Serial Device";
        const hwid = item.hwid ?? "";
        return {
          port,
          description: desc,
          hwid,
          chipFamily: detectEsp32ChipFromHwid(hwid, desc)
        };
      });
      return { source: "pio", ports: ports2 };
    } catch {
    }
  }
  const ardRes = await deps.execFile("arduino-cli", ["board", "list", "--format", "json"], { timeoutMs: 5e3 });
  if (ardRes.exitCode === 0 && ardRes.stdout.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(ardRes.stdout);
      const ports2 = parsed.filter((item) => item.port?.address && validateSerialPort(item.port.address)).map((item) => {
        const addr = item.port.address;
        const vid = item.port?.properties?.vid ?? "";
        const pid = item.port?.properties?.pid ?? "";
        const hwid = vid || pid ? `USB VID:PID=${vid}:${pid}` : "";
        const desc = item.port?.label ?? addr;
        return {
          port: addr,
          description: desc,
          hwid,
          chipFamily: detectEsp32ChipFromHwid(hwid, desc)
        };
      });
      return { source: "arduino-cli", ports: ports2 };
    } catch {
    }
  }
  const scanned = deps.scanDevPorts();
  const ports = scanned.filter((p) => validateSerialPort(p)).map((p) => ({
    port: p,
    description: p.includes("ACM") ? "USB CDC Serial" : "USB UART Bridge",
    hwid: "",
    chipFamily: detectEsp32ChipFromHwid("", p)
  }));
  return { source: ports.length > 0 ? "dev-scan" : "none", ports };
}
function attachLineStream(child, onLine) {
  const wire = (readable, streamName) => {
    if (!readable) return;
    let buf = "";
    readable.on("data", (chunk) => {
      buf += chunk.toString();
      const parts = buf.split(/\r?\n/);
      buf = parts.pop() ?? "";
      for (const line of parts) onLine(streamName, line);
    });
    readable.on("end", () => {
      if (buf.length > 0) onLine(streamName, buf);
    });
  };
  wire(child.stdout, "stdout");
  wire(child.stderr, "stderr");
}
function registerEsp32FlashRoutes(app, rootDir = path.resolve(process.cwd()), depsOverride) {
  const deps = { ...DEFAULT_DEPS, ...depsOverride };
  const buildRoot = path.resolve(rootDir, ".build");
  let activeSerial = null;
  const stopActiveSerial = (targetPort) => {
    if (!activeSerial) return false;
    if (targetPort && activeSerial.port !== targetPort) return false;
    const prev = activeSerial;
    activeSerial = null;
    try {
      prev.close();
      prev.child.kill("SIGTERM");
    } catch {
    }
    return true;
  };
  app.get("/api/esp32/toolchain", async (_req, res) => {
    try {
      const tools = await probeToolchain(deps);
      res.json({
        mode: "LOCAL_HOST_HARDWARE",
        platform: process.platform,
        canCompile: tools.some((t) => (t.id === "pio" || t.id === "arduino-cli") && t.available),
        canFlash: tools.some((t) => (t.id === "pio" || t.id === "esptool") && t.available),
        tools
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to probe toolchain." });
    }
  });
  app.get("/api/esp32/ports", async (_req, res) => {
    try {
      const result = await enumerateSerialPorts(deps);
      res.json({
        mode: "LOCAL_HOST_HARDWARE",
        source: result.source,
        activeMonitorPort: activeSerial?.port ?? null,
        ports: result.ports
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list serial ports." });
    }
  });
  app.post("/api/esp32/compile", async (req, res) => {
    const body = req.body ?? {};
    const projectId = sanitizeProjectId(body.projectId ?? "cqnl_app");
    const env = validatePioEnv(body.env ?? "esp32_s3_cqnl");
    if (!projectId) {
      res.status(400).json({ error: "Invalid projectId." });
      return;
    }
    if (!env) {
      res.status(400).json({ error: "Invalid PlatformIO env name." });
      return;
    }
    let projectDir = "";
    try {
      const written = writeProjectFilesSafely(buildRoot, projectId, body.files ?? []);
      projectDir = written.projectDir;
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid project files." });
      return;
    }
    const send = initSse(res);
    send("start", { mode: "LOCAL_HOST_HARDWARE", action: "compile", projectId, env });
    const tools = await probeToolchain(deps);
    const pio = tools.find((t) => t.id === "pio" && t.available);
    const arduinoCli = tools.find((t) => t.id === "arduino-cli" && t.available);
    if (!pio && !arduinoCli) {
      send("log", {
        stream: "stderr",
        line: "No local ESP32 compiler found. Install PlatformIO: pip install platformio"
      });
      send("done", {
        ok: false,
        exitCode: 127,
        error: "PlatformIO CLI (pio) or arduino-cli not found on host.",
        memory: { ram: null, flash: null },
        binaries: []
      });
      res.end();
      return;
    }
    const cmd = pio ? pio.command : arduinoCli.command;
    const args = pio ? ["run", "-e", env] : ["compile", "--fqbn", "esp32:esp32:esp32s3", projectDir];
    send("log", { stream: "stdout", line: `$ ${cmd} ${args.join(" ")}` });
    let fullOutput = "";
    const child = deps.spawn(cmd, args, { cwd: projectDir });
    req.on("close", () => {
      if (!child.killed && child.exitCode === null) {
        try {
          child.kill("SIGTERM");
        } catch {
        }
      }
    });
    attachLineStream(child, (stream, line) => {
      fullOutput += `${line}
`;
      send("log", { stream, line });
    });
    child.on("error", (err) => {
      send("log", { stream: "stderr", line: err.message });
      send("done", {
        ok: false,
        exitCode: 1,
        error: err.message,
        memory: parsePioMemoryUsage(fullOutput),
        binaries: []
      });
      res.end();
    });
    child.on("close", (code) => {
      const exitCode = code ?? 1;
      send("done", {
        ok: exitCode === 0,
        exitCode,
        memory: parsePioMemoryUsage(fullOutput),
        binaries: findBuiltBinaries(projectDir, env)
      });
      res.end();
    });
  });
  app.post("/api/esp32/flash", async (req, res) => {
    const body = req.body ?? {};
    const projectId = sanitizeProjectId(body.projectId ?? "cqnl_app");
    const env = validatePioEnv(body.env ?? "esp32_s3_cqnl");
    const port = validateSerialPort(body.port);
    const baud = validateBaudRate(body.baud ?? 460800);
    const eraseFlash = Boolean(body.eraseFlash);
    if (!projectId) {
      res.status(400).json({ error: "Invalid projectId." });
      return;
    }
    if (!env) {
      res.status(400).json({ error: "Invalid PlatformIO env name." });
      return;
    }
    if (!port) {
      res.status(400).json({ error: "Invalid or disallowed serial port." });
      return;
    }
    if (!baud) {
      res.status(400).json({ error: `Invalid baud rate. Allowed: ${ALLOWED_BAUD_RATES.join(", ")}.` });
      return;
    }
    let projectDir = "";
    if (Array.isArray(body.files) && body.files.length > 0) {
      try {
        const written = writeProjectFilesSafely(buildRoot, projectId, body.files);
        projectDir = written.projectDir;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : "Invalid project files." });
        return;
      }
    } else {
      const candidate = path.resolve(buildRoot, projectId);
      if (!candidate.startsWith(buildRoot + path.sep)) {
        res.status(400).json({ error: "Invalid project path." });
        return;
      }
      projectDir = candidate;
    }
    const releasedMonitor = stopActiveSerial(port);
    const send = initSse(res);
    send("start", {
      mode: "LOCAL_HOST_HARDWARE",
      action: eraseFlash ? "erase_flash" : "flash",
      projectId,
      env,
      port,
      baud,
      releasedMonitor
    });
    if (releasedMonitor) {
      send("log", { stream: "stdout", line: `Paused active serial monitor on ${port} for flashing.` });
    }
    const tools = await probeToolchain(deps);
    const pio = tools.find((t) => t.id === "pio" && t.available);
    const esptool = tools.find((t) => t.id === "esptool" && t.available);
    if (!pio && !esptool) {
      send("log", {
        stream: "stderr",
        line: "No flashing tool found. Install PlatformIO (pip install platformio) or esptool (pip install esptool)."
      });
      send("done", {
        ok: false,
        exitCode: 127,
        progress: 0,
        error: "pio and esptool not found on host."
      });
      res.end();
      return;
    }
    let cmd = "";
    let args = [];
    if (eraseFlash) {
      if (esptool) {
        cmd = esptool.command;
        args = ["--port", port, "--baud", String(baud), "erase_flash"];
      } else {
        cmd = pio.command;
        args = ["run", "-e", env, "-t", "erase", "--upload-port", port];
      }
    } else if (pio) {
      cmd = pio.command;
      args = ["run", "-e", env, "-t", "upload", "--upload-port", port];
    } else {
      const fwBin = path.join(projectDir, ".pio", "build", env, "firmware.bin");
      cmd = esptool.command;
      args = ["--port", port, "--baud", String(baud), "write_flash", "0x10000", fwBin];
    }
    send("log", { stream: "stdout", line: `$ ${cmd} ${args.join(" ")}` });
    let fullOutput = "";
    let lastProgress = 0;
    const child = deps.spawn(cmd, args, { cwd: projectDir });
    req.on("close", () => {
      if (!child.killed && child.exitCode === null) {
        try {
          child.kill("SIGTERM");
        } catch {
        }
      }
    });
    attachLineStream(child, (stream, line) => {
      fullOutput += `${line}
`;
      const pct = parseUploadProgressPercent(line);
      if (pct !== null && pct >= lastProgress) {
        lastProgress = pct;
        send("progress", { percent: pct });
      }
      send("log", { stream, line });
    });
    child.on("error", (err) => {
      send("log", { stream: "stderr", line: err.message });
      send("done", { ok: false, exitCode: 1, progress: lastProgress, error: err.message });
      res.end();
    });
    child.on("close", (code) => {
      const exitCode = code ?? 1;
      if (exitCode === 0) send("progress", { percent: 100 });
      send("done", {
        ok: exitCode === 0,
        exitCode,
        progress: exitCode === 0 ? 100 : lastProgress,
        memory: parsePioMemoryUsage(fullOutput)
      });
      res.end();
    });
  });
  app.get("/api/esp32/serial", async (req, res) => {
    const port = validateSerialPort(req.query.port);
    const baud = validateBaudRate(req.query.baud ?? 115200);
    if (!port) {
      res.status(400).json({ error: "Invalid or disallowed serial port." });
      return;
    }
    if (!baud) {
      res.status(400).json({ error: `Invalid baud rate. Allowed: ${ALLOWED_BAUD_RATES.join(", ")}.` });
      return;
    }
    stopActiveSerial();
    const tools = await probeToolchain(deps);
    const pio = tools.find((t) => t.id === "pio" && t.available);
    const python = tools.find((t) => t.id === "python3" && t.available);
    const send = initSse(res);
    if (!pio && !python) {
      send("log", {
        stream: "stderr",
        line: "Serial monitor requires PlatformIO CLI (pio) or Python 3 (pyserial)."
      });
      send("done", { ok: false, error: "No serial monitor binary available." });
      res.end();
      return;
    }
    const cmd = pio ? pio.command : python.command;
    const args = pio ? ["device", "monitor", "--port", port, "--baud", String(baud), "--raw"] : ["-m", "serial.tools.miniterm", port, String(baud), "--raw"];
    const child = deps.spawn(cmd, args, { cwd: rootDir });
    activeSerial = {
      port,
      baud,
      child,
      close: () => {
        if (!res.writableEnded) {
          send("done", { ok: true, reason: "closed" });
          res.end();
        }
      }
    };
    send("start", { mode: "LOCAL_HOST_HARDWARE", port, baud, command: cmd });
    attachLineStream(child, (stream, line) => {
      send("log", { stream, line });
    });
    child.on("error", (err) => {
      send("log", { stream: "stderr", line: err.message });
      if (activeSerial?.child === child) activeSerial = null;
      send("done", { ok: false, error: err.message });
      res.end();
    });
    child.on("close", (code) => {
      if (activeSerial?.child === child) activeSerial = null;
      send("done", { ok: (code ?? 0) === 0, exitCode: code ?? 0 });
      res.end();
    });
    req.on("close", () => {
      if (activeSerial?.child === child) {
        stopActiveSerial(port);
      }
    });
  });
  app.post("/api/esp32/serial", (req, res) => {
    const body = req.body ?? {};
    if (typeof body.data !== "string") {
      res.status(400).json({ error: 'Field "data" must be a string.' });
      return;
    }
    if (!activeSerial || !activeSerial.child.stdin || activeSerial.child.stdin.destroyed) {
      res.status(409).json({ error: "No active serial monitor connection." });
      return;
    }
    const payload = body.data.endsWith("\n") ? body.data : `${body.data}
`;
    activeSerial.child.stdin.write(payload, "utf8");
    res.json({ ok: true, port: activeSerial.port, bytes: Buffer.byteLength(payload, "utf8") });
  });
  app.delete("/api/esp32/serial", (_req, res) => {
    const closed = stopActiveSerial();
    res.json({ ok: true, closed });
  });
}

// server/prompts.ts
var ALLOWED_AI_MODES = /* @__PURE__ */ new Set([
  "idea",
  "handler",
  "lisp_loop",
  "6nf",
  "uml_draft",
  "uml_critique",
  "ux_pre_layout",
  "ui_synthesize",
  "logic_synthesize",
  "ux_post_tidy",
  "data_synthesize",
  "visual_verify",
  "multimedia_architect",
  "edge_compute_architect",
  "spec_review",
  "quorum_interposer",
  "explain"
]);
var SYSTEM_BASE = "You are the CQNL co-author assistant for an ESP32-S3 Studio. You speak in precise, runnable CQNL Lisp and structured JSON only. CRITICAL: Reply with ONE JSON object only. No markdown. No code fences. No preamble, no commentary, no trailing text. First character must be { or [.";
var IDEA_SCHEMA_HINT = `Axiom: self := student. You are * (carrier). Propose only; the student seals. Never claim self. {
  "appName": "string (2-4 words)",
  "summary": "one sentence",
  "lispLoop": "runnable CQNL Lisp with (define ...) (emit ...)",
  "widgets": [{ "qtClass": "QLabel|QLCDNumber|QPushButton|QSlider|QDial|...", "label": "", "value": "", "x":0, "y":0, "w":0, "h":0, "action": "", "partId": "" }],
  "handlers": [{ "label": "", "widgetIndex": 0, "event": "onClick|onChange|onTick", "fromState": "", "targetState": "", "rawExpr": "(emit ...)" }],
  "atoms6nf": [{ "entityType": "", "entityId": "", "attr": "", "value": "", "valueType": "int|q16|text|bool" }]
}`;
var HANDLER_SCHEMA_HINT = `{
  "label": "",
  "event": "onClick|onChange|onToggle|onTick|onBoot|onDbCommit",
  "fromState": "",
  "targetState": "",
  "rawExpr": "(emit ...)",
  "explanation": ""
}`;
var LISP_LOOP_SCHEMA_HINT = `{
  "lispCode": "runnable CQNL Lisp with (define ...) (if ...) (emit ...)",
  "explanation": ""
}`;
var ATOMS_6NF_SCHEMA_HINT = `{
  "atoms": [{ "entityType": "", "entityId": "", "attr": "", "value": "", "valueType": "int|q16|text|bool" }],
  "explanation": ""
}`;
var QUORUM_INTERPOSER_SCHEMA_HINT = `{
  "approved": true,
  "confidence": 85,
  "capability": "idea|handler|lisp_loop|6nf|explain|uml_draft|...",
  "rationale": "concise reason why generation is safe to proceed or why it must pause for human review",
  "rewrittenPrompt": "refined CQNL-grounded instruction for the attached specialist",
  "constraints": ["invariant or pin safety rule to enforce"],
  "risks": []
}`;
var UML_DRAFT_SCHEMA_HINT = `{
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
var UML_CRITIQUE_SCHEMA_HINT = `{
  "score": 85,
  "ratified": true,
  "summary": "one sentence summarizing refinement",
  "invariantsToAdd": [{ "className": "ClassName", "invariant": "(>= reading 0)" }],
  "statesToAdd": [{ "className": "CtrlClass", "from": "ACTIVE", "event": "onFault", "guard": "1", "to": "FAULT_SAFE", "action": "(emit 0)" }],
  "storiesToAdd": [{ "actor": "operator", "text": "clean separated user story" }],
  "resolvedIssues": ["what was tightened"],
  "openQuestions": []
}`;
var UI_SYNTH_SCHEMA_HINT = `{
  "appName": "string",
  "summary": "one sentence",
  "widgets": [{ "qtClass": "QLabel|QLCDNumber|QPushButton|QSlider|QDial|QProgressBar", "label": "", "value": "", "x": 10, "y": 40, "w": 100, "h": 44, "action": "(emit 1)", "partId": "potentiometer|push_button|thermistor_ntc|photoresistor_ldr|ultrasonic_hcsr04|rgb_led|active_buzzer|seg7_display|st7789_240|" }]
}`;
var LOGIC_SYNTH_SCHEMA_HINT = `{
  "lispLoop": "runnable integer CQNL Lisp with (define ...) (if ...) (emit ...)",
  "handlers": [{ "label": "", "widgetIndex": 0, "event": "onClick|onChange|onTick", "fromState": "IDLE", "targetState": "ACTIVE", "rawExpr": "(emit 1)" }],
  "explanation": ""
}`;
var UX_PRE_LAYOUT_SCHEMA_HINT = `{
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
var UX_POST_TIDY_SCHEMA_HINT = `{
  "summary": "one crisp sentence describing UX tidy-up changes",
  "uxScore": 92,
  "notes": ["concise tidy action taken"],
  "widgetUpdates": [{ "id": "existing_widget_id", "label": "optional concise label", "color": "sky|emerald|violet|amber|rose|slate", "x": 12, "y": 24, "w": 100, "h": 32, "fontSize": 10 }],
  "flaggedUnwiredIds": ["optional widget id with no handler"]
}`;
var VISUAL_VERIFY_SCHEMA_HINT = `{
  "verdict": "pass|warn|fail",
  "score": 88,
  "summary": "one crisp sentence describing /dev/fb1 visual quality",
  "reasoning": "concise layout/contrast/legibility observations",
  "issues": [{ "severity": "error|warn|info", "widgetId": "optional", "message": "", "fixHint": "" }],
  "widgetFixes": [{ "widgetId": "", "x": 12, "y": 28, "w": 120, "h": 32, "label": "optional" }]
}`;
var SPEC_REVIEW_SCHEMA_HINT = `{
  "cqnlQuery": "concise, precise CQNL-grounded instruction rewritten for the target specialist",
  "specSummary": "one sentence reviewing how the existing spec governs this step",
  "targetSpecialist": "ui_ux_sensors|logic_handlers|core_logic_control|datastore_virgin_boot|full_pipeline_revision",
  "invariantsToHonor": ["(>= reading 0)"],
  "relevantBindings": ["partId or widget/entity reference"],
  "openQuestions": [],
  "rationale": "why this rewrite keeps the step faithful to the spec"
}`;
var MULTIMEDIA_ARCHITECT_SCHEMA_HINT = `{
  "summary": "one crisp sentence describing the display, framebuffer, DMA/PPA, and camera/codec pipeline",
  "framebufferMode": "single_spi_strip|double_psram_dsi|single_oled",
  "displayProfile": "240x240|320x240|800x480|1024x600|1280x800|1920x1080",
  "accelerators": ["PPA_2D_DMA", "MIPI_DSI", "MIPI_CSI_ISP", "H264_JPEG"],
  "psramBudgetKb": 4096,
  "recommendations": ["concise actionable engineering note"]
}`;
var EDGE_COMPUTE_ARCHITECT_SCHEMA_HINT = `{
  "summary": "one crisp sentence describing the EPOC core/slot allocation and PSRAM arena plan",
  "epocPreset": "quad_planet|s3_n16r8_planet|s3_n32r16v_planet|p4_edge_compute_planet",
  "busSlots": 8,
  "coreAssignments": [{ "core": "HP0|HP1|LP0|Core0|Core1", "role": "UI/MIPI-DSI|Compute/PIE|Sensor/Watchdog", "arenaKb": 1024 }],
  "wirelessNote": "integrated Wi-Fi/BLE or ESP32-C6 SDIO companion note",
  "pinLockoutWarnings": ["reserved GPIO reminder if applicable"],
  "recommendations": ["concise actionable engineering note"]
}`;
var EXPLAIN_STORY_SCHEMA_HINT = `{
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
function buildAiUserPrompt(mode, prompt, ctx) {
  const specDigest = typeof ctx.specDigest === "string" ? ctx.specDigest.trim().slice(0, 1400) : "";
  const peerHandoffBlock = typeof ctx.peerHandoffBlock === "string" ? ctx.peerHandoffBlock.trim().slice(0, 2200) : "";
  const existingSpecBlock = typeof ctx.existingSpecBlock === "string" ? ctx.existingSpecBlock.trim().slice(0, 1800) : "";
  const rewrittenQuery = typeof ctx.rewrittenQuery === "string" ? ctx.rewrittenQuery.trim().slice(0, 1e3) : "";
  const webSearchBlock = typeof ctx.webSearchBlock === "string" ? ctx.webSearchBlock.trim().slice(0, 3200) : "";
  const cumulativeProjectJson = typeof ctx.cumulativeProjectJson === "string" ? ctx.cumulativeProjectJson.trim().slice(0, 6800) : "";
  const stateRevision = typeof ctx.stateRevision === "number" && Number.isFinite(ctx.stateRevision) ? ctx.stateRevision : void 0;
  const blockCtx = ctx.selectedBlock && typeof ctx.selectedBlock === "object" ? JSON.stringify(ctx.selectedBlock).slice(0, 420) : "";
  const safeCtx = { ...ctx };
  delete safeCtx.fbImageBase64;
  delete safeCtx.peerHandoffBlock;
  delete safeCtx.peerArtifacts;
  delete safeCtx.existingSpecBlock;
  delete safeCtx.rewrittenQuery;
  delete safeCtx.webSearchBlock;
  delete safeCtx.cumulativeProjectJson;
  const ctxSummary = JSON.stringify(safeCtx).slice(0, 1600);
  const additiveStateBlock = cumulativeProjectJson ? [
    `=== END-TO-END CUMULATIVE PROJECT STATE (REVISION v${stateRevision ?? 0}) ===`,
    "ADDITIVE & ITERATIVE CHAIN LAW (CRITICAL):",
    "- You are iterating on a LIVE, SHARED project JSON built by prior specialists.",
    "- PRESERVE all existing UML classes, invariants, states, widget IDs, handlers, Lisp (define ...) helpers, 6NF atoms (including virgin boot tuples), UX zones, and hardware plans unless you are explicitly fixing a documented defect.",
    "- Reuse exact existing widget `id` values when updating widgets or binding handlers so downstream wiring never breaks.",
    "- Add new items or refine existing ones iteratively; your output will be merged additively onto this state ledger.",
    cumulativeProjectJson,
    "=== END CUMULATIVE PROJECT STATE ==="
  ].join("\n") : "";
  const groundingPrefix = [
    webSearchBlock ? `${webSearchBlock}` : "",
    additiveStateBlock,
    rewrittenQuery ? `CQNL REWRITTEN QUERY (from Spec Review):
${rewrittenQuery}` : "",
    peerHandoffBlock ? `${peerHandoffBlock}` : "",
    existingSpecBlock ? `EXISTING PROJECT SPEC (revise & build upon this):
${existingSpecBlock}` : "",
    specDigest ? `RATIFIED SPEC DOCUMENT:
${specDigest}` : "",
    blockCtx ? `FOCUSED 5D BLOCK CONTEXT:
${blockCtx}` : ""
  ].filter(Boolean).join("\n\n");
  if (mode === "spec_review") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Review the existing Specification Document and rewrite the human query into a precise CQNL specialist query for: "${prompt}".
Target specialist role: ${String(ctx.targetSpecialist ?? "full_pipeline_revision")} (${String(ctx.targetScope ?? "full project")}).
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${SPEC_REVIEW_SCHEMA_HINT}`;
  }
  if (mode === "idea") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Design a complete CQNL ESP32 app idea for: "${prompt}".
Current context: ${ctxSummary}
Wire widgets, handlers, lispLoop, and 6NF atoms.
Respond with JSON only matching this shape:
${IDEA_SCHEMA_HINT}`;
  }
  if (mode === "handler") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Design one reactive CQNL Lisp handler for: "${prompt}".
Current context: ${ctxSummary}
Keep rawExpr clean and runnable, e.g. (emit (+ 20 22)).
Respond with JSON only matching this shape:
${HANDLER_SCHEMA_HINT}`;
  }
  if (mode === "lisp_loop") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Design a concise runnable CQNL Lisp logic loop for: "${prompt}".
Current context: ${ctxSummary}
Use (define ...) (if ...) arithmetic and (emit ...).
Respond with JSON only matching this shape:
${LISP_LOOP_SCHEMA_HINT}`;
  }
  if (mode === "uml_draft") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Draft an executable UML 2.x specification model with humanist user stories (datum, factum, qualia) for: "${prompt}".
Hardware & EPOC context: ${ctxSummary}
Keep schemeExpr pure integer Lisp. Include safety invariants and state transitions.
Respond with JSON only matching this shape:
${UML_DRAFT_SCHEMA_HINT}`;
  }
  if (mode === "uml_critique") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Critique and refine this UML Specification Document: "${prompt}".
Current UML & open questions: ${ctxSummary}
Split compounded datum/factum clauses, add missing invariants or fail-closed states, and set ratified=true only when ready (score >= 80 and openQuestions empty).
Respond with JSON only matching this shape:
${UML_CRITIQUE_SCHEMA_HINT}`;
  }
  if (mode === "ux_pre_layout") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}You are the Qt<T> Designer/UX Expert running BEFORE UI & Sensors synthesis.
Plan the layout architecture, visual hierarchy, touch targets, safe margins, and ordered element/sensor list (up to 16 widgets) for: "${prompt}".
For board/grid games (e.g. tic-tac-toe), explicitly plan a turn-status QLabel, all 9 labeled 3x3 QPushButton cells (X/O/\xB7), and action controls (Dial/Place/Reset).
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${UX_PRE_LAYOUT_SCHEMA_HINT}`;
  }
  if (mode === "ui_synthesize") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Synthesize up to 16 non-overlapping Qt<T> UI widgets and valid CQNL native sensor/actuator partIds for: "${prompt}".
Every interactive button, sensor, and readout must have a concise readable label and non-overlapping coordinates strictly inside display bounds.
For board/grid games (e.g. tic-tac-toe), ALWAYS emit: 1 status QLabel (turn/player), 9 QPushButton grid cells arranged in 3x3 rows\xD7cols labeled X/O/\xB7 with distinct actions (emit 1)..(emit 9), plus Dial/Place/Reset controls.
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${UI_SYNTH_SCHEMA_HINT}`;
  }
  if (mode === "logic_synthesize") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}Synthesize runnable integer CQNL Lisp loop and reactive handlers grounded in the Spec and UI widgets for: "${prompt}".
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${LOGIC_SYNTH_SCHEMA_HINT}`;
  }
  if (mode === "ux_post_tidy") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}You are the Qt<T> Designer/UX Expert running AFTER Lisp & Handlers synthesis.
Perform a final tidy-up on the working UI+UX model for: "${prompt}".
Fix overlapping coordinates, edge clipping, cramped touch targets, inconsistent accents, verbose labels, and flag unwired controls.
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${UX_POST_TIDY_SCHEMA_HINT}`;
  }
  if (mode === "visual_verify") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}You are the /dev/fb1 visual verifier LLM inspecting an ESP32 framebuffer UI exposed over HTTP.
Task: "${prompt}".
Framebuffer & widget telemetry: ${ctxSummary}
Check clipping, round-bezel margins, widget overlaps, legibility, label truncation, and touch-target sizing. Provide concrete widgetFixes with clamped integer coordinates when needed.
Respond with JSON only matching this shape:
${VISUAL_VERIFY_SCHEMA_HINT}`;
  }
  if (mode === "multimedia_architect") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}You are the Multimedia & Framebuffer Architect designing the /dev/fb1, display DMA/PPA, camera/codec, and PSRAM pipeline for: "${prompt}".
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${MULTIMEDIA_ARCHITECT_SCHEMA_HINT}`;
  }
  if (mode === "edge_compute_architect") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}You are the EPOC & Edge Compute Architect allocating 44:16:4 specialist bus slots, core assignments (Core0/Core1 or HP0/HP1/LP0), PSRAM arenas, and pinout lockouts for: "${prompt}".
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${EDGE_COMPUTE_ARCHITECT_SCHEMA_HINT}`;
  }
  if (mode === "quorum_interposer") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}You are the CQNL LLM Quorum Interposer gating a generative step BEFORE execution.
Axiom: self := student. You are * (carrier). You never unilaterally seal or overwrite user work \u2014 you co-sign or raise risks so Human-AI quorum decides.
Target Capability: ${String(ctx.targetSpecialist ?? ctx.activeBlock ?? "generative_step")}.
Attached Team Member: ${String(ctx.targetScope ?? "specialist")}.
Proposed User Prompt: "${prompt}".
Inspect scope, closed CqnlPrimitiveT invariants, ESP32 pin lockouts (GPIO33-37 on N32R16V, GPIO35-37 on N16R8, no built-in Wi-Fi on P4), and whether the prompt is clear and safe to execute.
Set approved=true and confidence>=60 when the request can safely proceed; set approved=false with concrete risks[] if ambiguous, destructive, or violating invariants.
Context: ${ctxSummary}
Respond with JSON only matching this shape:
${QUORUM_INTERPOSER_SCHEMA_HINT}`;
  }
  if (mode === "explain") {
    return `${groundingPrefix ? `${groundingPrefix}

` : ""}You are the Studio 5D Walk Narrator synthesizing an interactive step-by-step 3D Visual Story inside () to answer: "${prompt}".
Active Scope: ${String(ctx.scopeLabel ?? "Whole App in ()")}.
Ground every beat in the real 3D blocks (focusBlockKeys), signal tubes (focusTubeIds), hardware sensors/pins, timing budgets, and code snippets provided below.
Produce 3 to 6 crisp, pedagogical beats that walk the user visually through the scope and directly answer the question, with clear on-canvas captions plus sensorNote and timingNote whenever sensors or timing are relevant.
Scene & Model Context: ${ctxSummary}
Respond with JSON only matching this shape:
${EXPLAIN_STORY_SCHEMA_HINT}`;
  }
  return `${groundingPrefix ? `${groundingPrefix}

` : ""}Generate 4 to 8 normalized 6NF atomic tuples for: "${prompt}".
Current context: ${ctxSummary}
Respond with JSON only matching this shape:
${ATOMS_6NF_SCHEMA_HINT}`;
}

// server/webSearch.ts
var WEB_SEARCH_QUERY_MAX_CHARS = 180;
var WEB_SEARCH_MAX_RESULTS = 6;
var WEB_SEARCH_DEFAULT_TIMEOUT_MS = 6500;
var OLLAMA_WEB_SEARCH_TOOL = {
  type: "function",
  function: {
    name: "web_search",
    description: "Search the web to refine technical definitions, ESP32/sensor/display datasheets, pinout constraints, protocol specifications, or Qt/C++17/Lisp/6NF domain concepts before producing your final JSON output.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Focused technical search query (max 180 characters)."
        }
      },
      required: ["query"]
    }
  }
};
function sanitizeSearchQuery(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.length > WEB_SEARCH_QUERY_MAX_CHARS ? cleaned.slice(0, WEB_SEARCH_QUERY_MAX_CHARS).trim() : cleaned;
}
function isSafeHttpUrl(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function stripHtmlToPlainText(raw) {
  if (!raw) return "";
  return raw.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}
function buildStageResearchQuery(mode, prompt, ctx) {
  const chip = typeof ctx.chip === "string" && ctx.chip.trim() ? ctx.chip.replace(/_/g, "-") : "ESP32-S3";
  const appName = typeof ctx.appName === "string" ? ctx.appName.trim() : "";
  const cleanPrompt = sanitizeSearchQuery(prompt).replace(/["'()[\]{}]/g, " ").replace(/\s+/g, " ").trim();
  const hwTokens = cleanPrompt.match(
    /\b(?:ESP32[-_ ]?(?:P4|S3|C6|C3)|N16R8|N32R16V|BME280|BMP280|DHT22|DHT11|SHT31|SHT40|DS18B20|SGP30|ENS160|CCS811|MPU6050|VL53L0X|ST7789|GC9A01|ILI9341|SSD1306|MIPI[- ]?DSI|MIPI[- ]?CSI|H\.?264|Q16\.16|6NF|Qt|RISC-V|I2C|SPI|PID|PWM|thermostat|oscilloscope|rotary|ultrasonic|HC-SR04)\b/gi
  );
  const uniqueHw = Array.from(new Set((hwTokens ?? []).map((t) => t.trim()))).slice(0, 4);
  if (mode === "edge_compute_architect") {
    return sanitizeSearchQuery(`${chip} ${uniqueHw.join(" ")} PSRAM dual core architecture specifications`);
  }
  if (mode === "multimedia_architect") {
    return sanitizeSearchQuery(`${chip} ${uniqueHw.join(" ")} display framebuffer DMA codec specification`);
  }
  if (mode === "ui_synthesize" || mode === "ux_pre_layout") {
    const subject = uniqueHw.length > 0 ? uniqueHw.join(" ") : appName || cleanPrompt.slice(0, 70);
    return sanitizeSearchQuery(`${chip} ${subject} embedded UI sensor pinout layout`);
  }
  if (mode === "logic_synthesize" || mode === "lisp_loop" || mode === "handler") {
    const subject = uniqueHw.length > 0 ? uniqueHw.join(" ") : appName || cleanPrompt.slice(0, 70);
    return sanitizeSearchQuery(`${subject} deterministic state machine fixed point Q16 control algorithm`);
  }
  if (mode === "data_synthesize" || mode === "6nf") {
    return sanitizeSearchQuery(`Sixth normal form 6NF atomic tuple embedded NVS persistence ${appName}`.trim());
  }
  const coreTopic = uniqueHw.length > 0 ? `${chip} ${uniqueHw.join(" ")} specification` : `${chip} ${appName || cleanPrompt.slice(0, 85)} embedded specification`;
  return sanitizeSearchQuery(coreTopic);
}
async function queryDuckDuckGoInstant(query, maxResults, timeoutMs) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, {
    headers: { "User-Agent": "CQNL-Programmers-Lab/0.1 (local-research-grounding)" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) return [];
  const data = await res.json();
  const hits = [];
  if (data.AbstractText && isSafeHttpUrl(data.AbstractURL)) {
    hits.push({
      title: stripHtmlToPlainText(data.Heading || query).slice(0, 120),
      url: data.AbstractURL,
      snippet: stripHtmlToPlainText(data.AbstractText).slice(0, 320),
      source: "duckduckgo"
    });
  }
  const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
  for (const t of topics) {
    if (hits.length >= maxResults) break;
    if (t.Text && isSafeHttpUrl(t.FirstURL)) {
      const clean = stripHtmlToPlainText(t.Text);
      hits.push({
        title: clean.split(" - ")[0]?.slice(0, 100) || query,
        url: t.FirstURL,
        snippet: clean.slice(0, 280),
        source: "duckduckgo"
      });
    } else if (Array.isArray(t.Topics)) {
      for (const sub of t.Topics) {
        if (hits.length >= maxResults) break;
        if (sub.Text && isSafeHttpUrl(sub.FirstURL)) {
          const clean = stripHtmlToPlainText(sub.Text);
          hits.push({
            title: clean.split(" - ")[0]?.slice(0, 100) || query,
            url: sub.FirstURL,
            snippet: clean.slice(0, 280),
            source: "duckduckgo"
          });
        }
      }
    }
  }
  return hits;
}
async function queryWikipediaSearch(query, maxResults, timeoutMs) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=${Math.min(maxResults, 4)}&srsearch=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "CQNL-Programmers-Lab/0.1 (local-research-grounding)" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) return [];
  const data = await res.json();
  const items = Array.isArray(data.query?.search) ? data.query.search : [];
  const hits = [];
  for (const item of items) {
    if (hits.length >= maxResults) break;
    const title = stripHtmlToPlainText(item.title ?? "");
    const snippet = stripHtmlToPlainText(item.snippet ?? "");
    if (!title || !snippet) continue;
    const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`;
    hits.push({
      title: title.slice(0, 120),
      url: pageUrl,
      snippet: snippet.slice(0, 280),
      source: "wikipedia"
    });
  }
  return hits;
}
async function performSafeWebSearch(rawQuery, opts) {
  const t0 = Date.now();
  const query = sanitizeSearchQuery(rawQuery);
  const maxResults = Math.max(1, Math.min(WEB_SEARCH_MAX_RESULTS, opts?.maxResults ?? 4));
  const timeoutMs = Math.max(1e3, Math.min(12e3, opts?.timeoutMs ?? WEB_SEARCH_DEFAULT_TIMEOUT_MS));
  if (!query) {
    return {
      query: "",
      results: [],
      source: "none",
      elapsedMs: Date.now() - t0,
      error: "Empty search query."
    };
  }
  const hits = [];
  const errors = [];
  const sources = [];
  const [ddgRes, wikiRes] = await Promise.allSettled([
    queryDuckDuckGoInstant(query, maxResults, timeoutMs),
    queryWikipediaSearch(query, maxResults, timeoutMs)
  ]);
  if (ddgRes.status === "fulfilled" && ddgRes.value.length > 0) {
    sources.push("duckduckgo");
    hits.push(...ddgRes.value);
  } else if (ddgRes.status === "rejected") {
    errors.push(`ddg: ${ddgRes.reason instanceof Error ? ddgRes.reason.message : "unavailable"}`);
  }
  if (wikiRes.status === "fulfilled" && wikiRes.value.length > 0) {
    sources.push("wikipedia");
    hits.push(...wikiRes.value);
  } else if (wikiRes.status === "rejected") {
    errors.push(`wiki: ${wikiRes.reason instanceof Error ? wikiRes.reason.message : "unavailable"}`);
  }
  const seen = /* @__PURE__ */ new Set();
  const deduped = [];
  for (const h of hits) {
    if (!isSafeHttpUrl(h.url)) continue;
    const key = h.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(h);
    if (deduped.length >= maxResults) break;
  }
  return {
    query,
    results: deduped,
    source: sources.length > 0 ? sources.join("+") : "offline_fallback",
    elapsedMs: Date.now() - t0,
    ...deduped.length === 0 && errors.length > 0 ? { error: errors.join("; ").slice(0, 220) } : {}
  };
}
function formatWebSearchFindingsForPrompt(searches) {
  const blocks = [];
  for (const s of searches) {
    if (!s.results.length) continue;
    const lines = s.results.map(
      (r, idx) => `  [${idx + 1}] ${r.title} (${r.source}) \u2014 ${r.snippet} [ref: ${r.url}]`
    );
    blocks.push(`Query: "${s.query}"
${lines.join("\n")}`);
  }
  if (blocks.length === 0) return "";
  return [
    "=== LIVE WEB RESEARCH FINDINGS (USE TO REFINE DEFINITIONS & SPECS) ===",
    ...blocks,
    "=== END LIVE WEB RESEARCH FINDINGS ==="
  ].join("\n\n").slice(0, 3200);
}

// src/engine/cqnl.ts
var WAVE_N = 64;
var PATCH_GRID = 8;
var FB0_SIZE = 192;
var PATCH_SZ = FB0_SIZE / PATCH_GRID;

// src/engine/esp32s3.ts
var ESP32_INTERNAL_SRAM_BYTES = 512 * 1024;
var ESP32_CQNL_CORE_BYTES = 4096 + 256 * 16 + WAVE_N * 4 * 3 + 24576;
var ESP32_CHIP_VARIANTS = [
  {
    id: "esp32",
    label: "ESP32 (Classic)",
    short: "ESP32",
    arch: "Xtensa LX6",
    cores: 2,
    maxMhz: 240,
    sramBytes: 520 * 1024,
    maxGpio: 39,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 40,
    adcChannels: 18,
    pwmChannels: 16,
    barrierIsa: "xtensa_memw",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32",
    flashPins: [6, 7, 8, 9, 10, 11],
    usbPins: [],
    octalPsramPins: [16, 17],
    strappingPins: [0, 2, 5, 12, 15],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: true,
    platformioBoard: "esp32dev",
    defaultPins: { mosi: 23, sclk: 18, cs: 5, dc: 19, rst: 21, bl: 22, led: 2 },
    summary: "Dual-core classic Xtensa LX6 with Wi-Fi, Bluetooth Classic/BLE, and RMII Ethernet."
  },
  {
    id: "esp32_s2",
    label: "ESP32-S2 (Single LX7)",
    short: "S2",
    arch: "Xtensa LX7",
    cores: 1,
    maxMhz: 240,
    sramBytes: 320 * 1024,
    maxGpio: 46,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 20,
    pwmChannels: 8,
    barrierIsa: "xtensa_memw",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32S2",
    flashPins: [26, 27, 28, 29, 30, 31, 32],
    usbPins: [19, 20],
    octalPsramPins: [33, 34, 35, 36, 37],
    strappingPins: [0, 45, 46],
    hasWifi: true,
    hasBle: false,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: "esp32-s2-saola-1",
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 15 },
    summary: "Native USB OTG + Wi-Fi single-core LX7 with ULP-RISC-V coprocessor; no BLE radio onboard."
  },
  {
    id: "esp32_s3",
    label: "ESP32-S3 (Dual LX7)",
    short: "S3",
    arch: "Xtensa LX7",
    cores: 2,
    maxMhz: 240,
    sramBytes: 512 * 1024,
    maxGpio: 48,
    psramMaxMb: 16,
    flashMaxMb: 32,
    simdLanes: 8,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 20,
    pwmChannels: 8,
    barrierIsa: "xtensa_memw",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32S3",
    flashPins: [26, 27, 28, 29, 30, 31, 32],
    usbPins: [19, 20],
    octalPsramPins: [33, 34, 35, 36, 37],
    strappingPins: [0, 3, 45, 46],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: "esp32-s3-devkitc-1",
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 48 },
    summary: "Flagship dual-core LX7 with PIE vector SIMD, Octal PSRAM, Wi-Fi 4, and BLE 5."
  },
  {
    id: "esp32_c2",
    label: "ESP32-C2 / ESP8684 (RISC-V)",
    short: "C2",
    arch: "RISC-V RV32IMC",
    cores: 1,
    maxMhz: 120,
    sramBytes: 272 * 1024,
    maxGpio: 20,
    psramMaxMb: 0,
    flashMaxMb: 4,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 40,
    adcChannels: 5,
    pwmChannels: 6,
    barrierIsa: "riscv_fence",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32C2",
    flashPins: [12, 13, 14, 15, 16, 17],
    usbPins: [],
    octalPsramPins: [],
    strappingPins: [8, 9],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: "esp32-c2-devkitm-1",
    defaultPins: { mosi: 6, sclk: 4, cs: 7, dc: 5, rst: 10, bl: 3, led: 2 },
    summary: "Ultra-compact ESP8684 RISC-V MCU (120 MHz, 272 KB SRAM) with Wi-Fi 4 and BLE 5."
  },
  {
    id: "esp32_c3",
    label: "ESP32-C3 (RISC-V)",
    short: "C3",
    arch: "RISC-V RV32IMC",
    cores: 1,
    maxMhz: 160,
    sramBytes: 400 * 1024,
    maxGpio: 21,
    psramMaxMb: 0,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 80,
    adcChannels: 6,
    pwmChannels: 6,
    barrierIsa: "riscv_fence",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32C3",
    flashPins: [12, 13, 14, 15, 16, 17],
    usbPins: [18, 19],
    octalPsramPins: [],
    strappingPins: [2, 8, 9],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: "esp32-c3-devkitm-1",
    defaultPins: { mosi: 6, sclk: 4, cs: 7, dc: 5, rst: 10, bl: 3, led: 8 },
    summary: "Ultra-lean single-core RISC-V MCU with Wi-Fi 4 and BLE 5 (22 GPIOs)."
  },
  {
    id: "esp32_c5",
    label: "ESP32-C5 (Dual-Band Wi-Fi 6)",
    short: "C5",
    arch: "RISC-V RV32IMAC",
    cores: 1,
    maxMhz: 240,
    sramBytes: 384 * 1024,
    maxGpio: 28,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: true,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 6,
    pwmChannels: 6,
    barrierIsa: "riscv_fence",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32C5",
    flashPins: [16, 17, 18, 19, 20, 21],
    usbPins: [13, 14],
    octalPsramPins: [],
    strappingPins: [2, 7, 27],
    hasWifi: true,
    hasBle: true,
    hasThread: true,
    hasEthernet: false,
    platformioBoard: "esp32-c5-devkitc-1",
    defaultPins: { mosi: 6, sclk: 4, cs: 10, dc: 5, rst: 8, bl: 3, led: 9 },
    summary: "Dual-band 2.4/5 GHz Wi-Fi 6 + BLE 5 + 802.15.4 Thread/Zigbee RISC-V @ 240 MHz."
  },
  {
    id: "esp32_c6",
    label: "ESP32-C6 (Wi-Fi 6 + Thread)",
    short: "C6",
    arch: "RISC-V RV32IMAC",
    cores: 1,
    maxMhz: 160,
    sramBytes: 512 * 1024,
    maxGpio: 30,
    psramMaxMb: 0,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 7,
    pwmChannels: 6,
    barrierIsa: "riscv_fence",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32C6",
    flashPins: [24, 25, 26, 27, 28, 29, 30],
    usbPins: [12, 13],
    octalPsramPins: [],
    strappingPins: [8, 9, 15],
    hasWifi: true,
    hasBle: true,
    hasThread: true,
    hasEthernet: false,
    platformioBoard: "esp32-c6-devkitc-1",
    defaultPins: { mosi: 6, sclk: 7, cs: 18, dc: 19, rst: 20, bl: 21, led: 8 },
    summary: "Multi-radio RISC-V: Wi-Fi 6, BLE 5.3, and 802.15.4 Thread/Zigbee."
  },
  {
    id: "esp32_c61",
    label: "ESP32-C61 (Wi-Fi 6 + PSRAM)",
    short: "C61",
    arch: "RISC-V RV32IMAC",
    cores: 1,
    maxMhz: 160,
    sramBytes: 320 * 1024,
    maxGpio: 28,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 80,
    adcChannels: 4,
    pwmChannels: 6,
    barrierIsa: "riscv_fence",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32C61",
    flashPins: [16, 17, 18, 19, 20, 21],
    usbPins: [12, 13],
    octalPsramPins: [],
    strappingPins: [8, 9],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: "esp32-c61-devkitc-1",
    defaultPins: { mosi: 6, sclk: 7, cs: 10, dc: 5, rst: 4, bl: 3, led: 8 },
    summary: "Cost-optimized Wi-Fi 6 + BLE 5 RISC-V with external PSRAM support (up to 8 MB)."
  },
  {
    id: "esp32_h2",
    label: "ESP32-H2 (BLE + Thread)",
    short: "H2",
    arch: "RISC-V RV32IMAC",
    cores: 1,
    maxMhz: 96,
    sramBytes: 320 * 1024,
    maxGpio: 27,
    psramMaxMb: 0,
    flashMaxMb: 4,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 40,
    adcChannels: 5,
    pwmChannels: 6,
    barrierIsa: "riscv_fence",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32H2",
    flashPins: [15, 16, 17, 18, 19, 20, 21],
    usbPins: [26, 27],
    octalPsramPins: [],
    strappingPins: [8, 9, 25],
    hasWifi: false,
    hasBle: true,
    hasThread: true,
    hasEthernet: false,
    platformioBoard: "esp32-h2-devkitm-1",
    defaultPins: { mosi: 4, sclk: 5, cs: 1, dc: 2, rst: 3, bl: 0, led: 8 },
    summary: "Low-power 802.15.4 Thread/Zigbee & BLE 5.3 Matter node (no Wi-Fi radio)."
  },
  {
    id: "esp32_p4",
    label: "ESP32-P4 (Dual HP RISC-V)",
    short: "P4",
    arch: "RISC-V Dual HP",
    cores: 2,
    maxMhz: 400,
    sramBytes: 768 * 1024,
    maxGpio: 54,
    psramMaxMb: 32,
    flashMaxMb: 32,
    simdLanes: 8,
    hasDualBandWifi: false,
    hasMipiDsi: true,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 14,
    pwmChannels: 8,
    barrierIsa: "riscv_fence",
    idfTargetMacro: "CONFIG_IDF_TARGET_ESP32P4",
    flashPins: [24, 25, 26, 27, 28, 29],
    usbPins: [22, 23],
    octalPsramPins: [30, 31, 32, 33, 34, 35],
    strappingPins: [36, 37, 38],
    hasWifi: false,
    hasBle: false,
    hasThread: false,
    hasEthernet: true,
    logicalCores: 3,
    hasMipiCsi: true,
    hasIsp: true,
    hasPpa2dDma: true,
    hasH264Codec: true,
    hasJpegCodec: true,
    hasPieSimd: true,
    hasSdmmc: true,
    platformioBoard: "esp32-p4-function-ev",
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 40 },
    summary: "400 MHz dual-core HP RISC-V + LP core HMI MCU with 32 MB PSRAM/Flash, PIE SIMD, MIPI DSI/CSI, ISP, PPA 2D-DMA, H.264/JPEG, USB HS & Ethernet (no integrated radio; optional ESP32-C6 SDIO companion)."
  },
  {
    id: "esp32_auto",
    label: "ESP32* Universal Auto-Detect",
    short: "ESP32*",
    arch: "ESP32* Auto",
    cores: 2,
    maxMhz: 240,
    sramBytes: 512 * 1024,
    maxGpio: 48,
    psramMaxMb: 16,
    flashMaxMb: 32,
    simdLanes: 8,
    hasDualBandWifi: true,
    hasMipiDsi: false,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 20,
    pwmChannels: 8,
    barrierIsa: "auto",
    idfTargetMacro: "CONFIG_IDF_TARGET_AUTO",
    flashPins: [26, 27, 28, 29, 30, 31, 32],
    usbPins: [19, 20],
    octalPsramPins: [33, 34, 35, 36, 37],
    strappingPins: [0, 3, 45, 46],
    hasWifi: true,
    hasBle: true,
    hasThread: true,
    hasEthernet: true,
    platformioBoard: "esp32-s3-devkitc-1",
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 48 },
    summary: "Portable CONFIG_IDF_TARGET_* dispatch accommodating any ESP32* chip with compile-time guards."
  }
];

// src/engine/qt_nested_layout.ts
var AUTO_LAYOUT_QT_CLASSES = [
  "QVBoxLayout",
  "QHBoxLayout",
  "QGridLayout",
  "QSplitter",
  "QTabWidget",
  "QStackedWidget"
];
var FRAME_CONTAINER_QT_CLASSES = [
  "QGroupBox",
  "QFrame",
  "QScrollArea",
  "QDialog"
];
var CONTAINER_QT_CLASSES = [
  ...AUTO_LAYOUT_QT_CLASSES,
  ...FRAME_CONTAINER_QT_CLASSES
];
var CONTAINER_SET = new Set(CONTAINER_QT_CLASSES);
var AUTO_LAYOUT_SET = new Set(AUTO_LAYOUT_QT_CLASSES);

// src/engine/qt_wysiwyg.ts
var QT_ELEMENT_CATALOG = [
  // Display
  { qtClass: "QLabel", category: "display", lispKind: "label", shortLabel: "QLabel", description: "Static or bound text caption.", defaultW: 112, defaultH: 20, defaultLabel: "Title", defaultAction: "", defaultValue: "4dOS Ready", defaultColor: "slate" },
  { qtClass: "QLineEdit", category: "display", lispKind: "display", shortLabel: "QLineEdit", description: "Single-line output / display field.", defaultW: 160, defaultH: 32, defaultLabel: "Display", defaultAction: "(emit cur)", defaultValue: "42", defaultColor: "sky" },
  { qtClass: "QLCDNumber", category: "display", lispKind: "display", shortLabel: "QLCDNumber", description: "High-contrast numeric readout.", defaultW: 120, defaultH: 36, defaultLabel: "Readout", defaultAction: "(emit val)", defaultValue: "42", defaultColor: "emerald" },
  { qtClass: "QProgressBar", category: "display", lispKind: "display", shortLabel: "QProgressBar", description: "Meter bar for DMA or value level.", defaultW: 136, defaultH: 18, defaultLabel: "SRAM", defaultAction: "", defaultValue: "48", defaultColor: "amber" },
  { qtClass: "QFrame", category: "display", lispKind: "label", shortLabel: "QFrame", description: "Structural border or divider rule.", defaultW: 140, defaultH: 20, defaultLabel: "Divider", defaultAction: "", defaultValue: "Rule", defaultColor: "slate" },
  { qtClass: "QPixmap", category: "display", lispKind: "display", shortLabel: "QPixmap", description: "Embedded /dev/fb0 bitmap surface.", defaultW: 88, defaultH: 56, defaultLabel: "fb0 View", defaultAction: "", defaultValue: "FB0", defaultColor: "sky" },
  // Input
  { qtClass: "QPushButton", category: "input", lispKind: "button", shortLabel: "QPushButton", description: "Interactive button emitting Lisp action.", defaultW: 52, defaultH: 28, defaultLabel: "Run", defaultAction: "(+ 6 7)", defaultValue: "", defaultColor: "sky" },
  { qtClass: "QToolButton", category: "input", lispKind: "button", shortLabel: "QToolButton", description: "Compact icon or command button.", defaultW: 48, defaultH: 26, defaultLabel: "Tool", defaultAction: "(+ 1 1)", defaultValue: "", defaultColor: "violet" },
  { qtClass: "QCheckBox", category: "input", lispKind: "toggle", shortLabel: "QCheckBox", description: "Boolean toggle or guard switch.", defaultW: 108, defaultH: 22, defaultLabel: "BAN3 Guard", defaultAction: "(toggle guard)", defaultValue: "true", defaultColor: "emerald" },
  { qtClass: "QRadioButton", category: "input", lispKind: "toggle", shortLabel: "QRadioButton", description: "Exclusive radio option selector.", defaultW: 112, defaultH: 22, defaultLabel: "Mode A", defaultAction: "(toggle mode)", defaultValue: "true", defaultColor: "sky" },
  { qtClass: "QSlider", category: "input", lispKind: "slider", shortLabel: "QSlider", description: "BAN3-bounded horizontal value slider.", defaultW: 128, defaultH: 24, defaultLabel: "Gain", defaultAction: "(clamp v ban3)", defaultValue: "64", defaultColor: "violet" },
  { qtClass: "QDial", category: "input", lispKind: "slider", shortLabel: "QDial", description: "Rotary setpoint dial control.", defaultW: 68, defaultH: 56, defaultLabel: "Dial", defaultAction: "(emit 64)", defaultValue: "64", defaultColor: "amber" },
  { qtClass: "QSpinBox", category: "input", lispKind: "slider", shortLabel: "QSpinBox", description: "Stepped integer numeric input.", defaultW: 96, defaultH: 26, defaultLabel: "Step", defaultAction: "(emit 22)", defaultValue: "22", defaultColor: "sky" },
  { qtClass: "QDoubleSpinBox", category: "input", lispKind: "slider", shortLabel: "QDoubleSpinBox", description: "Q16.16 fixed-point decimal stepper.", defaultW: 112, defaultH: 26, defaultLabel: "Scale", defaultAction: "(emit 1)", defaultValue: "1.25", defaultColor: "violet" },
  { qtClass: "QComboBox", category: "input", lispKind: "toggle", shortLabel: "QComboBox", description: "Compact dropdown mode picker.", defaultW: 120, defaultH: 26, defaultLabel: "Profile", defaultAction: "", defaultValue: "Auto \xB7 Eco", defaultColor: "sky" },
  { qtClass: "QTextEdit", category: "input", lispKind: "display", shortLabel: "QTextEdit", description: "Multi-line text or log output box.", defaultW: 148, defaultH: 52, defaultLabel: "Notes", defaultAction: "", defaultValue: "Log ready\nCRC nominal", defaultColor: "slate" },
  { qtClass: "QDateTimeEdit", category: "input", lispKind: "display", shortLabel: "QDateTimeEdit", description: "Epoch / clock timestamp field.", defaultW: 132, defaultH: 26, defaultLabel: "Epoch", defaultAction: "", defaultValue: "00:01:30", defaultColor: "sky" },
  // Containers & Layouts
  { qtClass: "QGroupBox", category: "container", lispKind: "label", shortLabel: "QGroupBox", description: "Titled container panel frame.", defaultW: 168, defaultH: 92, defaultLabel: "Panel", defaultAction: "", defaultValue: "", defaultColor: "slate" },
  { qtClass: "QTabWidget", category: "container", lispKind: "toggle", shortLabel: "QTabWidget", description: "Multi-tab page switcher header.", defaultW: 168, defaultH: 26, defaultLabel: "Tabs", defaultAction: "", defaultValue: "Main | Log | IO", defaultColor: "violet" },
  { qtClass: "QScrollArea", category: "container", lispKind: "display", shortLabel: "QScrollArea", description: "Scrollable viewport region.", defaultW: 156, defaultH: 64, defaultLabel: "Scroll", defaultAction: "", defaultValue: "Viewport content", defaultColor: "slate" },
  { qtClass: "QSplitter", category: "container", lispKind: "label", shortLabel: "QSplitter", description: "Resizable dual-pane split view.", defaultW: 156, defaultH: 52, defaultLabel: "Split", defaultAction: "", defaultValue: "A | B", defaultColor: "slate" },
  { qtClass: "QStackedWidget", category: "container", lispKind: "toggle", shortLabel: "QStackedWidget", description: "Card deck showing active page.", defaultW: 144, defaultH: 48, defaultLabel: "Stack", defaultAction: "", defaultValue: "Page 1/3", defaultColor: "sky" },
  { qtClass: "QListWidget", category: "view", lispKind: "display", shortLabel: "QListWidget", description: "Scrollable item list rows.", defaultW: 148, defaultH: 64, defaultLabel: "List", defaultAction: "", defaultValue: "Item 1 \xB7 Item 2 \xB7 Item 3", defaultColor: "sky" },
  { qtClass: "QTableWidget", category: "view", lispKind: "display", shortLabel: "QTableWidget", description: "Compact 2D data table grid.", defaultW: 168, defaultH: 58, defaultLabel: "Table", defaultAction: "", defaultValue: "CH0:8192 | CH1:4096", defaultColor: "emerald" },
  { qtClass: "QVBoxLayout", category: "container", lispKind: "label", shortLabel: "QVBoxLayout", description: "Vertical flow layout anchor.", defaultW: 120, defaultH: 48, defaultLabel: "VBox", defaultAction: "", defaultValue: "Vertical", defaultColor: "slate" },
  { qtClass: "QHBoxLayout", category: "container", lispKind: "label", shortLabel: "QHBoxLayout", description: "Horizontal flow layout anchor.", defaultW: 148, defaultH: 32, defaultLabel: "HBox", defaultAction: "", defaultValue: "Horizontal", defaultColor: "slate" },
  { qtClass: "QGridLayout", category: "container", lispKind: "label", shortLabel: "QGridLayout", description: "Row/column grid layout anchor.", defaultW: 144, defaultH: 56, defaultLabel: "Grid", defaultAction: "", defaultValue: "2\xD72 Grid", defaultColor: "slate" },
  // Chrome & Feedback
  { qtClass: "QStatusBar", category: "chrome", lispKind: "label", shortLabel: "QStatusBar", description: "Compact bottom status strip.", defaultW: 200, defaultH: 18, defaultLabel: "Status", defaultAction: "", defaultValue: "Ready \xB7 0 errors", defaultColor: "slate" },
  { qtClass: "QMenuBar", category: "chrome", lispKind: "button", shortLabel: "QMenuBar", description: "Top command menu bar.", defaultW: 200, defaultH: 20, defaultLabel: "Menu", defaultAction: "", defaultValue: "File  Edit  View", defaultColor: "slate" },
  { qtClass: "QToolBar", category: "chrome", lispKind: "button", shortLabel: "QToolBar", description: "Quick action strip bar.", defaultW: 180, defaultH: 24, defaultLabel: "Toolbar", defaultAction: "", defaultValue: "Run | Step | Flash", defaultColor: "sky" },
  { qtClass: "QDialog", category: "chrome", lispKind: "label", shortLabel: "QDialog", description: "Modal prompt or settings card.", defaultW: 148, defaultH: 68, defaultLabel: "Dialog", defaultAction: "", defaultValue: "Confirm settings", defaultColor: "violet" },
  { qtClass: "QMessageBox", category: "chrome", lispKind: "button", shortLabel: "QMessageBox", description: "Alert notification box.", defaultW: 148, defaultH: 56, defaultLabel: "Alert", defaultAction: "(emit 1)", defaultValue: "Check OK", defaultColor: "amber" },
  // Hardware: Sensors, Displays, Actuators, Audio & ICs (18)
  { qtClass: "QUltrasonicSensor", category: "hardware", lispKind: "display", shortLabel: "QUltrasonicSensor", description: "HC-SR04 sonar distance binding (TRIG/ECHO).", defaultW: 120, defaultH: 48, defaultLabel: "HC-SR04", defaultAction: "(cqnl:ultrasonic-cm 14 21)", defaultValue: "42", defaultColor: "sky" },
  { qtClass: "QThermistorSensor", category: "hardware", lispKind: "display", shortLabel: "QThermistorSensor", description: "NTC thermistor ADC1 temperature binding (\xB0C).", defaultW: 112, defaultH: 44, defaultLabel: "NTC Temp", defaultAction: "(cqnl:ntc-temp-c 1)", defaultValue: "22", defaultColor: "rose" },
  { qtClass: "QPhotoresistorSensor", category: "hardware", lispKind: "display", shortLabel: "QPhotoresistorSensor", description: "LDR photoresistor ambient light binding.", defaultW: 112, defaultH: 44, defaultLabel: "LDR Lux", defaultAction: "(cqnl:ldr-lux 3)", defaultValue: "640", defaultColor: "amber" },
  { qtClass: "QJoystickInput", category: "hardware", lispKind: "slider", shortLabel: "QJoystickInput", description: "2-axis analog thumbstick + click SW binding.", defaultW: 84, defaultH: 76, defaultLabel: "Joystick", defaultAction: "(cqnl:joy-read 1 2 42)", defaultValue: "50,50,0", defaultColor: "violet" },
  { qtClass: "QPotentiometerDial", category: "hardware", lispKind: "slider", shortLabel: "QPotentiometerDial", description: "10K\u03A9 rotary potentiometer ADC1 trim binding.", defaultW: 78, defaultH: 64, defaultLabel: "Pot 10K", defaultAction: "(cqnl:adc-read 2)", defaultValue: "2048", defaultColor: "amber" },
  { qtClass: "QHardwareButton", category: "hardware", lispKind: "button", shortLabel: "QHardwareButton", description: "Physical tactile switch (INPUT_PULLUP).", defaultW: 76, defaultH: 42, defaultLabel: "SW1", defaultAction: "(cqnl:btn-read 14)", defaultValue: "0", defaultColor: "emerald" },
  { qtClass: "QLcd1602Display", category: "hardware", lispKind: "display", shortLabel: "QLcd1602Display", description: "16\xD72 I2C character LCD module (0x27).", defaultW: 172, defaultH: 52, defaultLabel: "LCD1602", defaultAction: "(cqnl:lcd1602-print 41 42)", defaultValue: "CQNL Ready|22C OK", defaultColor: "emerald" },
  { qtClass: "QSevenSegDisplay", category: "hardware", lispKind: "display", shortLabel: "QSevenSegDisplay", description: "Single-digit 7-segment LED via 74HC595.", defaultW: 54, defaultH: 68, defaultLabel: "7-Seg", defaultAction: "(cqnl:seg7-digit 7)", defaultValue: "7", defaultColor: "rose" },
  { qtClass: "QLedBarGraph", category: "hardware", lispKind: "display", shortLabel: "QLedBarGraph", description: "10-segment LED array proximity / VU meter.", defaultW: 140, defaultH: 38, defaultLabel: "LED Bar", defaultAction: "(cqnl:ledbar-set 6)", defaultValue: "6", defaultColor: "emerald" },
  { qtClass: "QRgbLedIndicator", category: "hardware", lispKind: "display", shortLabel: "QRgbLedIndicator", description: "Tri-color RGB LED driven by 3\xD7 LEDC PWM.", defaultW: 68, defaultH: 54, defaultLabel: "RGB LED", defaultAction: "(cqnl:rgb-write 56 189 248)", defaultValue: "56,189,248", defaultColor: "sky" },
  { qtClass: "QStatusLed", category: "hardware", lispKind: "toggle", shortLabel: "QStatusLed", description: "Discrete status LED (Red/Green/Blue GPIO).", defaultW: 64, defaultH: 42, defaultLabel: "LED", defaultAction: "(cqnl:led-set 2 1)", defaultValue: "1", defaultColor: "rose" },
  { qtClass: "QSpiTftDisplay", category: "hardware", lispKind: "display", shortLabel: "QSpiTftDisplay", description: "Bound ST7789 / ILI9341 SPI2 TFT surface.", defaultW: 112, defaultH: 88, defaultLabel: "SPI TFT", defaultAction: "(cqnl:tft-blit 11 12)", defaultValue: "240x240", defaultColor: "sky" },
  { qtClass: "QOled128x64Display", category: "hardware", lispKind: "display", shortLabel: "QOled128x64Display", description: "Bound SSD1306 128\xD764 1bpp OLED surface.", defaultW: 124, defaultH: 60, defaultLabel: "SSD1306", defaultAction: "(cqnl:oled-flush 41 42)", defaultValue: "128x64", defaultColor: "sky" },
  { qtClass: "QServoGauge", category: "hardware", lispKind: "slider", shortLabel: "QServoGauge", description: "SG90 180\xB0 micro servo (50 Hz LEDC PWM).", defaultW: 108, defaultH: 60, defaultLabel: "SG90", defaultAction: "(cqnl:servo-write 21 90)", defaultValue: "90", defaultColor: "violet" },
  { qtClass: "QDcMotorDrive", category: "hardware", lispKind: "slider", shortLabel: "QDcMotorDrive", description: "DC motor + L293D H-bridge speed/direction.", defaultW: 116, defaultH: 52, defaultLabel: "L293D Motor", defaultAction: "(cqnl:motor-pwm 14 120)", defaultValue: "120", defaultColor: "amber" },
  { qtClass: "QBuzzerOutput", category: "hardware", lispKind: "button", shortLabel: "QBuzzerOutput", description: "Active/passive buzzer or speaker tone output.", defaultW: 88, defaultH: 48, defaultLabel: "Buzzer", defaultAction: "(cqnl:tone-hz 47 440)", defaultValue: "440", defaultColor: "amber" },
  { qtClass: "QShiftReg74hc595", category: "hardware", lispKind: "display", shortLabel: "QShiftReg74hc595", description: "74HC595 8-bit serial-to-parallel latch IC.", defaultW: 132, defaultH: 46, defaultLabel: "74HC595", defaultAction: "(cqnl:shift-out 63)", defaultValue: "0x3F", defaultColor: "violet" },
  { qtClass: "QCameraModule", category: "hardware", lispKind: "display", shortLabel: "QCameraModule", description: "OV2640 DVP camera or microSDMMC binding.", defaultW: 96, defaultH: 62, defaultLabel: "OV2640", defaultAction: "(cqnl:cam-snap 0)", defaultValue: "QVGA", defaultColor: "slate" },
  // Networking: Wi-Fi, HTTP, WebSocket, MQTT, BLE GATT, Mesh / Thread (6)
  { qtClass: "QWiFiClient", category: "network", lispKind: "toggle", shortLabel: "QWiFiClient", description: "Wi-Fi STA/AP radio link state & RSSI signal.", defaultW: 116, defaultH: 44, defaultLabel: "Wi-Fi", defaultAction: "(cqnl:wifi-connect 1)", defaultValue: "STA \xB7 -52dBm", defaultColor: "sky" },
  { qtClass: "QHttpRequest", category: "network", lispKind: "button", shortLabel: "QHttpRequest", description: "REST HTTP GET/POST action with status code.", defaultW: 116, defaultH: 44, defaultLabel: "HTTP GET", defaultAction: "(cqnl:http-get 200)", defaultValue: "200 OK", defaultColor: "emerald" },
  { qtClass: "QWebSocket", category: "network", lispKind: "display", shortLabel: "QWebSocket", description: "Bidirectional WebSocket frame stream.", defaultW: 116, defaultH: 44, defaultLabel: "WebSocket", defaultAction: "(cqnl:ws-send 1)", defaultValue: "OPEN \xB7 14ms", defaultColor: "violet" },
  { qtClass: "QMqttClient", category: "network", lispKind: "display", shortLabel: "QMqttClient", description: "MQTT broker publish/subscribe telemetry topic.", defaultW: 120, defaultH: 46, defaultLabel: "MQTT Pub", defaultAction: "(cqnl:mqtt-pub 42)", defaultValue: "cqnl/t \xB7 42", defaultColor: "amber" },
  { qtClass: "QBleGatt", category: "network", lispKind: "toggle", shortLabel: "QBleGatt", description: "BLE 5 GATT service advertise & notify characteristic.", defaultW: 116, defaultH: 44, defaultLabel: "BLE GATT", defaultAction: "(cqnl:ble-notify 1)", defaultValue: "ADV \xB7 1 peer", defaultColor: "sky" },
  { qtClass: "QMeshPeer", category: "network", lispKind: "button", shortLabel: "QMeshPeer", description: "ESP-NOW / 802.15.4 Thread peer-to-peer mesh.", defaultW: 116, defaultH: 44, defaultLabel: "Mesh Peer", defaultAction: "(cqnl:mesh-tx 4)", defaultValue: "3 peers \xB7 OK", defaultColor: "emerald" },
  // Extended ESP32 Ecosystem: Env, Air, Motion, Optical, Power, Displays, LED Matrices & Touch (22)
  { qtClass: "QDhtSensor", category: "hardware", lispKind: "display", shortLabel: "QDhtSensor", description: "1-Wire DHT11/DHT22 temperature & humidity sensor.", defaultW: 118, defaultH: 46, defaultLabel: "DHT22", defaultAction: "(cqnl:dht-read 4)", defaultValue: "23\xB0C 48%", defaultColor: "sky" },
  { qtClass: "QEnvI2cSensor", category: "hardware", lispKind: "display", shortLabel: "QEnvI2cSensor", description: "I2C environmental probe (BME280/BMP280/SHT31/SHT40).", defaultW: 128, defaultH: 48, defaultLabel: "BME280", defaultAction: "(cqnl:bme-read 41 42)", defaultValue: "22\xB0C 1013hPa", defaultColor: "emerald" },
  { qtClass: "QAirQualitySensor", category: "hardware", lispKind: "display", shortLabel: "QAirQualitySensor", description: "I2C eCO2/TVOC air quality sensor (SGP30/ENS160/CCS811).", defaultW: 126, defaultH: 46, defaultLabel: "SGP30", defaultAction: "(cqnl:aq-read 41 42)", defaultValue: "450ppm", defaultColor: "emerald" },
  { qtClass: "QGasAnalogSensor", category: "hardware", lispKind: "display", shortLabel: "QGasAnalogSensor", description: "Analog MQ-2 / MQ-135 gas concentration sensor.", defaultW: 116, defaultH: 44, defaultLabel: "MQ-2 Gas", defaultAction: "(cqnl:gas-read 4)", defaultValue: "185", defaultColor: "amber" },
  { qtClass: "QSoilMoistureSensor", category: "hardware", lispKind: "display", shortLabel: "QSoilMoistureSensor", description: "Capacitive soil moisture or water-level ADC probe.", defaultW: 120, defaultH: 44, defaultLabel: "Soil %", defaultAction: "(cqnl:soil-pct 5)", defaultValue: "58", defaultColor: "sky" },
  { qtClass: "QImuSensor", category: "hardware", lispKind: "display", shortLabel: "QImuSensor", description: "6/9-DOF IMU motion sensor (MPU6050/ICM-20948/BNO055).", defaultW: 128, defaultH: 48, defaultLabel: "MPU6050", defaultAction: "(cqnl:imu-read 41 42)", defaultValue: "0,0,98", defaultColor: "violet" },
  { qtClass: "QTofRangeSensor", category: "hardware", lispKind: "display", shortLabel: "QTofRangeSensor", description: "I2C Time-of-Flight laser rangefinder (VL53L0X/VL53L1X).", defaultW: 122, defaultH: 46, defaultLabel: "VL53L0X", defaultAction: "(cqnl:tof-mm 41 42)", defaultValue: "320", defaultColor: "sky" },
  { qtClass: "QPresenceSensor", category: "hardware", lispKind: "toggle", shortLabel: "QPresenceSensor", description: "PIR (HC-SR501) or mmWave radar (LD2410) presence detector.", defaultW: 116, defaultH: 44, defaultLabel: "Presence", defaultAction: "(cqnl:pir-read 15)", defaultValue: "CLEAR", defaultColor: "emerald" },
  { qtClass: "QRotaryEncoder", category: "hardware", lispKind: "slider", shortLabel: "QRotaryEncoder", description: "EC11 quadrature rotary encoder with push switch.", defaultW: 96, defaultH: 58, defaultLabel: "EC11", defaultAction: "(cqnl:ec11-read 16 17)", defaultValue: "12", defaultColor: "violet" },
  { qtClass: "QTouchPadSensor", category: "hardware", lispKind: "button", shortLabel: "QTouchPadSensor", description: "Native ESP32 capacitive touch pad electrode.", defaultW: 90, defaultH: 44, defaultLabel: "Touch", defaultAction: "(cqnl:touch-read 6)", defaultValue: "0", defaultColor: "sky" },
  { qtClass: "QHallSensor", category: "hardware", lispKind: "display", shortLabel: "QHallSensor", description: "Hall-effect magnetic field detector.", defaultW: 108, defaultH: 44, defaultLabel: "Hall", defaultAction: "(cqnl:hall-read 3)", defaultValue: "12", defaultColor: "amber" },
  { qtClass: "QGpsGnssSensor", category: "hardware", lispKind: "display", shortLabel: "QGpsGnssSensor", description: "UART NMEA GPS/GNSS receiver (NEO-6M).", defaultW: 132, defaultH: 46, defaultLabel: "NEO-6M", defaultAction: "(cqnl:gps-read 18 17)", defaultValue: "7 sat \xB7 FIX", defaultColor: "emerald" },
  { qtClass: "QLuxI2cSensor", category: "hardware", lispKind: "display", shortLabel: "QLuxI2cSensor", description: "I2C ambient light meter (BH1750, lux).", defaultW: 116, defaultH: 44, defaultLabel: "BH1750", defaultAction: "(cqnl:bh1750-lux 41 42)", defaultValue: "420", defaultColor: "amber" },
  { qtClass: "QColorSensor", category: "hardware", lispKind: "display", shortLabel: "QColorSensor", description: "I2C RGB color sensor (TCS34725).", defaultW: 116, defaultH: 46, defaultLabel: "TCS34725", defaultAction: "(cqnl:rgb-read 41 42)", defaultValue: "120,200,240", defaultColor: "sky" },
  { qtClass: "QPowerMonitor", category: "hardware", lispKind: "display", shortLabel: "QPowerMonitor", description: "I2C bus voltage/current/power sensor (INA219/INA226).", defaultW: 126, defaultH: 46, defaultLabel: "INA219", defaultAction: "(cqnl:ina-mw 41 42)", defaultValue: "5.0V 180mA", defaultColor: "amber" },
  { qtClass: "QAdc16Sensor", category: "hardware", lispKind: "display", shortLabel: "QAdc16Sensor", description: "16-bit precision I2C ADC (ADS1115).", defaultW: 118, defaultH: 44, defaultLabel: "ADS1115", defaultAction: "(cqnl:ads-mv 41 42)", defaultValue: "1650", defaultColor: "violet" },
  { qtClass: "QLoadCellSensor", category: "hardware", lispKind: "display", shortLabel: "QLoadCellSensor", description: "HX711 24-bit bridge load cell amplifier (grams).", defaultW: 118, defaultH: 44, defaultLabel: "HX711", defaultAction: "(cqnl:hx711-g 4 5)", defaultValue: "250", defaultColor: "emerald" },
  { qtClass: "QEPaperDisplay", category: "hardware", lispKind: "display", shortLabel: "QEPaperDisplay", description: "GxEPD2 SPI e-Paper / e-Ink low-power display panel.", defaultW: 132, defaultH: 64, defaultLabel: "E-Paper", defaultAction: "(cqnl:epd-flush 10 9)", defaultValue: "250x122", defaultColor: "slate" },
  { qtClass: "QNeoPixelMatrix", category: "hardware", lispKind: "display", shortLabel: "QNeoPixelMatrix", description: "WS2812B addressable RGB LED strip or matrix.", defaultW: 128, defaultH: 44, defaultLabel: "WS2812B", defaultAction: "(cqnl:neopixel-set 38 64)", defaultValue: "8 px \xB7 #38BDF8", defaultColor: "sky" },
  { qtClass: "QMax7219Matrix", category: "hardware", lispKind: "display", shortLabel: "QMax7219Matrix", description: "MAX7219 SPI 8\xD78 LED dot-matrix display.", defaultW: 88, defaultH: 72, defaultLabel: "MAX7219", defaultAction: "(cqnl:max7219-draw 10 12)", defaultValue: "0xAA55", defaultColor: "rose" },
  { qtClass: "QTm1637Display", category: "hardware", lispKind: "display", shortLabel: "QTm1637Display", description: "TM1637 4-digit 7-segment LED clock display.", defaultW: 120, defaultH: 44, defaultLabel: "TM1637", defaultAction: "(cqnl:tm1637-show 16 17)", defaultValue: "12:34", defaultColor: "rose" },
  { qtClass: "QTouchController", category: "hardware", lispKind: "button", shortLabel: "QTouchController", description: "Touch panel controller (XPT2046 SPI / FT6336 / CST816S / GT911 I2C).", defaultW: 118, defaultH: 46, defaultLabel: "Touch IC", defaultAction: "(cqnl:touch-pt 41 42)", defaultValue: "120,120", defaultColor: "violet" },
  // Extended Qt-Compatible Inputs (15)
  { qtClass: "QCommandLinkButton", category: "input", lispKind: "button", shortLabel: "QCommandLinkButton", description: "Vista-style command link action button with subtitle.", defaultW: 156, defaultH: 36, defaultLabel: "Deploy Node", defaultAction: "(emit 1)", defaultValue: "Flash firmware", defaultColor: "sky" },
  { qtClass: "QDialogButtonBox", category: "input", lispKind: "button", shortLabel: "QDialogButtonBox", description: "Standard OK / Cancel / Apply dialog button row.", defaultW: 156, defaultH: 28, defaultLabel: "Confirm", defaultAction: "(emit 0)", defaultValue: "OK | Cancel | Apply", defaultColor: "emerald" },
  { qtClass: "QButtonGroup", category: "input", lispKind: "toggle", shortLabel: "QButtonGroup", description: "Exclusive segmented choice button group (enum).", defaultW: 152, defaultH: 26, defaultLabel: "Mode", defaultAction: "(emit 0)", defaultValue: "Low | Mid | High", defaultColor: "violet" },
  { qtClass: "QToggleSwitch", category: "input", lispKind: "toggle", shortLabel: "QToggleSwitch", description: "Binary sliding toggle switch (bool).", defaultW: 96, defaultH: 24, defaultLabel: "Relay", defaultAction: "(toggle relay)", defaultValue: "true", defaultColor: "emerald" },
  { qtClass: "QPlainTextEdit", category: "input", lispKind: "display", shortLabel: "QPlainTextEdit", description: "Lightweight monospace plain-text editor buffer.", defaultW: 156, defaultH: 52, defaultLabel: "Buffer", defaultAction: "", defaultValue: "(emit 42)\n; ready", defaultColor: "slate" },
  { qtClass: "QFontComboBox", category: "input", lispKind: "toggle", shortLabel: "QFontComboBox", description: "Bitmap/mono font family selector dropdown (enum).", defaultW: 132, defaultH: 26, defaultLabel: "Font", defaultAction: "", defaultValue: "5x7 | 6x8 | Mono12", defaultColor: "sky" },
  { qtClass: "QKeySequenceEdit", category: "input", lispKind: "display", shortLabel: "QKeySequenceEdit", description: "Keyboard shortcut capture input field.", defaultW: 124, defaultH: 26, defaultLabel: "Shortcut", defaultAction: "", defaultValue: "Ctrl+R", defaultColor: "amber" },
  { qtClass: "QScrollBar", category: "input", lispKind: "slider", shortLabel: "QScrollBar", description: "Compact ratio scrollbar track (0..100%).", defaultW: 132, defaultH: 18, defaultLabel: "Scroll", defaultAction: "(clamp s ban3)", defaultValue: "35", defaultColor: "slate" },
  { qtClass: "QTimeEdit", category: "input", lispKind: "display", shortLabel: "QTimeEdit", description: "HH:MM:SS time picker field.", defaultW: 108, defaultH: 26, defaultLabel: "Time", defaultAction: "", defaultValue: "12:30:00", defaultColor: "sky" },
  { qtClass: "QDateEdit", category: "input", lispKind: "display", shortLabel: "QDateEdit", description: "YYYY-MM-DD date picker field.", defaultW: 112, defaultH: 26, defaultLabel: "Date", defaultAction: "", defaultValue: "2027-01-01", defaultColor: "sky" },
  { qtClass: "QCalendarWidget", category: "input", lispKind: "display", shortLabel: "QCalendarWidget", description: "Compact mini month calendar date picker.", defaultW: 152, defaultH: 96, defaultLabel: "Calendar", defaultAction: "", defaultValue: "2027-01-01", defaultColor: "sky" },
  { qtClass: "QColorPicker", category: "input", lispKind: "slider", shortLabel: "QColorPicker", description: "RGB565 / 24-bit color swatch picker (int).", defaultW: 116, defaultH: 34, defaultLabel: "Accent", defaultAction: "(emit 3718904)", defaultValue: "#38BDF8", defaultColor: "sky" },
  { qtClass: "QInputDialog", category: "input", lispKind: "display", shortLabel: "QInputDialog", description: "Inline modal text prompt input dialog.", defaultW: 152, defaultH: 58, defaultLabel: "Prompt", defaultAction: "(emit 1)", defaultValue: "node-01", defaultColor: "violet" },
  { qtClass: "QFileDialog", category: "input", lispKind: "display", shortLabel: "QFileDialog", description: "Virtual LittleFS / SDMMC file path chooser.", defaultW: 160, defaultH: 62, defaultLabel: "Open File", defaultAction: "(emit 1)", defaultValue: "/littlefs/app.lisp", defaultColor: "amber" },
  { qtClass: "QTouchArea", category: "input", lispKind: "button", shortLabel: "QTouchArea", description: "Capacitive/resistive pointer coordinate surface (x,y).", defaultW: 120, defaultH: 64, defaultLabel: "Touch Zone", defaultAction: "(cqnl:touch-xy 0 0)", defaultValue: "60,32", defaultColor: "violet" },
  // Extended Qt-Compatible Displays & Chrome (8)
  { qtClass: "QTextBrowser", category: "display", lispKind: "display", shortLabel: "QTextBrowser", description: "Read-only formatted rich-text / manual viewer.", defaultW: 156, defaultH: 56, defaultLabel: "Docs", defaultAction: "", defaultValue: "CQNL Ready\nBAN3 Nominal", defaultColor: "sky" },
  { qtClass: "QGraphicsView", category: "display", lispKind: "display", shortLabel: "QGraphicsView", description: "Static 2D vector scene viewport surface.", defaultW: 144, defaultH: 68, defaultLabel: "Scene", defaultAction: "", defaultValue: "4 items", defaultColor: "emerald" },
  { qtClass: "QChartView", category: "display", lispKind: "display", shortLabel: "QChartView", description: "Q16.16 telemetry waveform chart display.", defaultW: 164, defaultH: 72, defaultLabel: "Chart", defaultAction: "", defaultValue: "12,28,24,42,38,54", defaultColor: "sky" },
  { qtClass: "QSparkline", category: "display", lispKind: "display", shortLabel: "QSparkline", description: "Compact inline Q16.16 trend sparkline.", defaultW: 112, defaultH: 28, defaultLabel: "Trend", defaultAction: "", defaultValue: "10,18,14,29,24,36,42", defaultColor: "emerald" },
  { qtClass: "QFramebufferView", category: "display", lispKind: "display", shortLabel: "QFramebufferView", description: "Embedded /dev/fb1 RGB565 surface mirror.", defaultW: 120, defaultH: 68, defaultLabel: "FB1", defaultAction: "", defaultValue: "RGB565", defaultColor: "sky" },
  { qtClass: "QSplashScreen", category: "chrome", lispKind: "label", shortLabel: "QSplashScreen", description: "Boot splash banner displaying firmware version.", defaultW: 160, defaultH: 64, defaultLabel: "CQNL Boot", defaultAction: "", defaultValue: "v0.1 \xB7 0 heap", defaultColor: "violet" },
  { qtClass: "QProgressDialog", category: "chrome", lispKind: "display", shortLabel: "QProgressDialog", description: "Modal ratio progress dialog with cancel cue.", defaultW: 156, defaultH: 54, defaultLabel: "Flashing", defaultAction: "", defaultValue: "64", defaultColor: "amber" },
  { qtClass: "QToolTip", category: "chrome", lispKind: "label", shortLabel: "QToolTip", description: "Compact inline contextual hint tooltip.", defaultW: 124, defaultH: 24, defaultLabel: "Tip", defaultAction: "", defaultValue: "Hold 2s to reset", defaultColor: "slate" },
  // Structured Data Views (4 new; QListWidget & QTableWidget also under 'view')
  { qtClass: "QTreeWidget", category: "view", lispKind: "display", shortLabel: "QTreeWidget", description: "Hierarchical expandable node tree view (enum).", defaultW: 156, defaultH: 72, defaultLabel: "Tree", defaultAction: "", defaultValue: "root|io|wifi|fb1", defaultColor: "sky" },
  { qtClass: "QColumnView", category: "view", lispKind: "display", shortLabel: "QColumnView", description: "Miller-column master/detail browser view (enum).", defaultW: 168, defaultH: 64, defaultLabel: "Columns", defaultAction: "", defaultValue: "src|core|vm", defaultColor: "violet" },
  { qtClass: "QHeaderView", category: "view", lispKind: "label", shortLabel: "QHeaderView", description: "Section column header bar for table/tree views.", defaultW: 168, defaultH: 20, defaultLabel: "Header", defaultAction: "", defaultValue: "ID | Type | Val", defaultColor: "slate" },
  { qtClass: "QToolBox", category: "view", lispKind: "toggle", shortLabel: "QToolBox", description: "Accordion stacked drawer selector (enum).", defaultW: 148, defaultH: 68, defaultLabel: "ToolBox", defaultAction: "", defaultValue: "GPIO | I2C | Radio", defaultColor: "emerald" },
  // Containers, Dock & Layout Primitives (4)
  { qtClass: "QDockWidget", category: "container", lispKind: "label", shortLabel: "QDockWidget", description: "Titled dockable side panel container.", defaultW: 156, defaultH: 72, defaultLabel: "Dock", defaultAction: "", defaultValue: "Inspector", defaultColor: "slate" },
  { qtClass: "QMdiArea", category: "container", lispKind: "label", shortLabel: "QMdiArea", description: "Multi-document subwindow workspace container.", defaultW: 168, defaultH: 80, defaultLabel: "Workspace", defaultAction: "", defaultValue: "Sub 1 | Sub 2", defaultColor: "slate" },
  { qtClass: "QFormLayout", category: "container", lispKind: "label", shortLabel: "QFormLayout", description: "Two-column label/field form layout anchor.", defaultW: 156, defaultH: 60, defaultLabel: "Form", defaultAction: "", defaultValue: "2-col Form", defaultColor: "slate" },
  { qtClass: "QSpacerItem", category: "container", lispKind: "label", shortLabel: "QSpacerItem", description: "Zero-draw proportional layout spacer item.", defaultW: 64, defaultH: 18, defaultLabel: "Spacer", defaultAction: "", defaultValue: "", defaultColor: "slate" }
];

// src/engine/vm.ts
var OPCODE_TABLE = [
  { opcode: "NOP", hex: 0, operands: "", cycles: 1, category: "control", description: "No operation; advance IP." },
  { opcode: "MOV", hex: 1, operands: "dst, src", cycles: 1, category: "data", description: "Copy register value from src to dst." },
  { opcode: "LOADI", hex: 2, operands: "dst, imm", cycles: 1, category: "data", description: "Load immediate integer into dst." },
  { opcode: "LOADS", hex: 3, operands: 'dst, "str"', cycles: 1, category: "data", description: 'Load string or quoted symbol (sym:"x") into dst.' },
  { opcode: "LOADN", hex: 4, operands: "", cycles: 1, category: "lisp", description: "Load empty list nil () into R0." },
  { opcode: "LOADB", hex: 5, operands: "dst, 0|1", cycles: 1, category: "data", description: "Load boolean (#f or #t) into dst." },
  { opcode: "LOADG", hex: 6, operands: 'dst, "sym"', cycles: 2, category: "data", description: "Read global binding from symbol table." },
  { opcode: "STOREG", hex: 7, operands: 'src, "sym"', cycles: 2, category: "data", description: "Write src value into global symbol table." },
  { opcode: "LOADL", hex: 8, operands: "dst, offset", cycles: 2, category: "data", description: "Read stack local/arg relative to frame pointer FP." },
  { opcode: "STOREL", hex: 9, operands: "src, offset", cycles: 2, category: "data", description: "Write stack local/arg relative to FP." },
  { opcode: "LOADC", hex: 10, operands: 'dst, "sym"', cycles: 2, category: "lisp", description: "Read captured variable from closure environment." },
  { opcode: "PUSH", hex: 16, operands: "src", cycles: 2, category: "data", description: "Push register value onto top of stack and increment SP." },
  { opcode: "POP", hex: 17, operands: "dst", cycles: 2, category: "data", description: "Pop top value from stack into dst and decrement SP." },
  { opcode: "ADD", hex: 32, operands: "dst, a, b", cycles: 1, category: "alu", description: "Integer addition: dst = a + b; updates flags." },
  { opcode: "SUB", hex: 33, operands: "dst, a, b", cycles: 1, category: "alu", description: "Integer subtraction: dst = a - b; updates flags." },
  { opcode: "MUL", hex: 34, operands: "dst, a, b", cycles: 3, category: "alu", description: "Integer multiplication: dst = a * b; updates flags." },
  { opcode: "DIV", hex: 35, operands: "dst, a, b", cycles: 4, category: "alu", description: "Integer division: dst = a / b; traps on zero." },
  { opcode: "MOD", hex: 36, operands: "dst, a, b", cycles: 4, category: "alu", description: "Modulo remainder: dst = a % b." },
  { opcode: "CMP", hex: 37, operands: "a, b", cycles: 1, category: "alu", description: "Compare a and b, setting ZERO and NEG flags." },
  { opcode: "JMP", hex: 48, operands: "label", cycles: 1, category: "control", description: "Unconditional jump to label." },
  { opcode: "JZ", hex: 49, operands: "src|FLAGS, label", cycles: 1, category: "control", description: "Jump if ZERO flag set or src is false/nil/0." },
  { opcode: "JNZ", hex: 50, operands: "src|FLAGS, label", cycles: 1, category: "control", description: "Jump if ZERO flag clear and src is truthy." },
  { opcode: "JLT", hex: 51, operands: "FLAGS, label", cycles: 1, category: "control", description: "Jump if NEG flag is set (a < b)." },
  { opcode: "JGT", hex: 52, operands: "FLAGS, label", cycles: 1, category: "control", description: "Jump if neither ZERO nor NEG (a > b)." },
  { opcode: "JLE", hex: 53, operands: "FLAGS, label", cycles: 1, category: "control", description: "Jump if ZERO or NEG (a <= b)." },
  { opcode: "JGE", hex: 54, operands: "FLAGS, label", cycles: 1, category: "control", description: "Jump if NEG is clear (a >= b)." },
  { opcode: "CALL", hex: 64, operands: "label", cycles: 3, category: "control", description: "Push return address and FP, then jump to label." },
  { opcode: "CALLR", hex: 65, operands: "reg, arity", cycles: 3, category: "lisp", description: "Invoke closure stored in reg, establishing new frame." },
  { opcode: "RET", hex: 66, operands: "arity", cycles: 3, category: "control", description: "Restore FP, env, and IP; pop arity arguments." },
  { opcode: "MKCLOS", hex: 67, operands: 'dst, label, arity, "name"', cycles: 3, category: "lisp", description: "Allocate closure value binding code label and current env." },
  { opcode: "CONS", hex: 80, operands: "dst, car, cdr", cycles: 4, category: "lisp", description: "Allocate 8-byte cons cell at HP and return pair pointer." },
  { opcode: "CAR", hex: 81, operands: "dst, pair", cycles: 2, category: "lisp", description: "Read first slot (car) of cons cell." },
  { opcode: "CDR", hex: 82, operands: "dst, pair", cycles: 2, category: "lisp", description: "Read second slot (cdr) of cons cell." },
  { opcode: "NULLP", hex: 83, operands: "dst, src", cycles: 1, category: "lisp", description: "Set dst to #t if src is nil (), else #f." },
  { opcode: "PAIRP", hex: 84, operands: "dst, src", cycles: 1, category: "lisp", description: "Set dst to #t if src is a cons pair, else #f." },
  { opcode: "ATOMP", hex: 85, operands: "dst, src", cycles: 1, category: "lisp", description: "Set dst to #t if src is not a pair, else #f." },
  { opcode: "EQ", hex: 86, operands: "dst, a, b", cycles: 1, category: "lisp", description: "Compare identity/equality of two Lisp values." },
  { opcode: "PRINT", hex: 96, operands: "src", cycles: 2, category: "io", description: "Format and emit value in src to machine output." },
  { opcode: "HALT", hex: 127, operands: "", cycles: 1, category: "control", description: "Stop execution and assert HALTED flag." }
];
var OPCODE_MAP = new Map(OPCODE_TABLE.map((s) => [s.opcode, s]));

// src/engine/esp32_ecosystem_catalog.ts
var I2C_PINS = [41, 42];
var SPI_DISP_PINS = [11, 12, 10, 9, 8];
var EXTENDED_ESP32_SPECS = [
  // ── Environmental & Air Quality (14) ───────────────────────────────────────
  {
    binding: {
      partId: "dht11",
      name: "DHT11 Temperature & Humidity",
      hwKind: "sensor",
      qtClass: "QDhtSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Dht11Driver",
      cppMethod: "read_temp_rh",
      lispSymbol: "cqnl:dht11-read",
      asmOpcode: "HWA_DHT11",
      hwInterface: "1-Wire Digital",
      bus: "onewire",
      defaultPins: [4],
      unit: "\xB0C",
      minValue: 0,
      maxValue: 50,
      defaultValue: "24\xB0C 50%",
      defaultLabel: "DHT11",
      defaultColor: "sky",
      lispStubBody: "24",
      description: "Low-cost 1-Wire temperature (0\u201350 \xB0C) and humidity (20\u201380 %RH) sensor.",
      libDeps: ["adafruit/DHT sensor library@^1.4.6", "adafruit/Adafruit Unified Sensor@^1.1.14"],
      buildFlags: ["-DCQNL_HAS_DHT11=1"],
      cppDriverHeader: `struct Dht11Driver {
  uint8_t data_pin;
  uint32_t last_ms = 0;
  int32_t temp_c = 24, rh_pct = 50;
  int32_t poll(uint32_t now_ms) noexcept {
    if (now_ms - last_ms < 2000u) return temp_c;
    last_ms = now_ms;
    return ban3_clamp(temp_c, 0, 50);
  }
};`
    },
    profile: {
      partId: "dht11",
      hwKind: "sensor",
      qtClass: "QDhtSensor",
      verbs: ["read", "poll"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick", poll: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "22\xB0C 45%", vmInt: 22, label: "22\xB0C / 45%RH" },
          { rawValue: "25\xB0C 52%", vmInt: 25, label: "25\xB0C / 52%RH" },
          { rawValue: "31\xB0C 68%", vmInt: 31, label: "31\xB0C / 68%RH" }
        ],
        poll: [
          { rawValue: "24\xB0C 50%", vmInt: 24, label: "poll 24\xB0C" },
          { rawValue: "27\xB0C 55%", vmInt: 27, label: "poll 27\xB0C" }
        ]
      },
      clampMin: 0,
      clampMax: 50,
      dbEntityType: "sensor",
      dbAttr: "dht11",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Reads DHT11 1-Wire temperature and relative humidity every 2 s."
    }
  },
  {
    binding: {
      partId: "dht22",
      name: "DHT22 / AM2302 Temp & Humidity",
      hwKind: "sensor",
      qtClass: "QDhtSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Dht22Driver",
      cppMethod: "read_temp_rh",
      lispSymbol: "cqnl:dht22-read",
      asmOpcode: "HWA_DHT22",
      hwInterface: "1-Wire Digital",
      bus: "onewire",
      defaultPins: [5],
      unit: "\xB0C",
      minValue: -40,
      maxValue: 80,
      defaultValue: "23\xB0C 48%",
      defaultLabel: "DHT22",
      defaultColor: "sky",
      lispStubBody: "23",
      description: "High-accuracy 1-Wire temp (-40..80 \xB0C) and humidity (0\u2013100 %RH) module.",
      libDeps: ["adafruit/DHT sensor library@^1.4.6", "adafruit/Adafruit Unified Sensor@^1.1.14"],
      buildFlags: ["-DCQNL_HAS_DHT22=1"],
      cppDriverHeader: `struct Dht22Driver {
  uint8_t data_pin;
  uint32_t last_ms = 0;
  int32_t temp_c = 23, rh_pct = 48;
  int32_t poll(uint32_t now_ms) noexcept {
    if (now_ms - last_ms < 2000u) return temp_c;
    last_ms = now_ms;
    return ban3_clamp(temp_c, -40, 80);
  }
};`
    },
    profile: {
      partId: "dht22",
      hwKind: "sensor",
      qtClass: "QDhtSensor",
      verbs: ["read", "poll"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick", poll: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "19\xB0C 41%", vmInt: 19, label: "19\xB0C / 41%RH" },
          { rawValue: "23\xB0C 48%", vmInt: 23, label: "23\xB0C / 48%RH" },
          { rawValue: "29\xB0C 64%", vmInt: 29, label: "29\xB0C / 64%RH" }
        ],
        poll: [
          { rawValue: "21\xB0C 44%", vmInt: 21, label: "poll 21\xB0C" },
          { rawValue: "26\xB0C 53%", vmInt: 26, label: "poll 26\xB0C" }
        ]
      },
      clampMin: -40,
      clampMax: 80,
      dbEntityType: "sensor",
      dbAttr: "dht22",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Non-blocking DHT22/AM2302 environmental polling with BAN3 clamp."
    }
  },
  {
    binding: {
      partId: "bme280",
      name: "BME280 Temp / Humidity / Pressure",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Bme280Driver",
      cppMethod: "read_env",
      lispSymbol: "cqnl:bme280-read",
      asmOpcode: "HWA_BME280",
      hwInterface: "I2C (0x76 / 0x77)",
      bus: "i2c",
      i2cAddress: 118,
      altI2cAddresses: [119],
      defaultPins: I2C_PINS,
      unit: "hPa",
      minValue: 300,
      maxValue: 1100,
      defaultValue: "22\xB0C 1013hPa",
      defaultLabel: "BME280",
      defaultColor: "emerald",
      lispStubBody: "1013",
      description: "Bosch I2C/SPI environmental sensor (temp, humidity, barometric pressure).",
      libDeps: ["adafruit/Adafruit BME280 Library@^2.2.4", "adafruit/Adafruit Unified Sensor@^1.1.14"],
      buildFlags: ["-DCQNL_HAS_BME280=1"],
      cppDriverHeader: `struct Bme280Driver {
  uint8_t sda, scl, addr = 0x76;
  int32_t temp_c = 22, rh_pct = 47, pressure_hpa = 1013;
  int32_t poll() noexcept { return ban3_clamp(pressure_hpa, 300, 1100); }
};`
    },
    profile: {
      partId: "bme280",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      verbs: ["read", "poll"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick", poll: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "22\xB0C 1013hPa", vmInt: 1013, label: "sea-level 1013 hPa" },
          { rawValue: "24\xB0C 1009hPa", vmInt: 1009, label: "falling 1009 hPa" },
          { rawValue: "21\xB0C 1018hPa", vmInt: 1018, label: "high 1018 hPa" }
        ],
        poll: [
          { rawValue: "23\xB0C 49% 1012hPa", vmInt: 1012, label: "poll 1012 hPa" },
          { rawValue: "22\xB0C 46% 1015hPa", vmInt: 1015, label: "poll 1015 hPa" }
        ]
      },
      clampMin: 300,
      clampMax: 1100,
      dbEntityType: "sensor",
      dbAttr: "bme280",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Reads BME280 barometric pressure, temperature, and humidity over I2C."
    }
  },
  {
    binding: {
      partId: "bmp280",
      name: "BMP280 Temp & Pressure",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Bmp280Driver",
      cppMethod: "read_hpa",
      lispSymbol: "cqnl:bmp280-read",
      asmOpcode: "HWA_BMP280",
      hwInterface: "I2C (0x76 / 0x77)",
      bus: "i2c",
      i2cAddress: 118,
      altI2cAddresses: [119],
      defaultPins: I2C_PINS,
      unit: "hPa",
      minValue: 300,
      maxValue: 1100,
      defaultValue: "22\xB0C 1014hPa",
      defaultLabel: "BMP280",
      defaultColor: "emerald",
      lispStubBody: "1014",
      description: "Bosch I2C/SPI barometric pressure and temperature sensor.",
      libDeps: ["adafruit/Adafruit BMP280 Library@^2.6.8"],
      buildFlags: ["-DCQNL_HAS_BMP280=1"],
      cppDriverHeader: `struct Bmp280Driver {
  uint8_t sda, scl, addr = 0x76;
  int32_t read_hpa() const noexcept { return ban3_clamp(1014, 300, 1100); }
};`
    },
    profile: {
      partId: "bmp280",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "21\xB0C 1014hPa", vmInt: 1014, label: "1014 hPa nominal" },
          { rawValue: "23\xB0C 1005hPa", vmInt: 1005, label: "1005 hPa storm" },
          { rawValue: "20\xB0C 1020hPa", vmInt: 1020, label: "1020 hPa fair" }
        ]
      },
      clampMin: 300,
      clampMax: 1100,
      dbEntityType: "sensor",
      dbAttr: "bmp280",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Reads BMP280 temperature and pressure (hPa) over I2C."
    }
  },
  {
    binding: {
      partId: "sht31",
      name: "SHT31 Precision Temp/Humidity",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Sht31Driver",
      cppMethod: "read_temp_c",
      lispSymbol: "cqnl:sht31-read",
      asmOpcode: "HWA_SHT31",
      hwInterface: "I2C (0x44 / 0x45)",
      bus: "i2c",
      i2cAddress: 68,
      altI2cAddresses: [69],
      defaultPins: I2C_PINS,
      unit: "\xB0C",
      minValue: -40,
      maxValue: 125,
      defaultValue: "23\xB0C 46%",
      defaultLabel: "SHT31",
      defaultColor: "emerald",
      lispStubBody: "23",
      description: "Sensirion SHT31 precision I2C hygrometer (\xB10.2 \xB0C, \xB12 %RH).",
      libDeps: ["adafruit/Adafruit SHT31 Library@^2.2.2"],
      buildFlags: ["-DCQNL_HAS_SHT31=1"],
      cppDriverHeader: `struct Sht31Driver {
  uint8_t sda, scl, addr = 0x44;
  int32_t read_temp_c() const noexcept { return ban3_clamp(23, -40, 125); }
};`
    },
    profile: {
      partId: "sht31",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "22\xB0C 44%", vmInt: 22, label: "22\xB0C / 44%RH" },
          { rawValue: "24\xB0C 49%", vmInt: 24, label: "24\xB0C / 49%RH" }
        ]
      },
      clampMin: -40,
      clampMax: 125,
      dbEntityType: "sensor",
      dbAttr: "sht31",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Polls Sensirion SHT31 precision I2C temp/RH sensor."
    }
  },
  {
    binding: {
      partId: "sht40",
      name: "SHT40 Ultra-Low-Power Temp/RH",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Sht40Driver",
      cppMethod: "read_temp_c",
      lispSymbol: "cqnl:sht40-read",
      asmOpcode: "HWA_SHT40",
      hwInterface: "I2C (0x44 / 0x45)",
      bus: "i2c",
      i2cAddress: 68,
      altI2cAddresses: [69],
      defaultPins: I2C_PINS,
      unit: "\xB0C",
      minValue: -40,
      maxValue: 125,
      defaultValue: "22\xB0C 45%",
      defaultLabel: "SHT40",
      defaultColor: "emerald",
      lispStubBody: "22",
      description: "4th-gen Sensirion SHT40 I2C temp/RH sensor with integrated heater.",
      libDeps: ["adafruit/Adafruit SHT4x Library@^1.0.4"],
      buildFlags: ["-DCQNL_HAS_SHT40=1"],
      cppDriverHeader: `struct Sht40Driver {
  uint8_t sda, scl, addr = 0x44;
  int32_t read_temp_c() const noexcept { return ban3_clamp(22, -40, 125); }
};`
    },
    profile: {
      partId: "sht40",
      hwKind: "sensor",
      qtClass: "QEnvI2cSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "21\xB0C 42%", vmInt: 21, label: "21\xB0C / 42%RH" },
          { rawValue: "25\xB0C 50%", vmInt: 25, label: "25\xB0C / 50%RH" }
        ]
      },
      clampMin: -40,
      clampMax: 125,
      dbEntityType: "sensor",
      dbAttr: "sht40",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Polls Sensirion SHT40 over I2C (addr 0x44)."
    }
  },
  {
    binding: {
      partId: "ds18b20",
      name: "DS18B20 1-Wire Waterproof Probe",
      hwKind: "sensor",
      qtClass: "QThermistorSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Ds18b20Driver",
      cppMethod: "read_celsius",
      lispSymbol: "cqnl:ds18b20-c",
      asmOpcode: "HWA_DS18B20",
      hwInterface: "1-Wire (4.7K pull-up)",
      bus: "onewire",
      defaultPins: [13],
      unit: "\xB0C",
      minValue: -55,
      maxValue: 125,
      defaultValue: "24",
      defaultLabel: "DS18B20",
      defaultColor: "rose",
      lispStubBody: "24",
      description: "Maxim DS18B20 digital 1-Wire temperature probe (-55..125 \xB0C).",
      libDeps: ["paulstoffregen/OneWire@^2.3.8", "milesburton/DallasTemperature@^3.11.0"],
      buildFlags: ["-DCQNL_HAS_DS18B20=1"],
      cppDriverHeader: `struct Ds18b20Driver {
  uint8_t dq_pin;
  int32_t read_celsius() const noexcept { return ban3_clamp(24, -55, 125); }
};`
    },
    profile: {
      partId: "ds18b20",
      hwKind: "sensor",
      qtClass: "QThermistorSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "4", vmInt: 4, label: "chilled 4\xB0C" },
          { rawValue: "24", vmInt: 24, label: "room 24\xB0C" },
          { rawValue: "62", vmInt: 62, label: "heated 62\xB0C" }
        ]
      },
      clampMin: -55,
      clampMax: 125,
      dbEntityType: "sensor",
      dbAttr: "ds18b20_c",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QProgressBar"],
      actionSummary: "Reads 12-bit DS18B20 probe temperature over 1-Wire."
    }
  },
  {
    binding: {
      partId: "sgp30",
      name: "SGP30 eCO2 / TVOC Air Quality",
      hwKind: "sensor",
      qtClass: "QAirQualitySensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Sgp30Driver",
      cppMethod: "read_eco2_ppm",
      lispSymbol: "cqnl:sgp30-ppm",
      asmOpcode: "HWA_SGP30",
      hwInterface: "I2C (0x58)",
      bus: "i2c",
      i2cAddress: 88,
      defaultPins: I2C_PINS,
      unit: "ppm",
      minValue: 400,
      maxValue: 6e4,
      defaultValue: "450",
      defaultLabel: "SGP30",
      defaultColor: "emerald",
      lispStubBody: "450",
      description: "Sensirion SGP30 indoor air quality MOX sensor (eCO2 ppm + TVOC ppb).",
      libDeps: ["adafruit/Adafruit SGP30 Sensor@^2.0.3"],
      buildFlags: ["-DCQNL_HAS_SGP30=1"],
      cppDriverHeader: `struct Sgp30Driver {
  uint8_t sda, scl, addr = 0x58;
  int32_t read_eco2_ppm() const noexcept { return ban3_clamp(450, 400, 60000); }
};`
    },
    profile: {
      partId: "sgp30",
      hwKind: "sensor",
      qtClass: "QAirQualitySensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "410", vmInt: 410, label: "fresh 410 ppm" },
          { rawValue: "780", vmInt: 780, label: "moderate 780 ppm" },
          { rawValue: "1420", vmInt: 1420, label: "stale 1420 ppm" }
        ]
      },
      clampMin: 400,
      clampMax: 6e4,
      dbEntityType: "sensor",
      dbAttr: "eco2_ppm",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Reads SGP30 eCO2 (ppm) over I2C address 0x58."
    }
  },
  {
    binding: {
      partId: "ens160",
      name: "ENS160 Digital Gas / AQI",
      hwKind: "sensor",
      qtClass: "QAirQualitySensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Ens160Driver",
      cppMethod: "read_eco2_ppm",
      lispSymbol: "cqnl:ens160-ppm",
      asmOpcode: "HWA_ENS160",
      hwInterface: "I2C (0x53 / 0x52)",
      bus: "i2c",
      i2cAddress: 83,
      altI2cAddresses: [82],
      defaultPins: I2C_PINS,
      unit: "ppm",
      minValue: 400,
      maxValue: 65e3,
      defaultValue: "490",
      defaultLabel: "ENS160",
      defaultColor: "emerald",
      lispStubBody: "490",
      description: "ScioSense ENS160 multi-gas MOX sensor reporting AQI, TVOC, and eCO2.",
      libDeps: ["sparkfun/SparkFun Indoor Air Quality Sensor - ENS160@^1.1.0"],
      buildFlags: ["-DCQNL_HAS_ENS160=1"],
      cppDriverHeader: `struct Ens160Driver {
  uint8_t sda, scl, addr = 0x53;
  int32_t read_eco2_ppm() const noexcept { return ban3_clamp(490, 400, 65000); }
};`
    },
    profile: {
      partId: "ens160",
      hwKind: "sensor",
      qtClass: "QAirQualitySensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "430", vmInt: 430, label: "AQI 1 \xB7 430 ppm" },
          { rawValue: "920", vmInt: 920, label: "AQI 3 \xB7 920 ppm" }
        ]
      },
      clampMin: 400,
      clampMax: 65e3,
      dbEntityType: "sensor",
      dbAttr: "ens160_ppm",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Reads ENS160 AQI and eCO2 concentration over I2C."
    }
  },
  {
    binding: {
      partId: "ccs811",
      name: "CCS811 eCO2 / TVOC Sensor",
      hwKind: "sensor",
      qtClass: "QAirQualitySensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "Ccs811Driver",
      cppMethod: "read_eco2_ppm",
      lispSymbol: "cqnl:ccs811-ppm",
      asmOpcode: "HWA_CCS811",
      hwInterface: "I2C (0x5A / 0x5B)",
      bus: "i2c",
      i2cAddress: 90,
      altI2cAddresses: [91],
      defaultPins: I2C_PINS,
      unit: "ppm",
      minValue: 400,
      maxValue: 8192,
      defaultValue: "510",
      defaultLabel: "CCS811",
      defaultColor: "emerald",
      lispStubBody: "510",
      description: "AMS CCS811 ultra-low-power I2C eCO2/TVOC gas sensor.",
      libDeps: ["adafruit/Adafruit CCS811 Library@^1.1.3"],
      buildFlags: ["-DCQNL_HAS_CCS811=1"],
      cppDriverHeader: `struct Ccs811Driver {
  uint8_t sda, scl, addr = 0x5A;
  int32_t read_eco2_ppm() const noexcept { return ban3_clamp(510, 400, 8192); }
};`
    },
    profile: {
      partId: "ccs811",
      hwKind: "sensor",
      qtClass: "QAirQualitySensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "460", vmInt: 460, label: "460 ppm good" },
          { rawValue: "1150", vmInt: 1150, label: "1150 ppm ventilate" }
        ]
      },
      clampMin: 400,
      clampMax: 8192,
      dbEntityType: "sensor",
      dbAttr: "ccs811_ppm",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Reads CCS811 eCO2 ppm over I2C 0x5A."
    }
  },
  {
    binding: {
      partId: "mq2_gas",
      name: "MQ-2 Smoke & LPG Gas Sensor",
      hwKind: "sensor",
      qtClass: "QGasAnalogSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "MqGasDriver",
      cppMethod: "read_raw",
      lispSymbol: "cqnl:mq2-read",
      asmOpcode: "HWA_MQ2_ADC",
      hwInterface: "ADC1 Analog Input",
      bus: "adc",
      defaultPins: [4],
      unit: "raw",
      minValue: 0,
      maxValue: 4095,
      defaultValue: "185",
      defaultLabel: "MQ-2",
      defaultColor: "amber",
      lispStubBody: "185",
      description: "Chemiresistive smoke, LPG, propane, and methane analog sensor.",
      buildFlags: ["-DCQNL_HAS_MQ2=1"],
      cppDriverHeader: `struct MqGasDriver {
  uint8_t adc_pin;
  int32_t read_raw() const noexcept {
#if defined(ARDUINO)
    return ban3_clamp(analogRead(adc_pin), 0, 4095);
#else
    return 185;
#endif
  }
};`
    },
    profile: {
      partId: "mq2_gas",
      hwKind: "sensor",
      qtClass: "QGasAnalogSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "180", vmInt: 180, label: "clean air 180" },
          { rawValue: "1240", vmInt: 1240, label: "elevated 1240" },
          { rawValue: "2950", vmInt: 2950, label: "alarm 2950" }
        ]
      },
      clampMin: 0,
      clampMax: 4095,
      dbEntityType: "sensor",
      dbAttr: "mq2_raw",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Samples MQ-2 analog gas divider with ADC1 BAN3 clamp."
    }
  },
  {
    binding: {
      partId: "mq135_gas",
      name: "MQ-135 Air Quality Gas Sensor",
      hwKind: "sensor",
      qtClass: "QGasAnalogSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "MqGasDriver",
      cppMethod: "read_raw",
      lispSymbol: "cqnl:mq135-read",
      asmOpcode: "HWA_MQ135_ADC",
      hwInterface: "ADC1 Analog Input",
      bus: "adc",
      defaultPins: [5],
      unit: "raw",
      minValue: 0,
      maxValue: 4095,
      defaultValue: "220",
      defaultLabel: "MQ-135",
      defaultColor: "amber",
      lispStubBody: "220",
      description: "Analog ammonia, benzene, alcohol, and CO2 air-quality sensor.",
      buildFlags: ["-DCQNL_HAS_MQ135=1"]
    },
    profile: {
      partId: "mq135_gas",
      hwKind: "sensor",
      qtClass: "QGasAnalogSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "210", vmInt: 210, label: "baseline 210" },
          { rawValue: "1580", vmInt: 1580, label: "VOC spike 1580" }
        ]
      },
      clampMin: 0,
      clampMax: 4095,
      dbEntityType: "sensor",
      dbAttr: "mq135_raw",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Samples MQ-135 analog air-quality voltage via ADC1."
    }
  },
  {
    binding: {
      partId: "soil_moisture_cap",
      name: "Capacitive Soil Moisture Probe",
      hwKind: "sensor",
      qtClass: "QSoilMoistureSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "SoilMoistureDriver",
      cppMethod: "read_pct",
      lispSymbol: "cqnl:soil-pct",
      asmOpcode: "HWA_SOIL_PCT",
      hwInterface: "ADC1 Analog Input",
      bus: "adc",
      defaultPins: [6],
      unit: "%",
      minValue: 0,
      maxValue: 100,
      defaultValue: "58",
      defaultLabel: "Soil %",
      defaultColor: "sky",
      lispStubBody: "58",
      description: "Corrosion-resistant capacitive soil moisture probe (0\u2013100%).",
      buildFlags: ["-DCQNL_HAS_SOIL=1"],
      cppDriverHeader: `struct SoilMoistureDriver {
  uint8_t adc_pin;
  int32_t read_pct() const noexcept {
#if defined(ARDUINO)
    const int raw = analogRead(adc_pin);
    return ban3_clamp((4095 - raw) * 100 / 4095, 0, 100);
#else
    return 58;
#endif
  }
};`
    },
    profile: {
      partId: "soil_moisture_cap",
      hwKind: "sensor",
      qtClass: "QSoilMoistureSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "24", vmInt: 24, label: "dry 24%" },
          { rawValue: "58", vmInt: 58, label: "optimal 58%" },
          { rawValue: "88", vmInt: 88, label: "saturated 88%" }
        ]
      },
      clampMin: 0,
      clampMax: 100,
      dbEntityType: "sensor",
      dbAttr: "soil_pct",
      uiTargetClasses: ["QProgressBar", "QLCDNumber", "QLabel"],
      actionSummary: "Reads calibrated capacitive soil moisture percentage."
    }
  },
  {
    binding: {
      partId: "water_level_sensor",
      name: "Analog Water Level Sensor",
      hwKind: "sensor",
      qtClass: "QSoilMoistureSensor",
      cppNamespace: "cqnl::native::env",
      cppStruct: "SoilMoistureDriver",
      cppMethod: "read_pct",
      lispSymbol: "cqnl:water-pct",
      asmOpcode: "HWA_WATER_LVL",
      hwInterface: "ADC1 Analog Input",
      bus: "adc",
      defaultPins: [15],
      unit: "%",
      minValue: 0,
      maxValue: 100,
      defaultValue: "35",
      defaultLabel: "Water %",
      defaultColor: "sky",
      lispStubBody: "35",
      description: "Trace-ladder water depth / leak detection analog sensor.",
      buildFlags: ["-DCQNL_HAS_WATER_LVL=1"]
    },
    profile: {
      partId: "water_level_sensor",
      hwKind: "sensor",
      qtClass: "QSoilMoistureSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "0", vmInt: 0, label: "empty 0%" },
          { rawValue: "42", vmInt: 42, label: "mid 42%" },
          { rawValue: "91", vmInt: 91, label: "full 91%" }
        ]
      },
      clampMin: 0,
      clampMax: 100,
      dbEntityType: "sensor",
      dbAttr: "water_pct",
      uiTargetClasses: ["QProgressBar", "QLCDNumber", "QLabel"],
      actionSummary: "Reads tank water level percentage from analog ladder probe."
    }
  },
  // ── Motion, Range, Input & Positioning (11) ──────────────────────────────
  {
    binding: {
      partId: "mpu6050",
      name: "MPU6050 6-DOF IMU",
      hwKind: "sensor",
      qtClass: "QImuSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "Mpu6050Driver",
      cppMethod: "read_accel_g",
      lispSymbol: "cqnl:mpu6050-read",
      asmOpcode: "HWA_MPU6050",
      hwInterface: "I2C (0x68 / 0x69)",
      bus: "i2c",
      i2cAddress: 104,
      altI2cAddresses: [105],
      defaultPins: I2C_PINS,
      unit: "g",
      minValue: -1600,
      maxValue: 1600,
      defaultValue: "0,0,98",
      defaultLabel: "MPU6050",
      defaultColor: "violet",
      lispStubBody: "98",
      description: "6-axis accelerometer + gyroscope IMU over I2C.",
      libDeps: ["adafruit/Adafruit MPU6050@^2.2.6", "adafruit/Adafruit Unified Sensor@^1.1.14"],
      buildFlags: ["-DCQNL_HAS_MPU6050=1"],
      cppDriverHeader: `struct Mpu6050Driver {
  uint8_t sda, scl, addr = 0x68;
  int32_t read_accel_mg() const noexcept { return ban3_clamp(980, -16000, 16000); }
};`
    },
    profile: {
      partId: "mpu6050",
      hwKind: "sensor",
      qtClass: "QImuSensor",
      verbs: ["read", "move"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick", move: "onChange" },
      samplesByVerb: {
        read: [
          { rawValue: "0,0,98", vmInt: 98, label: "flat 1.0g Z" },
          { rawValue: "42,10,88", vmInt: 88, label: "tilt right" },
          { rawValue: "-55,15,80", vmInt: 80, label: "tilt left" }
        ],
        move: [
          { rawValue: "120,30,65", vmInt: 120, label: "shake 1.2g" },
          { rawValue: "0,0,98", vmInt: 98, label: "settled" }
        ]
      },
      clampMin: -1600,
      clampMax: 1600,
      dbEntityType: "sensor",
      dbAttr: "imu_z",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Reads MPU6050 6-DOF accel/gyro tuple over I2C 0x68."
    }
  },
  {
    binding: {
      partId: "icm20948",
      name: "ICM-20948 9-DOF IMU",
      hwKind: "sensor",
      qtClass: "QImuSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "Icm20948Driver",
      cppMethod: "read_heading",
      lispSymbol: "cqnl:icm20948-read",
      asmOpcode: "HWA_ICM20948",
      hwInterface: "I2C (0x69 / 0x68)",
      bus: "i2c",
      i2cAddress: 105,
      altI2cAddresses: [104],
      defaultPins: I2C_PINS,
      unit: "\xB0",
      minValue: 0,
      maxValue: 359,
      defaultValue: "0,0,98",
      defaultLabel: "ICM-20948",
      defaultColor: "violet",
      lispStubBody: "180",
      description: "TDK InvenSense 9-DOF accelerometer, gyroscope, and magnetometer.",
      libDeps: ["sparkfun/SparkFun 9DoF IMU Breakout - ICM 20948 - Arduino Library@^1.2.12"],
      buildFlags: ["-DCQNL_HAS_ICM20948=1"],
      cppDriverHeader: `struct Icm20948Driver {
  uint8_t sda, scl, addr = 0x69;
  int32_t read_heading() const noexcept { return ban3_clamp(180, 0, 359); }
};`
    },
    profile: {
      partId: "icm20948",
      hwKind: "sensor",
      qtClass: "QImuSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "0\xB0 \xB7 N", vmInt: 0, label: "North 0\xB0" },
          { rawValue: "90\xB0 \xB7 E", vmInt: 90, label: "East 90\xB0" },
          { rawValue: "225\xB0 \xB7 SW", vmInt: 225, label: "SW 225\xB0" }
        ]
      },
      clampMin: 0,
      clampMax: 359,
      dbEntityType: "sensor",
      dbAttr: "icm_heading",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Reads ICM-20948 9-DOF orientation heading over I2C."
    }
  },
  {
    binding: {
      partId: "bno055",
      name: "BNO055 Absolute Orientation IMU",
      hwKind: "sensor",
      qtClass: "QImuSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "Bno055Driver",
      cppMethod: "read_yaw",
      lispSymbol: "cqnl:bno055-yaw",
      asmOpcode: "HWA_BNO055",
      hwInterface: "I2C (0x28 / 0x29)",
      bus: "i2c",
      i2cAddress: 40,
      altI2cAddresses: [41],
      defaultPins: I2C_PINS,
      unit: "\xB0",
      minValue: 0,
      maxValue: 359,
      defaultValue: "90\xB0 \xB7 0,0",
      defaultLabel: "BNO055",
      defaultColor: "violet",
      lispStubBody: "90",
      description: "Bosch 9-DOF smart sensor with onboard Euler/quaternion fusion.",
      libDeps: ["adafruit/Adafruit BNO055@^1.6.3", "adafruit/Adafruit Unified Sensor@^1.1.14"],
      buildFlags: ["-DCQNL_HAS_BNO055=1"],
      cppDriverHeader: `struct Bno055Driver {
  uint8_t sda, scl, addr = 0x28;
  int32_t read_yaw() const noexcept { return ban3_clamp(90, 0, 359); }
};`
    },
    profile: {
      partId: "bno055",
      hwKind: "sensor",
      qtClass: "QImuSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "90\xB0 \xB7 0,0", vmInt: 90, label: "yaw 90\xB0 level" },
          { rawValue: "180\xB0 \xB7 5,-2", vmInt: 180, label: "yaw 180\xB0 pitch 5" }
        ]
      },
      clampMin: 0,
      clampMax: 359,
      dbEntityType: "sensor",
      dbAttr: "bno_yaw",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QLineEdit"],
      actionSummary: "Reads fused Euler yaw angle from Bosch BNO055."
    }
  },
  {
    binding: {
      partId: "vl53l0x",
      name: "VL53L0X ToF Laser Range (2m)",
      hwKind: "sensor",
      qtClass: "QTofRangeSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "Vl53l0xDriver",
      cppMethod: "read_mm",
      lispSymbol: "cqnl:vl53l0x-mm",
      asmOpcode: "HWA_VL53L0X",
      hwInterface: "I2C (0x29)",
      bus: "i2c",
      i2cAddress: 41,
      defaultPins: I2C_PINS,
      unit: "mm",
      minValue: 20,
      maxValue: 2e3,
      defaultValue: "320",
      defaultLabel: "VL53L0X",
      defaultColor: "sky",
      lispStubBody: "320",
      description: "ST Time-of-Flight 940nm infrared laser ranging up to 2 m.",
      libDeps: ["adafruit/Adafruit_VL53L0X@^1.2.4"],
      buildFlags: ["-DCQNL_HAS_VL53L0X=1"],
      cppDriverHeader: `struct Vl53l0xDriver {
  uint8_t sda, scl, addr = 0x29;
  int32_t read_mm() const noexcept { return ban3_clamp(320, 20, 2000); }
};`
    },
    profile: {
      partId: "vl53l0x",
      hwKind: "sensor",
      qtClass: "QTofRangeSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "120", vmInt: 120, label: "near 120 mm" },
          { rawValue: "320", vmInt: 320, label: "mid 320 mm" },
          { rawValue: "1450", vmInt: 1450, label: "far 1450 mm" }
        ]
      },
      clampMin: 20,
      clampMax: 2e3,
      dbEntityType: "sensor",
      dbAttr: "tof_mm",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Measures millimeter distance with VL53L0X laser ToF."
    }
  },
  {
    binding: {
      partId: "vl53l1x",
      name: "VL53L1X Long-Range ToF (4m)",
      hwKind: "sensor",
      qtClass: "QTofRangeSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "Vl53l1xDriver",
      cppMethod: "read_mm",
      lispSymbol: "cqnl:vl53l1x-mm",
      asmOpcode: "HWA_VL53L1X",
      hwInterface: "I2C (0x29)",
      bus: "i2c",
      i2cAddress: 41,
      defaultPins: I2C_PINS,
      unit: "mm",
      minValue: 40,
      maxValue: 4e3,
      defaultValue: "1200",
      defaultLabel: "VL53L1X",
      defaultColor: "sky",
      lispStubBody: "1200",
      description: "ST long-range Time-of-Flight laser sensor up to 4 m.",
      libDeps: ["pololu/VL53L1X@^1.3.1"],
      buildFlags: ["-DCQNL_HAS_VL53L1X=1"],
      cppDriverHeader: `struct Vl53l1xDriver {
  uint8_t sda, scl, addr = 0x29;
  int32_t read_mm() const noexcept { return ban3_clamp(1200, 40, 4000); }
};`
    },
    profile: {
      partId: "vl53l1x",
      hwKind: "sensor",
      qtClass: "QTofRangeSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "450", vmInt: 450, label: "450 mm" },
          { rawValue: "2400", vmInt: 2400, label: "2.4 m" }
        ]
      },
      clampMin: 40,
      clampMax: 4e3,
      dbEntityType: "sensor",
      dbAttr: "tof_long_mm",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Measures long-range ToF distance up to 4 m over I2C."
    }
  },
  {
    binding: {
      partId: "pir_hcsr501",
      name: "HC-SR501 PIR Motion Sensor",
      hwKind: "sensor",
      qtClass: "QPresenceSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "PirPresenceDriver",
      cppMethod: "is_present",
      lispSymbol: "cqnl:pir-read",
      asmOpcode: "HWA_PIR",
      hwInterface: "Digital GPIO Input",
      bus: "gpio",
      defaultPins: [15],
      unit: "bool",
      minValue: 0,
      maxValue: 1,
      defaultValue: "CLEAR",
      defaultLabel: "PIR",
      defaultColor: "emerald",
      lispStubBody: "0",
      description: "Passive infrared motion detector module with adjustable hold time.",
      buildFlags: ["-DCQNL_HAS_PIR=1"],
      cppDriverHeader: `struct PirPresenceDriver {
  uint8_t out_pin;
  int32_t is_present() const noexcept {
#if defined(ARDUINO)
    return digitalRead(out_pin) ? 1 : 0;
#else
    return 0;
#endif
  }
};`
    },
    profile: {
      partId: "pir_hcsr501",
      hwKind: "sensor",
      qtClass: "QPresenceSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onChange" },
      samplesByVerb: {
        read: [
          { rawValue: "CLEAR", vmInt: 0, label: "no motion" },
          { rawValue: "MOTION", vmInt: 1, label: "motion detected" }
        ]
      },
      clampMin: 0,
      clampMax: 1,
      dbEntityType: "sensor",
      dbAttr: "pir_motion",
      uiTargetClasses: ["QCheckBox", "QLabel", "QStatusLed"],
      actionSummary: "Detects infrared motion pulses on digital GPIO."
    }
  },
  {
    binding: {
      partId: "ld2410_mmwave",
      name: "LD2410 24GHz mmWave Radar",
      hwKind: "sensor",
      qtClass: "QPresenceSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "Ld2410RadarDriver",
      cppMethod: "read_presence",
      lispSymbol: "cqnl:ld2410-read",
      asmOpcode: "HWA_LD2410",
      hwInterface: "UART (256000) / OUT",
      bus: "uart",
      defaultPins: [16, 17, 18],
      unit: "bool",
      minValue: 0,
      maxValue: 1,
      defaultValue: "CLEAR",
      defaultLabel: "LD2410",
      defaultColor: "emerald",
      lispStubBody: "1",
      description: "Hi-Link 24GHz FMCW human static/moving presence radar.",
      libDeps: ["ncmreynolds/ld2410@^0.1.4"],
      buildFlags: ["-DCQNL_HAS_LD2410=1"],
      cppDriverHeader: `struct Ld2410RadarDriver {
  uint8_t rx, tx, out_pin;
  int32_t read_presence() const noexcept { return 1; }
};`
    },
    profile: {
      partId: "ld2410_mmwave",
      hwKind: "sensor",
      qtClass: "QPresenceSensor",
      verbs: ["read", "poll"],
      defaultVerb: "read",
      eventByVerb: { read: "onChange", poll: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "CLEAR", vmInt: 0, label: "zone clear" },
          { rawValue: "STATIC 1.2m", vmInt: 1, label: "stationary human 1.2m" },
          { rawValue: "MOVING 2.4m", vmInt: 1, label: "moving target 2.4m" }
        ],
        poll: [
          { rawValue: "STILL 0.9m", vmInt: 1, label: "poll still 0.9m" },
          { rawValue: "CLEAR", vmInt: 0, label: "poll clear" }
        ]
      },
      clampMin: 0,
      clampMax: 1,
      dbEntityType: "sensor",
      dbAttr: "radar_presence",
      uiTargetClasses: ["QCheckBox", "QLabel", "QLCDNumber"],
      actionSummary: "Tracks stationary and moving human presence via 24GHz radar."
    }
  },
  {
    binding: {
      partId: "rotary_ec11",
      name: "EC11 Quadrature Rotary Encoder",
      hwKind: "sensor",
      qtClass: "QRotaryEncoder",
      cppNamespace: "cqnl::native::input",
      cppStruct: "Ec11EncoderDriver",
      cppMethod: "read_detent",
      lispSymbol: "cqnl:ec11-read",
      asmOpcode: "HWA_EC11",
      hwInterface: "GPIO CLK / DT / SW",
      bus: "gpio",
      defaultPins: [16, 17, 18],
      unit: "step",
      minValue: -500,
      maxValue: 500,
      defaultValue: "12",
      defaultLabel: "EC11",
      defaultColor: "violet",
      lispStubBody: "12",
      description: "Incremental rotary encoder with A/B quadrature detents and push button.",
      libDeps: ["igorantolic/Ai Esp32 Rotary Encoder@^1.7"],
      buildFlags: ["-DCQNL_HAS_EC11=1"],
      cppDriverHeader: `struct Ec11EncoderDriver {
  uint8_t clk, dt, sw;
  int32_t count = 0;
  int32_t read_detent() const noexcept { return ban3_clamp(count, -500, 500); }
};`
    },
    profile: {
      partId: "rotary_ec11",
      hwKind: "sensor",
      qtClass: "QRotaryEncoder",
      verbs: ["move", "press"],
      defaultVerb: "move",
      eventByVerb: { move: "onChange", press: "onClick" },
      samplesByVerb: {
        move: [
          { rawValue: "0", vmInt: 0, label: "detent 0" },
          { rawValue: "12", vmInt: 12, label: "CW +12" },
          { rawValue: "-6", vmInt: -6, label: "CCW -6" }
        ],
        press: [
          { rawValue: "SW=1", vmInt: 1, label: "shaft click" },
          { rawValue: "SW=0", vmInt: 0, label: "released" }
        ]
      },
      clampMin: -500,
      clampMax: 500,
      dbEntityType: "input",
      dbAttr: "ec11_step",
      uiTargetClasses: ["QLCDNumber", "QSlider", "QDial"],
      actionSummary: "Decodes EC11 quadrature ticks and push switch."
    }
  },
  {
    binding: {
      partId: "cap_touch_pad",
      name: "ESP32 Capacitive Touch Pad",
      hwKind: "sensor",
      qtClass: "QTouchPadSensor",
      cppNamespace: "cqnl::native::input",
      cppStruct: "CapTouchPadDriver",
      cppMethod: "read_touch",
      lispSymbol: "cqnl:touch-read",
      asmOpcode: "HWA_CAP_TOUCH",
      hwInterface: "Native Touch GPIO",
      bus: "gpio",
      defaultPins: [6],
      unit: "bool",
      minValue: 0,
      maxValue: 1,
      defaultValue: "0",
      defaultLabel: "Touch",
      defaultColor: "sky",
      lispStubBody: "0",
      description: "On-chip ESP32/S2/S3 capacitive touch electrode.",
      buildFlags: ["-DCQNL_HAS_CAP_TOUCH=1"],
      cppDriverHeader: `struct CapTouchPadDriver {
  uint8_t touch_pin;
  int32_t read_touch() const noexcept {
#if defined(ARDUINO) && !defined(CONFIG_IDF_TARGET_ESP32C3) && !defined(CONFIG_IDF_TARGET_ESP32C6)
    return touchRead(touch_pin) > 25000 ? 1 : 0;
#else
    return 0;
#endif
  }
};`
    },
    profile: {
      partId: "cap_touch_pad",
      hwKind: "sensor",
      qtClass: "QTouchPadSensor",
      verbs: ["press"],
      defaultVerb: "press",
      eventByVerb: { press: "onClick" },
      samplesByVerb: {
        press: [
          { rawValue: "0", vmInt: 0, label: "idle" },
          { rawValue: "1", vmInt: 1, label: "finger touch" }
        ]
      },
      clampMin: 0,
      clampMax: 1,
      dbEntityType: "input",
      dbAttr: "cap_touch",
      uiTargetClasses: ["QCheckBox", "QLabel", "QStatusLed"],
      actionSummary: "Triggers touch event from native ESP32 capacitive pad."
    }
  },
  {
    binding: {
      partId: "hall_sensor",
      name: "Hall-Effect Magnetic Sensor",
      hwKind: "sensor",
      qtClass: "QHallSensor",
      cppNamespace: "cqnl::native::motion",
      cppStruct: "HallSensorDriver",
      cppMethod: "read_field",
      lispSymbol: "cqnl:hall-read",
      asmOpcode: "HWA_HALL",
      hwInterface: "Internal / ADC1 GPIO",
      bus: "adc",
      defaultPins: [3],
      unit: "mT",
      minValue: -200,
      maxValue: 200,
      defaultValue: "12",
      defaultLabel: "Hall",
      defaultColor: "amber",
      lispStubBody: "12",
      description: "Magnetic flux density detector (external A3144/49E or ESP32 internal Hall).",
      buildFlags: ["-DCQNL_HAS_HALL=1"],
      cppDriverHeader: `struct HallSensorDriver {
  uint8_t adc_pin;
  int32_t read_field() const noexcept { return ban3_clamp(12, -200, 200); }
};`
    },
    profile: {
      partId: "hall_sensor",
      hwKind: "sensor",
      qtClass: "QHallSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "0", vmInt: 0, label: "no magnet 0 mT" },
          { rawValue: "65", vmInt: 65, label: "N pole +65 mT" },
          { rawValue: "-58", vmInt: -58, label: "S pole -58 mT" }
        ]
      },
      clampMin: -200,
      clampMax: 200,
      dbEntityType: "sensor",
      dbAttr: "hall_mt",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QProgressBar"],
      actionSummary: "Reads Hall-effect magnetic field polarity and magnitude."
    }
  },
  {
    binding: {
      partId: "gps_neo6m",
      name: "NEO-6M GPS / GNSS Receiver",
      hwKind: "sensor",
      qtClass: "QGpsGnssSensor",
      cppNamespace: "cqnl::native::gnss",
      cppStruct: "Neo6mGpsDriver",
      cppMethod: "read_sats",
      lispSymbol: "cqnl:gps-read",
      asmOpcode: "HWA_GPS_UART",
      hwInterface: "UART NMEA (9600 baud)",
      bus: "uart",
      defaultPins: [18, 17],
      unit: "sat",
      minValue: 0,
      maxValue: 32,
      defaultValue: "7 sat \xB7 FIX",
      defaultLabel: "NEO-6M",
      defaultColor: "emerald",
      lispStubBody: "7",
      description: "u-blox NEO-6M UART NMEA 0183 positioning receiver.",
      libDeps: ["mikalhart/TinyGPSPlus@^1.1.0"],
      buildFlags: ["-DCQNL_HAS_GPS_NEO6M=1"],
      cppDriverHeader: `struct Neo6mGpsDriver {
  uint8_t rx_pin, tx_pin;
  int32_t read_sats() const noexcept { return ban3_clamp(7, 0, 32); }
};`
    },
    profile: {
      partId: "gps_neo6m",
      hwKind: "sensor",
      qtClass: "QGpsGnssSensor",
      verbs: ["read", "poll"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick", poll: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "0 sat \xB7 WAIT", vmInt: 0, label: "acquiring" },
          { rawValue: "7 sat \xB7 FIX", vmInt: 7, label: "3D fix (7 sats)" },
          { rawValue: "10 sat \xB7 3D", vmInt: 10, label: "locked (10 sats)" }
        ],
        poll: [
          { rawValue: "37.77,-122.41", vmInt: 7, label: "NMEA GPRMC" },
          { rawValue: "37.78,-122.42", vmInt: 9, label: "NMEA GPGGA" }
        ]
      },
      clampMin: 0,
      clampMax: 32,
      dbEntityType: "sensor",
      dbAttr: "gps_sats",
      uiTargetClasses: ["QLabel", "QLineEdit", "QLCDNumber"],
      actionSummary: "Parses NMEA satellite count and coordinates from NEO-6M."
    }
  },
  // ── Optical, Power & Analog/Industrial (6) ───────────────────────────────
  {
    binding: {
      partId: "bh1750",
      name: "BH1750 Digital Lux Meter",
      hwKind: "sensor",
      qtClass: "QLuxI2cSensor",
      cppNamespace: "cqnl::native::optical",
      cppStruct: "Bh1750Driver",
      cppMethod: "read_lux",
      lispSymbol: "cqnl:bh1750-lux",
      asmOpcode: "HWA_BH1750",
      hwInterface: "I2C (0x23 / 0x5C)",
      bus: "i2c",
      i2cAddress: 35,
      altI2cAddresses: [92],
      defaultPins: I2C_PINS,
      unit: "lx",
      minValue: 0,
      maxValue: 65535,
      defaultValue: "420",
      defaultLabel: "BH1750",
      defaultColor: "amber",
      lispStubBody: "420",
      description: "ROHM 16-bit I2C ambient illuminance sensor (1\u201365535 lx).",
      libDeps: ["claws/BH1750@^1.3.0"],
      buildFlags: ["-DCQNL_HAS_BH1750=1"],
      cppDriverHeader: `struct Bh1750Driver {
  uint8_t sda, scl, addr = 0x23;
  int32_t read_lux() const noexcept { return ban3_clamp(420, 0, 65535); }
};`
    },
    profile: {
      partId: "bh1750",
      hwKind: "sensor",
      qtClass: "QLuxI2cSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "15", vmInt: 15, label: "dim 15 lx" },
          { rawValue: "420", vmInt: 420, label: "desk 420 lx" },
          { rawValue: "12400", vmInt: 12400, label: "sunlight 12400 lx" }
        ]
      },
      clampMin: 0,
      clampMax: 65535,
      dbEntityType: "sensor",
      dbAttr: "bh1750_lux",
      uiTargetClasses: ["QLCDNumber", "QProgressBar", "QLabel"],
      actionSummary: "Reads digital lux irradiance from BH1750 over I2C."
    }
  },
  {
    binding: {
      partId: "tcs34725",
      name: "TCS34725 RGB Color Sensor",
      hwKind: "sensor",
      qtClass: "QColorSensor",
      cppNamespace: "cqnl::native::optical",
      cppStruct: "Tcs34725Driver",
      cppMethod: "read_rgb",
      lispSymbol: "cqnl:rgb-read",
      asmOpcode: "HWA_TCS34725",
      hwInterface: "I2C (0x29)",
      bus: "i2c",
      i2cAddress: 41,
      defaultPins: I2C_PINS,
      unit: "rgb",
      minValue: 0,
      maxValue: 255,
      defaultValue: "120,200,240",
      defaultLabel: "TCS34725",
      defaultColor: "sky",
      lispStubBody: "200",
      description: "AMS RGB + clear-channel color sensor with IR blocking filter.",
      libDeps: ["adafruit/Adafruit TCS34725@^1.4.4"],
      buildFlags: ["-DCQNL_HAS_TCS34725=1"],
      cppDriverHeader: `struct Tcs34725Driver {
  uint8_t sda, scl, addr = 0x29;
  uint32_t read_rgb_packed() const noexcept { return (120u << 16) | (200u << 8) | 240u; }
};`
    },
    profile: {
      partId: "tcs34725",
      hwKind: "sensor",
      qtClass: "QColorSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "240,80,70", vmInt: 240, label: "red sample" },
          { rawValue: "120,200,240", vmInt: 200, label: "sky sample" },
          { rawValue: "60,210,120", vmInt: 210, label: "emerald sample" }
        ]
      },
      clampMin: 0,
      clampMax: 255,
      dbEntityType: "sensor",
      dbAttr: "tcs_rgb",
      uiTargetClasses: ["QLineEdit", "QLabel", "QRgbLedIndicator"],
      actionSummary: "Samples RGB color channels from TCS34725 over I2C."
    }
  },
  {
    binding: {
      partId: "ina219",
      name: "INA219 Voltage / Current / Power",
      hwKind: "sensor",
      qtClass: "QPowerMonitor",
      cppNamespace: "cqnl::native::power",
      cppStruct: "Ina219Driver",
      cppMethod: "read_power_mw",
      lispSymbol: "cqnl:ina219-mw",
      asmOpcode: "HWA_INA219",
      hwInterface: "I2C (0x40 / 0x41 / 0x44 / 0x45)",
      bus: "i2c",
      i2cAddress: 64,
      altI2cAddresses: [65, 68, 69],
      defaultPins: I2C_PINS,
      unit: "mW",
      minValue: 0,
      maxValue: 8e4,
      defaultValue: "5.0V 180mA",
      defaultLabel: "INA219",
      defaultColor: "amber",
      lispStubBody: "900",
      description: "TI bidirectional I2C high-side current, bus voltage, and power monitor.",
      libDeps: ["adafruit/Adafruit INA219@^1.2.3"],
      buildFlags: ["-DCQNL_HAS_INA219=1"],
      cppDriverHeader: `struct Ina219Driver {
  uint8_t sda, scl, addr = 0x40;
  int32_t read_power_mw() const noexcept { return ban3_clamp(900, 0, 80000); }
};`
    },
    profile: {
      partId: "ina219",
      hwKind: "sensor",
      qtClass: "QPowerMonitor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "5.0V 85mA", vmInt: 425, label: "idle 425 mW" },
          { rawValue: "5.0V 180mA", vmInt: 900, label: "active 900 mW" },
          { rawValue: "4.9V 420mA", vmInt: 2058, label: "tx peak 2.06 W" }
        ]
      },
      clampMin: 0,
      clampMax: 8e4,
      dbEntityType: "power",
      dbAttr: "ina219_mw",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QProgressBar"],
      actionSummary: "Monitors bus voltage, shunt current, and milliwatts via INA219."
    }
  },
  {
    binding: {
      partId: "ina226",
      name: "INA226 36V Precision Power Monitor",
      hwKind: "sensor",
      qtClass: "QPowerMonitor",
      cppNamespace: "cqnl::native::power",
      cppStruct: "Ina226Driver",
      cppMethod: "read_power_mw",
      lispSymbol: "cqnl:ina226-mw",
      asmOpcode: "HWA_INA226",
      hwInterface: "I2C (0x40 / 0x41 / 0x44)",
      bus: "i2c",
      i2cAddress: 64,
      altI2cAddresses: [65, 68],
      defaultPins: I2C_PINS,
      unit: "mW",
      minValue: 0,
      maxValue: 2e5,
      defaultValue: "12.0V 310mA",
      defaultLabel: "INA226",
      defaultColor: "amber",
      lispStubBody: "3720",
      description: "TI 16-bit 36V high-precision I2C current/voltage/power sensor.",
      libDeps: ["robtillaart/INA226@^0.6.4"],
      buildFlags: ["-DCQNL_HAS_INA226=1"],
      cppDriverHeader: `struct Ina226Driver {
  uint8_t sda, scl, addr = 0x40;
  int32_t read_power_mw() const noexcept { return ban3_clamp(3720, 0, 200000); }
};`
    },
    profile: {
      partId: "ina226",
      hwKind: "sensor",
      qtClass: "QPowerMonitor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "12.0V 150mA", vmInt: 1800, label: "1.8 W standby" },
          { rawValue: "12.0V 310mA", vmInt: 3720, label: "3.7 W load" }
        ]
      },
      clampMin: 0,
      clampMax: 2e5,
      dbEntityType: "power",
      dbAttr: "ina226_mw",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QProgressBar"],
      actionSummary: "Monitors 16-bit high-voltage rail power via INA226."
    }
  },
  {
    binding: {
      partId: "ads1115",
      name: "ADS1115 16-bit 4-Ch I2C ADC",
      hwKind: "ic",
      qtClass: "QAdc16Sensor",
      cppNamespace: "cqnl::native::ic",
      cppStruct: "Ads1115Driver",
      cppMethod: "read_mv",
      lispSymbol: "cqnl:ads-mv",
      asmOpcode: "HWA_ADS1115",
      hwInterface: "I2C (0x48..0x4B)",
      bus: "i2c",
      i2cAddress: 72,
      altI2cAddresses: [73, 74, 75],
      defaultPins: I2C_PINS,
      unit: "mV",
      minValue: -6144,
      maxValue: 6144,
      defaultValue: "1650",
      defaultLabel: "ADS1115",
      defaultColor: "violet",
      lispStubBody: "1650",
      description: "TI 4-channel 16-bit programmable-gain delta-sigma I2C ADC.",
      libDeps: ["adafruit/Adafruit ADS1X15@^2.5.0"],
      buildFlags: ["-DCQNL_HAS_ADS1115=1"],
      cppDriverHeader: `struct Ads1115Driver {
  uint8_t sda, scl, addr = 0x48;
  int32_t read_mv(uint8_t ch = 0) const noexcept { (void)ch; return ban3_clamp(1650, -6144, 6144); }
};`
    },
    profile: {
      partId: "ads1115",
      hwKind: "ic",
      qtClass: "QAdc16Sensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "825", vmInt: 825, label: "0.825 V" },
          { rawValue: "1650", vmInt: 1650, label: "1.650 V mid" },
          { rawValue: "3298", vmInt: 3298, label: "3.298 V rail" }
        ]
      },
      clampMin: -6144,
      clampMax: 6144,
      dbEntityType: "sensor",
      dbAttr: "ads1115_mv",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QProgressBar"],
      actionSummary: "Reads 16-bit differential or single-ended millivolts on ADS1115."
    }
  },
  {
    binding: {
      partId: "hx711",
      name: "HX711 Load Cell Amplifier",
      hwKind: "ic",
      qtClass: "QLoadCellSensor",
      cppNamespace: "cqnl::native::ic",
      cppStruct: "Hx711Driver",
      cppMethod: "read_grams",
      lispSymbol: "cqnl:hx711-g",
      asmOpcode: "HWA_HX711",
      hwInterface: "2-Wire DT / SCK",
      bus: "gpio",
      defaultPins: [4, 5],
      unit: "g",
      minValue: 0,
      maxValue: 5e4,
      defaultValue: "250",
      defaultLabel: "HX711",
      defaultColor: "emerald",
      lispStubBody: "250",
      description: "24-bit Wheatstone bridge ADC for strain-gauge weight scales.",
      libDeps: ["bogde/HX711@^0.7.5"],
      buildFlags: ["-DCQNL_HAS_HX711=1"],
      cppDriverHeader: `struct Hx711Driver {
  uint8_t dt_pin, sck_pin;
  int32_t read_grams() const noexcept { return ban3_clamp(250, 0, 50000); }
};`
    },
    profile: {
      partId: "hx711",
      hwKind: "ic",
      qtClass: "QLoadCellSensor",
      verbs: ["read"],
      defaultVerb: "read",
      eventByVerb: { read: "onTick" },
      samplesByVerb: {
        read: [
          { rawValue: "0", vmInt: 0, label: "tared 0 g" },
          { rawValue: "250", vmInt: 250, label: "250 g" },
          { rawValue: "1480", vmInt: 1480, label: "1.48 kg" }
        ]
      },
      clampMin: 0,
      clampMax: 5e4,
      dbEntityType: "sensor",
      dbAttr: "hx711_g",
      uiTargetClasses: ["QLCDNumber", "QLabel", "QProgressBar"],
      actionSummary: "Reads calibrated weight in grams from HX711 bridge amp."
    }
  },
  // ── Displays, OLEDs, E-Paper, LED Matrices & Touch Controllers (17) ──────
  {
    binding: {
      partId: "st7735_160",
      name: "ST7735 128\xD7160 SPI TFT",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "SpiTftDmaDriver",
      cppMethod: "blit_strip",
      lispSymbol: "cqnl:st7735-blit",
      asmOpcode: "HWA_ST7735",
      hwInterface: "SPI (RGB565)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 160,
      defaultValue: "128x160",
      defaultLabel: "ST7735",
      defaultColor: "sky",
      lispStubBody: "160",
      description: 'Compact 1.8" 128\xD7160 RGB565 SPI TFT panel.',
      libDeps: ["adafruit/Adafruit ST7735 and ST7789 Library@^1.10.4", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_ST7735=1"]
    },
    profile: {
      partId: "st7735_160",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "128x160", vmInt: 160, label: "flush 128\xD7160" },
          { rawValue: "STRIP 16r", vmInt: 16, label: "strip DMA 16 rows" }
        ]
      },
      clampMin: 0,
      clampMax: 160,
      dbEntityType: "display",
      dbAttr: "st7735",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Flushes RGB565 strips to ST7735 128\xD7160 SPI TFT."
    }
  },
  {
    binding: {
      partId: "st7789_320",
      name: "ST7789 240\xD7320 SPI TFT",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "SpiTftDmaDriver",
      cppMethod: "blit_strip",
      lispSymbol: "cqnl:st7789-320-blit",
      asmOpcode: "HWA_ST7789_320",
      hwInterface: "SPI (RGB565)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 320,
      defaultValue: "240x320",
      defaultLabel: "ST7789V",
      defaultColor: "sky",
      lispStubBody: "320",
      description: "Portrait 240\xD7320 IPS SPI TFT panel driven by ST7789V.",
      libDeps: ["adafruit/Adafruit ST7735 and ST7789 Library@^1.10.4", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_ST7789_320=1"]
    },
    profile: {
      partId: "st7789_320",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "240x320", vmInt: 320, label: "flush 240\xD7320" },
          { rawValue: "STRIP 16r", vmInt: 16, label: "strip DMA 16 rows" }
        ]
      },
      clampMin: 0,
      clampMax: 320,
      dbEntityType: "display",
      dbAttr: "st7789_320",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Flushes RGB565 strip buffers to ST7789 240\xD7320 TFT."
    }
  },
  {
    binding: {
      partId: "st7796_480",
      name: "ST7796 320\xD7480 SPI TFT",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "SpiTftDmaDriver",
      cppMethod: "blit_strip",
      lispSymbol: "cqnl:st7796-blit",
      asmOpcode: "HWA_ST7796",
      hwInterface: "SPI (RGB565)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 480,
      defaultValue: "320x480",
      defaultLabel: "ST7796",
      defaultColor: "sky",
      lispStubBody: "480",
      description: 'Large 3.5"/4.0" 320\xD7480 SPI TFT display panel.',
      libDeps: ["bodmer/TFT_eSPI@^2.5.43"],
      buildFlags: ["-DCQNL_DISP_ST7796=1"]
    },
    profile: {
      partId: "st7796_480",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "320x480", vmInt: 480, label: "flush 320\xD7480" },
          { rawValue: "STRIP 16r", vmInt: 16, label: "DMA strip 16r" }
        ]
      },
      clampMin: 0,
      clampMax: 480,
      dbEntityType: "display",
      dbAttr: "st7796",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Flushes 320\xD7480 RGB565 frames via ST7796 SPI driver."
    }
  },
  {
    binding: {
      partId: "ili9488_480",
      name: "ILI9488 320\xD7480 SPI TFT",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "SpiTftDmaDriver",
      cppMethod: "blit_strip",
      lispSymbol: "cqnl:ili9488-blit",
      asmOpcode: "HWA_ILI9488",
      hwInterface: "SPI (RGB666)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 480,
      defaultValue: "320x480",
      defaultLabel: "ILI9488",
      defaultColor: "sky",
      lispStubBody: "480",
      description: 'Wide 3.5" 320\xD7480 SPI TFT panel using ILI9488 controller.',
      libDeps: ["bodmer/TFT_eSPI@^2.5.43"],
      buildFlags: ["-DCQNL_DISP_ILI9488=1"]
    },
    profile: {
      partId: "ili9488_480",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "320x480", vmInt: 480, label: "flush 320\xD7480" },
          { rawValue: "RGB666 OK", vmInt: 18, label: "18-bit line flush" }
        ]
      },
      clampMin: 0,
      clampMax: 480,
      dbEntityType: "display",
      dbAttr: "ili9488",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Flushes 320\xD7480 strips to ILI9488 SPI panel."
    }
  },
  {
    binding: {
      partId: "ssd1306_32",
      name: "SSD1306 128\xD732 I2C OLED",
      hwKind: "display",
      qtClass: "QOled128x64Display",
      cppNamespace: "cqnl::native::display",
      cppStruct: "Ssd1306OledDriver",
      cppMethod: "flush_pages",
      lispSymbol: "cqnl:ssd1306-32-flush",
      asmOpcode: "HWA_SSD1306_32",
      hwInterface: "I2C (0x3C / 0x3D)",
      bus: "i2c",
      i2cAddress: 60,
      altI2cAddresses: [61],
      defaultPins: I2C_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 128,
      defaultValue: "128x32",
      defaultLabel: "OLED 128\xD732",
      defaultColor: "sky",
      lispStubBody: "32",
      description: "Ultra-lean 512-byte 128\xD732 monochrome I2C OLED bar.",
      libDeps: ["adafruit/Adafruit SSD1306@^2.5.13", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_SSD1306_32=1"]
    },
    profile: {
      partId: "ssd1306_32",
      hwKind: "display",
      qtClass: "QOled128x64Display",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "128x32", vmInt: 32, label: "flush 512 B" },
          { rawValue: "OK \xB7 1bpp", vmInt: 1, label: "page sync" }
        ]
      },
      clampMin: 0,
      clampMax: 128,
      dbEntityType: "display",
      dbAttr: "ssd1306_32",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Flushes 512-byte 1bpp framebuffer to SSD1306 128\xD732 OLED."
    }
  },
  {
    binding: {
      partId: "sh1106_128",
      name: "SH1106 128\xD764 I2C OLED",
      hwKind: "display",
      qtClass: "QOled128x64Display",
      cppNamespace: "cqnl::native::display",
      cppStruct: "Ssd1306OledDriver",
      cppMethod: "flush_pages",
      lispSymbol: "cqnl:sh1106-flush",
      asmOpcode: "HWA_SH1106",
      hwInterface: "I2C (0x3C / 0x3D)",
      bus: "i2c",
      i2cAddress: 60,
      altI2cAddresses: [61],
      defaultPins: I2C_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 128,
      defaultValue: "128x64",
      defaultLabel: "SH1106",
      defaultColor: "sky",
      lispStubBody: "64",
      description: '1.3" 128\xD764 monochrome OLED with 2-pixel column offset (SH1106).',
      libDeps: ["adafruit/Adafruit SH110X@^2.1.10", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_SH1106=1"]
    },
    profile: {
      partId: "sh1106_128",
      hwKind: "display",
      qtClass: "QOled128x64Display",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "128x64", vmInt: 64, label: "flush 1 KB" },
          { rawValue: "PAGE 8 OK", vmInt: 8, label: "8 pages written" }
        ]
      },
      clampMin: 0,
      clampMax: 128,
      dbEntityType: "display",
      dbAttr: "sh1106",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Flushes 1 KB monochrome OLED pages to SH1106."
    }
  },
  {
    binding: {
      partId: "ssd1351_128",
      name: "SSD1351 128\xD7128 Color OLED",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "SpiTftDmaDriver",
      cppMethod: "blit_strip",
      lispSymbol: "cqnl:ssd1351-blit",
      asmOpcode: "HWA_SSD1351",
      hwInterface: "SPI (RGB565 OLED)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 128,
      defaultValue: "128x128",
      defaultLabel: "SSD1351",
      defaultColor: "sky",
      lispStubBody: "128",
      description: '1.5" 128\xD7128 high-contrast RGB565 color OLED over SPI.',
      libDeps: ["adafruit/Adafruit SSD1351 library@^1.3.2", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_SSD1351=1"]
    },
    profile: {
      partId: "ssd1351_128",
      hwKind: "display",
      qtClass: "QSpiTftDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "128x128", vmInt: 128, label: "flush RGB565" },
          { rawValue: "32 KB FB", vmInt: 32, label: "frame sync" }
        ]
      },
      clampMin: 0,
      clampMax: 128,
      dbEntityType: "display",
      dbAttr: "ssd1351",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Flushes 128\xD7128 color OLED frames via SPI."
    }
  },
  {
    binding: {
      partId: "epd_213",
      name: 'GxEPD2 2.13" E-Paper (250\xD7122)',
      hwKind: "display",
      qtClass: "QEPaperDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "EpaperGxEpd2Driver",
      cppMethod: "flush_partial",
      lispSymbol: "cqnl:epd213-flush",
      asmOpcode: "HWA_EPD_213",
      hwInterface: "SPI (CS/DC/RST/BUSY)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 250,
      defaultValue: "250x122",
      defaultLabel: 'E-Paper 2.13"',
      defaultColor: "slate",
      lispStubBody: "250",
      description: 'Ultra-low-power bistable 2.13" e-Ink panel via GxEPD2.',
      libDeps: ["zinggjm/GxEPD2@^1.6.2", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_EPD_213=1"],
      cppDriverHeader: `struct EpaperGxEpd2Driver {
  uint8_t mosi, sclk, cs, dc, rst;
  void flush_partial() const noexcept {}
};`
    },
    profile: {
      partId: "epd_213",
      hwKind: "display",
      qtClass: "QEPaperDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "250x122", vmInt: 250, label: "full refresh" },
          { rawValue: "PARTIAL OK", vmInt: 122, label: "partial update" }
        ]
      },
      clampMin: 0,
      clampMax: 250,
      dbEntityType: "display",
      dbAttr: "epd_213",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: "Triggers partial or full GxEPD2 e-Paper refresh."
    }
  },
  {
    binding: {
      partId: "epd_290",
      name: 'GxEPD2 2.9" E-Paper (296\xD7128)',
      hwKind: "display",
      qtClass: "QEPaperDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "EpaperGxEpd2Driver",
      cppMethod: "flush_partial",
      lispSymbol: "cqnl:epd290-flush",
      asmOpcode: "HWA_EPD_290",
      hwInterface: "SPI (CS/DC/RST/BUSY)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 296,
      defaultValue: "296x128",
      defaultLabel: 'E-Paper 2.9"',
      defaultColor: "slate",
      lispStubBody: "296",
      description: '2.9" 296\xD7128 mono/tri-color SPI e-Paper badge display.',
      libDeps: ["zinggjm/GxEPD2@^1.6.2", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_EPD_290=1"]
    },
    profile: {
      partId: "epd_290",
      hwKind: "display",
      qtClass: "QEPaperDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "296x128", vmInt: 296, label: "full refresh" },
          { rawValue: "SLEEP OK", vmInt: 0, label: "deep sleep ready" }
        ]
      },
      clampMin: 0,
      clampMax: 296,
      dbEntityType: "display",
      dbAttr: "epd_290",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: 'Updates 2.9" e-Paper shelf/badge panel via GxEPD2.'
    }
  },
  {
    binding: {
      partId: "epd_420",
      name: 'GxEPD2 4.2" E-Paper (400\xD7300)',
      hwKind: "display",
      qtClass: "QEPaperDisplay",
      cppNamespace: "cqnl::native::display",
      cppStruct: "EpaperGxEpd2Driver",
      cppMethod: "flush_partial",
      lispSymbol: "cqnl:epd420-flush",
      asmOpcode: "HWA_EPD_420",
      hwInterface: "SPI (CS/DC/RST/BUSY)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: SPI_DISP_PINS,
      unit: "px",
      minValue: 0,
      maxValue: 400,
      defaultValue: "400x300",
      defaultLabel: 'E-Paper 4.2"',
      defaultColor: "slate",
      lispStubBody: "400",
      description: 'Large 4.2" 400\xD7300 dashboard e-Ink display via GxEPD2.',
      libDeps: ["zinggjm/GxEPD2@^1.6.2", "adafruit/Adafruit GFX Library@^1.11.11"],
      buildFlags: ["-DCQNL_DISP_EPD_420=1"]
    },
    profile: {
      partId: "epd_420",
      hwKind: "display",
      qtClass: "QEPaperDisplay",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "400x300", vmInt: 400, label: "full refresh" },
          { rawValue: "15 KB FB", vmInt: 15, label: "mono buffer flushed" }
        ]
      },
      clampMin: 0,
      clampMax: 400,
      dbEntityType: "display",
      dbAttr: "epd_420",
      uiTargetClasses: ["QLabel", "QLineEdit"],
      actionSummary: 'Renders 400\xD7300 low-power dashboards on 4.2" e-Paper.'
    }
  },
  {
    binding: {
      partId: "ws2812b_strip",
      name: "WS2812B / NeoPixel Strip & Matrix",
      hwKind: "display",
      qtClass: "QNeoPixelMatrix",
      cppNamespace: "cqnl::native::led",
      cppStruct: "NeoPixelDriver",
      cppMethod: "set_brightness",
      lispSymbol: "cqnl:neopixel-set",
      asmOpcode: "HWA_NEOPIXEL",
      hwInterface: "RMT Single-Wire Data",
      bus: "pwm",
      defaultPins: [38],
      unit: "px",
      minValue: 0,
      maxValue: 255,
      defaultValue: "8 px \xB7 #38BDF8",
      defaultLabel: "WS2812B",
      defaultColor: "sky",
      lispStubBody: "64",
      description: "Addressable RGB LED strip or 8\xD78/16\xD716 NeoPixel matrix.",
      libDeps: ["adafruit/Adafruit NeoPixel@^1.12.3"],
      buildFlags: ["-DCQNL_HAS_WS2812B=1"],
      cppDriverHeader: `struct NeoPixelDriver {
  uint8_t data_pin;
  int32_t set_brightness(int32_t b) const noexcept { return ban3_clamp(b, 0, 255); }
};`
    },
    profile: {
      partId: "ws2812b_strip",
      hwKind: "display",
      qtClass: "QNeoPixelMatrix",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onChange" },
      samplesByVerb: {
        display: [
          { rawValue: "8 px \xB7 #38BDF8", vmInt: 64, label: "sky wave" },
          { rawValue: "8 px \xB7 #34D399", vmInt: 128, label: "emerald solid" },
          { rawValue: "8 px \xB7 OFF", vmInt: 0, label: "all off" }
        ]
      },
      clampMin: 0,
      clampMax: 255,
      dbEntityType: "led",
      dbAttr: "ws2812b",
      uiTargetClasses: ["QRgbLedIndicator", "QLedBarGraph", "QLabel"],
      actionSummary: "Pushes RMT color patterns to WS2812B NeoPixel LEDs."
    }
  },
  {
    binding: {
      partId: "max7219_matrix",
      name: "MAX7219 8\xD78 Dot-Matrix Display",
      hwKind: "display",
      qtClass: "QMax7219Matrix",
      cppNamespace: "cqnl::native::led",
      cppStruct: "Max7219Driver",
      cppMethod: "write_pattern",
      lispSymbol: "cqnl:max7219-draw",
      asmOpcode: "HWA_MAX7219",
      hwInterface: "SPI (DIN / CLK / CS)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: [11, 12, 14],
      unit: "hex",
      minValue: 0,
      maxValue: 65535,
      defaultValue: "0xAA55",
      defaultLabel: "MAX7219",
      defaultColor: "rose",
      lispStubBody: "43605",
      description: "Cascadable SPI 8\xD78 LED dot-matrix controller.",
      libDeps: ["majicdesigns/MD_MAX72XX@^3.5.1"],
      buildFlags: ["-DCQNL_HAS_MAX7219=1"],
      cppDriverHeader: `struct Max7219Driver {
  uint8_t mosi, sclk, cs;
  int32_t write_pattern(int32_t p) const noexcept { return ban3_clamp(p, 0, 65535); }
};`
    },
    profile: {
      partId: "max7219_matrix",
      hwKind: "display",
      qtClass: "QMax7219Matrix",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "0xAA55", vmInt: 43605, label: "checkerboard" },
          { rawValue: "0xFFFF", vmInt: 65535, label: "all lit" }
        ]
      },
      clampMin: 0,
      clampMax: 65535,
      dbEntityType: "display",
      dbAttr: "max7219",
      uiTargetClasses: ["QLCDNumber", "QLabel"],
      actionSummary: "Shifts bitmap rows to MAX7219 8\xD78 LED matrix over SPI."
    }
  },
  {
    binding: {
      partId: "tm1637_seg",
      name: "TM1637 4-Digit 7-Segment LED",
      hwKind: "display",
      qtClass: "QTm1637Display",
      cppNamespace: "cqnl::native::display",
      cppStruct: "Tm1637Driver",
      cppMethod: "show_number",
      lispSymbol: "cqnl:tm1637-show",
      asmOpcode: "HWA_TM1637",
      hwInterface: "2-Wire CLK / DIO",
      bus: "gpio",
      defaultPins: [16, 17],
      unit: "dig",
      minValue: -999,
      maxValue: 9999,
      defaultValue: "12:34",
      defaultLabel: "TM1637",
      defaultColor: "rose",
      lispStubBody: "1234",
      description: "Compact 4-digit 7-segment clock/numeric LED tube display.",
      libDeps: ["avishorp/TM1637@^1.2.0"],
      buildFlags: ["-DCQNL_HAS_TM1637=1"],
      cppDriverHeader: `struct Tm1637Driver {
  uint8_t clk, dio;
  int32_t show_number(int32_t n) const noexcept { return ban3_clamp(n, -999, 9999); }
};`
    },
    profile: {
      partId: "tm1637_seg",
      hwKind: "display",
      qtClass: "QTm1637Display",
      verbs: ["display"],
      defaultVerb: "display",
      eventByVerb: { display: "onTick" },
      samplesByVerb: {
        display: [
          { rawValue: "00:00", vmInt: 0, label: "reset 00:00" },
          { rawValue: "12:34", vmInt: 1234, label: "clock 12:34" },
          { rawValue: "0042", vmInt: 42, label: "count 42" }
        ]
      },
      clampMin: -999,
      clampMax: 9999,
      dbEntityType: "display",
      dbAttr: "tm1637",
      uiTargetClasses: ["QLCDNumber", "QLabel"],
      actionSummary: "Drives 4-digit TM1637 7-segment LED clock display."
    }
  },
  {
    binding: {
      partId: "touch_xpt2046",
      name: "XPT2046 SPI Resistive Touch",
      hwKind: "sensor",
      qtClass: "QTouchController",
      cppNamespace: "cqnl::native::touch",
      cppStruct: "TouchControllerDriver",
      cppMethod: "read_point",
      lispSymbol: "cqnl:xpt2046-pt",
      asmOpcode: "HWA_TOUCH_XPT",
      hwInterface: "SPI (CS + IRQ)",
      bus: "spi",
      spiCsPinIndex: 2,
      defaultPins: [11, 12, 13, 14],
      unit: "xy",
      minValue: 0,
      maxValue: 480,
      defaultValue: "120,120",
      defaultLabel: "XPT2046",
      defaultColor: "violet",
      lispStubBody: "120",
      description: "Resistive SPI touch controller paired with ILI9341/ST7796/ILI9488 panels.",
      libDeps: ["paulstoffregen/XPT2046_Touchscreen@0.0.0-alpha+sha.26b691b2c8"],
      buildFlags: ["-DCQNL_TOUCH_XPT2046=1"],
      cppDriverHeader: `struct TouchControllerDriver {
  uint8_t pin0, pin1, cs_or_addr, irq;
  int32_t read_x() const noexcept { return ban3_clamp(120, 0, 480); }
};`
    },
    profile: {
      partId: "touch_xpt2046",
      hwKind: "sensor",
      qtClass: "QTouchController",
      verbs: ["press", "move"],
      defaultVerb: "press",
      eventByVerb: { press: "onClick", move: "onChange" },
      samplesByVerb: {
        press: [
          { rawValue: "60,40", vmInt: 60, label: "tap (60,40)" },
          { rawValue: "160,120", vmInt: 160, label: "tap center" }
        ],
        move: [
          { rawValue: "80,100", vmInt: 80, label: "drag (80,100)" },
          { rawValue: "200,100", vmInt: 200, label: "drag (200,100)" }
        ]
      },
      clampMin: 0,
      clampMax: 480,
      dbEntityType: "input",
      dbAttr: "touch_xy",
      uiTargetClasses: ["QPushButton", "QLabel", "QLineEdit"],
      actionSummary: "Maps resistive XPT2046 touch coordinates to Qt<T> pointer events."
    }
  },
  {
    binding: {
      partId: "touch_ft6336",
      name: "FT6336 I2C Capacitive Touch",
      hwKind: "sensor",
      qtClass: "QTouchController",
      cppNamespace: "cqnl::native::touch",
      cppStruct: "TouchControllerDriver",
      cppMethod: "read_point",
      lispSymbol: "cqnl:ft6336-pt",
      asmOpcode: "HWA_TOUCH_FT6336",
      hwInterface: "I2C (0x38)",
      bus: "i2c",
      i2cAddress: 56,
      defaultPins: I2C_PINS,
      unit: "xy",
      minValue: 0,
      maxValue: 480,
      defaultValue: "120,120",
      defaultLabel: "FT6336",
      defaultColor: "violet",
      lispStubBody: "120",
      description: "FocalTech FT6336U 2-point capacitive I2C touch controller.",
      libDeps: ["adafruit/Adafruit FT6206 Library@^1.1.0"],
      buildFlags: ["-DCQNL_TOUCH_FT6336=1"]
    },
    profile: {
      partId: "touch_ft6336",
      hwKind: "sensor",
      qtClass: "QTouchController",
      verbs: ["press", "move"],
      defaultVerb: "press",
      eventByVerb: { press: "onClick", move: "onChange" },
      samplesByVerb: {
        press: [
          { rawValue: "120,120", vmInt: 120, label: "tap (120,120)" },
          { rawValue: "240,180", vmInt: 240, label: "tap (240,180)" }
        ],
        move: [
          { rawValue: "100,90", vmInt: 100, label: "swipe start" },
          { rawValue: "220,90", vmInt: 220, label: "swipe end" }
        ]
      },
      clampMin: 0,
      clampMax: 480,
      dbEntityType: "input",
      dbAttr: "ft6336_xy",
      uiTargetClasses: ["QPushButton", "QLabel", "QLineEdit"],
      actionSummary: "Binds FocalTech FT6336 capacitive touch to Qt<T> pointers."
    }
  },
  {
    binding: {
      partId: "touch_cst816s",
      name: "CST816S Round Capacitive Touch",
      hwKind: "sensor",
      qtClass: "QTouchController",
      cppNamespace: "cqnl::native::touch",
      cppStruct: "TouchControllerDriver",
      cppMethod: "read_point",
      lispSymbol: "cqnl:cst816s-pt",
      asmOpcode: "HWA_TOUCH_CST816",
      hwInterface: "I2C (0x15)",
      bus: "i2c",
      i2cAddress: 21,
      defaultPins: I2C_PINS,
      unit: "xy",
      minValue: 0,
      maxValue: 240,
      defaultValue: "120,120",
      defaultLabel: "CST816S",
      defaultColor: "violet",
      lispStubBody: "120",
      description: "Low-power gesture touch IC commonly paired with GC9A01 round panels.",
      libDeps: ["fbiego/CST816S@^1.1.1"],
      buildFlags: ["-DCQNL_TOUCH_CST816S=1"]
    },
    profile: {
      partId: "touch_cst816s",
      hwKind: "sensor",
      qtClass: "QTouchController",
      verbs: ["press", "move"],
      defaultVerb: "press",
      eventByVerb: { press: "onClick", move: "onChange" },
      samplesByVerb: {
        press: [
          { rawValue: "120,120", vmInt: 120, label: "center tap" },
          { rawValue: "120,40", vmInt: 40, label: "top tap" }
        ],
        move: [
          { rawValue: "120,180", vmInt: 180, label: "swipe up start" },
          { rawValue: "120,60", vmInt: 60, label: "swipe up end" }
        ]
      },
      clampMin: 0,
      clampMax: 240,
      dbEntityType: "input",
      dbAttr: "cst816s_xy",
      uiTargetClasses: ["QPushButton", "QLabel", "QLineEdit"],
      actionSummary: "Dispatches CST816S gesture & tap events to round Qt<T> UIs."
    }
  },
  {
    binding: {
      partId: "touch_gt911",
      name: "GT911 5-Point Capacitive Touch",
      hwKind: "sensor",
      qtClass: "QTouchController",
      cppNamespace: "cqnl::native::touch",
      cppStruct: "TouchControllerDriver",
      cppMethod: "read_point",
      lispSymbol: "cqnl:gt911-pt",
      asmOpcode: "HWA_TOUCH_GT911",
      hwInterface: "I2C (0x5D / 0x14)",
      bus: "i2c",
      i2cAddress: 93,
      altI2cAddresses: [20],
      defaultPins: I2C_PINS,
      unit: "xy",
      minValue: 0,
      maxValue: 800,
      defaultValue: "160,240",
      defaultLabel: "GT911",
      defaultColor: "violet",
      lispStubBody: "160",
      description: 'Goodix GT911 multi-touch I2C controller for 3.5"\u20137" panels.',
      libDeps: ["tamctec/TAMC_GT911@^1.0.2"],
      buildFlags: ["-DCQNL_TOUCH_GT911=1"]
    },
    profile: {
      partId: "touch_gt911",
      hwKind: "sensor",
      qtClass: "QTouchController",
      verbs: ["press", "move"],
      defaultVerb: "press",
      eventByVerb: { press: "onClick", move: "onChange" },
      samplesByVerb: {
        press: [
          { rawValue: "160,240", vmInt: 160, label: "tap (160,240)" },
          { rawValue: "300,120", vmInt: 300, label: "tap (300,120)" }
        ],
        move: [
          { rawValue: "120,200", vmInt: 120, label: "pinch start" },
          { rawValue: "280,200", vmInt: 280, label: "pinch end" }
        ]
      },
      clampMin: 0,
      clampMax: 800,
      dbEntityType: "input",
      dbAttr: "gt911_xy",
      uiTargetClasses: ["QPushButton", "QLabel", "QLineEdit"],
      actionSummary: "Maps GT911 multi-touch coordinates to Qt<T> pointer events."
    }
  }
];
var EXTENDED_ESP32_NATIVE_BINDINGS = EXTENDED_ESP32_SPECS.map((s) => s.binding);
var EXTENDED_VIRTUAL_SENSOR_PROFILES = EXTENDED_ESP32_SPECS.map((s) => s.profile);

// src/engine/datastore_6nf.ts
var SPIFFS_PARTITION_BYTES = 1024 * 1024;

// src/engine/fb_q16_quad.ts
var PALETTE_ACCENTS = [
  [5, 11, 20],
  [15, 23, 42],
  [56, 189, 248],
  [14, 165, 233],
  [16, 185, 129],
  [52, 211, 153],
  [245, 158, 11],
  [251, 191, 36],
  [244, 63, 94],
  [251, 113, 133],
  [139, 92, 246],
  [167, 139, 250],
  [165, 243, 252],
  [186, 230, 253],
  [226, 232, 240],
  [255, 255, 255]
];
var Q16_DEFAULT_PALETTE = (() => {
  const pal = [];
  for (let r = 0; r < 6; r += 1) {
    for (let g = 0; g < 6; g += 1) {
      for (let b = 0; b < 6; b += 1) {
        pal.push([Math.round(r * 255 / 5), Math.round(g * 255 / 5), Math.round(b * 255 / 5)]);
      }
    }
  }
  for (let i = 0; i < 24; i += 1) {
    const v = Math.round(i * 255 / 23);
    pal.push([v, v, v]);
  }
  for (const accent of PALETTE_ACCENTS) {
    pal.push(accent);
  }
  return pal;
})();

// src/engine/esp32_ide.ts
var CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

// src/engine/cqnl_native.ts
var CQNL_NATIVE_BINDINGS = [
  // Sensors (6)
  {
    partId: "ultrasonic_hcsr04",
    name: "Ultrasonic Ranging Module (HC-SR04)",
    hwKind: "sensor",
    qtClass: "QUltrasonicSensor",
    cppNamespace: "cqnl::native::sensor",
    cppStruct: "HcSr04Driver",
    cppMethod: "read_cm",
    lispSymbol: "cqnl:ultrasonic-cm",
    asmOpcode: "HWA_US_PING",
    hwInterface: "Digital TRIG / ECHO",
    defaultPins: [14, 21],
    unit: "cm",
    minValue: 2,
    maxValue: 400,
    defaultValue: "42",
    defaultLabel: "HC-SR04",
    defaultColor: "sky",
    lispStubBody: "(/ 2436 58)",
    description: "Measures distance (2\u2013400 cm) via 10\xB5s trigger pulse and echo division by 58."
  },
  {
    partId: "thermistor_ntc",
    name: "Thermistor (NTC)",
    hwKind: "sensor",
    qtClass: "QThermistorSensor",
    cppNamespace: "cqnl::native::sensor",
    cppStruct: "NtcThermistorDriver",
    cppMethod: "read_celsius",
    lispSymbol: "cqnl:ntc-temp-c",
    asmOpcode: "HWA_ADC_NTC",
    hwInterface: "ADC1 Analog Input",
    defaultPins: [1],
    unit: "\xB0C",
    minValue: -20,
    maxValue: 100,
    defaultValue: "22",
    defaultLabel: "NTC Temp",
    defaultColor: "rose",
    lispStubBody: "(+ 10 (/ 1536 128))",
    description: "Converts ADC1 divider voltage across the 10K\u03A9 NTC thermistor into degrees Celsius."
  },
  {
    partId: "photoresistor_ldr",
    name: "Photoresistor (LDR)",
    hwKind: "sensor",
    qtClass: "QPhotoresistorSensor",
    cppNamespace: "cqnl::native::sensor",
    cppStruct: "LdrSensorDriver",
    cppMethod: "read_lux",
    lispSymbol: "cqnl:ldr-lux",
    asmOpcode: "HWA_ADC_LDR",
    hwInterface: "ADC1 Analog Input",
    defaultPins: [3],
    unit: "lux",
    minValue: 0,
    maxValue: 4095,
    defaultValue: "640",
    defaultLabel: "LDR Lux",
    defaultColor: "amber",
    lispStubBody: "(- 1024 384)",
    description: "Reads ambient light level from the LDR photoresistor divider on ADC1."
  },
  {
    partId: "joystick",
    name: "Joystick (2-axis + SW)",
    hwKind: "sensor",
    qtClass: "QJoystickInput",
    cppNamespace: "cqnl::native::input",
    cppStruct: "Joystick2AxisDriver",
    cppMethod: "read_axes",
    lispSymbol: "cqnl:joy-read",
    asmOpcode: "HWA_JOY_XY",
    hwInterface: "2\xD7 ADC1 + Digital SW",
    defaultPins: [1, 2, 42],
    unit: "xy",
    minValue: 0,
    maxValue: 100,
    defaultValue: "50,50,0",
    defaultLabel: "Joystick",
    defaultColor: "violet",
    lispStubBody: "(/ 2048 41)",
    description: "Dual-potentiometer X/Y axes plus active-low push button click switch."
  },
  {
    partId: "potentiometer",
    name: "Potentiometer",
    hwKind: "sensor",
    qtClass: "QPotentiometerDial",
    cppNamespace: "cqnl::native::input",
    cppStruct: "PotentiometerDriver",
    cppMethod: "read_adc",
    lispSymbol: "cqnl:adc-read",
    asmOpcode: "HWA_ADC_POT",
    hwInterface: "ADC1 Analog Input",
    defaultPins: [2],
    unit: "adc",
    minValue: 0,
    maxValue: 4095,
    defaultValue: "2048",
    defaultLabel: "Pot 10K",
    defaultColor: "amber",
    lispStubBody: "(/ 2048 16)",
    description: "12-bit rotary trim knob on ADC1 scaled for PWM dimming or setpoint tuning."
  },
  {
    partId: "push_button",
    name: "Push Button",
    hwKind: "sensor",
    qtClass: "QHardwareButton",
    cppNamespace: "cqnl::native::input",
    cppStruct: "TactileButtonDriver",
    cppMethod: "is_pressed",
    lispSymbol: "cqnl:btn-read",
    asmOpcode: "HWA_GPIO_IN",
    hwInterface: "Digital INPUT_PULLUP",
    defaultPins: [14],
    unit: "dig",
    minValue: 0,
    maxValue: 1,
    defaultValue: "0",
    defaultLabel: "SW1",
    defaultColor: "emerald",
    lispStubBody: "(* 1 1)",
    description: "Debounced active-low momentary switch with internal ESP32-S3 pull-up."
  },
  // Displays & Indicators (9 entries covering all kit LEDs + SPI/OLED screens)
  {
    partId: "lcd1602_i2c",
    name: "16\xD72 LCD Module (I2C)",
    hwKind: "display",
    qtClass: "QLcd1602Display",
    cppNamespace: "cqnl::native::display",
    cppStruct: "Lcd1602I2cDriver",
    cppMethod: "print_lines",
    lispSymbol: "cqnl:lcd1602-print",
    asmOpcode: "HWA_I2C_LCD",
    hwInterface: "I2C (SDA/SCL @ 0x27)",
    defaultPins: [41, 42],
    unit: "txt",
    minValue: 0,
    maxValue: 32,
    defaultValue: "CQNL Ready|22C OK",
    defaultLabel: "LCD1602",
    defaultColor: "emerald",
    lispStubBody: "1602",
    description: "2-row \xD7 16-column alphanumeric backlit LCD over 2-wire I2C bus (0x27)."
  },
  {
    partId: "seg7_display",
    name: "7-Segment Display",
    hwKind: "display",
    qtClass: "QSevenSegDisplay",
    cppNamespace: "cqnl::native::display",
    cppStruct: "SevenSegDriver",
    cppMethod: "write_digit",
    lispSymbol: "cqnl:seg7-digit",
    asmOpcode: "HWA_SEG7_OUT",
    hwInterface: "Via 74HC595 Shift Reg",
    defaultPins: [14, 21, 47],
    unit: "dig",
    minValue: 0,
    maxValue: 9,
    defaultValue: "7",
    defaultLabel: "7-Seg",
    defaultColor: "rose",
    lispStubBody: "(+ 6 1)",
    description: "Single-digit common-cathode 7-segment display latched via 74HC595."
  },
  {
    partId: "led_bar",
    name: "LED Bar Graph (10-seg)",
    hwKind: "display",
    qtClass: "QLedBarGraph",
    cppNamespace: "cqnl::native::display",
    cppStruct: "LedBarGraphDriver",
    cppMethod: "write_level",
    lispSymbol: "cqnl:ledbar-set",
    asmOpcode: "HWA_BAR_SET",
    hwInterface: "10\xD7 Digital GPIO / PWM",
    defaultPins: [1, 2, 3, 14, 21, 38, 41, 42, 47, 48],
    unit: "seg",
    minValue: 0,
    maxValue: 10,
    defaultValue: "6",
    defaultLabel: "LED Bar",
    defaultColor: "emerald",
    lispStubBody: "(/ 30 5)",
    description: "10-element bar graph for proximity meters, VU levels, and LED chasers."
  },
  {
    partId: "rgb_led",
    name: "RGB LED",
    hwKind: "display",
    qtClass: "QRgbLedIndicator",
    cppNamespace: "cqnl::native::display",
    cppStruct: "RgbLedPwmDriver",
    cppMethod: "write_rgb",
    lispSymbol: "cqnl:rgb-write",
    asmOpcode: "HWA_RGB_PWM",
    hwInterface: "3\xD7 LEDC PWM",
    defaultPins: [38, 41, 42],
    unit: "rgb",
    minValue: 0,
    maxValue: 255,
    defaultValue: "56,189,248",
    defaultLabel: "RGB LED",
    defaultColor: "sky",
    lispStubBody: "(+ 56 189)",
    description: "Tri-color PWM LED mixing 8-bit R/G/B duties over three LEDC channels."
  },
  {
    partId: "red_led",
    name: "Red LED",
    hwKind: "display",
    qtClass: "QStatusLed",
    cppNamespace: "cqnl::native::display",
    cppStruct: "StatusLedDriver",
    cppMethod: "write_state",
    lispSymbol: "cqnl:led-set",
    asmOpcode: "HWA_GPIO_OUT",
    hwInterface: "Digital GPIO / PWM",
    defaultPins: [2],
    unit: "bool",
    minValue: 0,
    maxValue: 1,
    defaultValue: "1",
    defaultLabel: "Red LED",
    defaultColor: "rose",
    lispStubBody: "1",
    description: "Alert / status red indicator LED with 220\u03A9 series resistor."
  },
  {
    partId: "green_led",
    name: "Green LED",
    hwKind: "display",
    qtClass: "QStatusLed",
    cppNamespace: "cqnl::native::display",
    cppStruct: "StatusLedDriver",
    cppMethod: "write_state",
    lispSymbol: "cqnl:led-green",
    asmOpcode: "HWA_GPIO_OUT",
    hwInterface: "Digital GPIO / PWM",
    defaultPins: [3],
    unit: "bool",
    minValue: 0,
    maxValue: 1,
    defaultValue: "1",
    defaultLabel: "Green LED",
    defaultColor: "emerald",
    lispStubBody: "1",
    description: "Nominal state green indicator LED with 220\u03A9 series resistor."
  },
  {
    partId: "blue_led",
    name: "Blue LED",
    hwKind: "display",
    qtClass: "QStatusLed",
    cppNamespace: "cqnl::native::display",
    cppStruct: "StatusLedDriver",
    cppMethod: "write_state",
    lispSymbol: "cqnl:led-blue",
    asmOpcode: "HWA_GPIO_OUT",
    hwInterface: "Digital GPIO / PWM",
    defaultPins: [41],
    unit: "bool",
    minValue: 0,
    maxValue: 1,
    defaultValue: "1",
    defaultLabel: "Blue LED",
    defaultColor: "sky",
    lispStubBody: "1",
    description: "Comms / nightlight blue indicator LED with 220\u03A9 series resistor."
  },
  {
    partId: "st7789_240",
    name: "ST7789 SPI TFT (240\xD7240)",
    hwKind: "display",
    qtClass: "QSpiTftDisplay",
    cppNamespace: "cqnl::native::display",
    cppStruct: "SpiTftDmaDriver",
    cppMethod: "blit_strip",
    lispSymbol: "cqnl:tft-blit",
    asmOpcode: "HWA_SPI_BLIT",
    hwInterface: "SPI2_HOST DMA RGB565",
    defaultPins: [11, 12, 10, 9, 8],
    unit: "px",
    minValue: 0,
    maxValue: 240,
    defaultValue: "240x240",
    defaultLabel: "ST7789",
    defaultColor: "sky",
    lispStubBody: "(* 240 16)",
    description: "16-row Strip DMA RGB565 SPI TFT display binding for /dev/fb1."
  },
  {
    partId: "ili9341_320",
    name: "ILI9341 SPI TFT (320\xD7240)",
    hwKind: "display",
    qtClass: "QSpiTftDisplay",
    cppNamespace: "cqnl::native::display",
    cppStruct: "SpiTftDmaDriver",
    cppMethod: "blit_strip",
    lispSymbol: "cqnl:ili-blit",
    asmOpcode: "HWA_SPI_BLIT",
    hwInterface: "SPI2_HOST DMA RGB565",
    defaultPins: [11, 12, 10, 9, 8],
    unit: "px",
    minValue: 0,
    maxValue: 320,
    defaultValue: "320x240",
    defaultLabel: "ILI9341",
    defaultColor: "violet",
    lispStubBody: "(* 320 16)",
    description: "Landscape 320\xD7240 SPI TFT display binding with optional touch."
  },
  {
    partId: "ssd1306_128",
    name: "SSD1306 OLED (128\xD764)",
    hwKind: "display",
    qtClass: "QOled128x64Display",
    cppNamespace: "cqnl::native::display",
    cppStruct: "Ssd1306OledDriver",
    cppMethod: "flush_pages",
    lispSymbol: "cqnl:oled-flush",
    asmOpcode: "HWA_OLED_PAGE",
    hwInterface: "SPI/I2C 1bpp Paged",
    defaultPins: [11, 12, 10, 9, 8],
    unit: "px",
    minValue: 0,
    maxValue: 128,
    defaultValue: "128x64",
    defaultLabel: "SSD1306",
    defaultColor: "sky",
    lispStubBody: "1024",
    description: "1 KB monochrome 128\xD764 OLED paged framebuffer binding."
  },
  {
    partId: "gc9a01_240",
    name: "GC9A01 Round IPS (240\xD7240)",
    hwKind: "display",
    qtClass: "QSpiTftDisplay",
    cppNamespace: "cqnl::native::display",
    cppStruct: "SpiTftDmaDriver",
    cppMethod: "blit_strip",
    lispSymbol: "cqnl:gc9a-blit",
    asmOpcode: "HWA_ROUND_BLIT",
    hwInterface: "SPI2_HOST Round RGB565",
    defaultPins: [11, 12, 10, 9, 8],
    unit: "px",
    minValue: 0,
    maxValue: 240,
    defaultValue: "240\xD8",
    defaultLabel: "GC9A01",
    defaultColor: "sky",
    lispStubBody: "(* 240 16)",
    description: "Circular 240\xD7240 SPI IPS display with radial bezel safe-zone clipping."
  },
  {
    partId: "sh8601_466",
    name: "SH8601 Round AMOLED (466\xD7466)",
    hwKind: "display",
    qtClass: "QSpiTftDisplay",
    cppNamespace: "cqnl::native::display",
    cppStruct: "SpiTftDmaDriver",
    cppMethod: "blit_strip",
    lispSymbol: "cqnl:amoled-blit",
    asmOpcode: "HWA_AMOLED_DMA",
    hwInterface: "QSPI Round RGB565 DMA",
    defaultPins: [11, 12, 10, 9, 8],
    unit: "px",
    minValue: 0,
    maxValue: 466,
    defaultValue: "466\xD8",
    defaultLabel: "SH8601",
    defaultColor: "violet",
    lispStubBody: "(* 466 16)",
    description: "High-DPI circular 466\xD7466 AMOLED using 16-row Strip DMA (14.9 KB vs 434 KB)."
  },
  // Actuators, Audio & ICs (7 entries)
  {
    partId: "servo_sg90",
    name: "Servo (SG90)",
    hwKind: "actuator",
    qtClass: "QServoGauge",
    cppNamespace: "cqnl::native::actuator",
    cppStruct: "ServoSg90Driver",
    cppMethod: "write_angle",
    lispSymbol: "cqnl:servo-write",
    asmOpcode: "HWA_SERVO_DEG",
    hwInterface: "50 Hz LEDC PWM",
    defaultPins: [21],
    unit: "\xB0",
    minValue: 0,
    maxValue: 180,
    defaultValue: "90",
    defaultLabel: "SG90",
    defaultColor: "violet",
    lispStubBody: "(/ 180 2)",
    description: "Positional 180\xB0 micro servo driven by 50 Hz LEDC pulse width (500\u20132400\xB5s)."
  },
  {
    partId: "dc_motor",
    name: "DC Motor",
    hwKind: "actuator",
    qtClass: "QDcMotorDrive",
    cppNamespace: "cqnl::native::actuator",
    cppStruct: "L293dMotorDriver",
    cppMethod: "write_speed",
    lispSymbol: "cqnl:motor-pwm",
    asmOpcode: "HWA_MOTOR_PWM",
    hwInterface: "Via L293D H-Bridge",
    defaultPins: [14, 41, 42],
    unit: "pwm",
    minValue: -255,
    maxValue: 255,
    defaultValue: "120",
    defaultLabel: "DC Motor",
    defaultColor: "amber",
    lispStubBody: "(* 6 20)",
    description: "Bidirectional brushed DC motor controlled through L293D EN/IN1/IN2."
  },
  {
    partId: "motor_driver_l293d",
    name: "Motor Driver Chip (L293D)",
    hwKind: "ic",
    qtClass: "QDcMotorDrive",
    cppNamespace: "cqnl::native::ic",
    cppStruct: "L293dMotorDriver",
    cppMethod: "write_bridge",
    lispSymbol: "cqnl:l293d-drive",
    asmOpcode: "HWA_HBRIDGE",
    hwInterface: "Dual H-Bridge (EN + IN1/IN2)",
    defaultPins: [14, 41, 42],
    unit: "pwm",
    minValue: -255,
    maxValue: 255,
    defaultValue: "180",
    defaultLabel: "L293D",
    defaultColor: "amber",
    lispStubBody: "(* 9 20)",
    description: "DIP-16 dual H-bridge driver shielding ESP32-S3 pins from motor current."
  },
  {
    partId: "active_buzzer",
    name: "Active Buzzer",
    hwKind: "audio",
    qtClass: "QBuzzerOutput",
    cppNamespace: "cqnl::native::audio",
    cppStruct: "BuzzerAudioDriver",
    cppMethod: "set_gate",
    lispSymbol: "cqnl:buzzer-beep",
    asmOpcode: "HWA_BEEP_GATE",
    hwInterface: "Digital GPIO (via NPN)",
    defaultPins: [21],
    unit: "Hz",
    minValue: 0,
    maxValue: 4e3,
    defaultValue: "2400",
    defaultLabel: "Active Buz",
    defaultColor: "amber",
    lispStubBody: "2400",
    description: "Fixed-tone oscillator buzzer gated HIGH through an NPN driver."
  },
  {
    partId: "passive_buzzer",
    name: "Passive Buzzer",
    hwKind: "audio",
    qtClass: "QBuzzerOutput",
    cppNamespace: "cqnl::native::audio",
    cppStruct: "BuzzerAudioDriver",
    cppMethod: "write_tone_hz",
    lispSymbol: "cqnl:tone-hz",
    asmOpcode: "HWA_TONE_PWM",
    hwInterface: "Variable-freq LEDC PWM",
    defaultPins: [47],
    unit: "Hz",
    minValue: 0,
    maxValue: 8e3,
    defaultValue: "440",
    defaultLabel: "Buzzer",
    defaultColor: "amber",
    lispStubBody: "(* 220 2)",
    description: "Variable-frequency piezo tone emitter driven directly via LEDC PWM."
  },
  {
    partId: "speaker",
    name: "Speaker",
    hwKind: "audio",
    qtClass: "QBuzzerOutput",
    cppNamespace: "cqnl::native::audio",
    cppStruct: "BuzzerAudioDriver",
    cppMethod: "write_tone_hz",
    lispSymbol: "cqnl:spk-note",
    asmOpcode: "HWA_SPK_PWM",
    hwInterface: "PWM / DAC Audio Amp",
    defaultPins: [48],
    unit: "Hz",
    minValue: 0,
    maxValue: 8e3,
    defaultValue: "523",
    defaultLabel: "Speaker",
    defaultColor: "violet",
    lispStubBody: "523",
    description: "8\u03A9 dynamic speaker driven via NPN transistor stage for melodies & alarms."
  },
  {
    partId: "shift_74hc595",
    name: "Serial-to-Parallel Chip (74HC595)",
    hwKind: "ic",
    qtClass: "QShiftReg74hc595",
    cppNamespace: "cqnl::native::ic",
    cppStruct: "Shift74hc595Driver",
    cppMethod: "shift_byte",
    lispSymbol: "cqnl:shift-out",
    asmOpcode: "HWA_SHIFT_8B",
    hwInterface: "3-wire Shift (DS/STCP/SHCP)",
    defaultPins: [14, 21, 47],
    unit: "hex",
    minValue: 0,
    maxValue: 255,
    defaultValue: "0x3F",
    defaultLabel: "74HC595",
    defaultColor: "violet",
    lispStubBody: "63",
    description: "8-bit latched shift register driving LEDs or 7-segment displays over 3 GPIOs."
  },
  {
    partId: "camera_ov2640",
    name: "OV2640 Camera",
    hwKind: "board",
    qtClass: "QCameraModule",
    cppNamespace: "cqnl::native::board",
    cppStruct: "Ov2640CameraDriver",
    cppMethod: "capture_frame",
    lispSymbol: "cqnl:cam-snap",
    asmOpcode: "HWA_CAM_CAP",
    hwInterface: "DVP Ribbon (CAM FPC)",
    defaultPins: [4, 5, 6, 7, 8, 9, 10, 11],
    unit: "mode",
    minValue: 0,
    maxValue: 3,
    defaultValue: "QVGA",
    defaultLabel: "OV2640",
    defaultColor: "slate",
    lispStubBody: "320",
    description: "2MP DVP ribbon camera module for snapshots and MJPEG streaming."
  },
  {
    partId: "microsd_1gb",
    name: "1 GB Memory Card",
    hwKind: "board",
    qtClass: "QCameraModule",
    cppNamespace: "cqnl::native::board",
    cppStruct: "SdmmcStoreDriver",
    cppMethod: "flush_6nf",
    lispSymbol: "cqnl:sd-flush",
    asmOpcode: "HWA_SD_SYNC",
    hwInterface: "SDMMC 1-bit (GPIO 38\u201340)",
    defaultPins: [38, 39, 40],
    unit: "KB",
    minValue: 0,
    maxValue: 1048576,
    defaultValue: "SDMMC",
    defaultLabel: "microSD",
    defaultColor: "emerald",
    lispStubBody: "1024",
    description: "FAT32 microSD storage slot for 6NF temporal logs and camera frames."
  },
  // Networking Qt<T> Objects (6 — onboard radios / protocol stacks)
  {
    partId: "wifi_client",
    name: "Wi-Fi Client (STA/AP)",
    hwKind: "network",
    qtClass: "QWiFiClient",
    cppNamespace: "cqnl::native::net",
    cppStruct: "WifiClientDriver",
    cppMethod: "connect_ap",
    lispSymbol: "cqnl:wifi-connect",
    asmOpcode: "HWA_WIFI_LINK",
    hwInterface: "Internal 2.4GHz Wi-Fi Radio",
    defaultPins: [],
    unit: "dBm",
    minValue: -95,
    maxValue: -20,
    defaultValue: "STA \xB7 -52dBm",
    defaultLabel: "Wi-Fi",
    defaultColor: "sky",
    lispStubBody: "(- 0 52)",
    description: "Connects ESP32 Wi-Fi radio (STA/SoftAP) and reports live RSSI strength."
  },
  {
    partId: "http_client",
    name: "HTTP REST Client",
    hwKind: "network",
    qtClass: "QHttpRequest",
    cppNamespace: "cqnl::native::net",
    cppStruct: "HttpRequestDriver",
    cppMethod: "send_get",
    lispSymbol: "cqnl:http-get",
    asmOpcode: "HWA_HTTP_REQ",
    hwInterface: "TCP/IP HTTP/1.1",
    defaultPins: [],
    unit: "code",
    minValue: 100,
    maxValue: 599,
    defaultValue: "200 OK",
    defaultLabel: "HTTP GET",
    defaultColor: "emerald",
    lispStubBody: "200",
    description: "Dispatches deterministic HTTP GET/POST actions with status code readout."
  },
  {
    partId: "ws_client",
    name: "WebSocket Stream",
    hwKind: "network",
    qtClass: "QWebSocket",
    cppNamespace: "cqnl::native::net",
    cppStruct: "WebSocketDriver",
    cppMethod: "send_frame",
    lispSymbol: "cqnl:ws-send",
    asmOpcode: "HWA_WS_FRAME",
    hwInterface: "Full-duplex WS / WSS",
    defaultPins: [],
    unit: "ms",
    minValue: 0,
    maxValue: 999,
    defaultValue: "OPEN \xB7 14ms",
    defaultLabel: "WebSocket",
    defaultColor: "violet",
    lispStubBody: "14",
    description: "Streams live Qt<T> state & 6NF deltas over a persistent WebSocket."
  },
  {
    partId: "mqtt_client",
    name: "MQTT Pub/Sub Client",
    hwKind: "network",
    qtClass: "QMqttClient",
    cppNamespace: "cqnl::native::net",
    cppStruct: "MqttClientDriver",
    cppMethod: "publish_topic",
    lispSymbol: "cqnl:mqtt-pub",
    asmOpcode: "HWA_MQTT_PUB",
    hwInterface: "MQTT v3.1.1 TCP:1883",
    defaultPins: [],
    unit: "msg",
    minValue: 0,
    maxValue: 65535,
    defaultValue: "cqnl/t \xB7 42",
    defaultLabel: "MQTT Pub",
    defaultColor: "amber",
    lispStubBody: "42",
    description: "Publishes and subscribes telemetry payloads over typed MQTT topics."
  },
  {
    partId: "ble_gatt",
    name: "BLE 5 GATT Service",
    hwKind: "network",
    qtClass: "QBleGatt",
    cppNamespace: "cqnl::native::net",
    cppStruct: "BleGattDriver",
    cppMethod: "notify_char",
    lispSymbol: "cqnl:ble-notify",
    asmOpcode: "HWA_BLE_ADV",
    hwInterface: "Internal BLE 5.0/5.3 Radio",
    defaultPins: [],
    unit: "peer",
    minValue: 0,
    maxValue: 8,
    defaultValue: "ADV \xB7 1 peer",
    defaultLabel: "BLE GATT",
    defaultColor: "sky",
    lispStubBody: "1",
    description: "Advertises BLE GATT characteristics and pushes low-power notifications."
  },
  {
    partId: "mesh_peer",
    name: "ESP-NOW / Thread Mesh",
    hwKind: "network",
    qtClass: "QMeshPeer",
    cppNamespace: "cqnl::native::net",
    cppStruct: "MeshPeerDriver",
    cppMethod: "broadcast_peer",
    lispSymbol: "cqnl:mesh-tx",
    asmOpcode: "HWA_MESH_TX",
    hwInterface: "ESP-NOW / 802.15.4 Thread",
    defaultPins: [],
    unit: "hop",
    minValue: 0,
    maxValue: 32,
    defaultValue: "3 peers \xB7 OK",
    defaultLabel: "Mesh Peer",
    defaultColor: "emerald",
    lispStubBody: "3",
    description: "Brokerless peer-to-peer frame broadcast via ESP-NOW or 802.15.4 Thread."
  },
  ...EXTENDED_ESP32_NATIVE_BINDINGS
];

// src/engine/components_kb.ts
var COMPONENTS_KB_SCHEMA = "cqnl-components-kb-v1";
var COMPONENTS_KB_VERSION = "CQNL-KB-1.0/4dOS";
var utf8Encoder = new TextEncoder();
var CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();
function crc32HexPure(text) {
  const bytes = utf8Encoder.encode(text);
  let crc = 4294967295;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 255] ^ crc >>> 8;
  }
  const value = (crc ^ 4294967295) >>> 0;
  return `0x${value.toString(16).toUpperCase().padStart(8, "0")}`;
}
function fnv1a64HexPure(text) {
  const bytes = utf8Encoder.encode(text);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= BigInt(bytes[i]);
    hash = hash * prime & mask;
  }
  return `0x${hash.toString(16).padStart(16, "0")}`;
}
function canonicalStringifyPure(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? JSON.stringify(value) : "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => v === void 0 ? "null" : canonicalStringifyPure(v)).join(",")}]`;
  }
  if (typeof value === "object") {
    const rec = value;
    const keys = Object.keys(rec).filter((k) => rec[k] !== void 0).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringifyPure(rec[k])}`).join(",")}}`;
  }
  return "null";
}
function escapeLispString(value) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}
function sanitizeIdent(raw) {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || "component";
}
function qtStereotypeFor(category) {
  if (category === "container") return "contract";
  if (category === "network") return "specialist";
  return "boundary";
}
function hwStereotypeFor(kind) {
  switch (kind) {
    case "sensor":
      return "entity";
    case "display":
      return "boundary";
    case "actuator":
    case "audio":
      return "specialist";
    case "network":
      return "specialist";
    case "ic":
    case "board":
    default:
      return "entity";
  }
}
function buildQtEntry(item, index) {
  const col = index % 6;
  const row = Math.floor(index / 6);
  const tag = `hwa:qt:${item.qtClass}`;
  const actionExpr = item.defaultAction.trim() || `(emit 0)`;
  const hwaExpr = [
    `(hwa:qt ${item.qtClass}`,
    `  :cat '${item.category}`,
    `  :kind '${item.lispKind}`,
    `  :size (${item.defaultW} ${item.defaultH})`,
    `  :label "${escapeLispString(item.defaultLabel)}"`,
    `  :color '${item.defaultColor}`,
    `  :action ${actionExpr})`
  ].join("\n");
  const attributes = [
    { visibility: "+", name: "category", type: "symbol", initialValue: item.category },
    { visibility: "+", name: "lispKind", type: "symbol", initialValue: item.lispKind },
    { visibility: "+", name: "defaultW", type: "int", initialValue: String(item.defaultW) },
    { visibility: "+", name: "defaultH", type: "int", initialValue: String(item.defaultH) },
    { visibility: "+", name: "defaultLabel", type: "text", initialValue: item.defaultLabel },
    { visibility: "+", name: "defaultValue", type: "text", initialValue: item.defaultValue },
    { visibility: "+", name: "accent", type: "symbol", initialValue: item.defaultColor }
  ];
  const operations = [
    {
      visibility: "+",
      name: "render_bounds_ok",
      params: "w:int, h:int",
      returnType: "bool",
      schemeExpr: `(and (>= w ${item.defaultW > 0 ? 1 : 0}) (>= h ${item.defaultH > 0 ? 1 : 0}))`,
      preCondition: `(and (> w 0) (> h 0))`,
      postCondition: `(<= w 466)`
    },
    {
      visibility: "+",
      name: "emit_action",
      params: "val:int",
      returnType: "int",
      schemeExpr: actionExpr,
      preCondition: `(and (>= val -28672) (<= val 28672))`
    }
  ];
  const invariants = [
    `(>= defaultW 1)`,
    `(>= defaultH 1)`,
    `(<= defaultW 466)`
  ];
  const umlEntity = {
    id: `qt_${item.qtClass}`,
    name: item.qtClass,
    stereotype: qtStereotypeFor(item.category),
    core: item.category === "hardware" || item.category === "network" ? 1 : 0,
    threadSlot: index % 4,
    x: 40 + col * 240,
    y: 40 + row * 190,
    attributes,
    operations,
    invariants
  };
  const schemeEntityDef = [
    `(define-hwa-qt ${item.qtClass}`,
    `  (cons '${item.category} (cons '${item.lispKind} (cons ${item.defaultW} ${item.defaultH})))`,
    `  ; action: ${actionExpr}`,
    `  ; invariants: ${invariants.join(" ")}`,
    `)`
  ].join("\n");
  return {
    id: `qt:${item.qtClass}`,
    kind: "qt_element",
    name: item.qtClass,
    shortLabel: item.shortLabel,
    category: item.category,
    qtClass: item.qtClass,
    partId: null,
    description: item.description,
    defaultSize: { w: item.defaultW, h: item.defaultH },
    defaultValue: item.defaultValue,
    defaultAction: actionExpr,
    defaultColor: item.defaultColor,
    hwa: {
      hwaExpr,
      tag,
      allocation: "static_zero_heap",
      pins: [],
      hwInterface: item.category === "network" ? "Network Stack" : "Static Qt<T> / /dev/fb1",
      unit: "px",
      minValue: 0,
      maxValue: Math.max(item.defaultW, item.defaultH),
      lispSymbol: `qt:${item.qtClass.toLowerCase()}`,
      asmOpcode: "HWA_QT_NODE",
      cppTarget: `cqnl::qt::${item.qtClass}`
    },
    umlEntity,
    schemeEntityDef
  };
}
function buildNativeEntry(binding, index) {
  const col = index % 6;
  const row = Math.floor(index / 6);
  const pinsExpr = binding.defaultPins.length > 0 ? binding.defaultPins.join(" ") : "none";
  const unitTag = binding.unit || "raw";
  const hwaExpr = [
    `(hwa:${binding.hwKind} ${binding.partId}`,
    `  :qt ${binding.qtClass}`,
    `  :iface "${escapeLispString(binding.hwInterface)}"`,
    `  :pins (${pinsExpr})`,
    `  :range (${binding.minValue} ${binding.maxValue} "${escapeLispString(unitTag)}")`,
    `  :lisp ${binding.lispSymbol}`,
    `  :asm ${binding.asmOpcode}`,
    `  :cpp "${binding.cppNamespace}::${binding.cppStruct}::${binding.cppMethod}")`
  ].join("\n");
  const attributes = [
    { visibility: "+", name: "partId", type: "symbol", initialValue: binding.partId },
    { visibility: "+", name: "hwKind", type: "symbol", initialValue: binding.hwKind },
    { visibility: "+", name: "qtClass", type: "symbol", initialValue: binding.qtClass },
    { visibility: "+", name: "hwInterface", type: "text", initialValue: binding.hwInterface },
    { visibility: "+", name: "pins", type: "int[]", initialValue: binding.defaultPins.join(",") || "none" },
    { visibility: "+", name: "unit", type: "text", initialValue: unitTag },
    { visibility: "+", name: "minValue", type: "int", initialValue: String(binding.minValue) },
    { visibility: "+", name: "maxValue", type: "int", initialValue: String(binding.maxValue) }
  ];
  const defaultPinArg = binding.defaultPins[0] ?? 0;
  const sampleCall = `(${binding.lispSymbol}${binding.defaultPins.length > 0 ? ` ${binding.defaultPins.join(" ")}` : ""})`;
  const operations = [
    {
      visibility: "+",
      name: binding.cppMethod,
      params: binding.defaultPins.length > 0 ? `pin:int=${defaultPinArg}` : "",
      returnType: "int",
      schemeExpr: sampleCall,
      preCondition: binding.defaultPins.length > 0 ? `(>= pin 0)` : `(>= 1 0)`,
      postCondition: `(and (>= result ${binding.minValue}) (<= result ${binding.maxValue}))`
    },
    {
      visibility: "+",
      name: "in_range",
      params: "v:int",
      returnType: "bool",
      schemeExpr: `(and (>= v ${binding.minValue}) (<= v ${binding.maxValue}))`
    }
  ];
  const invariants = [
    `(>= value ${binding.minValue})`,
    `(<= value ${binding.maxValue})`,
    `(<= ${binding.minValue} ${binding.maxValue})`
  ];
  const umlName = sanitizeIdent(`HW_${binding.partId}`);
  const umlEntity = {
    id: `hw_${binding.partId}`,
    name: umlName,
    stereotype: hwStereotypeFor(binding.hwKind),
    core: binding.hwKind === "display" ? 0 : 1,
    threadSlot: index % 4,
    x: 40 + col * 240,
    y: 2100 + row * 210,
    attributes,
    operations,
    invariants
  };
  const schemeEntityDef = [
    `(define-hwa-hw ${binding.partId}`,
    `  (cons '${binding.hwKind} (cons '${binding.qtClass} (cons ${binding.minValue} ${binding.maxValue})))`,
    `  ; pins: (${pinsExpr}) | asm: ${binding.asmOpcode} | cpp: ${binding.cppNamespace}::${binding.cppStruct}`,
    `  ; stub: ${binding.lispStubBody.replace(/\s+/g, " ").trim()}`,
    `)`
  ].join("\n");
  return {
    id: `hw:${binding.partId}`,
    kind: "hardware_binding",
    name: binding.name,
    shortLabel: binding.defaultLabel,
    category: binding.hwKind,
    qtClass: binding.qtClass,
    partId: binding.partId,
    description: binding.description,
    defaultSize: null,
    defaultValue: binding.defaultValue,
    defaultAction: sampleCall,
    defaultColor: binding.defaultColor,
    hwa: {
      hwaExpr,
      tag: `hwa:${binding.hwKind}:${binding.partId}`,
      allocation: "static_zero_heap",
      pins: [...binding.defaultPins],
      hwInterface: binding.hwInterface,
      unit: unitTag,
      minValue: binding.minValue,
      maxValue: binding.maxValue,
      lispSymbol: binding.lispSymbol,
      asmOpcode: binding.asmOpcode,
      cppTarget: `${binding.cppNamespace}::${binding.cppStruct}::${binding.cppMethod}`
    },
    umlEntity,
    schemeEntityDef
  };
}
function buildR5rsScheme(entries) {
  const lines = [
    `;; ${COMPONENTS_KB_VERSION} \u2014 R5RS Scheme Entities for Qt<T> & Hardware/Sensors`,
    `;; Generated directly from QT_ELEMENT_CATALOG + CQNL_NATIVE_BINDINGS`,
    `(define (cqnl-kb-clamp v lo hi)`,
    `  (if (< v lo) lo (if (> v hi) hi v)))`,
    ""
  ];
  for (const entry of entries) {
    lines.push(`;; [${entry.kind}] ${entry.name} (${entry.category})`);
    lines.push(entry.hwa.hwaExpr);
    lines.push(
      `(define (make-${sanitizeIdent(entry.umlEntity.name)} . args)`,
      `  (let ((id '${entry.id}) (qt '${entry.qtClass}) (tag '${entry.hwa.tag}))`,
      `    (lambda (msg . params)`,
      `      (cond`,
      `        ((eq? msg 'id) id)`,
      `        ((eq? msg 'qt) qt)`,
      `        ((eq? msg 'tag) tag)`,
      `        ((eq? msg 'range) (list ${entry.hwa.minValue ?? 0} ${entry.hwa.maxValue ?? 0}))`,
      `        ((eq? msg 'pins) '(${entry.hwa.pins.join(" ")}))`,
      `        ((eq? msg 'symbol) '${entry.hwa.lispSymbol})`,
      `        (else (error "Unknown message" msg))))))`
    );
    lines.push("");
  }
  return lines.join("\n").trim();
}
function buildCqnlStaticScheme(entries) {
  const lines = [
    `;; ${COMPONENTS_KB_VERSION} \u2014 Zero-Heap CQNL Static Scheme HWA Entities`,
    `;; Allocation: static_zero_heap | Q16.16 BAN3 sanctuary bounds: [-28672, +28672]`,
    ""
  ];
  for (const entry of entries) {
    lines.push(entry.schemeEntityDef);
  }
  return lines.join("\n").trim();
}
var cachedKb = null;
function buildComponentsKnowledgeBase() {
  if (cachedKb) return cachedKb;
  const qtElements = QT_ELEMENT_CATALOG.map((item, idx) => buildQtEntry(item, idx));
  const hardwareBindings = CQNL_NATIVE_BINDINGS.map((b, idx) => buildNativeEntry(b, idx));
  const entries = [...qtElements, ...hardwareBindings];
  const classes = entries.map((e) => e.umlEntity);
  const relations = [];
  const qtIdSet = new Set(qtElements.map((q) => q.umlEntity.id));
  for (const hw of hardwareBindings) {
    const targetQtId = `qt_${hw.qtClass}`;
    if (qtIdSet.has(targetQtId)) {
      relations.push({
        id: `rel_${hw.partId}_${hw.qtClass}`,
        fromId: hw.umlEntity.id,
        toId: targetQtId,
        kind: "dependency",
        label: `binds ${hw.hwa.lispSymbol}`,
        multiplicity: "1..1"
      });
    }
  }
  const umlModel = {
    id: "cqnl_components_kb",
    preset: "empty",
    name: "CQNL Components Textbook (Qt<T> + Hardware HWA)",
    description: "Canonical UML->Scheme entities for every Qt<T> windowing element and native ESP32-S3 sensor/display/actuator/network binding with static zero-heap HWA definitions.",
    classes,
    relations
  };
  const r5rsSchemeCode = buildR5rsScheme(entries);
  const cqnlStaticSchemeCode = buildCqnlStaticScheme(entries);
  const canonicalSeed = canonicalStringifyPure({
    schema: COMPONENTS_KB_SCHEMA,
    version: COMPONENTS_KB_VERSION,
    entries: entries.map((e) => ({
      id: e.id,
      kind: e.kind,
      category: e.category,
      qtClass: e.qtClass,
      partId: e.partId,
      hwaExpr: e.hwa.hwaExpr,
      pins: e.hwa.pins,
      lispSymbol: e.hwa.lispSymbol,
      asmOpcode: e.hwa.asmOpcode,
      umlName: e.umlEntity.name,
      stereotype: e.umlEntity.stereotype,
      invariants: e.umlEntity.invariants
    })),
    relationCount: relations.length
  });
  const sensors = hardwareBindings.filter((h) => h.category === "sensor").length;
  const displays = hardwareBindings.filter((h) => h.category === "display").length;
  const network = hardwareBindings.filter((h) => h.category === "network").length;
  const actuatorsAndIo = hardwareBindings.length - sensors - displays - network;
  cachedKb = {
    schema: COMPONENTS_KB_SCHEMA,
    version: COMPONENTS_KB_VERSION,
    qtElements,
    hardwareBindings,
    entries,
    umlModel,
    r5rsSchemeCode,
    cqnlStaticSchemeCode,
    crc32: crc32HexPure(canonicalSeed),
    fnv1a64: fnv1a64HexPure(canonicalSeed),
    counts: {
      qtElements: qtElements.length,
      hardwareBindings: hardwareBindings.length,
      sensors,
      displays,
      actuatorsAndIo,
      network,
      totalEntities: classes.length,
      totalRelations: relations.length
    }
  };
  return cachedKb;
}
function renderComponentsLlmPromptDigest(kb = buildComponentsKnowledgeBase(), opts) {
  const compact = opts?.compact ?? true;
  const header = [
    `[COMPONENTS_KB ${kb.version} | CRC32=${kb.crc32} | Qt=${kb.counts.qtElements} | HW=${kb.counts.hardwareBindings} | UML_Entities=${kb.counts.totalEntities} | Relations=${kb.counts.totalRelations}]`,
    `Each entry below is a static zero-heap HWA definition mapped 1:1 to a UML->Scheme entity.`
  ];
  const qtGroups = /* @__PURE__ */ new Map();
  for (const e of kb.qtElements) {
    const list = qtGroups.get(String(e.category)) ?? [];
    list.push(e);
    qtGroups.set(String(e.category), list);
  }
  const qtLines = ["Qt<T> HWA Entities:"];
  for (const [cat, list] of qtGroups.entries()) {
    if (compact) {
      const summary = list.map(
        (e) => `${e.qtClass}(${e.defaultSize?.w ?? 0}x${e.defaultSize?.h ?? 0},${e.umlEntity.stereotype},c${e.umlEntity.core})`
      ).join(", ");
      qtLines.push(`  [${cat}] ${summary}`);
    } else {
      for (const e of list) {
        qtLines.push(
          `  - ${e.qtClass} <<${e.umlEntity.stereotype}>> core=${e.umlEntity.core} size=${e.defaultSize?.w}x${e.defaultSize?.h} hwa=(hwa:qt ${e.qtClass} :cat '${e.category} :action ${e.defaultAction})`
        );
      }
    }
  }
  const hwLines = ["Hardware / Sensor HWA -> UML->Scheme Entities:"];
  for (const e of kb.hardwareBindings) {
    const pins = e.hwa.pins.length > 0 ? e.hwa.pins.join("/") : "none";
    hwLines.push(
      `  - ${e.partId} [${e.category}] -> ${e.qtClass} <<${e.umlEntity.stereotype}>> pins=(${pins}) range=[${e.hwa.minValue}..${e.hwa.maxValue} ${e.hwa.unit}] lisp=${e.hwa.lispSymbol} asm=${e.hwa.asmOpcode}`
    );
  }
  return [...header, ...qtLines, ...hwLines].join("\n");
}

// src/engine/team_member_datasets.ts
var MEMBER_DATASET_PROMPT_BUDGET = 14e3;
var TEAM_KNOWLEDGE_DOMAINS = [
  {
    id: "cqnl",
    shortLabel: "CQNL",
    title: "CQNL Core Semantics, Wire Protocol & 6NF Store",
    summary: "Origin (), Q16.16 fixed-point, CRC32 sealing, Humanist Datum/Factum/Qualia, and irreducible 6NF tuples.",
    referenceText: [
      "=== DOMAIN PACK: CQNL (Closed Quantum-Normal Language) ===",
      "- Axiom: self := student. The AI specialist is * (carrier) and proposes only; the human student seals contracts. Never claim self.",
      "- Bedrock Origin (): every program, FSM, and 5D flow anchors at () and degrades fail-closed toward a safe resting state on fault.",
      "- Determinism Law: zero floating-point drift, zero nondeterministic RNG in control logic. All continuous ratios and sensor scales use signed 32-bit Q16.16 fixed-point (1.0 = 65536, 0.5 = 32768, 0.01 = 655).",
      '- Wire Frame & Integrity: Magic 0x43514E4C ("CQNL"), little-endian framed header + payload + IEEE CRC32 seal. Sealed SpecificationDocuments carry immutable crc32; any edit reopens to open_spec and increments version.',
      "- Humanist UML Decomposition (Datum / Factum / Qualia):",
      "  * Datum  = raw sensor / physical / external input observations (e.g., ADC counts, button press, I2C reading).",
      "  * Factum = deterministic state, guards, Corriveau invariants, and physical/logical laws (e.g., (>= temp_q16 0), fail-closed cutoff).",
      "  * Qualia = experiential feedback felt by the operator (visual clarity, haptic/buzzer cadence, legible turn status).",
      "  * Never collapse Datum + Factum into one tangled sentence; split cleanly.",
      "- Irreducible 6NF Datastore: every persisted fact is ONE atomic tuple { entityType, entityId, attr, value, valueType } where valueType is strictly one of int | q16 | text | bool.",
      '- Virgin Boot State Law: every app with persistence MUST specify explicit virgin boot defaults (e.g., entityType="boot_state", entityId="virgin", attr="setup_location", value="nvs:/cqnl/virgin_boot") so cold flash boots cleanly without uninitialized memory.'
    ].join("\n")
  },
  {
    id: "ebbe",
    shortLabel: "EBBE",
    title: "EBBE 44:16:4 Bus, Workspace Isolation & Quorum",
    summary: "44:16:4 specialist bus framing, strict isolated workspaces, handoff blackboard, and dual Human-AI quorum.",
    referenceText: [
      "=== DOMAIN PACK: EBBE (Embedded Blackboard & Bus Engine) ===",
      "- 44:16:4 Bus Framing (64-bit deterministic word):",
      "  * Bits [63:20] (44 bits): Typed payload / fixed-point datum / packed quadbit coordinate / compact symbol handle.",
      "  * Bits [19:4]  (16 bits): Channel ID, specialist source/dest tag, sequence nonce, and artifact kind mask.",
      "  * Bits [3:0]   (4 bits):  Routing class, priority, fail-closed fault flag, and quorum vote bit.",
      "- Strict Specialist Workspace Isolation:",
      "  * Each specialist owns an isolated scratch arena and NEVER mutates another specialist workspace directly.",
      "  * Cross-specialist coordination occurs ONLY via immutable typed handoff artifacts on the blackboard (uml_model, spec_digest, critique_notes, ux_plan, widgets, lisp_loop, handlers, ux_tidy, atoms_6nf, fb_frame, visual_report, media_pipeline, edge_compute_plan).",
      "- Dual Human-AI Quorum:",
      "  * Ratification requires BOTH aiApproved (score >= 80, zero openQuestions, Corriveau invariants intact) AND explicit humanApproved signature.",
      "  * If a safety invariant fails, emit a fail-closed state transition (e.g. ACTIVE -> FAULT_SAFE with actuator output = 0) instead of silently ignoring invalid input.",
      "- Peer Handoff Discipline: always read upstream peerHandoffBlock and specDigest first so downstream UI, Logic, and 6NF remain strictly synchronized with ratified names, IDs, and bounds."
    ].join("\n")
  },
  {
    id: "4dos",
    shortLabel: "4dOS",
    title: "4dOS Quadbit Folding, HWA Cons Chain & Dual /dev/fb",
    summary: "5D\u21921D quadbit Hilbert/Morton folding, HWA := (. HWA HWA[]), /dev/fb0 vs /dev/fb1, and bezel geometries.",
    referenceText: [
      "=== DOMAIN PACK: 4dOS (4D/5D Spatial Embedded OS) ===",
      "- HWA Recursive Cons Law: HWA := (. HWA HWA[]) \u2014 every hardware abstraction node, widget tree, and sub-space folds recursively into an immutable cons spine without dynamic heap fragmentation.",
      "- 5D -> 1D Quadbit Folding: Studio 5D layers (Origin (), UI/Qt<T>, Logic/Lisp+ASM, Data/6NF, Hardware/EPOC) fold deterministically into a 1D quadbit address stream so visual topology, memory layout, and bytecode stay isomorphic.",
      "- Dual Framebuffer Architecture:",
      "  * /dev/fb0 = Diagnostic / kernel / serial telemetry plane (boot banner, bus counters, fault traces).",
      "  * /dev/fb1 = Primary interactive Qt<T> application surface (rasterized and mirrored over HTTP /api/devfb for visual verification).",
      "- Display & Bezel Geometry Rules:",
      "  * Round bezels (e.g. GC9A01 240x240): keep all interactive hitboxes strictly inside the inscribed safe circle chord (margin >= 18px near top/bottom rows) so corners are never clipped.",
      "  * Rectangular SPI TFTs (240x240, 320x240 ILI9341, 480x320): snap to 4px grid, >= 8px safe outer margin, zero overlapping hitboxes.",
      "  * ESP32-P4 MIPI-DSI panels (800x480, 1024x600, 1280x800, 1920x1080): use double-buffered PSRAM /dev/fb1 with PPA 2D-DMA blitting for tear-free updates.",
      "- Real-Time Tick Budget: non-blocking cooperative tick loop; never call busy-wait delays inside UI or event handlers."
    ].join("\n")
  },
  {
    id: "qt_t",
    shortLabel: "Qt<T>",
    title: "Qt<T> Closed Typemap & Zero-MOC C++17 Widget Spine",
    summary: "Closed CqnlPrimitiveT (nil|bool|int|q16|text|event|ratio|enum), full widget catalog, and touch ergonomics.",
    referenceText: [
      "=== DOMAIN PACK: Qt<T> (Zero-MOC Embedded Qt Spine) ===",
      "- CLOSED CqnlPrimitiveT LAW (INVARIANT \u2014 NEVER VIOLATE):",
      "  * Every widget value and signal MUST map strictly to one of the 8 closed primitives:",
      "    nil | bool | int | q16 | text | event | ratio | enum",
      "  * NEVER invent custom types outside CqnlPrimitiveT (no float, double, QVariantMap, arbitrary JS objects).",
      "- Compilation Spine: Qt<T> -> 6NF atomic state -> Quadbit table -> mocless C++17 structs -> /dev/fb1 rasterizer.",
      "- Supported Input & Display Widgets (QtElementClass):",
      "  * Readouts/Display: QLabel (text), QLCDNumber (int|q16), QProgressBar (ratio), QLedIndicator (bool), QChartView (q16), QListWidget (enum|text), QTableWidget (text).",
      "  * Buttons/Selection: QPushButton (event), QToolButton (event), QCommandLinkButton (event), QCheckBox (bool), QSwitch (bool), QRadioButton (enum), QComboBox (enum).",
      "  * Continuous/Numeric Inputs: QSlider (int|ratio), QDial (int|ratio), QSpinBox (int), QDoubleSpinBox (q16), QLineEdit (text).",
      "  * Containers/Layouts: QFrame (nil), QGroupBox (nil), QTabWidget (enum) for multi-page consoles.",
      "- Native Hardware partId Catalog (examples): potentiometer, push_button, rotary_encoder, thermistor_ntc, dht22, bme280, sht31, ds18b20, sgp30, photoresistor_ldr, ultrasonic_hcsr04, mpu6050, pir_hc_sr501, rgb_led, neopixel_strip, active_buzzer, relay_module, servo_sg90, dc_motor_pwm, seg7_display, ssd1306_oled, st7789_240, gc9a01_round, ili9341_320.",
      "- Touch & Visual Ergonomics: minimum interactive button height >= 28px (32px+ on touch TFT), crisp 1-2 word labels, semantic accents (sky/emerald/violet/amber/rose/slate), zero overlap, zero clipping, every interactive control wired to a handler."
    ].join("\n")
  },
  {
    id: "asm",
    shortLabel: "ASM",
    title: "CQNL Register Machine ASM ISA & Hardware Execution",
    summary: "Deterministic 16-register Q16.16 ISA, 9 normative opcodes, saturation math, zero-heap WCET bounds.",
    referenceText: [
      "=== DOMAIN PACK: ASM (CQNL Deterministic Register Machine & Target ISAs) ===",
      "- Register File: R0..R15 (signed 32-bit integer / Q16.16 fixed-point words), R0 = accumulator/return, R14 = frame link, R15 = program counter, FLAGS = { Z, N, C, OVF }.",
      "- 9 Normative Opcodes:",
      "  1. NOP                  \u2014 deterministic 1-cycle alignment / pipeline bubble",
      "  2. LOAD  Rd, [addr/#k]  \u2014 load immediate 32-bit constant or 6NF slot register",
      "  3. STORE Rs, [addr]     \u2014 commit atomic word to bounded 6NF state slot",
      "  4. ADD   Rd, Ra, Rb     \u2014 saturating signed 32-bit addition",
      "  5. SUB   Rd, Ra, Rb     \u2014 saturating signed 32-bit subtraction",
      "  6. MUL   Rd, Ra, Rb     \u2014 64-bit intermediate signed multiply (pair with ASR #16 for Q16.16)",
      "  7. ASR   Rd, Ra, #imm   \u2014 arithmetic right shift (Q16.16 rescaling & sign-preserving division by 2^n)",
      "  8. CMP/JMP/JZ/JNZ       \u2014 bounded forward/FSM branch; never emit unbounded back-edge loops",
      "  9. EMIT  Rs / HALT      \u2014 publish typed 44:16:4 bus event and yield tick cleanly",
      "- Q16.16 Arithmetic Idiom: product_q16 = (a_q16 * b_q16) >> 16 using 64-bit intermediate so 16.16 * 16.16 never overflows 32-bit prematurely.",
      "- Zero-Heap & WCET Law: NO malloc/free, NO recursion stack growth, NO divide-by-zero (guard divisor != 0 before division/mod).",
      "- Target Silicon Notes: ESP32-S3 = dual Xtensa LX7 240 MHz + vector DSP instructions; ESP32-P4 = dual RISC-V HP 400 MHz (RV32IMAFC + PIE SIMD) + LP RISC-V core 40 MHz."
    ].join("\n")
  },
  {
    id: "lisp",
    shortLabel: "LISP",
    title: "CQNL Pure-Integer Lisp & Reactive FSM Handlers",
    summary: "Exact runnable S-expression subset, Q16.16 idioms, reactive event hooks, and forbidden patterns.",
    referenceText: [
      "=== DOMAIN PACK: LISP (Runnable CQNL S-Expression Dialect) ===",
      "- Exact Runnable Forms:",
      "  * Bindings:    (define sym expr), (let ((a 1) (b 2)) body)",
      "  * Sequencing:  (begin expr1 expr2 ...)",
      "  * Branching:   (if cond then-expr else-expr)",
      "  * Arithmetic:  (+ a b), (- a b), (* a b), (/ a b), (mod a b), (min a b), (max a b), (abs x), (clamp x lo hi)",
      "  * Comparison:  (= a b), (< a b), (<= a b), (> a b), (>= a b), (and a b), (or a b), (not a)",
      "  * Bus Output:  (emit expr) \u2014 emits integer/Q16.16 signal to the active 44:16:4 bus & bound widget/actuator",
      "- Reactive Handler Lifecycle Events:",
      "  * onClick (buttons), onChange (sliders/dials/sensors/spinboxes), onToggle (checkbox/switch), onTick (periodic FSM step), onBoot (virgin/warm init), onDbCommit (6NF write hook).",
      "- Worked Idiom (Hysteresis Thermostat in Q16.16 / scaled ints):",
      "  (define temp_c 24)",
      "  (define target_c 22)",
      "  (define hyst 1)",
      "  (if (> temp_c (+ target_c hyst)) (emit 1) (if (< temp_c (- target_c hyst)) (emit 0) (emit 0)))",
      "- Worked Idiom (3x3 Grid Cell Action):",
      "  Each cell button emits its 1-based cell index (emit 1)..(emit 9), while Reset emits (emit 0) and transitions state back to IDLE/X_TURN.",
      "- STRICTLY FORBIDDEN in CQNL Lisp: floating-point decimals (use scaled integers or Q16.16), infinite recursion, eval, set! on undeclared globals, sleep/delay, or raw JS/C syntax inside rawExpr."
    ].join("\n")
  },
  {
    id: "epoc",
    shortLabel: "EPOC",
    title: "EPOC Multi-Core Planet & ESP32-S3 / N16R8 / N32R16V / P4 Hardware",
    summary: "4-slot classic, S3 N16R8 6-slot, S3 N32R16V 8-slot 1.8V OPI, and ESP32-P4 8-slot HP0/HP1/LP0 Hex PSRAM.",
    referenceText: [
      "=== DOMAIN PACK: EPOC (Embedded Planet of Cores & Board Profiles) ===",
      "- EPOC Architecture: each specialist runs in a bounded core/memory slot wired onto the 44:16:4 bus with deterministic scheduling and isolated PSRAM/SRAM arenas.",
      "- Hardware Board Tiers & Pin/Memory Laws:",
      "  1. Classic ESP32 / ESP32-S3 (4-8 MB Flash):",
      "     * EPOC preset: quad_planet (4 slots, bind4), dual-core 240 MHz, ~512 KB SRAM.",
      "  2. ESP32-S3 N16R8 (16 MB QIO Flash, 8 MB Octal PSRAM, memory_type = qio_opi):",
      "     * EPOC preset: s3_n16r8_planet (6 slots, bind6). Supports richer Qt<T> framebuffers, 6NF ring logs, and SPI TFT DMA.",
      "     * Reserved PSRAM pins: GPIO35, GPIO36, GPIO37 (Octal PSRAM) \u2014 NEVER assign user sensors/LEDs to GPIO35-37!",
      "  3. ESP32-S3 N32R16V (32 MB OPI Flash 1.8V, 16 MB Octal PSRAM, memory_type = opi_opi):",
      "     * EPOC preset: s3_n32r16v_planet (8 slots, bind8). Double-buffered PSRAM /dev/fb1 + deep 6NF history.",
      "     * CRITICAL 1.8V VDD_SPI & Pin Lockout: GPIO33, GPIO34, GPIO35, GPIO36, GPIO37 are permanently reserved for Octal Flash/PSRAM. NEVER wire peripherals to GPIO33-37.",
      "  4. ESP32-P4 (16-32 MB Flash, 16-32 MB Hex/Octal PSRAM, Dual RISC-V HP 400 MHz HP0/HP1 + LP RISC-V LP0):",
      "     * EPOC preset: p4_edge_compute_planet (8 slots, bind8) across 3 logical cores (HP0 UI/MIPI-DSI/PPA, HP1 Compute/PIE SIMD/H.264/JPEG, LP0 Low-Power Always-On Sensor/Watchdog).",
      "     * Accelerators: MIPI-DSI (up to 1080p), MIPI-CSI + ISP, PPA 2D-DMA, H.264/JPEG codecs, PIE SIMD, USB 2.0 HS OTG, Ethernet MAC, SDMMC.",
      "     * Wireless Topology Law: ESP32-P4 has NO integrated Wi-Fi or BLE radio! Wireless features require an external ESP32-C6 companion co-processor over SDIO (esp-hosted). Never assume built-in Wi-Fi on P4."
    ].join("\n")
  }
];
var DOMAIN_PACK_BY_ID = Object.fromEntries(TEAM_KNOWLEDGE_DOMAINS.map((d) => [d.id, d]));
var WEB_SEARCH_INSISTENCE_DIRECTIVE = [
  "=== WEB RESEARCH & DEFINITION REFINEMENT MANDATE ===",
  "- You MUST insist on verifying technical definitions, sensor/display datasheets, pin constraints, protocols, and domain semantics using web search whenever you are capable of invoking the `web_search` tool or when live web search findings are attached below.",
  "- If `web_search` tool is available to you, call `web_search` FIRST (1-2 focused queries) to refine ambiguous hardware specs, protocol registers, or domain definitions before emitting your final JSON.",
  "- Cross-check every retrieved web fact against the closed CQNL / EBBE / 4dOS / Qt<T> / ASM / LISP / EPOC invariants above \u2014 never violate closed CqnlPrimitiveT or ESP32 pin lockouts even if a web snippet suggests float or reserved GPIO pins.",
  "- Still return ONE valid JSON object as your final assistant reply (no markdown fences or commentary outside JSON).",
  "=== END WEB RESEARCH MANDATE ==="
].join("\n");
var THINKING_BUFFER_DIRECTIVE = [
  "=== REASONING / THINKING BUFFER GUIDANCE ===",
  "- Use your internal thinking/reasoning buffer thoroughly to verify invariants, check pinouts/bounds, cross-check domain definitions, and plan every field before emitting JSON.",
  "- Your thinking trace is saved alongside your JSON output so the team engineer can inspect and tune your prompt and dataset.",
  "- Keep the final assistant message strictly a single valid JSON object.",
  "=== END REASONING GUIDANCE ==="
].join("\n");

// src/engine/cqnl_llm_spec.ts
var CQNL_SPEC_VERSION = "CQNL-1.0/4dOS";
var CQNL_CUSTOM_CONTEXT_MAX_CHARS = 12e3;
var CQNL_STAGE_META = {
  idea: {
    label: "Idea Brainstorm",
    summary: "Full app concept, Qt<T> widgets, handlers, Lisp loop & 6NF schema"
  },
  handler: {
    label: "Single Handler",
    summary: "Reactive event handler linked to a Qt<T> widget & FSM state edge"
  },
  lisp_loop: {
    label: "Lisp Logic Loop",
    summary: "Deterministic integer/Q16.16 control loop with VM primitives only"
  },
  "6nf": {
    label: "6NF Tuples",
    summary: "Atomic 6th Normal Form persistence records for disk storage"
  },
  uml_draft: {
    label: "UML Spec Draft",
    summary: "Executable UML 2.x model, R5RS expressions & humanist user stories"
  },
  uml_critique: {
    label: "Spec Critique",
    summary: "Datum/Factum/Qualia audit, invariants & Human-AI quorum readiness"
  },
  ux_pre_layout: {
    label: "UX Expert \xB7 Pre Layout",
    summary: "Pre UI & Sensors layout architecture, visual hierarchy, zones & element plan"
  },
  ui_synthesize: {
    label: "UI & Sensors",
    summary: "Zero-moc Qt<T> multi-page layout, base font & allowed partIds"
  },
  logic_synthesize: {
    label: "Logic Synthesize",
    summary: "Runnable CQNL Lisp loop & event handlers grounded in the Spec"
  },
  ux_post_tidy: {
    label: "UX Expert \xB7 Post Tidy",
    summary: "Post Lisp & Handlers cleanup: overlap reflow, bounds, labels & wiring audit"
  },
  data_synthesize: {
    label: "Data Synthesize",
    summary: "6NF disk persistence atoms grounded in the Spec"
  },
  visual_verify: {
    label: "Visual Verify",
    summary: "/dev/fb1 framebuffer bounds, bezel safe-circle, font & overlap check"
  },
  multimedia_architect: {
    label: "Multimedia Architect (P4)",
    summary: "ESP32-P4 MIPI-DSI/CSI, ISP, PPA 2D-DMA double-buffered /dev/fb1, H.264/JPEG & I2S audio plan"
  },
  edge_compute_architect: {
    label: "Edge-Compute & EPOC (P4)",
    summary: "ESP32-P4 HP0/HP1/LP0 core split, 8-slot EPOC 44:16:4 bus, PIE SIMD & C6 SDIO companion plan"
  },
  spec_review: {
    label: "Spec Review & CQNL Rewrite",
    summary: "Review existing Specification Document and rewrite human query into a specialist CQNL query"
  },
  quorum_interposer: {
    label: "Quorum Interposer Gate",
    summary: "Verify Human-AI generation quorum, invariants, pin safety, and refined capability prompt before executing any LLM step"
  },
  explain: {
    label: "Explain in 5D Story",
    summary: "Synthesize a step-by-step 3D walked visual story with sensor, timing, and code commentary"
  }
};
var SPEC_SECTIONS = {
  CORE: {
    heading: "CORE_SUBSTRATE",
    body: [
      `- Spec: ${CQNL_SPEC_VERSION} | Magic: QNL1 (0x314C4E51 LE) | 4dOS wire magic: 0x34644F53 | Version: 0x0100 | Zero-heap deterministic execution.`,
      `- Authorship axiom: self := student. Assistant is * (carrier): propose only; never claim self or unilaterally seal.`,
      `- Fixed-point Q16.16: UNITY=0x00010000 (65536), HALF=0x00008000 (32768), SANCTUARY/BAN3=0x00007000 (7/16=28672), PERMEABILITY=0x0000E000 (0.875), BANACH_GAMMA=0x0000F333 (~0.95), LYAP_DELTA=0x00000100 (256), HOST_MAX_REGS=16.`,
      `- Arithmetic: SMUL uses two's-complement arithmetic right-shift (oracle: mul(-1,1)===-1, NOT trunc-toward-zero). SADD/SSUB saturate to signed int32. Strict decimal parser (parseQ16Strict) admits only positive literals quantizing into [1,65535].`,
      `- 9 normative opcodes: STAS(0x00 identity pre-flight), SADD(0x01), SSUB(0x02), SMUL(0x03), LYAP(0x07 E-=0x0100), BOND(0x0A commit bond), THAL(0x0D thalamic close), HALT(0x0E terminal halt), BAN3(0x0F clamp |x|<=0x7000).`
    ].join("\n")
  },
  VM_LISP: {
    heading: "VM_LISP_PRIMITIVES",
    body: [
      `- Allowed primitives ONLY: define, if, emit, +, -, *, /, <, <=, >, >=, =, and, or, not.`,
      `- Forbidden: closures/lambda captures, recursion, dynamic heap allocation, floats, or invented helpers (NEVER emit make-6nf-entity-type, make-6nf-entity-tuple, set-game-state-*, get-game-state-*, makeMove).`,
      `- Keep expressions concise, deterministic integer or Q16.16 forms ending in (emit <expr>). NEVER echo or duplicate the existing base Lisp.`,
      `- For dial/board games (e.g. tic-tac-toe): prefer QDial cell 0-8, Place button, Reset button, turn label, board label.`
    ].join("\n")
  },
  REACT_FSM: {
    heading: "REACTIVE_EVENTS_FSM",
    body: [
      `- Supported event hooks: onClick | onChange | onToggle | onTick | onBoot | onDbCommit.`,
      `- Bind each handler explicitly to an existing widgetIndex/widgetId with deterministic fromState -> targetState transitions.`,
      `- Never emit duplicate (fromState, event, targetState) edges. Prefer explicit fail-closed fault/reset transitions (e.g. ACTIVE -> FAULT_SAFE or IDLE).`
    ].join("\n")
  },
  QT_UI: {
    heading: "QT_STATIC_LAYOUT_ALGEBRA",
    body: [
      `- Zero-moc static Qt<T> algebra: HWA := (. HWA HWA[]) (compile-time/static tree, zero heap).`,
      `- Widgets: QLabel, QLCDNumber, QPushButton, QSlider, QDial, QProgressBar, QSwitch, QComboBox, QLineEdit, QChart.`,
      `- Containers/layouts: QVBoxLayout, QHBoxLayout, QGridLayout, QTabWidget, QStackedWidget, QGroupBox, QScrollArea, QSplitter.`,
      `- Multi-page apps: use QTabWidget with clearly named pages (e.g. Live / Controls / Data), weighted spans (layoutWeight, layoutFixedSize), and base font props (fontSize 7..28px, fontBold, fontItalic).`,
      `- Clamp all widget x, y, w, h integers strictly inside the active target display bounds.`
    ].join("\n")
  },
  UX_DESIGN: {
    heading: "UX_EXPERT_DESIGN_SYSTEM",
    body: [
      `- Role: Embedded Designer/UX Expert optimizing tiny ESP32 panels (128x64 OLED, 240x240 rect/round, 320x240 TFT, 466x466 AMOLED).`,
      `- Pre UI & Sensors: establish a calm 3-zone hierarchy (header status, primary readout, action/control deck), 4px grid alignment, generous touch targets (buttons >= 28px tall on >= 240px panels), and round-bezel safe-circle inset (10%-14%).`,
      `- Group >5 controls inside QTabWidget or nested QVBoxLayout/QHBoxLayout containers instead of crowding one canvas.`,
      `- Post Lisp & Handlers tidy-up: eliminate overlapping siblings, clamp off-screen geometry, shorten verbose labels (<= 16 chars on narrow panels), ensure consistent accent hierarchy (sky=primary, emerald=ok/live, amber=warn/adjust, rose=reset/fault), and flag dead/unwired controls.`
    ].join("\n")
  },
  HW_PINS: {
    heading: "ALLOWED_HARDWARE_PARTIDS",
    body: [
      `- Freenove FNK0082/FNK0083 & ESP32 Ecosystem partId allowlist (NEVER invent pins or partIds outside this set):`,
      `  Sensors (Kit): ultrasonic_hcsr04, thermistor_ntc, photoresistor_ldr, joystick, potentiometer, push_button.`,
      `  Environmental/Air: dht11, dht22, bme280, bmp280, sht31, sht40, ds18b20, sgp30, ens160, ccs811, mq2_gas, mq135_gas, soil_moisture_cap, water_level_sensor.`,
      `  Motion/Range/Input/GNSS: mpu6050, icm20948, bno055, vl53l0x, vl53l1x, pir_hcsr501, ld2410_mmwave, rotary_ec11, cap_touch_pad, hall_sensor, gps_neo6m.`,
      `  Optical/Power/Analog: bh1750, tcs34725, ina219, ina226, ads1115, hx711.`,
      `  Displays/LEDs/Touch: lcd1602_i2c, seg7_display, led_bar, rgb_led, red_led, green_led, blue_led, st7735_160, st7789_240, st7789_320, ili9341_320, st7796_480, ili9488_480, gc9a01_240, sh8601_466, ssd1306_128, ssd1306_32, sh1106_128, ssd1351_128, epd_213, epd_290, epd_420, ws2812b_strip, max7219_matrix, tm1637_seg, touch_xpt2046, touch_ft6336, touch_cst816s, touch_gt911.`,
      `  Actuators/IO: servo_sg90, dc_motor, motor_driver_l293d, active_buzzer, passive_buzzer, speaker, shift_74hc595, camera_ov2640, microsd_1gb.`,
      `  Network: wifi_client, http_client, ws_client, mqtt_client, ble_gatt, mesh_peer.`,
      `- Leave partId as "" for pure UI widgets with no physical hardware binding.`
    ].join("\n")
  },
  DATA_6NF: {
    heading: "DATASTORE_6NF_INVARIANTS",
    body: [
      `- 6th Normal Form atomic disk persistence tuples: { entityType, entityId, attr, value, valueType }.`,
      `- valueType MUST be one of: "int" | "q16" | "text" | "bool".`,
      `- Exactly one atomic fact per tuple; zero null, composite, or redundant columns. Complements the HTTP module with deterministic disk save/restore.`
    ].join("\n")
  },
  UML_R5RS: {
    heading: "UML_R5RS_CONTRACT",
    body: [
      `- Stereotypes: boundary | state-machine | specialist | entity | contract | actor.`,
      `- Operations carry pure integer/Lisp schemeExpr; invariants are Design-by-Contract predicates (e.g. "(>= reading 0)").`,
      `- Separate humanist user stories into: datum (observable input), factum (deterministic transition/effect), qualia (operator feel/feedback). Avoid compounded clauses. NEVER truncate tokens mid-word.`,
      `- For grid/board games (e.g. tic-tac-toe), model explicit BoardCellInput boundary controls rather than generic SensorInput.`,
      `- Include explicit safety invariants and fail-closed state transitions (e.g. onFault -> FAULT_SAFE).`
    ].join("\n")
  },
  QUORUM: {
    heading: "HUMAN_AI_QUORUM_CONTRACT",
    body: [
      `- Lifecycle states: open_spec (editable draft) <-> contract_sealed (ratified Software Contract).`,
      `- Human-AI quorum seals the contract; carrier * may critique and propose refinements but never unilaterally seal.`,
      `- Set ratified=true ONLY when score >= 80 AND openQuestions is empty.`
    ].join("\n")
  },
  DUAL_FB: {
    heading: "DUAL_FRAMEBUFFER_TARGET",
    body: [
      `- Dual framebuffer contract: /dev/fb0 = kernel heartbeat/telemetry ring; /dev/fb1 = embedded Qt<T> app surface (RGB565 or 1bpp).`,
      `- For round displays (gc9a01_240, sh8601_466), keep widgets inside the safe-circle inset (6%-14% margin from bezel).`,
      `- Prevent overlap, edge clipping, truncated labels, and undersized touch targets; keep base font legible (7..28px).`
    ].join("\n")
  },
  COMPONENTS_KB: {
    heading: "COMPONENTS_HWA_UML_SCHEME_KB",
    body: renderComponentsLlmPromptDigest(buildComponentsKnowledgeBase(), { compact: true })
  }
};
var CQNL_STAGE_SECTIONS = {
  idea: ["CORE", "VM_LISP", "QT_UI", "UX_DESIGN", "HW_PINS", "DATA_6NF", "REACT_FSM", "DUAL_FB", "COMPONENTS_KB"],
  handler: ["CORE", "VM_LISP", "REACT_FSM", "DATA_6NF"],
  lisp_loop: ["CORE", "VM_LISP", "REACT_FSM"],
  "6nf": ["CORE", "DATA_6NF"],
  uml_draft: ["CORE", "UML_R5RS", "HW_PINS", "DATA_6NF", "QUORUM", "COMPONENTS_KB"],
  uml_critique: ["CORE", "UML_R5RS", "QUORUM"],
  ux_pre_layout: ["CORE", "QT_UI", "UX_DESIGN", "HW_PINS", "DUAL_FB", "COMPONENTS_KB"],
  ui_synthesize: ["CORE", "QT_UI", "UX_DESIGN", "HW_PINS", "DUAL_FB", "COMPONENTS_KB"],
  logic_synthesize: ["CORE", "VM_LISP", "REACT_FSM", "DATA_6NF"],
  ux_post_tidy: ["CORE", "QT_UI", "UX_DESIGN", "REACT_FSM", "DUAL_FB", "COMPONENTS_KB"],
  data_synthesize: ["CORE", "DATA_6NF"],
  visual_verify: ["CORE", "QT_UI", "DUAL_FB", "COMPONENTS_KB"],
  multimedia_architect: ["CORE", "QT_UI", "HW_PINS", "DUAL_FB", "COMPONENTS_KB"],
  edge_compute_architect: ["CORE", "VM_LISP", "HW_PINS", "QUORUM", "DATA_6NF"],
  spec_review: ["CORE", "UML_R5RS", "QT_UI", "VM_LISP", "DATA_6NF", "QUORUM", "COMPONENTS_KB"],
  quorum_interposer: ["CORE", "QUORUM", "UML_R5RS", "HW_PINS", "DATA_6NF"],
  explain: ["CORE", "UML_R5RS", "QT_UI", "VM_LISP", "HW_PINS", "DATA_6NF", "REACT_FSM"]
};
function sanitizeCustomContextBlock(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").trim();
  if (!cleaned) return "";
  return cleaned.length > CQNL_CUSTOM_CONTEXT_MAX_CHARS ? cleaned.slice(0, CQNL_CUSTOM_CONTEXT_MAX_CHARS) : cleaned;
}
function estimateSpecTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}
function getCqnlStageSpec(mode) {
  const safeMode = CQNL_STAGE_SECTIONS[mode] ? mode : "idea";
  const sections = CQNL_STAGE_SECTIONS[safeMode];
  const meta = CQNL_STAGE_META[safeMode];
  const body = sections.map((id) => {
    const sec = SPEC_SECTIONS[id];
    return `[${sec.heading}]
${sec.body}`;
  }).join("\n\n");
  const text = [
    `=== ${CQNL_SPEC_VERSION} SPEC (STAGE: ${safeMode}) ===`,
    body,
    `=== END ${CQNL_SPEC_VERSION} SPEC ===`
  ].join("\n");
  return {
    mode: safeMode,
    version: CQNL_SPEC_VERSION,
    title: meta.label,
    sections,
    text,
    chars: text.length,
    approxTokens: estimateSpecTokens(text)
  };
}
function normalizeCqnlSpecMode(raw, legacySendCqnlSpec) {
  if (raw === "selected" || raw === "stage_specific" || raw === "none") {
    return raw;
  }
  if (legacySendCqnlSpec === false) return "none";
  return "stage_specific";
}
function normalizeCqnlSpecStage(raw, fallback = "idea") {
  if (typeof raw === "string" && Object.prototype.hasOwnProperty.call(CQNL_STAGE_SECTIONS, raw)) {
    return raw;
  }
  return fallback;
}
function buildCqnlStageSystemPrompt(mode, baseSystemPrompt, opts) {
  const parts = [baseSystemPrompt.trim()];
  const specMode = normalizeCqnlSpecMode(opts?.specMode, opts?.sendCqnlSpec);
  if (specMode === "stage_specific") {
    parts.push(getCqnlStageSpec(mode).text);
  } else if (specMode === "selected") {
    const targetStage = normalizeCqnlSpecStage(opts?.selectedSpecStage, mode);
    parts.push(getCqnlStageSpec(targetStage).text);
  }
  if (typeof opts?.memberDatasetBlock === "string") {
    const cleanedMember = opts.memberDatasetBlock.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").trim().slice(0, MEMBER_DATASET_PROMPT_BUDGET);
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
    parts.push(`=== USER CUSTOM CONTEXT ===
${custom}
=== END USER CUSTOM CONTEXT ===`);
  }
  return parts.filter(Boolean).join("\n\n");
}

// server/routes/mc5dAi.ts
var MAX_TOOL_SEARCH_CALLS = 2;
async function tryOllamaToolWebSearch(opts) {
  const { ollamaBase, model, keepAlive, system, userPrompt, emitSearch, emitThinking } = opts;
  const searches = [];
  let extraThinking = "";
  const toolDirective = `${userPrompt}

[RESEARCH CHECKPOINT]: Before producing your final JSON, if any sensor/display protocol, ESP32 pinout, Qt<T> widget mapping, or technical definition benefits from verification, call the \`web_search\` tool now (1-2 focused queries). Otherwise briefly state that no external search is needed.`;
  try {
    const res = await fetch(`${ollamaBase}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        keep_alive: keepAlive,
        tools: [OLLAMA_WEB_SEARCH_TOOL],
        options: { temperature: 0.1, num_predict: 512 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: toolDirective }
        ]
      }),
      signal: AbortSignal.timeout(2e4)
    });
    if (!res.ok) {
      return { supported: false, searches: [], extraThinking: "" };
    }
    const payload = await res.json();
    const nativeThought = extractChunkThinking(payload);
    if (nativeThought) {
      extraThinking = nativeThought.slice(0, 4e3);
      emitThinking?.(`[tool-research] ${extraThinking}
`);
    }
    const calls = Array.isArray(payload.message?.tool_calls) ? payload.message.tool_calls : [];
    for (const call of calls.slice(0, MAX_TOOL_SEARCH_CALLS)) {
      if (call.function?.name !== "web_search") continue;
      let queryArg = "";
      const rawArgs = call.function.arguments;
      if (typeof rawArgs === "string") {
        try {
          const parsed = JSON.parse(rawArgs);
          queryArg = sanitizeSearchQuery(parsed.query);
        } catch {
          queryArg = sanitizeSearchQuery(rawArgs);
        }
      } else if (rawArgs && typeof rawArgs === "object") {
        queryArg = sanitizeSearchQuery(rawArgs.query);
      }
      if (!queryArg) continue;
      const result = await performSafeWebSearch(queryArg, { maxResults: 4 });
      searches.push(result);
      emitSearch(result);
    }
    return { supported: true, searches, extraThinking };
  } catch {
    return { supported: false, searches: [], extraThinking: "" };
  }
}
function registerMc5dAiRoutes(app) {
  app.post("/api/mc5d/web-search", async (req, res) => {
    const body = req.body ?? {};
    const query = sanitizeSearchQuery(body.query);
    if (!query) {
      res.status(400).json({ ok: false, error: "A non-empty search query (max 180 chars) is required." });
      return;
    }
    const maxResults = typeof body.maxResults === "number" && Number.isFinite(body.maxResults) ? Math.max(1, Math.min(6, Math.round(body.maxResults))) : 4;
    const result = await performSafeWebSearch(query, { maxResults });
    res.json({ ok: true, ...result });
  });
  app.post("/api/mc5d/ai-assist", async (req, res) => {
    const body = req.body ?? {};
    const mode = typeof body.mode === "string" ? body.mode : "idea";
    if (!ALLOWED_AI_MODES.has(mode)) {
      res.status(400).json({ ok: false, error: "Invalid AI assist mode." });
      return;
    }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt || prompt.length > 2400) {
      res.status(400).json({ ok: false, error: "Prompt is required (max 2400 chars)." });
      return;
    }
    const ollamaBase = parseSafeOllamaBase(body.ollamaBaseUrl);
    if (!ollamaBase) {
      res.status(400).json({ ok: false, error: "Invalid Ollama base URL." });
      return;
    }
    const requestedModel = body.model !== void 0 && body.model !== null && String(body.model).trim() !== "" ? String(body.model).trim() : OLLAMA_MODEL;
    if (!isValidModelTag(requestedModel)) {
      res.status(400).json({ ok: false, error: "Invalid Ollama model tag." });
      return;
    }
    if (!await ollamaAvailable(ollamaBase)) {
      res.status(503).json({
        ok: false,
        error: `Ollama is not reachable at ${ollamaBase}. Start Ollama (e.g. \`ollama serve\`) and ensure model \`${requestedModel}\` is pulled.`
      });
      return;
    }
    const ctx = body.context && typeof body.context === "object" ? { ...body.context } : {};
    const enableWebSearch = body.enableWebSearch === true;
    const enableThinking = body.enableThinking !== false;
    const webSearches = [];
    if (enableWebSearch) {
      const q = buildStageResearchQuery(mode, prompt, ctx);
      if (q) {
        const searchRes = await performSafeWebSearch(q, { maxResults: 4 });
        webSearches.push(searchRes);
        const formatted = formatWebSearchFindingsForPrompt(webSearches);
        if (formatted) {
          ctx.webSearchBlock = formatted;
        }
      }
    }
    const userPrompt = buildAiUserPrompt(mode, prompt, ctx);
    const specMode = normalizeCqnlSpecMode(
      body.specMode,
      typeof body.sendCqnlSpec === "boolean" ? body.sendCqnlSpec : void 0
    );
    const selectedSpecStage = normalizeCqnlSpecStage(body.selectedSpecStage, mode);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      customContextBlock: body.customContextBlock,
      memberDatasetBlock: body.memberDatasetBlock,
      insistWebSearch: enableWebSearch,
      enableThinking
    });
    try {
      const result = await callOllamaWithThinking(systemPrompt, userPrompt, {
        base: ollamaBase,
        model: requestedModel,
        enableThinking
      });
      const parsed = extractJson(result.text);
      res.json({
        ok: true,
        mode,
        model: requestedModel,
        data: parsed,
        raw: result.text.slice(0, 16e3),
        thinking: result.thinking,
        thinkingStatus: result.thinkingStatus,
        webSearches
      });
    } catch (err) {
      const status = typeof err?.status === "number" ? err.status : 500;
      const message = err instanceof Error ? err.message : "Local AI request failed.";
      res.status(status).json({ ok: false, error: message, webSearches });
    }
  });
  app.post("/api/mc5d/ai-stream", async (req, res) => {
    const body = req.body ?? {};
    const mode = typeof body.mode === "string" ? body.mode : "idea";
    if (!ALLOWED_AI_MODES.has(mode)) {
      res.status(400).json({ ok: false, error: "Invalid AI assist mode." });
      return;
    }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt || prompt.length > 2400) {
      res.status(400).json({ ok: false, error: "Prompt is required (max 2400 chars)." });
      return;
    }
    const ollamaBase = parseSafeOllamaBase(body.ollamaBaseUrl);
    if (!ollamaBase) {
      res.status(400).json({ ok: false, error: "Invalid Ollama base URL." });
      return;
    }
    const requestedModel = body.model !== void 0 && body.model !== null && String(body.model).trim() !== "" ? String(body.model).trim() : OLLAMA_MODEL;
    if (!isValidModelTag(requestedModel)) {
      res.status(400).json({ ok: false, error: "Invalid Ollama model tag." });
      return;
    }
    if (!await ollamaAvailable(ollamaBase)) {
      res.status(503).json({
        ok: false,
        error: `Ollama is not reachable at ${ollamaBase}. Start Ollama and pull \`${requestedModel}\`.`
      });
      return;
    }
    const ctx = body.context && typeof body.context === "object" ? { ...body.context } : {};
    const imageB64 = sanitizeBase64Image(ctx.fbImageBase64);
    const wantThinking = body.enableThinking !== false;
    const enableWebSearch = body.enableWebSearch === true;
    const numPredict = Number(process.env.OLLAMA_NUM_PREDICT || 4096);
    const keepAlive = process.env.OLLAMA_KEEP_ALIVE || "24h";
    const specMode = normalizeCqnlSpecMode(
      body.specMode,
      typeof body.sendCqnlSpec === "boolean" ? body.sendCqnlSpec : void 0
    );
    const selectedSpecStage = normalizeCqnlSpecStage(body.selectedSpecStage, mode);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      customContextBlock: body.customContextBlock,
      memberDatasetBlock: body.memberDatasetBlock,
      insistWebSearch: enableWebSearch,
      enableThinking: wantThinking
    });
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    const writeEvent = (evt) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(evt)}
`);
      }
    };
    const ac = new AbortController();
    req.on("close", () => {
      if (!res.writableEnded) ac.abort();
    });
    writeEvent({
      type: "start",
      mode,
      model: requestedModel,
      hasImage: Boolean(imageB64),
      webSearchEnabled: enableWebSearch,
      thinkingEnabled: wantThinking
    });
    const webSearches = [];
    let thinkingAcc = "";
    if (enableWebSearch && !ac.signal.aborted) {
      const basePromptForSearch = buildAiUserPrompt(mode, prompt, ctx);
      if (!imageB64) {
        const toolProbe = await tryOllamaToolWebSearch({
          ollamaBase,
          model: requestedModel,
          keepAlive,
          system: systemPrompt,
          userPrompt: basePromptForSearch,
          emitSearch: (searchRes) => {
            writeEvent({
              type: "search",
              query: searchRes.query,
              results: searchRes.results,
              source: searchRes.source,
              elapsedMs: searchRes.elapsedMs,
              via: "ollama_tool",
              ...searchRes.error ? { error: searchRes.error } : {}
            });
          },
          emitThinking: (text) => {
            if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
              thinkingAcc += text;
            }
            writeEvent({ type: "thinking", text });
          }
        });
        webSearches.push(...toolProbe.searches);
      }
      if (webSearches.length === 0 && !ac.signal.aborted) {
        const derivedQuery = buildStageResearchQuery(mode, prompt, ctx);
        if (derivedQuery) {
          const searchRes = await performSafeWebSearch(derivedQuery, { maxResults: 4 });
          webSearches.push(searchRes);
          writeEvent({
            type: "search",
            query: searchRes.query,
            results: searchRes.results,
            source: searchRes.source,
            elapsedMs: searchRes.elapsedMs,
            via: "preflight_grounding",
            ...searchRes.error ? { error: searchRes.error } : {}
          });
          if (searchRes.results.length > 0) {
            const digestNote = `[web-search] "${searchRes.query}" (${searchRes.results.length} hits via ${searchRes.source})
`;
            if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
              thinkingAcc += digestNote;
            }
            writeEvent({ type: "thinking", text: digestNote });
          }
        }
      }
      const formattedFindings = formatWebSearchFindingsForPrompt(webSearches);
      if (formattedFindings) {
        ctx.webSearchBlock = formattedFindings;
      }
    }
    const userPrompt = buildAiUserPrompt(mode, prompt, ctx);
    const buildPayload = (withThink, withImage) => {
      const userMsg = { role: "user", content: userPrompt };
      if (withImage && imageB64) {
        userMsg.images = [imageB64];
      }
      const payload = {
        model: requestedModel,
        stream: true,
        format: "json",
        keep_alive: keepAlive,
        options: {
          temperature: 0.2,
          num_predict: Number.isFinite(numPredict) && numPredict > 0 ? numPredict : 4096
        },
        messages: [
          { role: "system", content: systemPrompt },
          userMsg
        ]
      };
      if (withThink) {
        payload.think = true;
      }
      return payload;
    };
    try {
      let useThink = wantThinking;
      let useImage = Boolean(imageB64);
      let usedThinkFallback = false;
      let upstream = await fetch(`${ollamaBase}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(useThink, useImage)),
        signal: ac.signal
      });
      if (!upstream.ok && upstream.status === 400) {
        const errBody = await upstream.text().catch(() => "");
        if (useThink && /think/i.test(errBody)) {
          useThink = false;
          usedThinkFallback = true;
        }
        if (useImage && /image|vision|multimodal/i.test(errBody)) {
          useImage = false;
        }
        if (!useThink || !useImage) {
          upstream = await fetch(`${ollamaBase}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildPayload(useThink, useImage)),
            signal: ac.signal
          });
        } else {
          writeEvent({ type: "error", error: `Ollama error 400: ${errBody.slice(0, 260)}` });
          res.end();
          return;
        }
      }
      if (!upstream.ok || !upstream.body) {
        const errBody = await upstream.text().catch(() => "");
        writeEvent({
          type: "error",
          error: `Ollama error ${upstream.status}: ${errBody.slice(0, 260)}`
        });
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let contentAcc = "";
      let sawNativeThinking = false;
      const inlineExtractor = createStreamingThinkExtractor();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl = buf.indexOf("\n");
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          nl = buf.indexOf("\n");
          if (!line) continue;
          try {
            const chunk = JSON.parse(line);
            if (chunk.error) {
              writeEvent({ type: "error", error: chunk.error });
              res.end();
              return;
            }
            const nativeThinking = extractChunkThinking(chunk);
            if (nativeThinking) {
              sawNativeThinking = true;
              if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
                thinkingAcc += nativeThinking;
              }
              writeEvent({ type: "thinking", text: nativeThinking });
            }
            const rawToken = chunk.message?.content ?? chunk.response ?? "";
            if (rawToken) {
              const split = inlineExtractor.push(rawToken);
              if (split.thinkingDelta) {
                if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
                  thinkingAcc += split.thinkingDelta;
                }
                writeEvent({ type: "thinking", text: split.thinkingDelta });
              }
              if (split.contentDelta) {
                contentAcc += split.contentDelta;
                writeEvent({ type: "token", text: split.contentDelta });
              }
            }
          } catch {
          }
        }
      }
      const flushed = inlineExtractor.flush();
      if (flushed.thinkingDelta) {
        if (thinkingAcc.length < MAX_THINKING_BUFFER_CHARS) {
          thinkingAcc += flushed.thinkingDelta;
        }
        writeEvent({ type: "thinking", text: flushed.thinkingDelta });
      }
      if (flushed.contentDelta) {
        contentAcc += flushed.contentDelta;
        writeEvent({ type: "token", text: flushed.contentDelta });
      }
      const thinkingStatus = !wantThinking ? "disabled" : sawNativeThinking ? "native" : inlineExtractor.sawInlineTag() ? "inline_tag" : usedThinkFallback ? "unsupported_fallback" : "not_emitted";
      const parsed = extractJson(contentAcc);
      writeEvent({
        type: "done",
        mode,
        model: requestedModel,
        data: parsed,
        raw: contentAcc.slice(0, 16e3),
        thinking: thinkingAcc.slice(0, MAX_THINKING_BUFFER_CHARS),
        thinkingStatus,
        webSearches
      });
      res.end();
    } catch (err) {
      if (!ac.signal.aborted) {
        const message = err instanceof Error ? err.message : "Streaming AI request failed.";
        writeEvent({ type: "error", error: message });
      }
      res.end();
    }
  });
}

// server/routes/ollama.ts
function registerOllamaRoutes(app) {
  app.get("/api/health", async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ ok: false, error: "Invalid Ollama base URL (http/https only, no query or metadata hosts)." });
      return;
    }
    const up = await ollamaAvailable(base);
    let models = [];
    let version;
    if (up) {
      try {
        const [tagsRes, verRes] = await Promise.all([
          fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5e3) }),
          fetch(`${base}/api/version`, { signal: AbortSignal.timeout(3e3) }).catch(() => null)
        ]);
        if (tagsRes.ok) {
          const j = await tagsRes.json();
          models = j.models ?? [];
        }
        if (verRes && verRes.ok) {
          const v = await verRes.json();
          if (typeof v.version === "string") version = v.version;
        }
      } catch {
      }
    }
    res.json({
      ok: true,
      aiConfigured: up,
      provider: "ollama",
      model: OLLAMA_MODEL,
      base,
      version,
      models
    });
  });
  app.get("/api/system/hardware", (_req, res) => {
    res.json({ ok: true, ...detectHostHardware() });
  });
  app.get("/api/ollama/tags", async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ error: "Invalid Ollama base URL.", models: [] });
      return;
    }
    try {
      const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(8e3) });
      const body = await r.text();
      res.status(r.status).type("json").send(body);
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : "Ollama tags failed",
        models: []
      });
    }
  });
  app.get("/api/ollama/ps", async (req, res) => {
    const base = parseSafeOllamaBase(req.query.base);
    if (!base) {
      res.status(400).json({ error: "Invalid Ollama base URL.", models: [] });
      return;
    }
    try {
      const r = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(5e3) });
      const body = await r.text();
      res.status(r.status).type("json").send(body);
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : "Ollama ps failed",
        models: []
      });
    }
  });
  app.post("/api/ollama/pull", async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = req.body ?? {};
    const base = parseSafeOllamaBase(body.baseUrl);
    if (!base) {
      res.status(400).json({ error: "Invalid Ollama base URL." });
      return;
    }
    if (!isValidModelTag(body.model)) {
      res.status(400).json({ error: "Invalid model tag. Use letters, digits, ., _, :, /, - only." });
      return;
    }
    const model = body.model.trim();
    const controller = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on("close", onClose);
    try {
      const upstream = await fetch(`${base}/api/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: model, stream: true }),
        signal: controller.signal
      });
      if (!upstream.ok || !upstream.body) {
        const text = await upstream.text().catch(() => "");
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: text.slice(0, 300) || `Ollama pull failed (${upstream.status}).`
        });
        return;
      }
      res.status(200);
      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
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
          error: e instanceof Error ? e.message : `Ollama is not reachable at ${base}.`
        });
      } else if (!res.writableEnded) {
        res.write(JSON.stringify({ error: e instanceof Error ? e.message : "Pull stream interrupted" }) + "\n");
        res.end();
      }
    } finally {
      res.off("close", onClose);
    }
  });
  app.delete("/api/ollama/model", async (req, res) => {
    const body = req.body ?? {};
    const base = parseSafeOllamaBase(body.baseUrl);
    if (!base) {
      res.status(400).json({ error: "Invalid Ollama base URL." });
      return;
    }
    if (!isValidModelTag(body.model)) {
      res.status(400).json({ error: "Invalid model tag." });
      return;
    }
    const model = body.model.trim();
    try {
      const upstream = await fetch(`${base}/api/delete`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: model }),
        signal: AbortSignal.timeout(1e4)
      });
      if (!upstream.ok) {
        const text = await upstream.text().catch(() => "");
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: text.slice(0, 300) || `Delete failed (${upstream.status}).`
        });
        return;
      }
      res.json({ ok: true, model });
    } catch (e) {
      res.status(503).json({
        error: e instanceof Error ? e.message : `Ollama delete failed at ${base}.`
      });
    }
  });
}

// server/routes/staticMirrors.ts
import fs2 from "fs";
import path2 from "path";
var ROOT_DOC_ALLOWLIST = /* @__PURE__ */ new Set([
  "README.md",
  "COAUTHOR.md",
  "CORNERSTONE_5D.md",
  "EMIT_T_SPINE.md",
  "GENERATOR_TTT_DIAL_2P.md",
  "OLLAMA.md",
  "QT_T_TYPEMAP.md",
  "STUDENT_SELF.md",
  "STUDIO_OLLAMA_UI.md",
  "slice-manifest.json",
  "SHA256SUMS.txt"
]);
var MIME_BY_EXT = {
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".gz": "application/gzip",
  ".hpp": "text/plain; charset=utf-8",
  ".cpp": "text/plain; charset=utf-8",
  ".asm": "text/plain; charset=utf-8",
  ".lisp": "text/plain; charset=utf-8",
  ".ini": "text/plain; charset=utf-8"
};
function resolveConfinedFile(baseDir, relPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(relPath);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes("\0")) return null;
  const normalized = decoded.replace(/^\/+/, "");
  if (!normalized) return null;
  const resolved = path2.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path2.sep)) return null;
  return resolved;
}
function sendDirectMirror(res, absPath, opts) {
  const ext = absPath.endsWith(".tar.gz") ? ".gz" : path2.extname(absPath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (opts?.attachment) {
    const safeName = path2.basename(absPath).replace(/[^A-Za-z0-9._-]/g, "_");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  }
  res.status(200).sendFile(absPath);
}
function registerStaticMirrorRoutes(app, rootDir = path2.resolve(process.cwd())) {
  const publicDir = path2.resolve(rootDir, "public");
  app.use((req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") {
      if (req.path === "/" || req.path === "/index.html") {
        res.setHeader(
          "Link",
          [
            '</llms.txt>; rel="alternate"; type="text/plain"; title="LLM entry map (llms.txt)"',
            '</README.md>; rel="alternate"; type="text/markdown"; title="Repository README"',
            '</doc/>; rel="alternate"; type="text/html"; title="No-JS documentation index"'
          ].join(", ")
        );
      }
    }
    next();
  });
  app.get("/llms.txt", (_req, res) => {
    const file = path2.resolve(publicDir, "llms.txt");
    if (!fs2.existsSync(file)) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("llms.txt not found");
      return;
    }
    sendDirectMirror(res, file);
  });
  app.get(/^\/([A-Za-z0-9_.-]+\.(?:md|txt|json))$/, (req, res, next) => {
    const filename = req.params[0];
    if (ROOT_DOC_ALLOWLIST.has(filename)) {
      const file = resolveConfinedFile(rootDir, filename);
      if (file && fs2.existsSync(file) && fs2.statSync(file).isFile()) {
        sendDirectMirror(res, file);
        return;
      }
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send(`${filename} not found`);
      return;
    }
    if (filename.endsWith(".md") || filename.endsWith(".txt")) {
      const pubFile = resolveConfinedFile(publicDir, filename);
      if (pubFile && fs2.existsSync(pubFile) && fs2.statSync(pubFile).isFile()) {
        sendDirectMirror(res, pubFile);
        return;
      }
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send(`${filename} not found`);
      return;
    }
    next();
  });
  app.get(/^\/doc(?:\/(.*))?$/, (req, res) => {
    const sub = (req.params[0] || "index.html").replace(/^\/+/, "") || "index.html";
    const docBase = path2.resolve(publicDir, "doc");
    const file = resolveConfinedFile(docBase, sub);
    if (!file || !fs2.existsSync(file)) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Documentation path not found");
      return;
    }
    const stat = fs2.statSync(file);
    if (stat.isDirectory()) {
      const idx = path2.join(file, "index.html");
      if (fs2.existsSync(idx)) {
        sendDirectMirror(res, idx);
        return;
      }
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Directory index not found");
      return;
    }
    sendDirectMirror(res, file);
  });
  app.get(/^\/assets\/aistudio\/(.+)$/, (req, res) => {
    const assetsBase = path2.resolve(publicDir, "assets", "aistudio");
    const file = resolveConfinedFile(assetsBase, req.params[0]);
    if (!file || !fs2.existsSync(file) || !fs2.statSync(file).isFile()) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Asset not found");
      return;
    }
    sendDirectMirror(res, file);
  });
  app.get(/^\/downloads\/(.+)$/, (req, res) => {
    const dlBase = path2.resolve(publicDir, "downloads");
    const file = resolveConfinedFile(dlBase, req.params[0]);
    if (!file || !fs2.existsSync(file) || !fs2.statSync(file).isFile()) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Download artifact not found");
      return;
    }
    sendDirectMirror(res, file, { attachment: file.endsWith(".tar.gz") });
  });
}

// server.ts
dotenv.config();
function createApiApp(rootDir = path3.resolve(process.cwd())) {
  const app = express();
  app.use(express.json({ limit: "4mb" }));
  registerDevFbRoutes(app);
  registerEsp32FlashRoutes(app, rootDir);
  registerOllamaRoutes(app);
  registerMc5dAiRoutes(app);
  registerStaticMirrorRoutes(app, rootDir);
  return app;
}
async function startServer() {
  const rootDir = path3.resolve(process.cwd());
  const distDir = path3.resolve(rootDir, "dist");
  const isProd = process.env.NODE_ENV === "production";
  const app = createApiApp(rootDir);
  if (isProd && fs3.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res) => {
          res.setHeader("X-Content-Type-Options", "nosniff");
        }
      })
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.sendFile(path3.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`CQNL Studio (Ollama) running on http://localhost:${PORT}`);
    console.log(`  model=${OLLAMA_MODEL}  base=${OLLAMA_BASE}`);
    console.log(`  AI route timeout: none (local overnight-safe)`);
  });
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.timeout = 0;
}
var isDirectEntry = typeof process.argv[1] === "string" && path3.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
export {
  createApiApp
};
