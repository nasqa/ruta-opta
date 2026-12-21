'use server';

import { publishPost } from '@/modules/editor/server';
import { checkIllustrationReview } from '@/modules/illustrations/server';

// The publish the desk uses. The editor and the illustrations do not know each other, so the route is where they meet: the editor runs its own checks
// (the role first) and asks this gate, which holds a post back while a chosen illustration, or the cover, has not been reviewed by an editor
export const publishReviewedPost = async (input: unknown) => publishPost(input, async (postId) => (await checkIllustrationReview(postId)).ok);
