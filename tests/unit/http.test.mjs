import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { HTTP_LIMITS, INSTANCE_HEADER, ROUTES } from '../../.cache/node/contracts/protocol.js';
import { AppError } from '../../.cache/node/server/errors.js';
import { createHttpServer } from '../../.cache/node/server/http.js';

let directory, server, origin;
before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'flowslate-http-'));
  await writeFile(path.join(directory, 'index.html'), '<h1>static fixture</h1>');
  server = createHttpServer({ webRoot: directory });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(directory, { recursive: true, force: true });
});
const post = (body, headers = {}) =>
  fetch(origin + ROUTES.inspect, {
    method: 'POST',
    body,
    headers: { Origin: origin, 'Content-Type': 'text/plain;charset=UTF-8', ...headers },
  });
test('real local HTTP request reaches actual core logic', async () => {
  const response = await post(
    JSON.stringify({
      $schema: 's',
      contentVersion: '1',
      triggers: { Start: {} },
      actions: { End: {} },
      unknown: { keep: 'data' },
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, summary: { triggers: 1, actions: 1 } });
});
test('invalid document stays a useful inspection result', async () => {
  assert.deepEqual(await (await post('{')).json(), { ok: false, issue: 'INVALID_JSON' });
});
test('rejects foreign origin and foreign Host', async () => {
  assert.equal((await post('{}', { Origin: 'https://outside.invalid' })).status, 403);
  const status = await new Promise((resolve, reject) => {
    const request = httpRequest(origin, { headers: { Host: 'outside.invalid' } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on('error', reject);
    request.end();
  });
  assert.equal(status, 403);
});
test('requires plain UTF-8 source rather than a lossy document DTO', async () => {
  assert.equal((await post('{}', { 'Content-Type': 'application/json' })).status, 415);
  assert.equal((await post(Buffer.from([0xff]))).status, 400);
});
test('bounded body returns a visible error, not a connection reset', async () => {
  const response = await post('x'.repeat(HTTP_LIMITS.definitionBytes + 1));
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: 'REQUEST_TOO_LARGE' });
});
test('static files have a production policy and no source-directory fallback', async () => {
  const response = await fetch(origin);
  assert.equal(await response.text(), '<h1>static fixture</h1>');
  assert.match(response.headers.get('content-security-policy'), /connect-src 'self'/);
  for (const resource of [
    '/src/core/definition.ts',
    '/api/missing',
    '/route-not-found',
    '/%2e%2e%2fprivate',
  ]) {
    assert.equal((await fetch(origin + resource)).status, 404, resource);
  }
});
test('unsupported method is refused', async () => {
  assert.equal((await fetch(origin + ROUTES.inspect)).status, 405);
  assert.equal((await fetch(origin + ROUTES.health, { method: 'POST' })).status, 405);
  assert.equal((await fetch(origin + ROUTES.exit)).status, 405);
});
test('health identifies the application without claiming release acceptance', async () => {
  assert.deepEqual(await (await fetch(origin + ROUTES.health)).json(), {
    status: 'ready',
    application: 'FlowSlate',
  });
});

test('server diagnostics are one-line ASCII and exclude request and upstream secrets', async () => {
  const secret = 'Bearer sensitive-token user@example.test CorporateFlow {"definition":"secret"}';
  let cause = new AppError('INVENTORY_INVALID', 502, {
    source: 'flow-rp',
    reason: 'invalid-schema',
    path: [0, 'properties', secret],
    upstreamStatus: 429,
  });
  const runtime = createHttpServer({
    webRoot: directory,
    api: {
      [ROUTES.flows]: {
        method: 'GET',
        handle: async () => {
          throw cause;
        },
      },
    },
  });
  runtime.listen(0, '127.0.0.1');
  await once(runtime, 'listening');
  const base = `http://127.0.0.1:${runtime.address().port}`;
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.join(' '));
  try {
    let response = await fetch(`${base}${ROUTES.flows}?secret=${encodeURIComponent(secret)}`, {
      headers: { Authorization: secret },
    });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'INVENTORY_INVALID' });
    cause = new Error(secret);
    response = await fetch(`${base}${ROUTES.flows}`);
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: 'INTERNAL_ERROR' });
    cause = new AppError('CLI_FAILED', 400, {
      source: secret,
      reason: secret,
      path: secret,
      upstreamStatus: secret,
    });
    response = await fetch(`${base}${ROUTES.flows}`);
    assert.equal(response.status, 400);
    assert.equal(lines.length, 3);
    assert.match(
      lines[0],
      /^FlowSlate error code=INVENTORY_INVALID status=502 source=flow-rp reason=invalid-schema path=\[\]\.properties\.\* upstreamStatus=429$/,
    );
    assert.match(lines[1], /^FlowSlate error code=INTERNAL_ERROR status=500$/);
    for (const line of lines) {
      assert.match(line, /^[\x20-\x7e]+$/);
      for (const fragment of [
        'sensitive-token',
        'user@example',
        'CorporateFlow',
        'definition',
        'Bearer',
      ])
        assert.ok(!line.includes(fragment));
    }
  } finally {
    console.error = original;
    runtime.closeAllConnections();
    await new Promise((resolve) => runtime.close(resolve));
  }
});

