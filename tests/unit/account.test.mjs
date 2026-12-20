import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { cliInvocation, createCli } from '../../.cache/node/server/auth/azure-cli.js';
import { accountKey, createSession } from '../../.cache/node/server/auth/session.js';
import { loadTenant, saveTenant } from '../../.cache/node/server/auth/settings.js';
import { AppError } from '../../.cache/node/server/errors.js';
import { createReader } from '../../.cache/node/server/microsoft/reads.js';

const tenantId = '11111111-1111-1111-1111-111111111111';
const objectId = '22222222-2222-2222-2222-222222222222';
const account = { tenantId, user: { name: 'person@example.test' } };
const token = (oid = objectId, exp) =>
  `test.${Buffer.from(JSON.stringify({ tid: tenantId, oid, exp })).toString('base64url')}.test`;
const resource = 'https://one.test';

function tokenFixture(exp) {
  let user = account.user.name;
  let tokenCalls = 0;
  const session = createSession({
    tenantId,
    save: async () => {},
    run: async (args) => {
      if (args[0] === 'logout') {
        user = '';
        return null;
      }
      if (!user) throw new AppError('CLI_FAILED');
      if (args[1] === 'get-access-token') {
        tokenCalls += 1;
        return { accessToken: `${token(objectId, exp)}-${tokenCalls}` };
      }
      return { tenantId, user: { name: user } };
    },
  });
  return {
    session,
    readToken: () => session.withSession((context) => context.token(resource)),
    tokenCalls: () => tokenCalls,
    switchUser: (name) => {
      user = name;
    },
  };
}

test('concurrent sessions share pending account and resource reads', async () => {
  const accountGate = Promise.withResolvers();
  const tokenGate = Promise.withResolvers();
  const bothReading = Promise.withResolvers();
  let accountCalls = 0;
  let tokenCalls = 0;
  let readers = 0;
  const accessToken = token(objectId, Date.now() / 1000 + 3600);
  const session = createSession({
    tenantId,
    save: async () => {},
    run: async (args) => {
      if (args[1] === 'show') {
        accountCalls += 1;
        await accountGate.promise;
        return account;
      }
      tokenCalls += 1;
      await tokenGate.promise;
      return { accessToken };
    },
  });
  const read = () =>
    session.withSession((context) => {
      const pending = context.token(resource);
      readers += 1;
      if (readers === 2) bothReading.resolve();
      return pending;
    });
  const results = Promise.all([read(), read()]);
  const initialAccountCalls = accountCalls;
  accountGate.resolve();
  await bothReading.promise;
  const pendingTokenCalls = tokenCalls;
  tokenGate.resolve();
  assert.deepEqual(await results, [accessToken, accessToken]);
  assert.equal(initialAccountCalls, 1);
  assert.equal(pendingTokenCalls, 1);
  const overlappingAccountCalls = accountCalls;
  await session.status();
  assert.equal(accountCalls, overlappingAccountCalls + 1);
});

test('read token reuse expires at the account boundary and bypasses exclusive sessions', async () => {
  const f = tokenFixture(Date.now() / 1000 + 3600);
  const first = await f.readToken();
  assert.equal(await f.readToken(), first);
  assert.equal(f.tokenCalls(), 1);
  const written = await f.session.withSession(async (context) => {
    const bearer = await context.token(resource);
    assert.equal(await context.token(resource), bearer);
    return bearer;
  }, true);
  assert.notEqual(written, first);
  assert.equal(f.tokenCalls(), 2);
  assert.equal(await f.readToken(), first);

  f.switchUser('other@example.test');
  assert.notEqual(await f.readToken(), first);
  f.switchUser(account.user.name);
  const returned = await f.readToken();
  assert.notEqual(returned, first);
  assert.equal(f.tokenCalls(), 4);

  await f.session.logout();
  await assert.rejects(f.readToken(), { code: 'AUTH_REQUIRED' });
  f.switchUser(account.user.name);
  assert.notEqual(await f.readToken(), returned);
  assert.equal(f.tokenCalls(), 5);
});

