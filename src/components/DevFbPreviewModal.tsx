import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  Globe,
  Loader2,
  Monitor,
  RefreshCw,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import type { Fb0FrameData, LiveLogicSummary } from '../engine/esp32_ide';
import { requestMc5dAiStream } from '../engine/mc5d_ai_client';
import { loadOllamaConfig } from '../engine/ollama_config';
import {
  validateFramebufferSurface,
  type Fb1FrameData,
  type FbBindTarget,
} from '../engine/qt_fb1';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import {
  applyLlmVisualVerification,
  applyVisualWidgetFixes,
  buildDevFbHttpPayload,
  buildDeterministicVisualReport,
  publishDevFbFrame,
  renderFb1SnapshotDataUrl,
  type VisualVerificationResult,
} from '../engine/visual_fb_verifier';
import { Esp32Fb0Preview } from './Esp32Fb0Preview';
import { Q16QuadInspectorPanel } from './Q16QuadInspectorPanel';

export interface DevFbPreviewModalProps {
  config: Esp32BoardConfig;
  fb0Frame: Fb0FrameData;
  fb1Frame: Fb1FrameData;
  widgets: QtCanvasWidget[];
  bindTarget: FbBindTarget;
  onChangeBindTarget: (next: FbBindTarget) => void;
  summary: LiveLogicSummary;
  displayValue: string;
  onStepEpoch: () => void;
  onClose: () => void;
  onJumpToTab?: (tab: 'wysiwyg' | 'http' | 'logic') => void;
  onApplyWidgets?: (next: QtCanvasWidget[]) => void;
}

type ModalPreviewMode = 'side_by_side' | 'fb1' | 'fb0' | 'mix' | 'q16' | 'http';

