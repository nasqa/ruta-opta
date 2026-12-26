import 'server-only';
import type { JSONContent } from '@tiptap/core';
import { and, asc, count, desc, eq, exists, inArray, isNull, max, ne, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Locale, hasLocale } from 'next-intl';
import { cacheLife, cacheTag } from 'next/cache';
import { contentLocale, routing } from '@/i18n/routing';
import { tags } from '@/shared/cache-tags';
import { db } from '@/shared/db/client';
import { authors, mediaAssets, postAuthors, postRevisions, postTerms, posts, slugHistory, termTranslations, terms } from '@/shared/db/schema';
import { env } from '@/shared/env';
import { publicKeyOf } from '@/shared/media-variants';
import { parseRichText } from '@/shared/rich-text/validate';
import { coverPicture, toCover } from './cover';
import { readingMinutes } from './reading-time';
import { relatedOrder } from './related-order';
import type { AuthorProfile, Byline, Cover, FeedEntry, PostDetail, PostListItem, PostPage, PostSummary, PostTerm, SitemapEntry, TermPage } from './dto';

export type { AuthorProfile, Byline, Cover, FeedEntry, PostDetail, PostListItem, PostPage, PostSummary, PostTerm, SitemapEntry, TermLabel, TermPage } from './dto';
// The renderer imports Tiptap's static renderer and the extension list: it stays behind this entry point so index.ts, which client code may
// import, never reaches it
export { PostBody } from './post-body';
export { readingMinutes } from './reading-time';

export const pageSize = 12;
// A topic or territory page with fewer posts than this is noindex, out of the sitemap, and no chip links to it
export const minPostsForIndexing = 3;
const feedSize = 20;
const relatedSize = 3;

// Readers see the published revision (title, summary, format), never the post row's working draft. A post is public when it is published
// and not deleted; its bylines are post_authors in position order
const isPublic = and(eq(posts.status, 'published'), isNull(posts.deletedAt));
// Written in `locale`: what has its page there, and what the feed and the sitemap name
const publishedIn = (locale: string) => and(eq(posts.locale, locale), isPublic);
// What a list in `locale` shows: its own posts, and beside them the ones in the language the blog is written in (each says which: PostSummary's locale)
const published = (locale: string) => and(inArray(posts.locale, [locale, contentLocale]), isPublic);
const localeOf = (value: string): Locale => (hasLocale(routing.locales, value) ? value : contentLocale);

// A term's name in `locale` or, while nobody has translated it, in the language of the content
const ownTranslation = alias(termTranslations, 'own_translation');
const translationFor = (locale: string) =>
  and(
    eq(termTranslations.termId, terms.id),
    or(
      eq(termTranslations.locale, locale),
      and(eq(termTranslations.locale, contentLocale), notExists(db().select({ one: sql`1` }).from(ownTranslation).where(and(eq(ownTranslation.termId, terms.id), eq(ownTranslation.locale, locale))))),
    ),
  );

// An author is public only through a post: at least one published, non-deleted post in the locale. An invited publisher's name and handle stay
// private until then
const hasPublishedPost = (locale: string) =>
  exists(
    db()
      .select({ one: sql`1` })
      .from(postAuthors)
      .innerJoin(posts, eq(posts.id, postAuthors.postId))
      .where(and(eq(postAuthors.authorId, authors.id), published(locale))),
  );

const pageCountOf = (total: number) => Math.max(1, Math.ceil(total / pageSize));

// Public address of a processed object (a cover variant, an OG card). Without the media origin there is no address: the picture is left out
// rather than pointed at a guess. An upload's row names its variants where they are born, under staged/; the address is the public copy's. Only
// a picture the published revision shows is ever asked for here, and an editor's publish made its copy
const mediaUrl = (key: string) => {
  const base = env().MEDIA_PUBLIC_BASE_URL;
  return base ? new URL(publicKeyOf(key), base.endsWith('/') ? base : `${base}/`).href : null;
};

const summaryColumns = {
  id: posts.id,
  locale: posts.locale,
  slug: posts.slug,
  title: postRevisions.title,
  summary: postRevisions.summary,
  format: postRevisions.format,
  publishedAt: posts.firstPublishedAt,
  updatedAt: posts.lastPublishedAt,
};

type SummaryRow = { id: string; locale: string; slug: string | null; title: string; summary: string; format: PostSummary['format']; publishedAt: Date | null; updatedAt: Date | null };

