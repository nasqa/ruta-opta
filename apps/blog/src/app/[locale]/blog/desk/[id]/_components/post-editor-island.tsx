'use client';

import { type ComponentProps } from 'react';
import { PostEditor } from '@/modules/editor';
import { ImageDialog } from '@/modules/media';
import { publishReviewedPost } from './publish-reviewed-post';

type Props = Omit<ComponentProps<typeof PostEditor>, 'imageDialog' | 'publishAction'>;

// The editor, the image dialog and the illustrations' review gate are different modules and do not know each other: this island is where they meet
export const PostEditorIsland = (props: Props) => <PostEditor {...props} imageDialog={(dialog) => <ImageDialog {...dialog} />} publishAction={publishReviewedPost} />;
