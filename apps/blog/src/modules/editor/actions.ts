'use server';

import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { type Actor, can, getActor } from '@/shared/auth/actor';
import { formats, limits } from './constants';
import { createDraft, failure, moveStatus, saveDraft } from './drafts';
import type { PreviewResult, SaveResult, StepResult } from './dto';
import { previewCard, publish, unpublish } from './publish';

// The blog has one locale. A server action has no route, so next-intl cannot read it from the URL: the text the actions need comes from this one
const locale = routing.defaultLocale;

// Thin: every action reads the session itself, validates what it was sent, and leaves the rules to drafts.ts and publish.ts. Nothing is trusted from
// the browser but the post's id and the version it last saw; the role comes from the database through getActor()
const step = z.object({ id: z.uuid(), version: z.string().max(40) });
const taxonomy = z.object({
  authorIds: z.array(z.uuid()).max(limits.authors),
  termIds: z.array(z.uuid()).max(limits.terms),
  primaryTopicId: z.uuid().nullable(),
});
const saveInput = step.extend({
  title: z.string().max(limits.title * 2).transform((value) => value.replace(/\s+/g, ' ').trim().slice(0, limits.title)),
  summary: z.string().max(limits.summary * 2).transform((value) => value.replace(/\s+/g, ' ').trim().slice(0, limits.summary)),
  format: z.enum(formats),
  body: z.unknown(),
  taxonomy,
});
const publishInput = step.extend({ peopleConfirmed: z.boolean() });

const withActor = async <T extends { status: string }>(work: (actor: Actor) => Promise<T>) => {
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
const cardText = async () => {
  const [t, common] = await Promise.all([getTranslations({ locale, namespace: 'Editor' }), getTranslations({ locale, namespace: 'Common' })]);
  const list = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' });

  return { brand: common('brand'), byline: (names: string[]) => (names.length > 0 ? t('card.by', { names: list.format(names) }) : '') };
};

export type NewPostState = { error: 'title' | 'signIn' | 'forbidden' | 'unavailable' | null };

// Starts a draft from a title and opens it. Used with useActionState from /escritorio/nuevo
export const createPost = async (_previous: NewPostState, formData: FormData): Promise<NewPostState> => {
  const actor = await getActor();
  if (!actor) return { error: 'signIn' };
  if (!can(actor, 'post:create')) return { error: 'forbidden' };
  const title = z.string().trim().min(1).max(limits.title).safeParse(formData.get('title'));
  if (!title.success) return { error: 'title' };
  const id = await createDraft(actor, title.data).catch(() => null);
  if (!id) return { error: 'unavailable' };

  return redirect({ href: { pathname: '/blog/desk/[id]', params: { id } }, locale });
};

export const savePost = async (input: unknown): Promise<SaveResult> => {
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor((actor) => saveDraft(actor, parsed.data));
};

export const submitPost = async (input: unknown): Promise<StepResult> => {
  const parsed = step.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor((actor) => moveStatus(actor, parsed.data, 'in_review'));
};

export const withdrawPost = async (input: unknown): Promise<StepResult> => {
  const parsed = step.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor((actor) => moveStatus(actor, parsed.data, 'draft'));
};

// TODO(integration): the illustrations module's checkIllustrationReview(postId) (src/modules/illustrations/server.ts on feat/blog-illustrations) has to
// run before this publishes. Modules do not import each other, so the route's action wrapper calls it and then this one, once both are on feat/blog
export const publishPost = async (input: unknown): Promise<StepResult> => {
  const parsed = publishInput.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const text = await cardText();

  return withActor((actor) => publish(actor, parsed.data, text));
};

export const unpublishPost = async (input: unknown): Promise<StepResult> => {
  const parsed = step.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor((actor) => unpublish(actor, parsed.data));
};

export const previewOgCard = async (input: unknown): Promise<PreviewResult> => {
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return failure('invalid');
  const text = await cardText();

  return withActor((actor) => previewCard(actor, parsed.data.id, text));
};
