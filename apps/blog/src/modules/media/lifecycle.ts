import { and, eq, exists, inArray, isNull, or, sql } from 'drizzle-orm';
import type { PgColumn, PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { StoragePort } from '@/shared/adapters/ports';
import { bodyHasImage } from '@/shared/db/media-refs';
import { mediaAssets, postRevisions, posts } from '@/shared/db/schema';
import type * as schema from '@/shared/db/schema';
import { isStagedKey, keysOfVariant, publicKeyOf, type MediaVariant } from '@/shared/media-variants';

// Where an upload's bytes are, and when. The processed variants of an upload are born private (staged/) and stay there. A media/ copy exists for as
// long as some published revision shows the picture, and no longer:
//   promote  copies the staged variants to their public keys, as the post that uses them is published;
//   retire   removes those public copies when no published revision shows the picture any more (an unpublish, a republish without it);
//   erase    removes every variant, private and public, and marks the asset deleted (a withdrawn image, an account that left).
// "Shown" is derived, not stored: a published post's published revision has the picture in its body or as its cover. Nothing here keeps a flag that
// could disagree with what readers see. The database and the storage are injected, like the illustrations' use cases, so the tests run the real SQL
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type LifecycleDeps = {
  db: Db;
  storage: StoragePort;
  // Takes the public keys (media/…) whose objects were just deleted; the caller builds the CDN purge from them
  purge: (publicKeys: string[]) => Promise<void>;
};

export type Settled = { settled: boolean };

const immutable = 'public, max-age=31536000, immutable';
const maxVariantBytes = 16 * 1024 * 1024;
const contentTypeOf = (variant: MediaVariant) => (variant.format === 'webp' ? 'image/webp' : 'image/jpeg');
const unique = <T>(values: T[]) => [...new Set(values)];

export const createMediaLifecycle = ({ db, storage, purge }: LifecycleDeps) => {
  // Of these ids, the uploads that are not deleted
  const uploadsAmong = (reader: Db, ids: string[]) =>
    ids.length === 0
      ? Promise.resolve([])
      : reader
          .select({ id: mediaAssets.id, status: mediaAssets.status, variants: mediaAssets.variants, originalKey: mediaAssets.originalKey })
          .from(mediaAssets)
          .where(and(inArray(mediaAssets.id, ids), eq(mediaAssets.kind, 'upload'), isNull(mediaAssets.deletedAt)));

  const showing = (mediaId: PgColumn) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(posts)
        .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
        .where(and(eq(posts.status, 'published'), isNull(posts.deletedAt), or(eq(postRevisions.coverMediaId, mediaId), bodyHasImage(postRevisions.body, mediaId)))),
    );

  // Of these ids, the ones a published revision shows right now
  const shown = async (ids: string[]) =>
    new Set(ids.length === 0 ? [] : (await db.select({ id: mediaAssets.id }).from(mediaAssets).where(and(inArray(mediaAssets.id, ids), showing(mediaAssets.id)))).map((row) => row.id));

  const removeAll = async (keys: string[]) => {
    const results = await Promise.allSettled(keys.map((key) => storage.delete(key)));
    const failed = results.filter((result) => result.status === 'rejected');
    // The keys hold an id and a size, never a name; the log says only how many
    if (failed.length > 0) console.error(`media: ${failed.length} of ${keys.length} objects were not removed`);

    return failed.length === 0;
  };

  const purged = async (publicKeys: string[]) => {
    if (publicKeys.length === 0) return true;
    try {
      await purge(publicKeys);
      return true;
    } catch (error) {
      console.error(`media: the CDN purge failed (${error instanceof Error ? error.message : 'unknown'})`);
      return false;
    }
  };

  return {
    // Called inside the publish transaction (reader is the transaction: the local database serves one connection, so a query on the pool from
    // here would wait for itself forever). Throws when a staged variant is gone, so a post never goes out with a picture that has no bytes. An
    // upload whose variants are already public (made before staging) has nothing to copy
    promote: async (reader: Db, ids: string[]) => {
      for (const asset of await uploadsAmong(reader, ids)) {
        if (asset.status !== 'ready') continue;
        await Promise.all(
          asset.variants
            .filter((variant) => isStagedKey(variant.key))
            .map(async (variant) => {
              const bytes = await storage.get(variant.key, maxVariantBytes);
              if (!bytes) throw new Error('media: a staged variant is missing');
              await storage.put(publicKeyOf(variant.key), bytes, contentTypeOf(variant), immutable);
            }),
        );
      }
    },

    // After the revision that showed these pictures stopped being the published one. A picture another published revision still shows keeps its
    // copy. Never throws: the post is already off the public site, and the answer says whether the cleanup finished
    retire: async (ids: string[]): Promise<Settled> => {
      const staged = (await uploadsAmong(db, ids)).filter((asset) => asset.variants.some((variant) => isStagedKey(variant.key)));
      const live = await shown(staged.map((asset) => asset.id));
      const keys = staged.filter((asset) => !live.has(asset.id)).flatMap((asset) => asset.variants.filter((variant) => isStagedKey(variant.key)).map((variant) => publicKeyOf(variant.key)));
      const removed = await removeAll(keys);

      return { settled: (await purged(keys)) && removed };
    },

    // Every address of every variant and the private original, then the row. Throws when an object cannot be removed, with the row untouched, so
    // the person can ask again; what is already gone is not an error. The row stays as a tombstone (deleted_at) with no keys
    erase: async (ids: string[]): Promise<Settled> => {
      const assets = ids.length === 0 ? [] : await db.select({ id: mediaAssets.id, variants: mediaAssets.variants, originalKey: mediaAssets.originalKey }).from(mediaAssets).where(and(inArray(mediaAssets.id, ids), isNull(mediaAssets.deletedAt)));
      const keys = unique(assets.flatMap((asset) => [...asset.variants.flatMap((variant) => keysOfVariant(variant.key)), ...(asset.originalKey ? [asset.originalKey] : [])]));
      if (!(await removeAll(keys))) throw new Error('media: some objects could not be removed');
      if (assets.length > 0) await db.update(mediaAssets).set({ deletedAt: new Date(), variants: [], originalKey: null }).where(inArray(mediaAssets.id, assets.map((asset) => asset.id)));

      return { settled: await purged(keys.filter((key) => key.startsWith('media/'))) };
    },

    // The uploads of a person that no published revision shows: what leaves with their account. Read before the account goes (the foreign key
    // clears the owner), while the person is still the owner
    unpublishedUploadsOf: async (userId: string) => {
      const owned = (await db.select({ id: mediaAssets.id }).from(mediaAssets).where(and(eq(mediaAssets.ownerUserId, userId), eq(mediaAssets.kind, 'upload'), isNull(mediaAssets.deletedAt)))).map((row) => row.id);
      const live = await shown(owned);

      return owned.filter((id) => !live.has(id));
    },

    shown,
  };
};

export type MediaLifecycle = ReturnType<typeof createMediaLifecycle>;
