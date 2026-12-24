import type { JSONContent } from '@tiptap/core';
import { fullBody } from '@/shared/rich-text/validate';
import { withoutLastLines } from './body-images';
import type { Format } from './constants';
import { summaryOf } from './summary';
import type { DraftTaxonomy } from './taxonomy';

export type Draft = { title: string; summary: string; body: JSONContent; format: Format; coverMediaId: string | null };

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

type Kept = Draft & { taxonomy: DraftTaxonomy; coverAlt: string | null };
// jsonb gives every object its keys in one order and jsonb is what both sides come from, so equal content is equal text. The body is compared as the schema reads it: one saved by an older editor may
// lack an attribute that has a default, or end in an empty line
const contentOf = ({ title, body, format, coverMediaId, coverAlt, taxonomy, ...rest }: Kept) => JSON.stringify([title, summaryOf({ ...rest, body }), fullBody(withoutLastLines(body)), format, coverMediaId, coverMediaId ? (coverAlt ?? '') : '', taxonomy.authorIds, [...taxonomy.termIds].sort(), taxonomy.primaryTopicId]);

// Whether a draft says something a revision of it does not. Compared by content, not by date: publishing what an editor reviewed does not touch the draft
export const differs = (draft: Kept, revision: Kept) => contentOf(draft) !== contentOf(revision);
