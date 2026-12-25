import type { JSONContent } from '@tiptap/core';
import { asc, eq, inArray, or, sql } from 'drizzle-orm';
import { type Actor, can } from '@/shared/auth/policy';
import { publishTags } from '@/shared/cache-tags';
import { bodyHasImage } from '@/shared/db/media-refs';
import { auditEvents, postAuthors, postRevisions, postTerms, posts } from '@/shared/db/schema';
import { removeImages } from './body-images';
import type { WithdrawReason } from './constants';
import type { WithdrawResult } from './dto';
import type { Db, MediaPort } from './media-port';

// The two ways a picture leaves the posts that use it for good: an editor withdraws it (a family withdrew consent, or the people in it turn out not to
// be what the form said), or the account that uploaded it is deleted while no published post shows it. In both, ONE transaction does everything
// that matters: the posts that show it are locked first (the order every transaction here uses: posts, then assets), the media module tombstones the
// asset and queues the deletion of every copy of its bytes, the drafts lose it, a share card drawn over it leaves with it, and the audit row is
// written. Only then, after the commit, are the cached pages dropped, the objects deleted and the CDN told; a failure there leaves the queued rows for the next run, never a
// picture that is half withdrawn. The database is injected, like the illustrations' use cases, so the tests run the SQL
export type WithdrawDeps = {
  db: Db;
  media: Pick<MediaPort, 'eraseIn' | 'process'>;
  invalidate: (tags: string[]) => void;
  now?: () => Date;
};

const referencing = (mediaId: string) => or(eq(posts.coverMediaId, mediaId), bodyHasImage(posts.body, mediaId));

// The posts whose draft or live revision shows any of these pictures, locked in id order. Everything below runs with them locked
const lockPostsShowing = (tx: Db, mediaIds: string[]) =>
  tx
    .select({
      id: posts.id,
      status: posts.status,
      deletedAt: posts.deletedAt,
      body: posts.body,
      coverMediaId: posts.coverMediaId,
      ogImageKey: posts.ogImageKey,
      revisionCover: postRevisions.coverMediaId,
      inRevision: sql<boolean>`coalesce(${or(...mediaIds.flatMap((id) => [eq(postRevisions.coverMediaId, id), bodyHasImage(postRevisions.body, id)]))}, false)`,
    })
    .from(posts)
    .leftJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(or(...mediaIds.flatMap((id) => [referencing(id), eq(postRevisions.coverMediaId, id), bodyHasImage(postRevisions.body, id)])))
    .orderBy(asc(posts.id))
    .for('update', { of: posts });

// Takes the pictures out of the working draft of every post that has them (body and cover) and moves the draft on, so a tab that is open on it
// sees a conflict instead of saving the picture back. The published revisions are history and are not rewritten: readers stop drawing a picture
// that is a tombstone, and the next publish writes a revision without it. The posts are locked by the caller
export const clearMediaIn = async (tx: Db, mediaIds: string[], now: Date, rows: { id: string; body: unknown; coverMediaId: string | null }[]) => {
  const ids = new Set(mediaIds);
  for (const row of rows) {
    await tx
      .update(posts)
      .set({ body: removeImages(row.body as JSONContent, ids), ...(row.coverMediaId && ids.has(row.coverMediaId) ? { coverMediaId: null, coverAlt: null } : {}), updatedAt: now })
      .where(eq(posts.id, row.id));
  }
};

