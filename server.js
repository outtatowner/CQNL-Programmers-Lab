// server.ts
import dotenv from "dotenv";
import express from "express";
import fs2 from "fs";
import path2 from "path";
import { fileURLToPath } from "url";

// server/config.ts
import { execFileSync } from "child_process";
import os from "os";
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
  let candidate = text.trim();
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
async function callOllama(system, user, opts) {
  const base = (opts?.base || OLLAMA_BASE).replace(/\/$/, "");
  const model = (opts?.model || OLLAMA_MODEL).trim() || OLLAMA_MODEL;
  const numPredict = opts?.numPredict ?? Number(process.env.OLLAMA_NUM_PREDICT || 4096);
  const keepAlive = opts?.keepAlive || process.env.OLLAMA_KEEP_ALIVE || "24h";
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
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
    })
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw Object.assign(new Error(`Ollama error ${res.status}: ${body.slice(0, 300)}`), {
      status: res.status >= 400 && res.status < 600 ? res.status : 502
    });
  }
  const payload = await res.json();
  const text = payload.message?.content ?? payload.response ?? "";
  if (!text.trim()) {
    throw Object.assign(new Error("Ollama returned an empty response."), { status: 502 });
  }
  return text;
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
    platformioBoard: "esp32-p4-function-ev",
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 40 },
    summary: "400 MHz dual-core HP RISC-V HMI MCU with PIE SIMD, MIPI DSI/CSI, USB HS & Ethernet."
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
  { qtClass: "QListWidget", category: "container", lispKind: "display", shortLabel: "QListWidget", description: "Scrollable item list rows.", defaultW: 148, defaultH: 64, defaultLabel: "List", defaultAction: "", defaultValue: "Item 1 \xB7 Item 2 \xB7 Item 3", defaultColor: "sky" },
  { qtClass: "QTableWidget", category: "container", lispKind: "display", shortLabel: "QTableWidget", description: "Compact 2D data table grid.", defaultW: 168, defaultH: 58, defaultLabel: "Table", defaultAction: "", defaultValue: "CH0:8192 | CH1:4096", defaultColor: "emerald" },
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
  { qtClass: "QMeshPeer", category: "network", lispKind: "button", shortLabel: "QMeshPeer", description: "ESP-NOW / 802.15.4 Thread peer-to-peer mesh.", defaultW: 116, defaultH: 44, defaultLabel: "Mesh Peer", defaultAction: "(cqnl:mesh-tx 4)", defaultValue: "3 peers \xB7 OK", defaultColor: "emerald" }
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
  }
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

