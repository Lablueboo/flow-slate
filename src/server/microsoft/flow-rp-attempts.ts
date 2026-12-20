import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { AppError } from '../errors.js';

const attemptSchema = z.object({
  before: z.object({
    name: z.string(),
    text: z.string(),
    connectionReferences: z.record(z.string(), z.unknown()).nullish(),
  }),
  submitted: z.string(),
});
export type FlowRpAttempt = z.infer<typeof attemptSchema>;

export function localFlowRpAttempts(directory: string) {
  const location = (key: string) =>
    path.join(directory, `${createHash('sha256').update(key).digest('hex')}.json`);
  return {
    async read(key: string): Promise<FlowRpAttempt | null> {
      try {
        return attemptSchema.parse(JSON.parse(await readFile(location(key), 'utf8')));
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
        throw new AppError('BACKUP_FAILED', 503);
      }
    },
    async save(key: string, attempt: FlowRpAttempt) {
      const filename = location(key);
      const temporary = `${filename}.${randomUUID()}.tmp`;
      try {
        await mkdir(directory, { recursive: true });
        await writeFile(temporary, JSON.stringify(attempt), {
          flag: 'wx',
          mode: 0o600,
          flush: true,
        });
        await rename(temporary, filename);
      } catch {
        await rm(temporary, { force: true }).catch(() => {});
        throw new AppError('BACKUP_FAILED', 503);
      }
    },
    async clear(key: string) {
      try {
        await rm(location(key), { force: true });
      } catch {
        throw new AppError('BACKUP_FAILED', 503);
      }
    },
  };
}
