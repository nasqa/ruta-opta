import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import './support/next-resolution.mjs';
import { bodyWith, makeAuthor, makePost, makeUpload, makeUser, memoryStorage, openDatabase, publishPost, recordingPurge, world } from './support/media-world.mjs';

const blog = join(import.meta.dirname, '../apps/blog/src');
const { schema, lifecycle, preview, withdraw, variants } = world;
const { createCloudflareCachePurge, urlsPerCall } = await import(join(blog, 'shared/adapters/cache-purge-cloudflare.ts'));
const { createStandInCachePurge } = await import(join(blog, 'shared/adapters/cache-purge-stand-in.ts'));
const { selectCachePurge } = await import(join(blog, 'shared/adapters/cache-purge-select.ts'));
const { createStandInStorage } = await import(join(blog, 'shared/adapters/storage-stand-in.ts'));
const { bodyHasImage } = await import(join(blog, 'shared/db/media-refs.ts'));
const { parseEnv } = await import(join(blog, 'shared/env.ts'));
const { removeImages } = await import(join(blog, 'modules/editor/body-images.ts'));

const { db } = await openDatabase();
const setup = () => {
  const storage = memoryStorage();
  const purge = recordingPurge();

  return { storage, purge, media: lifecycle.createMediaLifecycle({ db, storage, purge }) };
};
const publicKeys = (storage) => [...storage.objects.keys()].filter((key) => key.startsWith('media/')).sort();
const stagedKeys = (storage) => [...storage.objects.keys()].filter((key) => key.startsWith('staged/')).sort();

test('an upload is staged under a private key, and its public key is the same path under media/', () => {
  const id = '0a1b2c3d-0000-4000-8000-000000000001';
  assert.equal(variants.stagedVariantKey(id, 640, 'webp'), `staged/${id}/640.webp`);
  assert.equal(variants.stagedVariantKey(id, 1280, 'jpeg'), `staged/${id}/1280.jpg`);
  assert.equal(variants.publicKeyOf(`staged/${id}/640.webp`), `media/${id}/640.webp`);
  assert.equal(variants.publicKeyOf(`media/${id}/640.webp`), `media/${id}/640.webp`, 'a key that is already public maps to itself');
  assert.deepEqual(variants.keysOfVariant(`staged/${id}/640.webp`).sort(), [`media/${id}/640.webp`, `staged/${id}/640.webp`]);
  assert.deepEqual(variants.keysOfVariant(`media/${id}/640.webp`).sort(), [`media/${id}/640.webp`, `staged/${id}/640.webp`]);
  assert.equal(variants.variantKey(id, 640, 'webp'), `media/${id}/640.webp`);
});

