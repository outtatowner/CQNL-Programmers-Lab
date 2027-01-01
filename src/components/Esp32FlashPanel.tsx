/**
 * Direct Local-Host ESP32 Compile, USB Flash & Live Serial Monitor Panel.
 *
 * Explicitly labels live compiler/flashing operations as `LOCAL_HOST_HARDWARE`
 * to remain distinct from `SIMULATED_HOST_MODEL` browser preview.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Flame,
  Hammer,
  RefreshCw,
  Send,
  Square,
  Terminal,
  Trash2,
  Usb,
  XCircle,
} from 'lucide-react';
import { getEsp32Chip, type Esp32BoardConfig } from '../engine/esp32s3';
import type { FlashProjectFile } from '../engine/esp32_ide';

interface ToolchainEntry {
  id: 'pio' | 'arduino-cli' | 'esptool' | 'idf.py' | 'python3';
  label: string;
  available: boolean;
  command: string;
  resolvedPath: string | null;
  version: string | null;
  installHint: string;
}

interface DetectedPort {
  port: string;
  description: string;
  hwid: string;
  chipFamily: string;
}

interface MemoryStat {
  usedBytes: number;
  totalBytes: number;
  percent: number;
}

interface LogLine {
  id: number;
  stream: 'stdout' | 'stderr' | 'meta';
  text: string;
}

interface CompilerDiagnosticLoc {
  file: string;
  line: number;
  col: number;
}

export interface Esp32FlashPanelProps {
  config: Esp32BoardConfig;
  projectId: string;
  files: FlashProjectFile[];
  onJumpToFileLine?: (filePath: string, line: number, col: number) => void;
}

const BAUD_OPTIONS = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600] as const;
const PIO_VM_ENV_OPTIONS = [
  'esp32_s3_cqnl_vm',
  'esp32_cqnl_vm',
  'esp32_c3_cqnl_vm',
  'esp32_c6_cqnl_vm',
  'esp32_s2_cqnl_vm',
] as const;

/** Parses GCC/PlatformIO error locations like `src/main.cpp:42:5: error: ...` */
function parseCompilerLoc(line: string): CompilerDiagnosticLoc | null {
  const m = line.match(/([A-Za-z0-9_./\\-]+\.(?:cpp|hpp|c|h|ino)):(\d+)(?::(\d+))?:\s*(?:fatal )?(?:error|warning):/i);
  if (!m) return null;
  return {
    file: m[1].replace(/\\/g, '/').replace(/^\.\//, ''),
    line: Number.parseInt(m[2], 10),
    col: m[3] ? Number.parseInt(m[3], 10) : 1,
  };
}

function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

function fmtBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

async function consumeSsePost(
  url: string,
  body: unknown,
  signal: AbortSignal,
  onEvent: (event: string, data: Record<string, unknown>) => void
): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    let msg = `HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson.error) msg = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const frames = buf.split('\n\n');
    buf = frames.pop() ?? '';
    for (const raw of frames) {
      let ev = 'message';
      let dataStr = '';
      for (const ln of raw.split('\n')) {
        if (ln.startsWith('event:')) ev = ln.slice(6).trim();
        else if (ln.startsWith('data:')) dataStr += ln.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        onEvent(ev, JSON.parse(dataStr) as Record<string, unknown>);
      } catch {
        // ignore malformed frame
      }
    }
  }
}

export function Esp32FlashPanel({
  config,
  projectId,
  files,
  onJumpToFileLine,
}: Esp32FlashPanelProps) {
  const chip = getEsp32Chip(config.chip);
  const defaultPioEnv = `${chip.id}_cqnl`;
  const envOptions = useMemo(
    () => Array.from(new Set<string>([defaultPioEnv, ...PIO_VM_ENV_OPTIONS])),
    [defaultPioEnv]
  );
  const [selectedEnv, setSelectedEnv] = useState<string>(defaultPioEnv);
  const pioEnv = envOptions.includes(selectedEnv) ? selectedEnv : defaultPioEnv;
  const safeProjectId = useMemo(
    () => projectId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'cqnl_app',
    [projectId]
  );

  const [tools, setTools] = useState<ToolchainEntry[]>([]);
  const [canCompile, setCanCompile] = useState(false);
  const [canFlash, setCanFlash] = useState(false);
  const [ports, setPorts] = useState<DetectedPort[]>([]);
  const [portSource, setPortSource] = useState<string>('none');
  const [selectedPort, setSelectedPort] = useState<string>('');
  const [baud, setBaud] = useState<number>(config.serialBaud || 115200);
  const [loadingMeta, setLoadingMeta] = useState(false);

  const [busyAction, setBusyAction] = useState<'compile' | 'flash' | 'erase' | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [lastResult, setLastResult] = useState<{ ok: boolean; label: string } | null>(null);
  const [ramUsage, setRamUsage] = useState<MemoryStat | null>(null);
  const [flashUsage, setFlashUsage] = useState<MemoryStat | null>(null);

  const [logs, setLogs] = useState<LogLine[]>([]);
  const [serialConnected, setSerialConnected] = useState(false);
  const [serialCmd, setSerialCmd] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);

  const nextLogId = useRef(1);
  const abortRef = useRef<AbortController | null>(null);
  const serialSourceRef = useRef<EventSource | null>(null);
  const consoleRef = useRef<HTMLDivElement>(null);

  const appendLog = useCallback((stream: LogLine['stream'], text: string) => {
    setLogs((prev) => {
      const next = [...prev, { id: nextLogId.current++, stream, text }];
      return next.length > 600 ? next.slice(next.length - 600) : next;
    });
  }, []);

  useEffect(() => {
    if (autoScroll && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const refreshToolchainAndPorts = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const [tcRes, ptRes] = await Promise.all([
        fetch('/api/esp32/toolchain'),
        fetch('/api/esp32/ports'),
      ]);
      if (tcRes.ok) {
        const tc = (await tcRes.json()) as {
          tools?: ToolchainEntry[];
          canCompile?: boolean;
          canFlash?: boolean;
        };
        setTools(tc.tools ?? []);
        setCanCompile(Boolean(tc.canCompile));
        setCanFlash(Boolean(tc.canFlash));
      }
      if (ptRes.ok) {
        const pt = (await ptRes.json()) as { ports?: DetectedPort[]; source?: string };
        const list = pt.ports ?? [];
        setPorts(list);
        setPortSource(pt.source ?? 'none');
        setSelectedPort((prev) => (prev && list.some((p) => p.port === prev) ? prev : list[0]?.port ?? ''));
      }
    } catch (err) {
      appendLog('stderr', `Local host probe failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingMeta(false);
    }
  }, [appendLog]);

  useEffect(() => {
    void refreshToolchainAndPorts();
    return () => {
      abortRef.current?.abort();
      serialSourceRef.current?.close();
    };
  }, [refreshToolchainAndPorts]);

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusyAction(null);
    appendLog('meta', 'Cancelled local build/flash command.');
  };

  const handleCompile = async () => {
    setBusyAction('compile');
    setProgress(null);
    setLastResult(null);
    appendLog('meta', `[LOCAL_HOST_HARDWARE] Compiling ${safeProjectId} (env:${pioEnv})…`);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await consumeSsePost(
        '/api/esp32/compile',
        {
          projectId: safeProjectId,
          env: pioEnv,
          files: files.map((f) => ({ path: f.path, content: f.content })),
        },
        ctrl.signal,
        (ev, data) => {
          if (ev === 'log' && typeof data.line === 'string') {
            appendLog(data.stream === 'stderr' ? 'stderr' : 'stdout', data.line);
          } else if (ev === 'done') {
            const mem = data.memory as { ram?: MemoryStat | null; flash?: MemoryStat | null } | undefined;
            if (mem?.ram) setRamUsage(mem.ram);
            if (mem?.flash) setFlashUsage(mem.flash);
            const ok = Boolean(data.ok);
            setLastResult({
              ok,
              label: ok ? 'Compile OK' : `Compile failed (exit ${String(data.exitCode ?? '?')})`,
            });
          }
        }
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : String(err);
        appendLog('stderr', msg);
        setLastResult({ ok: false, label: msg });
      }
    } finally {
      setBusyAction(null);
      abortRef.current = null;
    }
  };

  const handleFlashOrErase = async (eraseFlash: boolean) => {
    if (!selectedPort) {
      appendLog('stderr', 'Select a USB serial port first.');
      return;
    }
    if (serialConnected) {
      serialSourceRef.current?.close();
      serialSourceRef.current = null;
      setSerialConnected(false);
    }
    setBusyAction(eraseFlash ? 'erase' : 'flash');
    setProgress(0);
    setLastResult(null);
    appendLog(
      'meta',
      `[LOCAL_HOST_HARDWARE] ${eraseFlash ? 'Erasing flash' : 'Compiling & flashing'} ${selectedPort} @ ${baud}…`
    );
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await consumeSsePost(
        '/api/esp32/flash',
        {
          projectId: safeProjectId,
          env: pioEnv,
          port: selectedPort,
          baud,
          eraseFlash,
          files: eraseFlash ? [] : files.map((f) => ({ path: f.path, content: f.content })),
        },
        ctrl.signal,
        (ev, data) => {
          if (ev === 'log' && typeof data.line === 'string') {
            appendLog(data.stream === 'stderr' ? 'stderr' : 'stdout', data.line);
          } else if (ev === 'progress' && typeof data.percent === 'number') {
            setProgress(data.percent);
          } else if (ev === 'done') {
            const mem = data.memory as { ram?: MemoryStat | null; flash?: MemoryStat | null } | undefined;
            if (mem?.ram) setRamUsage(mem.ram);
            if (mem?.flash) setFlashUsage(mem.flash);
            const ok = Boolean(data.ok);
            setLastResult({
              ok,
              label: ok
                ? eraseFlash
                  ? 'Flash erased'
                  : 'Upload complete'
                : `${eraseFlash ? 'Erase' : 'Flash'} failed (exit ${String(data.exitCode ?? '?')})`,
            });
          }
        }
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : String(err);
        appendLog('stderr', msg);
        setLastResult({ ok: false, label: msg });
      }
    } finally {
      setBusyAction(null);
      abortRef.current = null;
    }
  };

  const handleToggleSerial = async () => {
    if (serialConnected) {
      serialSourceRef.current?.close();
      serialSourceRef.current = null;
      setSerialConnected(false);
      await fetch('/api/esp32/serial', { method: 'DELETE' }).catch(() => {});
      appendLog('meta', 'Serial monitor disconnected.');
      return;
    }
    if (!selectedPort) {
      appendLog('stderr', 'Select a USB serial port to open the monitor.');
      return;
    }
    const url = `/api/esp32/serial?port=${encodeURIComponent(selectedPort)}&baud=${baud}`;
    const es = new EventSource(url);
    serialSourceRef.current = es;
    setSerialConnected(true);
    appendLog('meta', `Opened serial monitor on ${selectedPort} @ ${baud} baud.`);
    es.addEventListener('log', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as { stream?: string; line?: string };
        if (typeof payload.line === 'string') {
          appendLog(payload.stream === 'stderr' ? 'stderr' : 'stdout', payload.line);
        }
      } catch {
        // ignore
      }
    });
    es.addEventListener('done', () => {
      es.close();
      serialSourceRef.current = null;
      setSerialConnected(false);
    });
    es.onerror = () => {
      es.close();
      serialSourceRef.current = null;
      setSerialConnected(false);
      appendLog('stderr', 'Serial monitor connection closed.');
    };
  };

  const handleSendSerial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialCmd.trim() || !serialConnected) return;
    const text = serialCmd;
    setSerialCmd('');
    const res = await fetch('/api/esp32/serial', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: text }),
    });
    if (res.ok) {
      appendLog('meta', `> ${text}`);
    } else {
      appendLog('stderr', `Serial send failed (HTTP ${res.status}).`);
    }
  };

  const handleWebSerialFallback = async () => {
    if (!isWebSerialSupported()) return;
    try {
      const nav = navigator as unknown as {
        serial: { requestPort: () => Promise<{ open: (o: { baudRate: number }) => Promise<void>; close: () => Promise<void> }> };
      };
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: baud });
      appendLog('meta', `Web Serial port opened @ ${baud} baud (browser fallback).`);
      await port.close();
    } catch (err) {
      appendLog('stderr', `Web Serial: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const coreTools = tools.filter((t) => t.id === 'pio' || t.id === 'esptool' || t.id === 'arduino-cli');

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
      {/* Header & LOCAL_HOST_HARDWARE badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <Cpu className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Local Build, USB Flash &amp; Serial Monitor
          </h3>
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
            LOCAL_HOST_HARDWARE
          </span>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            env:{pioEnv}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {coreTools.map((t) => (
            <span
              key={t.id}
              title={t.available ? `${t.version ?? t.resolvedPath ?? t.command}` : `Missing — ${t.installHint}`}
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                t.available
                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300'
                  : 'bg-slate-100 text-slate-500 line-through dark:bg-slate-800 dark:text-slate-500'
              }`}
            >
              {t.id}
            </span>
          ))}
          <button
            type="button"
            onClick={() => void refreshToolchainAndPorts()}
            disabled={loadingMeta}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3 w-3 ${loadingMeta ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2 dark:border-slate-800 dark:bg-[#0B0F17]/70">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            <Usb className="h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label="USB serial port"
              value={selectedPort}
              onChange={(e) => setSelectedPort(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {ports.length === 0 ? (
                <option value="">No USB serial ports ({portSource})</option>
              ) : (
                ports.map((p) => (
                  <option key={p.port} value={p.port}>
                    {p.port} — {p.chipFamily}
                  </option>
                ))
              )}
            </select>
          </label>

          <select
            aria-label="Serial baud rate"
            value={baud}
            onChange={(e) => setBaud(Number(e.target.value))}
            className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {BAUD_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {b} baud
              </option>
            ))}
          </select>

          <select
            aria-label="PlatformIO target environment"
            value={pioEnv}
            onChange={(e) => setSelectedEnv(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {envOptions.map((envName) => (
              <option key={envName} value={envName}>
                {envName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleCompile()}
            className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950"
          >
            <Hammer className="h-3.5 w-3.5" />
            <span>Compile</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null || !selectedPort}
            onClick={() => void handleFlashOrErase(false)}
            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Compile &amp; Flash</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null || !selectedPort}
            onClick={() => void handleFlashOrErase(true)}
            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
          >
            <Trash2 className="h-3 w-3" />
            <span>Erase</span>
          </button>
          {busyAction !== null && (
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <Square className="h-3 w-3" />
              <span>Cancel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleToggleSerial()}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
              serialConnected
                ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/50 dark:bg-emerald-500/15 dark:text-emerald-200'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Terminal className="h-3 w-3" />
            <span>{serialConnected ? 'Disconnect' : 'Serial Monitor'}</span>
          </button>
          {isWebSerialSupported() && (
            <button
              type="button"
              onClick={() => void handleWebSerialFallback()}
              className="rounded border border-slate-200 px-2 py-1 font-mono text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Web Serial
            </button>
          )}
        </div>
      </div>

      {/* Missing toolchain hint */}
      {!canCompile && tools.length > 0 && (
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50/70 px-4 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            No local ESP32 compiler detected on this host ({!canFlash ? 'flashing also unavailable' : 'flash ready'}). Install PlatformIO with{' '}
            <code className="font-mono font-semibold">pip install platformio</code> or keep using browser{' '}
            <code className="font-mono font-semibold">SIMULATED_HOST_MODEL</code> preview.
          </span>
        </div>
      )}

      {/* Progress & Memory Meters */}
      {(progress !== null || ramUsage || flashUsage || lastResult) && (
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 px-4 py-2 text-[11px] dark:border-slate-800">
          {lastResult && (
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                lastResult.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {lastResult.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              {lastResult.label}
            </span>
          )}
          {progress !== null && (
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-slate-500">Upload</span>
              <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div className="h-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <span className="font-mono text-[10px] tabular-nums">{progress}%</span>
            </div>
          )}
          {ramUsage && (
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
              <span>RAM {ramUsage.percent.toFixed(1)}%</span>
              <span className="opacity-65">({fmtBytes(ramUsage.usedBytes)} / {fmtBytes(ramUsage.totalBytes)})</span>
            </div>
          )}
          {flashUsage && (
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
              <span>Flash {flashUsage.percent.toFixed(1)}%</span>
              <span className="opacity-65">({fmtBytes(flashUsage.usedBytes)} / {fmtBytes(flashUsage.totalBytes)})</span>
            </div>
          )}
        </div>
      )}

      {/* Streaming Console */}
      <div
        ref={consoleRef}
        className="h-44 overflow-y-auto bg-slate-950 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-200"
      >
        {logs.length === 0 ? (
          <div className="text-slate-500">
            Ready. Click Compile, Compile &amp; Flash, or open Serial Monitor to stream live output.
          </div>
        ) : (
          logs.map((ln) => {
            const loc = parseCompilerLoc(ln.text);
            const cls =
              ln.stream === 'stderr'
                ? 'text-rose-300'
                : ln.stream === 'meta'
                  ? 'text-sky-300'
                  : 'text-slate-200';
            if (loc && onJumpToFileLine) {
              return (
                <button
                  key={ln.id}
                  type="button"
                  onClick={() => onJumpToFileLine(loc.file, loc.line, loc.col)}
                  title={`Jump to ${loc.file}:${loc.line}:${loc.col}`}
                  className={`block w-full truncate text-left underline decoration-dotted hover:bg-slate-800/70 ${cls}`}
                >
                  {ln.text}
                </button>
              );
            }
            return (
              <div key={ln.id} className={`whitespace-pre-wrap break-all ${cls}`}>
                {ln.text}
              </div>
            );
          })
        )}
      </div>

      {/* Serial Input Bar */}
      <form
        onSubmit={(e) => void handleSendSerial(e)}
        className="flex items-center gap-2 border-t border-slate-200 bg-slate-50/70 px-3 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]"
      >
        <input
          type="text"
          value={serialCmd}
          onChange={(e) => setSerialCmd(e.target.value)}
          disabled={!serialConnected}
          placeholder={serialConnected ? 'Send serial command (damp, ban3, status)…' : 'Connect Serial Monitor to send commands'}
          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={!serialConnected || !serialCmd.trim()}
          className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-700 disabled:opacity-40"
        >
          <Send className="h-3 w-3" />
          <span>Send</span>
        </button>
        <label className="flex items-center gap-1 text-[10px] text-slate-500">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(e) => setAutoScroll(e.target.checked)}
          />
          Auto-scroll
        </label>
        <button
          type="button"
          onClick={() => setLogs([])}
          className="rounded border border-slate-200 px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Clear
        </button>
      </form>
    </section>
  );
}
