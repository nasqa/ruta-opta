import { and, eq, isNull } from 'drizzle-orm';
import type { StoragePort } from '@/shared/adapters/ports';
import type { Actor } from '@/shared/auth/policy';
import { can } from '@/shared/auth/policy';
import { mediaAssets, postAuthors, posts } from '@/shared/db/schema';
import { parsePreviewFile, variantMatches } from '@/shared/media-variants';
import type { Db } from './lifecycle';

// The desk's private view of an upload, for the route handler. An upload is not public until a post that shows it is published, so the writer,
// the post's authors and the editors see it through here, checked against the session on every request.
//   who:  an editor or admin (they review every post); the person who uploaded it; or, once it is part of a post, someone who may edit that post.
//         The upload belongs to no post between the upload and the first save, which is why its owner is let in on their own
//   what: the variant the file name says, found in the row's own list: no storage key is ever made from the URL
// null means "not for you" and "not there" alike, so the route answers the same 404 to both
const maxBytes = 16 * 1024 * 1024;

export const readPreview = async ({ db, storage }: { db: Db; storage: StoragePort }, actor: Actor, postId: string, file: string) => {
  const wanted = parsePreviewFile(file);
  if (!wanted || !can(actor, 'post:create')) return null;
  const [asset] = await db
    .select({ variants: mediaAssets.variants, ownerUserId: mediaAssets.ownerUserId, postId: mediaAssets.postId })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, wanted.assetId), eq(mediaAssets.kind, 'upload'), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)))
    .limit(1);
  if (!asset) return null;
  if (!can(actor, 'post:publish') && asset.ownerUserId !== actor.userId && !(await mayEditPostOf(db, actor, postId, asset.postId))) return null;
  const variant = asset.variants.find((each) => variantMatches(each, wanted));
  const bytes = variant ? await storage.get(variant.key, maxBytes) : null;

  return variant && bytes ? { bytes, contentType: variant.format === 'webp' ? 'image/webp' : 'image/jpeg' } : null;
};

// The upload is in this post, and this person may edit this post: its creator or one of its authors (the working draft's, or the published ones)
const mayEditPostOf = async (db: Db, actor: Actor, postId: string, assetPostId: string | null) => {
  if (assetPostId !== postId) return false;
  const [post] = await db.select({ createdById: posts.createdById, draftTaxonomy: posts.draftTaxonomy }).from(posts).where(and(eq(posts.id, postId), isNull(posts.deletedAt))).limit(1);
  if (!post) return false;
  const published = await db.select({ authorId: postAuthors.authorId }).from(postAuthors).where(eq(postAuthors.postId, postId));

  return can(actor, 'post:edit', { createdById: post.createdById, authorIds: [...new Set([...post.draftTaxonomy.authorIds, ...published.map((row) => row.authorId)])] });
};
