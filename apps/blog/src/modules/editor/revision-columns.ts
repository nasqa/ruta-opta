import type { JSONContent } from '@tiptap/core';
import type { Format } from './constants';
import type { DraftTaxonomy } from './taxonomy';

type Draft = { title: string; summary: string; body: JSONContent; format: Format; coverMediaId: string | null };

// What a revision keeps of a draft. The cover travels with its alt text: a page reads both from the published revision, never from the media
// record, so a contributor changing a record cannot change what is public. An editor's publish is what takes a new alt (or a new cover) live
export const revisionColumns = (draft: Draft, taxonomy: DraftTaxonomy, coverAlt: string | null) => ({
  title: draft.title,
  summary: draft.summary,
  body: draft.body,
  format: draft.format,
  coverMediaId: draft.coverMediaId,
  coverAlt: draft.coverMediaId ? coverAlt : null,
  taxonomy,
});
