import type { StoragePort } from '@/shared/adapters/ports';
import { type MediaVariant, stagedVariantKey } from '@/shared/media-variants';
import type { ProcessedVariant } from './process-image';

// What the upload step needs from the rest of the module, handed in so the tests run it on real SQL and a failing store
export type StageDeps = {
  storage: Pick<StoragePort, 'put'>;
  // The queue: guard writes a row (committed, not due for a while) naming keys, process removes what a row names
  media: { guard: (mediaIds: string[], keys: string[]) => Promise<string | null>; process: (rowIds: string[]) => Promise<unknown> };
  // Makes the asset ready and deletes the guard row in one transaction; false when the asset was erased while it was processed
  complete: (variants: MediaVariant[], guardId: string | null) => Promise<boolean>;
  cacheControl: string;
  // Told what is about to be tried, so a failure can be logged by its step
  onStep?: (step: 'queue' | 'store' | 'record') => void;
};

// Writes the processed variants under staged/ and records them. The keys are known before a byte is written, so they are queued first (a guard row,
// committed): whatever happens next, a failed put, a throw, a server that dies or an upload erased in the meantime, the objects that exist are named
// by a row, and the cleanup removes them. The row goes in the same transaction that makes the asset ready. Every put is awaited before anything is
// decided (Promise.allSettled), so no write lands after the cleanup ran. Returns the variants, or null when the asset was erased meanwhile
export const stageVariants = async ({ storage, media, complete, cacheControl, onStep }: StageDeps, assetId: string, processed: ProcessedVariant[]): Promise<MediaVariant[] | null> => {
  const planned = processed.map((variant) => ({ variant, key: stagedVariantKey(assetId, variant.width, variant.format) }));
  onStep?.('queue');
  const guardId = await media.guard([assetId], planned.map(({ key }) => key));
  try {
    onStep?.('store');
    const written = await Promise.allSettled(
      planned.map(async ({ variant, key }): Promise<MediaVariant> => {
        await storage.put(key, variant.bytes, variant.contentType, cacheControl);

        return { key, width: variant.width, height: variant.height, format: variant.format, bytes: variant.bytes.byteLength };
      }),
    );
    const lost = written.find((result) => result.status === 'rejected');
    if (lost) throw lost.reason;
    const variants = written.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    onStep?.('record');
    if (await complete(variants, guardId)) return variants;
    if (guardId) await media.process([guardId]);

    return null;
  } catch (error) {
    // process never throws: a failure leaves the row, and the retry runs it
    if (guardId) await media.process([guardId]);
    throw error;
  }
};
