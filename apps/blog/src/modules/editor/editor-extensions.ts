import type { Extensions } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { imageExtension, richTextExtensions } from '@/shared/rich-text/extensions';
import { PhotoNode } from './photo-node';

// The reader's own extension list plus what only an editing screen needs, and none of it changes the schema: Placeholder adds no node, mark or attribute, and
// the picture is the same node drawn with its description and caption beside it
export const editorExtensions = (placeholder: string): Extensions => [
  ...richTextExtensions.filter((extension) => extension !== imageExtension),
  imageExtension.extend({ addNodeView: () => ReactNodeViewRenderer(PhotoNode) }).configure({ inline: false, allowBase64: false }),
  Placeholder.configure({ placeholder }),
];
