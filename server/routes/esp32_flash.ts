/**
 * Local-host ESP32 toolchain detection, PlatformIO/arduino-cli compile,
 * direct USB flashing, erase-flash, and live serial monitor routes.
 *
 * Security invariants:
 *   - All subprocesses use `child_process.spawn` / `execFile` with argument arrays (`shell: false`).
 *   - Serial ports, PlatformIO env names, baud rates, and project IDs are strictly allowlisted.
 *   - Firmware files are confined inside `<rootDir>/.build/<sanitizedProjectId>/`.
 *   - Clearly reports `mode: "LOCAL_HOST_HARDWARE"` to distinguish from `SIMULATED_HOST_MODEL`.
 */

import {
  execFile as nodeExecFile,
  spawn as nodeSpawn,
  type ChildProcess,
} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';

export const ALLOWED_BAUD_RATES = [
  9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600,
] as const;

export const ALLOWED_BUILD_EXTENSIONS = new Set([
  '.ini',
  '.h',
  '.hpp',
  '.c',
  '.cpp',
  '.ino',
  '.lisp',
  '.asm',
  '.csv',
  '.json',
  '.md',
  '.txt',
]);

const PORT_REGEX = /^(?:\/dev\/tty(?:USB|ACM|S)\d+|\/dev\/cu\.[\w.-]+|COM\d{1,3})$/;
const ENV_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const PROJECT_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_FILES = 256;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export interface ToolchainEntry {
  id: 'pio' | 'arduino-cli' | 'esptool' | 'idf.py' | 'python3';
  label: string;
  available: boolean;
  command: string;
  resolvedPath: string | null;
  version: string | null;
  installHint: string;
}

export interface DetectedSerialPort {
  port: string;
  description: string;
  hwid: string;
  chipFamily: string;
}

export interface MemoryUsageStat {
  usedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface ParsedMemoryUsage {
  ram: MemoryUsageStat | null;
  flash: MemoryUsageStat | null;
}

export interface FirmwareFileInput {
  path: string;
  content: string;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface Esp32FlashDeps {
  execFile: (
    cmd: string,
    args: string[],
    opts?: { cwd?: string; timeoutMs?: number }
  ) => Promise<ExecResult>;
  spawn: (cmd: string, args: string[], opts: { cwd?: string }) => ChildProcess;
  scanDevPorts: () => string[];
  existsSync: (p: string) => boolean;
}

function defaultExecFile(
  cmd: string,
  args: string[],
  opts?: { cwd?: string; timeoutMs?: number }
): Promise<ExecResult> {
  return new Promise((resolve) => {
    nodeExecFile(
      cmd,
      args,
      {
        cwd: opts?.cwd,
        timeout: opts?.timeoutMs ?? 8000,
        shell: false,
        maxBuffer: 2 * 1024 * 1024,
      },
      (err, stdout, stderr) => {
        if (err) {
          const code = typeof (err as { code?: unknown }).code === 'number'
            ? (err as { code: number }).code
            : 1;
          resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? err.message), exitCode: code });
        } else {
          resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), exitCode: 0 });
        }
      }
    );
  });
}

function defaultScanDevPorts(): string[] {
  if (process.platform === 'win32') return [];
  try {
    return fs
      .readdirSync('/dev')
      .filter((name) => /^(?:ttyUSB\d+|ttyACM\d+|cu\.usb[\w.-]*|cu\.SLAB[\w.-]*|cu\.wchusbserial[\w.-]*)$/.test(name))
      .map((name) => `/dev/${name}`)
      .sort();
  } catch {
    return [];
  }
}

const DEFAULT_DEPS: Esp32FlashDeps = {
  execFile: defaultExecFile,
  spawn: (cmd, args, opts) => nodeSpawn(cmd, args, { cwd: opts.cwd, shell: false, stdio: ['pipe', 'pipe', 'pipe'] }),
  scanDevPorts: defaultScanDevPorts,
  existsSync: (p) => fs.existsSync(p),
};

