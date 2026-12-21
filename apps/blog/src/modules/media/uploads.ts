import 'server-only';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/shared/db/client';
import { actionLimits, mediaAssets, mediaCleanup } from '@/shared/db/schema';
import type { MediaVariant } from '@/shared/media-variants';

// A person may start this many uploads an hour: a trusted publisher, but an upload URL is a write to a bucket and a decode of a file
export const uploadsPerHour = 40;
const hour = 3_600_000;

// Fixed-window counter in Postgres (serverless instances share nothing): the key is the user's id, never an address or an e-mail
export const takeUploadAllowance = async (userId: string, now = new Date()) => {
  const [row] = await db()
    .insert(actionLimits)
    .values({ key: `upload:${userId}`, windowStart: new Date(Math.floor(now.getTime() / hour) * hour), count: 1 })
    .onConflictDoUpdate({ target: [actionLimits.key, actionLimits.windowStart], set: { count: sql`${actionLimits.count} + 1` } })
    .returning({ count: actionLimits.count });

  return (row?.count ?? Number.POSITIVE_INFINITY) <= uploadsPerHour;
};

export const insertPendingUpload = (id: string, ownerUserId: string, originalKey: string) =>
  db().insert(mediaAssets).values({ id, ownerUserId, kind: 'upload', status: 'pending', originalKey });

// Only the person who started an upload can finish it, and only once: pending becomes processing in one statement, so two taps (or two
// tabs) cannot both process it. An upload that was erased (the account is being deleted) cannot be claimed
export const claimPendingUpload = async (id: string, ownerUserId: string, database: Pick<ReturnType<typeof db>, 'update'> = db()) => {
  const [asset] = await database
    .update(mediaAssets)
    .set({ status: 'processing' })
    .where(and(eq(mediaAssets.id, id), eq(mediaAssets.ownerUserId, ownerUserId), eq(mediaAssets.kind, 'upload'), eq(mediaAssets.status, 'pending'), isNull(mediaAssets.deletedAt)))
    .returning({ id: mediaAssets.id, originalKey: mediaAssets.originalKey });

  return asset;
};

// The file did not arrive (or storage hiccuped): the person can try again with the same URL's file
export const releaseUpload = (id: string) => db().update(mediaAssets).set({ status: 'pending' }).where(and(eq(mediaAssets.id, id), eq(mediaAssets.status, 'processing')));

// Refused for good: the original is deleted by the caller, and the row keeps no key to it
export const rejectUpload = (id: string) => db().update(mediaAssets).set({ status: 'rejected', originalKey: null }).where(eq(mediaAssets.id, id));

type Ready = {
  variants: MediaVariant[];
  width: number;
  height: number;
  contentHash: string;
  alt: string;
  peoplePresence: 'none' | 'authorized';
  authorizationRef: string | null;
};

// Makes the upload ready, and deletes its guard row (the queue's note of the objects the upload wrote) in the same transaction: either both happen or the
// guard stays and the cleanup removes the objects. Says whether the row took it: an upload erased while it was being processed stays a tombstone
export const completeUpload = (id: string, ready: Ready, { database = db(), guardId = null }: { database?: Pick<ReturnType<typeof db>, 'transaction'>; guardId?: string | null } = {}) =>
  database.transaction(async (tx) => {
    const done = (await tx.update(mediaAssets).set({ ...ready, status: 'ready', originalKey: null }).where(and(eq(mediaAssets.id, id), isNull(mediaAssets.deletedAt))).returning({ id: mediaAssets.id })).length > 0;
    if (done && guardId) await tx.delete(mediaCleanup).where(eq(mediaCleanup.id, guardId));

    return done;
  });