test('near-expiry tokens are fetched again on the next read', async () => {
  const f = tokenFixture(Date.now() / 1000 + 60);
  assert.notEqual(await f.readToken(), await f.readToken());
  assert.equal(f.tokenCalls(), 2);
});

test('a token call already in flight cannot refill the cache after invalidation', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const accessToken = token(objectId, Date.now() / 1000 + 3600);
  let calls = 0;
  const session = createSession({
    tenantId,
    save: async () => {},
    run: async (args) => {
      if (args[1] === 'show') return account;
      calls += 1;
      const request = calls;
      if (request === 1) {
        started.resolve();
        await release.promise;
      }
      return { accessToken: `${accessToken}-${request}` };
    },
  });
  const read = () => session.withSession((context) => context.token(resource));
  const old = read();
  await started.promise;
  assert.equal(await session.withSession((context) => context.invalidateToken(resource)), false);
  const restarted = Promise.withResolvers();
  const next = session.withSession((context) => {
    const pending = context.token(resource);
    restarted.resolve();
    return pending;
  });
  await restarted.promise;
  release.resolve();
  const current = await next;
  assert.notEqual(await old, current);
  assert.equal(await read(), current);
  assert.equal(calls, 2);
});

test('reader refreshes a rejected cached token only once and never retries an uncached 401', async () => {
  for (const [exp, recover, expectedCalls] of [
    [Date.now() / 1000 + 3600, true, 2],
    [Date.now() / 1000 + 3600, false, 2],
    [undefined, false, 1],
  ]) {
    const f = tokenFixture(exp);
    const rejected = await f.readToken();
    const headers = [];
    const reader = createReader(async (_, options) => {
      headers.push(options.headers.Authorization);
      return recover && headers.length === 2
        ? Response.json({ ok: true })
        : new Response(null, { status: 401 });
    });
    const result = f.session.withSession((context) => reader.json(resource, context, resource));
    if (recover) assert.deepEqual(await result, { ok: true });
    else await assert.rejects(result, { code: 'AUTH_REQUIRED', status: 401 });
    assert.equal(headers.length, expectedCalls);
    assert.equal(f.tokenCalls(), 2);
    if (exp) {
      assert.equal(headers[0], `Bearer ${rejected}`);
      assert.notEqual(headers[1], headers[0]);
    }
    if (recover) assert.equal(`Bearer ${await f.readToken()}`, headers[1]);
  }
});

test('parallel 401s on a cached resource share one refresh and exclusive 401s never retry or evict cache', async () => {
  const f = tokenFixture(Date.now() / 1000 + 3600);
  const stale = await f.readToken();
  const bothInitial = Promise.withResolvers();
  const headers = [];
  const reader = createReader(async (_, options) => {
    const auth = options.headers.Authorization;
    headers.push(auth);
    if (auth === `Bearer ${stale}`) {
      if (headers.length === 2) bothInitial.resolve();
      await bothInitial.promise;
      return new Response(null, { status: 401 });
    }
    return Response.json({ ok: auth });
  });
  const results = await f.session.withSession((context) =>
    Promise.all([
      reader.json(`${resource}/a`, context, resource),
      reader.json(`${resource}/b`, context, resource),
    ]),
  );
  assert.equal(f.tokenCalls(), 2);
  const fresh = await f.readToken();
  assert.notEqual(fresh, stale);
  assert.equal(f.tokenCalls(), 2);
  assert.deepEqual(results, [{ ok: `Bearer ${fresh}` }, { ok: `Bearer ${fresh}` }]);

  let exclusiveAttempts = 0;
  const exclusiveReader = createReader(async () => {
    exclusiveAttempts += 1;
    return new Response(null, { status: 401 });
  });
  await assert.rejects(
    f.session.withSession((context) => exclusiveReader.json(resource, context, resource), true),
    { code: 'AUTH_REQUIRED', status: 401 },
  );
  assert.equal(exclusiveAttempts, 1);
  assert.equal(f.tokenCalls(), 3);
  assert.equal(await f.readToken(), fresh);
  assert.equal(f.tokenCalls(), 3);
});

