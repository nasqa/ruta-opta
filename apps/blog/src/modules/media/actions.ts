'use server';

import { z } from 'zod';
import { storage } from '@/shared/adapters/storage';
import { ObjectTooLargeError } from '@/shared/adapters/ports';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { newId } from '@/shared/db/ids';
import { routing } from '@/i18n/routing';
import { paths } from '@/shared/paths';
import { canonicalVariant, declaredTypeOf, previewFile, stagedVariantKey, uploadKey } from '@/shared/media-variants';
import { acceptedTypes, maxAltLength, maxAuthorizationRefLength, maxUploadBytes, minAltLength, peoplePresences } from './constants';
import type { FinishUploadResult, RequestUploadResult, UploadError } from './dto';
import { ImageRejected, processImage } from './process-image';
import { mediaLifecycle } from './server';
import { claimPendingUpload, completeUpload, insertPendingUpload, rejectUpload, releaseUpload, takeUploadAllowance } from './uploads';

const failed = (error: UploadError) => ({ status: 'error', error }) as const;
// A processed variant is private until an editor publishes a post that uses it: nothing may cache it, and the desk's preview route is its only reader
const staged = 'private, no-store';

const requestInput = z.object({ contentType: z.enum(acceptedTypes), bytes: z.number().int().min(1).max(maxUploadBytes) });

// Step 1 of an upload: a contributor or more asks for a URL to PUT one file to. The row is made here, owned by the person who asked, so what
// comes back from the browser later is only ever an id of theirs, never a key. Whatever the client declares is checked again when the file is read
export const requestUpload = async (input: unknown): Promise<RequestUploadResult> => {
  const actor = await getActor();
  if (!actor) return failed('signIn');
  if (!can(actor, 'post:create')) return failed('forbidden');
  const parsed = requestInput.safeParse(input);
  if (!parsed.success) return failed(parsed.error.issues.some((issue) => issue.path[0] === 'bytes' && issue.code === 'too_big') ? 'tooLarge' : 'invalid');
  if (!(await takeUploadAllowance(actor.userId))) return failed('limit');

  const assetId = newId();
  const key = uploadKey(assetId, parsed.data.contentType);
  try {
    const upload = await storage().presignUpload(key, parsed.data.contentType, parsed.data.bytes);
    await insertPendingUpload(assetId, actor.userId, key);

    return { status: 'ok', assetId, ...upload };
  } catch (error) {
    console.error(`media: no upload URL (${error instanceof Error ? error.name : 'unknown'})`);
    return failed('unavailable');
  }
};

const finishInput = z
  .object({
    assetId: z.uuid(),
    // Only to name the desk's preview address of the picture; whether a person may see it is decided by that route, on every request
    postId: z.uuid(),
    alt: z.string().trim().min(minAltLength).max(maxAltLength),
    peoplePresence: z.enum(peoplePresences),
    authorizationRef: z.string().trim().max(maxAuthorizationRefLength).optional(),
  })
  // People in the picture need the reference to the written authorization (a pointer kept outside this app, never the document). The editor
  // who publishes confirms it exists; the database refuses an authorized picture without one too
  .refine((value) => value.peoplePresence === 'none' || (value.authorizationRef?.length ?? 0) >= 3, { path: ['authorizationRef'] });

// Step 2: the file is in the private prefix. Read it back (never more than the limit), check what it really is, re-encode it without a byte of
// its metadata, store the processed variants under staged/ (private: they get a public copy when a post that uses them is published), delete the
// original and record the asset. Alt text is required here, once, so no image exists without it
export const finishUpload = async (input: unknown): Promise<FinishUploadResult> => {
  const actor = await getActor();
  if (!actor) return failed('signIn');
  if (!can(actor, 'post:create')) return failed('forbidden');
  const parsed = finishInput.safeParse(input);
  if (!parsed.success) return failed('invalid');
  const { assetId, postId, alt, peoplePresence, authorizationRef } = parsed.data;

  const claimed = await claimPendingUpload(assetId, actor.userId);
  if (!claimed?.originalKey) return failed('invalid');
  const original = claimed.originalKey;
  const store = storage();

  try {
    const bytes = await store.get(original, maxUploadBytes);
    if (!bytes) {
      await releaseUpload(assetId);
      return failed('missing');
    }
    const processed = await processImage(bytes, declaredTypeOf(original));
    const variants = await Promise.all(
      processed.variants.map(async (variant) => {
        const key = stagedVariantKey(assetId, variant.width, variant.format);
        await store.put(key, variant.bytes, variant.contentType, staged);

        return { key, width: variant.width, height: variant.height, format: variant.format, bytes: variant.bytes.byteLength };
      }),
    );
    const widest = canonicalVariant(variants);
    if (!widest) throw new Error('no webp variant');
    const completed = await completeUpload(assetId, {
      variants,
      width: processed.width,
      height: processed.height,
      contentHash: processed.contentHash,
      alt,
      peoplePresence,
      authorizationRef: peoplePresence === 'authorized' ? (authorizationRef ?? null) : null,
    });
    if (!completed) {
      // Erased while it was being processed: the tombstone's own cleanup ran (or will) without knowing these variants, so they are queued here and removed
      await mediaLifecycle().abandon(variants.map((variant) => variant.key));

      return failed('invalid');
    }
    // The original goes only after the row says it is ready: if this fails the object waits for the bucket's lifecycle rule on uploads/
    await store.delete(original).catch((error: unknown) => console.error(`media: an original was not deleted (${error instanceof Error ? error.name : 'unknown'})`));

    return { status: 'ok', image: { mediaId: assetId, src: paths.deskMedia(routing.defaultLocale, postId, previewFile(assetId, widest)), width: processed.width, height: processed.height, alt, people: peoplePresence === 'authorized' } };
  } catch (error) {
    if (error instanceof ImageRejected || error instanceof ObjectTooLargeError) {
      await rejectUpload(assetId);
      await store.delete(original).catch(() => undefined);

      return failed(error instanceof ImageRejected ? error.reason : 'tooLarge');
    }
    // Storage or the database failed: nothing is wrong with the file, so it stays pending and the person can tap again
    console.error(`media: processing failed (${error instanceof Error ? error.name : 'unknown'})`);
    await releaseUpload(assetId).catch(() => undefined);

    return failed('unavailable');
  }
};