// ── Pure Validators & Parsers ────────────────────────────────────────────────

export function validateSerialPort(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return PORT_REGEX.test(trimmed) ? trimmed : null;
}

export function validatePioEnv(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return ENV_REGEX.test(trimmed) ? trimmed : null;
}

export function validateBaudRate(raw: unknown): number | null {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  return (ALLOWED_BAUD_RATES as ReadonlyArray<number>).includes(num) ? num : null;
}

export function sanitizeProjectId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return null;
  return PROJECT_ID_REGEX.test(trimmed) ? trimmed : null;
}

export function detectEsp32ChipFromHwid(hwid: string, description = ''): string {
  const hay = `${hwid} ${description}`.toUpperCase();
  if (hay.includes('303A:1001') || hay.includes('ESP32-S3')) return 'ESP32-S3 (Native USB)';
  if (hay.includes('303A:0002') || hay.includes('ESP32-S2')) return 'ESP32-S2 (Native USB)';
  if (hay.includes('ESP32-C6')) return 'ESP32-C6';
  if (hay.includes('ESP32-C3')) return 'ESP32-C3';
  if (hay.includes('10C4:EA60') || hay.includes('CP210')) return 'ESP32 / CP210x UART';
  if (hay.includes('1A86:7523') || hay.includes('1A86:55D4') || hay.includes('CH340') || hay.includes('CH9102')) {
    return 'ESP32 / CH34x UART';
  }
  if (hay.includes('0403:6001') || hay.includes('FTDI')) return 'ESP32 / FTDI UART';
  if (hay.includes('303A:')) return 'ESP32* (Espressif USB)';
  return 'Unknown USB Serial';
}

export function parsePioMemoryUsage(output: string): ParsedMemoryUsage {
  const parseLine = (label: 'RAM' | 'Flash'): MemoryUsageStat | null => {
    const re = new RegExp(`${label}:\\s*\\[[=\\s]*\\]\\s*([0-9.]+)%\\s*\\(used\\s*(\\d+)\\s*bytes\\s*from\\s*(\\d+)\\s*bytes\\)`, 'i');
    const m = output.match(re);
    if (!m) return null;
    return {
      percent: Number.parseFloat(m[1]),
      usedBytes: Number.parseInt(m[2], 10),
      totalBytes: Number.parseInt(m[3], 10),
    };
  };
  return {
    ram: parseLine('RAM'),
    flash: parseLine('Flash'),
  };
}

export function parseUploadProgressPercent(line: string): number | null {
  const m = line.match(/Writing at 0x[0-9a-fA-F]+\.{0,3}\s*\((\d{1,3})\s*%\)/);
  if (!m) return null;
  const pct = Number.parseInt(m[1], 10);
  return Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : null;
}

/**
 * Safely writes generated firmware files inside `<buildRoot>/<projectId>/`.
 * Rejects path traversal, disallowed file extensions, oversized payloads, or excess files.
 */
