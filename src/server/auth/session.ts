import { z } from 'zod';
import { type Account, guidSchema, type Proposal, type Session } from '../../contracts/browsing.js';
import { AppError } from '../errors.js';
import type { RunCli } from './azure-cli.js';

const cliAccount = z.object({ tenantId: guidSchema, user: z.object({ name: z.string().min(1) }) });
const tokenResponse = z.object({ accessToken: z.string().min(1) });
const claimsSchema = z.object({
  tid: guidSchema,
  oid: guidSchema,
  exp: z.number().finite().optional(),
});
type AccessToken = { token: string; oid: string; expiresAt: number };
export type AuthContext = {
  account: Account;
  owner: string;
  token: (resource: string) => Promise<string>;
  invalidateToken?: (resource: string, rejectedBearer?: string) => boolean;
  assertCurrent: () => Promise<void>;
};
export const accountKey = (account: Account) => `${account.tenantId}:${account.name.toLowerCase()}`;

export function createSession({
  run,
  tenantId: initial,
  save,
  fetchImpl = fetch,
}: {
  run: RunCli;
  tenantId: string | null;
  save: (tenantId: string) => Promise<void>;
  fetchImpl?: typeof fetch;
}) {
  let tenantId = initial;
  let proposal: Proposal | null = null;
  let generation = 0;
  let busy = false;
  let writing = false;
  let activeAccount: Promise<Account | null> | null = null;
  let lastAccountOwner: string | null = null;
  let accountReadSeq = 0;
  let lastAccountSeq = 0;
  let cacheVersion = 0;
  const tokenCache = new Map<string, AccessToken>();
  const inflightTokens = new Map<string, Promise<{ entry: AccessToken; version: number }>>();

  function clearTokenCache() {
    cacheVersion += 1;
    tokenCache.clear();
    inflightTokens.clear();
  }

  async function readAccount(): Promise<Account | null> {
    try {
      const value = cliAccount.parse(await run(['account', 'show']));
      return { tenantId: value.tenantId, name: value.user.name };
    } catch (error) {
      if (error instanceof AppError && error.code === 'CLI_FAILED') return null;
      if (error instanceof AppError) throw error;
      throw new AppError('CLI_FAILED', 503);
    }
  }
  function account(fresh = false): Promise<Account | null> {
    if (!fresh && activeAccount) return activeAccount;
    const startGeneration = generation;
    const seq = ++accountReadSeq;
    const pending = readAccount()
      .then((current) => {
        if (generation === startGeneration && seq > lastAccountSeq) {
          lastAccountSeq = seq;
          const owner = current ? accountKey(current) : null;
          if (owner === null || owner !== lastAccountOwner) clearTokenCache();
          lastAccountOwner = owner;
        }
        return current;
      })
      .finally(() => {
        if (activeAccount === pending) activeAccount = null;
      });
    if (!fresh) activeAccount = pending;
    return pending;
  }
  async function status(fresh = false): Promise<Session> {
    if (!tenantId) return { tenantId: null, account: null };
    const current = await account(fresh);
    return { tenantId, account: current?.tenantId === tenantId ? current : null };
  }
  async function mutate<T>(operation: () => Promise<T>): Promise<T> {
    if (busy || writing) throw new AppError('AUTH_BUSY', 409);
    busy = true;
    generation += 1;
    lastAccountSeq = ++accountReadSeq;
    activeAccount = null;
    clearTokenCache();
    try {
      return await operation();
    } finally {
      generation += 1;
      lastAccountSeq = ++accountReadSeq;
      activeAccount = null;
      clearTokenCache();
      busy = false;
    }
  }
  async function signIn(detect: boolean) {
    return mutate(async () => {
      if (detect && tenantId) throw new AppError('REQUEST_INVALID');
      if (!detect && !tenantId) throw new AppError('AUTH_REQUIRED', 401);
      const args = ['login', '--allow-no-subscriptions'];
      if (tenantId) args.push('--tenant', tenantId);
      await run(args);
      const current = await account(true);
      if (!current || (tenantId && current.tenantId !== tenantId))
        throw new AppError('TENANT_INVALID', 401);
      if (detect) proposal = { tenantId: current.tenantId, label: current.name };
      return current;
    });
  }
  async function detect() {
    await signIn(true);
    return proposal as Proposal;
  }
  async function resolveEmail(email: string): Promise<Proposal> {
    return mutate(async () => {
      if (tenantId) throw new AppError('REQUEST_INVALID');
      const domain = email.split('@')[1]?.toLowerCase();
      if (!domain || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(domain))
        throw new AppError('TENANT_INVALID');
      try {
        const response = await fetchImpl(
          `https://login.microsoftonline.com/${encodeURIComponent(domain)}/v2.0/.well-known/openid-configuration`,
          { redirect: 'error', signal: AbortSignal.timeout(10000) },
        );
        if (!response.ok) throw new AppError('TENANT_INVALID');
        const value = z.object({ issuer: z.string() }).parse(await response.json());
        const match = /^https:\/\/login\.microsoftonline\.com\/([0-9a-f-]+)\/v2\.0$/i.exec(
          value.issuer,
        );
        const id = guidSchema.parse(match?.[1]);
        proposal = { tenantId: id, label: domain };
        return proposal;
      } catch {
        throw new AppError('TENANT_INVALID');
      }
    });
  }
  async function confirm(id: string) {
    return mutate(async () => {
      if (tenantId || proposal?.tenantId !== id) throw new AppError('SETUP_NOT_PROPOSED');
      await save(id);
      tenantId = id;
      proposal = null;
      return status(true);
    });
  }
  async function readToken(tenant: string, resource: string): Promise<AccessToken> {
    try {
      const result = tokenResponse.parse(
        await run(['account', 'get-access-token', '--tenant', tenant, '--resource', resource]),
      );
      const claims = claimsSchema.parse(
        JSON.parse(
          Buffer.from(result.accessToken.split('.')[1] ?? '', 'base64url').toString('utf8'),
        ),
      );
      if (claims.tid !== tenant) throw new AppError('SESSION_CHANGED', 409);
      const expiresAt =
        typeof claims.exp === 'number'
          ? Math.min(claims.exp * 1000 - 120_000, Date.now() + 5 * 60_000)
          : 0;
      return { token: result.accessToken, oid: claims.oid, expiresAt };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('CLI_FAILED', 503);
    }
  }
  async function runSession<T>(
    operation: (context: AuthContext) => Promise<T>,
    exclusive: boolean,
  ): Promise<T> {
    if (busy) throw new AppError('AUTH_BUSY', 409);
    const epoch = generation;
    const current = (await status()).account;
    if (generation !== epoch) throw new AppError('SESSION_CHANGED', 409);
    if (!current) throw new AppError('AUTH_REQUIRED', 401);
    const owner = accountKey(current);
    let objectId: string | null = null;
    const tokens = new Map<string, { promise: Promise<string>; bearer?: string }>();
    const cachedBearers = new Set<string>();
    const pendingCacheWrites = new Map<string, { entry: AccessToken; version: number }>();
    const cacheKey = (resource: string) => `${epoch}\0${owner}\0${resource}`;
    const invalidateToken = (resource: string, rejectedBearer?: string) => {
      if (exclusive) return false;
      if (rejectedBearer !== undefined && !cachedBearers.has(rejectedBearer)) return false;
      const slot = tokens.get(resource);
      if (slot && (rejectedBearer === undefined || slot.bearer === rejectedBearer))
        tokens.delete(resource);
      const key = cacheKey(resource);
      const cached = tokenCache.get(key);
      if (rejectedBearer === undefined || cached?.token === rejectedBearer) {
        cacheVersion += 1;
        inflightTokens.delete(key);
        pendingCacheWrites.delete(key);
        return tokenCache.delete(key);
      }
      return true;
    };
    const token = (resource: string): Promise<string> => {
      const existing = tokens.get(resource);
      if (existing) return existing.promise;
      const slot: { promise: Promise<string>; bearer?: string } = { promise: Promise.resolve('') };
      const pending = (async () => {
        if (generation !== epoch || lastAccountOwner !== owner)
          throw new AppError('SESSION_CHANGED', 409);
        const key = cacheKey(resource);
        const cached = exclusive ? undefined : tokenCache.get(key);
        let entry: AccessToken;
        let version: number | undefined;
        if (cached && cached.expiresAt > Date.now()) {
          entry = cached;
          cachedBearers.add(entry.token);
        } else if (exclusive) {
          entry = await readToken(current.tenantId, resource);
        } else {
          tokenCache.delete(key);
          let request = inflightTokens.get(key);
          if (!request) {
            const requestVersion = cacheVersion;
            const fetchToken = readToken(current.tenantId, resource)
              .then((entry) => ({ entry, version: requestVersion }))
              .finally(() => {
                if (inflightTokens.get(key) === fetchToken) inflightTokens.delete(key);
              });
            inflightTokens.set(key, fetchToken);
            request = fetchToken;
          }
          ({ entry, version } = await request);
        }
        if (generation !== epoch || lastAccountOwner !== owner)
          throw new AppError('SESSION_CHANGED', 409);
        if (objectId && objectId !== entry.oid) {
          clearTokenCache();
          throw new AppError('SESSION_CHANGED', 409);
        }
        objectId = entry.oid;
        if (version !== undefined && version === cacheVersion && entry.expiresAt > Date.now())
          pendingCacheWrites.set(key, { entry, version });
        slot.bearer = entry.token;
        return entry.token;
      })();
      slot.promise = pending;
      tokens.set(resource, slot);
      return pending;
    };
    const assertCurrent = async () => {
      const after = await account(true);
      if (generation !== epoch || !after || accountKey(after) !== owner)
        throw new AppError('SESSION_CHANGED', 409);
    };
    const result = await operation({
      account: current,
      owner,
      token,
      invalidateToken,
      assertCurrent,
    });
    await assertCurrent();
    for (const [key, { entry, version }] of pendingCacheWrites) {
      if (
        generation === epoch &&
        lastAccountOwner === owner &&
        version === cacheVersion &&
        entry.expiresAt > Date.now()
      )
        tokenCache.set(key, entry);
    }
    return result;
  }
  async function withSession<T>(
    operation: (context: AuthContext) => Promise<T>,
    exclusive = false,
  ): Promise<T> {
    if (exclusive && writing) throw new AppError('AUTH_BUSY', 409);
    if (exclusive) writing = true;
    try {
      return await runSession(operation, exclusive);
    } finally {
      if (exclusive) writing = false;
    }
  }
  return {
    status,
    detect,
    resolveEmail,
    confirm,
    withSession,
    login: async () => {
      await signIn(false);
      return status();
    },
    logout: () =>
      mutate(async () => {
        await run(['logout']);
        return { ok: true as const };
      }),
  };
}
export type SessionService = ReturnType<typeof createSession>;
