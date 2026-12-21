'use server';

import { revalidateTag } from 'next/cache';
import { z } from 'zod';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { tags } from '@/shared/cache-tags';
import type { PanelError, PanelNotice, PanelState } from './panel-state';
import { illustrations, panelError, panelFor } from './server';
import { purposes } from './types';

// One action for the whole panel: the form says what it wants (intent) and the answer is always the panel's next state. The post, the
// generation and the text come from a form the client controls, so everything is parsed here, and the use cases decide what this person may do
const altText = z.string().trim().max(300);
const input = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('request'), postId: z.uuid(), purpose: z.enum(purposes) }),
  z.object({ intent: z.literal('choose'), postId: z.uuid(), generationId: z.uuid(), alt: altText.optional() }),
  // A review carries the text the editor approves and the text the card showed them, so a change in between is caught under the lock
  z.object({ intent: z.literal('review'), postId: z.uuid(), generationId: z.uuid(), alt: altText, shownAlt: altText }),
]);

export const illustrationsAction = async (state: PanelState, formData: FormData): Promise<PanelState> => {
  const failed = (error: PanelError): PanelState => ({ ...state, error, notice: null });
  const actor = await getActor();
  if (!actor) return failed('signIn');
  const parsed = input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return failed('invalid');
  const { data } = parsed;

  try {
    const service = illustrations();
    const notice: PanelNotice = data.intent === 'request' ? 'requested' : data.intent === 'choose' ? 'chosen' : 'reviewed';
    if (data.intent === 'request') await service.request(actor, { postId: data.postId, purpose: data.purpose });
    if (data.intent === 'choose') await service.choose(actor, { postId: data.postId, generationId: data.generationId, alt: data.alt });
    if (data.intent === 'review') await service.review(actor, { postId: data.postId, generationId: data.generationId, alt: data.alt, shownAlt: data.shownAlt });
    // An approval is the only thing that changes what a published page shows of an illustration (its description), and the reader caches that page under the post's tag
    if (data.intent === 'review' || (data.intent === 'choose' && can(actor, 'post:publish'))) revalidateTag(tags.post(data.postId), 'max');

    return await panelFor(actor, data.postId, { notice });
  } catch (error) {
    const code = panelError(error);

    // The panel is read again so the month's count and any candidate that did change are right; if even that fails, the old state stays
    return panelFor(actor, data.postId, { error: code }).catch(() => failed(code));
  }
};
