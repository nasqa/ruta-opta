import 'server-only';
import type { JSONContent } from '@tiptap/core';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { routing } from '@/i18n/routing';
import { type Actor, can, getActor } from '@/shared/auth/actor';
import { db } from '@/shared/db/client';
import { newId } from '@/shared/db/ids';
import { authors, mediaAssets, postRevisions, posts, termTranslations, terms } from '@/shared/db/schema';
import { canonicalVariant, type MediaVariant, previewFile, smallestVariant } from '@/shared/media-variants';
import { paths } from '@/shared/paths';
import { imageNodes, mediaIdsOf } from './body-images';
import { withdrawReasons } from './constants';
import { coverAltOf, failure, isEditorial, latestSubmitted, loadPost, missingFrom, ownerOf } from './drafts';
import type { DeskItem, DeskPost, PostStatus, PostVersion, StepResult, TaxonomyOptions, TrashItem, TrashResult, WithdrawResult } from './dto';
import type { MediaPort } from './media-port';
import { publish, unpublish } from './publish';
import { missingFor } from './readiness';
import { differs } from './revision-columns';
import { cardText, publishInput, step, withActor } from './steps';
import { summaryOf } from './summary';
import { purgeTrash, trashPost } from './trash';
import { discardAccountUploads as discardUploads, withdrawImage } from './withdraw';

export type { MediaPort } from './media-port';

// Everything here answers for the signed-in person: a post is visible to its creator, to its listed authors, and to editors and admins
const locale = 'es';
// More than the blog will hold for years; the list is filtered in the browser
const listLimit = 500;

const mine = (actor: Actor) =>
  actor.authorId
    ? sql`(${posts.createdById} = ${actor.userId} or ${posts.draftTaxonomy}->'authorIds' @> ${JSON.stringify([actor.authorId])}::jsonb)`
    : eq(posts.createdById, actor.userId);

const thumbnailOf = (postId: string, mediaId: string | null, variants: readonly MediaVariant[]) => {
  const smallest = smallestVariant(variants);

  return mediaId && smallest ? paths.deskMedia(routing.defaultLocale, postId, previewFile(mediaId, smallest)) : null;
};

// The words of a stored body, counted where it is stored: the list never downloads a text to say how long it is. The same count as the editor's (text-count.ts) and the
// reader's (modules/reader/reading-time.ts): the pieces of a line join as they are written, and a line break and an image part two words
const words = sql<number>`(
  select count(*)
  from jsonb_path_query(${posts.body}, 'strict $.** ? (@.content[*].type == "text")') as line,
    lateral (select string_agg(coalesce(piece ->> 'text', ' '), '' order by place) as text from jsonb_array_elements(line -> 'content') with ordinality as pieces (piece, place)) as joined,
    lateral regexp_matches(joined.text, '[^[:space:]\u00a0]+', 'g')
)`.mapWith(Number);
// Two versions with the same body are compared without it
const noBody: JSONContent = { type: 'doc' };

