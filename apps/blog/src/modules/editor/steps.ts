import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { routing } from '@/i18n/routing';
import { type Actor, can, getActor } from '@/shared/auth/actor';
import { failure } from './drafts';

// What actions.ts and the server-only publish share. The blog has one locale: a server action has no route, so next-intl cannot read it from the URL
export const locale = routing.defaultLocale;

// Nothing is trusted from the browser but the post's id and the version it last saw; the role comes from the database through getActor()
export const step = z.object({ id: z.uuid(), version: z.string().max(40) });
export const publishInput = step.extend({ peopleConfirmed: z.boolean() });

export const withActor = async <T extends { status: string }>(work: (actor: Actor) => Promise<T>) => {
  const actor = await getActor();
  if (!actor) return failure('signIn');
  if (!can(actor, 'post:create')) return failure('forbidden');
  try {
    return await work(actor);
  } catch (error) {
    console.error(`editor: an action failed (${error instanceof Error ? error.name : 'unknown'})`);
    return failure('unavailable');
  }
};

// The text the share card draws comes from the messages like any other: the brand, and "Por Ana y Jorge"
export const cardText = async () => {
  const [t, common] = await Promise.all([getTranslations({ locale, namespace: 'Editor' }), getTranslations({ locale, namespace: 'Common' })]);
  const list = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' });

  return { brand: common('brand'), byline: (names: string[]) => (names.length > 0 ? t('card.by', { names: list.format(names) }) : '') };
};
