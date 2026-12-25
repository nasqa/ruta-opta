import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { beforeEach, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { bodyWith, makePost, makeUpload, makeUser, memoryStorage, openDatabase, pendingCleanup, publishPost, recordingPurge, world } from './support/media-world.mjs';

// The media lifecycle on real SQL (PGlite): what is written down before anything is deleted, what runs after, what a failure leaves for the retry, and
// how a withdrawal and a publish of the same picture settle. PGlite serves one connection, so two transactions never truly overlap here: the
// interleavings below are sequenced (one starts while the other is open and runs when it ends). On Postgres the row locks (FOR SHARE in promote, FOR
// UPDATE in eraseIn and in the processor) are what enforce the same order
const { schema, lifecycle, withdraw, variants, card: cardStore, uploads, stage } = world;
const { db } = await openDatabase();

const clock = (start = Date.now()) => {
  let time = start;

  return { now: () => new Date(time), advance: (ms) => void (time += ms) };
};
const setup = () => {
  const storage = memoryStorage();
  const purge = recordingPurge();
  const time = clock();
  const media = lifecycle.createMediaLifecycle({ db, storage, purge, now: time.now });

  return { storage, purge, media, time };
};
const publicKeys = (storage) => [...storage.objects.keys()].filter((key) => key.startsWith('media/')).sort();
const stagedKeys = (storage) => [...storage.objects.keys()].filter((key) => key.startsWith('staged/')).sort();
const publicKeysOf = (asset) => asset.variants.map((variant) => variants.publicKeyOf(variant.key)).sort();
const pending = async () => (await pendingCleanup(db)).sort((a, b) => a.createdAt - b.createdAt);
const clean = async () => void (await db.delete(schema.mediaCleanup));
beforeEach(clean);
const withdrawing = (media, extra = {}) => ({ db, media, invalidate: () => {}, ...extra });

const promote = (media, ids, guardId) => db.transaction((tx) => media.promote(tx, ids, guardId));
const retire = async (media, ids, extra) => media.process(await db.transaction((tx) => media.retireIn(tx, ids, extra)));
const erase = async (media, ids, extra) => media.process(await db.transaction((tx) => media.eraseIn(tx, ids, extra)));

test('publishing copies the staged variants to public keys and leaves the staged ones where they are', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  assert.deepEqual(publicKeys(storage), [], 'nothing is public before a post that shows the picture is published');
  assert.equal(stagedKeys(storage).length, 4);

  await promote(media, [asset.id]);
  assert.deepEqual(publicKeys(storage), publicKeysOf(asset));
  assert.equal(stagedKeys(storage).length, 4, 'the private variants stay, so the same post can be published again');
  const copy = storage.objects.get(variants.publicKeyOf(asset.variants[0].key));
  assert.equal(copy.cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(new TextDecoder().decode(copy.body), new TextDecoder().decode(storage.objects.get(asset.variants[0].key).body));
  await promote(media, [asset.id]);
  assert.equal(publicKeys(storage).length, 4, 'publishing again is the same copy');
});

test('a staged variant that is gone stops the publish, and an upload from before staging has nothing to copy', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await storage.delete(asset.variants[1].key);
  await assert.rejects(promote(media, [asset.id]), /staged variant is missing/);

  const legacy = await makeUpload(db, storage, { owner, staged: false });
  await promote(media, [legacy.id]);
  assert.equal(stagedKeys(storage).filter((key) => key.includes(legacy.id)).length, 0);
});

test('only an upload that is ready is copied, and an asset that does not exist stops the publish', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await db.update(schema.mediaAssets).set({ status: 'processing' }).where(eq(schema.mediaAssets.id, asset.id));
  await promote(media, [asset.id]);
  assert.deepEqual(publicKeys(storage), []);
  await assert.rejects(promote(media, ['0a1b2c3d-0000-4000-8000-000000000009']), { name: 'MediaGone' });
});

test('unpublishing queues the public copies and the card in the same transaction, then deletes them and tells the CDN, and the queue is empty', async () => {
  const { storage, purge, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  const card = 'og/post-card/aaaa1111.jpg';
  await storage.put(card, new Uint8Array([1]), 'image/jpeg', 'public');
  await promote(media, [asset.id]);

  const rows = await db.transaction((tx) => media.retireIn(tx, [asset.id], [card]));
  assert.equal(rows.length, 1);
  const [queued] = await pending();
  assert.equal(queued.reason, 'retire');
  assert.deepEqual([...queued.objectKeys].sort(), [...publicKeysOf(asset), card].sort(), 'the public copies and the card, never the private variants');
  assert.equal(publicKeys(storage).length, 4, 'nothing is deleted before the transaction commits: it is only written down');

  assert.deepEqual(await media.process(rows), { settled: true });
  assert.deepEqual(publicKeys(storage), []);
  assert.equal(storage.objects.has(card), false);
  assert.equal(stagedKeys(storage).length, 4, 'the private variants stay');
  assert.deepEqual(await pending(), []);
  assert.equal(purge.calls.length, 1);
  assert.deepEqual(purge.calls[0].sort(), [...publicKeysOf(asset), card].sort());
});

test('a rolled-back unpublish queues nothing and deletes nothing', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await promote(media, [asset.id]);
  await assert.rejects(
    db.transaction(async (tx) => {
      await media.retireIn(tx, [asset.id]);
      throw new Error('the unpublish failed');
    }),
    /the unpublish failed/,
  );
  assert.deepEqual(await pending(), []);
  assert.equal(publicKeys(storage).length, 4);
});