test('post-operation account checks ignore overlapping pre-switch account reads', async () => {
  let user = account.user.name;
  let showCalls = 0;
  const overlappingStarted = Promise.withResolvers();
  const releaseOverlapping = Promise.withResolvers();
  const session = createSession({
    tenantId,
    save: async () => {},
    run: async (args) => {
      if (args[1] === 'get-access-token') return { accessToken: token() };
      showCalls += 1;
      if (showCalls === 2) {
        const snapshot = user;
        overlappingStarted.resolve();
        await releaseOverlapping.promise;
        return { tenantId, user: { name: snapshot } };
      }
      return { tenantId, user: { name: user } };
    },
  });
  let overlapping;
  await assert.rejects(
    session.withSession(async () => {
      overlapping = session.status();
      await overlappingStarted.promise;
      user = 'other@example.test';
      return 'stale-data';
    }),
    { code: 'SESSION_CHANGED' },
  );
  releaseOverlapping.resolve();
  assert.equal((await overlapping).account.name, account.user.name);
  assert.equal(showCalls, 3);
});

test('first-run detection never assumes a subscription and only confirms its own proposal', async () => {
  const calls = [];
  let saved;
  const session = createSession({
    tenantId: null,
    save: async (id) => {
      saved = id;
    },
    run: async (args) => {
      calls.push(args);
      return args[0] === 'account' ? account : [];
    },
  });
  assert.deepEqual(await session.status(), { tenantId: null, account: null });
  assert.deepEqual(calls, []);
  await assert.rejects(session.confirm(tenantId), { code: 'SETUP_NOT_PROPOSED' });
  assert.deepEqual(await session.detect(), { tenantId, label: account.user.name });
  assert.deepEqual(calls[0], ['login', '--allow-no-subscriptions']);
  assert.equal((await session.confirm(tenantId)).account.name, account.user.name);
  assert.equal(saved, tenantId);
  await session.login();
  assert.ok(
    calls.some((args) => args.join(' ') === `login --allow-no-subscriptions --tenant ${tenantId}`),
  );
});

test('email lookup sends only a domain to the fixed Microsoft authority', async () => {
  const calls = [];
  const session = createSession({
    tenantId: null,
    save: async () => {},
    run: async () => account,
    fetchImpl: async (url, options) => {
      calls.push([url, options]);
      return Response.json({ issuer: `https://login.microsoftonline.com/${tenantId}/v2.0` });
    },
  });
  assert.deepEqual(await session.resolveEmail('private@example.test'), {
    tenantId,
    label: 'example.test',
  });
  assert.equal(
    calls[0][0],
    'https://login.microsoftonline.com/example.test/v2.0/.well-known/openid-configuration',
  );
  assert.equal(calls[0][1].redirect, 'error');
  assert.equal(calls[0][1].headers, undefined);
});

test('CLI failure is not leaked and setup save failure does not complete setup', async () => {
  const failed = createSession({
    tenantId: null,
    save: async () => {},
    run: async () => {
      throw new AppError('CLI_FAILED');
    },
  });
  await assert.rejects(failed.detect(), { code: 'CLI_FAILED' });
  const session = createSession({
    tenantId: null,
    run: async () => account,
    save: async () => {
      throw new AppError('CONFIG_SAVE_FAILED');
    },
  });
  await session.detect();
  await assert.rejects(session.confirm(tenantId), { code: 'CONFIG_SAVE_FAILED' });
  assert.equal((await session.status()).tenantId, null);
});

