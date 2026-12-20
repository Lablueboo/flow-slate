import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { documentationOnly, verifiedTree } from '../../scripts/ci-plan.mjs';

test('the actual planner handles complete Git paths and missing comparison history safely', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'flowslate-ci-'));
  const planner = fileURLToPath(new URL('../../scripts/ci-plan.mjs', import.meta.url));
  const git = (...args) =>
    execFileSync('git', args, { cwd: directory, encoding: 'utf8', shell: false }).trim();
  try {
    git('init', '--quiet');
    await writeFile(path.join(directory, 'README.md'), 'baseline');
    git('add', '.');
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '--quiet',
      '-m',
      'baseline',
    );
    const base = git('rev-parse', 'HEAD');
    for (const [filename, expected] of [
      ['README.md', false],
      [' unknown.ts', true],
    ]) {
      await writeFile(path.join(directory, filename), 'changed');
      git('add', filename);
      git(
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        'commit',
        '--quiet',
        '-m',
        'change',
      );
      for (const comparison of [base, '0'.repeat(40)]) {
        const event = path.join(directory, 'event.json');
        const output = path.join(directory, 'output.txt');
        await writeFile(event, JSON.stringify({ pull_request: { base: { sha: comparison } } }));
        await writeFile(output, '');
        execFileSync(process.execPath, [planner], {
          cwd: directory,
          encoding: 'utf8',
          shell: false,
          env: {
            ...process.env,
            GITHUB_EVENT_NAME: 'pull_request',
            GITHUB_EVENT_PATH: event,
            GITHUB_OUTPUT: output,
            GITHUB_STEP_SUMMARY: path.join(directory, 'summary.txt'),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        assert.match(
          await readFile(output, 'utf8'),
          new RegExp(`full=${comparison === base ? expected : true}\\n`),
        );
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('only a closed list of human documentation takes the lightweight path', () => {
  assert.equal(documentationOnly(['README.md', 'README.th.md', 'docs/USER-GUIDE.md']), true);
  for (const files of [
    [],
    ['src/web/readme.md'],
    ['docs/test.ts'],
    ['CONTRIBUTING.md'],
    ['.github/ISSUE_TEMPLATE/bug.md'],
    ['package-lock.json'],
    ['docs/USER-GUIDE.md', '.github/workflows/ci.yml'],
    ['unknown'],
  ]) {
    assert.equal(documentationOnly(files), false);
  }
});

function evidence(overrides = {}) {
  const artifact = {
    name: 'verified-tree-abc',
    expired: false,
    workflow_run: { id: 7, repository_id: 1, head_repository_id: 1 },
    ...overrides.artifact,
  };
  const run = {
    id: 7,
    status: 'completed',
    conclusion: 'success',
    path: '.github/workflows/ci.yml',
    event: 'pull_request',
    html_url: 'https://example.test/run/7',
    ...overrides.run,
  };
  const job = {
    name: 'verify',
    conclusion: 'success',
    steps: [{ name: 'Validate application', conclusion: 'success' }],
    ...overrides.job,
  };
  return verifiedTree({
    tree: 'abc',
    repository: 'owner/repo',
    repositoryId: 1,
    runId: 8,
    request: async (route) =>
      route.includes('/artifacts?')
        ? { artifacts: [artifact] }
        : route.includes('/jobs?')
          ? { jobs: [job] }
          : run,
  });
}

test('reuses a completed full gate for the exact tree, including a merged PR', async () => {
  assert.equal(await evidence(), 'https://example.test/run/7');
  assert.equal(await evidence({ run: { event: 'push' } }), 'https://example.test/run/7');
});

test('skipped, failed, foreign, expired and unrelated evidence never skips validation', async () => {
  for (const overrides of [
    { artifact: { name: 'verified-tree-other' } },
    { artifact: { expired: true } },
    { artifact: { workflow_run: { id: 7, repository_id: 1, head_repository_id: 2 } } },
    { artifact: { workflow_run: { id: 8, repository_id: 1, head_repository_id: 1 } } },
    { run: { status: 'in_progress' } },
    { run: { conclusion: 'failure' } },
    { run: { path: '.github/workflows/other.yml' } },
    { run: { event: 'workflow_dispatch' } },
    { job: { conclusion: 'skipped' } },
    { job: { steps: [] } },
    { job: { steps: [{ name: 'Validate application', conclusion: 'skipped' }] } },
  ])
    assert.equal(await evidence(overrides), null, JSON.stringify(overrides));
});
