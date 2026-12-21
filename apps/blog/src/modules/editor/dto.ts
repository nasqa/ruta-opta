import type { JSONContent } from '@tiptap/core';
import type { Format } from './constants';
import type { Missing } from './readiness';
import type { DraftTaxonomy } from './taxonomy';

// Client-safe shapes: what the desk pages, the editor island and the actions exchange. No row and no storage key of a private upload leaves the server
export type PostStatus = 'draft' | 'in_review' | 'published' | 'unpublished';

export type TermOption = { id: string; name: string };
export type AuthorOption = { id: string; handle: string; name: string };
export type TaxonomyOptions = { topics: TermOption[]; territories: TermOption[]; authors: AuthorOption[] };

export type DeskItem = { id: string; title: string; status: PostStatus; updatedAt: string; bylines: string[]; slug: string | null };
// `queue` is null for someone who may not review: the desk shows it to editors and admins only
export type DeskLists = { mine: DeskItem[]; queue: DeskItem[] | null };

// An image the body points at, as the editor needs to show it: the desk's private address of its widest variant, never a public one
export type EditorImage = { src: string; alt: string };
// An image an editor may withdraw: any picture the draft or the live revision of the post shows
export type WithdrawableImage = EditorImage & { mediaId: string; people: boolean };

export type DeskPost = {
  id: string;
  status: PostStatus;
  title: string;
  summary: string;
  format: Format;
  body: JSONContent;
  taxonomy: DraftTaxonomy;
  // The last time the draft changed, as the client last saw it: sent back with every save so a stale tab cannot overwrite a newer one
  version: string;
  slug: string | null;
  // Set once the post has been public: the address stays, even while it is unpublished
  everPublished: boolean;
  images: Record<string, EditorImage>;
  // How many of the body's images show people (authorized): publishing asks the editor to confirm their written authorization exists
  peopleImages: number;
  // The signed-in person's own byline (a contributor's cannot be taken off their post) and whether they sign posts as anyone
  viewer: { authorId: string | null; editorial: boolean };
  // The draft changed after the last publish (an edit, or a withdrawn image): what is live is not what is saved
  unpublishedChanges: boolean;
  // Only for someone who may withdraw an image (editors and admins)
  withdrawable: WithdrawableImage[];
  can: { edit: boolean; submit: boolean; withdraw: boolean; publish: boolean; unpublish: boolean; withdrawImage: boolean };
  missing: Missing[];
};

export type EditorError = 'signIn' | 'forbidden' | 'notFound' | 'invalid' | 'conflict' | 'taxonomy' | 'images' | 'incomplete' | 'people' | 'illustrations' | 'unavailable' | 'state';

export type SaveResult = { status: 'ok'; version: string; missing: Missing[] } | { status: 'error'; error: EditorError };
// warning: the step is done but its cleanup in storage or in the CDN is not (the person is told, and a withdrawn image finishes it)
export type StepResult = { status: 'ok'; version: string; postStatus: PostStatus; slug: string | null; warning?: 'cleanup' } | { status: 'error'; error: EditorError; missing?: Missing[] };
export type WithdrawResult = { status: 'ok'; republish: boolean; warning?: 'cleanup' } | { status: 'error'; error: Extract<EditorError, 'signIn' | 'forbidden' | 'notFound' | 'invalid' | 'unavailable'> };
export type PreviewResult = { status: 'ok'; dataUrl: string } | { status: 'error'; error: EditorError };