test('retiring keeps what another published post still shows, in its body or as its cover, and queues only the rest', async () => {
  const { storage, purge, media } = setup();
  const owner = await makeUser(db);
  const inBody = await makeUpload(db, storage, { owner });
  const asCover = await makeUpload(db, storage, { owner });
  const alone = await makeUpload(db, storage, { owner });
  await promote(media, [inBody.id, asCover.id, alone.id]);
  const keeper = await makePost(db, { createdBy: owner, body: bodyWith(inBody.id), coverMediaId: asCover.id });
  await publishPost(db, keeper);

  assert.deepEqual(await retire(media, [inBody.id, asCover.id, alone.id]), { settled: true });
  assert.deepEqual(publicKeys(storage), [...publicKeysOf(inBody), ...publicKeysOf(asCover)].sort(), 'the picture in a published body and the published cover stay');
  assert.deepEqual(purge.calls.flat().sort(), publicKeysOf(alone));
});

test('a post that is no longer published, or was deleted, does not keep a picture public', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await promote(media, [asset.id]);
  const post = await makePost(db, { createdBy: owner, body: bodyWith(asset.id) });
  await publishPost(db, post);
  assert.equal((await media.shown([asset.id])).size, 1);

  await db.update(schema.posts).set({ status: 'unpublished' }).where(eq(schema.posts.id, post.id));
  assert.equal((await media.shown([asset.id])).size, 0);
  await db.update(schema.posts).set({ status: 'published', deletedAt: new Date() }).where(eq(schema.posts.id, post.id));
  assert.equal((await media.shown([asset.id])).size, 0, 'a deleted post shows nothing');
});

test('a purge that fails leaves the row pending with its attempt and a status, and the retry clears it', async () => {
  const { storage, purge, media, time } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await promote(media, [asset.id]);
  purge.failing = true;

  assert.deepEqual(await retire(media, [asset.id]), { settled: false });
  assert.deepEqual(publicKeys(storage), [], 'the objects went');
  const [row] = await pending();
  assert.equal(row.attempts, 1);
  assert.equal(row.lastError, 'purge:CachePurgeError:503', 'a name and a status: never the message');
  assert.equal(row.nextAttemptAt > time.now(), true, 'and it waits before the next try');

  assert.deepEqual(await media.processPending(), { rows: 0, settled: true }, 'not due yet');
  purge.failing = false;
  time.advance(10 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true });
  assert.deepEqual(await pending(), []);
  assert.deepEqual(purge.calls.flat().sort(), publicKeysOf(asset));
});

test('an object that cannot be deleted leaves the row pending, the CDN is not told yet, and the retry finishes both', async () => {
  const { storage, purge, media, time } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await promote(media, [asset.id]);
  storage.failDeletes(true);

  assert.deepEqual(await retire(media, [asset.id]), { settled: false });
  assert.equal(publicKeys(storage).length, 4);
  assert.deepEqual(purge.calls, [], 'the CDN would cache the object again if it were told before the object was gone');
  const [row] = await pending();
  assert.equal(row.attempts, 1);
  assert.equal(row.lastError, 'storage:4');

  storage.failDeletes(false);
  time.advance(10 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true });
  assert.deepEqual(publicKeys(storage), []);
  assert.equal(purge.calls.length, 1);
  assert.deepEqual(await pending(), []);
});

test('the retry runs the oldest rows first and only as many as it is told', async () => {
  const { storage, media, time } = setup();
  const owner = await makeUser(db);
  const assets = await Promise.all([1, 2, 3].map(() => makeUpload(db, storage, { owner })));
  await promote(media, assets.map((asset) => asset.id));
  storage.failDeletes(true);
  for (const asset of assets) await retire(media, [asset.id]);
  storage.failDeletes(false);
  time.advance(10 * 60_000);

  assert.deepEqual(await media.processPending(2), { rows: 2, settled: true });
  assert.equal((await pending()).length, 1);
  assert.deepEqual(await media.processPending(2), { rows: 1, settled: true });
  assert.deepEqual(await pending(), []);
});

test('a queued deletion for a picture that a published post shows again is not carried out', async () => {
  const { storage, purge, media, time } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  const post = await makePost(db, { createdBy: owner, body: bodyWith(asset.id) });
  await promote(media, [asset.id]);
  const revision = await publishPost(db, post);
  await db.update(schema.posts).set({ status: 'unpublished', publishedRevisionId: null }).where(eq(schema.posts.id, post.id));
  purge.failing = true;
  assert.deepEqual(await retire(media, [asset.id]), { settled: false }, 'unpublished, and the purge failed: a row waits');
  assert.equal((await pending()).length, 1);

  // The same post is published again, with the same pictures, before the retry runs
  await promote(media, [asset.id]);
  await db.update(schema.posts).set({ status: 'published', publishedRevisionId: revision.id }).where(eq(schema.posts.id, post.id));
  purge.failing = false;
  time.advance(10 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true });
  assert.deepEqual(publicKeys(storage), publicKeysOf(asset), 'the live copies are still there');
  assert.deepEqual(purge.calls.flat(), [], 'and the CDN was not told to forget them');
  assert.deepEqual(await pending(), []);
});

