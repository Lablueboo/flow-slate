import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { AuthContext } from '../auth/session.js';
import { AppError } from '../errors.js';
import { createIdentityReader } from './identity.js';

export function createReader(fetchImpl = fetch, sleep: (ms: number) => Promise<unknown> = delay) {
  async function json(
    url: string,
    context: AuthContext,
    resource: string,
    signal?: AbortSignal,
  ): Promise<unknown> {
    let bearer = await context.token(resource);
    const nextSignal = () => {
      const timeout = AbortSignal.timeout(15000);
      return signal ? AbortSignal.any([signal, timeout]) : timeout;
    };
    let requestSignal = nextSignal();
    let refreshedAuth = false;
    for (let attempt = 0; attempt < 3; ) {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'GET',
          redirect: 'error',
          signal: requestSignal,
          headers: {
            Authorization: `Bearer ${bearer}`,
            Accept: 'application/json',
            Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"',
          },
        });
      } catch {
        throw new AppError('MICROSOFT_UNAVAILABLE', 502, { source: 'reader', reason: 'network' });
      }
      if (response.ok) {
        try {
          return await response.json();
        } catch {
          throw new AppError('INVENTORY_INVALID', 502, {
            source: 'reader',
            reason: 'invalid-json',
          });
        }
      }
      if (response.status === 401) {
        const refresh = !refreshedAuth && context.invalidateToken?.(resource, bearer);
        await response.body?.cancel();
        if (refresh) {
          bearer = await context.token(resource);
          requestSignal = nextSignal();
          refreshedAuth = true;
          continue;
        }
        throw new AppError('AUTH_REQUIRED', 401);
      }
      if (attempt < 2 && (response.status === 429 || response.status >= 500)) {
        const retry = response.headers.get('retry-after');
        const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : null;
        const wait =
          seconds !== null
            ? seconds * 1000
            : retry
              ? Math.max(0, Date.parse(retry) - Date.now())
              : 250 * 2 ** attempt;
        // Do not ignore a long provider-requested delay or retry indefinitely.
        if (!Number.isFinite(wait) || wait > 3000 || requestSignal.aborted) {
          await response.body?.cancel();
          throw new AppError('MICROSOFT_UNAVAILABLE', 502, {
            source: 'reader',
            reason: 'upstream-status',
            upstreamStatus: response.status,
          });
        }
        await response.body?.cancel();
        await sleep(wait);
        attempt += 1;
        continue;
      }
      await response.body?.cancel();
      throw new AppError('MICROSOFT_UNAVAILABLE', 502, {
        source: 'reader',
        reason: 'upstream-status',
        upstreamStatus: response.status,
      });
    }
    throw new AppError('MICROSOFT_UNAVAILABLE', 502);
  }
  async function collection(
    first: string,
    context: AuthContext,
    resource: string,
    nextKey = '@odata.nextLink',
    signal?: AbortSignal,
  ) {
    await context.token(resource);
    const collectionSignal = signal ?? AbortSignal.timeout(60000);
    const origin = new URL(first).origin;
    const visited = new Set<string>();
    const values: unknown[] = [];
    let next: string | null = first;
    while (next) {
      let url: URL;
      try {
        url = new URL(next);
      } catch {
        throw new AppError('INVENTORY_INVALID', 502, {
          source: 'reader',
          reason: 'invalid-continuation',
        });
      }
      if (
        url.origin !== origin ||
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        visited.has(url.href) ||
        visited.size >= 200
      )
        throw new AppError('INVENTORY_INVALID', 502, {
          source: 'reader',
          reason: 'invalid-continuation',
        });
      visited.add(url.href);
      const raw = await json(url.href, context, resource, collectionSignal);
      const parsed = z
        .object({ value: z.array(z.unknown()) })
        .passthrough()
        .safeParse(raw);
      if (!parsed.success)
        throw new AppError('INVENTORY_INVALID', 502, {
          source: 'reader',
          reason: 'invalid-collection',
        });
      values.push(...parsed.data.value);
      const primary = parsed.data[nextKey];
      const fallback = nextKey === '@odata.nextLink' ? parsed.data['@odata.nextlink'] : undefined;
      if (primary !== undefined && fallback !== undefined && primary !== fallback)
        throw new AppError('INVENTORY_INVALID', 502, {
          source: 'reader',
          reason: 'invalid-continuation',
        });
      const continuation = primary ?? fallback;
      if (continuation !== undefined && continuation !== null && typeof continuation !== 'string')
        throw new AppError('INVENTORY_INVALID', 502, {
          source: 'reader',
          reason: 'invalid-continuation',
        });
      next = typeof continuation === 'string' && continuation.length ? continuation : null;
    }
    return values;
  }
  return { json, collection, identity: createIdentityReader(fetchImpl) };
}
export type Reader = ReturnType<typeof createReader>;
