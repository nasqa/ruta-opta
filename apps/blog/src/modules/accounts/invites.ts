import 'server-only';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { type Actor, type Role, can, roles } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import type { Transaction } from '@/shared/db/client';
import { auditEvents, invites, users } from '@/shared/db/schema';
import type { InviteStatus, InviteSummary } from './dto';
import { type Signed, signAs } from './bylines';
import type { BylineInput, InviteInput } from './invite-input';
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

export type CreatedInvite = { ok: true; id: string; token: string } | { ok: false; error: 'alreadyInvited' | 'role' };

// The actor with the role they have now, held for the transaction: a role taken away at this very moment (changeRole locks the same row) either comes first and
// refuses the link, or comes after and cancels it. People are locked before invitations everywhere
const currentActor = async (tx: Transaction, actor: Actor): Promise<Actor | null> => {
  const [user] = await tx.select({ role: users.role }).from(users).where(eq(users.id, actor.userId)).for('update').limit(1);

  return user ? { ...actor, role: user.role } : null;
};

// The row, its hash and the audit event in one transaction. The audit event holds ids and the role, never the address
export const createInviteRecord = async (actor: Actor, input: InviteInput): Promise<CreatedInvite> => {
  const token = newInviteToken();
  try {
    return await db().transaction(async (tx) => {
      if (!can(await currentActor(tx, actor), 'invite:create', { role: input.role })) return { ok: false, error: 'role' } as const;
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
    // An expired one too: it still holds the address's slot, and it is still on the list
    const [invite] = await tx.select({ role: invites.role }).from(invites).where(and(eq(invites.id, id), isNull(invites.acceptedAt), isNull(invites.revokedAt))).for('update').limit(1);
    if (!invite) return 'missing';
    if (!can(actor, 'invite:revoke', { role: invite.role })) return 'forbidden';
    await tx.update(invites).set({ revokedAt: sql`now()` }).where(eq(invites.id, id));
    await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: 'invite.revoked', entityType: 'invite', entityId: id, data: { role: invite.role } });

    return 'revoked';
  });

// "Copy link" for an invitation nobody has accepted, expired ones included. Only the hash of its token is kept, so the link cannot be shown again: this makes a new one, for
// another week, and the old one stops working. Whoever copied the link last is who answers for it (revokeInvitesBeyond)
export const renewInviteRecord = async (actor: Actor, id: string): Promise<{ token: string } | null> =>
  db().transaction(async (tx) => {
    const current = await currentActor(tx, actor);
    const [invite] = await tx.select({ role: invites.role }).from(invites).where(and(eq(invites.id, id), isNull(invites.acceptedAt), isNull(invites.revokedAt))).for('update').limit(1);
    if (!invite || !can(current, 'invite:create', { role: invite.role })) return null;
    const token = newInviteToken();
    await tx.update(invites).set({ tokenHash: hashInviteToken(token), invitedById: actor.userId, expiresAt: sql`now() + ${lifetime}` }).where(eq(invites.id, id));
    await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: 'invite.renewed', entityType: 'invite', entityId: id, data: { role: invite.role } });

    return { token };
  });

// A link works for whoever holds it, so a person who loses a role, or their account, may not keep one that would give it back: the open
// invitations they sent that their new role could not send, and the ones sent to their address for a higher role, are cancelled in the same transaction
export const revokeInvitesBeyond = async (tx: Transaction, { id: userId, email }: { id: string; email: string }, role: Role) => {
  const beyond = roles.filter((invited) => !can({ userId, role, authorId: null }, 'invite:create', { role: invited }));
  await tx.update(invites).set({ revokedAt: sql`now()` }).where(and(or(and(eq(invites.invitedById, userId), inArray(invites.role, beyond)), and(eq(invites.email, email.toLowerCase()), inArray(invites.role, roles.slice(roles.indexOf(role) + 1)))), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
};

export type Accepted = { ok: true; handle: string } | { ok: false; error: 'unavailable' } | { ok: false; error: 'handleTaken'; handle: string };

// Whoever holds the link accepts, with whatever account they signed in with: the address on the invitation says who it was meant for, not who may use
// it. Accepting raises the role (never lowers it) and gives the person their public profile, once. The invitation is locked for the transaction, so two
// taps (or two tabs) accept it once
export const acceptInviteRecord = async (userId: string, byline: BylineInput, token: string): Promise<Accepted> => {
  const attempt = () =>
    db().transaction(async (tx): Promise<Accepted> => {
      const [user] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId)).for('update').limit(1);
      const [invite] = await tx.select().from(invites).where(and(eq(invites.tokenHash, hashInviteToken(token)), stillOpen)).for('update').limit(1);
      if (!invite || !user) return { ok: false, error: 'unavailable' };
      const signed: Signed = await signAs(tx, userId, byline);
      if (!signed.ok) return { ok: false, error: 'handleTaken', handle: signed.handle };

      const role = roles.indexOf(invite.role) > roles.indexOf(user.role) ? invite.role : user.role;
      await tx.update(users).set({ role }).where(eq(users.id, userId));
      await tx.update(invites).set({ acceptedAt: sql`now()`, acceptedUserId: userId }).where(eq(invites.id, invite.id));
      await tx.insert(auditEvents).values({ actorUserId: userId, action: 'invite.accepted', entityType: 'invite', entityId: invite.id, data: { role } });

      return { ok: true, handle: signed.handle };
    });

  return attempt().catch((error: unknown) => {
    if (isUniqueViolation(error)) return attempt();
    throw error;
  });
};

export const findInvite = async (token: string) => {
  const [invite] = await db()
    .select({ role: invites.role, displayName: invites.displayName })
    .from(invites)
    .where(and(eq(invites.tokenHash, hashInviteToken(token)), stillOpen))
    .limit(1);

  return invite;
};

export const selectInviteSummaries = async (actor: Actor): Promise<InviteSummary[]> => {
  const rows = await db()
    .select({ id: invites.id, email: invites.email, role: invites.role, status, expiresAt: invites.expiresAt })
    .from(invites)
    .where(and(isNull(invites.acceptedAt), isNull(invites.revokedAt)))
    .orderBy(desc(invites.createdAt))
    .limit(100);

  return rows.map(({ expiresAt, ...row }) => ({ ...row, expiresAt: expiresAt.toISOString(), canManage: can(actor, 'invite:revoke', { role: row.role }) }));
};