test('staged objects are valid keys that no adapter makes public', async () => {
  const { isPublicKey, isStorageKey } = world.keys;
  assert.equal(isStorageKey('staged/a/640.webp'), true);
  assert.equal(isPublicKey('staged/a/640.webp'), false);
  assert.equal(isPublicKey('media/a/640.webp'), true);
  assert.equal(isStorageKey('private/a'), false);
  assert.equal(isStorageKey('staged/../media/a'), false);

  const dir = await mkdtemp(join(tmpdir(), 'blog-staged-'));
  try {
    const storage = createStandInStorage({ dir, secret: 'stand-in-secret' });
    await storage.put('staged/a/640.webp', new Uint8Array([1]), 'image/webp', 'private, no-store');
    assert.throws(() => storage.publicUrl('staged/a/640.webp'));
    assert.equal(storage.publicUrl('media/a/640.webp'), '/blog-static/standin-media/media/a/640.webp');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the desk names a variant by id and width, and nothing else gets through', () => {
  const id = '0a1b2c3d-0000-4000-8000-000000000001';
  const file = variants.previewFile(id, { width: 1280, format: 'webp' });
  assert.equal(file, `${id}-1280.webp`);
  assert.deepEqual(variants.parsePreviewFile(file), { assetId: id, width: 1280, extension: 'webp' });
  assert.equal(variants.previewFileOfKey(id, `staged/${id}/1280.webp`), file);
  for (const bad of ['', '../x.webp', `${id}-1280.png`, `${id}-1280.webp/..`, `${id.toUpperCase()}-1280.webp`, `${id}-x.webp`, `staged/${id}/1280.webp`]) assert.equal(variants.parsePreviewFile(bad), null, bad);
});

test('the jsonpath finds an image node at any depth and no other kind of node', async () => {
  const { storage } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  const other = await makeUpload(db, storage, { owner });
  const nested = { type: 'doc', content: [{ type: 'blockquote', content: [{ type: 'bulletList', content: [{ type: 'image', attrs: { mediaId: asset.id } }] }] }] };
  const decoy = { type: 'doc', content: [{ type: 'paragraph', attrs: { mediaId: asset.id }, content: [{ type: 'text', text: asset.id }] }] };
  const [withImage, withDecoy, without] = await Promise.all([nested, decoy, bodyWith(other.id)].map((body) => makePost(db, { body })));
  const found = async (mediaId) => (await db.select({ id: schema.posts.id }).from(schema.posts).where(bodyHasImage(schema.posts.body, mediaId))).map((row) => row.id);

  assert.deepEqual(await found(asset.id), [withImage.id], 'only an image node counts, even where the id appears in other places');
  assert.deepEqual(await found(other.id), [without.id]);
  assert.equal(withDecoy.id === withImage.id, false);
});

test('publishing copies the staged variants to public keys and leaves the staged ones where they are', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  assert.deepEqual(publicKeys(storage), [], 'nothing is public before a post that shows the picture is published');
  assert.equal(stagedKeys(storage).length, 4);

  await db.transaction((tx) => media.promote(tx, [asset.id]));
  assert.deepEqual(publicKeys(storage), asset.variants.map((variant) => variants.publicKeyOf(variant.key)).sort());
  assert.equal(stagedKeys(storage).length, 4, 'the private variants stay, so the same post can be published again');
  const copy = storage.objects.get(variants.publicKeyOf(asset.variants[0].key));
  assert.equal(copy.cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(new TextDecoder().decode(copy.body), new TextDecoder().decode(storage.objects.get(asset.variants[0].key).body));
  await db.transaction((tx) => media.promote(tx, [asset.id]));
  assert.equal(publicKeys(storage).length, 4, 'publishing again is the same copy');
});

test('a staged variant that is gone stops the publish, and an upload from before staging has nothing to copy', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await storage.delete(asset.variants[1].key);
  await assert.rejects(db.transaction((tx) => media.promote(tx, [asset.id])), /staged variant is missing/);

  const legacy = await makeUpload(db, storage, { owner, staged: false });
  await db.transaction((tx) => media.promote(tx, [legacy.id]));
  assert.equal(stagedKeys(storage).filter((key) => key.includes(legacy.id)).length, 0);
});

test('only an upload that is ready is promoted, and nothing else is touched', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await db.update(schema.mediaAssets).set({ status: 'processing' }).where(eq(schema.mediaAssets.id, asset.id));
  await db.transaction((tx) => media.promote(tx, [asset.id]));
  assert.deepEqual(publicKeys(storage), []);
});

test('retire removes the public copies and tells the CDN, once, and keeps the private variants', async () => {
  const { storage, purge, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await db.transaction((tx) => media.promote(tx, [asset.id]));

  assert.deepEqual(await media.retire([asset.id]), { settled: true });
  assert.deepEqual(publicKeys(storage), []);
  assert.equal(stagedKeys(storage).length, 4);
  assert.equal(purge.calls.length, 1);
  assert.deepEqual(purge.calls[0].sort(), asset.variants.map((variant) => variants.publicKeyOf(variant.key)).sort());
});

test('retire keeps the copies of a picture another published post still shows, in its body or as its cover', async () => {
  const { storage, purge, media } = setup();
  const owner = await makeUser(db);
  const inBody = await makeUpload(db, storage, { owner });
  const asCover = await makeUpload(db, storage, { owner });
  const alone = await makeUpload(db, storage, { owner });
  await db.transaction((tx) => media.promote(tx, [inBody.id, asCover.id, alone.id]));
  const keeper = await makePost(db, { createdBy: owner, body: bodyWith(inBody.id), coverMediaId: asCover.id });
  await publishPost(db, keeper);

  assert.deepEqual(await media.retire([inBody.id, asCover.id, alone.id]), { settled: true });
  assert.deepEqual(
    publicKeys(storage),
    [...inBody.variants, ...asCover.variants].map((variant) => variants.publicKeyOf(variant.key)).sort(),
    'the picture in a published body and the published cover stay; the one nobody shows is gone',
  );
  assert.equal(purge.calls.length, 1);
  assert.deepEqual(purge.calls[0].sort(), alone.variants.map((variant) => variants.publicKeyOf(variant.key)).sort());
});

test('a post that is no longer published (or deleted) does not keep a picture public', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await db.transaction((tx) => media.promote(tx, [asset.id]));
  const post = await makePost(db, { createdBy: owner, body: bodyWith(asset.id) });
  await publishPost(db, post);
  assert.equal((await media.shown([asset.id])).size, 1);

  await db.update(schema.posts).set({ status: 'unpublished' }).where(eq(schema.posts.id, post.id));
  assert.equal((await media.shown([asset.id])).size, 0);
  await db.update(schema.posts).set({ status: 'published', deletedAt: new Date() }).where(eq(schema.posts.id, post.id));
  assert.equal((await media.shown([asset.id])).size, 0, 'a deleted post shows nothing');
});

