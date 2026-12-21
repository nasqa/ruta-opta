'use server';

import { refresh, revalidateTag } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { mail, mailIsOff } from '@/shared/adapters/mail';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { auth } from '@/shared/auth/server';
import { tags } from '@/shared/cache-tags';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';
import { routing } from '@/i18n/routing';
import { deleteAccountRecord } from './account-deletion';
import type { AcceptState, DeleteAccountResult, InviteFormState } from './invite-state';
import { buildInviteMail } from './invite-mail';
import { inviteInput } from './invite-input';
import { isInviteToken } from './invite-token';
import { acceptInviteRecord, createInviteRecord, deleteInviteRecord, revokeInviteRecord } from './invites';
import { getMyAccount } from './server';

const locale = routing.defaultLocale;

// An editor or admin invites. The role is checked against what this actor may invite (editors: contributors only), the invitation is stored
// with only its token's hash, and the link goes by mail; if the mail cannot be sent the row is removed, so no link exists that nobody holds.
// With MAIL_ADAPTER=off there is no mail to send: the link goes back to the inviter, once, and is never logged
export const createInvite = async (_state: InviteFormState, formData: FormData): Promise<InviteFormState> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'team:view')) return { status: 'error', error: 'forbidden' };
  const parsed = inviteInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', error: 'invalid' };
  if (!can(actor, 'invite:create', { role: parsed.data.role })) return { status: 'error', error: 'role' };

  const created = await createInviteRecord(actor, parsed.data);
  if (!created.ok) return { status: 'error', error: created.error };

  const link = new URL(paths.invite(locale, created.token), siteUrl()).href;
  if (mailIsOff()) {
    refresh();
    return { status: 'link', email: parsed.data.email, link };
  }
  try {
    await mail().send({ to: parsed.data.email, ...(await buildInviteMail(parsed.data.role, link)) });
  } catch (error) {
    console.error(`invite: the mail was not sent (${error instanceof Error ? error.message : 'unknown'})`);
    await deleteInviteRecord(created.id);
    return { status: 'error', error: 'mail' };
  }
  refresh();

  return { status: 'sent', email: parsed.data.email };
};

const revokeInput = z.object({ id: z.uuid() });

export const revokeInvite = async (formData: FormData): Promise<void> => {
  const actor = await getActor();
  const parsed = revokeInput.safeParse(Object.fromEntries(formData));
  if (!actor || !can(actor, 'team:view') || !parsed.success) return;
  await revokeInviteRecord(actor, parsed.data.id);
  refresh();
};

const acceptInput = z.object({ token: z.string().refine(isInviteToken) });

// The person signs in first (with the invited address), then taps accept: the link alone never changes a role, and a mail scanner that opens it
// changes nothing. The new profile's handle was chosen by the inviter and never changes
export const acceptInvite = async (_state: AcceptState, formData: FormData): Promise<AcceptState> => {
  const parsed = acceptInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', error: 'unavailable' };
  const [actor, account] = await Promise.all([getActor(), getMyAccount()]);
  if (!actor || !account) return { status: 'error', error: 'signIn' };

  const accepted = await acceptInviteRecord(actor.userId, account.email, parsed.data.token);
  if (!accepted.ok) return { status: 'error', error: accepted.error };
  // No refresh(): the page would re-render with an invitation that is no longer open and drop the confirmation
  revalidateTag(tags.slugs, 'max');

  return { status: 'accepted', handle: accepted.handle };
};

// The one way to delete an account (Better Auth's own deleteUser is closed): it also settles the byline, the invitations and the audit trail.
// Signing out comes last, after the rows are gone, and clears the cookie
export const deleteAccount = async (): Promise<DeleteAccountResult> => {
  const actor = await getActor();
  if (!actor) return { status: 'error' };
  try {
    if (!(await deleteAccountRecord(actor.userId))) return { status: 'error' };
  } catch (error) {
    console.error(`account: deletion failed (${error instanceof Error ? error.name : 'unknown'})`);
    return { status: 'error' };
  }
  await auth.api.signOut({ headers: await headers() });

  return { status: 'deleted' };
};
