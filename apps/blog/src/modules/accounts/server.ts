import 'server-only';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { cache } from 'react';
import { standInCaptchaToken } from '@/shared/adapters/captcha-token';
import { getActor } from '@/shared/auth/actor';
import { type Role, can, roles } from '@/shared/auth/policy';
import { auth } from '@/shared/auth/server';
import { db } from '@/shared/db/client';
import { authors } from '@/shared/db/schema';
import { env } from '@/shared/env';
import type { AccountView, InviteLookup, InviteSummary } from './dto';
import { findInvite, selectInviteSummaries } from './invites';
import { isInviteToken, maskEmail } from './invite-token';
import type { SignInOptions } from './sign-in-options';

// The browser asks for these at request time: the Turnstile site key is public, and the stand-in's token is only ever served to dev and e2e
export const getSignInOptions = (): SignInOptions => {
  const { AUTH_GOOGLE_CLIENT_ID, AUTH_GOOGLE_CLIENT_SECRET, CAPTCHA_ADAPTER, NEXT_PUBLIC_TURNSTILE_SITE_KEY } = env();

  return {
    google: Boolean(AUTH_GOOGLE_CLIENT_ID && AUTH_GOOGLE_CLIENT_SECRET),
    captcha: CAPTCHA_ADAPTER === 'turnstile' && NEXT_PUBLIC_TURNSTILE_SITE_KEY ? { kind: 'turnstile', siteKey: NEXT_PUBLIC_TURNSTILE_SITE_KEY } : { kind: 'stand-in', token: standInCaptchaToken },
  };
};

const narrow = (value: unknown): Role => roles.find((role) => role === value) ?? 'reader';

// The person behind this request, or null. Reads the session cookie: render it only inside <Suspense>, never in a 'use cache' scope
export const getMyAccount = cache(async (): Promise<AccountView | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const [author] = await db().select({ handle: authors.handle, displayName: authors.displayName }).from(authors).where(eq(authors.userId, session.user.id)).limit(1);

  return { email: session.user.email, role: narrow(session.user.role), handle: author?.handle ?? null, displayName: author?.displayName ?? null };
});

// The team page's list; null for anyone who may not see it, so the route answers 404 and the page does not exist for them
export const listInvites = async (): Promise<InviteSummary[] | null> => {
  const actor = await getActor();

  return actor && can(actor, 'team:view') ? selectInviteSummaries(actor) : null;
};

// What the invitation page shows. An unknown, used, revoked or expired token all read the same: "unavailable"
export const getInviteForToken = async (token: string): Promise<InviteLookup> => {
  if (!isInviteToken(token)) return { status: 'unavailable' };
  const [invite, account] = await Promise.all([findInvite(token), getMyAccount()]);
  if (!invite?.handle || !invite.displayName) return { status: 'unavailable' };

  return {
    status: 'open',
    invite: { maskedEmail: maskEmail(invite.email), role: invite.role, handle: invite.handle, displayName: invite.displayName },
    viewer: !account ? 'anonymous' : account.email.toLowerCase() === invite.email ? 'invited' : 'other',
  };
};
