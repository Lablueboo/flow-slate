import { execFileSync } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function documentationOnly(files) {
  return (
    files.length > 0 &&
    files.every((file) => /^(?:README(?:\.(?:en|th))?\.md|docs\/.+\.md)$/.test(file))
  );
}

// Evidence is created only after the complete gate passes. Never treat a
// successful but skipped draft job, a cache hit, or a matching branch as proof.
export async function verifiedTree({ tree, repository, repositoryId, runId, request }) {
  const name = `verified-tree-${tree}`;
  const listing = await request(`/repos/${repository}/actions/artifacts?name=${name}&per_page=10`);
  for (const artifact of listing.artifacts ?? []) {
    if (
      artifact.name !== name ||
      artifact.expired !== false ||
      artifact.workflow_run?.repository_id !== repositoryId ||
      artifact.workflow_run?.head_repository_id !== repositoryId ||
      artifact.workflow_run?.id === runId
    )
      continue;
    const run = await request(`/repos/${repository}/actions/runs/${artifact.workflow_run.id}`);
    if (
      run.status !== 'completed' ||
      run.conclusion !== 'success' ||
      run.path !== '.github/workflows/ci.yml' ||
      !['pull_request', 'push'].includes(run.event)
    )
      continue;
    const result = await request(
      `/repos/${repository}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`,
    );
    if (
      result.jobs?.some(
        (job) =>
          job.name === 'verify' &&
          job.conclusion === 'success' &&
          job.steps?.some(
            (step) => step.name === 'Validate application' && step.conclusion === 'success',
          ),
      )
    ) {
      return run.html_url;
    }
  }
  return null;
}

async function main() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', shell: false });
  const tree = git('rev-parse', 'HEAD^{tree}').trim();
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  let full = true;
  let reason = 'No prior complete verification of this tree.';
  try {
    const base =
      process.env.GITHUB_EVENT_NAME === 'pull_request' ? event.pull_request.base.sha : event.before;
    const files = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD')
      .split('\0')
      .filter(Boolean);
    const docs = documentationOnly(files);
    if (docs && process.env.GITHUB_EVENT_NAME === 'pull_request') {
      full = false;
      reason = 'Only allowlisted human documentation changed.';
    } else if (process.env.GITHUB_EVENT_NAME === 'push') {
      const evidence = await verifiedTree({
        tree: docs ? git('rev-parse', `${base}^{tree}`).trim() : tree,
        repository: process.env.GITHUB_REPOSITORY,
        repositoryId: Number(process.env.GITHUB_REPOSITORY_ID),
        runId: Number(process.env.GITHUB_RUN_ID),
        request: async (route) => {
          const response = await fetch(`https://api.github.com${route}`, {
            headers: {
              Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
              Accept: 'application/vnd.github+json',
            },
            signal: AbortSignal.timeout(10_000),
          });
          if (!response.ok) throw new Error(`Evidence lookup returned HTTP ${response.status}.`);
          return response.json();
        },
      });
      if (evidence) {
        full = false;
        reason = `${docs ? 'Documentation-only change from a verified tree' : 'Identical tree already verified'}: ${evidence}`;
      }
    }
  } catch {
    // Availability cannot weaken validation. Keep the ordinary gate on errors.
    reason = 'Evidence or changed-path lookup unavailable; running full validation.';
  }
  console.log(reason);
  await appendFile(process.env.GITHUB_OUTPUT, `full=${full}\ntree=${tree}\n`);
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `${reason}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