// src/engine/cqnl_llm_spec.ts
var CQNL_SPEC_VERSION = "CQNL-1.0/4dOS";
var CQNL_CUSTOM_CONTEXT_MAX_CHARS = 4e3;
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
  spec_review: {
    label: "Spec Review & CQNL Rewrite",
    summary: "Review existing Specification Document and rewrite human query into a specialist CQNL query"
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
      `- Freenove FNK0082/FNK0083 & Studio partId allowlist (NEVER invent pins or partIds outside this set):`,
      `  Sensors: ultrasonic_hcsr04, thermistor_ntc, photoresistor_ldr, joystick, potentiometer, push_button.`,
      `  Displays/LEDs: lcd1602_i2c, seg7_display, led_bar, rgb_led, red_led, green_led, blue_led, st7789_240, ili9341_320, ssd1306_128, gc9a01_240, sh8601_466.`,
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
  spec_review: ["CORE", "UML_R5RS", "QT_UI", "VM_LISP", "DATA_6NF", "QUORUM", "COMPONENTS_KB"]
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
  const custom = sanitizeCustomContextBlock(opts?.customContextBlock);
  if (custom) {
    parts.push(`=== USER CUSTOM CONTEXT ===
${custom}
=== END USER CUSTOM CONTEXT ===`);
  }
  return parts.filter(Boolean).join("\n\n");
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
  "spec_review"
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
function buildAiUserPrompt(mode, prompt, ctx) {
  const specDigest = typeof ctx.specDigest === "string" ? ctx.specDigest.trim().slice(0, 1400) : "";
  const peerHandoffBlock = typeof ctx.peerHandoffBlock === "string" ? ctx.peerHandoffBlock.trim().slice(0, 1800) : "";
  const existingSpecBlock = typeof ctx.existingSpecBlock === "string" ? ctx.existingSpecBlock.trim().slice(0, 1800) : "";
  const rewrittenQuery = typeof ctx.rewrittenQuery === "string" ? ctx.rewrittenQuery.trim().slice(0, 1e3) : "";
  const blockCtx = ctx.selectedBlock && typeof ctx.selectedBlock === "object" ? JSON.stringify(ctx.selectedBlock).slice(0, 420) : "";
  const safeCtx = { ...ctx };
  delete safeCtx.fbImageBase64;
  delete safeCtx.peerHandoffBlock;
  delete safeCtx.peerArtifacts;
  delete safeCtx.existingSpecBlock;
  delete safeCtx.rewrittenQuery;
  const ctxSummary = JSON.stringify(safeCtx).slice(0, 1600);
  const groundingPrefix = [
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
  return `${groundingPrefix ? `${groundingPrefix}

` : ""}Generate 4 to 8 normalized 6NF atomic tuples for: "${prompt}".
Current context: ${ctxSummary}
Respond with JSON only matching this shape:
${ATOMS_6NF_SCHEMA_HINT}`;
}

// server/routes/mc5dAi.ts
function registerMc5dAiRoutes(app) {
  app.post("/api/mc5d/ai-assist", async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = req.body ?? {};
    const mode = typeof body.mode === "string" && ALLOWED_AI_MODES.has(body.mode) ? body.mode : "idea";
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) {
      res.status(400).json({ error: "prompt is required" });
      return;
    }
    const reqBase = parseSafeOllamaBase(body.ollama?.baseUrl);
    if (!reqBase) {
      res.status(400).json({ error: "Invalid Ollama base URL." });
      return;
    }
    const rawModel = body.ollama?.model ?? OLLAMA_MODEL;
    if (!isValidModelTag(rawModel)) {
      res.status(400).json({ error: "Invalid Ollama model tag." });
      return;
    }
    const reqModel = rawModel.trim();
    const reqKeepAlive = typeof body.ollama?.keepAlive === "string" && body.ollama.keepAlive.trim() ? body.ollama.keepAlive.trim() : process.env.OLLAMA_KEEP_ALIVE || "24h";
    const reqNumPredict = typeof body.ollama?.numPredict === "number" && body.ollama.numPredict > 0 ? Math.floor(body.ollama.numPredict) : Number(process.env.OLLAMA_NUM_PREDICT || 4096);
    if (!await ollamaAvailable(reqBase)) {
      res.status(503).json({
        error: `Ollama is not reachable at ${reqBase}. Start it with: ollama serve`
      });
      return;
    }
    const specMode = normalizeCqnlSpecMode(body.ollama?.specMode, body.ollama?.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(body.ollama?.selectedSpecStage, mode);
    const customContextBlock = sanitizeCustomContextBlock(body.ollama?.customContextBlock);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      sendCqnlSpec: specMode !== "none",
      customContextBlock
    });
    const ctx = body.context ?? {};
    const userInput = buildAiUserPrompt(mode, prompt, ctx);
    try {
      const text = await callOllama(systemPrompt, userInput, {
        base: reqBase,
        model: reqModel,
        keepAlive: reqKeepAlive,
        numPredict: reqNumPredict
      });
      let parsed;
      try {
        parsed = extractJson(text);
      } catch (e) {
        res.status(502).json({
          error: "Ollama returned non-JSON output.",
          raw: text.slice(0, 800),
          detail: e instanceof Error ? e.message : String(e),
          hint: "Try a stronger instruct model (e.g. qwen2.5-coder:7b, llama3.2) or re-run; local models sometimes add prose."
        });
        return;
      }
      res.json({ ok: true, mode, model: reqModel, data: parsed });
    } catch (err) {
      const e = err;
      const status = typeof e.status === "number" ? e.status : 502;
      res.status(status).json({
        error: e.message || "Ollama request failed."
      });
    }
  });
  app.post("/api/mc5d/ai-stream", async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = req.body ?? {};
    const mode = typeof body.mode === "string" && ALLOWED_AI_MODES.has(body.mode) ? body.mode : "idea";
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) {
      res.status(400).json({ error: "prompt is required" });
      return;
    }
    const reqBase = parseSafeOllamaBase(body.ollama?.baseUrl);
    if (!reqBase) {
      res.status(400).json({ error: "Invalid Ollama base URL." });
      return;
    }
    const rawModel = body.ollama?.model ?? OLLAMA_MODEL;
    if (!isValidModelTag(rawModel)) {
      res.status(400).json({ error: "Invalid Ollama model tag." });
      return;
    }
    const reqModel = rawModel.trim();
    const reqKeepAlive = typeof body.ollama?.keepAlive === "string" && body.ollama.keepAlive.trim() ? body.ollama.keepAlive.trim() : process.env.OLLAMA_KEEP_ALIVE || "24h";
    const reqNumPredict = typeof body.ollama?.numPredict === "number" && body.ollama.numPredict > 0 ? Math.floor(body.ollama.numPredict) : Number(process.env.OLLAMA_NUM_PREDICT || 4096);
    if (!await ollamaAvailable(reqBase)) {
      res.status(503).json({
        error: `Ollama is not reachable at ${reqBase}. Start it with: ollama serve`
      });
      return;
    }
    const specMode = normalizeCqnlSpecMode(body.ollama?.specMode, body.ollama?.sendCqnlSpec);
    const selectedSpecStage = normalizeCqnlSpecStage(body.ollama?.selectedSpecStage, mode);
    const customContextBlock = sanitizeCustomContextBlock(body.ollama?.customContextBlock);
    const systemPrompt = buildCqnlStageSystemPrompt(mode, SYSTEM_BASE, {
      specMode,
      selectedSpecStage,
      sendCqnlSpec: specMode !== "none",
      customContextBlock
    });
    const ctx = body.context ?? {};
    const userInput = buildAiUserPrompt(mode, prompt, ctx);
    const visionImg = mode === "visual_verify" ? sanitizeBase64Image(ctx.fbImageBase64) : null;
    const wantThink = body.think !== false;
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    const writeEvt = (obj) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(obj)}
`);
    };
    const controller = new AbortController();
    req.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    const t0 = Date.now();
    writeEvt({ type: "start", mode, model: reqModel, base: reqBase });
    const doFetch = async (includeThink) => {
      const userMsg = { role: "user", content: userInput };
      if (visionImg) userMsg.images = [visionImg];
      const payload = {
        model: reqModel,
        stream: true,
        format: "json",
        keep_alive: reqKeepAlive,
        options: {
          temperature: 0.2,
          num_predict: Number.isFinite(reqNumPredict) && reqNumPredict > 0 ? reqNumPredict : 4096
        },
        messages: [{ role: "system", content: systemPrompt }, userMsg]
      };
      if (includeThink) payload.think = true;
      return fetch(`${reqBase}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    };
    try {
      let upstream = await doFetch(wantThink);
      if (!upstream.ok && wantThink && upstream.status === 400) {
        const errText = await upstream.text().catch(() => "");
        if (/think/i.test(errText)) {
          upstream = await doFetch(false);
        } else {
          writeEvt({ type: "error", status: 400, error: errText.slice(0, 300) || "Ollama rejected request." });
          res.end();
          return;
        }
      }
      if (!upstream.ok || !upstream.body) {
        const errText = await upstream.text().catch(() => "");
        writeEvt({
          type: "error",
          status: upstream.status,
          error: `Ollama error ${upstream.status}: ${errText.slice(0, 300)}`
        });
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let thinkingAcc = "";
      let contentAcc = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const chunk = JSON.parse(trimmed);
            if (chunk.error) {
              writeEvt({ type: "error", error: chunk.error });
              res.end();
              return;
            }
            const th = chunk.message?.thinking;
            if (typeof th === "string" && th) {
              thinkingAcc += th;
              writeEvt({ type: "thinking", text: th });
            }
            const tok = chunk.message?.content ?? chunk.response;
            if (typeof tok === "string" && tok) {
              contentAcc += tok;
              writeEvt({ type: "token", text: tok });
            }
          } catch {
          }
        }
      }
      if (controller.signal.aborted) {
        res.end();
        return;
      }
      let parsed;
      try {
        parsed = extractJson(contentAcc);
      } catch (e) {
        writeEvt({
          type: "error",
          status: 502,
          error: `Ollama returned non-JSON output: ${e instanceof Error ? e.message : String(e)}`
        });
        res.end();
        return;
      }
      writeEvt({
        type: "done",
        mode,
        model: reqModel,
        data: parsed,
        thinking: thinkingAcc.slice(0, 8e3),
        raw: contentAcc.slice(0, 2e3),
        durationMs: Date.now() - t0
      });
      res.end();
    } catch (err) {
      if (!controller.signal.aborted) {
        writeEvt({
          type: "error",
          status: 502,
          error: err instanceof Error ? err.message : "Ollama stream failed."
        });
      }
      if (!res.writableEnded) res.end();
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
import fs from "fs";
import path from "path";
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
  const resolved = path.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}
