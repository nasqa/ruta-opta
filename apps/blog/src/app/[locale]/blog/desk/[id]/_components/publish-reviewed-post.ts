'use server';

import { z } from 'zod';
import { publishPost } from '@/modules/editor/actions';
import { checkIllustrationReview } from '@/modules/illustrations/server';
import { can, getActor } from '@/shared/auth/actor';

const target = z.object({ id: z.uuid() }).loose();

// The publish the desk uses: an editor's publish, after the illustrations' review gate. The two modules do not know each other, so the route is
// where they meet. The role is checked first (the gate says nothing to a person who may not publish), and the editor module checks it again
export const publishReviewedPost = async (input: unknown) => {
  const parsed = target.safeParse(input);
  if (!parsed.success) return { status: 'error', error: 'invalid' } as const;
  const actor = await getActor();
  if (!actor) return { status: 'error', error: 'signIn' } as const;
  if (!can(actor, 'post:publish')) return { status: 'error', error: 'forbidden' } as const;
  // A chosen illustration, or the cover, that no editor has reviewed yet stops the publish: nothing a writer described reaches a reader unread
  if (!(await checkIllustrationReview(parsed.data.id)).ok) return { status: 'error', error: 'illustrations' } as const;

  return publishPost(input);
};
