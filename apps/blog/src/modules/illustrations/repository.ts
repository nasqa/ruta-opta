import { and, asc, eq, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type * as schema from '@/shared/db/schema';
import type { Actor } from '@/shared/auth/policy';
import { can } from '@/shared/auth/policy';
import { actionLimits, generations, mediaAssets, postAuthors, posts, styleVersions } from '@/shared/db/schema';
import { abandonedAfterMs, burst, burstKey, burstWindow, monthStart, reserveLockKey } from './caps';
import {
  type Concept,
  IllustrationError,
  type IllustrationCandidate,
  type Purpose,
  type StoredConcept,
  storedConceptSchema,
} from './types';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const counted = ['pending', 'succeeded'] as const;

// The style version a generation points to must be the one in the repository: a missing row means the sync did not run, a different
// checksum means the file changed without a new version
export const styleVersionId = async (db: Db, style: { key: string; version: number; checksum: string }) => {
  const [row] = await db.select({ id: styleVersions.id, checksum: styleVersions.checksum }).from(styleVersions).where(and(eq(styleVersions.key, style.key), eq(styleVersions.version, style.version)));
  if (!row || row.checksum !== style.checksum) throw new IllustrationError('not-synced', `${style.key} v${style.version}: run npm run db:migrate`);
  return row.id;
};

// Who may work on a post is the policy's 'post:edit': editors and admins on any post, a contributor on one they started or are a byline author of.
// The byline is the working draft's authors plus, for a published post, post_authors. Only the columns needed to decide and to brief the art
// director are read: the body stays in the database. Someone who may not edit it gets the same not-found as a post that does not exist
export const loadPost = async (db: Db, actor: Actor, postId: string) => {
  if (!can(actor, 'post:create')) throw new IllustrationError('forbidden');
  const [post] = await db
    .select({ title: posts.title, summary: posts.summary, createdById: posts.createdById, draftTaxonomy: posts.draftTaxonomy })
    .from(posts)
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt)));
  if (!post) throw new IllustrationError('not-found');
  const published = await db.select({ authorId: postAuthors.authorId }).from(postAuthors).where(eq(postAuthors.postId, postId));
  const authorIds = [...post.draftTaxonomy.authorIds, ...published.map((row) => row.authorId)];
  if (!can(actor, 'post:edit', { createdById: post.createdById, authorIds })) throw new IllustrationError('not-found');
  return { title: post.title, summary: post.summary };
};

export const countBatches = async (db: Db, postId: string, purpose: Purpose, perBatch: number) =>
  Math.floor((await db.$count(generations, and(eq(generations.postId, postId), eq(generations.purpose, purpose)))) / perBatch);

// Fixed-window burst limit in action_limits: false once the window's count passes the limit
export const withinBurst = async (db: Db, userId: string, now: Date) => {
  const [row] = await db
    .insert(actionLimits)
    .values({ key: burstKey(userId), windowStart: burstWindow(now), count: 1 })
    .onConflictDoUpdate({ target: [actionLimits.key, actionLimits.windowStart], set: { count: sql`${actionLimits.count} + 1` } })
    .returning({ count: actionLimits.count });
  return row.count <= burst.limit;
};

export type Reservation = { id: string; concept: StoredConcept; prompt: string };

