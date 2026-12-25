import 'server-only';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { cache } from 'react';
import { mailIsOff } from '@/shared/adapters/mail';
import { getActor } from '@/shared/auth/actor';
import { type Role, can, roles } from '@/shared/auth/policy';
import { auth } from '@/shared/auth/server';
import { db } from '@/shared/db/client';
import { authors } from '@/shared/db/schema';
import { env } from '@/shared/env';
import type { AccountView, InviteLookup, InviteSummary, MemberSummary } from './dto';
import { findInvite, selectInviteSummaries } from './invites';
import { isInviteToken } from './invite-token';
import { selectMembers } from './team';
import { type SignInOptions, signInOptionsFrom } from './sign-in-options';

export { getViewer } from './viewer';

// The browser asks for these at request time: the Turnstile site key is public, and the stand-in's token is only ever served to dev and e2e
export const getSignInOptions = (): SignInOptions => signInOptionsFrom(env());

const narrow = (value: unknown): Role => roles.find((role) => role === value) ?? 'reader';

// The person behind this request, or null. Reads the session cookie: render it only inside <Suspense>, never in a 'use cache' scope
export const getMyAccount = cache(async (): Promise<AccountView | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const [author] = await db().select({ handle: authors.handle, displayName: authors.displayName }).from(authors).where(eq(authors.userId, session.user.id)).limit(1);

  return { email: session.user.email, role: narrow(session.user.role), handle: author?.handle ?? null, displayName: author?.displayName ?? null, name: session.user.name };
});

// How an invitation reaches the person: by mail, or (MAIL_ADAPTER=off) as a link the inviter copies once and passes on by hand
export const inviteDelivery = (): 'mail' | 'link' => (mailIsOff() ? 'link' : 'mail');

// The team page: who is on the team and which invitations nobody has accepted; null for anyone who may not see it, so the route answers 404
export const getTeam = async (): Promise<{ members: MemberSummary[]; invites: InviteSummary[] } | null> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'team:view')) return null;
  const [members, invites] = await Promise.all([selectMembers(actor), selectInviteSummaries(actor)]);

  return { members, invites };
};

// What the invitation page shows. An unknown, used, revoked or expired token all read the same: "unavailable"
export const getInviteForToken = async (token: string): Promise<InviteLookup> => {
  if (!isInviteToken(token)) return { status: 'unavailable' };
  const [invite, account] = await Promise.all([findInvite(token), getMyAccount()]);
  if (!invite) return { status: 'unavailable' };

  return {
    status: 'open',
    role: invite.role,
    // An invitation from before the redesign brings the name the inviter chose
    account: account && { email: account.email, handle: account.handle, suggestedName: account.displayName ?? (account.name || invite.displayName || '') },
  };
};
