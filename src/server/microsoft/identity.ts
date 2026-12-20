import { z } from 'zod';
import { maxPhotoBytes, type Profile, photoContentTypes } from '../../contracts/browsing.js';
import type { AuthContext } from '../auth/session.js';

const graphResource = 'https://graph.microsoft.com';
const graphRoot = `${graphResource}/v1.0`;
const graphTimeoutMs = 8000;
const graphBatchLimit = 20;
const photoType = z.enum(photoContentTypes);
const textField = z.string().trim().nullish();
const person = z.object({
  displayName: textField,
  mail: textField,
  userPrincipalName: textField,
});
const creatorResponse = z.object({
  id: z.string(),
  status: z.number(),
  body: z.object({ displayName: textField }),
});
const batch = z.object({ responses: z.array(z.unknown()) });

export function createIdentityReader(fetchImpl: typeof fetch) {
  async function access(context: AuthContext) {
    const authorization = `Bearer ${await context.token(graphResource)}`;
    return { authorization, signal: AbortSignal.timeout(graphTimeoutMs) };
  }
  type GraphAccess = Awaited<ReturnType<typeof access>>;
  async function graph(path: string, auth: GraphAccess, body?: object) {
    const { authorization, signal } = auth;
    return fetchImpl(graphRoot + path, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal,
      headers: body
        ? { Authorization: authorization, 'Content-Type': 'application/json' }
        : { Authorization: authorization },
      body: body ? JSON.stringify(body) : null,
    });
  }

  async function details(auth: GraphAccess) {
    const response = await graph('/me?$select=displayName,mail,userPrincipalName', auth);
    if (!response.ok) {
      await response.body?.cancel();
      return undefined;
    }
    const profile = person.parse(await response.json());
    return {
      displayName: profile.displayName || undefined,
      mail: profile.mail || profile.userPrincipalName || undefined,
    };
  }

  async function photo(auth: GraphAccess) {
    const response = await graph('/me/photos/96x96/$value', auth);
    const type = response.headers.get('content-type')?.trim().toLowerCase();
    const mime = photoType.safeParse(type === 'image/jpg' ? 'image/jpeg' : type);
    if (!response.ok || !mime.success) {
      await response.body?.cancel();
      return undefined;
    }
    const stream = response.body?.getReader();
    if (!stream) return undefined;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxPhotoBytes) {
        await stream.cancel();
        return undefined;
      }
      chunks.push(value);
    }
    return size
      ? `data:${mime.data};base64,${Buffer.concat(chunks, size).toString('base64')}`
      : undefined;
  }

  return {
    async profile(context: AuthContext): Promise<Profile> {
      const auth = await access(context).catch(() => null);
      if (!auth) return {};
      const [person, image] = await Promise.all([
        details(auth).catch(() => undefined),
        photo(auth).catch(() => undefined),
      ]);
      return { ...person, photo: image };
    },

    async creatorNames(ids: string[], context: AuthContext) {
      const names = new Map<string, string>();
      if (!ids.length) return names;
      const auth = await access(context).catch(() => null);
      if (!auth) return names;
      for (let offset = 0; offset < ids.length && !auth.signal.aborted; offset += graphBatchLimit) {
        const group = ids.slice(offset, offset + graphBatchLimit);
        const requests = group.map((principal, index) => ({
          id: String(index),
          method: 'GET',
          url: `/users/${encodeURIComponent(principal)}?$select=displayName`,
        }));
        try {
          const response = await graph('/$batch', auth, { requests });
          if (!response.ok) {
            await response.body?.cancel();
            break;
          }
          const { responses } = batch.parse(await response.json());
          const principals = new Map(requests.map((request, index) => [request.id, group[index]]));
          for (const raw of responses) {
            const item = creatorResponse.safeParse(raw);
            if (!item.success || item.data.status !== 200) continue;
            const principal = principals.get(item.data.id);
            const name = item.data.body.displayName;
            if (principal && name) names.set(principal, name);
          }
        } catch {
          break;
        }
      }
      return names;
    },
  };
}
