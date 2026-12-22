import 'server-only';
import { ZodError, z } from 'zod';
import { storage } from '@/shared/adapters/storage';
import { getActor } from '@/shared/auth/actor';
import type { Actor } from '@/shared/auth/policy';
import { can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import { env } from '@/shared/env';
import { paths } from '@/shared/paths';
import { routing } from '@/i18n/routing';
import { createStandInArtDirector } from './art-director-stand-in';
import type { PanelError, PanelNotice, PanelState } from './panel-state';
import { createElevenLabsProvider } from './provider-elevenlabs';
import { createStandInProvider } from './provider-stand-in';
import { activeStyle } from './style-preset';
import { IllustrationError } from './types';
import type { IllustrationErrorCode, IllustrationProvider, ReviewCheck } from './types';
import { checkReview, createIllustrations } from './use-cases';

export type { Illustrations } from './use-cases';
export type { IllustrationCandidate, IllustrationUsage, ReviewCheck } from './types';

// With ILLUSTRATION_ADAPTER=off the feature does not exist: the UI hides it and every use case refuses
export const illustrationsEnabled = () => env().ILLUSTRATION_ADAPTER !== 'off';

const provider = (): IllustrationProvider => {
  const { ILLUSTRATION_ADAPTER, ELEVENLABS_API_KEY } = env();
  if (ILLUSTRATION_ADAPTER !== 'elevenlabs') return createStandInProvider();
  if (!ELEVENLABS_API_KEY) throw new Error('ILLUSTRATION_ADAPTER=elevenlabs needs ELEVENLABS_API_KEY');
  return createElevenLabsProvider({ apiKey: ELEVENLABS_API_KEY });
};

// The use cases, wired to the database, the adapters the environment selects and the app's storage. Called per request: nothing is built at
// import time
export const illustrations = () =>
  createIllustrations({
    db: db(),
    provider: provider(),
    placeholder: createStandInProvider(),
    artDirector: createStandInArtDirector(activeStyle.preset),
    storage: storage(),
    style: { preset: activeStyle.preset, checksum: activeStyle.checksum },
    caps: { author: env().ILLUSTRATION_AUTHOR_MONTHLY_CAP, global: env().ILLUSTRATION_MONTHLY_CAP },
    enabled: illustrationsEnabled(),
  });

// For the editor's publish flow: ok is false while a chosen illustration, or the post's cover, has not been reviewed by an editor
export const checkIllustrationReview = (postId: string, cover?: string | null): Promise<ReviewCheck> => checkReview(db(), postId, cover);

// What a failure looks like to the person: a code the panel has copy for, never the error's own message
export const panelError = (error: unknown): PanelError => {
  if (error instanceof ZodError) return 'invalid';
  if (!(error instanceof IllustrationError)) {
    console.error(`illustrations: ${error instanceof Error ? error.name : 'unknown error'}`);
    return 'generic';
  }
  if (error.code === 'cap-reached') return error.detail === 'global' ? 'capGlobal' : 'capAuthor';
  const named: Record<Exclude<IllustrationErrorCode, 'cap-reached'>, PanelError> = {
    disabled: 'disabled',
    forbidden: 'forbidden',
    'not-found': 'notFound',
    'rate-limited': 'rateLimited',
    'bad-concepts': 'badConcepts',
    'not-choosable': 'notChoosable',
    'alt-required': 'altRequired',
    changed: 'changed',
    'not-synced': 'notSynced',
  };
  return named[error.code];
};

// The panel's state for a post: its candidates (with where each preview is served), this person's month so far, and whether they may review.
// outcome carries what an action just did or failed to do. A failure to read at all is thrown for the caller to turn into a state
export const panelFor = async (actor: Actor, postId: string, outcome: { error?: PanelError; notice?: PanelNotice } = {}): Promise<PanelState> => {
  const service = illustrations();
  const [candidates, usage] = await Promise.all([service.candidates(actor, postId), service.usage(actor)]);

  return {
    postId,
    candidates: candidates.map((candidate) => ({
      id: candidate.id,
      batch: candidate.batch,
      position: candidate.position,
      purpose: candidate.purpose,
      status: candidate.status,
      concept: candidate.concept,
      chosen: candidate.chosen,
      reviewed: candidate.reviewed,
      alt: candidate.alt,
      error: candidate.error,
      previewUrl: candidate.hasImage ? paths.illustrationPreview(routing.defaultLocale, postId, candidate.id) : null,
    })),
    usage,
    canReview: can(actor, 'post:publish'),
    error: outcome.error ?? null,
    notice: outcome.notice ?? null,
  };
};

// For a route to mount the panel: null when the feature is off, nobody is signed in, or this person may not work on the post (the route then
// shows nothing, or its own 404)
export const loadIllustrationsPanel = async (postId: string): Promise<PanelState | null> => {
  if (!illustrationsEnabled() || !z.uuid().safeParse(postId).success) return null;
  const actor = await getActor();
  if (!actor) return null;
  try {
    return await panelFor(actor, postId);
  } catch (error) {
    if (error instanceof IllustrationError) return null;
    throw error;
  }
};

const previewIds = z.object({ postId: z.uuid(), generationId: z.uuid() });
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

// The private preview of a candidate, for the route handler: the same actor check as the panel, never cached, and the same 404 for an image that
// is not this person's to see and one that does not exist. file is "<generation id>.webp"
export const illustrationPreview = async (postId: string, file: string): Promise<Response> => {
  const ids = previewIds.safeParse({ postId, generationId: file.replace(/\.webp$/, '') });
  if (!ids.success) return new Response(null, { status: 404, headers });
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401, headers });
  try {
    const { bytes, mime } = await illustrations().readCandidateImage(actor, ids.data);

    return new Response(Buffer.from(bytes), { headers: { ...headers, 'Content-Type': mime, 'Content-Security-Policy': "default-src 'none'; sandbox" } });
  } catch (error) {
    if (error instanceof IllustrationError) return new Response(null, { status: 404, headers });
    throw error;
  }
};
