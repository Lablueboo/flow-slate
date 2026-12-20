import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';

test('development source assets and real API share one origin without path collisions', async ({
  page,
}) => {
  const child = spawn(process.execPath, ['.cache/node/server/development.js'], {
    env: { ...process.env, FLOWSLATE_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  try {
    const origin = await new Promise<string>((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('Development server did not start.')), 15000);
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Development server exited: ${code}`));
      });
      child.stdout.on('data', (chunk) => {
        output += chunk.toString();
        const address = /http:\/\/127\.0\.0\.1:\d+/.exec(output)?.[0];
        if (address) {
          clearTimeout(timer);
          resolve(address);
        }
      });
      child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/_dev/#/inspect`);
    const text = JSON.stringify({
      $schema: 'fixture',
      contentVersion: '1',
      triggers: {},
      actions: {},
    });
    await page.locator('textarea').fill(text);
    const response = page.waitForResponse(`${origin}/api/definition/inspect`);
    await page.locator('button.inspect').click();
    expect(await (await response).json()).toEqual({
      ok: true,
      summary: { triggers: 0, actions: 0 },
    });
    await expect(page.getByRole('status')).toContainText('0');
    await expect(page.locator('textarea')).toHaveValue(text);
    expect(errors).toEqual([]);
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
});
