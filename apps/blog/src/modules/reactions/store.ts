import 'server-only';
import { and, count, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db } from '@/shared/db/client';
import { actionLimits, posts, reactions } from '@/shared/db/schema';
import { burst } from './burst';

const kind = 'apoyo';
const burstKey = (userId: string) => `reactions:${userId}`;
// The window comes from the database's clock, so two server instances never disagree about where one ends
const windowStart = sql`date_bin(${sql.raw(`'${burst.windowSeconds} seconds'::interval`)}, now(), 'epoch'::timestamptz)`;

// Only a published, non-deleted post takes a reaction: the foreign key alone would accept a draft's id
export const isPublishedPost = async (postId: string) => {
  const [row] = await db()
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.id, postId), eq(posts.status, 'published'), isNull(posts.deletedAt)))
    .limit(1);

  return Boolean(row);
};

export const countSupport = async (postId: string) => {
  const [row] = await db().select({ total: count() }).from(reactions).where(and(eq(reactions.postId, postId), eq(reactions.kind, kind)));

  return row?.total ?? 0;
};

// The desk's list, in one query
export const countSupportOf = async (postIds: string[]) =>
  postIds.length === 0 ? [] : db().select({ postId: reactions.postId, total: count() }).from(reactions).where(and(inArray(reactions.postId, postIds), eq(reactions.kind, kind))).groupBy(reactions.postId);

export const hasSupport = async (postId: string, userId: string) => {
  const [row] = await db()
    .select({ postId: reactions.postId })
    .from(reactions)
    .where(and(eq(reactions.postId, postId), eq(reactions.userId, userId), eq(reactions.kind, kind)))
    .limit(1);

  return Boolean(row);
};

// The desired state, never a flip: a retry, a double tap or the return from sign-in lands on the same row
export const writeSupport = async (postId: string, userId: string, supported: boolean) => {
  if (supported) await db().insert(reactions).values({ postId, userId, kind }).onConflictDoNothing();
  else await db().delete(reactions).where(and(eq(reactions.postId, postId), eq(reactions.userId, userId), eq(reactions.kind, kind)));
};

// Counts this write against the person's window and says whether it fits. One row per person is all that is kept: the first write of a
// window drops the windows before it
export const consumeBurst = async (userId: string) => {
  const key = burstKey(userId);
  const [row] = await db()
    .insert(actionLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [actionLimits.key, actionLimits.windowStart], set: { count: sql`${actionLimits.count} + 1` } })
    .returning({ count: actionLimits.count });
  if (row.count === 1) await db().delete(actionLimits).where(and(eq(actionLimits.key, key), lt(actionLimits.windowStart, windowStart)));

  return row.count <= burst.max;
};

export const clearBursts = async (userId: string) => {
  await db().delete(actionLimits).where(eq(actionLimits.key, burstKey(userId)));
};

export const supportedPostIds = async (userId: string) =>
  (await db().select({ postId: reactions.postId }).from(reactions).where(and(eq(reactions.userId, userId), eq(reactions.kind, kind)))).map((row) => row.postId);
