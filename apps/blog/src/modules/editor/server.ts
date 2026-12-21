import 'server-only';
import type { JSONContent } from '@tiptap/core';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { routing } from '@/i18n/routing';
import { type Actor, can, getActor } from '@/shared/auth/actor';
import { db } from '@/shared/db/client';
import { authors, mediaAssets, postAuthors, postRevisions, posts, termTranslations, terms } from '@/shared/db/schema';
import { canonicalVariant, previewFile } from '@/shared/media-variants';
import { paths } from '@/shared/paths';
import { mediaIdsOf } from './body-images';
import { type Format, withdrawReasons } from './constants';
import type { DeskItem, DeskLists, DeskPost, PostStatus, TaxonomyOptions, WithdrawableImage } from './dto';
import { missingFor } from './readiness';
import type { MediaPort } from './media-port';
import { publish, unpublish } from './publish';
import { cardText, publishInput, step, withActor } from './steps';
import { failure } from './drafts';
import type { StepResult, WithdrawResult } from './dto';
import { discardAccountUploads as discardUploads, withdrawImage } from './withdraw';

export type { MediaPort } from './media-port';

// Everything here answers for the signed-in person: a post is visible to its creator, to its listed authors, and to editors and admins
const locale = 'es';
const listLimit = 60;

const ownership = (row: { createdById: string | null; draftTaxonomy: { authorIds: string[] } }, authorIdsPublished: string[] = []) => ({
  createdById: row.createdById,
  authorIds: [...new Set([...row.draftTaxonomy.authorIds, ...authorIdsPublished])],
});

const namesOf = async (ids: string[]) => {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db().select({ id: authors.id, name: authors.displayName }).from(authors).where(inArray(authors.id, ids));

  return new Map(rows.map((row) => [row.id, row.name]));
};

const toItems = async (rows: { id: string; title: string; status: PostStatus; updatedAt: Date; slug: string | null; draftTaxonomy: { authorIds: string[] } }[]): Promise<DeskItem[]> => {
  const names = await namesOf([...new Set(rows.flatMap((row) => row.draftTaxonomy.authorIds))]);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
    slug: row.slug,
    bylines: row.draftTaxonomy.authorIds.flatMap((id) => names.get(id) ?? []),
  }));
};

const columns = { id: posts.id, title: posts.title, status: posts.status, updatedAt: posts.updatedAt, slug: posts.slug, draftTaxonomy: posts.draftTaxonomy };

// The signed-in person's own posts, newest change first; editors and admins also get the queue waiting for review, oldest first
export const listDesk = async (): Promise<DeskLists | null> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'post:create')) return null;
  const mine = and(
    isNull(posts.deletedAt),
    actor.authorId
      ? sql`(${posts.createdById} = ${actor.userId} or ${posts.draftTaxonomy}->'authorIds' @> ${JSON.stringify([actor.authorId])}::jsonb)`
      : eq(posts.createdById, actor.userId),
  );
  const reviewer = can(actor, 'post:publish');
  const [own, waiting] = await Promise.all([
    db().select(columns).from(posts).where(mine).orderBy(desc(posts.updatedAt)).limit(listLimit),
    reviewer ? db().select(columns).from(posts).where(and(isNull(posts.deletedAt), eq(posts.status, 'in_review'))).orderBy(asc(posts.updatedAt)).limit(listLimit) : Promise.resolve(null),
  ]);

  return { mine: await toItems(own), queue: waiting ? await toItems(waiting) : null };
};

// Active topics and territories in the post's language, and the authors a byline can name
export const getTaxonomyOptions = async (): Promise<TaxonomyOptions> => {
  const [termRows, authorRows] = await Promise.all([
    db()
      .select({ id: terms.id, kind: terms.kind, name: termTranslations.name })
      .from(terms)
      .innerJoin(termTranslations, and(eq(termTranslations.termId, terms.id), eq(termTranslations.locale, locale)))
      .where(eq(terms.status, 'active'))
      .orderBy(asc(terms.sortOrder), asc(termTranslations.name)),
    db().select({ id: authors.id, handle: authors.handle, name: authors.displayName }).from(authors).where(isNull(authors.retiredAt)).orderBy(asc(authors.displayName)),
  ]);

  return {
    topics: termRows.filter((row) => row.kind === 'topic').map(({ id, name }) => ({ id, name })),
    territories: termRows.filter((row) => row.kind === 'territory').map(({ id, name }) => ({ id, name })),
    authors: authorRows,
  };
};

// The pictures a post's working draft or live revision shows, as the desk shows them: through the private preview route of this post, never at a
// public address (an upload has none until a post that shows it is published)
const imagesFor = async (postId: string, mediaIds: string[]) => {
  if (mediaIds.length === 0) return [];
  const rows = await db()
    .select({ id: mediaAssets.id, alt: mediaAssets.alt, variants: mediaAssets.variants, people: mediaAssets.peoplePresence, kind: mediaAssets.kind })
    .from(mediaAssets)
    .where(and(inArray(mediaAssets.id, mediaIds), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)));

  return rows.flatMap((row) => {
    const widest = canonicalVariant(row.variants);
    return widest ? [{ id: row.id, alt: row.alt, people: row.people === 'authorized', upload: row.kind === 'upload', src: paths.deskMedia(routing.defaultLocale, postId, previewFile(row.id, widest)) }] : [];
  });
};

export const imagesOf = async (postId: string, body: JSONContent) => {
  const rows = await imagesFor(postId, mediaIdsOf(body));

  return { images: Object.fromEntries(rows.map((row) => [row.id, { src: row.src, alt: row.alt }])), peopleImages: rows.filter((row) => row.people).length };
};

