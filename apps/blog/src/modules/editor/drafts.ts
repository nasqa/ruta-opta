import type { JSONContent } from '@tiptap/core';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Actor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/actor';
import { db } from '@/shared/db/client';
import type { Transaction } from '@/shared/db/client';
import { auditEvents, authors, mediaAssets, postAuthors, postRevisions, posts, terms } from '@/shared/db/schema';
import { parseRichText } from '@/shared/rich-text/validate';
import { type AssetFacts, mediaIdsOf, normalizeImages, strayImages } from './body-images';
import { type Format, limits, snapshotEveryMs } from './constants';
import type { EditorError, PostStatus, SaveResult, StepResult } from './dto';
import { type Missing, missingFor } from './readiness';
import { revisionColumns } from './revision-columns';
import { type DraftTaxonomy, type TaxonomyFacts, checkTaxonomy } from './taxonomy';

// The rules of a working draft, shared by save, submit and publish. Each takes the actor and the data it needs, reads everything before it writes,
// and answers with a result the action hands to the browser: no exception for a refusal a person can fix
export type PostRow = {
  id: string;
  locale: string;
  status: PostStatus;
  title: string;
  summary: string;
  format: Format;
  body: JSONContent;
  draftTaxonomy: DraftTaxonomy;
  coverMediaId: string | null;
  slug: string | null;
  firstPublishedAt: Date | null;
  createdById: string | null;
  updatedAt: Date;
};

export const failure = (error: EditorError, missing?: Missing[]) => ({ status: 'error', error, ...(missing ? { missing } : {}) }) as const;
export const isEditorial = (actor: Actor) => actor.role === 'editor' || actor.role === 'admin';

export const loadPost = async (id: string): Promise<(PostRow & { publishedAuthorIds: string[] }) | null> => {
  const [row] = await db()
    .select({
      id: posts.id,
      locale: posts.locale,
      status: posts.status,
      title: posts.title,
      summary: posts.summary,
      format: posts.format,
      body: posts.body,
      draftTaxonomy: posts.draftTaxonomy,
      coverMediaId: posts.coverMediaId,
      slug: posts.slug,
      firstPublishedAt: posts.firstPublishedAt,
      createdById: posts.createdById,
      updatedAt: posts.updatedAt,
    })
    .from(posts)
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);
  if (!row) return null;
  const published = await db().select({ authorId: postAuthors.authorId }).from(postAuthors).where(eq(postAuthors.postId, id));

  return { ...row, format: row.format as Format, body: row.body as JSONContent, publishedAuthorIds: published.map((author) => author.authorId) };
};

export const ownerOf = (row: PostRow & { publishedAuthorIds: string[] }) => ({
  createdById: row.createdById,
  authorIds: [...new Set([...row.draftTaxonomy.authorIds, ...row.publishedAuthorIds])],
});

// The version a client holds is the ISO time of the draft's last change. Postgres keeps microseconds and a Date holds milliseconds, so both sides are cut to milliseconds
export const sameVersion = (current: Date, version: string) => {
  const held = new Date(version);
  return !Number.isNaN(held.getTime()) && held.getTime() === current.getTime();
};
export const versionMatches = (version: string) => sql`date_trunc('milliseconds', ${posts.updatedAt}) = ${new Date(version)}`;

export const taxonomyFacts = async (): Promise<TaxonomyFacts> => {
  const [termRows, authorRows] = await Promise.all([
    db().select({ id: terms.id, kind: terms.kind }).from(terms).where(eq(terms.status, 'active')),
    db().select({ id: authors.id }).from(authors).where(isNull(authors.retiredAt)),
  ]);

  return {
    topicIds: new Set(termRows.filter((row) => row.kind === 'topic').map((row) => row.id)),
    territoryIds: new Set(termRows.filter((row) => row.kind === 'territory').map((row) => row.id)),
    authorIds: new Set(authorRows.map((row) => row.id)),
  };
};

type Asset = AssetFacts & { id: string; ownerUserId: string | null; postId: string | null };

// The body as it will be stored, or the reason it cannot be: every picture must be a finished upload of this person (or already part of this post),
// whatever the client wrote in the node, and the result must pass the closed schema the reader draws from
export const storedBody = async (actor: Actor, postId: string, sent: unknown): Promise<{ ok: true; body: JSONContent; assets: Asset[] } | { ok: false; error: EditorError }> => {
  try {
    if (typeof sent !== 'object' || sent === null || JSON.stringify(sent).length > limits.bodyBytes) return { ok: false, error: 'invalid' };
    const loose = sent as JSONContent;
    if (strayImages(loose) > 0) return { ok: false, error: 'images' };
    const ids = mediaIdsOf(loose);
    const assets: Asset[] =
      ids.length === 0
        ? []
        : await db()
            .select({ id: mediaAssets.id, alt: mediaAssets.alt, width: mediaAssets.width, height: mediaAssets.height, ownerUserId: mediaAssets.ownerUserId, postId: mediaAssets.postId })
            .from(mediaAssets)
            .where(and(inArray(mediaAssets.id, ids), eq(mediaAssets.kind, 'upload'), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)))
            .then((rows) => rows.map((row) => ({ ...row, width: row.width ?? 0, height: row.height ?? 0 })));
    if (assets.length !== ids.length || assets.some((asset) => asset.width < 1 || asset.height < 1)) return { ok: false, error: 'images' };
    if (!isEditorial(actor) && assets.some((asset) => asset.ownerUserId !== actor.userId && asset.postId !== postId)) return { ok: false, error: 'images' };
    const body = normalizeImages(loose, new Map(assets.map((asset) => [asset.id, asset])));
    const parsed = parseRichText(body);

    return parsed.ok ? { ok: true, body: parsed.doc, assets } : { ok: false, error: 'invalid' };
  } catch {
    return { ok: false, error: 'invalid' };
  }
};