// The posts this person works with, newest change first: every one for editors and admins, their own for a contributor
export const listDesk = async (): Promise<DeskItem[] | null> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'post:create')) return null;
  const rows = await db()
    .select({
      id: posts.id,
      title: posts.title,
      status: posts.status,
      slug: posts.slug,
      updatedAt: posts.updatedAt,
      publishedAt: posts.firstPublishedAt,
      createdById: posts.createdById,
      taxonomy: posts.draftTaxonomy,
      words,
      draft: { title: posts.title, summary: posts.summary, format: posts.format, coverMediaId: posts.coverMediaId, coverAlt: sql<string | null>`coalesce(${posts.coverAlt}, (select ${mediaAssets.alt} from ${mediaAssets} where ${mediaAssets.id} = ${posts.coverMediaId}))` },
      live: { title: postRevisions.title, summary: postRevisions.summary, format: postRevisions.format, coverMediaId: postRevisions.coverMediaId, coverAlt: postRevisions.coverAlt, taxonomy: postRevisions.taxonomy },
      sameBody: sql<boolean | null>`${posts.body} = ${postRevisions.body}`,
      coverId: mediaAssets.id,
      variants: mediaAssets.variants,
    })
    .from(posts)
    .leftJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    // Only an upload has a private address on the desk
    .leftJoin(mediaAssets, and(eq(mediaAssets.id, posts.coverMediaId), eq(mediaAssets.kind, 'upload'), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)))
    .where(and(isNull(posts.deletedAt), isEditorial(actor) ? undefined : mine(actor)))
    .orderBy(desc(posts.updatedAt))
    .limit(listLimit);
  const authorIds = [...new Set(rows.flatMap((row) => row.taxonomy.authorIds))];
  const labelIds = [...new Set(rows.flatMap((row) => row.taxonomy.primaryTopicId ?? []))];
  const [names, labels] = await Promise.all([
    authorIds.length === 0 ? [] : db().select({ id: authors.id, name: authors.displayName }).from(authors).where(inArray(authors.id, authorIds)),
    labelIds.length === 0 ? [] : db().select({ id: termTranslations.termId, name: termTranslations.name }).from(termTranslations).where(and(inArray(termTranslations.termId, labelIds), eq(termTranslations.locale, locale))),
  ]);
  const nameOf = new Map([...names, ...labels].map((row) => [row.id, row.name]));

  return rows.map(({ taxonomy, createdById, updatedAt, publishedAt, coverId, variants, draft, live, sameBody, ...row }) => ({
    ...row,
    publishedAt: publishedAt?.toISOString() ?? null,
    changed: row.status === 'published' && live !== null && (!sameBody || differs({ ...draft, taxonomy, body: noBody }, { ...live, body: noBody })),
    thumbnail: thumbnailOf(row.id, coverId, variants ?? []),
    canUnpublish: can(actor, 'post:unpublish') && row.status === 'published',
    updatedAt: updatedAt.toISOString(),
    label: nameOf.get(taxonomy.primaryTopicId ?? '') ?? null,
    bylines: taxonomy.authorIds.flatMap((id) => nameOf.get(id) ?? []),
    canTrash: can(actor, 'post:trash', { createdById, authorIds: taxonomy.authorIds, published: row.status === 'published' }),
  }));
};

// What this person may still bring back
export const listTrash = async (): Promise<TrashItem[]> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'post:create')) return [];
  const rows = await db()
    .select({ id: posts.id, title: posts.title, deletedAt: posts.deletedAt })
    .from(posts)
    .where(and(isNotNull(posts.deletedAt), isEditorial(actor) ? undefined : eq(posts.createdById, actor.userId)))
    .orderBy(desc(posts.deletedAt))
    .limit(listLimit);

  return rows.flatMap(({ deletedAt, ...row }) => (deletedAt ? [{ ...row, deletedAt: deletedAt.toISOString() }] : []));
};

// Active labels and territories in the post's language, and the authors a byline can name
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
    labels: termRows.filter((row) => row.kind === 'topic').map(({ id, name }) => ({ id, name })),
    territories: termRows.filter((row) => row.kind === 'territory').map(({ id, name }) => ({ id, name })),
    authors: authorRows,
  };
};

// The pictures a post's working draft or live revision shows, as the desk shows them: through the private preview route of this post, never at a
// public address (an upload has none until a post that shows it is published)
const imagesFor = async (postId: string, mediaIds: string[]) => {
  if (mediaIds.length === 0) return [];
  const rows = await db()
    .select({ id: mediaAssets.id, alt: mediaAssets.alt, variants: mediaAssets.variants, kind: mediaAssets.kind })
    .from(mediaAssets)
    .where(and(inArray(mediaAssets.id, mediaIds), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)));

  return rows.flatMap((row) => {
    const widest = canonicalVariant(row.variants);
    return widest ? [{ id: row.id, alt: row.alt, upload: row.kind === 'upload', src: paths.deskMedia(routing.defaultLocale, postId, previewFile(row.id, widest)) }] : [];
  });
};

