import type { IllustrationCandidate, IllustrationUsage } from './types';

// What the panel shows and what each action answers with: the same shape, so one useActionState holds the whole screen. Nothing here is a
// storage key, a prompt or a provider message
export type PanelError =
  | 'disabled'
  | 'forbidden'
  | 'notFound'
  | 'rateLimited'
  | 'capAuthor'
  | 'capGlobal'
  | 'badConcepts'
  | 'notChoosable'
  | 'altRequired'
  | 'changed'
  | 'notSynced'
  | 'signIn'
  | 'invalid'
  | 'generic';

export type PanelNotice = 'requested' | 'chosen' | 'reviewed';

// previewUrl is where the actor-checked, private preview of the image is served; null while there is no image
export type PanelCandidate = Pick<IllustrationCandidate, 'id' | 'batch' | 'position' | 'purpose' | 'status' | 'concept' | 'chosen' | 'reviewed' | 'alt' | 'error'> & {
  previewUrl: string | null;
};

export type PanelState = {
  postId: string;
  candidates: PanelCandidate[];
  usage: IllustrationUsage;
  // Whether this person may mark an image reviewed. The action checks it again
  canReview: boolean;
  error: PanelError | null;
  notice: PanelNotice | null;
};
