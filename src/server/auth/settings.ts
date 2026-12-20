import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setupConfirmSchema } from '../../contracts/browsing.js';
import { AppError } from '../errors.js';

export async function loadTenant(filename: string): Promise<string | null> {
  try {
    return setupConfirmSchema.parse(JSON.parse(await readFile(filename, 'utf8'))).tenantId;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new AppError('CONFIG_INVALID', 503);
  }
}

export async function saveTenant(filename: string, tenantId: string) {
  try {
    await mkdir(path.dirname(filename), { recursive: true });
    await writeFile(`${filename}.tmp`, JSON.stringify({ tenantId }), {
      encoding: 'utf8',
      mode: 0o600,
    });
    await rename(`${filename}.tmp`, filename);
  } catch {
    throw new AppError('CONFIG_SAVE_FAILED', 503);
  }
}