// The description a picture has in this post, wherever the post shows it
const altsIn = (versions: { body: JSONContent; coverMediaId: string | null; coverAlt: string | null }[]) =>
  new Map(versions.toReversed().flatMap(({ body, coverMediaId, coverAlt }) => [...imageNodes(body).map((node) => [String(node.attrs?.mediaId), String(node.attrs?.alt ?? '')] as const), ...(coverMediaId && coverAlt ? [[coverMediaId, coverAlt] as const] : [])]));

export const permissionsOf = (actor: Actor, status: PostStatus, owner: { createdById: string | null; authorIds: string[] }): DeskPost['can'] => ({
  edit: can(actor, 'post:edit', owner),
  submit: can(actor, 'post:submit', owner) && status !== 'published',
  publish: can(actor, 'post:publish'),
  unpublish: can(actor, 'post:unpublish') && status === 'published',
  withdrawImage: can(actor, 'post:unpublish'),
  trash: can(actor, 'post:trash', { ...owner, published: status === 'published' }),
});

const viewerOf = (actor: Actor) => ({ authorId: actor.authorId, editorial: isEditorial(actor) });

// A blank sheet: nothing is stored until the first keystroke is saved. The id is made here so that a picture dropped before any word has a post to go to
export const blankPost = async (): Promise<DeskPost | null> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'post:create')) return null;
  const taxonomy = { authorIds: actor.authorId ? [actor.authorId] : [], termIds: [], primaryTopicId: null };
  const body: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

  return {
    id: newId(),
    status: 'draft',
    title: '',
    summary: '',
    format: 'story',
    body,
    taxonomy,
    cover: null,
    version: null,
    slug: null,
    everPublished: false,
    images: {},
    viewer: viewerOf(actor),
    unpublishedChanges: false,
    changedSinceSubmit: false,
    note: null,
    withdrawable: [],
    can: permissionsOf(actor, 'draft', { createdById: actor.userId, authorIds: taxonomy.authorIds }),
    missing: missingFor({ title: '', body, taxonomy, coverAlt: null }),
  };
};

const publishedVersion = async (postId: string) => {
  const [row] = await db()
    .select({ title: postRevisions.title, summary: postRevisions.summary, format: postRevisions.format, body: postRevisions.body, taxonomy: postRevisions.taxonomy, coverMediaId: postRevisions.coverMediaId, coverAlt: postRevisions.coverAlt })
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(eq(posts.id, postId))
    .limit(1);

  return row ? { ...row, body: row.body as JSONContent } : null;
};

// A post to edit, or null when it does not exist or the person may not edit it: the page answers both with the same 404
export const getPostForEdit = async (id: string): Promise<DeskPost | null> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'post:create')) return null;
  const row = await loadPost(id);
  if (!row || !can(actor, 'post:edit', ownerOf(row))) return null;
  const [live, submitted, coverAlt] = await Promise.all([publishedVersion(id), latestSubmitted(id), coverAltOf(row)]);
  const permissions = permissionsOf(actor, row.status, ownerOf(row));
  const draft = { ...row, taxonomy: row.draftTaxonomy, coverAlt };
  const versions = [draft, ...(live ? [live] : [])];
  const alts = altsIn(versions);
  const pictures = await imagesFor(id, [...new Set(versions.flatMap((version) => [...mediaIdsOf(version.body), ...(version.coverMediaId ? [version.coverMediaId] : [])]))]);
  const cover = pictures.find((picture) => picture.id === row.coverMediaId);

  return {
    id: row.id,
    status: row.status,
    title: row.title,
    summary: row.summary,
    format: row.format,
    body: row.body,
    taxonomy: row.draftTaxonomy,
    cover: cover ? { mediaId: cover.id, src: cover.src, alt: coverAlt ?? '' } : null,
    version: row.updatedAt.toISOString(),
    slug: row.slug,
    everPublished: row.firstPublishedAt !== null,
    unpublishedChanges: live !== null && differs(draft, live),
    changedSinceSubmit: row.status === 'in_review' && submitted !== null && differs(draft, submitted),
    note: row.status === 'draft' ? (submitted?.note ?? null) : null,
    images: Object.fromEntries(pictures.map((picture) => [picture.id, { src: picture.src, alt: picture.alt }])),
    withdrawable: permissions.withdrawImage ? pictures.filter((picture) => picture.upload).map((picture) => ({ mediaId: picture.id, src: picture.src, alt: alts.get(picture.id) || picture.alt })) : [],
    viewer: viewerOf(actor),
    can: permissions,
    missing: await missingFrom(draft),
  };
};