const bylinesOf = async (postIds: string[]) => {
  const byPost = new Map<string, Byline[]>();
  if (postIds.length === 0) return byPost;
  const rows = await db()
    .select({ postId: postAuthors.postId, id: authors.id, handle: authors.handle, displayName: authors.displayName })
    .from(postAuthors)
    .innerJoin(authors, eq(authors.id, postAuthors.authorId))
    .where(inArray(postAuthors.postId, postIds))
    .orderBy(asc(postAuthors.position));
  rows.forEach(({ postId, ...byline }) => byPost.set(postId, [...(byPost.get(postId) ?? []), byline]));
  return byPost;
};

// A published row always has its slug and first publish date (posts_published_complete, a CHECK); the types do not know it
const toSummary = (row: SummaryRow, authorsOfPost: Byline[]): PostSummary => ({
  id: row.id,
  locale: localeOf(row.locale),
  slug: row.slug ?? '',
  title: row.title,
  summary: row.summary,
  format: row.format,
  publishedAt: row.publishedAt ?? new Date(0),
  authors: authorsOfPost,
});

const withBylines = async (rows: SummaryRow[]) => {
  const byPost = await bylinesOf(rows.map((row) => row.id));
  const summaries = rows.map((row) => toSummary(row, byPost.get(row.id) ?? []));
  return { summaries, authorIds: [...new Set(summaries.flatMap((post) => post.authors.map((author) => author.id)))] };
};

// What a list shows of each post besides its summary, the cover and the minutes of reading, in one query however many there are. Under the same cache as the list, so under its tags: publishing, unpublishing and
// withdrawing a photo invalidate them all (shared/cache-tags.ts, publishTags), and a withdrawn one is a tombstone this query does not read
const withDetails = async (summaries: PostSummary[]): Promise<PostListItem[]> => {
  const rows =
    summaries.length === 0
      ? []
      : await db()
          .select({ postId: posts.id, body: postRevisions.body, variants: mediaAssets.variants })
          .from(posts)
          .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
          .leftJoin(mediaAssets, and(eq(mediaAssets.id, postRevisions.coverMediaId), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)))
          .where(inArray(posts.id, summaries.map((post) => post.id)));
  const details = new Map(rows.map(({ postId, body, variants }) => [postId, { cover: variants && coverPicture(null, { variants }, mediaUrl), minutes: readingMinutes(body) }]));

  return summaries.map((post) => ({ ...post, cover: null, minutes: 1, ...details.get(post.id) }));
};

// The newest first, by last publish; the index posts_published_idx serves exactly this order
export const listPublishedPosts = async (locale: string, page: number): Promise<PostPage> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.list);
  const [rows, [{ total }]] = await Promise.all([
    db()
      .select(summaryColumns)
      .from(posts)
      .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
      .where(published(locale))
      .orderBy(desc(posts.lastPublishedAt), desc(posts.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db().select({ total: count() }).from(posts).where(published(locale)),
  ]);
  const { summaries, authorIds } = await withBylines(rows);
  cacheTag(...authorIds.map(tags.author));

  return { posts: await withDetails(summaries), page, pageCount: pageCountOf(total) };
};

// Up to three other posts for the end of a post, the closest first (related-order.ts). Any publish or unpublish can change them, and every one
// invalidates tags.list
export const listRelatedPosts = async (locale: string, postId: string): Promise<PostListItem[]> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.list);
  const rows = await db()
    .select(summaryColumns)
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(and(published(locale), ne(posts.id, postId)))
    .orderBy(...relatedOrder(postId))
    .limit(relatedSize);
  const { summaries, authorIds } = await withBylines(rows);
  cacheTag(...authorIds.map(tags.author));

  return withDetails(summaries);
};

// The chips of a post: primary topic, the other topics, then territories. A term is `live` when its own page has enough posts to be indexed
const termsOf = async (postId: string, primaryTopicId: string | null, locale: string): Promise<PostTerm[]> => {
  const rows = await db()
    .select({ id: terms.id, kind: terms.kind, locale: termTranslations.locale, name: termTranslations.name, slug: termTranslations.slug })
    .from(postTerms)
    .innerJoin(terms, and(eq(terms.id, postTerms.termId), eq(terms.status, 'active')))
    .innerJoin(termTranslations, translationFor(locale))
    .where(eq(postTerms.postId, postId))
    .orderBy(asc(terms.kind), asc(terms.sortOrder), asc(termTranslations.name));
  const counts = new Map(
    rows.length === 0
      ? []
      : (
          await db()
            .select({ termId: postTerms.termId, total: count() })
            .from(postTerms)
            .innerJoin(posts, eq(posts.id, postTerms.postId))
            .where(and(inArray(postTerms.termId, rows.map((row) => row.id)), published(locale)))
            .groupBy(postTerms.termId)
        ).map(({ termId, total }) => [termId, total]),
  );
  // The enum is declared topic first, so asc lists topics before territories; the primary topic leads them
  return rows
    .map((row) => ({ ...row, locale: localeOf(row.locale), primary: row.id === primaryTopicId, live: (counts.get(row.id) ?? 0) >= minPostsForIndexing }))
    .sort((a, b) => Number(b.primary) - Number(a.primary));
};

