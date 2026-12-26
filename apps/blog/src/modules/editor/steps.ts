import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { contentLocale } from '@/i18n/routing';
import { type Actor, can, getActor } from '@/shared/auth/actor';
import { failure } from './drafts';

// What actions.ts and the server-only publish share. Nothing is trusted from the browser but the post's id and the version it last saw; the role comes from the database through getActor()
export const step = z.object({ id: z.uuid(), version: z.string().max(40) });
export const reviewStep = z.object({ id: z.uuid(), revisionId: z.uuid() });
export const publishInput = z.union([step, reviewStep]);

// The SQLSTATE of a query that failed, where Drizzle keeps it: enough to tell a permission from a constraint, and never the query or its values
const sqlState = (error: unknown) => {
  const cause = error instanceof Error ? error.cause : null;

  return typeof cause === 'object' && cause !== null && 'code' in cause && typeof cause.code === 'string' && /^[0-9A-Z]{5}$/.test(cause.code) ? ` ${cause.code}` : '';
};

export const withActor = async <T extends { status: string }>(work: (actor: Actor) => Promise<T>) => {
  const actor = await getActor();
  if (!actor) return failure('signIn');
  if (!can(actor, 'post:create')) return failure('forbidden');
  try {
    return await work(actor);
  } catch (error) {
    console.error(`editor: an action failed (${error instanceof Error ? error.name : 'unknown'}${sqlState(error)})`);
    return failure('unavailable');
  }
};

// The text the share card draws comes from the messages like any other: the brand, and "Por Ana y Jorge". The card is the post's, so it is in the post's language
// and not in the one the person who publishes reads the desk in
export const cardText = async () => {
  const locale = contentLocale;
  const [t, common] = await Promise.all([getTranslations({ locale, namespace: 'Editor' }), getTranslations({ locale, namespace: 'Common' })]);
  const list = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' });

  return { brand: common('brand'), byline: (names: string[]) => (names.length > 0 ? t('card.by', { names: list.format(names) }) : '') };
};
