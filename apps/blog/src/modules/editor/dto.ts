import type { JSONContent } from '@tiptap/core';
import type { Locale } from 'next-intl';
import type { Format } from './constants';
import type { Missing } from './readiness';
import type { DraftTaxonomy } from './taxonomy';

// Client-safe shapes: what the desk pages, the editor island and the actions exchange. No row and no storage key of a private upload leaves the server
export type PostStatus = 'draft' | 'in_review' | 'published' | 'unpublished';

export type TermOption = { id: string; name: string };
export type AuthorOption = { id: string; handle: string; name: string };
export type TaxonomyOptions = { labels: TermOption[]; territories: TermOption[]; authors: AuthorOption[] };

// `thumbnail` is the cover's smallest variant at the desk's private address; `updatedAt` is the version an action on the post answers for. `words` counts the draft,
// and `changed` says that a published post has something its readers do not see yet. `submittedAt` is the last time it was sent to the editors, `returned` that they gave
// that one back with a note, and `publishedAt` and `republishedAt` the first and the last time it went out. `unpublishedAt` is only of a post that is down. A date that
// should be there and is not was never written down: no other one takes its place
export type DeskItem = {
  id: string;
  title: string;
  status: PostStatus;
  slug: string | null;
  label: string | null;
  bylines: string[];
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  publishedAt: string | null;
  republishedAt: string | null;
  unpublishedAt: string | null;
  words: number;
  changed: boolean;
  returned: boolean;
  thumbnail: string | null;
  canUnpublish: boolean;
  canTrash: boolean;
};
export type TrashItem = { id: string; title: string; deletedAt: string };
// A list has a limit: `beyond` is how many more there are
export type DeskList = { items: DeskItem[]; beyond: { status: PostStatus; count: number }[] };
export type TrashList = { items: TrashItem[]; beyond: number };

// An image as the editor needs to show it: the desk's private address of its widest variant, never a public one, and that file's size, so that its place is known before it
// arrives. One that is still going up has none yet
export type EditorImage = { src: string; alt: string; size?: { width: number; height: number } };
// An image an editor may withdraw: any picture the draft or the live revision of the post shows
export type WithdrawableImage = EditorImage & { mediaId: string };
export type EditorCover = EditorImage & { mediaId: string };

export type DeskPost = {
  id: string;
  status: PostStatus;
  title: string;
  // What the writer typed; empty while the summary is the one derived from the text
  summary: string;
  format: Format;
  body: JSONContent;
  taxonomy: DraftTaxonomy;
  cover: EditorCover | null;
  // The last time the draft changed, as the client last saw it: sent back with every save so a stale tab cannot overwrite a newer one. Null for a post that
  // does not exist yet: its first save creates it
  version: string | null;
  slug: string | null;
  // Set once the post has been public: the address stays, even while it is unpublished
  everPublished: boolean;
  images: Record<string, EditorImage>;
  // The signed-in person's own byline (a contributor's cannot be taken off their post) and whether they sign posts as anyone
  viewer: { authorId: string | null; editorial: boolean };
  // What is live, or what the editors have, is not what is saved
  unpublishedChanges: boolean;
  changedSinceSubmit: boolean;
  // Why an editor returned it, until it is sent again
  note: string | null;
  // Only for someone who may withdraw an image (editors and admins)
  withdrawable: WithdrawableImage[];
  can: { edit: boolean; submit: boolean; publish: boolean; unpublish: boolean; withdrawImage: boolean; trash: boolean };
  missing: Missing[];
};

export type EditorError = 'signIn' | 'forbidden' | 'notFound' | 'invalid' | 'conflict' | 'incomplete' | 'illustrations' | 'unavailable' | 'state' | 'limit' | 'trashed';
type Failed = { status: 'error'; error: EditorError };

// One side of a comparison: a version of the text as plain lines, and who wrote it when
export type VersionText = { title: string; lines: string[]; at: string; by: string | null };
// Someone else changed the post meanwhile. Both texts are on the server: `current` is what is saved, and what was refused is in the history
export type Conflict = { version: string; current: VersionText };

export type SaveResult = { status: 'ok'; version: string; missing: Missing[]; droppedImages: number } | (Failed & { conflict?: Conflict });
// warning: the step is done but its cleanup in storage or in the CDN is not (the person is told, and a withdrawn image finishes it)
export type StepResult = { status: 'ok'; version: string; postStatus: PostStatus; slug: string | null; warning?: 'cleanup' } | (Failed & { missing?: Missing[] });
export type WithdrawResult = { status: 'ok'; republish: boolean; warning?: 'cleanup' } | { status: 'error'; error: Extract<EditorError, 'signIn' | 'forbidden' | 'notFound' | 'invalid' | 'unavailable'> };
export type PreviewResult = { status: 'ok'; dataUrl: string; address: string } | Failed;
export type LabelResult = { status: 'ok'; label: TermOption } | Failed;
// A label by its name in the language of the posts, and by its English one: empty while it has none
export type LabelName = TermOption & { english: string };
export type NameError = Extract<EditorError, 'signIn' | 'forbidden' | 'notFound' | 'invalid' | 'unavailable'> | 'taken';
export type NameResult = { status: 'ok'; name: string } | { status: 'error'; error: NameError };
export type TrashResult = { status: 'ok' } | Failed;

export type RevisionItem = { id: string; kind: 'snapshot' | 'submitted' | 'published' | 'conflict'; at: string; by: string | null };
export type HistoryResult = { status: 'ok'; revisions: RevisionItem[] } | Failed;
export type VersionResult = { status: 'ok'; revision: VersionText; current: VersionText } | Failed;

// A version of a post as a reader would get it, for the preview and for the review
export type PostVersion = {
  id: string;
  revisionId: string | null;
  title: string;
  summary: string;
  format: Format;
  body: JSONContent;
  cover: { mediaId: string; alt: string } | null;
  authors: { id: string; handle: string; displayName: string }[];
  terms: { id: string; kind: 'topic' | 'territory'; locale: Locale; name: string; slug: string; primary: boolean }[];
  publishedAt: string | null;
};