// The desk's preview and review ask for a draft's cover the same way, with their own address for a picture that is not public yet
export const resolveCover = async (mediaId: string | null, revisionAlt: string | null, urlOf: (mediaId: string, key: string) => string | null = (_mediaId, key) => mediaUrl(key)) => {
  if (!mediaId) return null;
  // Only a finished, not deleted asset: a pending or rejected upload never reaches a reader. Its alt is not read: the revision has it
  const [asset] = await db()
    .select({ variants: mediaAssets.variants })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)))
    .limit(1);

  return asset ? coverPicture(revisionAlt, asset, (key) => urlOf(mediaId, key)) : null;
};

// An image with a media id has no address in the body (the media module's variants are drawn from the media origin by construction); any other
// image has an https: address and must be on that origin
const imagesFrom = (node: JSONContent, origin: string): boolean =>
  (node.type !== 'image' || typeof node.attrs?.mediaId === 'string' || new URL(String(node.attrs?.src)).origin === origin) &&
  (node.content ?? []).every((child) => imagesFrom(child, origin));

const mediaIdsIn = (node: JSONContent): string[] => [...(node.type === 'image' && typeof node.attrs?.mediaId === 'string' ? [node.attrs.mediaId as string] : []), ...(node.content ?? []).flatMap(mediaIdsIn)];

// The pictures a body points at, ready for <picture>: only finished, not deleted uploads. An id with no such asset has no entry, and the body
// draws nothing for it
const imagesOf = async (doc: JSONContent, urlOf: (mediaId: string, key: string) => string | null = (_mediaId, key) => mediaUrl(key)): Promise<Record<string, Cover>> => {
  const ids = [...new Set(mediaIdsIn(doc))];
  if (ids.length === 0) return {};
  const rows = await db()
    .select({ id: mediaAssets.id, variants: mediaAssets.variants })
    .from(mediaAssets)
    .where(and(inArray(mediaAssets.id, ids), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)));

  return Object.fromEntries(rows.flatMap((row) => {
    // The alt is the body's own (PostBody sets it from the node): nothing a record says is drawn
    const cover = toCover({ alt: '', variants: row.variants }, (key) => urlOf(row.id, key));
    return cover ? [[row.id, cover]] : [];
  }));
};

// A body is shown only if it passes the closed schema and its images come from the media origin. Otherwise the page gets null and says so;
// the log names the post and the problem, never the content
const checkedBody = (postId: string, raw: unknown): JSONContent | null => {
  const result = parseRichText(raw);
  if (!result.ok) {
    console.error(`blog: the body of post ${postId} was refused: ${result.reason}`);
    return null;
  }
  const base = env().MEDIA_PUBLIC_BASE_URL;
  if (base && !imagesFrom(result.doc, new URL(base).origin)) {
    console.error(`blog: the body of post ${postId} was refused: an image outside the media origin`);
    return null;
  }

  return result.doc;
};

// A body and its pictures, checked the way a reader's page checks them. The desk's preview uses it on a draft, so what an author sees is what a reader
// will; urlOf is how it names a picture that has no public address yet (the desk's private route, which the route hands in)
export const resolveBody = async (postId: string, raw: unknown, urlOf?: (mediaId: string, key: string) => string | null): Promise<{ doc: JSONContent; images: Record<string, Cover> } | null> => {
  const doc = checkedBody(postId, raw);

  return doc ? { doc, images: await imagesOf(doc, urlOf) } : null;
};

