import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Run outside the checkout: an accidentally externalized npm dependency fails here.
const supplied = process.argv[2];
const staging = supplied
  ? path.resolve(supplied)
  : await mkdtemp(path.join(tmpdir(), 'FlowSlate stage '));
let child;
try {
  if (!supplied) await cp('dist', path.join(staging, 'dist'), { recursive: true });
  child = spawn(process.execPath, ['dist/server/main.mjs'], {
    cwd: staging,
    env: {
      ...process.env,
      NODE_PATH: '',
      NODE_OPTIONS: '',
      FLOWSLATE_PORT: '0',
      FLOWSLATE_OPEN_BROWSER: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  const address = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Staged server did not start.')), 10_000);
    child.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Staged server exited: ${code}`));
    });
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output);
      if (match) {
        clearTimeout(timeout);
        resolve(match[0]);
      }
    });
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
  });
  const page = await fetch(address);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<div id="root"><\/div>/);
  const health = await fetch(`${address}/api/health`);
  assert.deepEqual(await health.json(), { status: 'ready', application: 'FlowSlate' });
  const definition = JSON.stringify({
    $schema: 'test',
    contentVersion: '1',
    triggers: {},
    actions: {},
  });
  const inspected = await fetch(`${address}/api/definition/inspect`, {
    method: 'POST',
    headers: { Origin: address, 'Content-Type': 'text/plain;charset=UTF-8' },
    body: definition,
  });
  assert.deepEqual(await inspected.json(), { ok: true, summary: { triggers: 0, actions: 0 } });
  assert.equal((await fetch(`${address}/api/does-not-exist`)).status, 404);
  for (const locale of ['ja', 'th', 'en']) {
    const rejected = spawnSync(process.execPath, ['dist/server/main.mjs'], {
      cwd: staging,
      env: {
        ...process.env,
        NODE_PATH: '',
        NODE_OPTIONS: '',
        FLOWSLATE_PORT: 'not-a-port',
        FLOWSLATE_LANGUAGE: locale,
        FLOWSLATE_OPEN_BROWSER: '0',
      },
      encoding: 'utf8',
      timeout: 10000,
      shell: false,
    });
    assert.equal(rejected.status, 1);
    assert.match(
      rejected.stderr,
      /^\[PORT_INVALID\] Set FLOWSLATE_PORT to a whole number between 0 and 65535\.\r?\n$/,
    );
    assert.match(rejected.stdout, /^[\x20-\x7e\r\n]*$/);
  }
  console.log('Staged bundled server and UI verified without checkout/node_modules.');
} finally {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  if (!supplied) await rm(staging, { recursive: true, force: true });
}
