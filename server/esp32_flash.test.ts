import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import express from 'express';
import {
  detectEsp32ChipFromHwid,
  parsePioMemoryUsage,
  parseUploadProgressPercent,
  registerEsp32FlashRoutes,
  sanitizeProjectId,
  validateBaudRate,
  validatePioEnv,
  validateSerialPort,
  writeProjectFilesSafely,
  type Esp32FlashDeps,
} from './routes/esp32_flash.ts';

function createMockChild(lines: { stdout?: string[]; stderr?: string[]; exitCode?: number }) {
  const child = new EventEmitter() as ReturnType<Esp32FlashDeps['spawn']>;
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const stdin = new PassThrough();
  (child as unknown as Record<string, unknown>).stdout = stdout;
  (child as unknown as Record<string, unknown>).stderr = stderr;
  (child as unknown as Record<string, unknown>).stdin = stdin;
  (child as unknown as Record<string, unknown>).killed = false;
  (child as unknown as Record<string, unknown>).exitCode = null;
  (child as unknown as Record<string, unknown>).kill = () => {
    (child as unknown as Record<string, unknown>).killed = true;
    return true;
  };
  queueMicrotask(() => {
    for (const ln of lines.stdout ?? []) stdout.write(`${ln}\n`);
    for (const ln of lines.stderr ?? []) stderr.write(`${ln}\n`);
    stdout.end();
    stderr.end();
    (child as unknown as Record<string, unknown>).exitCode = lines.exitCode ?? 0;
    child.emit('close', lines.exitCode ?? 0);
  });
  return child;
}

function makeMockDeps(overrides?: Partial<Esp32FlashDeps>): Esp32FlashDeps {
  return {
    execFile: async (cmd, args) => {
      if (cmd === 'which' && args[0] === 'pio') return { stdout: '/usr/bin/pio\n', stderr: '', exitCode: 0 };
      if (cmd === 'which' && args[0] === 'esptool.py') return { stdout: '/usr/bin/esptool.py\n', stderr: '', exitCode: 0 };
      if (cmd === 'pio' && args[0] === '--version') return { stdout: 'PlatformIO Core, version 6.1.15\n', stderr: '', exitCode: 0 };
      if (cmd === 'esptool.py' && args[0] === 'version') return { stdout: 'esptool.py v4.7.0\n', stderr: '', exitCode: 0 };
      if (cmd === 'pio' && args[0] === 'device' && args[1] === 'list') {
        return {
          stdout: JSON.stringify([
            {
              port: '/dev/ttyACM0',
              description: 'USB JTAG/serial debug unit',
              hwid: 'USB VID:PID=303A:1001 SER=AA:BB',
            },
          ]),
          stderr: '',
          exitCode: 0,
        };
      }
      return { stdout: '', stderr: 'not found', exitCode: 1 };
    },
    spawn: () =>
      createMockChild({
        stdout: [
          'RAM:   [=         ]  12.5% (used 40960 bytes from 327680 bytes)',
          'Flash: [===       ]  28.0% (used 367001 bytes from 1310720 bytes)',
          'Writing at 0x00010000... (50 %)',
          'Writing at 0x00040000... (100 %)',
        ],
        exitCode: 0,
      }),
    scanDevPorts: () => ['/dev/ttyUSB0'],
    existsSync: () => false,
    ...overrides,
  };
}

