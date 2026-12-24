import { desc, sql } from 'drizzle-orm';
import { postTerms, posts } from '@/shared/db/schema';

// What a reader of one post is offered next, best first: the posts of its primary topic, the newest first; then the ones that share the most of its other
// topics and territories; then the newest of the blog, so a post on a young topic still leads on. Why: docs/references/blog-related-posts.md
export const relatedOrder = (postId: string) => {
  const sameTopic = sql`coalesce(${posts.primaryTopicId} = (select own.primary_topic_id from ${posts} own where own.id = ${postId}), false)`;
  const shared = sql`(select count(*) from ${postTerms} own join ${postTerms} theirs on theirs.term_id = own.term_id where own.post_id = ${postId} and theirs.post_id = ${posts.id})`;

  return [desc(sameTopic), desc(sql`case when ${sameTopic} then 0 else ${shared} end`), desc(posts.lastPublishedAt), desc(posts.id)];
};
