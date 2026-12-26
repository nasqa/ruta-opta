import type { JSONContent } from '@tiptap/core';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { type Actor, can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import type { Transaction } from '@/shared/db/client';
import { auditEvents, authors, mediaAssets, postAuthors, postRevisions, posts, terms, users } from '@/shared/db/schema';
import { parseRichText } from '@/shared/rich-text/validate';
import { type AssetFacts, mediaIdsOf, normalizeImages, textOf, withoutLastLines } from './body-images';
import { type Format, limits, snapshotEveryMs } from './constants';
import type { Conflict, EditorError, PostStatus, SaveResult, StepResult, VersionText } from './dto';
import { type Missing, missingFor } from './readiness';
import { revisionColumns } from './revision-columns';
import { summaryOf } from './summary';
import { type DraftTaxonomy, type TaxonomyFacts, keepValid } from './taxonomy';
import { linesOf } from './version-text';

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
  coverAlt: string | null;
  slug: string | null;
  firstPublishedAt: Date | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
};
export type LoadedPost = PostRow & { publishedAuthorIds: string[] };

export const failure = <E extends EditorError>(error: E, missing?: Missing[]) => ({ status: 'error', error, ...(missing ? { missing } : {}) }) as const;
export const isEditorial = (actor: Actor) => actor.role === 'editor' || actor.role === 'admin';

export const loadPost = async (id: string, { trashed = false } = {}): Promise<LoadedPost | null> => {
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
      coverAlt: posts.coverAlt,
      slug: posts.slug,
      firstPublishedAt: posts.firstPublishedAt,
      createdById: posts.createdById,
      createdAt: posts.createdAt,
      updatedAt: posts.updatedAt,
    })
    .from(posts)
    .where(and(eq(posts.id, id), trashed ? sql`${posts.deletedAt} is not null` : isNull(posts.deletedAt)))
    .limit(1);
  if (!row) return null;
  const published = await db().select({ authorId: postAuthors.authorId }).from(postAuthors).where(eq(postAuthors.postId, id));

  return { ...row, body: row.body as JSONContent, publishedAuthorIds: published.map((author) => author.authorId) };
};

export const ownerOf = (row: LoadedPost) => ({
  createdById: row.createdById,
  authorIds: [...new Set([...row.draftTaxonomy.authorIds, ...row.publishedAuthorIds])],
});

// The version a client holds is the ISO time of the draft's last change. Postgres keeps microseconds and a Date holds milliseconds, so both sides are cut to milliseconds
export const sameVersion = (current: Date, version: string) => {
  const held = new Date(version);
  return !Number.isNaN(held.getTime()) && held.getTime() === current.getTime();
};
export const versionMatches = (version: string) => sql`date_trunc('milliseconds', ${posts.updatedAt}) = ${new Date(version)}`;
// updated_at is the version a writer's open tab holds. What an editor does to a post around its draft (publish what was submitted, return it) must not move
// it, or the writer's next keystroke would be a conflict. Drizzle would move it by itself
export const keepVersion = { updatedAt: sql`${posts.updatedAt}` };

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

// Of these pictures, the ones this person may put in this post: finished uploads of their own, or already part of it; any, for an editor
const usableUploads = async (actor: Actor, postId: string, ids: string[]): Promise<Asset[]> => {
  if (ids.length === 0) return [];
  const rows = await db()
    .select({ id: mediaAssets.id, width: mediaAssets.width, height: mediaAssets.height, ownerUserId: mediaAssets.ownerUserId, postId: mediaAssets.postId })
    .from(mediaAssets)
    .where(and(inArray(mediaAssets.id, ids), eq(mediaAssets.kind, 'upload'), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)));

  return rows
    .map((row) => ({ ...row, width: row.width ?? 0, height: row.height ?? 0 }))
    .filter((asset) => asset.width > 0 && asset.height > 0 && (isEditorial(actor) || asset.ownerUserId === actor.userId || asset.postId === postId));
};

