import 'server-only';
import { cacheLife, cacheTag, updateTag } from 'next/cache';
import { tags } from '@/shared/cache-tags';
import { clearBursts, countSupport, countSupportOf, supportedPostIds } from './store';

export type { MySupport, SupportResult } from './dto';

// The public count, the same for everyone: cached under reactions:<post id>, which every write invalidates. Whether the current reader
// supported the post is personal and is never read here (see getMySupport in actions.ts)
export const getSupportCount = async (postId: string): Promise<number> => {
  'use cache';
  cacheLife('days');
  cacheTag(tags.reactions(postId));

  return countSupport(postId);
};

// The same counts for the desk's list of posts: fresh, because a list of them all has no tag of its own
export const getSupportCounts = async (postIds: string[]): Promise<Map<string, number>> => new Map((await countSupportOf(postIds)).map(({ postId, total }) => [postId, total]));

// For the account deletion, which the route composes (a module never imports another): read the posts this person supported BEFORE the user
// row goes, because the foreign key's cascade then removes the reactions and with them the only record of which counts changed
export const listSupportedPostIds = (userId: string): Promise<string[]> => supportedPostIds(userId);

// ...and call this once the account is gone. It drops the person's burst-limit rows (they have no foreign key to cascade) and expires the
// cached count of every post they supported. Only from a Server Action: updateTag is not available anywhere else
export const forgetReader = async (userId: string, postIds: readonly string[]) => {
  await clearBursts(userId);
  postIds.forEach((postId) => updateTag(tags.reactions(postId)));
};
