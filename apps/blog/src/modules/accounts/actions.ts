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
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { deleteAccountRecord } from './account-deletion';
import { createByline } from './bylines';
import type { BylineState, DeleteAccountResult, InviteFormState, TeamResult } from './invite-state';
import { buildInviteMail } from './invite-mail';
import { bylineInput, inviteInput } from './invite-input';
import { isInviteToken } from './invite-token';
import { acceptInviteRecord, createInviteRecord, deleteInviteRecord, renewInviteRecord, revokeInviteRecord } from './invites';
import { changeRole } from './team';

// A Server Action has no route, so next-intl cannot read the language from the address: the page says its own
const fromPage = z.object({ locale: z.enum(routing.locales) });

// An editor or admin invites. The role is checked against what this actor may invite (editors: contributors only), the invitation is stored
// with only its token's hash, and the link goes by mail; if the mail cannot be sent the row is removed, so no link exists that nobody holds.
// With MAIL_ADAPTER=off there is no mail to send: the link goes back to the inviter, once, and is never logged
export const createInvite = async (_state: InviteFormState, formData: FormData): Promise<InviteFormState> => {
  const actor = await getActor();
  if (!actor || !can(actor, 'team:view')) return { status: 'error', error: 'forbidden' };
  const parsed = inviteInput.extend(fromPage.shape).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', error: 'invalid' };
  if (!can(actor, 'invite:create', { role: parsed.data.role })) return { status: 'error', error: 'role' };

  const created = await createInviteRecord(actor, parsed.data);
  if (!created.ok) return { status: 'error', error: created.error };

  const link = new URL(paths.invite(parsed.data.locale, created.token), siteUrl()).href;
  if (mailIsOff()) {
    refresh();
    return { status: 'link', email: parsed.data.email, link };
  }
  try {
    await mail().send({ to: parsed.data.email, ...(await buildInviteMail(parsed.data.role, link, parsed.data.locale)) });
  } catch (error) {
    console.error(`invite: the mail was not sent (${error instanceof Error ? error.message : 'unknown'})`);
    await deleteInviteRecord(created.id);
    return { status: 'error', error: 'mail' };
  }
  refresh();

  return { status: 'sent', email: parsed.data.email };
};

const idInput = z.object({ id: z.uuid() });

export const revokeInvite = async (input: unknown): Promise<TeamResult> => {
  const actor = await getActor();
  const parsed = idInput.safeParse(input);
  if (!actor || !can(actor, 'team:view') || !parsed.success) return { status: 'error', error: 'forbidden' };
  const outcome = await revokeInviteRecord(actor, parsed.data.id);
  refresh();

  return outcome === 'revoked' ? { status: 'ok' } : { status: 'error', error: outcome };
};

export const renewInvite = async (input: unknown): Promise<TeamResult> => {
  const actor = await getActor();
  const parsed = idInput.extend(fromPage.shape).safeParse(input);
  if (!actor || !can(actor, 'team:view') || !parsed.success) return { status: 'error', error: 'forbidden' };
  const renewed = await renewInviteRecord(actor, parsed.data.id);
  if (!renewed) return { status: 'error', error: 'missing' };
  refresh();

  return { status: 'ok', link: new URL(paths.invite(parsed.data.locale, renewed.token), siteUrl()).href };
};

const memberInput = z.object({ id: z.uuid(), role: z.enum(['contributor', 'editor', 'admin', 'reader']) });

// 'reader' takes the person off the team
export const setMemberRole = async (input: unknown): Promise<TeamResult> => {
  const actor = await getActor();
  const parsed = memberInput.safeParse(input);
  if (!actor || !can(actor, 'member:manage') || !parsed.success) return { status: 'error', error: 'forbidden' };
  const outcome = await changeRole(actor, parsed.data.id, parsed.data.role);
  refresh();

  return outcome === 'done' ? { status: 'ok' } : { status: 'error', error: outcome };
};

const acceptInput = bylineInput.extend(fromPage.shape).extend({ token: z.string().refine(isInviteToken) });

// The person signs in first, sees which account will accept and how it will sign, and confirms: the link alone never changes a role, and a mail
// scanner that opens it changes nothing. It ends on a blank sheet
export const acceptInvite = async (_state: BylineState, formData: FormData): Promise<BylineState> => {
  const parsed = acceptInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', error: 'invalid' };
  const actor = await getActor();
  if (!actor) return { status: 'error', error: 'signIn' };
  const { token, locale, ...byline } = parsed.data;
  const accepted = await acceptInviteRecord(actor.userId, byline, token);
  if (!accepted.ok) return accepted.error === 'handleTaken' ? { status: 'handleTaken', handle: accepted.handle } : { status: 'error', error: accepted.error };
  revalidateTag(tags.slugs, 'max');

  return redirect({ href: '/blog/desk/new', locale });
};

// Someone who may write and has no profile yet (an admin raised by scripts/grant-role.mjs): the one question of the first visit
export const saveByline = async (_state: BylineState, formData: FormData): Promise<BylineState> => {
  const parsed = bylineInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', error: 'invalid' };
  const actor = await getActor();
  if (!actor) return { status: 'error', error: 'signIn' };
  if (!can(actor, 'post:create')) return { status: 'error', error: 'forbidden' };
  const signed = await createByline(actor.userId, parsed.data);
  if (!signed.ok) return { status: 'handleTaken', handle: signed.handle };
  revalidateTag(tags.slugs, 'max');
  refresh();

  return { status: 'idle' };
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
