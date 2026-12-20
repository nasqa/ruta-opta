import { randomUUID } from 'node:crypto';
import type { StoragePort } from '@/shared/adapters/ports';
import { newId } from '@/shared/db/ids';
import { lintConcept, lintPrompt, renderPrompt } from './prompt';
import * as repository from './repository';
import type { Db } from './repository';
import type { StylePreset } from './style-preset';
import { publicVariants, reencode } from './image-processing';
import {
  type Actor,
  type ArtDirector,
  type Concept,
  IllustrationError,
  type IllustrationProvider,
  type Purpose,
  ProviderError,
  ProviderUnavailableError,
  conceptCount,
  conceptSchema,
  purposes,
} from './types';

export type IllustrationDeps = {
  db: Db;
  provider: IllustrationProvider;
  // Draws the stand-in picture that stays visible, unchoosable, when the provider defers
  placeholder: IllustrationProvider;
  artDirector: ArtDirector;
  storage: StoragePort;
  style: { preset: StylePreset; checksum: string };
  caps: { author: number; global: number };
  enabled: boolean;
  now?: () => Date;
};

const privateKey = (postId: string, generationId: string, hash: string) => `illustrations/${postId}/${generationId}-${hash.slice(0, 16)}.webp`;
const publicKey = (mediaId: string, width: number) => `media/illustrations/${mediaId}/${width}.webp`;
const immutable = 'public, max-age=31536000, immutable';

