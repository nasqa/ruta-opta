import 'server-only';
import type { JSONContent } from '@tiptap/core';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { storage } from '@/shared/adapters/storage';
import { type Actor, can, getActor } from '@/shared/auth/actor';
import { db } from '@/shared/db/client';
import { authors, mediaAssets, postAuthors, posts, termTranslations, terms } from '@/shared/db/schema';
import { canonicalVariant } from '@/shared/media-variants';
import { mediaIdsOf } from './body-images';
import type { Format } from './constants';
import type { DeskItem, DeskLists, DeskPost, EditorImage, PostStatus, TaxonomyOptions } from './dto';
import { missingFor } from './readiness';
import { publish } from './publish';
import { cardText, publishInput, withActor } from './steps';
import { failure } from './drafts';
import type { StepResult } from './dto';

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

export const imagesOf = async (body: JSONContent) => {
  const ids = mediaIdsOf(body);
  if (ids.length === 0) return { images: {} as Record<string, EditorImage>, peopleImages: 0 };
  const rows = await db()
    .select({ id: mediaAssets.id, alt: mediaAssets.alt, variants: mediaAssets.variants, people: mediaAssets.peoplePresence })
    .from(mediaAssets)
    .where(and(inArray(mediaAssets.id, ids), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)));
  const store = storage();
  const images = Object.fromEntries(
    rows.flatMap((row) => {
      const widest = canonicalVariant(row.variants);
      return widest ? [[row.id, { src: store.publicUrl(widest.key), alt: row.alt }]] : [];
    }),
  );

  return { images, peopleImages: rows.filter((row) => row.people === 'authorized').length };
};

export const permissionsOf = (actor: Actor, status: PostStatus, owner: { createdById: string | null; authorIds: string[] }): DeskPost['can'] => {
  const mayEdit = can(actor, 'post:edit', owner);
  return {
    edit: mayEdit,
    submit: can(actor, 'post:submit', owner) && (status === 'draft' || status === 'unpublished'),
    withdraw: can(actor, 'post:submit', owner) && status === 'in_review',
    publish: can(actor, 'post:publish'),
    unpublish: can(actor, 'post:unpublish') && status === 'published',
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
  const { images, peopleImages } = await imagesOf(body);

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
    images,
    peopleImages,
    viewer: { authorId: actor.authorId, editorial: actor.role === 'editor' || actor.role === 'admin' },
    can: permissionsOf(actor, row.status, owner),
    missing: missingFor({ title: row.title, summary: row.summary, body, taxonomy: row.draftTaxonomy }),
  };
};

// Publishing, for the route's action: the route adds the gate (see publish.ts), so there is no publish action of this module's own that skips it
export const publishPost = async (input: unknown, gate: (postId: string) => Promise<boolean>): Promise<StepResult> => {
  const parsed = publishInput.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const text = await cardText();

  return withActor((actor) => publish(actor, parsed.data, text, gate));
};
