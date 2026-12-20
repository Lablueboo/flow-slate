import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeNotices(root, destination) {
  const lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
  const overrides = JSON.parse(
    await readFile(path.join(root, 'distribution/license-overrides/index.json'), 'utf8'),
  );
  const result = [];
  await mkdir(destination, { recursive: true });
  for (const [directory, record] of Object.entries(lock.packages).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (!directory || record.dev) continue;
    const folder = path.join(root, directory);
    const pkg = JSON.parse(await readFile(path.join(folder, 'package.json'), 'utf8'));
    if (pkg.version !== record.version)
      throw new Error(`Installed version differs from lock: ${directory}`);
    const licenseFiles = (await readdir(folder)).filter((file) =>
      /^(?:licen[sc]e|copying|notice|third[-_ ]?party[-_ ]?notices?)(?:\..+|text\.txt)?$/i.test(
        file,
      ),
    );
    const override = overrides[`${pkg.name}@${pkg.version}`];
    if (!licenseFiles.length && !override)
      throw new Error(`Missing license text: ${pkg.name}@${pkg.version}`);
    const filename = `${pkg.name.replaceAll('/', '+')}@${pkg.version}.txt`;
    let contents = `${pkg.name} ${pkg.version}\nDeclared license: ${typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license)}\nSource package: ${record.resolved}\n\n`;
    for (const file of licenseFiles.sort())
      contents += `===== ${file} =====\n${await readFile(path.join(folder, file), 'utf8')}\n\n`;
    if (!licenseFiles.length) {
      contents += `Upstream license: ${override.source} (blob ${override.blob})\n\n`;
      contents += await readFile(
        path.join(root, 'distribution/license-overrides', override.file),
        'utf8',
      );
    }
    await writeFile(path.join(destination, filename), contents);
    result.push({
      name: pkg.name,
      version: pkg.version,
      license: pkg.license,
      source: record.resolved,
      file: filename,
    });
  }
  await writeFile(path.join(destination, 'index.json'), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}
