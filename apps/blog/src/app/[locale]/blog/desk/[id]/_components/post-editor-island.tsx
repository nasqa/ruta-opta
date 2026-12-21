'use client';

import { type ComponentProps } from 'react';
import { PostEditor } from '@/modules/editor';
import { ImageDialog } from '@/modules/media';
import { publishReviewedPost, unpublishPost, withdrawImage } from './desk-actions';

type Props = Omit<ComponentProps<typeof PostEditor>, 'imageDialog' | 'publishAction' | 'unpublishAction' | 'withdrawImageAction'>;

// The editor, the image dialog, the illustrations' review gate and the media module's part in publishing are different modules and do not know each
// other: this island is where they meet
export const PostEditorIsland = (props: Props) => (
  <PostEditor
    {...props}
    imageDialog={(dialog) => <ImageDialog {...dialog} postId={props.post.id} />}
    publishAction={publishReviewedPost}
    unpublishAction={unpublishPost}
    withdrawImageAction={withdrawImage}
  />
);
