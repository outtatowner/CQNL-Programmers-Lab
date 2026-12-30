import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowUpRight,
  Compass,
  Cpu,
  Database,
  GitBranch,
  Globe2,
  Grid3X3,
  Layers,
  LayoutTemplate,
  Monitor,
  Sparkles,
  Workflow,
  Code2,
} from 'lucide-react';
import { SCOPE_CHANNELS, type OscilloscopeTrace } from '../engine/oscilloscope_5d';
import {
  PRIMARY_SCOPE_PANELS,
  getPrimaryTabForChannel,
  getScopePanelSpec,
  type ScopeCrosswireMetric,
  type ScopeFamilyTabId,
} from '../engine/scope_crosswire';

export interface ScopePanelFrameProps {
  panelId: Exclude<ScopeFamilyTabId, 'oscilloscope'>;
  trace: OscilloscopeTrace;
  metrics: ScopeCrosswireMetric[];
  onJumpToTab: (tab: ScopeFamilyTabId) => void;
  onBackToStudio?: () => void;
  studioStatsLabel?: string;
  onOpenFbModal?: () => void;
  headerRight?: ReactNode;
  children: ReactNode;
}

const PANEL_ICONS: Record<ScopeFamilyTabId, typeof Activity> = {
  oscilloscope: Activity,
  epoc: Globe2,
  uml: GitBranch,
  quadbit5d: Grid3X3,
  narrative: Compass,
  hwa: Sparkles,
  wysiwyg: LayoutTemplate,
  logic: Code2,
  datastore: Database,
  handlers: Workflow,
};

/**
 * Shared oscilloscope instrument shell giving EPOC, UML->Scheme, 5D->1D, 3D+t,
 * HWA Edit, Qt<T>., Code, 6NF, and FSM the unified Scope 5D->() visual design
 * and live cross-wired 6-channel telemetry strip.
 */