test('retire says it did not finish when an object or the purge fails, and never throws', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await db.transaction((tx) => media.promote(tx, [asset.id]));
  storage.failDeletes(true);
  assert.deepEqual(await media.retire([asset.id]), { settled: false });
  storage.failDeletes(false);

  const failing = lifecycle.createMediaLifecycle({ db, storage, purge: async () => {
      throw new Error('Cloudflare is down');
    },
  });
  assert.deepEqual(await failing.retire([asset.id]), { settled: false }, 'the objects went, the CDN still holds them');
  assert.deepEqual(publicKeys(storage), []);
});

test('erasing removes every variant, public and private, and the original, and marks the row', async () => {
  const { storage, purge, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  await storage.put('uploads/leftover.png', new Uint8Array([1]), 'image/png', 'private, no-store');
  await db.update(schema.mediaAssets).set({ originalKey: 'uploads/leftover.png' }).where(eq(schema.mediaAssets.id, asset.id));
  await db.transaction((tx) => media.promote(tx, [asset.id]));

  assert.deepEqual(await media.erase([asset.id]), { settled: true });
  assert.deepEqual([...storage.objects.keys()], []);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.notEqual(row.deletedAt, null);
  assert.deepEqual(row.variants, []);
  assert.equal(row.originalKey, null);
  assert.equal(row.authorizationRef, null, 'the row keeps no reference to a person-bearing document');
  assert.equal(purge.calls.length, 1, 'the public copies are purged from the CDN');
  assert.equal(purge.calls[0].every((key) => key.startsWith('media/')), true);
});

test('an erase that cannot remove an object throws and leaves the row, so asking again finishes it', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  storage.failDeletes(true);
  await assert.rejects(media.erase([asset.id]), /could not be removed/);
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.equal(row.deletedAt, null);
  assert.equal(row.variants.length, 4);

  storage.failDeletes(false);
  await media.erase([asset.id]);
  assert.deepEqual([...storage.objects.keys()], []);
  await media.erase([asset.id]);
});

test('an upload from before staging is erased from its public keys too', async () => {
  const { storage, media } = setup();
  const owner = await makeUser(db);
  const legacy = await makeUpload(db, storage, { owner, staged: false });
  assert.equal(publicKeys(storage).length, 4);
  await media.erase([legacy.id]);
  assert.deepEqual([...storage.objects.keys()], []);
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
  await db.transaction((tx) => media.promote(tx, [published.id]));
  await publishPost(db, await makePost(db, { createdBy: leaving, body: bodyWith(published.id) }));

  assert.deepEqual(await media.unpublishedUploadsOf(leaving.userId), [draftOnly.id]);
  assert.deepEqual(await media.unpublishedUploadsOf(staying.userId), [theirs.id]);
});

