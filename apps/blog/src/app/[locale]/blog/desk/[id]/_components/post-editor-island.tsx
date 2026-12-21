'use client';

import { type ComponentProps } from 'react';
import { PostEditor } from '@/modules/editor';
import { ImageDialog } from '@/modules/media';

type Props = Omit<ComponentProps<typeof PostEditor>, 'imageDialog'>;

// The editor and the image dialog are different modules and do not know each other: this island is where they meet
export const PostEditorIsland = (props: Props) => <PostEditor {...props} imageDialog={(dialog) => <ImageDialog {...dialog} />} />;
