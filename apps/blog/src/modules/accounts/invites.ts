import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { type Actor, can, roles } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import { auditEvents, authors, invites, users } from '@/shared/db/schema';
import type { InviteStatus, InviteSummary } from './dto';
import type { InviteInput } from './invite-input';
import { hashInviteToken, newInviteToken } from './invite-token';
import { isUniqueViolation } from './unique-violation';

// An invitation lasts a week. Compared in SQL so the clock is the database's alone (no JS clock in a server component's render)
const lifetime = sql`interval '7 days'`;
const stillOpen = and(isNull(invites.acceptedAt), isNull(invites.revokedAt), sql`${invites.expiresAt} > now()`);

const status = sql<InviteStatus>`case
  when ${invites.acceptedAt} is not null then 'accepted'
  when ${invites.revokedAt} is not null then 'revoked'
  when ${invites.expiresAt} <= now() then 'expired'
  else 'open' end`;

export type CreatedInvite = { ok: true; id: string; token: string } | { ok: false; error: 'handleTaken' | 'alreadyInvited' };

// The row, its hash and the audit event in one transaction. The audit event holds ids and the role, never the address
export const createInviteRecord = async (actor: Actor, input: InviteInput): Promise<CreatedInvite> => {
  const token = newInviteToken();
  try {
    return await db().transaction(async (tx) => {
      const [author] = await tx.select({ id: authors.id }).from(authors).where(eq(authors.handle, input.handle)).limit(1);
      const [reserved] = await tx.select({ id: invites.id }).from(invites).where(and(eq(invites.handle, input.handle), stillOpen)).limit(1);
      if (author || reserved) return { ok: false, error: 'handleTaken' } as const;

      // An expired invitation that was never revoked still holds the address's slot in the open-invite index: close it before a new one
      await tx
        .update(invites)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(invites.email, input.email), isNull(invites.acceptedAt), isNull(invites.revokedAt), sql`${invites.expiresAt} <= now()`));
      const [pending] = await tx.select({ id: invites.id }).from(invites).where(and(eq(invites.email, input.email), stillOpen)).limit(1);
      if (pending) return { ok: false, error: 'alreadyInvited' } as const;

      const [created] = await tx
        .insert(invites)
        .values({
          email: input.email,
          role: input.role,
          handle: input.handle,
          displayName: input.displayName,
          tokenHash: hashInviteToken(token),
          invitedById: actor.userId,
          expiresAt: sql`now() + ${lifetime}`,
        })
        .returning({ id: invites.id });
      if (!created) throw new Error('invites: the insert returned no row');
      await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: 'invite.created', entityType: 'invite', entityId: created.id, data: { role: input.role } });

      return { ok: true, id: created.id, token } as const;
    });
  } catch (error) {
    // Two requests for the same address at once: the second meets the unique index
    if (isUniqueViolation(error)) return { ok: false, error: 'alreadyInvited' };
    throw error;
  }
};

// The mail did not go out: nobody holds the link, so the row goes too
export const deleteInviteRecord = async (id: string) => {
  await db().delete(invites).where(eq(invites.id, id));
};

export const revokeInviteRecord = async (actor: Actor, id: string): Promise<'revoked' | 'forbidden' | 'missing'> =>
  db().transaction(async (tx) => {
    const [invite] = await tx.select({ role: invites.role }).from(invites).where(and(eq(invites.id, id), stillOpen)).for('update').limit(1);
    if (!invite) return 'missing';
    if (!can(actor, 'invite:revoke', { role: invite.role })) return 'forbidden';
    await tx.update(invites).set({ revokedAt: sql`now()` }).where(eq(invites.id, id));
    await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: 'invite.revoked', entityType: 'invite', entityId: id, data: { role: invite.role } });

    return 'revoked';
  });

export type Accepted = { ok: true; handle: string } | { ok: false; error: 'unavailable' | 'wrongAccount' | 'handleTaken' };

// Accepting raises the role (never lowers it) and gives the person their public profile, once. The handle is the one the inviter chose and
// never changes. The invitation is locked for the transaction, so two taps (or two tabs) accept it once
export const acceptInviteRecord = async (userId: string, email: string, token: string): Promise<Accepted> => {
  try {
    return await db().transaction(async (tx) => {
      const [invite] = await tx.select().from(invites).where(and(eq(invites.tokenHash, hashInviteToken(token)), stillOpen)).for('update').limit(1);
      if (!invite) return { ok: false, error: 'unavailable' } as const;
      if (invite.email !== email.toLowerCase()) return { ok: false, error: 'wrongAccount' } as const;

      const [user] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId)).for('update').limit(1);
      if (!user) return { ok: false, error: 'unavailable' } as const;
      const [profile] = await tx.select({ handle: authors.handle }).from(authors).where(eq(authors.userId, userId)).limit(1);

      let handle = profile?.handle;
      if (!handle) {
        if (!invite.handle || !invite.displayName) return { ok: false, error: 'unavailable' } as const;
        const [taken] = await tx.select({ id: authors.id }).from(authors).where(eq(authors.handle, invite.handle)).limit(1);
        if (taken) return { ok: false, error: 'handleTaken' } as const;
        await tx.insert(authors).values({ userId, handle: invite.handle, displayName: invite.displayName });
        handle = invite.handle;
      }

      const role = roles.indexOf(invite.role) > roles.indexOf(user.role) ? invite.role : user.role;
      await tx.update(users).set({ role }).where(eq(users.id, userId));
      await tx.update(invites).set({ acceptedAt: sql`now()`, acceptedUserId: userId }).where(eq(invites.id, invite.id));
      await tx.insert(auditEvents).values({ actorUserId: userId, action: 'invite.accepted', entityType: 'invite', entityId: invite.id, data: { role } });

      return { ok: true, handle } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: 'handleTaken' };
    throw error;
  }
};

export const findInvite = async (token: string) => {
  const [invite] = await db()
    .select({ email: invites.email, role: invites.role, handle: invites.handle, displayName: invites.displayName })
    .from(invites)
    .where(and(eq(invites.tokenHash, hashInviteToken(token)), stillOpen))
    .limit(1);

  return invite;
};

export const selectInviteSummaries = async (actor: Actor): Promise<InviteSummary[]> => {
  const rows = await db()
    .select({ id: invites.id, email: invites.email, role: invites.role, handle: invites.handle, displayName: invites.displayName, status, expiresAt: invites.expiresAt })
    .from(invites)
    .orderBy(desc(invites.createdAt))
    .limit(100);

  return rows.map(({ expiresAt, ...row }) => ({ ...row, expiresAt: expiresAt.toISOString(), canRevoke: row.status === 'open' && can(actor, 'invite:revoke', { role: row.role }) }));
};
