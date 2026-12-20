// Cache tags by entity id: record tags (the entity's own data) and membership tags (which posts it lists). Readers tag, writers invalidate
// (updateTag in a Server Action for what the editor sees next, revalidateTag(tag, 'max') for the rest). Ids are UUIDs: tags stay under 256 chars
export const tags = {
  post: (id: string) => `post:${id}`,
  author: (id: string) => `author:${id}`,
  authorPosts: (id: string) => `author-posts:${id}`,
  term: (id: string) => `term:${id}`,
  termPosts: (id: string) => `term-posts:${id}`,
  reactions: (postId: string) => `reactions:${postId}`,
  slugs: 'blog:slugs',
  list: 'blog:list',
  feed: 'blog:feed',
  sitemap: 'blog:sitemap',
} as const;

// Everything a publish, edit or unpublish touches: the post, the lists, and every author and term in the old and the new sets
export const publishTags = (postId: string, authorIds: string[], termIds: string[]) => [
  tags.post(postId),
  tags.list,
  tags.feed,
  tags.sitemap,
  tags.slugs,
  ...new Set(authorIds.map(tags.authorPosts)),
  ...new Set(termIds.map(tags.termPosts)),
];