test('a card a post has again is not deleted by a deletion queued for the same key', async () => {
  const { storage, media, time } = setup();
  const owner = await makeUser(db);
  const post = await makePost(db, { createdBy: owner });
  const card = 'og/post-card/0123456789abcdef.jpg';
  await storage.put(card, new Uint8Array([1]), 'image/jpeg', 'public');
  storage.failDeletes(true);
  await retire(media, [], [card]);
  storage.failDeletes(false);
  assert.equal((await pending()).length, 1);

  // Published again with the same content: the card's key is the same, and the post points at it
  await db.update(schema.posts).set({ ogImageKey: card }).where(eq(schema.posts.id, post.id));
  time.advance(10 * 60_000);
  await media.processPending();
  assert.equal(storage.objects.has(card), true);
  assert.deepEqual(await pending(), []);
});

test('a failed card delete when a post is unpublished stays queued and is retried', async () => {
  // Covered at the layer the unpublish uses: it hands the card's key to retireIn inside its transaction and runs the rows after the commit. (publish.ts
  // reads the database through db(), which a unit test cannot import; the e2e runs the whole action)
  const { storage, purge, media, time } = setup();
  const owner = await makeUser(db);
  const post = await makePost(db, { createdBy: owner });
  const card = 'og/post-card/fedcba9876543210.jpg';
  await storage.put(card, new Uint8Array([1]), 'image/jpeg', 'public');
  await db.update(schema.posts).set({ ogImageKey: card }).where(eq(schema.posts.id, post.id));
  storage.failDeletes(true);
  const rows = await db.transaction(async (tx) => {
    await tx.update(schema.posts).set({ ogImageKey: null }).where(eq(schema.posts.id, post.id));

    return media.retireIn(tx, [], [card]);
  });
  assert.deepEqual(await media.process(rows), { settled: false });
  assert.equal(storage.objects.has(card), true);
  assert.equal((await pending())[0].lastError, 'storage:1');

  storage.failDeletes(false);
  time.advance(10 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true });
  assert.equal(storage.objects.has(card), false);
  assert.deepEqual(purge.calls.flat(), [card]);
});

test('erasing tombstones the asset, keeps its keys, queues every address and removes them all', async () => {
  const { storage, purge, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await storage.put('uploads/leftover.png', new Uint8Array([1]), 'image/png', 'private, no-store');
  await db.update(schema.mediaAssets).set({ originalKey: 'uploads/leftover.png' }).where(eq(schema.mediaAssets.id, asset.id));
  await promote(media, [asset.id]);

  const rows = await db.transaction((tx) => media.eraseIn(tx, [asset.id]));
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.notEqual(row.deletedAt, null, 'the tombstone is set in the transaction, before any object goes');
  assert.equal(row.variants.length, 4, 'the tombstone keeps its keys, so asking again can queue them again');
  assert.equal(row.originalKey, 'uploads/leftover.png');
  assert.equal([...storage.objects.keys()].length, 9, 'nothing is deleted yet');

  assert.deepEqual(await media.process(rows), { settled: true });
  assert.deepEqual([...storage.objects.keys()], []);
  assert.deepEqual(await pending(), []);
  assert.deepEqual(purge.calls.flat().sort(), publicKeysOf(asset), 'the public copies are purged from the CDN');
});

test('erasing a tombstone again queues its keys again', async () => {
  const { storage, purge, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  storage.failDeletes(true);
  assert.deepEqual(await erase(media, [asset.id]), { settled: false });
  const [first] = await pending();
  assert.equal(first.attempts, 1);
  await clean();

  // A later request finds the asset already deleted and a queue that lost the row: it must queue the same keys, not conclude there is nothing to do
  storage.failDeletes(false);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.notEqual(row.deletedAt, null);
  assert.deepEqual(await erase(media, [asset.id]), { settled: true });
  assert.deepEqual([...storage.objects.keys()], []);
  assert.equal(purge.calls.length, 1);
  assert.deepEqual([...first.objectKeys].sort(), row.variants.flatMap((variant) => variants.keysOfVariant(variant.key)).sort());
});

test('a key that cannot be a storage key is left out of the queue instead of failing for ever', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await retire(media, [], ['covers/not-a-storage-key.avif']);
  assert.deepEqual(await pending(), []);
  assert.equal(stagedKeys(storage).length, asset.variants.length);
});

test('an upload from before staging is erased from its public keys too', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const legacy = await makeUpload(db, storage, { owner, staged: false });
  assert.equal(publicKeys(storage).length, 4);
  await erase(media, [legacy.id]);
  assert.deepEqual([...storage.objects.keys()], []);
});

test('a publish guard row is deleted by the publish that copies, and left behind by one that does not', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });

  const guard = await media.guard([asset.id]);
  assert.notEqual(guard, null);
  const [row] = await pending();
  assert.equal(row.reason, 'publish_guard');
  assert.deepEqual([...row.objectKeys].sort(), publicKeysOf(asset), 'the public keys the publish is about to write');
  await promote(media, [asset.id], guard);
  assert.deepEqual(await pending(), [], 'a publish that commits takes its guard with it');
  assert.equal(publicKeys(storage).length, 4);

  // A publish that fails after the copy leaves the row, and the cleanup removes the copies nobody shows
  await retire(media, [asset.id]);
  const second = await media.guard([asset.id]);
  await assert.rejects(
    db.transaction(async (tx) => {
      await media.promote(tx, [asset.id]);
      throw new Error('the publish failed after the copy');
    }),
    /after the copy/,
  );
  assert.equal(publicKeys(storage).length, 4, 'the copies are there, and nothing shows them');
  assert.equal((await pending()).length, 1, 'the guard of the publish that failed is still there');
  assert.deepEqual(await media.process([second]), { settled: true });
  assert.deepEqual(publicKeys(storage), [], 'and now they are not');
});