test('the preview serves a variant to the owner, to editors, and to the post\'s own writers, and to nobody else', async () => {
  const { storage } = setup();
  const reads = (actor, postId, file) => preview.readPreview({ db, storage }, actor, postId, file);
  const owner = await makeUser(db);
  const { actor: coauthor } = await makeAuthor(db, await makeUser(db));
  const bystander = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const reader = await makeUser(db, 'reader');
  const post = await makePost(db, { createdBy: owner, authorIds: [coauthor.authorId] });
  const asset = await makeUpload(db, storage, { owner, postId: post.id });
  const file = variants.previewFile(asset.id, { width: 1280, format: 'webp' });

  assert.deepEqual(await reads(owner, post.id, file), { bytes: new TextEncoder().encode('webp-1280'), contentType: 'image/webp' });
  assert.equal((await reads(owner, post.id, variants.previewFile(asset.id, { width: 640, format: 'jpeg' }))).contentType, 'image/jpeg');
  assert.notEqual(await reads(editor, post.id, file), null, 'an editor reviews every post');
  assert.notEqual(await reads(coauthor, post.id, file), null, 'a listed author reads the pictures of their post');
  assert.equal(await reads(bystander, post.id, file), null, 'another contributor does not');
  assert.equal(await reads(reader, post.id, file), null, 'a reader does not');
  assert.equal(await reads(null, post.id, file), null, 'nobody signed out does');
});

test('the preview does not serve what is not there, is deleted, is not ready, or was asked for by another name', async () => {
  const { storage } = setup();
  const owner = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner });
  const reads = (file) => preview.readPreview({ db, storage }, owner, asset.postId ?? '00000000-0000-4000-8000-000000000000', file);
  const real = variants.previewFile(asset.id, { width: 1280, format: 'webp' });

  assert.notEqual(await reads(real), null);
  assert.equal(await reads(variants.previewFile(asset.id, { width: 999, format: 'webp' })), null, 'a width the row does not list');
  assert.equal(await reads(`${asset.id}-1280.png`), null);
  assert.equal(await reads(`${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}-1280.webp`), null, 'an asset that does not exist');
  await db.update(schema.mediaAssets).set({ status: 'processing' }).where(eq(schema.mediaAssets.id, asset.id));
  assert.equal(await reads(real), null);
  await db.update(schema.mediaAssets).set({ status: 'ready', deletedAt: new Date() }).where(eq(schema.mediaAssets.id, asset.id));
  assert.equal(await reads(real), null);
});

test('an upload that belongs to another post is not read through this one', async () => {
  const { storage } = setup();
  const author = await makeUser(db);
  const another = await makeUser(db);
  const hers = await makePost(db, { createdBy: another });
  const mine = await makePost(db, { createdBy: author });
  const asset = await makeUpload(db, storage, { owner: another, postId: hers.id });
  const file = variants.previewFile(asset.id, { width: 1280, format: 'webp' });
  assert.equal(await preview.readPreview({ db, storage }, author, mine.id, file), null);
  assert.notEqual(await preview.readPreview({ db, storage }, another, hers.id, file), null);
});

const tags = () => {
  const invalidated = [];

  return { invalidated, invalidate: (list) => void invalidated.push(...list) };
};
const withdrawer = ({ storage, purge, media, extra = {} }) => ({ db, media, storage, purge, ...tags(), ...extra });

test('only an editor withdraws an image', async () => {
  const { storage, purge, media } = setup();
  const writer = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id) });
  const result = await withdraw.withdrawImage(withdrawer({ storage, purge, media }), writer, { postId: post.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.deepEqual(result, { status: 'error', error: 'forbidden' });
  assert.equal(stagedKeys(storage).length, 4, 'nothing was removed');
});

