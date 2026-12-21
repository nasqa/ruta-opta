import { and, eq, inArray, isNull, like } from 'drizzle-orm';
import { updateTag } from 'next/cache';
import { storage } from '@/shared/adapters/storage';
import { type Actor, can } from '@/shared/auth/actor';
import { db } from '@/shared/db/client';
import type { Transaction } from '@/shared/db/client';
import { authors, mediaAssets, postAuthors, postRevisions, postTerms, posts, slugHistory } from '@/shared/db/schema';
import { publishTags } from '@/shared/cache-tags';
import { canonicalVariant } from '@/shared/media-variants';
import { audit, coverAltOf, failure, loadPost, ownerOf, sameVersion, storedBody, taxonomyFacts, versionMatches } from './drafts';
import type { PostRow } from './drafts';
import { revisionColumns } from './revision-columns';
import type { PreviewResult, StepResult } from './dto';
import { type OgInput, previewDataUrl, renderOgCard } from './og-card';
import { missingFor } from './readiness';
import { chooseSlug, slugBase } from './slug-choice';
import { checkTaxonomy } from './taxonomy';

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

const invalidate = (postId: string, authorIds: string[], termIds: string[]) => {
  for (const tag of publishTags(postId, authorIds, termIds)) updateTag(tag);
};

// What the card is drawn over: the post's cover when it has one and storage can read it, nothing otherwise
const coverArt = async (coverMediaId: string | null) => {
  if (!coverMediaId) return null;
  const [asset] = await db().select({ variants: mediaAssets.variants }).from(mediaAssets).where(and(eq(mediaAssets.id, coverMediaId), eq(mediaAssets.status, 'ready'))).limit(1);
  const widest = asset ? canonicalVariant(asset.variants) : undefined;

  return widest ? storage().get(widest.key, 8 * 1024 * 1024).catch(() => null) : null;
};

const cardInput = async (row: Pick<PostRow, 'id' | 'title' | 'coverMediaId'>, authorIds: string[], text: CardText): Promise<OgInput> => {
  const rows = authorIds.length === 0 ? [] : await db().select({ id: authors.id, name: authors.displayName }).from(authors).where(inArray(authors.id, authorIds));
  const names = authorIds.flatMap((id) => rows.find((row) => row.id === id)?.name ?? []);

  return { postId: row.id, title: row.title, byline: text.byline(names), brand: text.brand, art: await coverArt(row.coverMediaId) };
};

export const previewCard = async (actor: Actor, id: string, text: CardText): Promise<PreviewResult> => {
  const row = await loadPost(id);
  if (!row || !can(actor, 'post:edit', ownerOf(row))) return failure('notFound');

  return { status: 'ok', dataUrl: await previewDataUrl(await renderOgCard(await cardInput(row, row.draftTaxonomy.authorIds, text))) };
};

const takenSlugs = async (tx: Transaction, locale: string, base: string) => {
  const [inPosts, inHistory] = await Promise.all([
    tx.select({ slug: posts.slug }).from(posts).where(and(eq(posts.locale, locale), like(posts.slug, `${base}%`))),
    tx.select({ slug: slugHistory.slug }).from(slugHistory).where(and(eq(slugHistory.locale, locale), like(slugHistory.slug, `${base}%`))),
  ]);

  return new Set([...inPosts.flatMap((row) => row.slug ?? []), ...inHistory.map((row) => row.slug)]);
};

export type PublishInput = { id: string; version: string; peopleConfirmed: boolean };

