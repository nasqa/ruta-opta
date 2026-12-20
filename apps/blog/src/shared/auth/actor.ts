import 'server-only';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { cache } from 'react';
import { db } from '../db/client';
import { authors } from '../db/schema';
import { type Action, type Actor, type Resource, type Role, can, roles } from './policy';
import { auth } from './server';

// Authorization lives in the data layer and the actions: a query or an action calls getActor() or requireActor(), then can() / assertCan(),
// and never trusts a role a client sent. The session is read from the request's cookie, so call it behind <Suspense>, never inside 'use cache'
export type { Action, Actor, Role };
export { can };

export class AuthError extends Error {
  constructor(readonly code: 'unauthenticated' | 'forbidden') {
    super(code);
  }
}

// One lookup per request. The role comes from the database every time (no cookie cache), so a change of role or a deleted account takes effect
// at once. A value that is not a known role reads as reader: failing down is the safe direction
export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const [author] = await db().select({ id: authors.id }).from(authors).where(eq(authors.userId, session.user.id)).limit(1);
  const role = roles.find((known) => known === session.user.role) ?? 'reader';

  return { userId: session.user.id, role, authorId: author?.id ?? null };
});

// A signed-in actor, optionally one of the given roles ([] or none means any role); otherwise an AuthError the caller turns into a redirect or a result
export const requireActor = async (allowed: readonly Role[] = []): Promise<Actor> => {
  const actor = await getActor();
  if (!actor) throw new AuthError('unauthenticated');
  if (allowed.length > 0 && !allowed.includes(actor.role)) throw new AuthError('forbidden');

  return actor;
};

export const assertCan = <A extends Action>(actor: Actor | null, action: A, ...resource: Resource<A>) => {
  if (!can(actor, action, ...resource)) throw new AuthError(actor ? 'forbidden' : 'unauthenticated');
};
