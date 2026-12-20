import 'server-only';
import { and, asc, desc, eq, exists, inArray, isNull, sql } from 'drizzle-orm';
import { cacheLife, cacheTag } from 'next/cache';
import { tags } from '@/shared/cache-tags';
import { db } from '@/shared/db/client';
import { authors, postAuthors, postRevisions, postTerms, posts, termTranslations, terms } from '@/shared/db/schema';
import type { AuthorProfile, Byline, PostDetail, PostPage, PostSummary, TermLabel } from './dto';

export type { AuthorProfile, Byline, PostDetail, PostPage, PostSummary, TermLabel } from './dto';

export const pageSize = 12;

// Readers see the published revision (title, summary, format), never the post row's working draft. A post is public when it is published
// and not deleted; its bylines are post_authors in position order
const published = (locale: string) => and(eq(posts.locale, locale), eq(posts.status, 'published'), isNull(posts.deletedAt));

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

const summaryColumns = {
  id: posts.id,
  slug: posts.slug,
  title: postRevisions.title,
  summary: postRevisions.summary,
  format: postRevisions.format,
  publishedAt: posts.firstPublishedAt,
  updatedAt: posts.lastPublishedAt,
};

type SummaryRow = { id: string; slug: string | null; title: string; summary: string; format: PostSummary['format']; publishedAt: Date | null; updatedAt: Date | null };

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

// The newest first, by last publish; the index posts_published_idx serves exactly this order
export const listPublishedPosts = async (locale: string, page: number): Promise<PostPage> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.list);
  const rows = await db()
    .select(summaryColumns)
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(published(locale))
    .orderBy(desc(posts.lastPublishedAt), desc(posts.id))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  const { summaries, authorIds } = await withBylines(rows.slice(0, pageSize));
  cacheTag(...authorIds.map(tags.author));

  return { posts: summaries, page, hasNext: rows.length > pageSize };
};

const termsOf = async (postId: string, locale: string): Promise<TermLabel[]> =>
  db()
    .select({ id: terms.id, kind: terms.kind, name: termTranslations.name, slug: termTranslations.slug })
    .from(postTerms)
    .innerJoin(terms, and(eq(terms.id, postTerms.termId), eq(terms.status, 'active')))
    .innerJoin(termTranslations, and(eq(termTranslations.termId, terms.id), eq(termTranslations.locale, locale)))
    .where(eq(postTerms.postId, postId))
    .orderBy(asc(terms.kind), asc(terms.sortOrder), asc(termTranslations.name));

// A miss is cached too (null), under tags.slugs: publishing a post invalidates that tag, so a slug that was a 404 turns into the post
export const getPostBySlug = async (locale: string, slug: string): Promise<PostDetail | null> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.slugs);
  const [row] = await db()
    .select(summaryColumns)
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(and(published(locale), eq(posts.slug, slug)))
    .limit(1);
  if (!row) return null;
  const [{ summaries, authorIds }, postTermLabels] = await Promise.all([withBylines([row]), termsOf(row.id, locale)]);
  cacheTag(tags.post(row.id), ...authorIds.map(tags.author), ...postTermLabels.map((term) => tags.term(term.id)));

  return { ...summaries[0], updatedAt: row.updatedAt ?? row.publishedAt ?? new Date(0), terms: postTermLabels };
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
  const rows = await db()
    .select(summaryColumns)
    .from(postAuthors)
    .innerJoin(posts, eq(posts.id, postAuthors.postId))
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(and(eq(postAuthors.authorId, authorId), published(locale)))
    .orderBy(desc(posts.lastPublishedAt), desc(posts.id))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  const { summaries, authorIds } = await withBylines(rows.slice(0, pageSize));
  cacheTag(...authorIds.map(tags.author));

  return { posts: summaries, page, hasNext: rows.length > pageSize };
};

// For generateStaticParams, which runs at build and never per request: plain queries, not cached
export const listPostSlugs = async (locale: string) =>
  (await db().select({ slug: posts.slug }).from(posts).where(published(locale)).orderBy(desc(posts.lastPublishedAt))).flatMap(({ slug }) => (slug ? [slug] : []));

export const listAuthorHandles = async (locale: string) =>
  (await db().select({ handle: authors.handle }).from(authors).where(hasPublishedPost(locale)).orderBy(asc(authors.handle))).map(({ handle }) => handle);
