import type { JSONContent } from '@tiptap/core';
import { and, count, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { routing } from '@/i18n/routing';
import { type Actor, can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import { auditEvents, authors, mediaAssets, postRevisions, posts, termTranslations } from '@/shared/db/schema';
import { type MediaVariant, previewFile, smallestVariant } from '@/shared/media-variants';
import { paths } from '@/shared/paths';
import { isEditorial } from './drafts';
import type { DeskList, PostStatus, TrashList } from './dto';
import { differs } from './revision-columns';

const locale = 'es';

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

// How many posts the list brings, at most. The browser searches, orders and pages them (the desk's (list)/_components), so they all travel at once. Measured on 2026-12-24
// (`next start` with PGlite on a laptop, texts of 9 KB): 1000 posts are 68 KB gzip and the page takes 1.2 to 3.4 s, 1.1 of them the query, which without the count of words is
// 4 ms. Beyond the limit, the oldest changes are left out, and the list says so. What waits for a review is never one of them: it is what an editor comes for
export const deskLimit = 1000;
// The trash is a plain list that empties itself after trashDays
export const trashLimit = 200;

// The posts this person works with, newest change first: every one for editors and admins, their own for a contributor. `beyond` is what the limit left out, by state,
// counted apart under the same rule of who sees what
export const selectDesk = async (actor: Actor, limit = deskLimit): Promise<DeskList | null> => {
  if (!can(actor, 'post:create')) return null;
  const visible = and(isNull(posts.deletedAt), isEditorial(actor) ? undefined : mine(actor));
  const totals = await db().select({ status: posts.status, count: count() }).from(posts).where(visible).groupBy(posts.status);
  const rows = await db()
    .select({
      id: posts.id,
      title: posts.title,
      status: posts.status,
      slug: posts.slug,
      updatedAt: posts.updatedAt,
      createdAt: posts.createdAt,
      publishedAt: posts.firstPublishedAt,
      republishedAt: posts.lastPublishedAt,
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
    .where(inArray(posts.id, db().select({ id: posts.id }).from(posts).where(visible).orderBy(desc(sql`${posts.status} = 'in_review'`), desc(posts.updatedAt), desc(posts.id)).limit(limit)))
    .orderBy(desc(posts.updatedAt), desc(posts.id));
  const authorIds = [...new Set(rows.flatMap((row) => row.taxonomy.authorIds))];
  const labelIds = [...new Set(rows.flatMap((row) => row.taxonomy.primaryTopicId ?? []))];
  const idsOf = (status?: PostStatus) => rows.filter((row) => !status || row.status === status).map(({ id }) => id);
  const down = idsOf('unpublished');
  const [names, labels, sent, taken] = await Promise.all([
    authorIds.length === 0 ? [] : db().select({ id: authors.id, name: authors.displayName }).from(authors).where(inArray(authors.id, authorIds)),
    labelIds.length === 0 ? [] : db().select({ id: termTranslations.termId, name: termTranslations.name }).from(termTranslations).where(and(inArray(termTranslations.termId, labelIds), eq(termTranslations.locale, locale))),
    // The newest version each writer sent to the editors, and whether they gave it back with a note
    rows.length === 0
      ? []
      : db()
          .selectDistinctOn([postRevisions.postId], { id: postRevisions.postId, at: postRevisions.createdAt, returned: isNotNull(postRevisions.note).mapWith(Boolean) })
          .from(postRevisions)
          .where(and(inArray(postRevisions.postId, idsOf()), eq(postRevisions.kind, 'submitted')))
          .orderBy(postRevisions.postId, desc(postRevisions.createdAt), desc(postRevisions.id)),
    // When a post that is down was taken down: only the log knows. The date alone is read, never who did it
    down.length === 0
      ? []
      : db()
          .select({ id: auditEvents.entityId, at: sql`max(${auditEvents.createdAt})`.mapWith(auditEvents.createdAt) })
          .from(auditEvents)
          .where(and(eq(auditEvents.entityType, 'post'), inArray(auditEvents.entityId, down), eq(auditEvents.action, 'post.unpublish')))
          .groupBy(auditEvents.entityId),
  ]);
  const nameOf = new Map([...names, ...labels].map((row) => [row.id, row.name]));

  const sentOf = new Map(sent.map((row) => [row.id, row]));
  const takenOf = new Map(taken.map((row) => [row.id, row.at]));
  // One from before the last time it was published is of another time: that this one was not written down is known, and nothing else stands in for it
  const takenDown = (id: string, published: Date | null) => {
    const at = takenOf.get(id);

    return at && (!published || at > published) ? at.toISOString() : null;
  };

  const items = rows.map(({ taxonomy, createdById, createdAt, updatedAt, publishedAt, republishedAt, coverId, variants, draft, live, sameBody, ...row }) => ({
    ...row,
    createdAt: createdAt.toISOString(),
    submittedAt: sentOf.get(row.id)?.at.toISOString() ?? null,
    publishedAt: publishedAt?.toISOString() ?? null,
    republishedAt: republishedAt?.toISOString() ?? null,
    unpublishedAt: takenDown(row.id, republishedAt),
    returned: row.status === 'draft' && (sentOf.get(row.id)?.returned ?? false),
    changed: row.status === 'published' && live !== null && (!sameBody || differs({ ...draft, taxonomy, body: noBody }, { ...live, body: noBody })),
    thumbnail: thumbnailOf(row.id, coverId, variants ?? []),
    canUnpublish: can(actor, 'post:unpublish') && row.status === 'published',
    updatedAt: updatedAt.toISOString(),
    label: nameOf.get(taxonomy.primaryTopicId ?? '') ?? null,
    bylines: taxonomy.authorIds.flatMap((id) => nameOf.get(id) ?? []),
    canTrash: can(actor, 'post:trash', { createdById, authorIds: taxonomy.authorIds, published: row.status === 'published' }),
  }));
  // A post written between the two questions is not "beyond"
  const beyond = rows.length < limit ? [] : totals.map((each) => ({ ...each, count: Math.max(0, each.count - rows.filter(({ status }) => status === each.status).length) })).filter((each) => each.count > 0);

  return { items, beyond };
};

// What this person may still bring back
export const selectTrash = async (actor: Actor, limit = trashLimit): Promise<TrashList> => {
  if (!can(actor, 'post:create')) return { items: [], beyond: 0 };
  const visible = and(isNotNull(posts.deletedAt), isEditorial(actor) ? undefined : eq(posts.createdById, actor.userId));
  const total = await db().$count(posts, visible);
  const rows = await db()
    .select({ id: posts.id, title: posts.title, deletedAt: posts.deletedAt })
    .from(posts)
    .where(visible)
    .orderBy(desc(posts.deletedAt), desc(posts.id))
    .limit(limit);

  return { items: rows.flatMap(({ deletedAt, ...row }) => (deletedAt ? [{ ...row, deletedAt: deletedAt.toISOString() }] : [])), beyond: rows.length < limit ? 0 : Math.max(0, total - rows.length) };
};