test('withdrawing an image removes its bytes, its row\'s keys and its place in every draft, and says why in the audit trail', async () => {
  const { storage, purge, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer, people: true });
  const kept = await makeUpload(db, storage, { owner: writer });
  const first = await makePost(db, { createdBy: writer, body: bodyWith(kept.id, asset.id) });
  const second = await makePost(db, { createdBy: writer, body: bodyWith(asset.id), coverMediaId: asset.id });
  const before = (await db.select({ updatedAt: schema.posts.updatedAt }).from(schema.posts).where(eq(schema.posts.id, first.id)))[0].updatedAt;

  const result = await withdraw.withdrawImage(withdrawer({ storage, purge, media }), editor, { postId: first.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.deepEqual(result, { status: 'ok', republish: false });
  assert.deepEqual([...storage.objects.keys()].filter((key) => key.includes(asset.id)), []);
  assert.equal(stagedKeys(storage).filter((key) => key.includes(kept.id)).length, 4, 'another picture is untouched');

  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  assert.notEqual(row.deletedAt, null);
  assert.deepEqual(row.variants, []);
  const [one, two] = await Promise.all([first, second].map(async (post) => (await db.select().from(schema.posts).where(eq(schema.posts.id, post.id)))[0]));
  assert.deepEqual(one.body.content.filter((node) => node.type === 'image').map((node) => node.attrs.mediaId), [kept.id]);
  assert.deepEqual(two.body.content.filter((node) => node.type === 'image'), []);
  assert.equal(two.coverMediaId, null);
  assert.equal(one.updatedAt > before, true, 'the draft moved on, so an open editor sees a conflict instead of saving the picture back');

  const events = await db.select().from(schema.auditEvents).where(eq(schema.auditEvents.action, 'media.withdraw'));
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
  await db.transaction((tx) => media.promote(tx, [asset.id]));
  const card = 'og/post-card/abc123.jpg';
  await storage.put(card, new Uint8Array([1, 2, 3]), 'image/jpeg', 'public, max-age=31536000, immutable');
  const revision = await publishPost(db, post);
  await db.update(schema.posts).set({ ogImageKey: card }).where(eq(schema.posts.id, post.id));
  const deps = withdrawer({ storage, purge, media });

  const result = await withdraw.withdrawImage(deps, editor, { postId: post.id, mediaId: asset.id, reason: 'people_presence' });
  assert.deepEqual(result, { status: 'ok', republish: true });
  assert.deepEqual([...storage.objects.keys()], [], 'public copies, private variants and the share card drawn over the cover are all gone');
  const flat = purge.calls.flat();
  assert.equal(flat.includes(card), true, 'the card is purged');
  assert.equal(asset.variants.every((variant) => flat.includes(variants.publicKeyOf(variant.key))), true, 'and so are the picture\'s public copies');
  const [after] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
  assert.equal(after.ogImageKey, null);
  assert.equal(after.coverMediaId, null);
  assert.equal(after.status, 'published', 'the post stays up; the next publish writes a revision without the picture');
  assert.equal(after.publishedRevisionId, revision.id);
  assert.equal(deps.invalidated.includes(`post:${post.id}`), true, 'the cached page is read again');
  assert.equal(deps.invalidated.includes('blog:list'), true);
});

test('a post that does not show the image cannot be used to withdraw it', async () => {
  const { storage, purge, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const unrelated = await makePost(db, { createdBy: writer });
  const result = await withdraw.withdrawImage(withdrawer({ storage, purge, media }), editor, { postId: unrelated.id, mediaId: asset.id, reason: 'other' });
  assert.deepEqual(result, { status: 'error', error: 'notFound' });
  assert.equal(stagedKeys(storage).length, 4);
});

test('a withdrawal that cannot remove the bytes changes nothing, and asking again finishes it', async () => {
  const { storage, purge, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id) });
  storage.failDeletes(true);
  const failed = await withdraw.withdrawImage(withdrawer({ storage, purge, media }), editor, { postId: post.id, mediaId: asset.id, reason: 'other' });
  assert.deepEqual(failed, { status: 'error', error: 'unavailable' });
  const [draft] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
  assert.equal(draft.body.content.some((node) => node.type === 'image'), true, 'the reference is still there, so the person is not left with a post that points at nothing');
  assert.equal((await db.select().from(schema.auditEvents).where(and(eq(schema.auditEvents.action, 'media.withdraw'), eq(schema.auditEvents.entityId, asset.id)))).length, 0);

  storage.failDeletes(false);
  assert.equal((await withdraw.withdrawImage(withdrawer({ storage, purge, media }), editor, { postId: post.id, mediaId: asset.id, reason: 'other' })).status, 'ok');
});

test('a CDN that does not answer is reported, not hidden, and the withdrawal still stands', async () => {
  const { storage, media } = setup();
  const writer = await makeUser(db);
  const editor = await makeUser(db, 'editor');
  const asset = await makeUpload(db, storage, { owner: writer });
  const post = await makePost(db, { createdBy: writer, body: bodyWith(asset.id), coverMediaId: asset.id });
  const card = 'og/post-card/def456.jpg';
  await storage.put(card, new Uint8Array([1]), 'image/jpeg', 'public');
  await db.update(schema.posts).set({ ogImageKey: card }).where(eq(schema.posts.id, post.id));
  const failingPurge = async () => {
    throw new Error('Cloudflare is down');
  };
  const result = await withdraw.withdrawImage(withdrawer({ storage, purge: failingPurge, media }), editor, { postId: post.id, mediaId: asset.id, reason: 'consent_withdrawn' });
  assert.deepEqual(result, { status: 'ok', republish: false, warning: 'cleanup' });
  assert.deepEqual([...storage.objects.keys()], []);
});

