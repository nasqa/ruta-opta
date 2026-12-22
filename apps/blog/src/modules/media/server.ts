import 'server-only';
import { storage } from '@/shared/adapters/storage';
import { purgePublicKeys } from '@/shared/adapters/cache-purge';
import { getActor } from '@/shared/auth/actor';
import { db } from '@/shared/db/client';
import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '@/shared/env';
import { failureCode } from './failure-code';
import { createMediaLifecycle } from './lifecycle';
import { readPreview } from './preview';

export type { MediaLifecycle, Settled } from './lifecycle';

// The lifecycle wired to the database, the storage and the CDN purge the environment selects. Called per request: nothing is built at import time.
// The editor does not import this module: the route hands it in (desk/[id]/_components/desk-actions.ts)
export const mediaLifecycle = () => createMediaLifecycle({ db: db(), storage: storage(), purge: purgePublicKeys });

// Compared as SHA-256 digests: always 32 bytes, so neither the length of the token nor a character outside ASCII changes what is compared or how long it takes
const digest = (value: string) => createHash('sha256').update(value).digest();
const sameToken = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected));

// The scheduled retry: runs the rows that are due, a few at a time. No token configured means the route does not exist; a wrong or missing one is a
// 401. The answer says how many rows ran and whether all finished, never what was in them
// `first` is what the route adds before the queue runs: another module's own scheduled work, behind the same token
export const runMediaCleanup = async (request: Request, first?: () => Promise<void>): Promise<Response> => {
  const expected = env().MEDIA_CLEANUP_TOKEN;
  if (!expected) return new Response(null, { status: 404 });
  const given = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  if (!sameToken(given, expected)) return new Response(null, { status: 401 });
  await first?.().catch((error: unknown) => console.error(`media: the work before the cleanup failed (${failureCode(error)})`));
  const { rows, settled } = await mediaLifecycle().processPending();

  return Response.json({ rows, settled }, { headers: { 'Cache-Control': 'no-store' } });
};

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

// The private picture of an upload, for the route handler: the same session check as the desk, never stored by a cache, and the same 404 for a
// picture that is not this person's to see and one that does not exist. file is "<asset id>-<width>.<webp|jpg>"
export const mediaPreview = async (postId: string, file: string): Promise<Response> => {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401, headers });
  const found = await readPreview({ db: db(), storage: storage() }, actor, postId, file).catch((error: unknown) => {
    console.error(`media: a preview failed (${error instanceof Error ? error.name : 'unknown'})`);
    return null;
  });
  if (!found) return new Response(null, { status: 404, headers });

  return new Response(Buffer.from(found.bytes), { headers: { ...headers, 'Content-Type': found.contentType, 'Content-Security-Policy': "default-src 'none'; sandbox" } });
};
