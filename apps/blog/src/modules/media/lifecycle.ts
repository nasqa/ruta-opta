import { and, asc, eq, exists, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { PgColumn, PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { StoragePort } from '@/shared/adapters/ports';
import { isPublicKey, isStorageKey } from '@/shared/adapters/storage-keys';
import { bodyHasImage } from '@/shared/db/media-refs';
import { mediaAssets, mediaCleanup, postRevisions, posts } from '@/shared/db/schema';
import type * as schema from '@/shared/db/schema';
import { isStagedKey, keysOfVariant, publicKeyOf, type MediaVariant } from '@/shared/media-variants';

// Where an upload's bytes are, and when. The processed variants of an upload are born private (staged/) and stay there. A media/ copy exists for as
// long as some published revision shows the picture, and no longer:
//   promote   copies the staged variants to their public keys, inside the transaction that publishes the post that shows them;
//   retireIn  queues the deletion of those public copies when the revision that showed them stopped being the published one;
//   eraseIn   tombstones the asset and queues the deletion of every key it ever had, public, private and the original.
// "Shown" is derived, not stored: a published post's published revision has the picture in its body or as its cover, and the asset is not a tombstone.
//
// Nothing is deleted before it is written down. retireIn and eraseIn only write a row in media_cleanup, inside the caller's transaction, next to
// the change that made the objects unwanted; process runs after that commits: delete the objects, then purge the CDN, and remove the row only when
// both worked. A failure leaves the row, with its attempts and a code, for the next run (processPending, called on a schedule). Whether a public key
// may still go is decided when the row runs, not when it was written, so a post published again in between keeps its copies.
//
// Locks, in one order everywhere: the posts first, then the assets. promote takes the assets FOR SHARE and eraseIn FOR UPDATE, so a withdrawal and a
// publish of a post that shows the same picture never interleave: whichever commits first decides, and a publish that comes second finds a tombstone
// and stops. The database and the storage are injected, like the illustrations' use cases, so the tests run the real SQL
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type LifecycleDeps = {
  db: Db;
  storage: StoragePort;
  // Takes the public keys (media/…, og/…) whose objects were just deleted; the caller builds the CDN purge from them
  purge: (publicKeys: string[]) => Promise<void>;
  now?: () => Date;
};

export type Settled = { settled: boolean };

// A picture the post still shows was withdrawn (or never existed): the publish stops, and the editor sees the same conflict as for a stale page
export class MediaGone extends Error {
  constructor() {
    super('media: an image this post shows was withdrawn');
    this.name = 'MediaGone';
  }
}

// The row that named the copies a publish makes is gone (a cleanup took it): the publish stops before it copies anything nobody would remove
export class GuardLost extends Error {
  constructor() {
    super('media: the guard of this publish is gone');
    this.name = 'GuardLost';
  }
}

const immutable = 'public, max-age=31536000, immutable';
const maxVariantBytes = 16 * 1024 * 1024;
const contentTypeOf = (variant: MediaVariant) => (variant.format === 'webp' ? 'image/webp' : 'image/jpeg');
const unique = <T>(values: T[]) => [...new Set(values)];
// media/<asset id>/<width>.<ext> and staged/<asset id>/…: the asset a key belongs to (an illustration's key has no id right after the prefix)
const assetOfKey = (key: string) => /^(?:media|staged)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//.exec(key)?.[1];
const minute = 60_000;
// A publish's guard row is not due for this long, so the retry never claims it while its publish is still running; the publish deletes it, and the cleanup
// of one that was left behind comes after
const guardGrace = 15 * minute;
const backoff = (attempts: number) => Math.min(2 ** attempts * minute, 360 * minute);

// What a log line and last_error may say about a failure: its name and an HTTP status, never its message
const codeOf = (error: unknown) => {
  const status = typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number' ? `:${error.status}` : '';

  return `${error instanceof Error ? error.name : 'unknown'}${status}`;
};

export const createMediaLifecycle = ({ db, storage, purge, now = () => new Date() }: LifecycleDeps) => {
  // Of these ids, the uploads that are not tombstones
  const uploadsAmong = (reader: Db, ids: string[]) =>
    ids.length === 0
      ? Promise.resolve([])
      : reader
          .select({ id: mediaAssets.id, variants: mediaAssets.variants })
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

  // Of these ids, the live assets a published revision shows right now. A tombstone shows nothing, whatever a revision still says
  const shownIn = async (reader: Db, ids: string[]) =>
    new Set(ids.length === 0 ? [] : (await reader.select({ id: mediaAssets.id }).from(mediaAssets).where(and(inArray(mediaAssets.id, ids), isNull(mediaAssets.deletedAt), showing(mediaAssets.id)))).map((row) => row.id));

  const stagedPublicKeys = (assets: { variants: MediaVariant[] }[]) => assets.flatMap((asset) => asset.variants.filter((variant) => isStagedKey(variant.key)).map((variant) => publicKeyOf(variant.key)));

  // Writes the row. Keys that cannot be storage keys (a fixture, a stray value) are left out: they name nothing a delete could reach
  const enqueue = async (writer: Db, entry: { reason: string; mediaIds: string[]; keys: string[]; notBefore?: Date }) => {
    const keys = unique(entry.keys.filter(isStorageKey));
    if (keys.length === 0) return [];
    const [row] = await writer
      .insert(mediaCleanup)
      .values({ reason: entry.reason, mediaIds: unique(entry.mediaIds), objectKeys: keys, purgeKeys: keys.filter(isPublicKey), ...(entry.notBefore ? { nextAttemptAt: entry.notBefore } : {}) })
      .returning({ id: mediaCleanup.id });

    return row ? [row.id] : [];
  };

  // One row, in its own transaction: claimed (a row another run holds is skipped, that run is on it), the assets its keys belong to locked FOR UPDATE for
  // as long as the deletes take (a publish that copies the same keys waits, and its copy comes after), then the objects, then the CDN. Never throws
  const processOne = (rowId: string) =>
    db
      .transaction(async (tx) => {
        const [row] = await tx.select().from(mediaCleanup).where(eq(mediaCleanup.id, rowId)).for('update', { skipLocked: true });
        if (!row) return true;
        const assetIds = unique(row.objectKeys.flatMap((key) => assetOfKey(key) ?? []));
        if (assetIds.length > 0) await tx.select({ id: mediaAssets.id }).from(mediaAssets).where(inArray(mediaAssets.id, assetIds)).orderBy(asc(mediaAssets.id)).for('update');
        const liveAssets = await shownIn(tx, assetIds);
        const cards = row.objectKeys.filter((key) => key.startsWith('og/'));
        const liveCards = new Set(cards.length === 0 ? [] : (await tx.select({ key: posts.ogImageKey }).from(posts).where(inArray(posts.ogImageKey, cards))).flatMap((post) => (post.key ? [post.key] : [])));
        // A public copy a published revision shows again, or a card a post has again, is not deleted: the row was written for an earlier state
        const wanted = (key: string) => liveCards.has(key) || (key.startsWith('media/') && liveAssets.has(assetOfKey(key) ?? ''));

        const removals = await Promise.allSettled(row.objectKeys.filter((key) => !wanted(key)).map((key) => storage.delete(key)));
        let problem = removals.some((removal) => removal.status === 'rejected') ? `storage:${removals.filter((removal) => removal.status === 'rejected').length}` : null;
        if (!problem) {
          try {
            const forgotten = row.purgeKeys.filter((key) => !wanted(key));
            if (forgotten.length > 0) await purge(forgotten);
          } catch (error) {
            problem = `purge:${codeOf(error)}`;
          }
        }
        if (!problem) {
          await tx.delete(mediaCleanup).where(eq(mediaCleanup.id, row.id));

          return true;
        }
        const attempts = row.attempts + 1;
        await tx.update(mediaCleanup).set({ attempts, lastError: problem, nextAttemptAt: new Date(now().getTime() + backoff(attempts)) }).where(eq(mediaCleanup.id, row.id));
        console.error(`media: cleanup ${row.id} (${row.reason}) is pending, attempt ${attempts}: ${problem}`);

        return false;
      })
      .catch((error: unknown) => {
        console.error(`media: cleanup ${rowId} could not run (${codeOf(error)})`);

        return false;
      });

  const process = async (rowIds: string[]): Promise<Settled> => {
    let settled = true;
    for (const rowId of unique(rowIds)) settled = (await processOne(rowId)) && settled;

    return { settled };
  };

  return {
    // The row of a publish that is about to write objects (the public copies of these pictures, and extra keys such as the post's new share card),
    // written and committed on its own BEFORE anything is written and deleted by the transaction that makes the objects part of the site (promote, or
    // release). A publish that fails, or a process that dies, in between leaves it behind: the cleanup removes the objects unless a published revision
    // (or a post's card) shows them by then. It is not due for a while, so the retry does not claim it while its publish is still running
    guard: async (ids: string[], extraKeys: string[] = []): Promise<string | null> => {
      const uploads = await uploadsAmong(db, ids);
      const [id] = await enqueue(db, { reason: 'publish_guard', mediaIds: uploads.map((asset) => asset.id), keys: [...stagedPublicKeys(uploads), ...extraKeys], notBefore: new Date(now().getTime() + guardGrace) });

      return id ?? null;
    },

    // Inside the transaction that made the guarded objects part of the site (or decided they are not): the guard has done its job
    release: async (tx: Db, guardId: string) => void (await tx.delete(mediaCleanup).where(eq(mediaCleanup.id, guardId))),

    // Called inside the publish transaction, after the post is locked and its version checked. Locks the assets FOR SHARE (a withdrawal holds them
    // FOR UPDATE), refuses a tombstone, and copies only live, ready, staged uploads. The transaction is the reader: the local database serves one
    // connection, so a query on the pool from here would wait for itself forever. Throws when a staged variant is gone, so a post never goes out
    // with a picture that has no bytes. An upload from before staging has nothing to copy
    promote: async (tx: Db, ids: string[], guardId?: string | null) => {
      // The guard is held for the rest of this transaction: a cleanup that already took it has removed what it named, and this publish must not copy
      // on top of that, and one that comes later skips it. Rows are locked in one order everywhere: the guard, then the assets
      if (guardId && (await tx.select({ id: mediaCleanup.id }).from(mediaCleanup).where(eq(mediaCleanup.id, guardId)).for('update')).length === 0) throw new GuardLost();
      const wanted = unique(ids);
      const assets = wanted.length === 0 ? [] : await tx.select({ id: mediaAssets.id, kind: mediaAssets.kind, status: mediaAssets.status, variants: mediaAssets.variants, deletedAt: mediaAssets.deletedAt }).from(mediaAssets).where(inArray(mediaAssets.id, wanted)).orderBy(asc(mediaAssets.id)).for('share');
      if (assets.length !== wanted.length || assets.some((asset) => asset.deletedAt)) throw new MediaGone();
      for (const asset of assets) {
        if (asset.kind !== 'upload' || asset.status !== 'ready') continue;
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
      if (guardId) await tx.delete(mediaCleanup).where(eq(mediaCleanup.id, guardId));
    },

    // Inside the transaction that unpublished the post or replaced its revision (after the change, so the published revisions are the ones that will
    // be): queues the public copies of the pictures no published revision shows, plus extra keys (the post's old share card). Returns the rows to run
    retireIn: async (tx: Db, ids: string[], extraKeys: string[] = []) => {
      const staged = (await uploadsAmong(tx, ids)).filter((asset) => asset.variants.some((variant) => isStagedKey(variant.key)));
      const live = await shownIn(tx, staged.map((asset) => asset.id));
      const retired = staged.filter((asset) => !live.has(asset.id));

      return enqueue(tx, { reason: 'retire', mediaIds: retired.map((asset) => asset.id), keys: [...stagedPublicKeys(retired), ...extraKeys] });
    },

    // Inside the transaction that withdraws an image or removes an account's uploads (the posts that show them already locked): locks the assets FOR
    // UPDATE, tombstones them (deleted_at, once) and queues every address of every variant and the private original. The tombstone keeps its
    // keys, so doing it again queues them again. Returns the rows to run
    eraseIn: async (tx: Db, ids: string[], extraKeys: string[] = []) => {
      const wanted = unique(ids);
      const assets = wanted.length === 0 ? [] : await tx.select({ id: mediaAssets.id, variants: mediaAssets.variants, originalKey: mediaAssets.originalKey }).from(mediaAssets).where(inArray(mediaAssets.id, wanted)).orderBy(asc(mediaAssets.id)).for('update');
      if (assets.length > 0) await tx.update(mediaAssets).set({ deletedAt: sql`coalesce(${mediaAssets.deletedAt}, now())` }).where(inArray(mediaAssets.id, assets.map((asset) => asset.id)));
      const keys = assets.flatMap((asset) => [...asset.variants.flatMap((variant) => keysOfVariant(variant.key)), ...(asset.originalKey ? [asset.originalKey] : [])]);

      return enqueue(tx, { reason: 'erase', mediaIds: assets.map((asset) => asset.id), keys: [...keys, ...extraKeys] });
    },

    process,

    // Objects written for an asset that was erased while its upload was being processed: nothing may keep them. Written down, then deleted
    abandon: async (keys: string[]) => process(await enqueue(db, { reason: 'erase', mediaIds: [], keys })),

    // The retry: every row that is due, oldest first, a few at a time (a scheduled function has 30 seconds). Says how many it ran and whether all of them finished
    processPending: async (limit = 25) => {
      const due = await db.select({ id: mediaCleanup.id }).from(mediaCleanup).where(lte(mediaCleanup.nextAttemptAt, now())).orderBy(asc(mediaCleanup.createdAt)).limit(limit);

      return { rows: due.length, ...(await process(due.map((row) => row.id))) };
    },

    // The uploads of a person that are not tombstones, and which of the given ones no published revision shows: what leaves with an account. Read
    // inside the transaction that erases them, after the posts that could show them are locked
    uploadsOf: async (reader: Db, userId: string) =>
      (await reader.select({ id: mediaAssets.id }).from(mediaAssets).where(and(eq(mediaAssets.ownerUserId, userId), eq(mediaAssets.kind, 'upload'), isNull(mediaAssets.deletedAt)))).map((row) => row.id),

    unshown: async (reader: Db, ids: string[]) => {
      const live = await shownIn(reader, ids);

      return ids.filter((id) => !live.has(id));
    },

    shown: (ids: string[]) => shownIn(db, ids),
  };
};

export type MediaLifecycle = ReturnType<typeof createMediaLifecycle>;