test('an account\'s pictures come out of the drafts that used them', async () => {
  const { storage, purge, media } = setup();
  const leaving = await makeUser(db);
  const asset = await makeUpload(db, storage, { owner: leaving });
  const post = await makePost(db, { createdBy: leaving, body: bodyWith(asset.id), coverMediaId: asset.id });
  await media.erase(await media.unpublishedUploadsOf(leaving.userId));
  await withdraw.clearMediaFromDrafts(db, [asset.id]);

  assert.deepEqual([...storage.objects.keys()], []);
  const [after] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
  assert.equal(after.coverMediaId, null);
  assert.equal(after.body.content.some((node) => node.type === 'image'), false);
  assert.equal(purge.calls.flat().length, 4, 'the CDN is told anyway: a copy a past purge missed would otherwise outlive the account');
});

test('removing images keeps everything else in the body, at any depth', () => {
  const body = { type: 'doc', content: [{ type: 'blockquote', content: [{ type: 'image', attrs: { mediaId: 'a' } }, { type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }, { type: 'image', attrs: { mediaId: 'b' } }] };
  assert.deepEqual(removeImages(body, new Set(['a'])), { type: 'doc', content: [{ type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }, { type: 'image', attrs: { mediaId: 'b' } }] });
  assert.deepEqual(removeImages({ type: 'doc' }, new Set(['a'])), { type: 'doc' });
});

const zone = 'zone-1';
const respond = (answer) => {
  const calls = [];
  const fetch = async (url, init) => (calls.push({ url, init, body: JSON.parse(init.body) }), answer(calls.length));

  return { calls, fetch };
};
const ok = () => Response.json({ success: true, errors: [], messages: [], result: { id: 'x' } });

test('the Cloudflare purge posts the URLs to the zone with a bearer token and nothing else', async () => {
  const { calls, fetch } = respond(ok);
  const purge = createCloudflareCachePurge({ zoneId: zone, token: 'purge-token', fetch });
  await purge.purgeUrls(['https://media.example.org/media/a/640.webp', 'https://media.example.org/og/p/h.jpg']);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer purge-token');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(calls[0].body, { files: ['https://media.example.org/media/a/640.webp', 'https://media.example.org/og/p/h.jpg'] });
});

test('the Cloudflare purge sends no more than the API takes in one call, and each URL once', async () => {
  const { calls, fetch } = respond(ok);
  const purge = createCloudflareCachePurge({ zoneId: zone, token: 't', fetch });
  const urls = Array.from({ length: urlsPerCall * 2 + 5 }, (_, index) => `https://media.example.org/media/a/${index}.webp`);
  await purge.purgeUrls([...urls, ...urls.slice(0, 10)]);
  assert.deepEqual(calls.map((call) => call.body.files.length), [urlsPerCall, urlsPerCall, 5]);
  assert.equal(urlsPerCall, 100);
  const { calls: none, fetch: unused } = respond(ok);
  await createCloudflareCachePurge({ zoneId: zone, token: 't', fetch: unused }).purgeUrls([]);
  assert.equal(none.length, 0, 'nothing to purge is no call');
});

test('the Cloudflare purge fails on a refusal and on a 200 that says it did not work, and never repeats the token', async () => {
  const refused = respond(() => Response.json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, { status: 403 }));
  await assert.rejects(createCloudflareCachePurge({ zoneId: zone, token: 'purge-token', fetch: refused.fetch }).purgeUrls(['https://media.example.org/media/a.webp']), (error) => {
    assert.match(error.message, /Cloudflare answered 403 \(error 10000\)/);
    assert.equal(error.message.includes('purge-token'), false);
    return true;
  });
  const unaccepted = respond(() => Response.json({ success: false, errors: [{ code: 1016, message: 'could not accept some items' }] }));
  await assert.rejects(createCloudflareCachePurge({ zoneId: zone, token: 't', fetch: unaccepted.fetch }).purgeUrls(['https://media.example.org/media/a.webp']), /answered 200 \(error 1016\)/);
  const garbage = respond(() => new Response('<html>bad gateway</html>', { status: 502 }));
  await assert.rejects(createCloudflareCachePurge({ zoneId: zone, token: 't', fetch: garbage.fetch }).purgeUrls(['https://media.example.org/media/a.webp']), /answered 502/);
});

test('the stand-in purge writes each call to a file the e2e can read, and a call with nothing to purge writes none', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'blog-purge-'));
  try {
    let time = 1_000;
    const purge = createStandInCachePurge(dir, () => (time += 1));
    await purge.purgeUrls([]);
    await purge.purgeUrls(['https://media.example.org/og/a/b.jpg']);
    await purge.purgeUrls(['https://media.example.org/media/c/640.webp', 'https://media.example.org/media/c/1280.webp']);
    const files = (await readdir(join(dir, 'purge'))).sort();
    assert.equal(files.length, 2);
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'purge', files[0]), 'utf8')), { urls: ['https://media.example.org/og/a/b.jpg'] });
    assert.equal(JSON.parse(await readFile(join(dir, 'purge', files[1]), 'utf8')).urls.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the purge adapter is chosen by name, and anything half-configured stops instead of doing nothing', () => {
  assert.equal(typeof selectCachePurge({ CACHE_PURGE_ADAPTER: 'stand-in', STANDIN_DIR: '.standin' }).purgeUrls, 'function');
  assert.equal(typeof selectCachePurge({ CACHE_PURGE_ADAPTER: 'cloudflare', CLOUDFLARE_ZONE_ID: 'z', CLOUDFLARE_PURGE_TOKEN: 't', STANDIN_DIR: '.standin' }).purgeUrls, 'function');
  assert.throws(() => selectCachePurge({ CACHE_PURGE_ADAPTER: 'cloudflare', STANDIN_DIR: '.standin' }), /needs CLOUDFLARE_ZONE_ID and CLOUDFLARE_PURGE_TOKEN/);
  assert.throws(() => selectCachePurge({ CACHE_PURGE_ADAPTER: 'cloudflare', CLOUDFLARE_ZONE_ID: 'z', STANDIN_DIR: '.standin' }), /needs/);
  assert.throws(() => selectCachePurge({ CACHE_PURGE_ADAPTER: 'off', STANDIN_DIR: '.standin' }), /cloudflare or stand-in/);
});