// The caps are checked and the slots taken in one transaction behind an advisory lock, so a render never starts past a cap and two requests
// never share the last slot. The request is all or nothing. Failed and deferred rows do not count (nothing was charged), pending rows do
export const reserve = async (
  db: Db,
  input: {
    userId: string;
    postId: string;
    purpose: Purpose;
    batch: string;
    styleVersionId: string;
    provider: string;
    model: string;
    items: { id: string; concept: Concept; prompt: string }[];
    caps: { author: number; global: number };
    now: Date;
  },
) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${reserveLockKey})`);
    await tx
      .update(generations)
      .set({ status: 'failed', error: 'abandoned' })
      .where(and(eq(generations.status, 'pending'), lt(generations.createdAt, new Date(input.now.getTime() - abandonedAfterMs))));
    const thisMonth = and(gte(generations.createdAt, monthStart(input.now)), inArray(generations.status, [...counted]));
    const wanted = input.items.length;
    if ((await tx.$count(generations, and(thisMonth, eq(generations.requestedById, input.userId)))) + wanted > input.caps.author) throw new IllustrationError('cap-reached', 'author');
    if ((await tx.$count(generations, thisMonth)) + wanted > input.caps.global) throw new IllustrationError('cap-reached', 'global');
    const rows = input.items.map(({ id, concept, prompt }, position) => ({ id, concept: { ...concept, batch: input.batch, position }, prompt }));
    await tx.insert(generations).values(
      rows.map(({ id, concept, prompt }) => ({
        id,
        postId: input.postId,
        requestedById: input.userId,
        styleVersionId: input.styleVersionId,
        provider: input.provider,
        model: input.model,
        purpose: input.purpose,
        concept,
        prompt,
        status: 'pending' as const,
        createdAt: input.now,
      })),
    );
    return rows satisfies Reservation[];
  });

export const usage = async (db: Db, userId: string, caps: { author: number; global: number }, now: Date) => {
  const thisMonth = and(gte(generations.createdAt, monthStart(now)), inArray(generations.status, [...counted]));
  const [author, global] = await Promise.all([db.$count(generations, and(thisMonth, eq(generations.requestedById, userId))), db.$count(generations, thisMonth)]);
  return { author: { used: author, cap: caps.author }, globalExhausted: global >= caps.global };
};

// The processed image of a candidate and its generation settle together: the row never says succeeded without an image behind it
export const saveRender = (
  db: Db,
  input: { id: string; postId: string; ownerUserId: string; status: 'succeeded' | 'deferred'; error: string | null; model: string | undefined; originalKey: string; width: number; height: number; hash: string; costCredits: number },
) =>
  db.transaction(async (tx) => {
    const [media] = await tx
      .insert(mediaAssets)
      .values({ ownerUserId: input.ownerUserId, postId: input.postId, kind: 'illustration', status: 'processing', originalKey: input.originalKey, width: input.width, height: input.height, contentHash: input.hash })
      .returning({ id: mediaAssets.id });
    // The model that drew the image replaces the one asked for, except on a deferral, where the placeholder is not what was asked
    await tx
      .update(generations)
      .set({ status: input.status, error: input.error, mediaAssetId: media.id, costCredits: input.costCredits, ...(input.model && { model: input.model }) })
      .where(eq(generations.id, input.id));
  });

export const markFailed = (db: Db, id: string, code: string) => db.update(generations).set({ status: 'failed', error: code }).where(eq(generations.id, id));
export const markDeferred = (db: Db, id: string, code: string) => db.update(generations).set({ status: 'deferred', error: code }).where(eq(generations.id, id));

const candidateColumns = {
  id: generations.id,
  postId: generations.postId,
  purpose: generations.purpose,
  status: generations.status,
  concept: generations.concept,
  chosen: generations.chosen,
  reviewedAt: generations.reviewedAt,
  error: generations.error,
  createdAt: generations.createdAt,
  mediaId: mediaAssets.id,
  mediaPostId: mediaAssets.postId,
  // The writer's draft description. The public one, media_assets.alt, is set only by an editor's approval
  alt: generations.draftAlt,
  originalKey: mediaAssets.originalKey,
  variants: mediaAssets.variants,
};

const fromGenerations = (db: Db) => db.select(candidateColumns).from(generations).leftJoin(mediaAssets, eq(mediaAssets.id, generations.mediaAssetId));

export type CandidateRow = Awaited<ReturnType<typeof fromGenerations>>[number];

export const candidateRows = async (db: Db, postId: string) => fromGenerations(db).where(eq(generations.postId, postId)).orderBy(asc(generations.createdAt), asc(generations.id));
export const candidateRowsById = async (db: Db, ids: string[]) => fromGenerations(db).where(inArray(generations.id, ids)).orderBy(asc(generations.createdAt), asc(generations.id));
export const candidateRow = async (db: Db, id: string) => {
  const [row] = await fromGenerations(db).where(eq(generations.id, id));
  if (!row || !row.postId) throw new IllustrationError('not-found');
  return { ...row, postId: row.postId };
};

export const toCandidate = (row: CandidateRow, publicUrl: (key: string) => string): IllustrationCandidate => {
  const { batch, position, ...concept } = storedConceptSchema.parse(row.concept);
  const widest = [...(row.variants ?? [])].sort((a, b) => b.width - a.width)[0];
  return {
    id: row.id,
    batch,
    position,
    purpose: row.purpose === 'section' ? 'section' : 'cover',
    status: row.status,
    concept,
    chosen: row.chosen,
    reviewed: row.reviewedAt !== null,
    alt: row.alt ?? '',
    hasImage: row.mediaId !== null,
    publicUrl: widest ? publicUrl(widest.key) : null,
    error: row.error,
    createdAt: row.createdAt,
  };
};

// Public sizes exist from the moment an image is chosen; the private master goes away with them
export const publishVariants = (db: Db, mediaId: string, variants: { key: string; width: number; height: number; format: string; bytes: number }[]) =>
  db.update(mediaAssets).set({ variants, status: 'ready', originalKey: null }).where(eq(mediaAssets.id, mediaId));

// A cover replaces the post's other chosen cover; sections can each have their own chosen image. One transaction per post
// Everything that changes what a generation publishes (the chosen image, its alt text, its review) runs here: behind the post's lock, with the
// generation read again under it, and with the actor's right to edit that post and the generation's own media checked against the database
// rather than taken from the caller
const underPostLock = async <T>(db: Db, actor: Actor, generationId: string, run: (tx: Db, row: Awaited<ReturnType<typeof candidateRow>> & { mediaId: string }) => Promise<T>) => {
  const { postId } = await candidateRow(db, generationId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${postId}))`);
    const row = await candidateRow(tx, generationId);
    await loadPost(tx, actor, row.postId);
    if (row.postId !== postId || !row.mediaId || row.mediaPostId !== row.postId) throw new IllustrationError('not-found');
    return run(tx, { ...row, mediaId: row.mediaId });
  });
};

