'use server';

import { updateTag } from 'next/cache';
import { z } from 'zod';
import { contentLocale } from '@/i18n/routing';
import { tags } from '@/shared/cache-tags';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';
import { formats, limits } from './constants';
import { failure, moveStatus, returnToWriter, saveDraft } from './drafts';
import type { HistoryResult, LabelResult, NameResult, PreviewResult, SaveResult, StepResult, TrashResult, VersionResult } from './dto';
import { listRevisions, readRevision, restoreRevision } from './history';
import { createLabel, labelName, nameInEnglish } from './labels';
import { previewCard } from './publish';
import { cardText, reviewStep, step, withActor } from './steps';
import { restorePost } from './trash';

// Thin: every action reads the session itself, validates what it was sent, and leaves the rules to drafts.ts and its neighbours. Publishing, unpublishing,
// the trash and withdrawing an image are not here: they need the media module and the illustrations' gate, which this module does not know, so the
// route composes them (server.ts, desk/_components/desk-actions.ts)
const line = (max: number) => z.string().max(max * 2).transform((value) => value.replace(/\s+/g, ' ').trim().slice(0, max));
const saveInput = z.object({
  id: z.uuid(),
  version: z.string().max(40).nullable(),
  title: line(limits.title),
  summary: line(limits.summary),
  format: z.enum(formats),
  body: z.unknown(),
  taxonomy: z.object({ authorIds: z.array(z.uuid()).max(limits.authors * 2), termIds: z.array(z.uuid()).max(limits.terms * 2), primaryTopicId: z.uuid().nullable() }),
  cover: z.object({ mediaId: z.uuid(), alt: line(limits.alt) }).nullable().optional(),
  overOther: z.boolean().optional(),
});

export const savePost = async (input: unknown): Promise<SaveResult> => {
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<SaveResult>((actor) => saveDraft(actor, parsed.data));
};

export const submitPost = async (input: unknown): Promise<StepResult> => {
  const parsed = step.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<StepResult>((actor) => moveStatus(actor, parsed.data, 'in_review'));
};

export const withdrawPost = async (input: unknown): Promise<StepResult> => {
  const parsed = step.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<StepResult>((actor) => moveStatus(actor, parsed.data, 'draft'));
};

const returnInput = reviewStep.extend({ note: z.string().trim().min(1).max(limits.note) });

export const returnPost = async (input: unknown): Promise<StepResult> => {
  const parsed = returnInput.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<StepResult>((actor) => returnToWriter(actor, parsed.data));
};

export const previewOgCard = async (input: unknown): Promise<PreviewResult> => {
  const parsed = z.object({ id: z.uuid(), revisionId: z.uuid().optional() }).safeParse(input);
  if (!parsed.success) return failure('invalid');
  const text = await cardText();

  return withActor<PreviewResult>((actor) => previewCard(actor, parsed.data, text, (slug) => new URL(paths.post(contentLocale, slug), siteUrl()).href));
};

export const addLabel = async (input: unknown): Promise<LabelResult> => {
  const parsed = z.object({ name: labelName }).safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<LabelResult>((actor) => createLabel(actor, parsed.data.name));
};

const nameInput = z.object({ id: z.uuid(), name: z.literal('').or(labelName) });

export const nameLabelInEnglish = async (input: unknown): Promise<NameResult> => {
  const parsed = nameInput.safeParse(input);
  if (!parsed.success) return { status: 'error', error: 'invalid' };
  const { id, name } = parsed.data;
  const result = await withActor<NameResult>((actor) => nameInEnglish(actor, id, name));
  if (result.status === 'ok') [tags.term(id), tags.termPosts(id), tags.slugs].forEach((tag) => updateTag(tag));

  return result;
};

export const listVersions = async (input: unknown): Promise<HistoryResult> => {
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<HistoryResult>((actor) => listRevisions(actor, parsed.data.id));
};

export const readVersion = async (input: unknown): Promise<VersionResult> => {
  const parsed = reviewStep.safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<VersionResult>((actor) => readRevision(actor, parsed.data));
};

export const restoreVersion = async (input: unknown): Promise<StepResult> => {
  const parsed = step.extend({ revisionId: z.uuid() }).safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<StepResult>((actor) => restoreRevision(actor, parsed.data));
};

export const undoTrash = async (input: unknown): Promise<TrashResult> => {
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return failure('invalid');

  return withActor<TrashResult>((actor) => restorePost(actor, parsed.data.id));
};