// gate is what the route adds to publishing: another module's check that nothing unreviewed would go out with the post. It runs after the role and the
// version, and the post's cover is checked again under the lock, so a cover swapped after the gate answered stops the publish instead of going out
export const publish = async (actor: Actor, input: PublishInput, text: CardText, gate: (postId: string) => Promise<boolean>): Promise<StepResult> => {
  if (!can(actor, 'post:publish')) return failure('forbidden');
  const row = await loadPost(input.id);
  if (!row) return failure('notFound');
  if (!sameVersion(row.updatedAt, input.version)) return failure('conflict');
  const missing = missingFor({ title: row.title, summary: row.summary, body: row.body, taxonomy: row.draftTaxonomy });
  if (missing.length > 0) return failure('incomplete', missing);
  const body = await storedBody(actor, row.id, row.body);
  if (!body.ok) return failure(body.error);
  const checked = checkTaxonomy(row.draftTaxonomy, await taxonomyFacts(), actor);
  if (!checked.ok) return failure('taxonomy');
  if (!(await gate(row.id))) return failure('illustrations');
  const people = await db()
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(inArray(mediaAssets.id, body.assets.map((asset) => asset.id)), eq(mediaAssets.peoplePresence, 'authorized')));
  if (people.length > 0 && !input.peopleConfirmed) return failure('people');
  const before = await oldSets(row.id);
  const coverAlt = await coverAltOf(row.coverMediaId);
  const { taxonomy } = checked;

  const now = new Date();
  let slug = row.slug;
  try {
    slug = await db().transaction(async (tx) => {
      const [locked] = await tx.select({ slug: posts.slug, firstPublishedAt: posts.firstPublishedAt, coverMediaId: posts.coverMediaId }).from(posts).where(and(eq(posts.id, row.id), versionMatches(input.version), isNull(posts.deletedAt))).for('update');
      if (!locked || locked.coverMediaId !== row.coverMediaId) throw new Error('stale');
      const finalSlug = locked.slug ?? chooseSlug(row.title, row.id, await takenSlugs(tx, row.locale, slugBase(row.title)));
      const [revision] = await tx
        .insert(postRevisions)
        .values({ postId: row.id, kind: 'published', createdById: actor.userId, ...revisionColumns({ ...row, body: body.body }, taxonomy, coverAlt) })
        .returning({ id: postRevisions.id });
      if (!revision) throw new Error('no revision');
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
          updatedAt: now,
        })
        .where(eq(posts.id, row.id));
      await tx.delete(postAuthors).where(eq(postAuthors.postId, row.id));
      await tx.delete(postTerms).where(eq(postTerms.postId, row.id));
      await tx.insert(postAuthors).values(taxonomy.authorIds.map((authorId, position) => ({ postId: row.id, authorId, position })));
      if (taxonomy.termIds.length > 0) await tx.insert(postTerms).values(taxonomy.termIds.map((termId) => ({ postId: row.id, termId })));
      await audit(tx, actor.userId, locked.firstPublishedAt ? 'post.republish' : 'post.publish', row.id, {
        revisionId: revision.id,
        slug: finalSlug,
        imageIds: body.assets.map((asset) => asset.id),
        peopleConfirmed: people.length > 0,
      });

      return finalSlug;
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'stale') return failure('conflict');
    // Two editors publishing namesakes at once: the unique address went to the other one
    if (uniqueViolation(error)) return failure('conflict');
    throw error;
  }

  // The card: best effort, after the post is public. A failure leaves the post without one (the page then has no og:image) and is logged by renderOgCard
  const stale = (await db().select({ key: posts.ogImageKey }).from(posts).where(eq(posts.id, row.id)).limit(1))[0]?.key ?? null;
  try {
    const card = await renderOgCard(await cardInput(row, taxonomy.authorIds, text));
    await storage().put(card.key, card.jpeg, 'image/jpeg', card.cacheControl);
    await db().update(posts).set({ ogImageKey: card.key }).where(eq(posts.id, row.id));
    if (stale && stale !== card.key) await storage().delete(stale).catch(() => undefined);
  } catch (error) {
    console.error(`og: no card for post ${row.id} (${error instanceof Error ? error.name : 'unknown'})`);
  }
  invalidate(row.id, [...before.authorIds, ...taxonomy.authorIds], [...before.termIds, ...taxonomy.termIds]);
  const [current] = await db().select({ updatedAt: posts.updatedAt }).from(posts).where(eq(posts.id, row.id)).limit(1);

  return { status: 'ok', version: (current?.updatedAt ?? now).toISOString(), postStatus: 'published', slug };
};

// Takes a post off the public site: readers get a 404 on its address, its author and term pages and the feed stop listing it, its share card is
// deleted. The address and its history stay, so the same post can come back at the same place
export const unpublish = async (actor: Actor, input: { id: string; version: string }): Promise<StepResult> => {
  if (!can(actor, 'post:unpublish')) return failure('forbidden');
  const row = await loadPost(input.id);
  if (!row) return failure('notFound');
  if (row.status !== 'published') return failure('state');
  if (!sameVersion(row.updatedAt, input.version)) return failure('conflict');
  const before = await oldSets(row.id);
  const key = (await db().select({ key: posts.ogImageKey }).from(posts).where(eq(posts.id, row.id)).limit(1))[0]?.key ?? null;

  const now = new Date();
  const done = await db().transaction(async (tx) => {
    const [updated] = await tx
      .update(posts)
      .set({ status: 'unpublished', publishedRevisionId: null, primaryTopicId: null, ogImageKey: null, updatedAt: now })
      .where(and(eq(posts.id, row.id), versionMatches(input.version)))
      .returning({ id: posts.id });
    if (!updated) return false;
    await tx.delete(postAuthors).where(eq(postAuthors.postId, row.id));
    await tx.delete(postTerms).where(eq(postTerms.postId, row.id));
    await audit(tx, actor.userId, 'post.unpublish', row.id);

    return true;
  });
  if (!done) return failure('conflict');
  if (key) await storage().delete(key).catch(() => undefined);
  invalidate(row.id, before.authorIds, before.termIds);

  return { status: 'ok', version: now.toISOString(), postStatus: 'unpublished', slug: row.slug };
};