// A version of a post with everything its public page shows, for the person who may edit it: the draft as it is saved, or what was submitted
export const getVersion = async (id: string, which: 'draft' | 'submitted'): Promise<PostVersion | null> => {
  const actor = await getActor();
  const row = actor && can(actor, 'post:create') ? await loadPost(id) : null;
  if (!actor || !row || !can(actor, 'post:edit', ownerOf(row))) return null;
  const submitted = which === 'submitted' ? await latestSubmitted(id) : null;
  if (which === 'submitted' && (!submitted || row.status !== 'in_review')) return null;
  const version = submitted ?? { ...row, id: null, taxonomy: row.draftTaxonomy, coverAlt: await coverAltOf(row) };
  const { authorIds, termIds, primaryTopicId } = version.taxonomy;
  const [authorRows, termRows] = await Promise.all([
    authorIds.length === 0 ? [] : db().select({ id: authors.id, handle: authors.handle, displayName: authors.displayName }).from(authors).where(inArray(authors.id, authorIds)),
    termIds.length === 0
      ? []
      : db()
          .select({ id: terms.id, kind: terms.kind, name: termTranslations.name, slug: termTranslations.slug })
          .from(terms)
          .innerJoin(termTranslations, and(eq(termTranslations.termId, terms.id), eq(termTranslations.locale, locale)))
          .where(and(inArray(terms.id, termIds), eq(terms.status, 'active')))
          .orderBy(asc(terms.kind), asc(terms.sortOrder), asc(termTranslations.name)),
  ]);

  return {
    id: row.id,
    revisionId: submitted?.id ?? null,
    title: version.title,
    summary: summaryOf(version),
    format: version.format,
    body: version.body,
    cover: version.coverMediaId ? { mediaId: version.coverMediaId, alt: version.coverAlt ?? '' } : null,
    authors: authorIds.flatMap((authorId) => authorRows.find((author) => author.id === authorId) ?? []),
    terms: termRows.map((term) => ({ ...term, primary: term.id === primaryTopicId })).sort((a, b) => Number(b.primary) - Number(a.primary)),
    publishedAt: row.firstPublishedAt?.toISOString() ?? null,
  };
};

// Publishing, for the route's action: the route adds the gate (see publish.ts) and the media module's part, so there is no publish action of this
// module's own that skips either
export const publishPost = async (input: unknown, gate: (postId: string, coverMediaId: string | null) => Promise<boolean>, media: MediaPort): Promise<StepResult> => {
  const parsed = publishInput.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const text = await cardText();

  return withActor<StepResult>((actor) => publish(actor, parsed.data, text, gate, media));
};

// The same for taking a post down: its pictures' public copies go with it, which only the media module knows how to do
export const unpublishPost = async (input: unknown, media: Pick<MediaPort, 'retireIn' | 'process'>): Promise<StepResult> => {
  const parsed = step.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<StepResult>((actor) => unpublish(actor, parsed.data, media));
};

// The trash, for the route's action: a published post is unpublished on its way there, which needs the media module
export const movePostToTrash = async (input: unknown, media: Pick<MediaPort, 'retireIn' | 'process'>): Promise<TrashResult> => {
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<TrashResult>((actor) => trashPost(actor, parsed.data.id, media));
};

// For the scheduled route: what has been in the trash for its whole time is deleted, and then the objects of its pictures
export const emptyTrash = async (media: Pick<MediaPort, 'eraseIn' | 'process'>) => {
  const { queued } = await purgeTrash(db(), media);
  await media.process(queued);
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
