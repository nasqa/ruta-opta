'use server';

import { revalidateTag } from 'next/cache';
import { headers } from 'next/headers';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { auth } from '@/shared/auth/server';
import { tags } from '@/shared/cache-tags';
import type { MySupport, SupportResult } from './dto';
import { postInput, supportInput } from './input';
import { consumeBurst, countSupport, hasSupport, isPublishedPost, writeSupport } from './store';

// A session this young is one the person just made by signing in. Only then may the marker in the address apply a reaction for them
const recentSessionMs = 2 * 60_000;

// "Apoyo", set to the state the reader wants (true or false), never flipped. Everything arrives from the browser, so it is validated here
// whatever the island checked: the input, the session, the burst limit, and that the post is public. The cached count is only marked
// stale (no re-render of the page in the response): the answer carries the exact count, and the next visitor gets a fresh one
export const setSupport = async (input: unknown): Promise<SupportResult> => {
  const parsed = supportInput.safeParse(input);
  if (!parsed.success) return { status: 'unavailable' };
  const actor = await getActor();
  if (!actor || !can(actor, 'react')) return { status: 'unauthenticated' };
  const { postId, supported } = parsed.data;
  if (!(await consumeBurst(actor.userId))) return { status: 'tooFast' };
  if (!(await isPublishedPost(postId))) return { status: 'unavailable' };

  await writeSupport(postId, actor.userId, supported);
  revalidateTag(tags.reactions(postId), 'max');

  return { status: 'ok', supported, count: await countSupport(postId) };
};

// The reader's own state, asked by the island after hydration: this page is static and shared, so nothing personal can be in it. A POST to the
// page's own address, so it is never cached and needs no route of its own. Answers only about the person's own row, with the exact count
export const getMySupport = async (input: unknown): Promise<MySupport> => {
  const parsed = postInput.safeParse(input);
  const session = parsed.success ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!parsed.success || !session) return { signedIn: false };
  const [supported, count] = await Promise.all([hasSupport(parsed.data.postId, session.user.id), countSupport(parsed.data.postId)]);

  return { signedIn: true, supported, count, recent: Date.now() - new Date(session.session.createdAt).getTime() < recentSessionMs };
};
