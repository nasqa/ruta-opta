import type { JSONContent } from '@tiptap/core';
import { textOf } from './body-images';
import type { DraftTaxonomy } from './taxonomy';

export type Missing = 'title' | 'summary' | 'body' | 'topic' | 'authors';

const minimum = { title: 5, summary: 20, body: 80 };

// What a post needs before it goes to review or live. Territory stays optional: some pieces belong to no place. The same list answers the
// editor's checklist and guards submit and publish on the server
export const missingFor = (post: { title: string; summary: string; body: JSONContent; taxonomy: DraftTaxonomy }): Missing[] =>
  [
    post.title.trim().length < minimum.title && 'title',
    post.summary.trim().length < minimum.summary && 'summary',
    textOf(post.body).trim().length < minimum.body && 'body',
    !post.taxonomy.primaryTopicId && 'topic',
    post.taxonomy.authorIds.length === 0 && 'authors',
  ].filter((item): item is Missing => item !== false);
