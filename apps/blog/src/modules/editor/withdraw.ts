import type { JSONContent } from '@tiptap/core';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { StoragePort } from '@/shared/adapters/ports';
import { type Actor, can } from '@/shared/auth/policy';
import { publishTags } from '@/shared/cache-tags';
import { bodyHasImage } from '@/shared/db/media-refs';
import { auditEvents, postAuthors, postRevisions, postTerms, posts } from '@/shared/db/schema';
import type * as schema from '@/shared/db/schema';
import { removeImages } from './body-images';
import type { WithdrawReason } from './constants';
import type { WithdrawResult } from './dto';

// The two ways a picture leaves the posts that use it for good: an editor withdraws it (a family withdrew consent, or the people in it turn out
// not to be what the form said), or the account that uploaded it is deleted while no published post shows it. Both remove every copy of the bytes
// first (the media module's erase, handed in: modules do not import each other) and only then change what refers to them, so a failure leaves
// the person able to ask again with nothing half done. Database and storage are injected, like the illustrations' use cases, so the tests run the SQL
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type WithdrawDeps = {
  db: Db;
  media: { erase: (ids: string[]) => Promise<{ settled: boolean }> };
  storage: Pick<StoragePort, 'delete'>;
  // Takes public keys (og/…) whose objects were just deleted
  purge: (publicKeys: string[]) => Promise<void>;
  invalidate: (tags: string[]) => void;
  now?: () => Date;
};

type Reference = { id: string; status: string; body: JSONContent; coverMediaId: string | null; ogImageKey: string | null };

const referencing = (ids: string[]) => or(...ids.flatMap((id) => [eq(posts.coverMediaId, id), bodyHasImage(posts.body, id)]));

const draftsReferencing = async (db: Db, mediaIds: string[]): Promise<Reference[]> =>
  (await db
    .select({ id: posts.id, status: posts.status, body: posts.body, coverMediaId: posts.coverMediaId, ogImageKey: posts.ogImageKey })
    .from(posts)
    .where(and(isNull(posts.deletedAt), referencing(mediaIds)))).map((row) => ({ ...row, body: row.body as JSONContent }));

// Takes the pictures out of every post that has them in its working draft (body and cover). The published revisions are history and are not
// rewritten: readers stop drawing a picture that is deleted, and the next publish writes a revision without it
export const clearMediaFromDrafts = async (db: Db, mediaIds: string[], now = new Date()) => {
  if (mediaIds.length === 0) return;
  const ids = new Set(mediaIds);
  await db.transaction(async (tx) => {
    for (const row of await draftsReferencing(tx, mediaIds)) {
      await tx
        .update(posts)
        .set({ body: removeImages(row.body, ids), coverMediaId: row.coverMediaId && ids.has(row.coverMediaId) ? null : row.coverMediaId, updatedAt: now })
        .where(eq(posts.id, row.id));
    }
  });
};

// An editor's "withdraw this image". Any picture the post's draft or its live revision shows may be withdrawn (the page lists them); the effect is
// global, because the bytes are one object: every post that used it loses it. The order is the bytes first (the pictures, then the share cards
// drawn over them), the references second, the CDN last: a failure before the references change leaves nothing half done, and asking again finishes it
export const withdrawImage = async (deps: WithdrawDeps, actor: Actor, input: { postId: string; mediaId: string; reason: WithdrawReason }): Promise<WithdrawResult> => {
  if (!can(actor, 'post:unpublish')) return { status: 'error', error: 'forbidden' };
  const { db } = deps;
  const { mediaId } = input;
  const [shownHere] = await db
    .select({ id: posts.id })
    .from(posts)
    .leftJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(and(eq(posts.id, input.postId), isNull(posts.deletedAt), or(eq(posts.coverMediaId, mediaId), bodyHasImage(posts.body, mediaId), eq(postRevisions.coverMediaId, mediaId), bodyHasImage(postRevisions.body, mediaId))))
    .limit(1);
  if (!shownHere) return { status: 'error', error: 'notFound' };

  try {
    const now = (deps.now ?? (() => new Date()))();
    const drafts = await draftsReferencing(db, [mediaId]);
    const published = await db
      .select({ id: posts.id, ogImageKey: posts.ogImageKey, coverMediaId: postRevisions.coverMediaId })
      .from(posts)
      .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
      .where(and(eq(posts.status, 'published'), isNull(posts.deletedAt), or(eq(postRevisions.coverMediaId, mediaId), bodyHasImage(postRevisions.body, mediaId))));
    // A share card is drawn over the cover, so a card made over this picture holds it too: it goes with it
    const cards = new Map<string, string>();
    for (const row of [...drafts, ...published]) {
      if (row.coverMediaId === mediaId && row.ogImageKey) cards.set(row.id, row.ogImageKey);
    }
    const keys = [...new Set(cards.values())];

    const { settled } = await deps.media.erase([mediaId]);
    await Promise.all(keys.map((key) => deps.storage.delete(key)));
    await clearMediaFromDrafts(db, [mediaId], now);
    if (cards.size > 0) await db.update(posts).set({ ogImageKey: null, updatedAt: now }).where(inArray(posts.id, [...cards.keys()]));
    const affected = [...new Set([...drafts.map((draft) => draft.id), ...published.map((post) => post.id)])];
    // No name, no address, no text a person wrote: the picture's id, the posts' ids and a reason code
    await db.insert(auditEvents).values({ actorUserId: actor.userId, action: 'media.withdraw', entityType: 'media', entityId: mediaId, data: { reason: input.reason, postIds: affected } });

    let clean = settled;
    if (keys.length > 0) await deps.purge(keys).catch(() => (clean = false));
    // The pages that drew the picture, and every list that shows its post, are read again
    for (const post of published) {
      const [authorRows, termRows] = await Promise.all([
        db.select({ id: postAuthors.authorId }).from(postAuthors).where(eq(postAuthors.postId, post.id)),
        db.select({ id: postTerms.termId }).from(postTerms).where(eq(postTerms.postId, post.id)),
      ]);
      deps.invalidate(publishTags(post.id, authorRows.map((row) => row.id), termRows.map((row) => row.id)));
    }

    return { status: 'ok', republish: published.length > 0, ...(clean ? {} : { warning: 'cleanup' as const }) };
  } catch (error) {
    console.error(`editor: an image was not withdrawn (${error instanceof Error ? error.name : 'unknown'})`);

    return { status: 'error', error: 'unavailable' };
  }
};
