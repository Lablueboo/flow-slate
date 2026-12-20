import { spawn } from 'node:child_process';
import { cp, lstat, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

export async function copyAllowed(root, destination, entries) {
  for (const entry of entries) {
    if (
      typeof entry !== 'string' ||
      !entry ||
      path.isAbsolute(entry) ||
      entry.includes('\\') ||
      entry.split('/').some((part) => part === '..' || !part)
    )
      throw new Error(`Invalid allowlist entry: ${entry}`);
    const source = path.join(root, entry);
    const target = path.join(destination, entry);
    const info = await lstat(source);
    if (info.isSymbolicLink()) throw new Error(`Distribution links are not allowed: ${entry}`);
    if (info.isDirectory()) {
      await mkdir(target, { recursive: true });
      await copyAllowed(
        root,
        destination,
        (await readdir(source)).sort().map((name) => `${entry}/${name}`),
      );
    } else if (info.isFile()) {
      await mkdir(path.dirname(target), { recursive: true });
      await cp(source, target);
    } else throw new Error(`Unsupported distribution file: ${entry}`);
  }
}
export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      ...options,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let errors = '';
    child.stdout.on('data', (part) => {
      output += part;
    });
    child.stderr.on('data', (part) => {
      errors += part;
    });
    child.once('error', reject);
    child.once('close', (code) =>
      code === 0 ? resolve(output) : reject(new Error(`${command} exited ${code}: ${errors}`)),
    );
  });
}
export async function filesIn(root, relative = '') {
  const files = [];
  for (const name of (await readdir(path.join(root, relative))).sort()) {
    const next = path.posix.join(relative, name);
    const info = await lstat(path.join(root, next));
    if (info.isDirectory()) files.push(...(await filesIn(root, next)));
    else if (info.isFile()) files.push(next);
    else throw new Error(`Unsupported artifact entry: ${next}`);
  }
  return files;
}

// Native ZIP APIs accept Unicode paths regardless of Git Bash/PATH/code page.
// Paths travel through the child environment, never PowerShell source text.
export function windowsZip(source, destination, extract = false) {
  const operation = extract
    ? '[IO.Compression.ZipFile]::ExtractToDirectory($env:FLOWSLATE_ZIP_SOURCE, $env:FLOWSLATE_ZIP_DESTINATION)'
    : '[IO.Compression.ZipFile]::CreateFromDirectory($env:FLOWSLATE_ZIP_SOURCE, $env:FLOWSLATE_ZIP_DESTINATION, [IO.Compression.CompressionLevel]::Optimal, $true)';
  return run(
    path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; ${operation}`,
    ],
    {
      env: { ...process.env, FLOWSLATE_ZIP_SOURCE: source, FLOWSLATE_ZIP_DESTINATION: destination },
    },
  );
}
