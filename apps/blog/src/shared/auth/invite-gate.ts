import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { invites } from '../db/schema';

// A valid invitation is permission to make an account, whatever address the person signs in with. The proof is the token of the link: 32 random
// bytes, of which the database holds only the hash (modules/accounts/invite-token.ts makes both). The sign-in
// request carries it in a header, and what decides when Google returns is the row's id, kept in the server's own state and checked again then
export const inviteHeader = 'x-invite-token';

const open = and(isNull(invites.acceptedAt), isNull(invites.revokedAt), sql`${invites.expiresAt} > now()`);

export const openInviteOf = async (token: string | null | undefined): Promise<string | null> => {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [invite] = await db()
    .select({ id: invites.id })
    .from(invites)
    .where(and(eq(invites.tokenHash, createHash('sha256').update(token).digest('hex')), open))
    .limit(1);

  return invite?.id ?? null;
};

export const inviteIsOpen = async (id: unknown): Promise<boolean> => {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return false;

  return (await db().select({ id: invites.id }).from(invites).where(and(eq(invites.id, id), open)).limit(1)).length > 0;
};