export function writeProjectFilesSafely(
  buildRoot: string,
  projectId: string,
  files: FirmwareFileInput[]
): { projectDir: string; writtenCount: number } {
  const safeId = sanitizeProjectId(projectId);
  if (!safeId) throw new Error('Invalid projectId (must match ^[A-Za-z0-9_-]{1,64}$).');
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('At least one project file is required.');
  }
  if (files.length > MAX_FILES) {
    throw new Error(`Too many files (max ${MAX_FILES}).`);
  }

  const rootResolved = path.resolve(buildRoot);
  const projectDir = path.resolve(rootResolved, safeId);
  if (!projectDir.startsWith(rootResolved + path.sep)) {
    throw new Error('Resolved project directory escapes build root.');
  }

  fs.mkdirSync(projectDir, { recursive: true });
  let writtenCount = 0;

  for (const file of files) {
    if (!file || typeof file.path !== 'string' || typeof file.content !== 'string') {
      throw new Error('Each file entry must include string path and content.');
    }
    const rel = file.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.includes('\0') || rel.split('/').includes('..')) {
      throw new Error(`Rejected unsafe file path: ${file.path}`);
    }
    const ext = path.extname(rel).toLowerCase();
    if (!ALLOWED_BUILD_EXTENSIONS.has(ext)) {
      throw new Error(`Disallowed file extension for build workspace: ${ext || '(none)'}`);
    }
    if (Buffer.byteLength(file.content, 'utf8') > MAX_FILE_BYTES) {
      throw new Error(`File exceeds ${MAX_FILE_BYTES} bytes limit: ${rel}`);
    }
    const target = path.resolve(projectDir, rel);
    if (!target.startsWith(projectDir + path.sep)) {
      throw new Error(`Path traversal rejected: ${file.path}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, 'utf8');
    writtenCount += 1;
  }

  return { projectDir, writtenCount };
}

function findBuiltBinaries(projectDir: string, env: string): string[] {
  const out: string[] = [];
  const pioBuildDir = path.join(projectDir, '.pio', 'build', env);
  if (!fs.existsSync(pioBuildDir)) return out;
  for (const name of ['bootloader.bin', 'partitions.bin', 'firmware.bin']) {
    const abs = path.join(pioBuildDir, name);
    if (fs.existsSync(abs)) {
      out.push(path.relative(projectDir, abs).replace(/\\/g, '/'));
    }
  }
  return out;
}

function initSse(res: Response): (event: string, data: unknown) => void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  return (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
}

async function resolveBinaryPath(cmd: string, deps: Esp32FlashDeps): Promise<string | null> {
  const locator = process.platform === 'win32' ? 'where' : 'which';
  const r = await deps.execFile(locator, [cmd], { timeoutMs: 3000 });
  if (r.exitCode !== 0) return null;
  const firstLine = r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return firstLine ?? null;
}

async function probeToolchain(deps: Esp32FlashDeps): Promise<ToolchainEntry[]> {
  const specs: Array<{
    id: ToolchainEntry['id'];
    label: string;
    candidates: Array<{ cmd: string; verArgs: string[] }>;
    installHint: string;
  }> = [
    {
      id: 'pio',
      label: 'PlatformIO CLI',
      candidates: [{ cmd: 'pio', verArgs: ['--version'] }],
      installHint: 'pip install platformio',
    },
    {
      id: 'arduino-cli',
      label: 'Arduino CLI',
      candidates: [{ cmd: 'arduino-cli', verArgs: ['version'] }],
      installHint: 'brew install arduino-cli (or see arduino.github.io/arduino-cli)',
    },
    {
      id: 'esptool',
      label: 'esptool.py',
      candidates: [
        { cmd: 'esptool.py', verArgs: ['version'] },
        { cmd: 'esptool', verArgs: ['version'] },
      ],
      installHint: 'pip install esptool',
    },
    {
      id: 'idf.py',
      label: 'ESP-IDF',
      candidates: [{ cmd: 'idf.py', verArgs: ['--version'] }],
      installHint: 'Source ESP-IDF export.sh from docs.espressif.com',
    },
    {
      id: 'python3',
      label: 'Python 3',
      candidates: [{ cmd: 'python3', verArgs: ['--version'] }],
      installHint: 'Install Python 3.9+ from python.org',
    },
  ];

  const results: ToolchainEntry[] = [];
  for (const spec of specs) {
    let found: ToolchainEntry | null = null;
    for (const c of spec.candidates) {
      const resolvedPath = await resolveBinaryPath(c.cmd, deps);
      if (!resolvedPath) continue;
      const verRes = await deps.execFile(c.cmd, c.verArgs, { timeoutMs: 4000 });
      const verLine = `${verRes.stdout}\n${verRes.stderr}`
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean) ?? null;
      found = {
        id: spec.id,
        label: spec.label,
        available: true,
        command: c.cmd,
        resolvedPath,
        version: verLine,
        installHint: spec.installHint,
      };
      break;
    }
    results.push(
      found ?? {
        id: spec.id,
        label: spec.label,
        available: false,
        command: spec.candidates[0].cmd,
        resolvedPath: null,
        version: null,
        installHint: spec.installHint,
      }
    );
  }
  return results;
}

async function enumerateSerialPorts(deps: Esp32FlashDeps): Promise<{
  source: 'pio' | 'arduino-cli' | 'dev-scan' | 'none';
  ports: DetectedSerialPort[];
}> {
  // 1. PlatformIO JSON enumeration
  const pioRes = await deps.execFile('pio', ['device', 'list', '--json-output'], { timeoutMs: 5000 });
  if (pioRes.exitCode === 0 && pioRes.stdout.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(pioRes.stdout) as Array<{
        port?: string;
        description?: string;
        hwid?: string;
      }>;
      const ports = parsed
        .filter((item) => typeof item.port === 'string' && validateSerialPort(item.port))
        .map((item) => {
          const port = item.port!;
          const desc = item.description ?? 'USB Serial Device';
          const hwid = item.hwid ?? '';
          return {
            port,
            description: desc,
            hwid,
            chipFamily: detectEsp32ChipFromHwid(hwid, desc),
          };
        });
      return { source: 'pio', ports };
    } catch {
      // fall through
    }
  }

  // 2. arduino-cli JSON fallback
  const ardRes = await deps.execFile('arduino-cli', ['board', 'list', '--format', 'json'], { timeoutMs: 5000 });
  if (ardRes.exitCode === 0 && ardRes.stdout.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(ardRes.stdout) as Array<{
        port?: { address?: string; label?: string; properties?: { pid?: string; vid?: string } };
      }>;
      const ports = parsed
        .filter((item) => item.port?.address && validateSerialPort(item.port.address))
        .map((item) => {
          const addr = item.port!.address!;
          const vid = item.port?.properties?.vid ?? '';
          const pid = item.port?.properties?.pid ?? '';
          const hwid = vid || pid ? `USB VID:PID=${vid}:${pid}` : '';
          const desc = item.port?.label ?? addr;
          return {
            port: addr,
            description: desc,
            hwid,
            chipFamily: detectEsp32ChipFromHwid(hwid, desc),
          };
        });
      return { source: 'arduino-cli', ports };
    } catch {
      // fall through
    }
  }

  // 3. Direct OS /dev scan fallback
  const scanned = deps.scanDevPorts();
  const ports = scanned
    .filter((p) => validateSerialPort(p))
    .map((p) => ({
      port: p,
      description: p.includes('ACM') ? 'USB CDC Serial' : 'USB UART Bridge',
      hwid: '',
      chipFamily: detectEsp32ChipFromHwid('', p),
    }));
  return { source: ports.length > 0 ? 'dev-scan' : 'none', ports };
}

function attachLineStream(
  child: ChildProcess,
  onLine: (stream: 'stdout' | 'stderr', line: string) => void
): void {
  const wire = (readable: NodeJS.ReadableStream | null | undefined, streamName: 'stdout' | 'stderr') => {
    if (!readable) return;
    let buf = '';
    readable.on('data', (chunk: Buffer | string) => {
      buf += chunk.toString();
      const parts = buf.split(/\r?\n/);
      buf = parts.pop() ?? '';
      for (const line of parts) onLine(streamName, line);
    });
    readable.on('end', () => {
      if (buf.length > 0) onLine(streamName, buf);
    });
  };
  wire(child.stdout, 'stdout');
  wire(child.stderr, 'stderr');
}

export function registerEsp32FlashRoutes(
  app: Express,
  rootDir = path.resolve(process.cwd()),
  depsOverride?: Partial<Esp32FlashDeps>
): void {
  const deps: Esp32FlashDeps = { ...DEFAULT_DEPS, ...depsOverride };
  const buildRoot = path.resolve(rootDir, '.build');

  // Single-flight serial monitor lock
  let activeSerial: {
    port: string;
    baud: number;
    child: ChildProcess;
    close: () => void;
  } | null = null;

  const stopActiveSerial = (targetPort?: string): boolean => {
    if (!activeSerial) return false;
    if (targetPort && activeSerial.port !== targetPort) return false;
    const prev = activeSerial;
    activeSerial = null;
    try {
      prev.close();
      prev.child.kill('SIGTERM');
    } catch {
      // ignore already exited
    }
    return true;
  };

  app.get('/api/esp32/toolchain', async (_req: Request, res: Response) => {
    try {
      const tools = await probeToolchain(deps);
      res.json({
        mode: 'LOCAL_HOST_HARDWARE',
        platform: process.platform,
        canCompile: tools.some((t) => (t.id === 'pio' || t.id === 'arduino-cli') && t.available),
        canFlash: tools.some((t) => (t.id === 'pio' || t.id === 'esptool') && t.available),
        tools,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to probe toolchain.' });
    }
  });

  app.get('/api/esp32/ports', async (_req: Request, res: Response) => {
    try {
      const result = await enumerateSerialPorts(deps);
      res.json({
        mode: 'LOCAL_HOST_HARDWARE',
        source: result.source,
        activeMonitorPort: activeSerial?.port ?? null,
        ports: result.ports,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list serial ports.' });
    }
  });

  app.post('/api/esp32/compile', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      projectId?: unknown;
      env?: unknown;
      files?: FirmwareFileInput[];
    };

    const projectId = sanitizeProjectId(body.projectId ?? 'cqnl_app');
    const env = validatePioEnv(body.env ?? 'esp32_s3_cqnl');
    if (!projectId) {
      res.status(400).json({ error: 'Invalid projectId.' });
      return;
    }
    if (!env) {
      res.status(400).json({ error: 'Invalid PlatformIO env name.' });
      return;
    }

    let projectDir = '';
    try {
      const written = writeProjectFilesSafely(buildRoot, projectId, body.files ?? []);
      projectDir = written.projectDir;
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid project files.' });
      return;
    }

    const send = initSse(res);
    send('start', { mode: 'LOCAL_HOST_HARDWARE', action: 'compile', projectId, env });

    const tools = await probeToolchain(deps);
    const pio = tools.find((t) => t.id === 'pio' && t.available);
    const arduinoCli = tools.find((t) => t.id === 'arduino-cli' && t.available);

    if (!pio && !arduinoCli) {
      send('log', {
        stream: 'stderr',
        line: 'No local ESP32 compiler found. Install PlatformIO: pip install platformio',
      });
      send('done', {
        ok: false,
        exitCode: 127,
        error: 'PlatformIO CLI (pio) or arduino-cli not found on host.',
        memory: { ram: null, flash: null },
        binaries: [],
      });
      res.end();
      return;
    }

    const cmd = pio ? pio.command : arduinoCli!.command;
    const args = pio
      ? ['run', '-e', env]
      : ['compile', '--fqbn', 'esp32:esp32:esp32s3', projectDir];

    send('log', { stream: 'stdout', line: `$ ${cmd} ${args.join(' ')}` });

    let fullOutput = '';
    const child = deps.spawn(cmd, args, { cwd: projectDir });

    req.on('close', () => {
      if (!child.killed && child.exitCode === null) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    });

    attachLineStream(child, (stream, line) => {
      fullOutput += `${line}\n`;
      send('log', { stream, line });
    });

    child.on('error', (err) => {
      send('log', { stream: 'stderr', line: err.message });
      send('done', {
        ok: false,
        exitCode: 1,
        error: err.message,
        memory: parsePioMemoryUsage(fullOutput),
        binaries: [],
      });
      res.end();
    });

    child.on('close', (code) => {
      const exitCode = code ?? 1;
      send('done', {
        ok: exitCode === 0,
        exitCode,
        memory: parsePioMemoryUsage(fullOutput),
        binaries: findBuiltBinaries(projectDir, env),
      });
      res.end();
    });
  });

  app.post('/api/esp32/flash', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      projectId?: unknown;
      env?: unknown;
      port?: unknown;
      baud?: unknown;
      eraseFlash?: unknown;
      files?: FirmwareFileInput[];
    };

    const projectId = sanitizeProjectId(body.projectId ?? 'cqnl_app');
    const env = validatePioEnv(body.env ?? 'esp32_s3_cqnl');
    const port = validateSerialPort(body.port);
    const baud = validateBaudRate(body.baud ?? 460800);
    const eraseFlash = Boolean(body.eraseFlash);

    if (!projectId) {
      res.status(400).json({ error: 'Invalid projectId.' });
      return;
    }
    if (!env) {
      res.status(400).json({ error: 'Invalid PlatformIO env name.' });
      return;
    }
    if (!port) {
      res.status(400).json({ error: 'Invalid or disallowed serial port.' });
      return;
    }
    if (!baud) {
      res.status(400).json({ error: `Invalid baud rate. Allowed: ${ALLOWED_BAUD_RATES.join(', ')}.` });
      return;
    }

    let projectDir = '';
    if (Array.isArray(body.files) && body.files.length > 0) {
      try {
        const written = writeProjectFilesSafely(buildRoot, projectId, body.files);
        projectDir = written.projectDir;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid project files.' });
        return;
      }
    } else {
      const candidate = path.resolve(buildRoot, projectId);
      if (!candidate.startsWith(buildRoot + path.sep)) {
        res.status(400).json({ error: 'Invalid project path.' });
        return;
      }
      projectDir = candidate;
    }

    // Release active serial monitor on this port prior to flashing
    const releasedMonitor = stopActiveSerial(port);

    const send = initSse(res);
    send('start', {
      mode: 'LOCAL_HOST_HARDWARE',
      action: eraseFlash ? 'erase_flash' : 'flash',
      projectId,
      env,
      port,
      baud,
      releasedMonitor,
    });

    if (releasedMonitor) {
      send('log', { stream: 'stdout', line: `Paused active serial monitor on ${port} for flashing.` });
    }

    const tools = await probeToolchain(deps);
    const pio = tools.find((t) => t.id === 'pio' && t.available);
    const esptool = tools.find((t) => t.id === 'esptool' && t.available);

    if (!pio && !esptool) {
      send('log', {
        stream: 'stderr',
        line: 'No flashing tool found. Install PlatformIO (pip install platformio) or esptool (pip install esptool).',
      });
      send('done', {
        ok: false,
        exitCode: 127,
        progress: 0,
        error: 'pio and esptool not found on host.',
      });
      res.end();
      return;
    }

    let cmd = '';
    let args: string[] = [];
    if (eraseFlash) {
      if (esptool) {
        cmd = esptool.command;
        args = ['--port', port, '--baud', String(baud), 'erase_flash'];
      } else {
        cmd = pio!.command;
        args = ['run', '-e', env, '-t', 'erase', '--upload-port', port];
      }
    } else if (pio) {
      cmd = pio.command;
      args = ['run', '-e', env, '-t', 'upload', '--upload-port', port];
    } else {
      const fwBin = path.join(projectDir, '.pio', 'build', env, 'firmware.bin');
      cmd = esptool!.command;
      args = ['--port', port, '--baud', String(baud), 'write_flash', '0x10000', fwBin];
    }

    send('log', { stream: 'stdout', line: `$ ${cmd} ${args.join(' ')}` });

    let fullOutput = '';
    let lastProgress = 0;
    const child = deps.spawn(cmd, args, { cwd: projectDir });

    req.on('close', () => {
      if (!child.killed && child.exitCode === null) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    });

    attachLineStream(child, (stream, line) => {
      fullOutput += `${line}\n`;
      const pct = parseUploadProgressPercent(line);
      if (pct !== null && pct >= lastProgress) {
        lastProgress = pct;
        send('progress', { percent: pct });
      }
      send('log', { stream, line });
    });

    child.on('error', (err) => {
      send('log', { stream: 'stderr', line: err.message });
      send('done', { ok: false, exitCode: 1, progress: lastProgress, error: err.message });
      res.end();
    });

    child.on('close', (code) => {
      const exitCode = code ?? 1;
      if (exitCode === 0) send('progress', { percent: 100 });
      send('done', {
        ok: exitCode === 0,
        exitCode,
        progress: exitCode === 0 ? 100 : lastProgress,
        memory: parsePioMemoryUsage(fullOutput),
      });
      res.end();
    });
  });

  app.get('/api/esp32/serial', async (req: Request, res: Response) => {
    const port = validateSerialPort(req.query.port);
    const baud = validateBaudRate(req.query.baud ?? 115200);
    if (!port) {
      res.status(400).json({ error: 'Invalid or disallowed serial port.' });
      return;
    }
    if (!baud) {
      res.status(400).json({ error: `Invalid baud rate. Allowed: ${ALLOWED_BAUD_RATES.join(', ')}.` });
      return;
    }

    // Enforce single-flight lock by cleanly closing previous session
    stopActiveSerial();

    const tools = await probeToolchain(deps);
    const pio = tools.find((t) => t.id === 'pio' && t.available);
    const python = tools.find((t) => t.id === 'python3' && t.available);

    const send = initSse(res);
    if (!pio && !python) {
      send('log', {
        stream: 'stderr',
        line: 'Serial monitor requires PlatformIO CLI (pio) or Python 3 (pyserial).',
      });
      send('done', { ok: false, error: 'No serial monitor binary available.' });
      res.end();
      return;
    }

    const cmd = pio ? pio.command : python!.command;
    const args = pio
      ? ['device', 'monitor', '--port', port, '--baud', String(baud), '--raw']
      : ['-m', 'serial.tools.miniterm', port, String(baud), '--raw'];

    const child = deps.spawn(cmd, args, { cwd: rootDir });
    activeSerial = {
      port,
      baud,
      child,
      close: () => {
        if (!res.writableEnded) {
          send('done', { ok: true, reason: 'closed' });
          res.end();
        }
      },
    };

    send('start', { mode: 'LOCAL_HOST_HARDWARE', port, baud, command: cmd });

    attachLineStream(child, (stream, line) => {
      send('log', { stream, line });
    });

    child.on('error', (err) => {
      send('log', { stream: 'stderr', line: err.message });
      if (activeSerial?.child === child) activeSerial = null;
      send('done', { ok: false, error: err.message });
      res.end();
    });

    child.on('close', (code) => {
      if (activeSerial?.child === child) activeSerial = null;
      send('done', { ok: (code ?? 0) === 0, exitCode: code ?? 0 });
      res.end();
    });

    req.on('close', () => {
      if (activeSerial?.child === child) {
        stopActiveSerial(port);
      }
    });
  });

  app.post('/api/esp32/serial', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { data?: unknown };
    if (typeof body.data !== 'string') {
      res.status(400).json({ error: 'Field "data" must be a string.' });
      return;
    }
    if (!activeSerial || !activeSerial.child.stdin || activeSerial.child.stdin.destroyed) {
      res.status(409).json({ error: 'No active serial monitor connection.' });
      return;
    }
    const payload = body.data.endsWith('\n') ? body.data : `${body.data}\n`;
    activeSerial.child.stdin.write(payload, 'utf8');
    res.json({ ok: true, port: activeSerial.port, bytes: Buffer.byteLength(payload, 'utf8') });
  });

  app.delete('/api/esp32/serial', (_req: Request, res: Response) => {
    const closed = stopActiveSerial();
    res.json({ ok: true, closed });
  });
}
