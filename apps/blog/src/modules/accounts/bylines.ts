import 'server-only';
import { eq, like } from 'drizzle-orm';
import { db } from '@/shared/db/client';
import type { Transaction } from '@/shared/db/client';
import { auditEvents, authors } from '@/shared/db/schema';
import { deriveHandle } from './handle';
import type { BylineInput } from './invite-input';
import { isUniqueViolation } from './unique-violation';

export type Signed = { ok: true; handle: string } | { ok: false; handle: string };

// The author profile of a person who has none, with exactly the @ they saw. When someone else has it, nothing is written and the answer is the next free
// one, for the screen to show before the person confirms: an @ is permanent, so nobody gets one they did not read
export const signAs = async (tx: Transaction, userId: string, { displayName, handle }: BylineInput): Promise<Signed> => {
  const [own] = await tx.select({ handle: authors.handle }).from(authors).where(eq(authors.userId, userId)).limit(1);
  if (own) return { ok: true, handle: own.handle };
  const base = deriveHandle(displayName);
  const taken = new Set((await tx.select({ handle: authors.handle }).from(authors).where(like(authors.handle, `${base.slice(0, 26)}%`))).map((row) => row.handle));
  const next = deriveHandle(displayName, taken);
  if (next !== handle) return { ok: false, handle: next };
  await tx.insert(authors).values({ userId, handle, displayName });
  await tx.insert(auditEvents).values({ actorUserId: userId, action: 'author.created', entityType: 'user', entityId: userId });

  return { ok: true, handle };
};

export const createByline = async (userId: string, input: BylineInput): Promise<Signed> => {
  try {
    return await db().transaction((tx) => signAs(tx, userId, input));
  } catch (error) {
    // Two people taking the same @ at once: the second is shown the next one
    if (isUniqueViolation(error)) return db().transaction((tx) => signAs(tx, userId, input));
    throw error;
  }
};
