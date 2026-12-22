import type { JSONContent } from '@tiptap/core';
import { and, eq, inArray, isNull, like } from 'drizzle-orm';
import { updateTag } from 'next/cache';
import { storage } from '@/shared/adapters/storage';
import { type Actor, can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import type { Transaction } from '@/shared/db/client';
import { authors, mediaAssets, postAuthors, postRevisions, postTerms, posts, slugHistory } from '@/shared/db/schema';
import { publishTags } from '@/shared/cache-tags';
import { canonicalVariant } from '@/shared/media-variants';
import { mediaIdsOf } from './body-images';
import { storeCard } from './card-store';
import type { MediaPort } from './media-port';
import { audit, coverAltOf, failure, keepVersion, latestSubmitted, loadPost, missingFrom, ownerOf, sameVersion, storedBody, taxonomyFacts, usableCover, versionMatches } from './drafts';
import { revisionColumns } from './revision-columns';
import { summaryOf } from './summary';
import type { PreviewResult, StepResult } from './dto';
import { type OgInput, previewDataUrl, renderOgCard } from './og-card';
import { chooseSlug, slugBase } from './slug-choice';
import { keepValid } from './taxonomy';

// Publishing is one transaction (the public tables, the revision readers draw from, the address, the audit line) followed by two best-effort steps
// that never undo it: the share card, and the cache invalidation, which runs last so a reader that misses the cache sees the finished post.
// Every read happens before the transaction opens: the local database serves one connection, and a query inside a transaction that asks the
// pool for another would wait for itself forever.
export type CardText = { brand: string; byline: (names: string[]) => string };

const uniqueViolation = (error: unknown): boolean => typeof error === 'object' && error !== null && ('code' in error ? error.code === '23505' : 'cause' in error && uniqueViolation(error.cause));

const oldSets = async (postId: string) => {
  const [authorRows, termRows] = await Promise.all([
    db().select({ id: postAuthors.authorId }).from(postAuthors).where(eq(postAuthors.postId, postId)),
    db().select({ id: postTerms.termId }).from(postTerms).where(eq(postTerms.postId, postId)),
  ]);

  return { authorIds: authorRows.map((row) => row.id), termIds: termRows.map((row) => row.id) };
};

// The pictures a post's published revision shows: its body's images and its cover
const publishedMediaOf = async (postId: string, reader: Pick<ReturnType<typeof db>, 'select'> = db()) => {
  const [revision] = await reader
    .select({ body: postRevisions.body, coverMediaId: postRevisions.coverMediaId })
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(eq(posts.id, postId))
    .limit(1);

  return revision ? [...new Set([...mediaIdsOf(revision.body as JSONContent), ...(revision.coverMediaId ? [revision.coverMediaId] : [])])] : [];
};

const invalidate = (postId: string, authorIds: string[], termIds: string[]) => {
  for (const tag of publishTags(postId, authorIds, termIds)) updateTag(tag);
};

// What the card is drawn over: the post's cover when it has one and storage can read it, nothing otherwise
const coverArt = async (coverMediaId: string | null) => {
  if (!coverMediaId) return null;
  const [asset] = await db().select({ variants: mediaAssets.variants }).from(mediaAssets).where(and(eq(mediaAssets.id, coverMediaId), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt))).limit(1);
  const widest = asset ? canonicalVariant(asset.variants) : undefined;

  return widest ? storage().get(widest.key, 8 * 1024 * 1024).catch(() => null) : null;
};

const cardInput = async (row: { id: string; title: string; coverMediaId: string | null }, authorIds: string[], text: CardText): Promise<OgInput> => {
  const rows = authorIds.length === 0 ? [] : await db().select({ id: authors.id, name: authors.displayName }).from(authors).where(inArray(authors.id, authorIds));
  const names = authorIds.flatMap((id) => rows.find((row) => row.id === id)?.name ?? []);

  return { postId: row.id, title: row.title, byline: text.byline(names), brand: text.brand, art: await coverArt(row.coverMediaId) };
};

const takenSlugs = async (tx: Pick<Transaction, 'select'>, locale: string, base: string) => {
  const [inPosts, inHistory] = await Promise.all([
    tx.select({ slug: posts.slug }).from(posts).where(and(eq(posts.locale, locale), like(posts.slug, `${base}%`))),
    tx.select({ slug: slugHistory.slug }).from(slugHistory).where(and(eq(slugHistory.locale, locale), like(slugHistory.slug, `${base}%`))),
  ]);

  return new Set([...inPosts.flatMap((row) => row.slug ?? []), ...inHistory.map((row) => row.slug)]);
};

