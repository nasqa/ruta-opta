import type { Role } from '@/shared/auth/policy';

// What the account page and the sign-in page show about the person signed in
export type AccountView = { email: string; role: Role; handle: string | null; displayName: string | null };

export type InviteStatus = 'open' | 'accepted' | 'expired' | 'revoked';

// A row of the team page. The token is never here: only its hash is stored, and the person gets it by mail
export type InviteSummary = {
  id: string;
  email: string;
  role: Role;
  handle: string | null;
  displayName: string | null;
  status: InviteStatus;
  expiresAt: string;
  canRevoke: boolean;
};

// What the invited person sees before accepting. The address is masked: the link alone must not reveal it
export type InvitePreview = { maskedEmail: string; role: Role; handle: string; displayName: string };

// anonymous: not signed in. invited: signed in with the invited address. other: signed in with another address
export type InviteLookup =
  | { status: 'unavailable' }
  | { status: 'open'; invite: InvitePreview; viewer: 'anonymous' | 'invited' | 'other' };