// A miss is cached too (null), under tags.slugs: publishing a post invalidates that tag, so a slug that was a 404 turns into the post
export const getPostBySlug = async (locale: string, slug: string): Promise<PostDetail | null> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.slugs);
  const [row] = await db()
    .select({
      ...summaryColumns,
      body: postRevisions.body,
      coverMediaId: postRevisions.coverMediaId,
      coverAlt: postRevisions.coverAlt,
      primaryTopicId: posts.primaryTopicId,
      ogImageKey: posts.ogImageKey,
    })
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(and(publishedIn(locale), eq(posts.slug, slug)))
    .limit(1);
  if (!row) return null;
  const [{ summaries, authorIds }, postTermChips, cover, resolved] = await Promise.all([
    withBylines([row]),
    termsOf(row.id, row.primaryTopicId, locale),
    resolveCover(row.coverMediaId, row.coverAlt),
    resolveBody(row.id, row.body),
  ]);
  cacheTag(tags.post(row.id), ...authorIds.map(tags.author), ...postTermChips.flatMap((term) => [tags.term(term.id), tags.termPosts(term.id)]));

  return {
    ...summaries[0],
    minutes: readingMinutes(row.body),
    updatedAt: row.updatedAt ?? row.publishedAt ?? new Date(0),
    terms: postTermChips,
    body: resolved?.doc ?? null,
    images: resolved?.images ?? {},
    cover,
    ogImageUrl: row.ogImageKey ? mediaUrl(row.ogImageKey) : null,
  };
};

// Only an author with a published post in the locale is public; any other handle is a miss, cached too under tags.slugs. A publish or an
// unpublish invalidates tags.slugs and the author's tags.authorPosts, which is what turns a miss into a hit and back
export const getAuthorByHandle = async (locale: string, handle: string): Promise<AuthorProfile | null> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.slugs);
  const [row] = await db()
    .select({ id: authors.id, handle: authors.handle, displayName: authors.displayName, bio: authors.bio })
    .from(authors)
    .where(and(eq(authors.handle, handle), hasPublishedPost(locale)))
    .limit(1);
  if (row) cacheTag(tags.author(row.id), tags.authorPosts(row.id));

  return row ?? null;
};

export const listAuthorPosts = async (locale: string, authorId: string, page: number): Promise<PostPage> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.authorPosts(authorId), tags.author(authorId));
  const ofAuthor = and(eq(postAuthors.authorId, authorId), published(locale));
  const [rows, [{ total }]] = await Promise.all([
    db()
      .select(summaryColumns)
      .from(postAuthors)
      .innerJoin(posts, eq(posts.id, postAuthors.postId))
      .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
      .where(ofAuthor)
      .orderBy(desc(posts.lastPublishedAt), desc(posts.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db().select({ total: count() }).from(postAuthors).innerJoin(posts, eq(posts.id, postAuthors.postId)).where(ofAuthor),
  ]);
  const { summaries, authorIds } = await withBylines(rows);
  cacheTag(...authorIds.map(tags.author));

  return { posts: await withDetails(summaries), page, pageCount: pageCountOf(total) };
};

// A topic or a territory by its slug in the locale. Only an active term is a page: a merged one answers through findCurrentSlug and a retired
// one is a 404. A miss is cached under tags.slugs too, so a new term's first publish has to invalidate it (the editor workstream's)
export const getTermBySlug = async (locale: string, kind: TermPage['kind'], slug: string): Promise<TermPage | null> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.slugs);
  const [row] = await db()
    .select({ id: terms.id, kind: terms.kind, locale: termTranslations.locale, name: termTranslations.name, slug: termTranslations.slug, description: termTranslations.description })
    .from(terms)
    .innerJoin(termTranslations, translationFor(locale))
    .where(and(eq(terms.kind, kind), eq(terms.status, 'active'), eq(termTranslations.slug, slug)))
    .limit(1);
  if (!row) return null;
  cacheTag(tags.term(row.id), tags.termPosts(row.id));
  const [{ postCount }] = await db()
    .select({ postCount: count() })
    .from(postTerms)
    .innerJoin(posts, eq(posts.id, postTerms.postId))
    .where(and(eq(postTerms.termId, row.id), published(locale)));

  return { ...row, locale: localeOf(row.locale), postCount, indexable: postCount >= minPostsForIndexing };
};