// The card people will see when the post is shared and the address it will have, for the publish dialog. With a revision, the ones of what was submitted
export const previewCard = async (actor: Actor, { id, revisionId }: { id: string; revisionId?: string }, text: CardText, addressOf: (slug: string) => string): Promise<PreviewResult> => {
  const row = await loadPost(id);
  if (!row || !can(actor, 'post:edit', ownerOf(row))) return failure('notFound');
  const submitted = revisionId ? await latestSubmitted(id) : null;
  if (revisionId && submitted?.id !== revisionId) return failure('conflict');
  const shown = submitted ?? { ...row, taxonomy: row.draftTaxonomy };
  const slug = row.slug ?? chooseSlug(shown.title, id, await takenSlugs(db(), row.locale, slugBase(shown.title)));

  return { status: 'ok', dataUrl: await previewDataUrl(await renderOgCard(await cardInput({ ...shown, id }, shown.taxonomy.authorIds, text))), address: addressOf(slug) };
};

// What goes out: the working draft as this version of it, or the revision that was submitted, whatever the draft has become since
export type PublishInput = { id: string } & ({ version: string } | { revisionId: string });

// gate is what the route adds to publishing: another module's check that nothing unreviewed would go out with the post. It runs after the role and the
// version, and the post's cover is checked again under the lock, so a cover swapped after the gate answered stops the publish instead of going out.
// media is the other thing the route adds: the pictures this post shows get their public copy in the transaction, after the post is locked and its
// version checked, so a stale tab never makes anything public, and a picture an editor withdrew meanwhile stops the publish (conflict). Before the
// transaction a guard row is committed for the copies it is about to make; the transaction deletes it. A publish that fails, or a server that dies,
// after the copy leaves the row for the cleanup to find, and the cleanup removes those copies unless a published revision shows them by then
export const publish = async (actor: Actor, input: PublishInput, text: CardText, gate: (postId: string, coverMediaId: string | null) => Promise<boolean>, media: MediaPort): Promise<StepResult> => {
  if (!can(actor, 'post:publish')) return failure('forbidden');
  const row = await loadPost(input.id);
  if (!row) return failure('notFound');
  const reviewing = 'revisionId' in input;
  if (reviewing && row.status !== 'in_review') return failure('state');
  const submitted = reviewing ? await latestSubmitted(row.id) : null;
  if (reviewing ? submitted?.id !== input.revisionId : !sameVersion(row.updatedAt, input.version)) return failure('conflict');
  const source = submitted ?? { ...row, taxonomy: row.draftTaxonomy, coverAlt: await coverAltOf(row) };
  const body = await storedBody(actor, row.id, source.body);
  if (!body.ok) return failure(body.error);
  const taxonomy = keepValid(source.taxonomy, await taxonomyFacts(), actor);
  const { coverAlt, coverMediaId } = await usableCover(source);
  const missing = await missingFrom({ title: source.title, body: body.body, taxonomy, coverMediaId, coverAlt });
  if (missing.length > 0) return failure('incomplete', missing);
  if (!(await gate(row.id, coverMediaId))) return failure('illustrations');
  const before = await oldSets(row.id);
  const shown = [...new Set([...body.mediaIds, ...(coverMediaId ? [coverMediaId] : [])])];
  const going = { title: source.title, summary: summaryOf({ summary: source.summary, body: body.body }), format: source.format, body: body.body, coverMediaId };
  // Under the lock: the same version of the draft, with the cover the gate saw; or the same submission, still the newest one and still in review
  const still = reviewing ? eq(posts.status, 'in_review') : versionMatches(input.version);

  const now = new Date();
  const guardId = await media.guard(shown);
  let retired: string[] = [];
  let revisionId = '';
  let slug = row.slug;
  try {
    slug = await db().transaction(async (tx) => {
      const [locked] = await tx.select({ slug: posts.slug, firstPublishedAt: posts.firstPublishedAt, coverMediaId: posts.coverMediaId }).from(posts).where(and(eq(posts.id, row.id), still, isNull(posts.deletedAt))).for('update');
      if (!locked || (reviewing ? (await latestSubmitted(row.id, tx))?.id !== input.revisionId : locked.coverMediaId !== row.coverMediaId)) throw new Error('stale');
      const shownBefore = await publishedMediaOf(row.id, tx);
      await media.promote(tx, shown, guardId);
      const finalSlug = locked.slug ?? chooseSlug(going.title, row.id, await takenSlugs(tx, row.locale, slugBase(going.title)));
      const [revision] = await tx
        .insert(postRevisions)
        .values({ postId: row.id, kind: 'published', createdById: actor.userId, ...revisionColumns(going, taxonomy, coverAlt) })
        .returning({ id: postRevisions.id });
      if (!revision) throw new Error('no revision');
      revisionId = revision.id;
      if (!locked.slug) await tx.insert(slugHistory).values({ entityType: 'post', entityId: row.id, locale: row.locale, slug: finalSlug });
      await tx
        .update(posts)
        .set({
          status: 'published',
          slug: finalSlug,
          publishedRevisionId: revision.id,
          primaryTopicId: taxonomy.primaryTopicId,
          firstPublishedAt: locked.firstPublishedAt ?? now,
          lastPublishedAt: now,
          ...(reviewing ? keepVersion : { updatedAt: now }),
        })
        .where(eq(posts.id, row.id));
      await tx.delete(postAuthors).where(eq(postAuthors.postId, row.id));
      await tx.delete(postTerms).where(eq(postTerms.postId, row.id));
      await tx.insert(postAuthors).values(taxonomy.authorIds.map((authorId, position) => ({ postId: row.id, authorId, position })));
      if (taxonomy.termIds.length > 0) await tx.insert(postTerms).values(taxonomy.termIds.map((termId) => ({ postId: row.id, termId })));
      await audit(tx, actor.userId, locked.firstPublishedAt ? 'post.republish' : 'post.publish', row.id, {
        revisionId: revision.id,
        slug: finalSlug,
        imageIds: body.mediaIds,
      });
      // A picture the last revision showed and this one does not has no reason to stay public: queued here, next to the change that made it so
      retired = await media.retireIn(tx, shownBefore.filter((id) => !shown.includes(id)));

      return finalSlug;
    });
  } catch (error) {
    // The copies this publish may have made: removed unless a published revision shows them (the guard row says which)
    if (guardId) await media.process([guardId]);
    if (error instanceof Error && (error.message === 'stale' || error.name === 'MediaGone' || error.name === 'GuardLost')) return failure('conflict');
    // Two editors publishing namesakes at once: the unique address went to the other one
    if (uniqueViolation(error)) return failure('conflict');
    throw error;
  }

  // The card: best effort, after the post is public. A failure leaves the post without one (the page then has no og:image) and is logged by renderOgCard.
  // Its key is written down (a guard row, committed) before the object exists, and the post only points at it if, under the post's lock, it is still the
  // post this publish made: published, with the revision this publish wrote, the same cover, and that cover not withdrawn. Otherwise the card is
  // queued for deletion instead, and so is the one it would have replaced when it does take its place
  try {
    const card = await renderOgCard(await cardInput({ id: row.id, title: going.title, coverMediaId }, taxonomy.authorIds, text));
    const cardGuard = await media.guard([], [card.key]);
    try {
      await storage().put(card.key, card.jpeg, 'image/jpeg', card.cacheControl);
      const queuedCard = await db().transaction((tx) => storeCard(tx, media, { postId: row.id, revisionId, coverMediaId, cardKey: card.key, guardId: cardGuard }));
      retired = [...retired, ...queuedCard];
    } catch (error) {
      if (cardGuard) await media.process([cardGuard]);
      throw error;
    }
  } catch (error) {
    console.error(`og: no card for post ${row.id} (${error instanceof Error ? error.name : 'unknown'})`);
  }
  const { settled } = await media.process(retired);
  invalidate(row.id, [...before.authorIds, ...taxonomy.authorIds], [...before.termIds, ...taxonomy.termIds]);

  // The version this publish wrote, not the one there is by now: someone may have saved while the card was drawn, and that must be a conflict
  return { status: 'ok', version: (reviewing ? row.updatedAt : now).toISOString(), postStatus: 'published', slug, ...(settled ? {} : { warning: 'cleanup' as const }) };
};