test('a guard row never removes copies a published post shows', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await promote(media, [asset.id]);
  await publishPost(db, await makePost(db, { createdBy: owner, body: bodyWith(asset.id) }));
  const guard = await media.guard([asset.id]);
  assert.deepEqual(await media.process([guard]), { settled: true });
  assert.equal(publicKeys(storage).length, 4);
});

test('a withdrawal before a publish stops the publish, and nothing is left public', async () => {
  const { storage, purge, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id) });

  const guard = await media.guard([asset.id]);
  const result = await withdraw.withdrawImage(withdrawing(media), editor, { postId: post.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.equal(result.status, 'ok');
  await assert.rejects(promote(media, [asset.id], guard), { name: 'MediaGone' }, 'the publish that comes second finds the tombstone and stops');
  assert.deepEqual(publicKeys(storage), []);
  await media.process([guard]);
  assert.deepEqual([...storage.objects.keys()], []);
  assert.equal(purge.calls.flat().every((key) => key.startsWith('media/')), true);
  assert.deepEqual(await pending(), []);
});

test('a withdrawal after a publish takes the public copies back', async () => {
  const { storage, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id) });
  await promote(media, [asset.id]);
  await publishPost(db, post);

  const result = await withdraw.withdrawImage(withdrawing(media), editor, { postId: post.id, mediaId: asset.id, reason: 'people_presence' });
  assert.deepEqual(result, { status: 'ok', republish: true });
  assert.deepEqual([...storage.objects.keys()], []);
});

test('a withdrawal that starts while a publish is copying runs after it commits, and the picture does not stay public', async () => {
  const { storage, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer, people: true });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id) });
  let withdrawal;
  const put = storage.put;
  // The withdrawal begins in the middle of the copy, inside the publish transaction: it waits for that transaction (one connection locally, a row lock
  // on Postgres) and then finds a published revision that shows the picture
  storage.put = async (...args) => {
    withdrawal ??= withdraw.withdrawImage(withdrawing(media), editor, { postId: post.id, mediaId: asset.id, reason: 'consent_withdrawn' });

    return put(...args);
  };

  await db.transaction(async (tx) => {
    await media.promote(tx, [asset.id]);
    await publishPost(tx, post);
  });
  storage.put = put;
  assert.equal(publicKeys(storage).length, 4, 'the publish has copied and committed');
  assert.deepEqual(await withdrawal, { status: 'ok', republish: true });
  assert.deepEqual([...storage.objects.keys()], [], 'public copies, private variants and the original: gone');
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.notEqual(row.deletedAt, null);
  assert.deepEqual(await pending(), []);
});

test('only an editor withdraws an image', async () => {
  const { storage, media } = setup();
  const writer = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id) });
  const result = await withdraw.withdrawImage(withdrawing(media), writer, { postId: post.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.deepEqual(result, { status: 'error', error: 'forbidden' });
  assert.equal(stagedKeys(storage).length, 4, 'nothing was removed');
  assert.deepEqual(await pending(), []);
});

test('withdrawing an image tombstones it, removes its bytes and its place in every draft, and says why in the audit trail', async () => {
  const { storage, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer, people: true });
  const kept = await makeUpload(db, storage, { owner: writer });
  const first = await makePost(db, { createdBy: writer, body: bodyWith(kept.id, asset.id) });
  const second = await makePost(db, { createdBy: writer, body: bodyWith(asset.id), coverMediaId: asset.id });
  // An hour ago: two writes can share a millisecond
  const before = new Date(Date.now() - 3_600_000);
  await db.update(schema.posts).set({ updatedAt: before }).where(eq(schema.posts.id, first.id));

  const result = await withdraw.withdrawImage(withdrawing(media), editor, { postId: first.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.deepEqual(result, { status: 'ok', republish: false });
  assert.deepEqual([...storage.objects.keys()].filter((key) => key.includes(asset.id)), []);
  assert.equal(stagedKeys(storage).filter((key) => key.includes(kept.id)).length, 4, 'another picture is untouched');

  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.notEqual(row.deletedAt, null);
  const [one, two] = await Promise.all([first, second].map(async (post) => (await db.select().from(schema.posts).where(eq(schema.posts.id, post.id)))[0]));
  assert.deepEqual(one.body.content.filter((node) => node.type === 'image').map((node) => node.attrs.mediaId), [kept.id]);
  assert.deepEqual(two.body.content.filter((node) => node.type === 'image'), []);
  assert.equal(two.coverMediaId, null);
  assert.equal(one.updatedAt > before, true, 'the draft moved on, so an open editor sees a conflict instead of saving the picture back');

  const events = await db.select().from(schema.auditEvents).where(and(eq(schema.auditEvents.action, 'media.withdraw'), eq(schema.auditEvents.entityId, asset.id)));
  assert.equal(events.length, 1);
  assert.equal(events[0].entityType, 'media');
  assert.equal(events[0].entityId, asset.id);
  assert.equal(events[0].actorUserId, editor.userId);
  assert.deepEqual(Object.keys(events[0].data).sort(), ['postIds', 'reason']);
  assert.equal(events[0].data.reason, 'consent_withdrawn');
  assert.deepEqual([...events[0].data.postIds].sort(), [first.id, second.id].sort());
});

test('a published post that showed the image keeps its revision but loses the bytes, its share card and its cache, and has to be published again', async () => {
  const { storage, purge, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer, people: true });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id), coverMediaId: asset.id });
  await promote(media, [asset.id]);
  const card = 'og/post-card/abc123.jpg';
  await storage.put(card, new Uint8Array([1, 2, 3]), 'image/jpeg', 'public, max-age=31536000, immutable');
  const revision = await publishPost(db, post);
  await db.update(schema.posts).set({ ogImageKey: card }).where(eq(schema.posts.id, post.id));
  const invalidated = [];

  const result = await withdraw.withdrawImage(withdrawing(media, { invalidate: (tags) => invalidated.push(...tags) }), editor, { postId: post.id, mediaId: asset.id, reason: 'people_presence' });
  assert.deepEqual(result, { status: 'ok', republish: true });
  assert.deepEqual([...storage.objects.keys()], [], 'public copies, private variants and the share card drawn over the cover are all gone');
  const flat = purge.calls.flat();
  assert.equal(flat.includes(card), true, 'the card is purged');
  assert.equal(publicKeysOf(asset).every((key) => flat.includes(key)), true, 'and so are the picture\'s public copies');
  const [after] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
  assert.equal(after.ogImageKey, null);
  assert.equal(after.coverMediaId, null);
  assert.equal(after.status, 'published', 'the post stays up; the next publish writes a revision without the picture');
  assert.equal(after.publishedRevisionId, revision.id);
  assert.equal(invalidated.length > 0, true, 'the cached page is read again');
});