export const audit = (tx: Transaction, actorUserId: string, action: string, postId: string, data: Record<string, unknown> = {}) =>
  tx.insert(auditEvents).values({ actorUserId, action, entityType: 'post', entityId: postId, data });

// The alt text a cover has right now, to be kept in the revision that is being made
export const coverAltOf = async (coverMediaId: string | null) => {
  if (!coverMediaId) return null;
  const [asset] = await db().select({ alt: mediaAssets.alt }).from(mediaAssets).where(eq(mediaAssets.id, coverMediaId)).limit(1);

  return asset?.alt ?? null;
};

export type SaveInput = { id: string; version: string; title: string; summary: string; format: Format; body: unknown; taxonomy: DraftTaxonomy };

export const saveDraft = async (actor: Actor, input: SaveInput): Promise<SaveResult> => {
  const row = await loadPost(input.id);
  if (!row || !can(actor, 'post:edit', ownerOf(row))) return failure('notFound');
  if (!sameVersion(row.updatedAt, input.version)) return failure('conflict');
  const body = await storedBody(actor, row.id, input.body);
  if (!body.ok) return failure(body.error);
  const checked = checkTaxonomy(input.taxonomy, await taxonomyFacts(), actor);
  if (!checked.ok) return failure('taxonomy');

  const now = new Date();
  const [saved] = await db()
    .update(posts)
    .set({ title: input.title, summary: input.summary, format: input.format, body: body.body, draftTaxonomy: checked.taxonomy, updatedAt: now })
    .where(and(eq(posts.id, row.id), versionMatches(input.version), isNull(posts.deletedAt)))
    .returning({ id: posts.id });
  if (!saved) return failure('conflict');

  if (body.assets.length > 0) await db().update(mediaAssets).set({ postId: row.id }).where(and(inArray(mediaAssets.id, body.assets.map((asset) => asset.id)), isNull(mediaAssets.postId)));
  const [last] = await db().select({ at: postRevisions.createdAt }).from(postRevisions).where(and(eq(postRevisions.postId, row.id), eq(postRevisions.kind, 'snapshot'))).orderBy(desc(postRevisions.createdAt)).limit(1);
  if (!last || now.getTime() - last.at.getTime() >= snapshotEveryMs) {
    await db()
      .insert(postRevisions)
      .values({ postId: row.id, kind: 'snapshot', createdById: actor.userId, ...revisionColumns({ ...input, body: body.body, coverMediaId: row.coverMediaId }, checked.taxonomy, await coverAltOf(row.coverMediaId)) });
  }

  return { status: 'ok', version: now.toISOString(), missing: missingFor({ title: input.title, summary: input.summary, body: body.body, taxonomy: checked.taxonomy }) };
};

export const createDraft = async (actor: Actor, title: string) => {
  if (!can(actor, 'post:create')) return null;
  const [created] = await db()
    .insert(posts)
    .values({ title, createdById: actor.userId, draftTaxonomy: { authorIds: actor.authorId ? [actor.authorId] : [], termIds: [], primaryTopicId: null }, updatedAt: new Date() })
    .returning({ id: posts.id });

  return created?.id ?? null;
};

// Sends a draft (or an unpublished post) to the editors with a "submitted" revision of exactly what they will review; or takes it back to draft
export const moveStatus = async (actor: Actor, input: { id: string; version: string }, to: 'in_review' | 'draft'): Promise<StepResult> => {
  const row = await loadPost(input.id);
  if (!row || !can(actor, 'post:edit', ownerOf(row))) return failure('notFound');
  if (!can(actor, 'post:submit', ownerOf(row))) return failure('forbidden');
  if (!sameVersion(row.updatedAt, input.version)) return failure('conflict');
  if (to === 'in_review' ? row.status !== 'draft' && row.status !== 'unpublished' : row.status !== 'in_review') return failure('state');
  const missing = to === 'in_review' ? missingFor({ title: row.title, summary: row.summary, body: row.body, taxonomy: row.draftTaxonomy }) : [];
  if (missing.length > 0) return failure('incomplete', missing);
  if (to === 'in_review' && !parseRichText(row.body).ok) return failure('invalid');

  const now = new Date();
  const coverAlt = await coverAltOf(row.coverMediaId);
  const changed = await db().transaction(async (tx) => {
    const [updated] = await tx.update(posts).set({ status: to, updatedAt: now }).where(and(eq(posts.id, row.id), versionMatches(input.version))).returning({ id: posts.id });
    if (!updated) return false;
    if (to === 'in_review') await tx.insert(postRevisions).values({ postId: row.id, kind: 'submitted', createdById: actor.userId, ...revisionColumns(row, row.draftTaxonomy, coverAlt) });
    await audit(tx, actor.userId, to === 'in_review' ? 'post.submit' : 'post.withdraw', row.id);

    return true;
  });

  return changed ? { status: 'ok', version: now.toISOString(), postStatus: to, slug: row.slug } : failure('conflict');
};
