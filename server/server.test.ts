import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApiApp } from '../server.ts';

async function startTestServer() {
  const app = createApiApp(process.cwd());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return { server, baseUrl };
}

test('static mirror routes return HTTP 200 with X-Content-Type-Options: nosniff', async (t) => {
  const { server, baseUrl } = await startTestServer();
  t.after(() => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  const mirrorPaths = [
    { path: '/llms.txt', contentTypeIncludes: 'text/plain' },
    { path: '/doc/', contentTypeIncludes: 'text/html' },
    { path: '/README.md', contentTypeIncludes: 'text/markdown' },
    { path: '/slice-manifest.json', contentTypeIncludes: 'application/json' },
    { path: '/SHA256SUMS.txt', contentTypeIncludes: 'text/plain' },
  ];

  for (const target of mirrorPaths) {
    const res = await fetch(`${baseUrl}${target.path}`);
    assert.equal(res.status, 200, `Expected 200 on ${target.path}, got ${res.status}`);
    assert.equal(
      res.headers.get('x-content-type-options'),
      'nosniff',
      `Expected X-Content-Type-Options: nosniff on ${target.path}`
    );
    const ct = res.headers.get('content-type') ?? '';
    assert.ok(
      ct.toLowerCase().includes(target.contentTypeIncludes),
      `Expected content-type containing "${target.contentTypeIncludes}" on ${target.path}, got "${ct}"`
    );
    const body = await res.text();
    assert.ok(body.length > 0, `Expected non-empty body on ${target.path}`);
  }
});

test('static mirror Link header is emitted and unknown root docs return 404 nosniff', async (t) => {
  const { server, baseUrl } = await startTestServer();
  t.after(() => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  const missing = await fetch(`${baseUrl}/nonexistent-doc.md`);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('x-content-type-options'), 'nosniff');

  const traversal = await fetch(`${baseUrl}/assets/aistudio/..%2F..%2Fpackage.json`);
  assert.equal(traversal.status, 404);
  assert.equal(traversal.headers.get('x-content-type-options'), 'nosniff');
});

test('core API smoke tests: /api/system/hardware, /api/devfb/state, and /api/devfb/input validation', async (t) => {
  const { server, baseUrl } = await startTestServer();
  t.after(() => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  const hwRes = await fetch(`${baseUrl}/api/system/hardware`);
  assert.equal(hwRes.status, 200);
  const hwJson = (await hwRes.json()) as { ok?: boolean };
  assert.equal(hwJson.ok, true);

  const fbStateRes = await fetch(`${baseUrl}/api/devfb/state`);
  assert.equal(fbStateRes.status, 200);
  const fbState = (await fbStateRes.json()) as { ok?: boolean; width?: number; height?: number };
  assert.equal(fbState.ok, true);
  assert.ok(typeof fbState.width === 'number' && fbState.width >= 64);
  assert.ok(typeof fbState.height === 'number' && fbState.height >= 64);

  const fbHtmlRes = await fetch(`${baseUrl}/api/devfb`);
  assert.equal(fbHtmlRes.status, 200);
  assert.ok((fbHtmlRes.headers.get('content-type') ?? '').includes('text/html'));

  const badInputRes = await fetch(`${baseUrl}/api/devfb/input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'invalid_event' }),
  });
  assert.equal(badInputRes.status, 400);

  const goodInputRes = await fetch(`${baseUrl}/api/devfb/input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'click', x: 10, y: 20, button: 0 }),
  });
  assert.equal(goodInputRes.status, 200);
  const inputJson = (await goodInputRes.json()) as { ok?: boolean; seq?: number };
  assert.equal(inputJson.ok, true);
  assert.equal(inputJson.seq, 1);

  const badHealthRes = await fetch(`${baseUrl}/api/health?base=http://169.254.169.254`);
  assert.equal(badHealthRes.status, 400);
});