export function DevFbPreviewModal({
  config,
  fb0Frame,
  fb1Frame,
  widgets,
  bindTarget,
  onChangeBindTarget,
  summary,
  displayValue,
  onStepEpoch,
  onClose,
  onJumpToTab,
  onApplyWidgets,
}: DevFbPreviewModalProps) {
  const [mode, setMode] = useState<ModalPreviewMode>('side_by_side');
  const [showHex, setShowHex] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [visualReport, setVisualReport] = useState<VisualVerificationResult | null>(null);
  const [verifyThinking, setVerifyThinking] = useState('');

  const meta = getEsp32Profile(config.profile);
  const report = useMemo(
    () => validateFramebufferSurface(config, widgets, fb1Frame),
    [config, widgets, fb1Frame]
  );

  const handleRunVisualVerify = async () => {
    if (verifying) return;
    setVerifying(true);
    setVerifyThinking('');
    try {
      const snap = renderFb1SnapshotDataUrl(config, widgets, summary.appName, displayValue);
      const payload = buildDevFbHttpPayload(
        config,
        widgets,
        fb1Frame,
        summary.appName,
        displayValue,
        snap?.dataUrl
      );
      const httpUrl = (await publishDevFbFrame(payload)) ?? '/api/devfb';
      const baseline = buildDeterministicVisualReport(config, widgets, fb1Frame, {
        pngDataUrl: snap?.dataUrl,
        httpUrl,
      });
      const ollamaCfg = loadOllamaConfig();
      const visualModel = ollamaCfg.visualModel?.trim() || undefined;
      try {
        const resp = await requestMc5dAiStream(
          'visual_verify',
          `Validate /dev/fb1 layout (${payload.width}x${payload.height} ${payload.shape}) exposed at ${httpUrl}. Flag clipping, overlaps, contrast, and touch target issues.`,
          {
            appName: summary.appName,
            chip: config.chip,
            profile: config.profile,
            widgets,
            fbHttpUrl: httpUrl,
            fbImageBase64: visualModel ? snap?.base64 : undefined,
            fbReportJson: JSON.stringify({
              verdict: baseline.verdict,
              score: baseline.score,
              issues: baseline.issues,
              widgets: payload.widgets,
            }).slice(0, 1500),
          },
          {
            modelOverride: visualModel,
            onEvent: (evt) => {
              if (evt.type === 'thinking') setVerifyThinking((p) => (p + evt.text).slice(-1600));
            },
          }
        );
        setVisualReport(
          applyLlmVisualVerification(
            resp.data,
            baseline,
            resp.model,
            Boolean(visualModel && snap?.base64)
          )
        );
      } catch {
        setVisualReport(baseline);
      }
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="/dev/fb* UI Validation Preview"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-1.5 backdrop-blur-xs sm:p-2"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[96vh] max-h-[96vh] w-[98vw] max-w-none flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0B0F17]">
        {/* Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex min-w-0 items-center gap-2.5">
            <Monitor className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  /dev/fb* Preview &amp; UI Validation
                </h2>
                <span
                  className={`font-mono text-[10.5px] font-semibold ${
                    report.errorCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : report.warningCount > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {report.errorCount > 0
                    ? `${report.errorCount} error(s)`
                    : report.warningCount > 0
                      ? `${report.warningCount} warning(s)`
                      : 'PASS'}
                </span>
              </div>
              <p className="truncate font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                {meta.short} · {report.screenWidth}×{report.screenHeight} · {report.bpp}bpp · {report.dmaMode} · {(report.fb1Bytes / 1024).toFixed(1)} KB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 font-mono text-[10.5px] dark:border-slate-700 dark:bg-[#0B0F17]">
              {(
                [
                  { id: 'side_by_side', label: 'Split' },
                  { id: 'fb1', label: 'fb1 UI' },
                  { id: 'fb0', label: 'fb0 Beat' },
                  { id: 'mix', label: 'Mix' },
                  { id: 'q16', label: 'Q16.16 Quad' },
                  { id: 'http', label: 'HTTP I/O' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'http') {
                      const snap = renderFb1SnapshotDataUrl(config, widgets, summary.appName, displayValue);
                      void publishDevFbFrame(
                        buildDevFbHttpPayload(config, widgets, fb1Frame, summary.appName, displayValue, snap?.dataUrl)
                      );
                    }
                    setMode(tab.id);
                    if (tab.id !== 'side_by_side' && tab.id !== 'http' && tab.id !== 'q16') {
                      onChangeBindTarget(tab.id);
                    }
                  }}
                  className={`whitespace-nowrap rounded px-2 py-1 font-semibold transition-colors ${
                    mode === tab.id
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleRunVisualVerify()}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2.5 py-1 font-mono text-[10.5px] font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {verifying ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
              <span>{verifying ? 'Verifying…' : 'Verify LLM'}</span>
            </button>

            <button
              type="button"
              onClick={onStepEpoch}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Tick fb0</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close framebuffer preview modal"
              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-3">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Live Framebuffer Surface(s) */}
            <div className="flex flex-col gap-3">
              {mode === 'side_by_side' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[10.5px] font-bold text-sky-700 dark:text-sky-300">
                      /dev/fb1 · Qt&lt;T&gt; App View ({widgets.length} widgets)
                    </span>
                    <Esp32Fb0Preview
                      config={config}
                      frame={fb0Frame}
                      fb1Frame={fb1Frame}
                      widgets={widgets}
                      bindTarget="fb1"
                      summary={summary}
                      displayValue={displayValue}
                      compact
                      onStepEpoch={onStepEpoch}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                      /dev/fb0 · Heartbeat Provenance (epoch #{fb1Frame.epoch} · row {fb0Frame.dmaRowStart})
                    </span>
                    <Esp32Fb0Preview
                      config={config}
                      frame={fb0Frame}
                      fb1Frame={fb1Frame}
                      widgets={widgets}
                      bindTarget="fb0"
                      summary={summary}
                      displayValue={displayValue}
                      compact
                      onStepEpoch={onStepEpoch}
                    />
                  </div>
                </div>
              ) : mode === 'q16' ? (
                <Q16QuadInspectorPanel
                  config={config}
                  fb0Frame={fb0Frame}
                  fb1Frame={fb1Frame}
                  summary={summary}
                  displayValue={displayValue}
                />
              ) : mode === 'http' ? (
                <div className="overflow-hidden rounded-lg border border-slate-700 bg-[#050a14]">
                  <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[10.5px] text-sky-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5" />
                      GET /api/devfb · Live Mouse &amp; Keyboard Wrapper
                    </span>
                    <a
                      href="/api/devfb"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-300 hover:underline"
                    >
                      Open standalone ↗
                    </a>
                  </div>
                  <iframe
                    title="/dev/fb HTTP Interactive Wrapper"
                    src="/api/devfb"
                    className="h-[74vh] min-h-[440px] w-full border-0 bg-[#050a14]"
                  />
                </div>
              ) : (
                <Esp32Fb0Preview
                  config={config}
                  frame={fb0Frame}
                  fb1Frame={fb1Frame}
                  widgets={widgets}
                  bindTarget={mode}
                  onChangeBindTarget={(next) => {
                    onChangeBindTarget(next);
                    setMode(next);
                  }}
                  summary={summary}
                  displayValue={displayValue}
                  onStepEpoch={onStepEpoch}
                />
              )}

              {/* Optional packet hex inspection (linear 32B + packed Q16.16 quad words) */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
                <button
                  type="button"
                  onClick={() => setShowHex((v) => !v)}
                  className="flex w-full items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                >
                  <span>Packet Hex Sample · CRC {fb1Frame.checksumHex}</span>
                  <span className="text-[10px] text-sky-600 dark:text-sky-400">
                    {showHex ? 'Hide' : 'Show'} 32B + Q16.16
                  </span>
                </button>
                {showHex && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <pre className="overflow-auto rounded bg-slate-950 p-2 text-[10px] leading-relaxed text-emerald-300">
                      {fb1Frame.packetHexRows.join('\n')}
                    </pre>
                    {fb1Frame.quadQ16 && (
                      <pre className="overflow-auto rounded bg-slate-950 p-2 text-[10px] leading-relaxed text-sky-300">
                        {fb1Frame.quadQ16.quadHexRows.join('\n')}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Validation Checks + Jump Actions */}
            <aside className="flex flex-col gap-2.5">
              {(visualReport || verifyThinking) && (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-50/60 p-3 dark:bg-emerald-500/10">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                      <Eye className="h-3.5 w-3.5" />
                      Visual Verifier {visualReport ? `· ${visualReport.verdict.toUpperCase()} (${visualReport.score}%)` : '…'}
                    </span>
                    {visualReport && visualReport.fixes.length > 0 && onApplyWidgets && (
                      <button
                        type="button"
                        onClick={() => onApplyWidgets(applyVisualWidgetFixes(widgets, visualReport.fixes, config))}
                        className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-emerald-500"
                      >
                        <Wrench className="h-3 w-3" />
                        Apply {visualReport.fixes.length} Fix
                      </button>
                    )}
                  </div>
                  {visualReport && (
                    <>
                      <p className="text-[11px] text-slate-800 dark:text-slate-200">
                        {visualReport.summary}
                      </p>
                      <div className="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        source={visualReport.source}
                        {visualReport.model ? ` (${visualReport.model})` : ''}
                      </div>
                    </>
                  )}
                  {verifyThinking && (
                    <pre className="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap rounded bg-slate-950 p-2 font-mono text-[10px] text-sky-200">
                      {verifyThinking}
                    </pre>
                  )}
                </div>
              )}

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
                <h3 className="mb-2 font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                  UI Validation Checks ({report.checks.length})
                </h3>
                <div className="flex flex-col gap-1.5">
                  {report.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="flex items-start gap-2 rounded border border-slate-200 bg-white p-2 text-[11px] dark:border-slate-800 dark:bg-[#0B0F17]"
                    >
                      {chk.severity === 'ok' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : chk.severity === 'warn' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      ) : (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {chk.title}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {chk.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {onJumpToTab && (
                <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
                  <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    QUICK JUMP
                  </span>
                  {(
                    [
                      { id: 'wysiwyg', label: 'Edit Qt<T> Layout' },
                      { id: 'http', label: 'Open HTTP /dev/fb1 Server' },
                      { id: 'logic', label: 'Open Lisp & ASM Logic' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onJumpToTab(item.id);
                        onClose();
                      }}
                      className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span>{item.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                  ))}
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
