import type { JSONContent } from '@tiptap/core';
import type { Locale } from 'next-intl';

// What the public pages get: plain data, never a database row. Dates are Date (the cache serializes them); every text is already the
// published revision's, not the working draft's
export type Byline = { id: string; handle: string; displayName: string };

export type PostFormat = 'story' | 'news' | 'opinion' | 'report' | 'guide';

// `locale` is the language it is written in, which is where its page is. A list in another language shows it and says so
export type PostSummary = {
  id: string;
  locale: Locale;
  slug: string;
  title: string;
  summary: string;
  format: PostFormat;
  publishedAt: Date;
  authors: Byline[];
};

// `locale` is the language of the name: a page without a translation of it shows the one posts are filed under
export type TermLabel = { id: string; kind: 'topic' | 'territory'; locale: Locale; name: string; slug: string };

// A chip: the post's primary topic first, then its other topics, then its territories. `live` says the term's own page is indexable (enough
// posts), and only a live term is linked: a chip never sends a reader to a page of one post
export type PostTerm = TermLabel & { primary: boolean; live: boolean };

// A processed picture, ready for <picture>: the formats the browser may pick from, best first, and the one every browser can read. Every
// variant of a cover has the same proportions, so width and height are the widest one's and only reserve the space
export type Cover = {
  alt: string;
  width: number;
  height: number;
  sources: { type: string; srcSet: string }[];
  fallback: { src: string; srcSet: string };
};

// `body` is null when the stored body failed the closed schema (or points an image outside the media origin): the page then says so and
// shows no content, instead of a repaired or half-checked one
export type PostDetail = PostSummary & {
  // Minutes of reading, worked out from the body's words; the same on a list
  minutes: number;
  updatedAt: Date;
  terms: PostTerm[];
  body: JSONContent | null;
  // The body's pictures by media id, drawn where the body has an image node with that id
  images: Record<string, Cover>;
  cover: Cover | null;
  // The OG card's public address (posts.og_image_key); null until one exists or while the media origin is not set
  ogImageUrl: string | null;
};

export type AuthorProfile = { id: string; handle: string; displayName: string; bio: string };

// A topic or a territory page. `indexable` is the thin-page rule: fewer than three published posts means noindex and no sitemap entry
export type TermPage = { id: string; kind: 'topic' | 'territory'; locale: Locale; name: string; slug: string; description: string; postCount: number; indexable: boolean };

// An item of a list: the cover is decoration there (alt is empty), because the title beside it already names the post
export type PostListItem = PostSummary & { cover: Cover | null; minutes: number };
export type PostPage = { posts: PostListItem[]; page: number; pageCount: number };

export type FeedEntry = PostSummary & { updatedAt: Date };
// `images` are the public addresses of the pictures the page shows that the sitemap names (a post's cover)
export type SitemapEntry = { kind: 'index' | 'post' | 'author' | 'topic' | 'territory'; slug: string; lastModified: Date | null; images?: string[] };