// Takes a post off the public site: readers get a 404 on its address, its author and term pages and the feed stop listing it, its share card and
// the public copies of its pictures (unless another published post shows them) are deleted, and the CDN is told to forget them. The deletions are
// queued in the same transaction as the unpublish and run after it commits, a failed one stays queued for the next run. The private variants stay, so
// the same post can come back at the same address with the same pictures. Unpublishing is not erasing: a picture that must go for good is
// withdrawn (withdraw.ts)
export const unpublish = async (actor: Actor, input: { id: string; version: string }, media: Pick<MediaPort, 'retireIn' | 'process'>): Promise<StepResult> => {
  if (!can(actor, 'post:unpublish')) return failure('forbidden');
  const row = await loadPost(input.id);
  if (!row) return failure('notFound');
  if (row.status !== 'published') return failure('state');
  if (!sameVersion(row.updatedAt, input.version)) return failure('conflict');
  const before = await oldSets(row.id);

  const now = new Date();
  const queued = await db().transaction(async (tx) => {
    const [locked] = await tx.select({ card: posts.ogImageKey }).from(posts).where(and(eq(posts.id, row.id), eq(posts.status, 'published'), versionMatches(input.version))).for('update');
    if (!locked) return null;
    const shown = await publishedMediaOf(row.id, tx);
    await tx.update(posts).set({ status: 'unpublished', publishedRevisionId: null, primaryTopicId: null, ogImageKey: null, updatedAt: now }).where(eq(posts.id, row.id));
    await tx.delete(postAuthors).where(eq(postAuthors.postId, row.id));
    await tx.delete(postTerms).where(eq(postTerms.postId, row.id));
    await audit(tx, actor.userId, 'post.unpublish', row.id);

    // The share card leaves the post and joins the queue in this same transaction: no crash between the two can lose it
    return media.retireIn(tx, shown, locked.card ? [locked.card] : []);
  });
  if (!queued) return failure('conflict');
  // The pages stop being served first; the objects go after, so no reader gets a page whose pictures are already gone
  invalidate(row.id, before.authorIds, before.termIds);
  const { settled } = await media.process(queued);

  return { status: 'ok', version: now.toISOString(), postStatus: 'unpublished', slug: row.slug, ...(settled ? {} : { warning: 'cleanup' as const }) };
};
