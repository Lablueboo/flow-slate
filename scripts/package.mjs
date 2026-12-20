import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { copyAllowed, filesIn, run, windowsZip } from './distribution.mjs';
import { writeNotices } from './notices.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export async function buildPackage(root = ROOT, { release = false } = {}) {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const declaration = JSON.parse(
    await readFile(path.join(root, 'distribution/release.json'), 'utf8'),
  );
  if (
    !/^\d+\.\d+\.\d+$/.test(pkg.version) ||
    declaration.version !== pkg.version ||
    !['candidate', 'release'].includes(declaration.channel)
  )
    throw new Error('Package version and release declaration must agree.');
  if (release && declaration.channel !== 'release')
    throw new Error('This candidate is not approved for public release.');
  if (release && process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_NAME !== `v${pkg.version}`)
    throw new Error('Release tag does not match package.json.');
  const name = `FlowSlate-v${pkg.version}`;
  const output = path.join(root, '.cache/distribution');
  const staging = path.join(output, name);
  const zip = path.join(output, `${name}.zip`);
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  const entries = JSON.parse(
    await readFile(path.join(root, 'distribution/runtime-files.json'), 'utf8'),
  );
  await copyAllowed(root, staging, entries);
  await writeNotices(root, path.join(staging, 'notices'));
  const metadata = { product: 'FlowSlate', version: pkg.version, channel: declaration.channel };
  await writeFile(path.join(staging, 'build-info.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  const manifest = [];
  for (const file of await filesIn(staging)) {
    const bytes = await readFile(path.join(staging, file));
    manifest.push({
      file,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  await writeFile(path.join(staging, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await rm(zip, { force: true });
  if (process.platform === 'win32') await windowsZip(staging, zip);
  else await run('zip', ['-q', '-r', zip, name], { cwd: output });
  const checksum = createHash('sha256')
    .update(await readFile(zip))
    .digest('hex');
  await writeFile(`${zip}.sha256`, `${checksum}  ${name}.zip\n`);
  return { zip, staging, name, checksum, metadata, files: manifest.length + 1 };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.some((value) => value !== '--release'))
    throw new Error('Usage: node scripts/package.mjs [--release]');
  console.log(
    JSON.stringify(await buildPackage(ROOT, { release: args.includes('--release') }), null, 2),
  );
}