function sendDirectMirror(res, absPath, opts) {
  const ext = absPath.endsWith(".tar.gz") ? ".gz" : path.extname(absPath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (opts?.attachment) {
    const safeName = path.basename(absPath).replace(/[^A-Za-z0-9._-]/g, "_");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  }
  res.status(200).sendFile(absPath);
}
function registerStaticMirrorRoutes(app, rootDir = path.resolve(process.cwd())) {
  const publicDir = path.resolve(rootDir, "public");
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
    const file = path.resolve(publicDir, "llms.txt");
    if (!fs.existsSync(file)) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("llms.txt not found");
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
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send(`${filename} not found`);
      return;
    }
    if (filename.endsWith(".md") || filename.endsWith(".txt")) {
      const pubFile = resolveConfinedFile(publicDir, filename);
      if (pubFile && fs.existsSync(pubFile) && fs.statSync(pubFile).isFile()) {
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
    const docBase = path.resolve(publicDir, "doc");
    const file = resolveConfinedFile(docBase, sub);
    if (!file || !fs.existsSync(file)) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Documentation path not found");
      return;
    }
    const stat = fs.statSync(file);
    if (stat.isDirectory()) {
      const idx = path.join(file, "index.html");
      if (fs.existsSync(idx)) {
        sendDirectMirror(res, idx);
        return;
      }
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Directory index not found");
      return;
    }
    sendDirectMirror(res, file);
  });
  app.get(/^\/assets\/aistudio\/(.+)$/, (req, res) => {
    const assetsBase = path.resolve(publicDir, "assets", "aistudio");
    const file = resolveConfinedFile(assetsBase, req.params[0]);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Asset not found");
      return;
    }
    sendDirectMirror(res, file);
  });
  app.get(/^\/downloads\/(.+)$/, (req, res) => {
    const dlBase = path.resolve(publicDir, "downloads");
    const file = resolveConfinedFile(dlBase, req.params[0]);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.status(404).setHeader("X-Content-Type-Options", "nosniff").type("text/plain").send("Download artifact not found");
      return;
    }
    sendDirectMirror(res, file, { attachment: file.endsWith(".tar.gz") });
  });
}

// server.ts
dotenv.config();
function createApiApp(rootDir = path2.resolve(process.cwd())) {
  const app = express();
  app.use(express.json({ limit: "4mb" }));
  registerDevFbRoutes(app);
  registerOllamaRoutes(app);
  registerMc5dAiRoutes(app);
  registerStaticMirrorRoutes(app, rootDir);
  return app;
}
async function startServer() {
  const rootDir = path2.resolve(process.cwd());
  const distDir = path2.resolve(rootDir, "dist");
  const isProd = process.env.NODE_ENV === "production";
  const app = createApiApp(rootDir);
  if (isProd && fs2.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res) => {
          res.setHeader("X-Content-Type-Options", "nosniff");
        }
      })
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.sendFile(path2.join(distDir, "index.html"));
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
var isDirectEntry = typeof process.argv[1] === "string" && path2.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
export {
  createApiApp
};