test('exit confirms the current instance, closes once and rejects a stale client after restart', async (t) => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let uploads = 0;
  const runtime = () =>
    createHttpServer({
      webRoot: directory,
      api: {
        [ROUTES.upload]: {
          method: 'POST',
          handle: async () => {
            uploads++;
            started.resolve();
            await release.promise;
            return { saved: true };
          },
        },
      },
    });
  const launch = async (instance, port = 0) => {
    instance.listen(port, '127.0.0.1');
    await once(instance, 'listening');
    t.after(async () => {
      release.resolve();
      if (!instance.listening) return;
      instance.closeAllConnections();
      await new Promise((resolve) => instance.close(resolve));
    });
    return instance.address().port;
  };
  const first = runtime();
  const port = await launch(first);
  const base = `http://127.0.0.1:${port}`;
  const health = await fetch(base + ROUTES.health);
  const firstId = health.headers.get(INSTANCE_HEADER);
  assert.ok(firstId);
  await health.json();
  const send = (route, body, headers) =>
    fetch(base + route, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { Origin: base, 'Content-Type': 'application/json', ...headers },
    });
  const confirm = { confirm: true };
  const current = { [INSTANCE_HEADER]: firstId };
  for (const [body, headers, status, error] of [
    [confirm, {}, 409, 'SESSION_CHANGED'],
    [confirm, { ...current, Origin: 'https://outside.invalid' }, 403, 'ORIGIN_REJECTED'],
    [confirm, { ...current, 'Content-Type': 'text/plain' }, 415, 'REQUEST_INVALID'],
    [{ confirm: false }, current, 400, 'REQUEST_INVALID'],
    [{ ...confirm, extra: true }, current, 400, 'REQUEST_INVALID'],
  ]) {
    const reply = await send(ROUTES.exit, body, headers);
    assert.equal(reply.status, status);
    assert.equal(reply.headers.get(INSTANCE_HEADER), firstId);
    assert.deepEqual(await reply.json(), { error });
  }

  const upload = send(ROUTES.upload, {}, current);
  await started.promise;
  const busy = await send(ROUTES.exit, confirm, current);
  assert.equal(busy.status, 409);
  assert.deepEqual(await busy.json(), { error: 'AUTH_BUSY' });
  release.resolve();
  assert.deepEqual(await (await upload).json(), { saved: true });

  const closed = once(first, 'close');
  const attempts = await Promise.allSettled(
    [confirm, confirm].map((body) => send(ROUTES.exit, body, current)),
  );
  const accepted = attempts.filter(
    (attempt) => attempt.status === 'fulfilled' && attempt.value.status === 200,
  );
  assert.equal(accepted.length, 1);
  assert.deepEqual(await accepted[0].value.json(), { ok: true });
  await closed;
  assert.equal(first.listening, false);

  const second = runtime();
  await launch(second, port);
  const stale = await send(ROUTES.upload, {}, current);
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { error: 'SESSION_CHANGED' });
  assert.equal(uploads, 1);
  const restarted = await fetch(base + ROUTES.health);
  const secondId = restarted.headers.get(INSTANCE_HEADER);
  assert.ok(secondId);
  assert.notEqual(secondId, firstId);
  assert.equal(stale.headers.get(INSTANCE_HEADER), secondId);
  assert.deepEqual(await restarted.json(), { status: 'ready', application: 'FlowSlate' });
});

test('onOrphanedLogin fires only when a login client disconnects before completion', async (t) => {
  const loginEntered = Promise.withResolvers();
  const loginRelease = Promise.withResolvers();
  let orphanedCalls = 0;
  let currentRelease = loginRelease;
  let currentEntered = loginEntered;
  const runtime = createHttpServer({
    webRoot: directory,
    onOrphanedLogin: () => {
      orphanedCalls += 1;
    },
    api: {
      [ROUTES.login]: {
        method: 'POST',
        handle: async () => {
          currentEntered.resolve();
          await currentRelease.promise;
          return { tenantId: null, account: null };
        },
      },
    },
  });
  let activeSocket;
  runtime.on('connection', (socket) => {
    activeSocket = socket;
  });
  runtime.listen(0, '127.0.0.1');
  await once(runtime, 'listening');
  t.after(async () => {
    currentRelease.resolve();
    runtime.closeAllConnections();
    await new Promise((resolve) => runtime.close(resolve));
  });
  const base = `http://127.0.0.1:${runtime.address().port}`;
  const normalRequest = fetch(base + ROUTES.login, {
    method: 'POST',
    body: JSON.stringify({ confirm: true }),
    headers: { Origin: base, 'Content-Type': 'application/json' },
  });
  await currentEntered.promise;
  currentRelease.resolve();
  const normal = await normalRequest;
  assert.equal(normal.status, 200);
  assert.equal(orphanedCalls, 0);

  currentEntered = Promise.withResolvers();
  currentRelease = Promise.withResolvers();
  const abort = new AbortController();
  const abortedRequest = fetch(base + ROUTES.login, {
    method: 'POST',
    body: JSON.stringify({ confirm: true }),
    headers: { Origin: base, 'Content-Type': 'application/json' },
    signal: abort.signal,
  }).catch(() => {});
  await currentEntered.promise;
  const socketClosed = once(activeSocket, 'close');
  abort.abort();
  await abortedRequest;
  await socketClosed;
  currentRelease.resolve();
  for (let i = 0; i < 20 && orphanedCalls === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.equal(orphanedCalls, 1);
});