test('a withdrawn cover leaves every list that shows its post, before the storage is asked for anything', async () => {
  const { storage, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, coverMediaId: asset.id });
  await promote(media, [asset.id]);
  await publishPost(db, post);
  const authorId = randomUUID();
  const termIds = [randomUUID(), randomUUID()];
  await db.insert(schema.authors).values({ id: authorId, handle: `lists-${authorId.slice(0, 8)}`, displayName: 'Lena Brook' });
  await db.insert(schema.postAuthors).values({ postId: post.id, authorId, position: 0 });
  await db.insert(schema.terms).values([{ id: termIds[0], kind: 'topic' }, { id: termIds[1], kind: 'territory', divipolaCode: '63' }]);
  await db.insert(schema.postTerms).values(termIds.map((termId) => ({ postId: post.id, termId })));

  const order = [];
  const watched = { ...media, process: async (rows) => (order.push('storage'), media.process(rows)) };
  const result = await withdraw.withdrawImage(withdrawing(watched, { invalidate: (tags) => order.push(tags) }), editor, { postId: post.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.deepEqual(result, { status: 'ok', republish: true });
  assert.equal(order.length, 2);
  assert.equal(order[1], 'storage');
  // The index and the related posts; the post; its author's list; its topic's and its territory's (modules/reader/server.ts tags each list with one of these)
  assert.deepEqual([...order[0]].sort(), ['blog:list', 'blog:feed', 'blog:sitemap', 'blog:slugs', `post:${post.id}`, `author-posts:${authorId}`, ...termIds.map((id) => `term-posts:${id}`)].sort());
});

test('a post that does not show the image cannot be used to withdraw it', async () => {
  const { storage, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const unrelated = await makePost(db, { createdBy: writer });
  const result = await withdraw.withdrawImage(withdrawing(media), editor, { postId: unrelated.id, mediaId: asset.id, reason: 'other' });
  assert.deepEqual(result, { status: 'error', error: 'notFound' });
  assert.equal(stagedKeys(storage).length, 4);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.equal(row.deletedAt, null);
});

test('a withdrawal commits even when storage is down: it is queued, and the retry removes the bytes', async () => {
  const { storage, media, time } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id) });
  storage.failDeletes(true);

  const result = await withdraw.withdrawImage(withdrawing(media), editor, { postId: post.id, mediaId: asset.id, reason: 'other' });
  assert.deepEqual(result, { status: 'ok', republish: false, warning: 'cleanup' });
  const [draft] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
  assert.equal(draft.body.content.some((node) => node.type === 'image'), false, 'the draft no longer shows it');
  assert.equal((await db.select().from(schema.auditEvents).where(and(eq(schema.auditEvents.action, 'media.withdraw'), eq(schema.auditEvents.entityId, asset.id)))).length, 1);
  assert.equal(stagedKeys(storage).length, 4, 'the bytes are still there');
  assert.equal((await pending()).length, 1, 'and so is the row that will remove them');

  storage.failDeletes(false);
  time.advance(10 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true });
  assert.deepEqual([...storage.objects.keys()], []);
});

test('a CDN that does not answer is reported, not hidden, and the withdrawal still stands', async () => {
  const { storage, purge, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id), coverMediaId: asset.id });
  const card = 'og/post-card/def456.jpg';
  await storage.put(card, new Uint8Array([1]), 'image/jpeg', 'public');
  await db.update(schema.posts).set({ ogImageKey: card }).where(eq(schema.posts.id, post.id));
  purge.failing = true;
  const result = await withdraw.withdrawImage(withdrawing(media), editor, { postId: post.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.deepEqual(result, { status: 'ok', republish: false, warning: 'cleanup' });
  assert.deepEqual([...storage.objects.keys()], []);
  assert.equal((await pending()).length, 1, 'the purge is still owed');
});

