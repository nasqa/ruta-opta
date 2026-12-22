import type { JSONContent } from '@tiptap/core';
import { and, asc, eq, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { type Actor, can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import { bodyHasImage } from '@/shared/db/media-refs';
import { auditEvents, mediaAssets, postRevisions, posts } from '@/shared/db/schema';
import { mediaIdsOf } from './body-images';
import { trashDays } from './constants';
import { type LoadedPost, audit, failure, keepVersion, loadPost } from './drafts';
import type { TrashResult } from './dto';
import type { Db, MediaPort } from './media-port';
import { unpublish } from './publish';

const mayTrash = (actor: Actor, row: LoadedPost) => can(actor, 'post:trash', { createdById: row.createdById, authorIds: row.draftTaxonomy.authorIds, published: row.status === 'published' });
const expired = sql`now() - make_interval(days => ${trashDays})`;

// Out of the desk, and off the site when it was published, for trashDays; then purgeTrash deletes it. A post in review leaves the editors' queue with it
export const trashPost = async (actor: Actor, id: string, media: Pick<MediaPort, 'retireIn' | 'process'>): Promise<TrashResult> => {
  const row = await loadPost(id);
  if (!row || !mayTrash(actor, row)) return failure('notFound');
  if (row.status === 'published') {
    const down = await unpublish(actor, { id, version: row.updatedAt.toISOString() }, media);
    if (down.status === 'error') return failure(down.error);
  }
  const done = await db().transaction(async (tx) => {
    const [updated] = await tx
      .update(posts)
      .set({ deletedAt: sql`now()`, status: sql`case when ${posts.status} = 'in_review' then 'draft'::post_status else ${posts.status} end`, ...keepVersion })
      .where(and(eq(posts.id, id), ne(posts.status, 'published'), isNull(posts.deletedAt)))
      .returning({ id: posts.id });
    if (updated) await audit(tx, actor.userId, 'post.trash', id);

    return Boolean(updated);
  });

  return done ? { status: 'ok' } : failure('conflict');
};

// "Undo", for as long as the post is there. A post that was published comes back unpublished
export const restorePost = async (actor: Actor, id: string): Promise<TrashResult> => {
  const row = await loadPost(id, { trashed: true });
  if (!row || !mayTrash(actor, row)) return failure('notFound');
  await db().transaction(async (tx) => {
    await tx.update(posts).set({ deletedAt: null, ...keepVersion }).where(eq(posts.id, id));
    await audit(tx, actor.userId, 'post.restore', id);
  });

  return { status: 'ok' };
};

// Run on a schedule: deletes for good what has been in the trash for trashDays, a few at a time, each in its own transaction. With the post go its versions
// and every picture that was its own and that no other post, in its draft or in any version, shows. Its old address stays taken (slug_history), so it can
// never lead to something else. Returns the queued deletions for the caller to run after
export const purgeTrash = async (database: Db, media: Pick<MediaPort, 'eraseIn'>, limit = 20): Promise<{ posts: number; queued: string[] }> => {
  const due = await database.select({ id: posts.id }).from(posts).where(lt(posts.deletedAt, expired)).orderBy(asc(posts.deletedAt)).limit(limit);
  const queued: string[] = [];
  for (const { id } of due) {
    const rows = await database.transaction(async (tx) => {
      const [post] = await tx.select({ body: posts.body, cover: posts.coverMediaId, card: posts.ogImageKey }).from(posts).where(and(eq(posts.id, id), lt(posts.deletedAt, expired))).for('update');
      if (!post) return [];
      const [own, versions] = await Promise.all([
        tx.select({ id: mediaAssets.id }).from(mediaAssets).where(and(eq(mediaAssets.postId, id), isNull(mediaAssets.deletedAt))),
        tx.select({ body: postRevisions.body, cover: postRevisions.coverMediaId }).from(postRevisions).where(eq(postRevisions.postId, id)),
      ]);
      const candidates = [...new Set([...own.map((asset) => asset.id), ...[post, ...versions].flatMap((version) => [...mediaIdsOf(version.body as JSONContent), ...(version.cover ? [version.cover] : [])])])];
      const leaving: string[] = [];
      for (const mediaId of candidates) {
        const [draft] = await tx.select({ id: posts.id }).from(posts).where(and(ne(posts.id, id), or(eq(posts.coverMediaId, mediaId), bodyHasImage(posts.body, mediaId)))).limit(1);
        const [version] = draft ? [draft] : await tx.select({ id: postRevisions.id }).from(postRevisions).where(and(ne(postRevisions.postId, id), or(eq(postRevisions.coverMediaId, mediaId), bodyHasImage(postRevisions.body, mediaId)))).limit(1);
        if (!version) leaving.push(mediaId);
      }
      const known = leaving.length === 0 ? [] : (await tx.select({ id: mediaAssets.id }).from(mediaAssets).where(and(inArray(mediaAssets.id, leaving), isNull(mediaAssets.deletedAt)))).map((asset) => asset.id);
      const erased = await media.eraseIn(tx, known, post.card ? [post.card] : []);
      await tx.delete(posts).where(eq(posts.id, id));
      await tx.insert(auditEvents).values({ action: 'post.purge', entityType: 'post', entityId: id });

      return erased;
    });
    queued.push(...rows);
  }

  return { posts: due.length, queued };
};
