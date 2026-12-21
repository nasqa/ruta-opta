import 'server-only';
import { storage } from '@/shared/adapters/storage';
import { purgePublicKeys } from '@/shared/adapters/cache-purge';
import { getActor } from '@/shared/auth/actor';
import { db } from '@/shared/db/client';
import { createMediaLifecycle } from './lifecycle';
import { readPreview } from './preview';

export type { MediaLifecycle, Settled } from './lifecycle';

// The lifecycle wired to the database, the storage and the CDN purge the environment selects. Called per request: nothing is built at import time.
// The editor does not import this module: the route hands it in (desk/[id]/_components/desk-actions.ts)
export const mediaLifecycle = () => createMediaLifecycle({ db: db(), storage: storage(), purge: purgePublicKeys });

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