// The body as it will be stored, or the reason it cannot be. A picture that may not be here is left out and counted; the result must pass the closed
// schema the reader draws from
export const storedBody = async (actor: Actor, postId: string, sent: unknown): Promise<{ ok: true; body: JSONContent; mediaIds: string[]; dropped: number } | { ok: false; error: EditorError }> => {
  if (typeof sent !== 'object' || sent === null || JSON.stringify(sent).length > limits.bodyBytes) return { ok: false, error: 'invalid' };
  const loose = sent as JSONContent;
  let ids: string[];
  try {
    ids = mediaIdsOf(loose);
  } catch {
    return { ok: false, error: 'invalid' };
  }
  const assets = await usableUploads(actor, postId, ids);
  try {
    const { body, dropped } = normalizeImages(loose, new Map(assets.map((asset) => [asset.id, asset])));
    const parsed = parseRichText(withoutLastLines(body));

    return parsed.ok ? { ok: true, body: parsed.doc, mediaIds: mediaIdsOf(parsed.doc), dropped } : { ok: false, error: 'invalid' };
  } catch {
    return { ok: false, error: 'invalid' };
  }
};

export const audit = (tx: Transaction, actorUserId: string, action: string, postId: string, data: Record<string, unknown> = {}) =>
  tx.insert(auditEvents).values({ actorUserId, action, entityType: 'post', entityId: postId, data });

// The description a cover has right now, to be kept in the revision that is being made: the post's own, or the media record's for an illustration
export const coverAltOf = async ({ coverMediaId, coverAlt }: { coverMediaId: string | null; coverAlt: string | null }) => {
  if (!coverMediaId || coverAlt !== null) return coverMediaId ? coverAlt : null;
  const [asset] = await db().select({ alt: mediaAssets.alt }).from(mediaAssets).where(eq(mediaAssets.id, coverMediaId)).limit(1);

  return asset?.alt ?? null;
};

// The cover as it may go out now: none when its picture was withdrawn meanwhile, and an illustration with the description an editor approved, which may
// have come after the revision that shows it was made
export const usableCover = async (cover: { coverMediaId: string | null; coverAlt: string | null }) => {
  const [asset] = cover.coverMediaId ? await db().select({ kind: mediaAssets.kind, alt: mediaAssets.alt }).from(mediaAssets).where(and(eq(mediaAssets.id, cover.coverMediaId), isNull(mediaAssets.deletedAt))).limit(1) : [];
  if (!asset) return { coverMediaId: null, coverAlt: null };

  return { coverMediaId: cover.coverMediaId, coverAlt: asset.kind === 'illustration' ? asset.alt : cover.coverAlt };
};

// What is missing from a draft. An illustration's description is not asked for here: its own review does (the publish gate)
export const missingFrom = async (draft: { title: string; body: JSONContent; taxonomy: DraftTaxonomy; coverMediaId: string | null; coverAlt: string | null }) => {
  const [cover] = draft.coverMediaId ? await db().select({ kind: mediaAssets.kind, alt: mediaAssets.alt }).from(mediaAssets).where(eq(mediaAssets.id, draft.coverMediaId)).limit(1) : [];

  return missingFor({ ...draft, coverAlt: cover?.kind === 'upload' ? (draft.coverAlt ?? cover.alt) : null });
};

export const bylineOf = async (userId: string | null) => {
  if (!userId) return null;
  const [row] = await db().select({ byline: authors.displayName, name: users.name }).from(users).leftJoin(authors, eq(authors.userId, users.id)).where(eq(users.id, userId)).limit(1);

  return row?.byline ?? (row?.name || null);
};

// Who moved the draft last: the audit has no row for a save, so it is whoever the latest revision names
const lastHand = async (postId: string) => {
  const [last] = await db().select({ by: postRevisions.createdById }).from(postRevisions).where(eq(postRevisions.postId, postId)).orderBy(desc(postRevisions.createdAt)).limit(1);

  return bylineOf(last?.by ?? null);
};

export const currentText = async (row: LoadedPost): Promise<VersionText> => ({ title: row.title, lines: linesOf(row.body), at: row.updatedAt.toISOString(), by: await lastHand(row.id) });

const conflictWith = async (row: LoadedPost): Promise<Conflict> => ({ version: row.updatedAt.toISOString(), current: await currentText(row) });

export type SaveInput = {
  id: string;
  // Null for the first save of a post that does not exist yet
  version: string | null;
  title: string;
  summary: string;
  format: Format;
  body: unknown;
  taxonomy: DraftTaxonomy;
  // Left out unless the person changed the cover here: the illustrations set it too, on the same screen
  cover?: { mediaId: string; alt: string } | null;
  // The person saw both texts and chose this one: the other is kept in the history first
  overOther?: boolean;
};

