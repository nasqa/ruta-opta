import { eq, sql } from 'drizzle-orm';
import { mediaAssets, posts } from '@/shared/db/schema';
import type { Db, MediaPort } from './media-port';

// Points a post at its new share card, inside one transaction and under the post's lock, only if the post is still what the publish that drew the card
// made: published, with the revision that publish wrote, and the cover the card is drawn over not withdrawn meanwhile (a card over a withdrawn picture must
// never be linked). The draft's cover is not compared: it may have moved on while an editor published what was submitted. Anything else queues the card for deletion instead of storing it. Either way the guard row
// written before the card's object existed is released here, so the card is always either the post's or queued: a lost race or a crash cannot orphan it.
// The card it replaces is queued when it takes its place. Returns the queued rows, for the caller to run after the commit
export const storeCard = async (
  tx: Db,
  media: Pick<MediaPort, 'release' | 'retireIn'>,
  input: { postId: string; revisionId: string; coverMediaId: string | null; cardKey: string; guardId: string | null },
) => {
  const [current] = await tx.select({ status: posts.status, revision: posts.publishedRevisionId, key: posts.ogImageKey }).from(posts).where(eq(posts.id, input.postId)).for('update');
  const [cover] = input.coverMediaId ? await tx.select({ deletedAt: mediaAssets.deletedAt }).from(mediaAssets).where(eq(mediaAssets.id, input.coverMediaId)).for('share') : [];
  const intact = current?.status === 'published' && current.revision === input.revisionId && (!input.coverMediaId || (cover !== undefined && cover.deletedAt === null));
  if (input.guardId) await media.release(tx, input.guardId);
  if (!current || !intact) return media.retireIn(tx, [], [input.cardKey]);
  // The card is not an edit: updated_at stays, because it is the version a writer's open tab holds (Drizzle would move it by itself)
  await tx.update(posts).set({ ogImageKey: input.cardKey, updatedAt: sql`${posts.updatedAt}` }).where(eq(posts.id, input.postId));

  return current.key && current.key !== input.cardKey ? media.retireIn(tx, [], [current.key]) : [];
};
