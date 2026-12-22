export type InviteError = 'invalid' | 'forbidden' | 'role' | 'alreadyInvited' | 'mail' | 'generic';

// The create-invite form's result. The address comes back so the confirmation can name it. With mail off the link comes back instead of being
// mailed, to pass on by hand; a pending invitation's "copy link" makes a new one later
export type InviteFormState =
  | { status: 'idle' }
  | { status: 'sent'; email: string }
  | { status: 'link'; email: string; link: string }
  | { status: 'error'; error: InviteError };
export const initialInviteState: InviteFormState = { status: 'idle' };

// Signing, on its own or while accepting an invitation. handleTaken brings the next free @, shown before the person confirms again
export type BylineError = 'invalid' | 'unavailable' | 'signIn' | 'forbidden' | 'generic';
export type BylineState = { status: 'idle' } | { status: 'handleTaken'; handle: string } | { status: 'error'; error: BylineError };
export const initialBylineState: BylineState = { status: 'idle' };

export type TeamResult = { status: 'ok'; link?: string } | { status: 'error'; error: 'forbidden' | 'missing' | 'lastAdmin' | 'generic' };
export type DeleteAccountResult = { status: 'deleted' } | { status: 'error' };