async function startFlashTestServer(tmpRoot: string, deps?: Partial<Esp32FlashDeps>) {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  registerEsp32FlashRoutes(app, tmpRoot, makeMockDeps(deps));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

test('strict validators reject shell metacharacters, traversal, and invalid baud rates', () => {
  assert.equal(validateSerialPort('/dev/ttyUSB0'), '/dev/ttyUSB0');
  assert.equal(validateSerialPort('/dev/ttyACM1'), '/dev/ttyACM1');
  assert.equal(validateSerialPort('/dev/cu.usbmodem101'), '/dev/cu.usbmodem101');
  assert.equal(validateSerialPort('COM3'), 'COM3');
  assert.equal(validateSerialPort('/dev/ttyUSB0; rm -rf /'), null);
  assert.equal(validateSerialPort('../../etc/passwd'), null);

  assert.equal(validatePioEnv('esp32_s3_cqnl'), 'esp32_s3_cqnl');
  assert.equal(validatePioEnv('bad env; ls'), null);
  assert.equal(sanitizeProjectId('my_node-1'), 'my_node-1');
  assert.equal(sanitizeProjectId('../escape'), null);
  assert.equal(validateBaudRate(115200), 115200);
  assert.equal(validateBaudRate(921600), 921600);
  assert.equal(validateBaudRate(12345), null);
});

test('writeProjectFilesSafely confines writes and rejects traversal and bad extensions', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cqnl-build-test-'));
  try {
    const res = writeProjectFilesSafely(tmp, 'demo_proj', [
      { path: 'platformio.ini', content: '[env:esp32_s3_cqnl]' },
      { path: 'src/main.cpp', content: 'int main() { return 0; }' },
    ]);
    assert.equal(res.writtenCount, 2);
    assert.ok(fs.existsSync(path.join(res.projectDir, 'src/main.cpp')));

    assert.throws(() =>
      writeProjectFilesSafely(tmp, 'demo_proj', [{ path: '../evil.cpp', content: 'x' }])
    );
    assert.throws(() =>
      writeProjectFilesSafely(tmp, 'demo_proj', [{ path: 'run.sh', content: 'echo hi' }])
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('memory, upload progress, and HWID parsers handle PlatformIO/esptool output', () => {
  const mem = parsePioMemoryUsage(
    'RAM:   [=         ]  11.4% (used 37355 bytes from 327680 bytes)\nFlash: [===       ]  25.2% (used 330301 bytes from 1310720 bytes)'
  );
  assert.equal(mem.ram?.percent, 11.4);
  assert.equal(mem.flash?.usedBytes, 330301);
  assert.equal(parseUploadProgressPercent('Writing at 0x00020000... (67 %)'), 67);
  assert.equal(parseUploadProgressPercent('no progress'), null);
  assert.equal(detectEsp32ChipFromHwid('USB VID:PID=303A:1001'), 'ESP32-S3 (Native USB)');
  assert.equal(detectEsp32ChipFromHwid('USB VID:PID=10C4:EA60'), 'ESP32 / CP210x UART');
});

test('/api/esp32/* toolchain, ports, compile SSE, and flash SSE work with mocked spawn', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cqnl-flash-api-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const { server, baseUrl } = await startFlashTestServer(tmp);
  t.after(() => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  const tcRes = await fetch(`${baseUrl}/api/esp32/toolchain`);
  assert.equal(tcRes.status, 200);
  const tc = (await tcRes.json()) as { mode: string; canCompile: boolean; canFlash: boolean };
  assert.equal(tc.mode, 'LOCAL_HOST_HARDWARE');
  assert.equal(tc.canCompile, true);
  assert.equal(tc.canFlash, true);

  const ptRes = await fetch(`${baseUrl}/api/esp32/ports`);
  assert.equal(ptRes.status, 200);
  const pt = (await ptRes.json()) as { ports: Array<{ port: string; chipFamily: string }> };
  assert.equal(pt.ports[0]?.port, '/dev/ttyACM0');
  assert.equal(pt.ports[0]?.chipFamily, 'ESP32-S3 (Native USB)');

  // Reject invalid port injection
  const badFlash = await fetch(`${baseUrl}/api/esp32/flash`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: 'app', env: 'esp32_s3_cqnl', port: '/dev/ttyUSB0;id', baud: 460800 }),
  });
  assert.equal(badFlash.status, 400);

  // Compile SSE stream
  const cmpRes = await fetch(`${baseUrl}/api/esp32/compile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectId: 'test_node',
      env: 'esp32_s3_cqnl',
      files: [{ path: 'platformio.ini', content: '[env:esp32_s3_cqnl]' }],
    }),
  });
  assert.equal(cmpRes.status, 200);
  const cmpBody = await cmpRes.text();
  assert.ok(cmpBody.includes('event: done'));
  assert.ok(cmpBody.includes('"ok":true'));
  assert.ok(cmpBody.includes('"percent":12.5'));

  // Flash SSE stream
  const flRes = await fetch(`${baseUrl}/api/esp32/flash`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectId: 'test_node',
      env: 'esp32_s3_cqnl',
      port: '/dev/ttyACM0',
      baud: 460800,
      files: [{ path: 'platformio.ini', content: '[env:esp32_s3_cqnl]' }],
    }),
  });
  assert.equal(flRes.status, 200);
  const flBody = await flRes.text();
  assert.ok(flBody.includes('event: progress'));
  assert.ok(flBody.includes('"percent":50'));
  assert.ok(flBody.includes('"percent":100'));
});
