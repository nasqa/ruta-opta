import 'server-only';
import type { StoragePort } from '@/shared/adapters/ports';
import { db } from '@/shared/db/client';
import { env } from '@/shared/env';
import { createStandInArtDirector } from './art-director-stand-in';
import { createElevenLabsProvider } from './provider-elevenlabs';
import { createStandInProvider } from './provider-stand-in';
import { activeStyle } from './style-preset';
import { checkReview, createIllustrations } from './use-cases';
import type { IllustrationProvider, ReviewCheck } from './types';

export type { Illustrations } from './use-cases';
export type { Actor, IllustrationCandidate, IllustrationUsage, ReviewCheck } from './types';

// With ILLUSTRATION_ADAPTER=off the feature does not exist: the UI hides it and every use case refuses
export const illustrationsEnabled = () => env().ILLUSTRATION_ADAPTER !== 'off';

const provider = (): IllustrationProvider => {
  const { ILLUSTRATION_ADAPTER, ELEVENLABS_API_KEY } = env();
  if (ILLUSTRATION_ADAPTER !== 'elevenlabs') return createStandInProvider();
  if (!ELEVENLABS_API_KEY) throw new Error('ILLUSTRATION_ADAPTER=elevenlabs needs ELEVENLABS_API_KEY');
  return createElevenLabsProvider({ apiKey: ELEVENLABS_API_KEY });
};

// TODO(workstream B auth): the actions and the desk UI wait for src/shared/auth/actor.ts on feat/blog: actions.ts ('use server', getActor() and zod
// validation inside, then illustrations(storage).request / choose / review), the panel island under app/[locale]/blog/desk/[id]/illustrations/_components,
// and its e2e on ports 3440 / 5440. The storage comes from the media workstream's StoragePort factory
// The use cases, wired to the database, the adapters the environment selects and the storage the caller provides (the media workstream owns
// the StoragePort adapters). Called per request: nothing is built at import time
export const illustrations = (storage: StoragePort) =>
  createIllustrations({
    db: db(),
    provider: provider(),
    placeholder: createStandInProvider(),
    artDirector: createStandInArtDirector(activeStyle.preset),
    storage,
    style: { preset: activeStyle.preset, checksum: activeStyle.checksum },
    caps: { author: env().ILLUSTRATION_AUTHOR_MONTHLY_CAP, global: env().ILLUSTRATION_MONTHLY_CAP },
    enabled: illustrationsEnabled(),
  });

// For the editor's publish flow: ok is false while a chosen illustration has not been reviewed by an editor
export const checkIllustrationReview = (postId: string): Promise<ReviewCheck> => checkReview(db(), postId);