// An editor's "withdraw this image". Any picture the post's draft or its live revision shows may be withdrawn (the page lists them); the effect is
// global, because the bytes are one object: every post that used it loses it
export const withdrawImage = async (deps: WithdrawDeps, actor: Actor, input: { postId: string; mediaId: string; reason: WithdrawReason }): Promise<WithdrawResult> => {
  if (!can(actor, 'post:unpublish')) return { status: 'error', error: 'forbidden' };
  const { db, media } = deps;
  const { mediaId } = input;
  const now = (deps.now ?? (() => new Date()))();

  try {
    const done = await db.transaction(async (tx) => {
      const rows = await lockPostsShowing(tx, [mediaId]);
      if (!rows.some((row) => row.id === input.postId && !row.deletedAt)) return null;
      // A share card is drawn over the cover, so a card made over this picture holds it too: it leaves with it
      const cards = rows.filter((row) => (row.coverMediaId === mediaId || row.revisionCover === mediaId) && row.ogImageKey);
      const queued = await media.eraseIn(tx, [mediaId], [...new Set(cards.flatMap((row) => (row.ogImageKey ? [row.ogImageKey] : [])))]);
      // Every post that shows it moves on, so a published one reads as having changes to publish even when only its live revision has the picture
      await clearMediaIn(tx, [mediaId], now, rows);
      if (cards.length > 0)
        await tx
          .update(posts)
          .set({ ogImageKey: null, updatedAt: now })
          .where(inArray(posts.id, cards.map((row) => row.id)));
      const affected = rows.map((row) => row.id);
      // No name, no address, no text a person wrote: the picture's id, the posts' ids and a reason code
      await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: 'media.withdraw', entityType: 'media', entityId: mediaId, data: { reason: input.reason, postIds: affected } });

      const published = rows.filter((row) => row.status === 'published' && row.inRevision).map((row) => row.id);
      const authorRows = published.length === 0 ? [] : await tx.select({ postId: postAuthors.postId, id: postAuthors.authorId }).from(postAuthors).where(inArray(postAuthors.postId, published));
      const termRows = published.length === 0 ? [] : await tx.select({ postId: postTerms.postId, id: postTerms.termId }).from(postTerms).where(inArray(postTerms.postId, published));
      const idsIn = (found: { postId: string; id: string }[], postId: string) => found.filter((row) => row.postId === postId).map((row) => row.id);

      return { queued, republish: published.length > 0, stale: published.flatMap((postId) => publishTags(postId, idsIn(authorRows, postId), idsIn(termRows, postId))) };
    });
    if (!done) return { status: 'error', error: 'notFound' };

    // The pages that drew the picture, and every list that shows its cover, are read again. First of all, and with nothing left to look up: the storage
    // and the CDN may be slow or the function may stop, and the pages must have let the picture go by then
    if (done.stale.length > 0) deps.invalidate([...new Set(done.stale)]);
    const { settled } = await media.process(done.queued);

    return { status: 'ok', republish: done.republish, ...(settled ? {} : { warning: 'cleanup' as const }) };
  } catch (error) {
    console.error(`editor: an image was not withdrawn (${error instanceof Error ? error.name : 'unknown'})`);

    return { status: 'error', error: 'unavailable' };
  }
};

const bodyHasImageIn = (body: unknown, mediaId: string): boolean => {
  const doc = body as JSONContent;

  return (doc.type === 'image' && doc.attrs?.mediaId === mediaId) || (doc.content ?? []).some((child) => bodyHasImageIn(child, mediaId));
};

// The account's own uploads that no published post shows leave with it: tombstoned and queued in one transaction, the drafts that used them lose them,
// and the caller deletes the account only when this has committed (what is queued is as good as gone: it runs after, and again until it works).
// Returns the queued rows for the caller to run once the account is gone. Read inside the transaction, after the posts that could show them are locked
export const discardAccountUploads = async (db: Db, media: Pick<MediaPort, 'eraseIn' | 'uploadsOf' | 'unshown'>, userId: string, now = new Date()) =>
  db.transaction(async (tx) => {
    const owned = await media.uploadsOf(tx, userId);
    if (owned.length === 0) return [];
    const rows = await lockPostsShowing(tx, owned);
    const leaving = await media.unshown(tx, owned);
    if (leaving.length === 0) return [];
    const queued = await media.eraseIn(tx, leaving);
    await clearMediaIn(tx, leaving, now, rows.filter((row) => leaving.some((id) => row.coverMediaId === id || bodyHasImageIn(row.body, id))));

    return queued;
  });
