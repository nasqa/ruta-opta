import type { JSONContent } from '@tiptap/core';
import { imageNodes, textOf } from './body-images';
import type { DraftTaxonomy } from './taxonomy';

export type Missing = 'title' | 'body' | 'authors' | 'alt' | 'coverAlt';

// What a post needs before it goes to review or live: something to read, somebody who signs it, and a description of every picture for whoever cannot see it.
// No minimum length, and labels and territory are always optional. `coverAlt` is null when there is no cover, or when the cover is an illustration, whose own
// review asks for its description. The same list guards submit and publish on the server
export const missingFor = (post: { title: string; body: JSONContent; taxonomy: DraftTaxonomy; coverAlt: string | null }): Missing[] => {
  const images = imageNodes(post.body);

  return [
    !post.title.trim() && 'title',
    !textOf(post.body).trim() && images.length === 0 && 'body',
    images.some((image) => !String(image.attrs?.alt ?? '').trim()) && 'alt',
    post.coverAlt !== null && !post.coverAlt.trim() && 'coverAlt',
    post.taxonomy.authorIds.length === 0 && 'authors',
  ].filter((item): item is Missing => item !== false);
};
