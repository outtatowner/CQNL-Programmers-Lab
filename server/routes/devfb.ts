/**
 * Express routes for the live simulated host /dev/fb HTTP wrapper.
 * Runs as SIMULATED_HOST_MODEL preview endpoints.
 */
import type { Express } from 'express';
import { escapeHtml, sanitizeBase64Image } from '../config';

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

const ALLOWED_INPUT_TYPES = new Set([
  'mousemove',
  'mousedown',
  'mouseup',
  'click',
  'wheel',
  'keydown',
  'keyup',
]);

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

export function registerDevFbRoutes(app: Express): void {
  let latestDevFbFrame: StoredDevFbFrame | null = null;
  const devFbInputs: DevFbInputEvent[] = [];
  let devFbInputSeq = 0;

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
}