const baseEnv = { AUTH_ALLOWLIST: 'editor@example.test', DATABASE_URL: 'postgres://postgres@127.0.0.1:5433/postgres', BETTER_AUTH_SECRET: 'x'.repeat(32), MAIL_ADAPTER: 'stand-in', CAPTCHA_ADAPTER: 'stand-in', STORAGE_ADAPTER: 'stand-in' };

test('the environment has no default purge adapter, and a Cloudflare one asks for its zone, its token and the media address', () => {
  assert.throws(() => parseEnv(baseEnv), /CACHE_PURGE_ADAPTER/, 'an unset adapter stops the boot');
  assert.throws(() => parseEnv({ ...baseEnv, CACHE_PURGE_ADAPTER: 'off' }), /CACHE_PURGE_ADAPTER/);
  assert.equal(parseEnv({ ...baseEnv, CACHE_PURGE_ADAPTER: 'stand-in' }).CACHE_PURGE_ADAPTER, 'stand-in');
  assert.throws(() => parseEnv({ ...baseEnv, CACHE_PURGE_ADAPTER: 'cloudflare' }), (error) => {
    for (const name of ['CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_PURGE_TOKEN', 'MEDIA_PUBLIC_BASE_URL']) assert.match(error.message, new RegExp(name));
    return true;
  });
  const complete = { ...baseEnv, CACHE_PURGE_ADAPTER: 'cloudflare', CLOUDFLARE_ZONE_ID: 'zone', CLOUDFLARE_PURGE_TOKEN: 'purge-token', MEDIA_PUBLIC_BASE_URL: 'https://media.example.org' };
  assert.equal(parseEnv(complete).CACHE_PURGE_ADAPTER, 'cloudflare');
  assert.throws(() => parseEnv({ ...complete, CLOUDFLARE_PURGE_TOKEN: '' }), (error) => {
    assert.equal(error.message.includes('purge-token'), false, 'the message lists names, never values');
    return true;
  });
});
