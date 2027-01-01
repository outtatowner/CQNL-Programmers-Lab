import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FolderOpen,
  Monitor,
  Plug,
  Radio,
  Save,
  Send,
  Server,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { isWebSerialSupported, type Esp32ProjectSnapshot } from '../engine/esp32_project';

interface Esp32ProjectModalProps {
  initialTab: 'projects' | 'serial';
  currentAppName: string;
  serialBaud: number;
  savedProjects: Esp32ProjectSnapshot[];
  onClose: () => void;
  onSaveProject: (name: string) => void;
  onLoadProject: (project: Esp32ProjectSnapshot) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onExportBundle: () => void;
  onImportBundle: (rawJson: string) => { ok: boolean; error?: string };
  onLoadCqnlNetExample?: (mode: 'node_a' | 'node_b' | 'workbench') => void;
}

interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable?: ReadableStream<Uint8Array>;
  writable?: WritableStream<Uint8Array>;
}

export function Esp32ProjectModal({
  initialTab,
  currentAppName,
  serialBaud,
  savedProjects,
  onClose,
  onSaveProject,
  onLoadProject,
  onDuplicateProject,
  onDeleteProject,
  onExportBundle,
  onImportBundle,
  onLoadCqnlNetExample,
}: Esp32ProjectModalProps) {
  const [tab, setTab] = useState<'projects' | 'serial'>(initialTab);
  const [projectName, setProjectName] = useState(currentAppName);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [serialConnected, setSerialConnected] = useState(false);
  const [serialLog, setSerialLog] = useState<string[]>([
    `Ready @ ${serialBaud} baud. Connect a physical ESP32 via USB CDC (Chrome/Edge).`,
  ]);
  const [serialInput, setSerialInput] = useState('status');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);

  const webSerialOk = isWebSerialSupported();

  useEffect(() => {
    return () => {
      void (async () => {
        try {
          await readerRef.current?.cancel();
          await portRef.current?.close();
        } catch {
          // ignore cleanup errors
        }
      })();
    };
  }, []);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const res = onImportBundle(reader.result);
        setStatusMsg(res.ok ? `Imported "${file.name}".` : res.error ?? 'Import failed.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConnectSerial = async () => {
    if (!webSerialOk) return;
    try {
      const nav = navigator as unknown as {
        serial: { requestPort: () => Promise<SerialPortLike> };
      };
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: serialBaud });
      portRef.current = port;
      setSerialConnected(true);
      setSerialLog((prev) => [...prev, `[connected] USB serial opened @ ${serialBaud} baud.`]);
      if (port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        const decoder = new TextDecoder();
        void (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                const text = decoder.decode(value);
                setSerialLog((prev) => [...prev.slice(-80), text.trimEnd()]);
              }
            }
          } catch {
            // port closed
          }
        })();
      }
    } catch (err) {
      setSerialLog((prev) => [
        ...prev,
        `[error] ${err instanceof Error ? err.message : 'Serial access canceled or blocked.'}`,
      ]);
    }
  };

  const handleDisconnectSerial = async () => {
    try {
      await readerRef.current?.cancel();
      readerRef.current = null;
      await portRef.current?.close();
      portRef.current = null;
    } catch {
      // ignore
    }
    setSerialConnected(false);
    setSerialLog((prev) => [...prev, '[disconnected] Serial port closed.']);
  };

  const handleSendSerial = async (cmdOverride?: string) => {
    const cmd = (cmdOverride ?? serialInput).trim();
    if (!cmd) return;
    const port = portRef.current;
    if (!port?.writable) {
      setSerialLog((prev) => [...prev, `[local] > ${cmd} (connect USB device to transmit)`]);
      return;
    }
    try {
      const writer = port.writable.getWriter();
      await writer.write(new TextEncoder().encode(`${cmd}\n`));
      writer.releaseLock();
      setSerialLog((prev) => [...prev.slice(-80), `> ${cmd}`]);
    } catch (err) {
      setSerialLog((prev) => [
        ...prev,
        `[tx error] ${err instanceof Error ? err.message : 'Write failed.'}`,
      ]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-1.5 sm:p-2"
      role="dialog"
      aria-modal="true"
      aria-label="Stand-alone ESP32 projects and USB serial"
      onClick={onClose}
    >
      <div
        className="flex h-[94vh] max-h-[94vh] w-[96vw] max-w-none flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#0F141F]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('projects')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold ${
                tab === 'projects'
                  ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Local Projects ({savedProjects.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('serial')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold ${
                tab === 'serial'
                  ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>USB Serial</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {tab === 'projects' ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="Project name…"
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = projectName.trim() || currentAppName || 'ESP32 Project';
                  onSaveProject(trimmed);
                  setStatusMsg(`Saved "${trimmed}" to local browser storage.`);
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Snapshot</span>
              </button>
              <button
                type="button"
                onClick={onExportBundle}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export .json</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.cqnl.json"
                className="hidden"
                onChange={handleImportFile}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import</span>
              </button>
            </div>

            {statusMsg && (
              <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                {statusMsg}
              </p>
            )}

            {onLoadCqnlNetExample && (
              <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Loadable Proof Example: CQNL_NET_A|B</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    Wi-Fi + BLE → native cqnl_net
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Full end-to-end dual ESP32-S3 stress test comparing legacy edge stacks against zero-heap CQNL.
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onLoadCqnlNetExample('node_a');
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                  >
                    <Monitor className="h-3 w-3" />
                    <span>Load Node A (Display Hub)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadCqnlNetExample('node_b');
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
                  >
                    <Server className="h-3 w-3" />
                    <span>Load Node B (Headless Edge)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadCqnlNetExample('workbench');
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-200"
                  >
                    <Radio className="h-3 w-3" />
                    <span>Open Dual-Node Proof</span>
                  </button>
                </div>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              {savedProjects.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No local snapshots yet. Save your current napkin sketch, widgets, handlers, and 6NF state to work offline.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {savedProjects.map((proj) => (
                    <li key={proj.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {proj.name}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                          {proj.config.chip ?? 'esp32_s3'} · {proj.config.profile} · {proj.widgets.length} widgets ·{' '}
                          {new Date(proj.updatedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadProject(proj);
                            onClose();
                          }}
                          className="rounded border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(proj.id)}
                          aria-label={`Duplicate ${proj.name}`}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(proj.id)}
                          aria-label={`Delete ${proj.name}`}
                          className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Direct browser-to-ESP32 USB CDC monitor @{' '}
                <span className="font-mono font-semibold tabular-nums">{serialBaud}</span> baud.
              </div>
              {webSerialOk ? (
                <button
                  type="button"
                  onClick={serialConnected ? handleDisconnectSerial : handleConnectSerial}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                    serialConnected
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>{serialConnected ? 'Disconnect' : 'Connect USB ESP32'}</span>
                </button>
              ) : (
                <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  Web Serial unavailable in this browser/frame — use PlatformIO CLI below.
                </span>
              )}
            </div>

            <pre className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
              {serialLog.join('\n')}
            </pre>

            <div className="flex flex-wrap items-center gap-1.5">
              {['status', 'damp', 'ban3', 'step'].map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => void handleSendSerial(cmd)}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
                >
                  {cmd}
                </button>
              ))}
              <div className="flex min-w-[180px] flex-1 items-center gap-1">
                <input
                  type="text"
                  value={serialInput}
                  onChange={(e) => setSerialInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSendSerial();
                  }}
                  placeholder="Send serial command…"
                  className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void handleSendSerial()}
                  aria-label="Send serial command"
                  className="inline-flex h-7 w-7 items-center justify-center rounded bg-sky-600 text-white hover:bg-sky-700"
                >
                  <Send className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[10.5px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
              CLI Flash: <span className="text-slate-900 dark:text-slate-200">pio run -t upload &amp;&amp; pio device monitor -b {serialBaud}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