export const createIllustrations = ({ db, provider, placeholder, artDirector, storage, style, caps, enabled, now = () => new Date() }: IllustrationDeps) => {
  const ensureEnabled = () => {
    if (!enabled) throw new IllustrationError('disabled');
  };

  // Exactly three, each valid and clean, no two alike in subject, idea or composition: an art director that returns anything else is refused
  // before a slot is taken or a render is paid for
  const checkedConcepts = (concepts: Concept[]) => {
    const valid = concepts.flatMap((concept) => {
      const parsed = conceptSchema.safeParse(concept);
      return parsed.success ? [parsed.data] : [];
    });
    const distinct = (field: keyof Concept) => new Set(valid.map((concept) => concept[field].toLowerCase())).size === conceptCount;
    if (concepts.length !== conceptCount || valid.length !== conceptCount || !(['subject', 'metaphor', 'composition'] as const).every(distinct)) {
      throw new IllustrationError('bad-concepts', `${concepts.length} concepts, need ${conceptCount} distinct ones`);
    }
    const dirty = valid.flatMap((concept) => lintConcept(style.preset, concept));
    if (dirty.length > 0) throw new IllustrationError('bad-concepts', `a concept mentions ${[...new Set(dirty)].join(', ')}`);
    return valid;
  };

  // The one place a processed image is stored: re-encoded, no metadata, under a private key until it is chosen
  const store = async (row: { id: string; prompt: string }, postId: string, userId: string, purpose: Purpose, via: IllustrationProvider, status: 'succeeded' | 'deferred', error: string | null) => {
    const image = await via.render({ prompt: row.prompt, aspectRatio: style.preset.placements[purpose].aspectRatio, style: style.preset });
    const processed = await reencode(image.bytes).catch(() => {
      throw new ProviderError('rejected', 'unusable image');
    });
    const key = privateKey(postId, row.id, processed.hash);
    await storage.put(key, processed.bytes, 'image/webp', 'private, no-store');
    await repository.saveRender(db, { id: row.id, postId, ownerUserId: userId, status, error, model: status === 'succeeded' ? image.model : undefined, originalKey: key, width: processed.width, height: processed.height, hash: processed.hash, costCredits: image.costCredits });
  };

  const renderOne = async (row: { id: string; prompt: string }, postId: string, userId: string, purpose: Purpose) => {
    try {
      await store(row, postId, userId, purpose, provider, 'succeeded', null);
    } catch (error) {
      if (error instanceof ProviderUnavailableError) {
        // Nothing was charged: the row is deferred, and a stand-in picture keeps the flow visible. It can never be chosen
        await store(row, postId, userId, purpose, placeholder, 'deferred', error.reason).catch(() => repository.markDeferred(db, row.id, error.reason));
        return;
      }
      await repository.markFailed(db, row.id, error instanceof ProviderError ? error.reason : 'unknown');
    }
  };

  const publicUrl = (key: string) => storage.publicUrl(key);
  const candidates = async (actor: Actor, postId: string) => {
    await repository.loadPost(db, actor, postId);
    return (await repository.candidateRows(db, postId)).map((row) => repository.toCandidate(row, publicUrl));
  };

  return {
    candidates,

    // Three concepts from the title and the summary, each rendered. "Generate more" is the same call again: the art director is told how many
    // batches came before, so it brings other ideas
    request: async (actor: Actor, input: { postId: string; purpose: Purpose }) => {
      ensureEnabled();
      if (!purposes.includes(input.purpose)) throw new IllustrationError('not-found');
      const brief = await repository.loadPost(db, actor, input.postId);
      if (!(await repository.withinBurst(db, actor.userId, now()))) throw new IllustrationError('rate-limited');
      const round = await repository.countBatches(db, input.postId, input.purpose, conceptCount);
      const concepts = checkedConcepts(await artDirector.propose({ title: brief.title, summary: brief.summary, purpose: input.purpose, round }));
      const styleVersionId = await repository.styleVersionId(db, { key: style.preset.key, version: style.preset.version, checksum: style.checksum });
      const batch = randomUUID();
      const items = concepts.map((concept) => ({ id: newId(), concept, prompt: renderPrompt(style.preset, concept, input.purpose) }));
      for (const item of items) {
        const found = lintPrompt(style.preset, item.prompt);
        if (found.length > 0) throw new IllustrationError('bad-concepts', `the prompt mentions ${found.join(', ')}`);
      }
      const rows = await repository.reserve(db, {
        userId: actor.userId,
        postId: input.postId,
        purpose: input.purpose,
        batch,
        styleVersionId,
        provider: provider.id,
        model: style.preset.model.modelId,
        items,
        caps,
        now: now(),
      });
      const settled = await Promise.allSettled(rows.map((row) => renderOne(row, input.postId, actor.userId, input.purpose)));
      const failure = settled.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
      return (await repository.candidateRowsById(db, rows.map((row) => row.id))).map((row) => repository.toCandidate(row, publicUrl));
    },

    usage: async (actor: Actor) => {
      if (actor.role === 'reader') throw new IllustrationError('forbidden');
      return repository.usage(db, actor.userId, caps, now());
    },

    // The image becomes the post's cover (or a section's): its public sizes are made, the private master is deleted, and any other chosen
    // cover is let go. Only a succeeded render can be chosen: a deferred stand-in picture never can
    choose: async (actor: Actor, input: { generationId: string; alt?: string }) => {
      ensureEnabled();
      const row = await repository.candidateRow(db, input.generationId);
      await repository.loadPost(db, actor, row.postId);
      if (row.status !== 'succeeded' || !row.mediaId) throw new IllustrationError('not-choosable', row.status);
      if (row.originalKey) {
        const master = await storage.get(row.originalKey);
        if (!master) throw new IllustrationError('not-choosable', 'the image is gone');
        const variants = await Promise.all(
          (await publicVariants(master)).map(async (variant) => {
            const key = publicKey(row.mediaId ?? '', variant.width);
            await storage.put(key, variant.bytes, 'image/webp', immutable);
            return { key, width: variant.width, height: variant.height, format: 'webp', bytes: variant.bytes.length };
          }),
        );
        await repository.publishVariants(db, row.mediaId, variants);
        await storage.delete(row.originalKey);
      }
      const { purpose } = repository.toCandidate(row, publicUrl);
      await repository.markChosen(db, { generationId: row.id, postId: row.postId, purpose, mediaId: row.mediaId, alt: input.alt?.trim() || undefined });
      return (await candidates(actor, row.postId)).find((candidate) => candidate.id === row.id);
    },

    // The human check before publishing: only an editor or an admin, and only of a chosen image that has a description for people who cannot
    // see it. Choosing another image later leaves the new one unreviewed
    review: async (actor: Actor, input: { generationId: string; alt?: string }) => {
      if (!(actor.role === 'editor' || actor.role === 'admin')) throw new IllustrationError('forbidden');
      const row = await repository.candidateRow(db, input.generationId);
      if (row.status !== 'succeeded' || !row.chosen || !row.mediaId) throw new IllustrationError('not-choosable', 'only a chosen image is reviewed');
      const alt = input.alt?.trim() || row.alt?.trim() || '';
      if (!alt) throw new IllustrationError('alt-required');
      await repository.markReviewed(db, { generationId: row.id, mediaId: row.mediaId, reviewerId: actor.userId, alt, now: now() });
      return (await candidates(actor, row.postId)).find((candidate) => candidate.id === row.id);
    },

    // The bytes of a candidate for the person who may see it: private until it is chosen
    readCandidateImage: async (actor: Actor, generationId: string) => {
      const row = await repository.candidateRow(db, generationId);
      await repository.loadPost(db, actor, row.postId);
      const key = row.originalKey ?? [...(row.variants ?? [])].sort((a, b) => b.width - a.width)[0]?.key;
      const bytes = key ? await storage.get(key) : null;
      if (!bytes) throw new IllustrationError('not-found');
      return { bytes, mime: 'image/webp' };
    },
  };
};

export type Illustrations = ReturnType<typeof createIllustrations>;

// What the editor's publish flow asks: may this post go out? Not while a chosen illustration still waits for an editor
export const checkReview = async (db: Db, postId: string) => {
  const waiting = await repository.unreviewed(db, postId);
  return { ok: waiting.length === 0, unreviewed: waiting };
};
