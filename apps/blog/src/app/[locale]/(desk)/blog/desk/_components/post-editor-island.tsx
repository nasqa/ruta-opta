'use client';

import type { ComponentProps } from 'react';
import { PostEditor } from '@/modules/editor';
import { acceptAttribute, usePhotoUpload } from '@/modules/media';
import { publishReviewedPost, trashPost, unpublishPost, withdrawImage } from './desk-actions';

type Props = Omit<ComponentProps<typeof PostEditor>, 'uploadPhoto' | 'accept' | 'publishAction' | 'unpublishAction' | 'withdrawImageAction' | 'trashAction'>;

// The editor, the photos, the illustrations' review gate and the media module's part in publishing are different modules and do not know each
// other: this island is where they meet
export const PostEditorIsland = (props: Props) => (
  <PostEditor {...props} uploadPhoto={usePhotoUpload(props.post.id)} accept={acceptAttribute} publishAction={publishReviewedPost} unpublishAction={unpublishPost} withdrawImageAction={withdrawImage} trashAction={trashPost} />
);
