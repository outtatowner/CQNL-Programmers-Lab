/**
 * Visual Framebuffer Verifier for /dev/fb1 (and HTTP-exposed /dev/fb).
 *
 * - Renders a clean raster PNG snapshot of the current Qt<T> framebuffer layout
 *   in the browser so vision-capable Ollama models can inspect real pixels.
 * - Publishes the frame to the Studio HTTP wrapper (`/api/devfb/frame`) so
 *   both browsers and external verifiers can inspect `/dev/fb` over HTTP.
 * - Normalizes LLM visual verification results and provides a deterministic
 *   fallback verifier (bounds, round bezel clip, overlap, tap targets, empty labels).
 */

import { getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import { validateFramebufferSurface, type Fb1FrameData } from './qt_fb1';
import type { QtCanvasWidget } from './qt_wysiwyg';

export interface VisualIssue {
  severity: 'error' | 'warn' | 'info';
  widgetId?: string;
  message: string;
  fixHint?: string;
}

export interface VisualWidgetFix {
  widgetId: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  label?: string;
}

export interface VisualVerificationResult {
  verdict: 'pass' | 'warn' | 'fail';
  score: number;
  source: 'llm_vision' | 'llm_text' | 'deterministic';
  model?: string;
  summary: string;
  reasoning?: string;
  issues: VisualIssue[];
  fixes: VisualWidgetFix[];
  pngDataUrl?: string;
  httpUrl?: string;
  checkedAt: string;
}

export interface DevFbHttpFramePayload {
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
  pngDataUrl?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function accentColorHex(color: QtCanvasWidget['color']): string {
  switch (color) {
    case 'emerald':
      return '#10b981';
    case 'violet':
      return '#8b5cf6';
    case 'amber':
      return '#f59e0b';
    case 'rose':
      return '#f43f5e';
    case 'slate':
      return '#94a3b8';
    case 'sky':
    default:
      return '#38bdf8';
  }
}

/**
 * Deterministic /dev/fb1 visual & layout verifier used as a baseline and as
 * a safe offline fallback when Ollama is unreachable or returns invalid JSON.
 */
export function buildDeterministicVisualReport(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  fb1Frame: Fb1FrameData,
  opts?: { pngDataUrl?: string; httpUrl?: string }
): VisualVerificationResult {
  const meta = getEsp32Profile(config.profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;
  const isRound = config.profile === 'gc9a01_240' || config.profile === 'sh8601_466';
  const baseReport = validateFramebufferSurface(config, widgets, fb1Frame);

  const issues: VisualIssue[] = baseReport.checks
    .filter((c) => c.severity !== 'ok')
    .map((c) => ({
      severity: c.severity === 'error' ? 'error' : 'warn',
      widgetId: c.widgetId,
      message: `${c.title} — ${c.detail}`,
    }));

  const fixes: VisualWidgetFix[] = [];

  for (const wid of widgets) {
    const isTop = !wid.parentId;
    const patch: VisualWidgetFix = { widgetId: wid.id };
    let changed = false;

    if (wid.w <= 0 || wid.h <= 0) {
      patch.w = Math.max(24, wid.w || 64);
      patch.h = Math.max(20, wid.h || 28);
      changed = true;
    }

    if (isTop) {
      const targetW = clamp(patch.w ?? wid.w, 16, Math.max(16, w - 8));
      const targetH = clamp(patch.h ?? wid.h, 16, Math.max(16, h - 8));
      const margin = isRound ? Math.round(Math.min(w, h) * 0.14) : 4;
      const maxX = Math.max(margin, w - targetW - margin);
      const maxY = Math.max(margin, h - targetH - margin);
      const nx = clamp(wid.x, margin, maxX);
      const ny = clamp(wid.y, margin, maxY);

      if (wid.x < 0 || wid.y < 0 || wid.x + wid.w > w || wid.y + wid.h > h) {
        patch.x = nx;
        patch.y = ny;
        patch.w = targetW;
        patch.h = targetH;
        changed = true;
        issues.push({
          severity: 'warn',
          widgetId: wid.id,
          message: `Auto-clamp available for "${wid.label || wid.id}" inside ${w}×${h} viewport.`,
          fixHint: `Move to (${nx}, ${ny}) ${targetW}×${targetH}`,
        });
      }
    }

    if (wid.qtClass === 'QPushButton' && wid.h > 0 && wid.h < 24) {
      issues.push({
        severity: 'warn',
        widgetId: wid.id,
        message: `Touch target "${wid.label || wid.id}" is ${wid.h}px tall (< 24px recommended).`,
        fixHint: 'Increase button height to 28px.',
      });
      patch.h = Math.min(h - 8, 28);
      changed = true;
    }

    if (!wid.label?.trim() && wid.qtClass !== 'QProgressBar' && !wid.qtClass.includes('Layout')) {
      issues.push({
        severity: 'info',
        widgetId: wid.id,
        message: `Widget ${wid.id} (${wid.qtClass}) has an empty label.`,
        fixHint: `Assign a concise label.`,
      });
    }

    if (changed) fixes.push(patch);
  }

  // Coverage density estimate
  const visibleArea = widgets
    .filter((x) => !x.qtClass.includes('Layout') && x.qtClass !== 'QGroupBox')
    .reduce((acc, x) => acc + Math.max(0, x.w) * Math.max(0, x.h), 0);
  const ratio = w * h > 0 ? visibleArea / (w * h) : 0;
  if (widgets.length > 0 && ratio < 0.08) {
    issues.push({
      severity: 'info',
      message: `Low UI density (${Math.round(ratio * 100)}% panel coverage). Consider enlarging key readouts or controls.`,
    });
  } else if (ratio > 0.92) {
    issues.push({
      severity: 'warn',
      message: `High UI density (${Math.round(ratio * 100)}% coverage). Leave breathing room around labels and buttons.`,
    });
  }

  const errCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warn').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;
  const score = clamp(100 - errCount * 22 - warnCount * 8 - infoCount * 2, 0, 100);
  const verdict: 'pass' | 'warn' | 'fail' =
    errCount > 0 ? 'fail' : warnCount > 0 ? 'warn' : 'pass';

  return {
    verdict,
    score,
    source: 'deterministic',
    summary:
      verdict === 'pass'
        ? `/dev/fb1 ${w}×${h} passed layout, bezel, overlap, and density checks (${score}%).`
        : `/dev/fb1 ${w}×${h} flagged ${errCount} error(s) and ${warnCount} warning(s) (${score}%).`,
    issues: issues.slice(0, 16),
    fixes: fixes.slice(0, 12),
    pngDataUrl: opts?.pngDataUrl,
    httpUrl: opts?.httpUrl ?? '/api/devfb',
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Safely normalizes a visual verifier LLM JSON response onto the deterministic baseline.
 */
export function applyLlmVisualVerification(
  raw: unknown,
  baseline: VisualVerificationResult,
  modelLabel: string,
  usedVision: boolean
): VisualVerificationResult {
  const data = (raw ?? {}) as Record<string, unknown>;
  const rawVerdict = String(data.verdict ?? '').toLowerCase();
  const verdict: 'pass' | 'warn' | 'fail' =
    rawVerdict === 'pass' || rawVerdict === 'warn' || rawVerdict === 'fail'
      ? rawVerdict
      : baseline.verdict;

  const rawScore =
    typeof data.score === 'number' && Number.isFinite(data.score)
      ? clamp(data.score, 0, 100)
      : baseline.score;

  const llmIssues: VisualIssue[] = Array.isArray(data.issues)
    ? data.issues
        .slice(0, 12)
        .map((entry): VisualIssue | null => {
          if (typeof entry === 'string' && entry.trim()) {
            return { severity: 'warn', message: entry.trim().slice(0, 220) };
          }
          const o = (entry ?? {}) as Record<string, unknown>;
          const message = typeof o.message === 'string' ? o.message.trim() : '';
          if (!message) return null;
          const sevRaw = String(o.severity ?? 'warn').toLowerCase();
          const severity: 'error' | 'warn' | 'info' =
            sevRaw === 'error' || sevRaw === 'info' ? sevRaw : 'warn';
          return {
            severity,
            widgetId: typeof o.widgetId === 'string' && o.widgetId.trim() ? o.widgetId.trim() : undefined,
            message: message.slice(0, 220),
            fixHint: typeof o.fixHint === 'string' && o.fixHint.trim() ? o.fixHint.trim().slice(0, 160) : undefined,
          };
        })
        .filter((x): x is VisualIssue => x !== null)
    : [];

  const llmFixes: VisualWidgetFix[] = Array.isArray(data.widgetFixes)
    ? data.widgetFixes
        .slice(0, 12)
        .map((entry): VisualWidgetFix | null => {
          const o = (entry ?? {}) as Record<string, unknown>;
          const widgetId = typeof o.widgetId === 'string' ? o.widgetId.trim() : '';
          if (!widgetId) return null;
          const fix: VisualWidgetFix = { widgetId };
          if (typeof o.x === 'number' && Number.isFinite(o.x)) fix.x = Math.round(o.x);
          if (typeof o.y === 'number' && Number.isFinite(o.y)) fix.y = Math.round(o.y);
          if (typeof o.w === 'number' && Number.isFinite(o.w)) fix.w = Math.round(o.w);
          if (typeof o.h === 'number' && Number.isFinite(o.h)) fix.h = Math.round(o.h);
          if (typeof o.label === 'string' && o.label.trim()) fix.label = o.label.trim().slice(0, 32);
          return fix;
        })
        .filter((x): x is VisualWidgetFix => x !== null)
    : [];

  const summary =
    typeof data.summary === 'string' && data.summary.trim()
      ? data.summary.trim().slice(0, 280)
      : baseline.summary;

  return {
    verdict,
    score: rawScore,
    source: usedVision ? 'llm_vision' : 'llm_text',
    model: modelLabel,
    summary,
    reasoning: typeof data.reasoning === 'string' ? data.reasoning.trim().slice(0, 600) : undefined,
    issues: llmIssues.length > 0 ? llmIssues : baseline.issues,
    fixes: llmFixes.length > 0 ? llmFixes : baseline.fixes,
    pngDataUrl: baseline.pngDataUrl,
    httpUrl: baseline.httpUrl,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Safely applies suggested widget fixes, clamping every dimension inside screen bounds.
 */
export function applyVisualWidgetFixes(
  widgets: ReadonlyArray<QtCanvasWidget>,
  fixes: ReadonlyArray<VisualWidgetFix>,
  config: Esp32BoardConfig
): QtCanvasWidget[] {
  if (fixes.length === 0) return [...widgets];
  const meta = getEsp32Profile(config.profile);
  const sw = meta.hasScreen ? meta.width : 240;
  const sh = meta.hasScreen ? meta.height : 240;
  const fixMap = new Map(fixes.map((f) => [f.widgetId, f]));

  return widgets.map((wid) => {
    const f = fixMap.get(wid.id);
    if (!f) return wid;
    const nw = f.w !== undefined ? clamp(f.w, 16, sw) : wid.w;
    const nh = f.h !== undefined ? clamp(f.h, 16, sh) : wid.h;
    const nx = f.x !== undefined ? clamp(f.x, 0, Math.max(0, sw - nw)) : wid.x;
    const ny = f.y !== undefined ? clamp(f.y, 0, Math.max(0, sh - nh)) : wid.y;
    return {
      ...wid,
      x: nx,
      y: ny,
      w: nw,
      h: nh,
      label: f.label ?? wid.label,
    };
  });
}

/**
 * Builds the HTTP snapshot payload posted to `/api/devfb/frame`.
 */
export function buildDevFbHttpPayload(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  fb1Frame: Fb1FrameData,
  appName: string,
  displayValue: string,
  pngDataUrl?: string
): DevFbHttpFramePayload {
  const meta = getEsp32Profile(config.profile);
  return {
    appName: appName || 'CQNL App',
    chip: config.chip ?? 'esp32_s3',
    profile: config.profile,
    driver: meta.driver,
    shape: meta.shape,
    width: meta.hasScreen ? meta.width : 240,
    height: meta.hasScreen ? meta.height : 240,
    bpp: meta.hasScreen ? meta.bpp : 16,
    checksumHex: fb1Frame.checksumHex,
    displayValue,
    widgets: widgets
      .slice(0, 32)
      .map((w) => ({
        id: w.id,
        qtClass: w.qtClass,
        label: w.label || '',
        value: w.value || '',
        x: Math.round(w.x),
        y: Math.round(w.y),
        w: Math.round(w.w),
        h: Math.round(w.h),
        accent: accentColorHex(w.color),
        partId: w.partId,
      })),
    pngDataUrl,
  };
}

/**
 * Browser-only rasterizer: paints the exact /dev/fb1 Qt<T> widget surface onto an
 * offscreen HTMLCanvasElement and returns a compact PNG data URL (+ raw base64).
 */
export function renderFb1SnapshotDataUrl(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  appName: string,
  displayValue: string
): { dataUrl: string; base64: string } | null {
  if (typeof document === 'undefined') return null;
  try {
    const meta = getEsp32Profile(config.profile);
    const sw = meta.hasScreen ? meta.width : 240;
    const sh = meta.hasScreen ? meta.height : 240;
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const isMono = meta.bpp === 1;
    const isRound = meta.shape === 'round';

    ctx.fillStyle = isMono ? '#031117' : '#060c18';
    ctx.fillRect(0, 0, sw, sh);

    if (isRound) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(sw / 2, sh / 2, Math.min(sw, sh) / 2 - 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#1e3a5f';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.clip();
    }

    // Subtle status header band
    ctx.fillStyle = isMono ? '#082633' : '#0f172a';
    ctx.fillRect(0, 0, sw, 18);
    ctx.fillStyle = isMono ? '#a5f3fc' : '#38bdf8';
    ctx.font = 'bold 10px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText((appName || 'CQNL').slice(0, 20), isRound ? sw * 0.24 : 6, 9);

    for (const w of widgets) {
      const accent = isMono ? '#a5f3fc' : accentColorHex(w.color);
      const fill =
        w.qtClass === 'QPushButton'
          ? isMono
            ? '#0e3c4a'
            : '#1e293b'
          : w.qtClass === 'QLCDNumber'
            ? '#020617'
            : '#0d1526';

      ctx.fillStyle = fill;
      ctx.fillRect(w.x, w.y, Math.max(2, w.w), Math.max(2, w.h));
      ctx.strokeStyle = accent;
      ctx.lineWidth = w.qtClass === 'QPushButton' ? 1.5 : 1;
      ctx.strokeRect(w.x + 0.5, w.y + 0.5, Math.max(1, w.w - 1), Math.max(1, w.h - 1));

      if (w.qtClass === 'QProgressBar') {
        const num = Number(w.value);
        const pct = Number.isFinite(num) ? Math.max(0, Math.min(1, num / 100)) : 0.45;
        ctx.fillStyle = accent;
        ctx.fillRect(w.x + 2, w.y + 2, Math.max(2, (w.w - 4) * pct), Math.max(2, w.h - 4));
      } else if (w.qtClass === 'QDial') {
        const r = Math.max(6, Math.min(w.w, w.h) / 2 - 4);
        const cx = w.x + w.w / 2;
        const cy = w.y + w.h / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + r * 0.65, cy - r * 0.5);
        ctx.stroke();
      } else {
        const txt = (w.label || w.value || displayValue || w.qtClass).slice(0, 18);
        ctx.fillStyle = isMono ? '#cffafe' : '#f1f5f9';
        ctx.font = w.qtClass === 'QLCDNumber' ? 'bold 12px monospace' : '10px monospace';
        ctx.textAlign = w.qtClass === 'QPushButton' ? 'center' : 'left';
        const tx = w.qtClass === 'QPushButton' ? w.x + w.w / 2 : w.x + 5;
        ctx.fillText(txt, tx, w.y + w.h / 2);
        ctx.textAlign = 'left';
      }
    }

    if (isRound) {
      ctx.restore();
    }

    const dataUrl = canvas.toDataURL('image/png');
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    return base64 ? { dataUrl, base64 } : null;
  } catch {
    return null;
  }
}

/**
 * Publishes the current /dev/fb1 snapshot to the Studio HTTP server (`/api/devfb/frame`)
 * so `/api/devfb` serves it live with full keyboard & mouse handlers.
 */
export async function publishDevFbFrame(payload: DevFbHttpFramePayload): Promise<string | null> {
  try {
    const res = await fetch('/api/devfb/frame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string };
    return j.ok ? (j.url || '/api/devfb') : null;
  } catch {
    return null;
  }
}
