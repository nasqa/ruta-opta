'use server';

import { movePostToTrash, publishPost, unpublishPost as unpublishPostAction, withdrawPostImage } from '@/modules/editor/server';
import { checkIllustrationReview } from '@/modules/illustrations/server';
import { mediaLifecycle } from '@/modules/media/server';

// What the desk's buttons call. The editor, the illustrations and the media module do not know each other, so the route is where they meet: the
// editor runs its own checks (the role first) and asks what it is handed.
//   publish    the illustrations' gate (a chosen illustration, or the cover, has been reviewed by an editor) and the media module's part (the pictures
//              the post shows get their public copy, and only now)
//   unpublish  the media module's part again: the public copies of the pictures go, and the CDN is told
//   withdraw   an image removed for good: every copy of its bytes, and its reference in every draft
//   trash      out of the desk for 30 days; a published post is unpublished on its way
export const publishReviewedPost = async (input: unknown) => publishPost(input, async (postId, coverMediaId) => (await checkIllustrationReview(postId, coverMediaId)).ok, mediaLifecycle());

export const unpublishPost = async (input: unknown) => unpublishPostAction(input, mediaLifecycle());

export const withdrawImage = async (input: unknown) => withdrawPostImage(input, mediaLifecycle());

export const trashPost = async (input: unknown) => movePostToTrash(input, mediaLifecycle());
