import type { Role } from '@/shared/auth/policy';

// What the account page and the sign-in page show about the person signed in
export type AccountView = { email: string; role: Role; handle: string | null; displayName: string | null; name: string };

export type InviteStatus = 'open' | 'accepted' | 'expired' | 'revoked';

// A pending invitation on the team page. The token is never here: only its hash is stored
export type InviteSummary = { id: string; email: string; role: Role; status: InviteStatus; expiresAt: string; canManage: boolean };

// A person on the team. email is null for someone who may not manage it, unless there is no other name to show
export type MemberSummary = { id: string; role: Role; handle: string | null; displayName: string | null; email: string | null; self: boolean };

// What the invitation page needs. account is the one that would accept: the person sees which before confirming, and can change it
export type InviteLookup =
  | { status: 'unavailable' }
  | { status: 'open'; role: Role; account: { email: string; handle: string | null; suggestedName: string } | null };

// Who the header of a reader's page is talking to
export type Viewer = 'none' | 'reader' | 'writer';
