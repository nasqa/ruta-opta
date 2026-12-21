import { notFound } from 'next/navigation';
import { handleFromSegment, isHandle, isPostSlug } from '@/shared/slug';

// generateStaticParams must return something under Cache Components; this stands in when the database has no posts and answers 404
export const placeholder = '__placeholder__';

export type Segment = { kind: 'post'; slug: string } | { kind: 'author'; handle: string };

// /es/blog/{segment} is a post slug, or an author when it starts with @ (%40 reaches the page as the same thing). Anything malformed or
// reserved is a 404 before the database is read: the cache then holds no entry for a made-up address. A malformed escape (%zz) is no handle, and
// a slug has no %, so it falls through to the slug check and 404s there
export const parseSegment = (segment: string): Segment => {
  const handle = handleFromSegment(segment);
  if (handle !== undefined) return isHandle(handle) ? { kind: 'author', handle } : notFound();

  return isPostSlug(segment) ? { kind: 'post', slug: segment } : notFound();
};