test('what leaves with an account is the uploads that no published post shows, and only that person\'s', async () => {
  const { storage, media } = setup();
  const leaving = await makeUser(db);
  const staying = await makeUser(db);
  const draftOnly = await makeUpload(db, storage, { owner: leaving });
  const published = await makeUpload(db, storage, { owner: leaving });
  const theirs = await makeUpload(db, storage, { owner: staying });
  const erased = await makeUpload(db, storage, { owner: leaving });
  await db.update(schema.mediaAssets).set({ deletedAt: new Date() }).where(eq(schema.mediaAssets.id, erased.id));
  await promote(media, [published.id]);
  await publishPost(db, await makePost(db, { createdBy: leaving, body: bodyWith(published.id) }));

  const owned = await media.uploadsOf(db, leaving.userId);
  assert.deepEqual(owned.sort(), [draftOnly.id, published.id].sort());
  assert.deepEqual(await media.unshown(db, owned), [draftOnly.id]);
  assert.deepEqual(await media.uploadsOf(db, staying.userId), [theirs.id]);
});

test('an account\'s unpublished uploads are tombstoned and queued with the drafts cleaned in one transaction, and a published picture stays', async () => {
  const { storage, media } = setup();
  const leaving = await makeUser(db);
  const draftOnly = await makeUpload(db, storage, { owner: leaving });
  const published = await makeUpload(db, storage, { owner: leaving });
  await promote(media, [published.id]);
  const draft = await makePost(db, { createdBy: leaving, body: bodyWith(draftOnly.id), coverMediaId: draftOnly.id });
  const live = await makePost(db, { createdBy: leaving, body: bodyWith(published.id) });
  await publishPost(db, live);

  const queued = await withdraw.discardAccountUploads(db, media, leaving.userId);
  assert.equal(queued.length, 1);
  assert.equal((await pending()).length, 1, 'queued before anything is deleted');
  assert.equal(stagedKeys(storage).filter((key) => key.includes(draftOnly.id)).length, 4);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, draftOnly.id));
  assert.notEqual(row.deletedAt, null);
  const [kept] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, published.id));
  assert.equal(kept.deletedAt, null, 'what a published post shows stays: its byline outlives the account');
  const [after] = await db.select().from(schema.posts).where(eq(schema.posts.id, draft.id));
  assert.equal(after.coverMediaId, null);
  assert.equal(after.body.content.some((node) => node.type === 'image'), false);

  assert.deepEqual(await media.process(queued), { settled: true });
  assert.deepEqual([...storage.objects.keys()].filter((key) => key.includes(draftOnly.id)), []);
  assert.equal(publicKeys(storage).length, 4, 'the published picture keeps its copies');
});

test('if queueing an account\'s uploads fails, nothing is tombstoned, queued or changed, so the account can be left alone', async () => {
  const { storage, media } = setup();
  const leaving = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner: leaving });
  const draft = await makePost(db, { createdBy: leaving, body: bodyWith(asset.id), coverMediaId: asset.id });
  const failing = { ...media, eraseIn: async (tx, ids, extra) => (await media.eraseIn(tx, ids, extra), Promise.reject(new Error('the database went away'))) };

  await assert.rejects(withdraw.discardAccountUploads(db, failing, leaving.userId), /the database went away/);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.equal(row.deletedAt, null);
  assert.deepEqual(await pending(), []);
  const [after] = await db.select().from(schema.posts).where(eq(schema.posts.id, draft.id));
  assert.equal(after.coverMediaId, asset.id);
  assert.equal(stagedKeys(storage).length, 4);
});

test('if deleting the objects fails after the account\'s uploads were queued, the rows stay for the retry', async () => {
  const { storage, media, time } = setup();
  const leaving = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner: leaving });
  await makePost(db, { createdBy: leaving, body: bodyWith(asset.id) });
  const queued = await withdraw.discardAccountUploads(db, media, leaving.userId);
  storage.failDeletes(true);
  assert.deepEqual(await media.process(queued), { settled: false });
  assert.equal((await pending()).length, 1);
  assert.equal(stagedKeys(storage).length, 4);

  storage.failDeletes(false);
  time.advance(10 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true });
  assert.deepEqual([...storage.objects.keys()], []);
});

test('the queue holds keys, ids and codes, and nothing a person wrote', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner, alt: 'Alt text that names a child' });
  storage.failDeletes(true);
  await erase(media, [asset.id]);
  const rows = await pending();
  assert.equal(rows.length > 0, true);
  for (const row of rows) {
    const text = JSON.stringify(row);
    assert.equal(text.includes('Alt text'), false);
    assert.equal(text.includes('example.test'), false);
    assert.match(row.lastError ?? 'none', /^(storage:\d+|purge:[A-Za-z]+(:\d+)?|none)$/);
  }
});

test('a guard row is not due for a while: the retry skips it, and runs it once its publish has had every chance to finish', async () => {
  const { storage, media, time } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await media.promote(db, [asset.id]);
  const guard = await media.guard([asset.id]);
  assert.notEqual(guard, null);

  assert.deepEqual(await media.processPending(), { rows: 0, settled: true }, 'a publish that is still running is not interrupted');
  time.advance(14 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 0, settled: true });
  time.advance(2 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true }, 'one that was left behind is cleaned up');
  assert.deepEqual(publicKeys(storage), [], 'the copies nobody shows are removed');
});