// What a person does to a generation is a draft: choosing it and describing it write the generation's own row (chosen, draft_alt) and the post's
// draft cover, none of which a published page reads. media_assets.alt changes only when an editor or an admin approves a text, and a published
// page reads the alt its revision kept when an editor published (post_revisions.cover_alt), so a contributor can never change what a published
// revision shows. Any change at all takes the review away in the same
// transaction; an editor's change keeps it only when the text they submitted is non-empty, and the text approved is that submitted text, never
// the stored one they may not have seen
export const markChosen = (db: Db, input: { actor: Actor; generationId: string; alt: string | undefined; now: Date }) =>
  underPostLock(db, input.actor, input.generationId, async (tx, row) => {
    if (row.status !== 'succeeded') throw new IllustrationError('not-choosable', row.status);
    const purpose = row.purpose === 'section' ? 'section' : 'cover';
    // undefined: the form said nothing about the description, so the draft stays as it is
    const submitted = input.alt?.trim();
    const approved = can(input.actor, 'post:publish') && submitted !== undefined && submitted !== '';
    if (approved) await tx.update(mediaAssets).set({ alt: submitted }).where(eq(mediaAssets.id, row.mediaId));
    if (purpose === 'cover') {
      await tx
        .update(generations)
        .set({ chosen: false, reviewedById: null, reviewedAt: null })
        .where(and(eq(generations.postId, row.postId), eq(generations.purpose, 'cover'), ne(generations.id, row.id)));
      // updated_at is the version the editor's autosave holds: a cover is chosen on the same screen, and moving the version would tell the writer, on
      // their next keystroke, that the post changed under them. The editor's publish checks the cover itself under its lock, so a swap cannot slip past it
      await tx.update(posts).set({ coverMediaId: row.mediaId, coverAlt: null, updatedAt: sql`${posts.updatedAt}` }).where(eq(posts.id, row.postId));
    }
    await tx
      .update(generations)
      .set({ chosen: true, draftAlt: submitted ?? row.alt, reviewedById: approved ? input.actor.userId : null, reviewedAt: approved ? input.now : null })
      .where(eq(generations.id, row.id));
  });

// The approval is of the text the editor submitted, bound to the text they were shown: shownAlt is the description the card displayed, and if
// the stored draft is no longer that (a writer changed it meanwhile) nothing is approved and the editor looks again. An empty text is never
// approved, and never replaced by the stored one
export const markReviewed = (db: Db, input: { actor: Actor; generationId: string; alt: string; shownAlt: string; now: Date }) =>
  underPostLock(db, input.actor, input.generationId, async (tx, row) => {
    if (!can(input.actor, 'post:publish')) throw new IllustrationError('forbidden');
    if (row.status !== 'succeeded' || !row.chosen) throw new IllustrationError('not-choosable', 'only a chosen image is reviewed');
    const alt = input.alt.trim();
    if (alt === '') throw new IllustrationError('alt-required');
    if (row.alt !== input.shownAlt.trim()) throw new IllustrationError('changed');
    await tx.update(mediaAssets).set({ alt }).where(eq(mediaAssets.id, row.mediaId));
    await tx.update(generations).set({ draftAlt: alt, reviewedById: input.actor.userId, reviewedAt: input.now }).where(eq(generations.id, row.id));
  });

// What the publish flow checks: the ids of the generations that would go out with the post and that no editor has reviewed. That is every chosen
// generation, and the generation behind the cover even when it is not the chosen one, in case something else set it. `cover` is the one that goes out when
// that is not the draft's: a submitted revision keeps its own, whatever the draft chose since
export const unreviewed = async (db: Db, postId: string, cover?: string | null) => {
  const [post] = cover === undefined ? await db.select({ cover: posts.coverMediaId }).from(posts).where(eq(posts.id, postId)) : [{ cover }];
  const all = await db
    .select({ id: generations.id, chosen: generations.chosen, reviewedAt: generations.reviewedAt, mediaId: generations.mediaAssetId })
    .from(generations)
    .where(eq(generations.postId, postId));
  const goesOut = (row: (typeof all)[number]) => row.chosen || (post?.cover != null && row.mediaId === post.cover);
  return all.filter((row) => goesOut(row) && !(row.chosen && row.reviewedAt !== null)).map((row) => row.id);
};