export const listTermPosts = async (locale: string, termId: string, page: number): Promise<PostPage> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.termPosts(termId), tags.term(termId));
  const ofTerm = and(eq(postTerms.termId, termId), published(locale));
  const [rows, [{ total }]] = await Promise.all([
    db()
      .select(summaryColumns)
      .from(postTerms)
      .innerJoin(posts, eq(posts.id, postTerms.postId))
      .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
      .where(ofTerm)
      .orderBy(desc(posts.lastPublishedAt), desc(posts.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db().select({ total: count() }).from(postTerms).innerJoin(posts, eq(posts.id, postTerms.postId)).where(ofTerm),
  ]);
  const { summaries, authorIds } = await withBylines(rows);
  cacheTag(...authorIds.map(tags.author));

  return { posts: await withDetails(summaries), page, pageCount: pageCountOf(total) };
};

type SlugEntity = 'post' | 'topic' | 'territory';

// The current slug of whatever an old slug named, or null when the slug is not an old one (it is current, or unknown). slug_history holds every
// slug an entity ever had, keyed by (entity, locale, slug), and a term merge repoints its rows to the survivor, so one lookup resolves any old
// slug to its current address in a single hop. The view turns the answer into ONE 308; permanentRedirect throws, and an error thrown inside
// a cached function loses its class, so the redirect is never thrown from here. A miss is cached under tags.slugs like the rest
export const findCurrentSlug = async (locale: string, entity: SlugEntity, slug: string): Promise<string | null> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.slugs);
  // A topic answers to the slug of any language, its own page's first; a post's address is of its language alone
  const [history] = await db()
    .select({ entityId: slugHistory.entityId })
    .from(slugHistory)
    .where(and(eq(slugHistory.entityType, entity), entity === 'post' ? eq(slugHistory.locale, locale) : undefined, eq(slugHistory.slug, slug)))
    .orderBy(desc(sql`${slugHistory.locale} = ${locale}`))
    .limit(1);
  if (!history) return null;
  const [current] =
    entity === 'post'
      ? await db().select({ slug: posts.slug }).from(posts).where(and(publishedIn(locale), eq(posts.id, history.entityId))).limit(1)
      : await db()
          .select({ slug: termTranslations.slug })
          .from(terms)
          .innerJoin(termTranslations, translationFor(locale))
          .where(and(eq(terms.id, history.entityId), eq(terms.status, 'active')))
          .limit(1);
  if (history.entityId) cacheTag(entity === 'post' ? tags.post(history.entityId) : tags.term(history.entityId));

  return current?.slug && current.slug !== slug ? current.slug : null;
};

// For generateStaticParams, which runs at build and never per request: plain queries, not cached
export const listPostSlugs = async (locale: string) =>
  (await db().select({ slug: posts.slug }).from(posts).where(publishedIn(locale)).orderBy(desc(posts.lastPublishedAt))).flatMap(({ slug }) => (slug ? [slug] : []));

// Old post slugs of posts that are still public: prerendered, so their 308 is part of the build
export const listOldPostSlugs = async (locale: string) =>
  (
    await db()
      .select({ slug: slugHistory.slug })
      .from(slugHistory)
      .innerJoin(posts, eq(posts.id, slugHistory.entityId))
      .where(and(eq(slugHistory.entityType, 'post'), eq(slugHistory.locale, locale), publishedIn(locale), ne(slugHistory.slug, posts.slug)))
  ).map(({ slug }) => slug);

export const listAuthorHandles = async (locale: string) =>
  (await db().select({ handle: authors.handle }).from(authors).where(hasPublishedPost(locale)).orderBy(asc(authors.handle))).map(({ handle }) => handle);

export const listTermSlugs = async (locale: string, kind: TermPage['kind']) =>
  (
    await db()
      .select({ slug: termTranslations.slug })
      .from(terms)
      .innerJoin(termTranslations, translationFor(locale))
      .where(and(eq(terms.kind, kind), eq(terms.status, 'active')))
      .orderBy(asc(terms.sortOrder))
  ).map(({ slug }) => slug);

export const listOldTermSlugs = async (locale: string, kind: TermPage['kind']) =>
  (
    await db()
      .select({ slug: slugHistory.slug })
      .from(slugHistory)
      .innerJoin(terms, eq(terms.id, slugHistory.entityId))
      .innerJoin(termTranslations, translationFor(locale))
      .where(and(eq(slugHistory.entityType, kind), inArray(slugHistory.locale, [locale, contentLocale]), eq(terms.status, 'active'), ne(slugHistory.slug, termTranslations.slug)))
  ).map(({ slug }) => slug);

// The pages after the first of each listing that has more than one: the first page is the listing's own address
const laterPages = (pageCount: number) => Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => index + 2);

export const listIndexPages = async (locale: string) => {
  const [{ total }] = await db().select({ total: count() }).from(posts).where(published(locale));
  return laterPages(pageCountOf(total));
};

