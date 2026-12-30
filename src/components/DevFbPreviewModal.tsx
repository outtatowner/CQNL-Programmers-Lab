import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Monitor,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import type { Fb0FrameData, LiveLogicSummary } from '../engine/esp32_ide';
import {
  validateFramebufferSurface,
  type Fb1FrameData,
  type FbBindTarget,
} from '../engine/qt_fb1';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import { Esp32Fb0Preview } from './Esp32Fb0Preview';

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
}

type ModalPreviewMode = 'side_by_side' | 'fb1' | 'fb0' | 'mix';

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
}: DevFbPreviewModalProps) {
  const [mode, setMode] = useState<ModalPreviewMode>('side_by_side');
  const [showHex, setShowHex] = useState(false);

  const meta = getEsp32Profile(config.profile);
  const report = useMemo(
    () => validateFramebufferSurface(config, widgets, fb1Frame),
    [config, widgets, fb1Frame]
  );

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0B0F17]">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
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
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    if (tab.id !== 'side_by_side') onChangeBindTarget(tab.id);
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
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_310px]">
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

              {/* Optional packet hex inspection */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono dark:border-slate-800 dark:bg-[#0F141F]">
                <button
                  type="button"
                  onClick={() => setShowHex((v) => !v)}
                  className="flex w-full items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                >
                  <span>Packet Hex Sample · CRC {fb1Frame.checksumHex}</span>
                  <span className="text-[10px] text-sky-600 dark:text-sky-400">
                    {showHex ? 'Hide' : 'Show'} 32B sample
                  </span>
                </button>
                {showHex && (
                  <pre className="mt-2 overflow-auto rounded bg-slate-950 p-2 text-[10.5px] leading-relaxed text-emerald-300">
                    {fb1Frame.packetHexRows.join('\n')}
                  </pre>
                )}
              </div>
            </div>

            {/* Right: Validation Checks + Jump Actions */}
            <aside className="flex flex-col gap-2.5">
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
