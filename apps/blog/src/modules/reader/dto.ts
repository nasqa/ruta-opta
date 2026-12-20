// What the public pages get: plain data, never a database row. Dates are Date (the cache serializes them); every text is already the
// published revision's, not the working draft's
export type Byline = { id: string; handle: string; displayName: string };

export type PostSummary = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  format: 'story' | 'news' | 'opinion' | 'report' | 'guide';
  publishedAt: Date;
  authors: Byline[];
};

export type TermLabel = { id: string; kind: 'topic' | 'territory'; name: string; slug: string };

export type PostDetail = PostSummary & { updatedAt: Date; terms: TermLabel[] };

export type AuthorProfile = { id: string; handle: string; displayName: string; bio: string };

export type PostPage = { posts: PostSummary[]; page: number; hasNext: boolean };
