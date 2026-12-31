import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Globe, Pause, Play, RefreshCw, Wifi } from 'lucide-react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import {
  buildFb0PacketHex,
  buildHttpFb0ServerHeader,
  type Fb0FrameData,
  type LiveLogicSummary,
} from '../engine/esp32_ide';
import type { FbBindTarget, Fb1FrameData } from '../engine/qt_fb1';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import {
  buildDevFbHttpPayload,
  publishDevFbFrame,
  renderFb1SnapshotDataUrl,
} from '../engine/visual_fb_verifier';
import { CodeHighlight } from './CodeHighlight';
import { Esp32Fb0Preview } from './Esp32Fb0Preview';

interface Esp32HttpFb0PanelProps {
  config: Esp32BoardConfig;
  frame: Fb0FrameData;
  fb1Frame: Fb1FrameData;
  widgets: QtCanvasWidget[];
  bindTarget: FbBindTarget;
  onChangeBindTarget: (next: FbBindTarget) => void;
  summary: LiveLogicSummary;
  displayValue: string;
  onStepEpoch: () => void;
}

type HttpEndpoint = '/' | '/fb1.bin' | '/fb0.bin' | '/fb1.json' | '/fb0.json' | '/input' | '/status';

export function Esp32HttpFb0Panel({
  config,
  frame,
  fb1Frame,
  widgets,
  bindTarget,
  onChangeBindTarget,
  summary,
  displayValue,
  onStepEpoch,
}: Esp32HttpFb0PanelProps) {
  const meta = getEsp32Profile(config.profile);
  const [wifiMode, setWifiMode] = useState<'ap' | 'sta'>('ap');
  const [endpoint, setEndpoint] = useState<HttpEndpoint>('/');
  const [polling, setPolling] = useState(false);
  const [copiedHeader, setCopiedHeader] = useState(false);

  useEffect(() => {
    if (!polling) return;
    const id = window.setInterval(() => {
      onStepEpoch();
    }, 550);
    return () => window.clearInterval(id);
  }, [polling, onStepEpoch]);

  const serverHeader = useMemo(
    () => buildHttpFb0ServerHeader(config, summary, wifiMode),
    [config, summary, wifiMode]
  );

  const fb0PacketRows = useMemo(() => buildFb0PacketHex(frame), [frame]);

  const fb0Json = useMemo(
    () =>
      JSON.stringify(
        {
          surface: '/dev/fb0',
          role: 'heartbeat_provenance',
          bind: bindTarget,
          app: summary.appName,
          driver: meta.driver,
          w: meta.hasScreen ? meta.width : 240,
          h: meta.hasScreen ? meta.height : 240,
          bpp: meta.bpp,
          fb_bytes: frame.bufferBytes,
          ops: summary.asmLines.length,
          cycles: summary.cycles,
          heap_cells: summary.heapCells,
          crc: frame.checksumHex,
          vm_out: summary.output.join(' | ') || displayValue,
        },
        null,
        2
      ),
    [summary, meta, frame, bindTarget, displayValue]
  );

  const fb1Json = useMemo(
    () =>
      JSON.stringify(
        {
          surface: '/dev/fb1',
          role: 'qt_app_view',
          bind: bindTarget,
          app: summary.appName,
          driver: meta.driver,
          w: fb1Frame.width,
          h: fb1Frame.height,
          bpp: fb1Frame.bpp,
          fb_bytes: fb1Frame.bufferBytes,
          widgets: fb1Frame.widgetCount,
          crc: fb1Frame.checksumHex,
          vm_out: summary.output.join(' | ') || displayValue,
        },
        null,
        2
      ),
    [summary, meta.driver, fb1Frame, bindTarget, displayValue]
  );

  const hostIp = wifiMode === 'ap' ? '192.168.4.1' : 'esp32s3.local';

  const handleCopyHeader = async () => {
    try {
      await navigator.clipboard.writeText(serverHeader);
      setCopiedHeader(true);
      window.setTimeout(() => setCopiedHeader(false), 1400);
    } catch {
      // Clipboard blocked in iframe
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Simulated ESP32-S3 HTTP Browser Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Globe className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>HTTP /fb0 + /fb1 Server</span>
          </div>

          <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setWifiMode('ap')}
              className={`rounded px-2 py-1 font-mono text-[11px] font-medium ${
                wifiMode === 'ap'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              AP 192.168.4.1
            </button>
            <button
              type="button"
              onClick={() => setWifiMode('sta')}
              className={`rounded px-2 py-1 font-mono text-[11px] font-medium ${
                wifiMode === 'sta'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              STA mDNS
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
            <Wifi className="h-3.5 w-3.5" />
            <span>{wifiMode === 'ap' ? 'CQNL-ESP32S3' : 'LAN Ready'}</span>
          </span>
          <button
            type="button"
            onClick={() => setPolling((p) => !p)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              polling
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : 'bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400'
            }`}
          >
            {polling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
            <span>{polling ? 'Pause Stream' : 'Start Live Stream'}</span>
          </button>
        </div>
      </div>

      {/* Browser Preview + Binary/JSON Endpoint Inspector */}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_390px]">
        <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="flex min-w-0 items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <span className="truncate">
                http://{hostIp}{endpoint}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(['/', '/fb1.bin', '/fb0.bin', '/fb1.json', '/fb0.json', '/input', '/status'] as const).map((ep) => (
                <button
                  key={ep}
                  type="button"
                  onClick={() => {
                    setEndpoint(ep);
                    if (ep === '/input') {
                      const snap = renderFb1SnapshotDataUrl(config, widgets, summary.appName, displayValue);
                      void publishDevFbFrame(
                        buildDevFbHttpPayload(config, widgets, fb1Frame, summary.appName, displayValue, snap?.dataUrl)
                      );
                    }
                  }}
                  className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                    endpoint === ep
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {ep}
                </button>
              ))}
              <button
                type="button"
                onClick={onStepEpoch}
                aria-label="Refresh HTTP framebuffer frame"
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="p-3">
            {endpoint === '/' && (
              <Esp32Fb0Preview
                config={config}
                frame={frame}
                fb1Frame={fb1Frame}
                widgets={widgets}
                bindTarget={bindTarget}
                onChangeBindTarget={onChangeBindTarget}
                summary={summary}
                displayValue={displayValue}
                onStepEpoch={onStepEpoch}
              />
            )}

            {endpoint === '/fb1.bin' && (
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs">
                <div className="mb-2 text-sky-400">
                  HTTP/1.1 200 OK · /dev/fb1 Qt&lt;T&gt; UI · {fb1Frame.bufferBytes} bytes ({fb1Frame.widgetCount} widgets)
                </div>
                <div className="space-y-1 text-emerald-300">
                  {fb1Frame.packetHexRows.map((row) => (
                    <div key={row}>{row}</div>
                  ))}
                </div>
                <div className="mt-3 text-[11px] text-slate-400">
                  Showing first 32 bytes of /dev/fb1 ({meta.bpp === 1 ? '1bpp SSD1306 OLED' : 'RGB565'}).
                </div>
              </div>
            )}

            {endpoint === '/fb0.bin' && (
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs">
                <div className="mb-2 text-sky-400">
                  HTTP/1.1 200 OK · /dev/fb0 Heartbeat Provenance · {frame.bufferBytes} bytes
                </div>
                <div className="space-y-1 text-emerald-300">
                  {fb0PacketRows.map((row) => (
                    <div key={row}>{row}</div>
                  ))}
                </div>
                <div className="mt-3 text-[11px] text-slate-400">
                  Showing first 32 bytes of /dev/fb0 provenance carrier ({meta.bpp === 1 ? '1bpp SSD1306' : 'RGB565'}).
                </div>
              </div>
            )}

            {endpoint === '/fb1.json' && (
              <CodeHighlight code={fb1Json} lang="json" className="rounded-lg border border-slate-800 p-4" />
            )}

            {endpoint === '/fb0.json' && (
              <CodeHighlight code={fb0Json} lang="json" className="rounded-lg border border-slate-800 p-4" />
            )}

            {endpoint === '/input' && (
              <div className="overflow-hidden rounded-lg border border-slate-700 bg-[#050a14]">
                <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[11px] text-emerald-300">
                  <span>Live Host /api/devfb · Keyboard &amp; Mouse → POST /api/devfb/input</span>
                  <a href="/api/devfb" target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">
                    Open standalone ↗
                  </a>
                </div>
                <iframe
                  title="Live HTTP /dev/fb interactive surface"
                  src="/api/devfb"
                  className="h-[380px] w-full border-0 bg-[#050a14]"
                />
              </div>
            )}

            {endpoint === '/status' && (
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-emerald-300">
                <div>HTTP/1.1 200 OK · Content-Type: text/plain</div>
                <div className="mt-2 text-white">
                  OK · CQNL /dev/fb0 (heartbeat) + /dev/fb1 (Qt&lt;T&gt; UI) · bind={bindTarget}
                </div>
                <div className="mt-1 text-slate-400">
                  mode={wifiMode.toUpperCase()} · driver={meta.driver} · fb0={frame.checksumHex.slice(2, 8)} · fb1={fb1Frame.checksumHex.slice(2, 8)}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Dual Framebuffer Binding & Endpoints */}
        <aside className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <h2 className="border-b border-slate-200 pb-2 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:text-slate-100">
            Dual-Framebuffer Binding
          </h2>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <code>/dev/fb0</code> preserves CQNL heartbeat pixel provenance (8×8 patches, wave, DMA strip, CRC). <code>/dev/fb1</code> renders your live Qt&lt;T&gt; App View surface. Re-bind which buffer drives the display and HTTP canvas stream anytime.
          </p>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Active Display Binding (/rebind)
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'fb1', label: '/fb1 UI' },
                  { id: 'fb0', label: '/fb0 Beat' },
                  { id: 'mix', label: 'Mix' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeBindTarget(opt.id)}
                  className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                    bindTarget === opt.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 rounded-md border border-slate-200 font-mono text-[11px] dark:divide-slate-800 dark:border-slate-700">
            {[
              { path: 'GET /', desc: `Canvas (${bindTarget.toUpperCase()} bound)` },
              { path: 'GET /fb1.bin', desc: `Qt<T> UI · ${fb1Frame.bufferBytes} B` },
              { path: 'GET /fb0.bin', desc: `Heartbeat · ${frame.bufferBytes} B` },
              { path: 'GET /fb1.json', desc: `${fb1Frame.widgetCount} widgets & CRC` },
              { path: 'GET /fb0.json', desc: 'Ops, cycles, DMA, CRC' },
              { path: 'POST /input', desc: 'Mouse + keyboard events' },
              { path: 'GET /rebind', desc: '?target=fb1|fb0|mix' },
            ].map((row) => (
              <div key={row.path} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="font-semibold text-sky-700 dark:text-sky-300">{row.path}</span>
                <span className="text-right text-slate-500 dark:text-slate-400">{row.desc}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Syntax-Highlighted Firmware Header */}
      <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
          <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
            src/http_fb0_server.h (auto-bundled in Flash ZIP)
          </span>
          <button
            type="button"
            onClick={handleCopyHeader}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedHeader ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedHeader ? 'Copied' : 'Copy Header'}</span>
          </button>
        </div>
        <CodeHighlight code={serverHeader} lang="cpp" className="max-h-[300px] p-4" />
      </section>
    </div>
  );
}
