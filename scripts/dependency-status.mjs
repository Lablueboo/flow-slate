import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const fields = [
  'number',
  'title',
  'url',
  'author',
  'state',
  'isDraft',
  'baseRefName',
  'baseRefOid',
  'headRefName',
  'headRefOid',
  'mergeable',
  'mergeStateStatus',
  'files',
  'changedFiles',
  'statusCheckRollup',
].join(',');
function gh(...args) {
  return JSON.parse(
    execFileSync('gh', args, {
      encoding: 'utf8',
      shell: false,
      timeout: 30_000,
      maxBuffer: 16 * 1024 * 1024,
    }),
  );
}
const number = process.argv[2];
if (process.argv.length > 3 || (number && !/^[1-9]\d*$/.test(number)))
  throw new Error('Usage: npm run maintenance:deps -- [Dependabot-PR-number]');
const pullRequests = number
  ? [gh('pr', 'view', number, '--json', fields)]
  : gh(
      'pr',
      'list',
      '--state',
      'open',
      '--author',
      'app/dependabot',
      '--limit',
      '100',
      '--json',
      fields,
    );
if (pullRequests.some((pr) => pr.author.login !== 'app/dependabot'))
  throw new Error('This command inspects Dependabot PRs only.');
if (pullRequests.length === 0) {
  console.log(JSON.stringify({ pullRequests: [] }, null, 2));
} else {
  for (const pr of pullRequests) {
    pr.runs = gh(
      'run',
      'list',
      '--workflow',
      'ci.yml',
      '--commit',
      pr.headRefOid,
      '--limit',
      '3',
      '--json',
      'databaseId,headSha,status,conclusion,event,url',
    );
    for (const run of pr.runs) {
      run.jobs = gh(
        'api',
        '--paginate',
        '--slurp',
        `repos/{owner}/{repo}/actions/runs/${run.databaseId}/jobs?filter=latest&per_page=100`,
      )
        .flatMap((page) => page.jobs)
        .map((job) => ({
          name: job.name,
          status: job.status,
          conclusion: job.conclusion,
          url: job.html_url,
          steps: (job.steps ?? []).map(({ name, status, conclusion }) => ({
            name,
            status,
            conclusion,
          })),
        }));
    }
  }
  const manifest = JSON.parse(await readFile('package.json', 'utf8'));
  const main = gh('api', 'repos/{owner}/{repo}/git/ref/heads/main');
  console.log(
    JSON.stringify(
      {
        main: main.object.sha,
        checkout: execFileSync('git', ['rev-parse', 'HEAD'], {
          encoding: 'utf8',
          shell: false,
        }).trim(),
        runtime: JSON.parse(await readFile('runtime.json', 'utf8')),
        engines: manifest.engines,
        dependencies: manifest.dependencies,
        devDependencies: manifest.devDependencies,
        pullRequests,
      },
      null,
      2,
    ),
  );
}