const wordsOf = (draft: { body: JSONContent }) => textOf(draft.body).trim().length;
const hasWords = (draft: { title: string; body: JSONContent }) => Boolean(draft.title) || wordsOf(draft) > 0 || mediaIdsOf(draft.body).length > 0;
const losesMost = (before: { body: JSONContent }, after: { body: JSONContent }) => wordsOf(before) >= 40 && wordsOf(after) < wordsOf(before) / 2;
const snapshotDue = async (row: LoadedPost, now: Date) => {
  const [last] = await db().select({ at: postRevisions.createdAt }).from(postRevisions).where(and(eq(postRevisions.postId, row.id), eq(postRevisions.kind, 'snapshot'))).orderBy(desc(postRevisions.createdAt)).limit(1);

  return now.getTime() - (last?.at ?? row.createdAt).getTime() >= snapshotEveryMs;
};

export const saveDraft = async (actor: Actor, input: SaveInput): Promise<SaveResult> => {
  const live = await loadPost(input.id);
  // Someone put it in the trash while this person was writing: the text goes to the history, and the screen says what happened
  const trashed = live ? null : await loadPost(input.id, { trashed: true });
  const row = live ?? trashed;
  if (!row && input.version !== null) return failure('notFound');
  if (row && !can(actor, 'post:edit', ownerOf(row))) return failure('notFound');
  // The answer to the first save was lost and it is sent again: the post is there, and it is this person's own
  if (row && input.version === null && (row.createdById !== actor.userId || row.status !== 'draft')) return failure('notFound');

  const body = await storedBody(actor, input.id, input.body);
  if (!body.ok) return failure(body.error);
  const taxonomy = keepValid(input.taxonomy, await taxonomyFacts(), actor);
  const wanted = input.cover === undefined ? null : input.cover;
  const [coverAsset] = wanted ? await usableUploads(actor, input.id, [wanted.mediaId]) : [];
  const cover =
    input.cover === undefined || (wanted && !coverAsset)
      ? { coverMediaId: row?.coverMediaId ?? null, coverAlt: row?.coverAlt ?? null }
      : { coverMediaId: wanted?.mediaId ?? null, coverAlt: wanted ? wanted.alt : null };
  const draft = { title: input.title, summary: input.summary, format: input.format, body: body.body, ...cover };
  const mediaIds = [...new Set([...body.mediaIds, ...(coverAsset ? [coverAsset.id] : [])])];
  const claim = () => (mediaIds.length > 0 ? db().update(mediaAssets).set({ postId: input.id }).where(and(inArray(mediaAssets.id, mediaIds), isNull(mediaAssets.postId))) : null);
  const now = new Date();
  const saved = async (): Promise<SaveResult> => {
    await claim();

    return { status: 'ok', version: now.toISOString(), missing: await missingFrom({ ...draft, taxonomy }), droppedImages: body.dropped };
  };

  if (!row) {
    if (!can(actor, 'post:create')) return failure('forbidden');
    const [created] = await db()
      .insert(posts)
      .values({ id: input.id, ...draft, draftTaxonomy: taxonomy, createdById: actor.userId, updatedAt: now })
      .onConflictDoNothing()
      .returning({ id: posts.id });

    return created ? saved() : failure('notFound');
  }

  const kept = async (content: typeof draft, terms: DraftTaxonomy, kind: 'snapshot' | 'conflict', by: string | null) =>
    db().insert(postRevisions).values({ postId: row.id, kind, createdById: by, ...revisionColumns(content, terms, await coverAltOf(content)) });
  const refuse = async (): Promise<SaveResult> => {
    // Nothing a person wrote is refused into the void: the text goes to the history before they are told
    await kept(draft, taxonomy, 'conflict', actor.userId);
    const latest = await loadPost(row.id);

    return latest ? { ...failure('conflict'), conflict: await conflictWith(latest) } : failure('notFound');
  };
  if (trashed) {
    await kept(draft, taxonomy, 'conflict', actor.userId);
    return failure('trashed');
  }
  const version = input.version ?? row.updatedAt.toISOString();
  if (!sameVersion(row.updatedAt, version)) return refuse();
  if (input.overOther) await kept(row, row.draftTaxonomy, 'conflict', null);
  // The history holds what a save is about to replace, never what it brings (that is the draft): every so often, and whenever most of a text goes at once,
  // so a post emptied in a later sitting can be brought back
  else if (hasWords(row) && (losesMost(row, draft) || (await snapshotDue(row, now)))) await kept(row, row.draftTaxonomy, 'snapshot', null);

  const [updated] = await db()
    .update(posts)
    .set({ ...draft, draftTaxonomy: taxonomy, updatedAt: now })
    .where(and(eq(posts.id, row.id), versionMatches(version), isNull(posts.deletedAt)))
    .returning({ id: posts.id });
  if (!updated) return refuse();

  return saved();
};

