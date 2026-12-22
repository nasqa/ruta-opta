import 'server-only';
import { asc, eq, ne } from 'drizzle-orm';
import { type Actor, type Role, can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import { auditEvents, authors, users } from '@/shared/db/schema';
import type { MemberSummary } from './dto';
import { revokeInvitesBeyond } from './invites';

export type RoleChange = 'done' | 'forbidden' | 'missing' | 'lastAdmin';

// Everyone who may write. The address is only for whoever manages the team
export const selectMembers = async (actor: Actor): Promise<MemberSummary[]> => {
  const manages = can(actor, 'member:manage');
  const rows = await db()
    .select({ id: users.id, email: users.email, role: users.role, handle: authors.handle, displayName: authors.displayName })
    .from(users)
    .leftJoin(authors, eq(authors.userId, users.id))
    .where(ne(users.role, 'reader'))
    .orderBy(asc(users.createdAt));

  return rows.map(({ email, ...row }) => ({ ...row, email: manages || !row.displayName ? email : null, self: row.id === actor.userId }));
};

// A new role, or 'reader', which takes the person off the team: their session keeps working and opens nothing (getActor reads the role each time), and
// what they published keeps their byline. The admins are locked first, always in the same order, so two admins who step down at once cannot both succeed
export const changeRole = async (actor: Actor, userId: string, role: Role): Promise<RoleChange> => {
  if (!can(actor, 'member:manage')) return 'forbidden';

  return db().transaction(async (tx) => {
    const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, 'admin')).orderBy(asc(users.id)).for('update');
    if (!admins.some((admin) => admin.id === actor.userId)) return 'forbidden';
    const [member] = await tx.select({ role: users.role, email: users.email }).from(users).where(eq(users.id, userId)).for('update').limit(1);
    if (!member || member.role === 'reader') return 'missing';
    if (member.role === role) return 'done';
    if (member.role === 'admin' && admins.length === 1) return 'lastAdmin';
    await tx.update(users).set({ role }).where(eq(users.id, userId));
    await revokeInvitesBeyond(tx, { id: userId, email: member.email }, role);
    await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: role === 'reader' ? 'member.removed' : 'role.changed', entityType: 'user', entityId: userId, data: { from: member.role, to: role } });

    return 'done';
  });
};
