import 'server-only';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '@/shared/db/client';
import { auditEvents, authors, invites, postAuthors, posts, users } from '@/shared/db/schema';
import { revokeInvitesBeyond } from './invites';

// Deleting an account, in one transaction:
// - the user row goes, and with it (ON DELETE CASCADE) the sessions, the linked accounts and the reactions; every other reference to the user
//   (post creator, invite inviter, audit actor, media) is set null by its foreign key;
// - the author profile keeps the byline of what was published (user_id goes null), is scrubbed when nothing public carries it, and is deleted
//   when nothing refers to it at all (its handle is then free for another person);
// - every invitation to this address loses the address, the handle and the name (an open one is revoked, so it leaves the open-invite index), and the open ones
//   this person sent are cancelled;
// - one audit event says that an account was deleted, with the role and nothing that identifies the person.
export const deleteAccountRecord = async (userId: string): Promise<boolean> =>
  db().transaction(async (tx) => {
    const [user] = await tx.select({ email: users.email, role: users.role }).from(users).where(eq(users.id, userId)).for('update').limit(1);
    if (!user) return false;
    const [author] = await tx.select({ id: authors.id }).from(authors).where(eq(authors.userId, userId)).limit(1);

    // The address on an invitation is the address of the account: blank it on every one, whoever sent it and whatever became of it
    await tx
      .update(invites)
      .set({
        email: '',
        handle: null,
        displayName: null,
        revokedAt: sql`case when ${invites.acceptedAt} is null and ${invites.revokedAt} is null then now() else ${invites.revokedAt} end`,
      })
      .where(or(eq(invites.email, user.email), eq(invites.acceptedUserId, userId)));

    await revokeInvitesBeyond(tx, { id: userId, email: user.email }, 'reader');

    if (author) {
      const [onByline] = await tx
        .select({ id: posts.id })
        .from(postAuthors)
        .innerJoin(posts, eq(posts.id, postAuthors.postId))
        .where(and(eq(postAuthors.authorId, author.id), eq(posts.status, 'published'), isNull(posts.deletedAt)))
        .limit(1);
      const [listed] = await tx.select({ postId: postAuthors.postId }).from(postAuthors).where(eq(postAuthors.authorId, author.id)).limit(1);
      // A draft or an unpublished post names its authors in draft_taxonomy; dropping the profile under it would break its next publish
      const [drafted] = await tx.select({ id: posts.id }).from(posts).where(sql`${posts.draftTaxonomy}->'authorIds' @> to_jsonb(${author.id}::text)`).limit(1);
      const referenced = Boolean(listed ?? drafted);

      if (!referenced) await tx.delete(authors).where(eq(authors.id, author.id));
      else if (!onByline) await tx.update(authors).set({ displayName: authors.handle, bio: '', avatarMediaId: null, retiredAt: sql`now()`, userId: null }).where(eq(authors.id, author.id));
      else await tx.update(authors).set({ userId: null }).where(eq(authors.id, author.id));
    }

    await tx.insert(auditEvents).values({ actorUserId: null, action: 'account.deleted', entityType: 'user', data: { role: user.role, hadAuthorProfile: Boolean(author) } });
    await tx.delete(users).where(eq(users.id, userId));

    return true;
  });