// Sends a draft (or an unpublished post, or a newer text of one the editors already have) to the editors with a "submitted" revision of exactly what they
// will review; or takes it back to draft
export const moveStatus = async (actor: Actor, input: { id: string; version: string }, to: 'in_review' | 'draft'): Promise<StepResult> => {
  const row = await loadPost(input.id);
  if (!row || !can(actor, 'post:edit', ownerOf(row))) return failure('notFound');
  if (!can(actor, 'post:submit', ownerOf(row))) return failure('forbidden');
  if (!sameVersion(row.updatedAt, input.version)) return failure('conflict');
  if (to === 'in_review' ? row.status === 'published' : row.status !== 'in_review') return failure('state');
  const missing = to === 'in_review' ? await missingFrom({ ...row, taxonomy: row.draftTaxonomy }) : [];
  if (missing.length > 0) return failure('incomplete', missing);
  if (to === 'in_review' && !parseRichText(row.body).ok) return failure('invalid');

  const now = new Date();
  const coverAlt = await coverAltOf(row);
  const changed = await db().transaction(async (tx) => {
    const [updated] = await tx.update(posts).set({ status: to, updatedAt: now }).where(and(eq(posts.id, row.id), eq(posts.status, row.status), versionMatches(input.version), isNull(posts.deletedAt))).returning({ id: posts.id });
    if (!updated) return false;
    if (to === 'in_review') await tx.insert(postRevisions).values({ postId: row.id, kind: 'submitted', createdById: actor.userId, ...revisionColumns({ ...row, summary: summaryOf(row) }, row.draftTaxonomy, coverAlt) });
    await audit(tx, actor.userId, to === 'in_review' ? 'post.submit' : 'post.withdraw', row.id);

    return true;
  });

  return changed ? { status: 'ok', version: now.toISOString(), postStatus: to, slug: row.slug } : failure('conflict');
};

const submittedColumns = {
  id: postRevisions.id,
  title: postRevisions.title,
  summary: postRevisions.summary,
  format: postRevisions.format,
  body: postRevisions.body,
  taxonomy: postRevisions.taxonomy,
  coverMediaId: postRevisions.coverMediaId,
  coverAlt: postRevisions.coverAlt,
  note: postRevisions.note,
};

// What the editors have: the newest submitted revision
export const latestSubmitted = async (postId: string, reader: Pick<ReturnType<typeof db>, 'select'> = db()) => {
  const [revision] = await reader.select(submittedColumns).from(postRevisions).where(and(eq(postRevisions.postId, postId), eq(postRevisions.kind, 'submitted'))).orderBy(desc(postRevisions.createdAt), desc(postRevisions.id)).limit(1);

  return revision ? { ...revision, body: revision.body as JSONContent } : null;
};

// Back to the writer with a note, on the revision that was read: a newer one sent meanwhile is a conflict, not something to return unread. The draft is
// not touched, so whoever is writing goes on
export const returnToWriter = async (actor: Actor, input: { id: string; revisionId: string; note: string }): Promise<StepResult> => {
  if (!can(actor, 'post:publish')) return failure('forbidden');
  const row = await loadPost(input.id);
  if (!row) return failure('notFound');
  if (row.status !== 'in_review') return failure('state');
  const done = await db().transaction(async (tx) => {
    const [locked] = await tx.select({ id: posts.id }).from(posts).where(and(eq(posts.id, row.id), eq(posts.status, 'in_review'), isNull(posts.deletedAt))).for('update');
    if (!locked || (await latestSubmitted(row.id, tx))?.id !== input.revisionId) return false;
    await tx.update(posts).set({ status: 'draft', ...keepVersion }).where(eq(posts.id, row.id));
    await tx.update(postRevisions).set({ note: input.note }).where(eq(postRevisions.id, input.revisionId));
    await audit(tx, actor.userId, 'post.return', row.id, { revisionId: input.revisionId });

    return true;
  });

  return done ? { status: 'ok', version: row.updatedAt.toISOString(), postStatus: 'draft', slug: row.slug } : failure('conflict');
};
