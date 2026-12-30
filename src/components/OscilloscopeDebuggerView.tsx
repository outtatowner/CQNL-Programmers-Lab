import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  SCOPE_CHANNELS,
  type OscilloscopeTrace,
  type ScopeChannelId,
  type ScopeChannelDef,
} from '../engine/oscilloscope_5d';
import {
  PRIMARY_SCOPE_PANELS,
  type ScopeCrosswireMetric,
  type ScopeFamilyTabId,
} from '../engine/scope_crosswire';

export interface OscilloscopeDebuggerViewProps {
  trace: OscilloscopeTrace;
  variant?: 'panel' | 'landing';
  onJumpToTab?: (tab: ScopeChannelDef['jumpTab']) => void;
  crosswireMetrics?: ScopeCrosswireMetric[];
  onCrossJump?: (tab: ScopeFamilyTabId) => void;
  onBackToStudio?: () => void;
  onOpenFbModal?: () => void;
  onClose?: () => void;
  title?: string;
}

export function OscilloscopeDebuggerView({
  trace,
  variant = 'panel',
  onJumpToTab,
  crosswireMetrics,
  onCrossJump,
  onBackToStudio,
  onOpenFbModal,
  onClose,
  title = '5D → 4D → 3D → 2D → 1D → () || HWA Oscilloscope',
}: OscilloscopeDebuggerViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [muted, setMuted] = useState<Record<ScopeChannelId, boolean>>({
    '5d': false,
    '4d': false,
    '3d': false,
    '2d': false,
    '1d': false,
    hwa: false,
  });

  // Clamp cursor when trace length changes
  useEffect(() => {
    setCursor((prev) => Math.min(prev, Math.max(0, trace.sampleCount - 1)));
  }, [trace.sampleCount]);

  // Playback timer
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setCursor((prev) => (prev + 1) % Math.max(1, trace.sampleCount));
    }, 140);
    return () => window.clearInterval(id);
  }, [playing, trace.sampleCount]);

  const activeEvent = useMemo(
    () => trace.events[Math.min(cursor, trace.events.length - 1)] ?? trace.events[0],
    [trace.events, cursor]
  );

  // Paint crisp vector oscilloscope traces with graticule & trigger crosshair
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(200, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep instrument phosphor background
    ctx.fillStyle = '#060A12';
    ctx.fillRect(0, 0, w, h);

    const padL = 72;
    const padR = 14;
    const padT = 18;
    const padB = 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const laneH = plotH / SCOPE_CHANNELS.length;

    // Epoch vertical bands (CQNL / EBBE / 4dOS / EPOC)
    const epochNames = ['t=0 CQNL', 't=1 EBBE', 't=2 4dOS', 't=3 EPOC'];
    for (let e = 0; e < 4; e += 1) {
      const ex = padL + (e / 4) * plotW;
      const ew = plotW / 4;
      ctx.fillStyle = e % 2 === 0 ? 'rgba(15, 23, 42, 0.42)' : 'rgba(30, 41, 59, 0.24)';
      ctx.fillRect(ex, padT, ew, plotH);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ex, padT);
      ctx.lineTo(ex, padT + plotH);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = 'top';
      ctx.fillText(epochNames[e], ex + 5, 4);
    }

    // Horizontal graticule lines & channel labels
    SCOPE_CHANNELS.forEach((ch, idx) => {
      const topY = padT + idx * laneH;
      const midY = topY + laneH / 2;
      const isMuted = muted[ch.id];

      // Lane divider
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, topY + laneH);
      ctx.lineTo(w - padR, topY + laneH);
      ctx.stroke();

      // Zero baseline dashed
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.beginPath();
      ctx.moveTo(padL, midY);
      ctx.lineTo(w - padR, midY);
      ctx.stroke();
      ctx.restore();

      // Channel label on left rail
      ctx.fillStyle = isMuted ? '#475569' : ch.colorHex;
      ctx.font = '800 10.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillText(ch.code, padL - 10, midY);
      ctx.textAlign = 'left';

      if (isMuted) return;

      const values = trace.channels[ch.id];
      const rebuilt = trace.rebuiltChannels[ch.id];
      const amp = laneH * 0.36;

      // Subtle glow band
      ctx.save();
      ctx.strokeStyle = ch.colorHex;
      ctx.lineWidth = 1.9;
      ctx.shadowColor = ch.colorHex;
      ctx.shadowBlur = 5;
      ctx.beginPath();
      values.forEach((v, i) => {
        const px = padL + (i / Math.max(1, trace.sampleCount - 1)) * plotW;
        const py = midY - v * amp;
        if (i === 0) ctx.moveTo(px, py);
        else if (ch.id === '1d' || ch.id === '4d') {
          const prevX = padL + ((i - 1) / Math.max(1, trace.sampleCount - 1)) * plotW;
          ctx.lineTo(px, midY - values[i - 1] * amp);
          ctx.lineTo(px, py);
          void prevX;
        } else {
          ctx.lineTo(px, py);
        }
      });
      ctx.stroke();
      ctx.restore();

      // Optional rebuilt self-check overlay
      if (showDiff) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        rebuilt.forEach((v, i) => {
          const px = padL + (i / Math.max(1, trace.sampleCount - 1)) * plotW;
          const py = midY - v * amp;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Active sample dot
      const cx = padL + (cursor / Math.max(1, trace.sampleCount - 1)) * plotW;
      const cv = values[cursor] ?? 0;
      const cy = midY - cv * amp;
      ctx.fillStyle = '#060A12';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ch.colorHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fill();
    });

    // Cursor vertical hairline
    const curX = padL + (cursor / Math.max(1, trace.sampleCount - 1)) * plotW;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + plotH);
    ctx.stroke();

    // Bottom X-axis markers (suppress edge markers when cursor label sits near them)
    ctx.fillStyle = '#64748B';
    ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'top';
    const curLabelX = Math.max(padL + 46, Math.min(w - padR - 46, curX));
    if (curLabelX > padL + 100) {
      ctx.fillText('sample 0', padL, padT + plotH + 5);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(`cursor #${cursor}/${trace.sampleCount - 1}`, curLabelX, padT + plotH + 5);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    if (curLabelX < w - padR - 115) {
      ctx.fillText(`sample ${trace.sampleCount - 1} · ()`, w - padR, padT + plotH + 5);
    }
    ctx.textAlign = 'left';
  }, [trace, cursor, muted, showDiff]);

  const handleCanvasScrub = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 72;
    const padR = 14;
    const ratio = (e.clientX - rect.left - padL) / Math.max(1, rect.width - padL - padR);
    const next = Math.max(0, Math.min(trace.sampleCount - 1, Math.round(ratio * (trace.sampleCount - 1))));
    setCursor(next);
  };

  const toggleChannel = (id: ScopeChannelId) => {
    setMuted((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isLanding = variant === 'landing';

  return (
    <section
      aria-label="5D to HWA oscilloscope narrative debugger"
      className={`flex min-w-0 flex-col overflow-hidden rounded-lg border ${
        isLanding
          ? 'border-white/15 bg-[#070B14]/95 text-slate-100 shadow-2xl backdrop-blur-md'
          : 'border-slate-200/80 bg-white/82 text-slate-900 shadow-xs backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D121C]/82 dark:text-slate-100'
      }`}
    >
      {/* Top instrument toolbar */}
      <header
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 ${
          isLanding
            ? 'border-white/10 bg-slate-950/80'
            : 'border-slate-200/80 bg-white/70 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D121C]/75'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Activity className={`h-4 w-4 shrink-0 ${isLanding ? 'text-teal-300' : 'text-teal-600 dark:text-teal-400'}`} />
          <div className="min-w-0">
            <h2 className="truncate font-mono text-xs font-bold">{title}</h2>
            <p className={`truncate font-mono text-[10px] tabular-nums ${isLanding ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
              {trace.summaryLine} · {trace.fixedPointClosed ? 'FIXED-POINT CLOSED' : 'DRIFT DETECTED'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setCursor((c) => Math.max(0, c - 1))}
            aria-label="Previous scope sample"
            className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-1 font-mono text-[10.5px] ${
              isLanding
                ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200'
            }`}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2.5 py-1 font-mono text-[10.5px] font-semibold ${
              playing
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : isLanding
                  ? 'bg-teal-400 text-slate-950 hover:bg-teal-300'
                  : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-teal-400 dark:text-slate-950'
            }`}
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{playing ? 'Pause' : 'Run Sweep'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCursor((c) => Math.min(trace.sampleCount - 1, c + 1))}
            aria-label="Next scope sample"
            className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-1 font-mono text-[10.5px] ${
              isLanding
                ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200'
            }`}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setCursor(0);
            }}
            aria-label="Reset scope cursor"
            className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-1 font-mono text-[10.5px] ${
              isLanding
                ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200'
            }`}
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setShowDiff((d) => !d)}
            className={`whitespace-nowrap rounded border px-2 py-1 font-mono text-[10px] font-semibold ${
              showDiff
                ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                : isLanding
                  ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300'
            }`}
          >
            Self-Diff
          </button>
          {!isLanding && onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-300/80 bg-sky-50/90 px-2 py-1 font-mono text-[10px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              <Sparkles className="h-3 w-3" />
              <span>Studio 5D</span>
            </button>
          )}
          {!isLanding && onOpenFbModal && (
            <button
              type="button"
              onClick={onOpenFbModal}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-300/80 bg-sky-50/90 px-2 py-1 font-mono text-[10px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              <Monitor className="h-3 w-3" />
              <span>/dev/fb*</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close oscilloscope"
              className={`rounded border p-1 ${
                isLanding
                  ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                  : 'border-slate-200/90 bg-white/90 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#080B12] dark:text-slate-300'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Channel mute/solo selector strip */}
      <div
        className={`flex flex-wrap items-center gap-1.5 border-b px-3 py-1.5 font-mono text-[10px] ${
          isLanding
            ? 'border-white/10 bg-slate-950/60'
            : 'border-slate-200/80 bg-slate-50/60 backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#080B12]/65'
        }`}
      >
        {SCOPE_CHANNELS.map((ch) => {
          const isMuted = muted[ch.id];
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => toggleChannel(ch.id)}
              title={`${ch.label} — ${ch.shortDesc} (click to toggle)`}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-0.5 transition-opacity ${
                isMuted
                  ? 'opacity-40 line-through'
                  : 'opacity-100'
              } ${
                isLanding
                  ? 'border-white/15 bg-white/5 text-slate-200'
                  : 'border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ch.colorHex }} />
              <span className="font-bold">{ch.code}</span>
              {ch.id !== 'hwa' && (
                <span className="hidden sm:inline opacity-75">{ch.label.replace(/^[^ ]+ /, '')}</span>
              )}
            </button>
          );
        })}
        <span className="ml-auto hidden text-slate-400 md:inline">Click or drag waveform to scrub narrative</span>
      </div>

      {/* Oscilloscope CRT Canvas */}
      <div className="relative w-full bg-[#060A12]">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasScrub}
          onMouseMove={(e) => {
            if (e.buttons === 1) handleCanvasScrub(e);
          }}
          className={`block w-full cursor-crosshair select-none ${isLanding ? 'h-[230px]' : 'h-[310px]'}`}
        />
      </div>

      {/* Synchronized Scrub Slider */}
      <div
        className={`flex items-center gap-2 border-t px-3 py-1.5 font-mono text-[10px] ${
          isLanding
            ? 'border-white/10 bg-slate-950/70 text-slate-300'
            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#0F141F] dark:text-slate-400'
        }`}
      >
        <span>t={activeEvent?.epochT ?? 0} {activeEvent?.epochName ?? 'CQNL'}</span>
        <input
          type="range"
          min={0}
          max={Math.max(0, trace.sampleCount - 1)}
          value={cursor}
          onChange={(e) => {
            setPlaying(false);
            setCursor(Number(e.target.value));
          }}
          aria-label="Oscilloscope time cursor"
          className="h-1.5 flex-1 cursor-pointer accent-teal-400"
        />
        <span className="tabular-nums">{activeEvent?.valueDelta}</span>
      </div>

      {/* Visual Narrative Debugger Strip */}
      {activeEvent && (
        <div
          className={`flex flex-col gap-2 border-t p-3 ${
            isLanding
              ? 'border-white/10 bg-[#050811]'
              : 'border-slate-200/80 bg-white/70 backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#0D121C]/75'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-mono text-xs font-bold">
                <span className="text-teal-400">#{activeEvent.sample}</span>
                <span>{activeEvent.title}</span>
              </div>
              <p className={`mt-0.5 text-xs ${isLanding ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'}`}>
                {activeEvent.summary}
              </p>
            </div>
            <div className="flex flex-col items-end gap-0.5 font-mono text-[10px]">
              <span className={isLanding ? 'text-sky-300' : 'text-sky-700 dark:text-sky-300'}>
                {activeEvent.lispSnippet}
              </span>
              <span className={isLanding ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-300'}>
                {activeEvent.asmSnippet}
              </span>
            </div>
          </div>

          {/* 6-Stage Causal Pipeline Narrative Cards */}
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-6">
            {activeEvent.stages.map((st) => {
              const ch = SCOPE_CHANNELS.find((c) => c.id === st.channel)!;
              const isDominant = activeEvent.dominantChannel === st.channel;
              return (
                <div
                  key={st.channel}
                  className={`flex min-w-0 flex-col justify-between gap-1 rounded border p-2 font-mono text-[10px] ${
                    isLanding
                      ? isDominant
                        ? 'border-teal-400/60 bg-slate-900'
                        : 'border-white/10 bg-slate-950/80'
                      : isDominant
                        ? 'border-teal-500 bg-teal-50/50 dark:border-teal-400/60 dark:bg-teal-950/25'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0F141F]'
                  }`}
                >
                  <div className="flex min-w-0 items-center justify-between gap-1.5">
                    <span className="shrink-0 font-bold" style={{ color: ch.colorHex }}>
                      {ch.code}
                    </span>
                    <span className="truncate tabular-nums text-slate-400">{st.metric}</span>
                  </div>
                  <div className="truncate font-semibold">{st.headline}</div>
                  <div className={`truncate text-[9.5px] ${isLanding ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
                    {st.codeLine}
                  </div>
                  {onJumpToTab && (
                    <button
                      type="button"
                      onClick={() => onJumpToTab(ch.jumpTab)}
                      className={`mt-0.5 inline-flex items-center gap-0.5 self-start text-[9.5px] font-semibold hover:underline ${
                        isLanding ? 'text-sky-300' : 'text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      <span>Open {ch.jumpTab}</span>
                      <ArrowUpRight className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bidirectional Studio 5D + 10-panel Cross-Wire Footer */}
      {!isLanding && crosswireMetrics && onCrossJump && (
        <footer className="flex flex-wrap items-center gap-1 border-t border-slate-200/80 bg-slate-50/65 px-2.5 py-1.5 font-mono text-[10px] backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#080B12]/70">
          <span className="mr-1 shrink-0 text-[9.5px] font-bold tracking-wide text-slate-400 uppercase">
            Cross-Wire
          </span>
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-400/50 bg-sky-500/15 px-1.5 py-0.5 font-bold text-sky-800 hover:bg-sky-500/25 dark:border-sky-400/40 dark:text-sky-200"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              <span>Studio 5D</span>
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {PRIMARY_SCOPE_PANELS.map((p) => {
              const m = crosswireMetrics.find((item) => item.id === p.id);
              const active = p.id === 'oscilloscope';
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onCrossJump(p.id)}
                  title={`${p.fullTitle} — ${m?.statusLine ?? p.roleHint}`}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 transition-colors ${
                    active
                      ? 'border-teal-500 bg-teal-500/15 font-bold text-teal-900 dark:border-teal-400 dark:text-teal-200'
                      : 'border-slate-300 bg-white font-semibold text-slate-800 hover:border-teal-400 hover:text-teal-700 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100 dark:hover:border-teal-400'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: p.accentHex }} />
                  <span>{p.shortLabel}</span>
                  {m && (
                    <span
                      className={`text-[9px] tabular-nums ${
                        active
                          ? 'opacity-90'
                          : m.ok
                            ? 'text-slate-400 dark:text-slate-500'
                            : 'font-bold text-rose-500'
                      }`}
                    >
                      {m.badge}
                    </span>
                  )}
                  {!active && <ArrowUpRight className="h-2.5 w-2.5 opacity-60" />}
                </button>
              );
            })}
          </div>
        </footer>
      )}
    </section>
  );
}