export function ScopePanelFrame({
  panelId,
  trace,
  metrics,
  onJumpToTab,
  onBackToStudio,
  studioStatsLabel,
  onOpenFbModal,
  headerRight,
  children,
}: ScopePanelFrameProps) {
  const spec = getScopePanelSpec(panelId);
  const PanelIcon = PANEL_ICONS[panelId];
  const [showMiniScope, setShowMiniScope] = useState(false);
  const [muted, setMuted] = useState<Record<string, boolean>>({});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeMetric = metrics.find((m) => m.id === panelId);

  // Paint compact live 6-channel phosphor strip when toggled open
  useEffect(() => {
    if (!showMiniScope) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(88, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#060A12';
    ctx.fillRect(0, 0, w, h);

    const padL = 68;
    const padR = 10;
    const padT = 6;
    const padB = 6;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const laneH = plotH / SCOPE_CHANNELS.length;

    // 4 epoch vertical bands
    for (let e = 0; e < 4; e += 1) {
      const ex = padL + (e / 4) * plotW;
      ctx.fillStyle = e % 2 === 0 ? 'rgba(15, 23, 42, 0.4)' : 'rgba(30, 41, 59, 0.2)';
      ctx.fillRect(ex, padT, plotW / 4, plotH);
    }

    SCOPE_CHANNELS.forEach((ch, idx) => {
      const topY = padT + idx * laneH;
      const midY = topY + laneH / 2;
      const isFocused = ch.id === spec.channelId;
      const isMuted = Boolean(muted[ch.id]);

      if (isFocused) {
        ctx.fillStyle = 'rgba(45, 212, 191, 0.08)';
        ctx.fillRect(padL, topY, plotW, laneH);
      }

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, topY + laneH);
      ctx.lineTo(w - padR, topY + laneH);
      ctx.stroke();

      ctx.fillStyle = isMuted ? '#475569' : ch.colorHex;
      ctx.font = `${isFocused ? '800' : '700'} 9px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillText(ch.code, padL - 8, midY);
      ctx.textAlign = 'left';

      if (isMuted) return;

      const values = trace.channels[ch.id];
      const amp = laneH * 0.36;
      ctx.save();
      ctx.strokeStyle = ch.colorHex;
      ctx.lineWidth = isFocused ? 1.8 : 1.25;
      ctx.beginPath();
      values.forEach((v, i) => {
        const px = padL + (i / Math.max(1, trace.sampleCount - 1)) * plotW;
        const py = midY - v * amp;
        if (i === 0) ctx.moveTo(px, py);
        else if (ch.id === '1d' || ch.id === '4d') {
          ctx.lineTo(px, midY - values[i - 1] * amp);
          ctx.lineTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      });
      ctx.stroke();
      ctx.restore();
    });
  }, [showMiniScope, trace, spec.channelId, muted]);

  return (
    <section
      aria-label={spec.fullTitle}
      className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200/80 bg-white/82 text-slate-900 shadow-xs backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D121C]/82 dark:text-slate-100"
    >
      {/* Unified Studio 5D Frosted Instrument Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/70 px-3 py-1.5 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D121C]/75">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-200/80 bg-white/90 dark:border-slate-700/80 dark:bg-[#080B12]"
            style={{ color: spec.accentHex }}
          >
            <PanelIcon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="truncate font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                {spec.fullTitle}
              </h1>
              <span
                className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold"
                style={{
                  color: spec.accentHex,
                  backgroundColor: `${spec.accentHex}1F`,
                }}
              >
                CH · {spec.channelId.toUpperCase()}
              </span>
              {activeMetric && (
                <span
                  className={`font-mono text-[10px] font-semibold tabular-nums ${
                    activeMetric.ok
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {activeMetric.badge}
                </span>
              )}
            </div>
            <p className="truncate font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              {spec.roleHint}
              {studioStatsLabel ? ` · ${studioStatsLabel}` : ''} · {trace.summaryLine} ·{' '}
              {trace.fixedPointClosed ? 'FIXED-POINT CLOSED' : 'DRIFT DETECTED'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {headerRight}
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-300/80 bg-sky-50/90 px-2 py-1 font-mono text-[10px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              <Sparkles className="h-3 w-3" />
              <span>Studio 5D</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowMiniScope((v) => !v)}
            aria-expanded={showMiniScope}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
              showMiniScope
                ? 'border-teal-500/60 bg-teal-500/15 text-teal-800 dark:border-teal-400/60 dark:text-teal-200'
                : 'border-slate-200/90 bg-white/90 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#080B12] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Activity className="h-3 w-3" />
            <span>Mini Scope</span>
          </button>
          {onOpenFbModal && (
            <button
              type="button"
              onClick={onOpenFbModal}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-300/80 bg-sky-50/90 px-2 py-1 font-mono text-[10px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              <Monitor className="h-3 w-3" />
              <span>/dev/fb*</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onJumpToTab('oscilloscope')}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-sky-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Layers className="h-3 w-3" />
            <span>Full Scope</span>
          </button>
        </div>
      </header>

      {/* 6-Channel Coupled Signal Strip (Studio 5D frosted band) */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200/80 bg-slate-50/60 px-3 py-1 font-mono text-[10px] backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#080B12]/65">
        {SCOPE_CHANNELS.map((ch) => {
          const isFocused = ch.id === spec.channelId;
          const isMuted = Boolean(muted[ch.id]);
          const jumpTarget = getPrimaryTabForChannel(ch.id);
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                if (showMiniScope) {
                  setMuted((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }));
                } else {
                  onJumpToTab(jumpTarget);
                }
              }}
              title={
                showMiniScope
                  ? `${ch.label} — click to mute/unmute lane`
                  : `${ch.label} — jump to ${jumpTarget}`
              }
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 transition-colors ${
                isMuted ? 'opacity-40 line-through' : 'opacity-100'
              } ${
                isFocused
                  ? 'border-teal-500/60 bg-white font-bold text-slate-950 shadow-2xs dark:border-teal-400/60 dark:bg-[#0F141F] dark:text-white'
                  : 'border-slate-300/80 bg-white/80 text-slate-700 hover:bg-white dark:border-slate-700/80 dark:bg-[#0F141F]/80 dark:text-slate-300'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ch.colorHex }} />
              <span>{ch.code}</span>
            </button>
          );
        })}

        <span className="ml-auto hidden items-center gap-1 text-[9.5px] text-slate-500 lg:inline-flex dark:text-slate-400">
          <Cpu className="h-3 w-3 text-teal-500" />
          <span>
            {showMiniScope
              ? 'Click channel to toggle lane · Live synced'
              : 'Coupled to Scope 5D→() · Click channel to cross-jump'}
          </span>
        </span>
      </div>

      {/* Collapsible Live Phosphor Mini-Oscilloscope Strip */}
      {showMiniScope && (
        <div className="border-b border-slate-800 bg-[#060A12]">
          <canvas
            ref={canvasRef}
            data-testid={`mini-scope-${panelId}`}
            onClick={() => onJumpToTab('oscilloscope')}
            title="Click to open full 5D→() oscilloscope"
            className="block h-[96px] w-full cursor-pointer"
          />
        </div>
      )}

      {/* Main Panel Body */}
      <div className="min-w-0 p-2 sm:p-2.5">{children}</div>

      {/* Studio 5D Cross-Wire Pipeline Footer connecting Studio 5D + all 10 Scope-family panels */}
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
            const m = metrics.find((item) => item.id === p.id);
            const active = p.id === panelId;
            const coupled = spec.coupledIds.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onJumpToTab(p.id)}
                title={`${p.fullTitle} — ${m?.statusLine ?? p.roleHint}`}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 transition-colors ${
                  active
                    ? 'border-teal-500 bg-teal-500/15 font-bold text-teal-900 dark:border-teal-400 dark:text-teal-200'
                    : coupled
                      ? 'border-slate-300 bg-white font-semibold text-slate-800 hover:border-teal-400 hover:text-teal-700 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100 dark:hover:border-teal-400'
                      : 'border-slate-200/80 bg-transparent text-slate-500 hover:border-slate-400 hover:text-slate-800 dark:border-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: p.accentHex }}
                />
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
                {coupled && !active && <ArrowUpRight className="h-2.5 w-2.5 opacity-60" />}
              </button>
            );
          })}
        </div>
      </footer>
    </section>
  );
}