// What an editor may withdraw from this post: every upload its draft or its live revision shows (a body picture or the cover)
const withdrawableOf = async (postId: string, body: JSONContent, coverMediaId: string | null, publishedRevisionId: string | null): Promise<WithdrawableImage[]> => {
  const [revision] = publishedRevisionId ? await db().select({ body: postRevisions.body, coverMediaId: postRevisions.coverMediaId }).from(postRevisions).where(eq(postRevisions.id, publishedRevisionId)).limit(1) : [];
  const ids = [...new Set([...mediaIdsOf(body), ...(coverMediaId ? [coverMediaId] : []), ...(revision ? [...mediaIdsOf(revision.body as JSONContent), ...(revision.coverMediaId ? [revision.coverMediaId] : [])] : [])])];

  return (await imagesFor(postId, ids)).filter((row) => row.upload).map((row) => ({ mediaId: row.id, src: row.src, alt: row.alt, people: row.people }));
};

export const permissionsOf = (actor: Actor, status: PostStatus, owner: { createdById: string | null; authorIds: string[] }): DeskPost['can'] => {
  const mayEdit = can(actor, 'post:edit', owner);
  return {
    edit: mayEdit,
    submit: can(actor, 'post:submit', owner) && (status === 'draft' || status === 'unpublished'),
    withdraw: can(actor, 'post:submit', owner) && status === 'in_review',
    publish: can(actor, 'post:publish'),
    unpublish: can(actor, 'post:unpublish') && status === 'published',
    withdrawImage: can(actor, 'post:unpublish'),
  };
};

// A post to edit, or null when it does not exist or the person may not edit it: the page answers both with the same 404
export const getPostForEdit = async (id: string): Promise<DeskPost | null> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'post:create')) return null;
  const [row] = await db()
    .select({
      id: posts.id,
      status: posts.status,
      title: posts.title,
      summary: posts.summary,
      format: posts.format,
      body: posts.body,
      draftTaxonomy: posts.draftTaxonomy,
      updatedAt: posts.updatedAt,
      slug: posts.slug,
      firstPublishedAt: posts.firstPublishedAt,
      lastPublishedAt: posts.lastPublishedAt,
      coverMediaId: posts.coverMediaId,
      publishedRevisionId: posts.publishedRevisionId,
      createdById: posts.createdById,
    })
    .from(posts)
    .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
    .limit(1);
  if (!row) return null;
  const published = await db().select({ authorId: postAuthors.authorId }).from(postAuthors).where(eq(postAuthors.postId, id));
  const owner = ownership(row, published.map((author) => author.authorId));
  if (!can(actor, 'post:edit', owner)) return null;
  const body = row.body as JSONContent;
  const { images, peopleImages } = await imagesOf(row.id, body);
  const can_ = permissionsOf(actor, row.status, owner);

  return {
    id: row.id,
    status: row.status,
    title: row.title,
    summary: row.summary,
    format: row.format as Format,
    body,
    taxonomy: row.draftTaxonomy,
    version: row.updatedAt.toISOString(),
    slug: row.slug,
    everPublished: row.firstPublishedAt !== null,
    unpublishedChanges: row.lastPublishedAt !== null && row.updatedAt.getTime() > row.lastPublishedAt.getTime(),
    images,
    peopleImages,
    withdrawable: can_.withdrawImage ? await withdrawableOf(row.id, body, row.coverMediaId, row.publishedRevisionId) : [],
    viewer: { authorId: actor.authorId, editorial: actor.role === 'editor' || actor.role === 'admin' },
    can: can_,
    missing: missingFor({ title: row.title, summary: row.summary, body, taxonomy: row.draftTaxonomy }),
  };
};

// Publishing, for the route's action: the route adds the gate (see publish.ts) and the media module's part, so there is no publish action of this
// module's own that skips either
export const publishPost = async (input: unknown, gate: (postId: string) => Promise<boolean>, media: MediaPort): Promise<StepResult> => {
  const parsed = publishInput.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const text = await cardText();

  return withActor((actor) => publish(actor, parsed.data, text, gate, media));
};

// The same for taking a post down: its pictures' public copies go with it, which only the media module knows how to do
export const unpublishPost = async (input: unknown, media: Pick<MediaPort, 'retireIn' | 'process'>): Promise<StepResult> => {
  const parsed = step.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor((actor) => unpublish(actor, parsed.data, media));
};

const withdrawInput = z.object({ postId: z.uuid(), mediaId: z.uuid(), reason: z.enum(withdrawReasons) });

// An editor's "withdraw this image": the asset is tombstoned and every copy of its bytes queued for deletion in the same transaction that takes it out of
// every draft; a post that showed it must be published again
export const withdrawPostImage = async (input: unknown, media: Pick<MediaPort, 'eraseIn' | 'process'>): Promise<WithdrawResult> => {
  const parsed = withdrawInput.safeParse(input);
  if (!parsed.success) return { status: 'error', error: 'invalid' };
  const actor = await getActor();
  if (!actor) return { status: 'error', error: 'signIn' };
  if (!can(actor, 'post:create')) return { status: 'error', error: 'forbidden' };

  return withdrawImage({ db: db(), media, invalidate: (tags) => tags.forEach((tag) => updateTag(tag)) }, actor, parsed.data);
};

// For the route that deletes an account: the person's uploads that no published post shows are tombstoned and queued, and the drafts lose them, in one
// transaction. It throws when that fails, and the route then leaves the account alone. Returns the queued rows, which the route runs once the account is gone
export const discardAccountUploads = (userId: string, media: Pick<MediaPort, 'eraseIn' | 'uploadsOf' | 'unshown'>) => discardUploads(db(), media, userId);