export const listAuthorPageParams = async (locale: string) =>
  (
    await db()
      .select({ handle: authors.handle, total: count() })
      .from(postAuthors)
      .innerJoin(authors, eq(authors.id, postAuthors.authorId))
      .innerJoin(posts, eq(posts.id, postAuthors.postId))
      .where(published(locale))
      .groupBy(authors.handle)
      .having(({ total }) => sql`${total} > ${pageSize}`)
  ).flatMap(({ handle, total }) => laterPages(pageCountOf(total)).map((page) => ({ handle, page })));

export const listTermPageParams = async (locale: string, kind: TermPage['kind']) =>
  (
    await db()
      .select({ slug: termTranslations.slug, total: count() })
      .from(postTerms)
      .innerJoin(posts, eq(posts.id, postTerms.postId))
      .innerJoin(terms, eq(terms.id, postTerms.termId))
      .innerJoin(termTranslations, translationFor(locale))
      .where(and(published(locale), eq(terms.kind, kind), eq(terms.status, 'active')))
      .groupBy(termTranslations.slug)
      .having(({ total }) => sql`${total} > ${pageSize}`)
  ).flatMap(({ slug, total }) => laterPages(pageCountOf(total)).map((page) => ({ slug, page })));

// The feed carries the newest posts' summaries, not their bodies
export const listFeedPosts = async (locale: string): Promise<FeedEntry[]> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.feed);
  const rows = await db()
    .select(summaryColumns)
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(publishedIn(locale))
    .orderBy(desc(posts.lastPublishedAt), desc(posts.id))
    .limit(feedSize);
  const { summaries, authorIds } = await withBylines(rows);
  cacheTag(...authorIds.map(tags.author));

  return summaries.map((post, index) => ({ ...post, updatedAt: rows[index].updatedAt ?? post.publishedAt }));
};

// Every address that may be indexed: the list, each post (with its cover), each author with a post, and the topics and territories with enough
// posts. A cover is the published revision's, and only a finished, not deleted asset: a withdrawal invalidates tags.sitemap with the rest
export const listSitemapEntries = async (locale: string): Promise<SitemapEntry[]> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.sitemap);
  const [postRows, authorRows, termRows] = await Promise.all([
    db()
      .select({ slug: posts.slug, lastModified: posts.lastPublishedAt, coverVariants: mediaAssets.variants })
      .from(posts)
      .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
      .leftJoin(mediaAssets, and(eq(mediaAssets.id, postRevisions.coverMediaId), eq(mediaAssets.status, 'ready'), isNull(mediaAssets.deletedAt)))
      .where(publishedIn(locale))
      .orderBy(desc(posts.lastPublishedAt)),
    db()
      .select({ slug: authors.handle, lastModified: max(posts.lastPublishedAt) })
      .from(postAuthors)
      .innerJoin(authors, eq(authors.id, postAuthors.authorId))
      .innerJoin(posts, eq(posts.id, postAuthors.postId))
      .where(publishedIn(locale))
      .groupBy(authors.handle)
      .orderBy(asc(authors.handle)),
    db()
      .select({ kind: terms.kind, slug: termTranslations.slug, total: count(), lastModified: max(posts.lastPublishedAt) })
      .from(postTerms)
      .innerJoin(posts, eq(posts.id, postTerms.postId))
      .innerJoin(terms, eq(terms.id, postTerms.termId))
      .innerJoin(termTranslations, translationFor(locale))
      .where(and(publishedIn(locale), eq(terms.status, 'active')))
      .groupBy(terms.kind, termTranslations.slug)
      .having(({ total }) => sql`${total} >= ${minPostsForIndexing}`)
      .orderBy(asc(terms.kind), asc(termTranslations.slug)),
  ]);

  return [
    { kind: 'index', slug: '', lastModified: postRows[0]?.lastModified ?? null },
    ...postRows.flatMap(({ slug, lastModified, coverVariants }): SitemapEntry[] => {
      const cover = coverVariants ? coverPicture(null, { variants: coverVariants }, mediaUrl) : null;
      return slug ? [{ kind: 'post', slug, lastModified, images: cover ? [cover.fallback.src] : [] }] : [];
    }),
    ...authorRows.map(({ slug, lastModified }): SitemapEntry => ({ kind: 'author', slug, lastModified })),
    ...termRows.map(({ kind, slug, lastModified }): SitemapEntry => ({ kind, slug, lastModified })),
  ];
};

// Whether the blog may be indexed at all: until launch every page says noindex and the sitemap is empty
export const indexingOn = () => env().BLOG_INDEXING === 'on';
