'use server';

import { z } from 'zod';
import { redirect } from '@/i18n/navigation';
import { can, getActor } from '@/shared/auth/actor';
import { formats, limits } from './constants';
import { createDraft, failure, moveStatus, saveDraft } from './drafts';
import type { PreviewResult, SaveResult, StepResult } from './dto';
import { previewCard, unpublish } from './publish';
import { cardText, locale, step, withActor } from './steps';

// Thin: every action reads the session itself, validates what it was sent, and leaves the rules to drafts.ts and publish.ts. Publishing is not here:
// it has one more gate than this module knows, so the route composes it (publishPost in server.ts)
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