test('a publish whose guard was already taken by a cleanup stops before it copies anything', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  const guard = await media.guard([asset.id]);
  assert.deepEqual(await media.process([guard]), { settled: true });

  await assert.rejects(promote(media, [asset.id], guard), { name: 'GuardLost' });
  assert.deepEqual(publicKeys(storage), []);
});

test('a cleanup that reaches the guard while its publish copies leaves what the publish copied (PGlite queues it until the commit; on Postgres processOne skips the locked row)', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  const guard = await media.guard([asset.id]);
  let cleanup;
  const put = storage.put;
  storage.put = async (...args) => {
    cleanup ??= media.process([guard]);

    return put(...args);
  };

  await promote(media, [asset.id], guard);
  storage.put = put;
  assert.deepEqual(await cleanup, { settled: true });
  assert.equal(publicKeys(storage).length, 4, 'the publish keeps what it copied: the guard was its own');
  assert.deepEqual(await pending(), []);
});

const publishedWithCard = async (storage, media, { cover = null } = {}) => {
  const owner = await makeUser(db);
  const post = await makePost(db, { createdBy: owner, body: bodyWith(), coverMediaId: cover?.id ?? null });
  const revision = await publishPost(db, post);
  const key = `og/${post.id}/aaaaaaaaaaaaaaaa.jpg`;
  await storage.put(key, new Uint8Array([1]), 'image/jpeg', 'public');
  const guardId = await media.guard([], [key]);

  return { owner, post, revision, key, guardId };
};
const store = (media, made, extra = {}) =>
  db.transaction((tx) => cardStore.storeCard(tx, media, { postId: made.post.id, revisionId: made.revision.id, coverMediaId: made.post.coverMediaId, cardKey: made.key, guardId: made.guardId, ...extra }));
const cardOf = async (post) => (await db.select({ key: schema.posts.ogImageKey }).from(schema.posts).where(eq(schema.posts.id, post.id)))[0].key;

test('a share card is written down before its object, stored when the post is still the one that was published, and the guard goes with it', async () => {
  const { storage, purge, media } = setup();
  const made = await publishedWithCard(storage, media);
  const [guard] = await pending();
  assert.equal(guard.reason, 'publish_guard');
  assert.deepEqual([...guard.objectKeys], [made.key]);

  assert.deepEqual(await store(media, made), []);
  assert.equal(await cardOf(made.post), made.key);
  assert.deepEqual(await pending(), []);
  assert.equal(storage.objects.has(made.key), true);
  assert.deepEqual(purge.calls, []);
});

test('the card it replaces is queued in the transaction that points the post at the new one', async () => {
  const { storage, purge, media } = setup();
  const made = await publishedWithCard(storage, media);
  const old = `og/${made.post.id}/0000000000000000.jpg`;
  await storage.put(old, new Uint8Array([2]), 'image/jpeg', 'public');
  await db.update(schema.posts).set({ ogImageKey: old }).where(eq(schema.posts.id, made.post.id));

  const rows = await store(media, made);
  assert.equal(rows.length, 1);
  assert.equal(await cardOf(made.post), made.key);
  assert.deepEqual(await media.process(rows), { settled: true });
  assert.equal(storage.objects.has(old), false);
  assert.equal(storage.objects.has(made.key), true);
  assert.deepEqual(purge.calls.flat(), [old]);
});

test('a card for a post that was unpublished, or published again, while it was drawn is queued, not stored', async () => {
  const { storage, purge, media } = setup();
  const unpublished = await publishedWithCard(storage, media);
  await db.update(schema.posts).set({ status: 'unpublished', publishedRevisionId: null }).where(eq(schema.posts.id, unpublished.post.id));
  const rows = await store(media, unpublished);
  assert.equal(await cardOf(unpublished.post), null);
  assert.deepEqual(await media.process(rows), { settled: true });
  assert.equal(storage.objects.has(unpublished.key), false, 'nothing keeps an object no post points at');

  const republished = await publishedWithCard(storage, media);
  await publishPost(db, republished.post);
  const more = await store(media, republished);
  assert.equal(await cardOf(republished.post), null, 'the newer publish draws its own card');
  assert.deepEqual(await media.process(more), { settled: true });
  assert.equal(storage.objects.has(republished.key), false);
  assert.deepEqual(await pending(), []);
  assert.deepEqual(purge.calls.flat().sort(), [republished.key, unpublished.key].sort());
});

test('a card drawn over a cover that was withdrawn meanwhile is queued, not stored; the draft\'s own cover moving on does not matter', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const cover = await makeUpload(db, storage, { owner });
  const made = await publishedWithCard(storage, media, { cover });

  await db.update(schema.posts).set({ coverMediaId: null }).where(eq(schema.posts.id, made.post.id));
  const [before] = await db.select({ at: schema.posts.updatedAt }).from(schema.posts).where(eq(schema.posts.id, made.post.id));
  await store(media, made);
  assert.equal(await cardOf(made.post), made.key, 'readers see the revision, not the draft');
  const [after] = await db.select({ at: schema.posts.updatedAt }).from(schema.posts).where(eq(schema.posts.id, made.post.id));
  assert.deepEqual(after.at, before.at, 'the version of a writer who is still typing does not move');

  const second = await publishedWithCard(storage, media, { cover });
  await db.transaction((tx) => media.eraseIn(tx, [cover.id]));
  const withdrawn = await store(media, second);
  assert.equal(await cardOf(second.post), null, 'a cover that was withdrawn');
  await media.process(withdrawn);
  assert.equal(storage.objects.has(second.key), false);
});

