export type InviteError = 'invalid' | 'forbidden' | 'role' | 'handleTaken' | 'alreadyInvited' | 'mail' | 'generic';

// The create-invite form's result. The address comes back so the confirmation can name it
export type InviteFormState = { status: 'idle' } | { status: 'sent'; email: string } | { status: 'error'; error: InviteError };
export const initialInviteState: InviteFormState = { status: 'idle' };

export type AcceptError = 'unavailable' | 'signIn' | 'wrongAccount' | 'handleTaken' | 'generic';
export type AcceptState = { status: 'idle' } | { status: 'accepted'; handle: string } | { status: 'error'; error: AcceptError };
export const initialAcceptState: AcceptState = { status: 'idle' };

export type DeleteAccountResult = { status: 'deleted' } | { status: 'error' };
