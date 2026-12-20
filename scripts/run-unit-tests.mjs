import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';

const tests = (await readdir('tests/unit')).filter((name) => name.endsWith('.test.mjs')).sort();
if (tests.length === 0) throw new Error('No unit tests found.');
const child = spawn(process.execPath, ['--test', ...tests.map((name) => `tests/unit/${name}`)], {
  stdio: 'inherit',
  shell: false,
});
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