test('a switched account, mixed resource identities and logout invalidate in-flight reads', async () => {
  let current = account;
  let oid = objectId;
  const session = createSession({
    tenantId,
    save: async () => {},
    run: async (args) => {
      if (args[1] === 'get-access-token') return { accessToken: token(oid) };
      return current;
    },
  });
  await assert.rejects(
    session.withSession(async () => {
      current = { ...account, user: { name: 'other@example.test' } };
      return 'old data';
    }),
    { code: 'SESSION_CHANGED' },
  );
  current = account;
  await assert.rejects(
    session.withSession(async (context) => {
      await context.token('https://one.test');
      oid = tenantId;
      await context.token('https://two.test');
    }),
    { code: 'SESSION_CHANGED' },
  );
  await assert.rejects(
    session.withSession(async () => {
      await session.logout();
      return 'old data';
    }),
    { code: 'SESSION_CHANGED' },
  );
  assert.equal(
    accountKey({ tenantId, name: 'PERSON@example.test' }),
    `${tenantId}:person@example.test`,
  );
});

test('concurrent account mutations fail visibly rather than racing setup', async () => {
  let finish;
  const wait = new Promise((resolve) => {
    finish = resolve;
  });
  const session = createSession({
    tenantId: null,
    save: async () => {},
    run: async (args) => {
      if (args[0] === 'login') await wait;
      return account;
    },
  });
  const first = session.detect();
  await assert.rejects(session.detect(), { code: 'AUTH_BUSY' });
  finish();
  await first;
});

test('tenant settings persist only the validated tenant and malformed settings fail visibly', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'FlowSlate settings '));
  try {
    const file = path.join(directory, '.local/settings.json');
    assert.equal(await loadTenant(file), null);
    await saveTenant(file, tenantId);
    assert.equal(await loadTenant(file), tenantId);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { tenantId });
    await writeFile(file, '{');
    await assert.rejects(loadTenant(file), { code: 'CONFIG_INVALID' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('CLI telemetry settings are child-only and executable paths remain separate arguments', () => {
  const env = {
    SystemRoot: 'C:\\Windows',
    AZURE_CORE_COLLECT_TELEMETRY: 'true',
    FLOWSLATE_AZ: 'C:\\Program Files\\Azure CLI\\az.cmd',
  };
  const invocation = cliInvocation(['login', '--allow-no-subscriptions'], 'C:\\Flow Slate', env);
  assert.equal(invocation.env.AZURE_CORE_COLLECT_TELEMETRY, 'false');
  assert.equal(invocation.env.AZURE_LOGGING_ENABLE_LOG_FILE, 'false');
  assert.equal(env.AZURE_CORE_COLLECT_TELEMETRY, 'true');
  assert.equal(invocation.args.at(-1), path.join('C:\\Flow Slate', 'scripts/run-az.ps1'));
  assert.deepEqual(JSON.parse(invocation.env.FLOWSLATE_AZ_ARGS), [
    'login',
    '--allow-no-subscriptions',
  ]);
});

test('real Windows PowerShell wrapper executes a CLI path containing spaces', {
  skip: process.platform !== 'win32',
}, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'FlowSlate CLI spaces '));
  try {
    await mkdir(path.join(directory, 'scripts'));
    await cp('scripts/run-az.ps1', path.join(directory, 'scripts/run-az.ps1'));
    const fake = path.join(directory, 'fake az.cmd');
    await writeFile(
      fake,
      '@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0record.ps1" %*\r\n',
    );
    await writeFile(
      path.join(directory, 'record.ps1'),
      '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)\n@{ arguments = @($args); telemetry = $env:AZURE_CORE_COLLECT_TELEMETRY; label = [string][char]0x65e5 + [char]0x0e44 } | ConvertTo-Json -Compress',
    );
    const run = createCli(directory, { ...process.env, FLOWSLATE_AZ: fake });
    const result = await run(['account', 'show']);
    assert.deepEqual(result, {
      arguments: ['account', 'show', '--output', 'json'],
      telemetry: 'false',
      label: '日ไ',
    });
    await assert.rejects(
      createCli(directory, { ...process.env, FLOWSLATE_AZ: path.join(directory, 'missing.cmd') })([
        'account',
        'show',
      ]),
      { code: 'CLI_NOT_FOUND' },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