test('a withdrawal that comes after the card was stored takes the card with it', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const cover = await makeUpload(db, storage, { owner, people: true });
  const made = await publishedWithCard(storage, media, { cover });
  await store(media, made);
  assert.equal(await cardOf(made.post), made.key);

  const result = await withdraw.withdrawImage(withdrawing(media), editor, { postId: made.post.id, mediaId: cover.id, reason: 'consent_withdrawn' });
  assert.equal(result.status, 'ok');
  assert.equal(storage.objects.has(made.key), false);
  assert.equal(await cardOf(made.post), null);
});

const pendingUpload = async (storage, owner) => {
  const id = randomUUID();
  await db.insert(schema.mediaAssets).values({ id, ownerUserId: owner.userId, kind: 'upload', status: 'pending', originalKey: `uploads/${id}.jpg` });
  await storage.put(`uploads/${id}.jpg`, new Uint8Array([1]), 'image/jpeg', 'private, no-store');

  return id;
};
const processedVariants = [640, 1280].flatMap((width) => ['webp', 'jpeg'].map((format) => ({ width, height: width / 2, format, contentType: `image/${format}`, bytes: new Uint8Array([width % 251, 7]) })));
const staging = (media, storage, id, extra = {}) => ({
  storage,
  media: { guard: media.guard, process: media.process },
  complete: (written, guardId) => uploads.completeUpload(id, { variants: written, width: 1280, height: 640, contentHash: 'abc', alt: 'A hill', peoplePresence: 'none', authorizationRef: null }, { database: db, guardId }),
  cacheControl: 'private, no-store',
  ...extra,
});
const stagedOf = (storage, id) => [...storage.objects.keys()].filter((key) => key.startsWith(`staged/${id}/`));

test('an upload that is staged is recorded and its guard row goes with it, in the same transaction', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const id = await pendingUpload(storage, owner);
  assert.notEqual(await uploads.claimPendingUpload(id, owner.userId, db), undefined);

  const written = await stage.stageVariants(staging(media, storage, id), id, processedVariants);
  assert.equal(written.length, 4);
  assert.equal(stagedOf(storage, id).length, 4);
  assert.deepEqual(await pending(), [], 'nothing is owed: the objects are the asset\'s');
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id));
  assert.equal(row.status, 'ready');
  assert.equal(row.variants.length, 4);
});

test('a put that fails midway leaves no written key behind: every one is queued and deleted, and the asset is not ready', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const id = await pendingUpload(storage, owner);
  await uploads.claimPendingUpload(id, owner.userId, db);
  const put = storage.put;
  let calls = 0;
  storage.put = async (...args) => {
    calls += 1;
    if (calls === 3) throw new Error('storage down');

    return put(...args);
  };

  await assert.rejects(stage.stageVariants(staging(media, storage, id), id, processedVariants), /storage down/);
  assert.equal(calls, 4, 'every put was waited for before anything was decided');
  assert.deepEqual(stagedOf(storage, id), [], 'every key that was written is deleted');
  assert.deepEqual(await pending(), []);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id));
  assert.deepEqual([row.status, row.variants], ['processing', []]);
});

test('a crash after the puts leaves the keys queued, not due for a while, and the retry then deletes them', async () => {
  const { storage, media, time } = setup();
  const owner = await makeUser(db);
  const id = await pendingUpload(storage, owner);
  await uploads.claimPendingUpload(id, owner.userId, db);
  const dying = { ...media, process: async () => ({ settled: false }) };
  await assert.rejects(stage.stageVariants(staging(media, storage, id, { media: { guard: media.guard, process: dying.process }, complete: async () => Promise.reject(new Error('the server died')) }), id, processedVariants), /died/);
  assert.equal(stagedOf(storage, id).length, 4, 'the objects exist');
  const [guard] = await pending();
  assert.equal(guard.reason, 'publish_guard');
  assert.deepEqual([...guard.objectKeys].sort(), stagedOf(storage, id).sort(), 'and a row names every one of them');

  assert.deepEqual(await media.processPending(), { rows: 0, settled: true }, 'an upload still running is not interrupted');
  time.advance(16 * 60_000);
  assert.deepEqual(await media.processPending(), { rows: 1, settled: true });
  assert.deepEqual(stagedOf(storage, id), []);
});

test('an upload erased before it is claimed cannot be claimed, and one erased while it is processed is not completed and leaves nothing behind', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const early = await pendingUpload(storage, owner);
  await erase(media, [early]);
  assert.equal(await uploads.claimPendingUpload(early, owner.userId, db), undefined, 'erased before it was claimed');
  assert.deepEqual([...storage.objects.keys()].filter((key) => key.includes(early)), [], 'and its original went with the erase');

  // Claimed and being processed: the account is erased while the variants are written
  const late = await pendingUpload(storage, owner);
  assert.notEqual(await uploads.claimPendingUpload(late, owner.userId, db), undefined);
  const put = storage.put;
  let erased;
  storage.put = async (...args) => {
    erased ??= erase(media, [late]);

    return put(...args);
  };
  assert.equal(await stage.stageVariants(staging(media, storage, late), late, processedVariants), null, 'a tombstone is not completed');
  storage.put = put;
  await erased;
  assert.deepEqual([...storage.objects.keys()].filter((key) => key.includes(late)), [], 'what it wrote is gone, and so is the original');
  assert.deepEqual(await pending(), []);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, late));
  assert.notEqual(row.deletedAt, null);
  assert.deepEqual(row.variants, []);
});
