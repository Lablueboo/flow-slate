import { spawn } from 'node:child_process';
import path from 'node:path';
import { AppError } from '../errors.js';

export type RunCli = (args: string[]) => Promise<unknown>;
export const CLI_ENVIRONMENT = {
  AZURE_CORE_COLLECT_TELEMETRY: 'false',
  AZURE_CORE_ENABLE_BROKER_ON_WINDOWS: 'false',
  AZURE_CORE_LOGIN_EXPERIENCE_V2: 'off',
  AZURE_LOGGING_ENABLE_LOG_FILE: 'false',
};

export function cliInvocation(args: string[], root: string, env = process.env) {
  return {
    command: path.join(
      env.SystemRoot ?? 'C:\\Windows',
      'System32/WindowsPowerShell/v1.0/powershell.exe',
    ),
    args: [
      '-NoLogo',
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(root, 'scripts/run-az.ps1'),
    ],
    env: { ...env, ...CLI_ENVIRONMENT, FLOWSLATE_AZ_ARGS: JSON.stringify(args) },
  };
}

export function createCli(root: string, env = process.env): RunCli {
  return (args) =>
    new Promise((resolve, reject) => {
      const invocation = cliInvocation([...args, '--output', 'json'], root, env);
      const child = spawn(invocation.command, invocation.args, {
        env: invocation.env,
        cwd: root,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let text = '';
      let tooLarge = false;
      const timer = setTimeout(
        () => {
          child.kill();
          reject(new AppError('CLI_FAILED', 503));
        },
        args[0] === 'login' ? 300000 : 60000,
      );
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        if (text.length + chunk.length > 2 * 1024 * 1024) {
          tooLarge = true;
          child.kill();
        } else text += chunk;
      });
      // Provider diagnostics can contain credentials. Drain without logging or
      // forwarding them; browser errors use only the finite public catalog.
      child.stderr.resume();
      child.once('error', () => {
        clearTimeout(timer);
        reject(new AppError('CLI_NOT_FOUND', 503));
      });
      child.once('close', (code) => {
        clearTimeout(timer);
        if (code === 127) return reject(new AppError('CLI_NOT_FOUND', 503));
        if (code !== 0 || tooLarge) return reject(new AppError('CLI_FAILED', 503));
        try {
          resolve(text.trim() ? JSON.parse(text) : null);
        } catch {
          reject(new AppError('CLI_FAILED', 503));
        }
      });
    });
}
