import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/architecture.mjs', import.meta.url));
async function check(files) {
  const root = await mkdtemp(path.join(tmpdir(), 'flowslate-boundary-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, name)), { recursive: true });
      await writeFile(path.join(root, name), content);
    }
    return spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8', shell: false });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test('boundary check accepts a feature public export', async () => {
  const result = await check({
    'src/web/App.ts': "import { view } from './features/a/index.js';",
    'src/web/features/a/index.ts': 'export const view = 1;',
  });
  assert.equal(result.status, 0, result.stderr);
});
test('boundary check rejects core I/O and cross-owner imports', async () => {
  const result = await check({
    'src/core/wrong.ts': "import fs from 'node:fs'; import '../server/private.js';",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /core external dependency/);
  assert.match(result.stderr, /boundary import/);
});
test('boundary check rejects private feature access and duplicate fetch owners', async () => {
  const result = await check({
    'src/web/App.ts': "import './features/a/private.js'; fetch('/api/copied');",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /feature public index/);
  assert.match(result.stderr, /fetch belongs/);
  assert.match(result.stderr, /API paths belong/);
});
