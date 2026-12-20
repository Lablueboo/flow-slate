import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { filesIn, run, windowsZip } from './distribution.mjs';
import { buildPackage } from './package.mjs';

const built = await buildPackage();
const temporary = await mkdtemp(path.join(tmpdir(), 'FlowSlate ZIP 日本語 ไทย '));
try {
  if (process.platform === 'win32') await windowsZip(built.zip, temporary, true);
  else await run('unzip', ['-q', built.zip, '-d', temporary]);
  const root = path.join(temporary, built.name);
  const files = await filesIn(root);
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  assert.deepEqual(
    files.filter((file) => file !== 'manifest.json').sort(),
    manifest.map((record) => record.file).sort(),
  );
  assert.deepEqual(
    files.filter((file) => !file.includes('/') && file.endsWith('.cmd')),
    ['Start FlowSlate.cmd'],
  );
  for (const record of manifest) {
    const bytes = await readFile(path.join(root, record.file));
    assert.equal(bytes.length, record.bytes, record.file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), record.sha256, record.file);
  }
  assert.ok(
    files.every(
      (file) =>
        !/^(?:\.git|\.local|\.runtime|node_modules|src|tests|docs\/evidence)(?:\/|$)/.test(file),
    ),
  );
  assert.ok(files.every((file) => !/\.(?:map|log)$/.test(file)));
  assert.deepEqual(JSON.parse(await readFile(path.join(root, 'settings.example.json'), 'utf8')), {
    tenantId: null,
  });
  assert.deepEqual(
    JSON.parse(await readFile(path.join(root, 'build-info.json'), 'utf8')),
    built.metadata,
  );
  await run(process.execPath, ['scripts/stage-check.mjs', root], { cwd: process.cwd() });
  console.log(
    `ZIP verified outside checkout: ${built.name}.zip; ${files.length} files; SHA256 ${built.checksum}`,
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
