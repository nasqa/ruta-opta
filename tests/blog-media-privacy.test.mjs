import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import './support/next-resolution.mjs';
import { bodyWith, makeAuthor, makePost, makeUpload, makeUser, memoryStorage, openDatabase, world } from './support/media-world.mjs';

const blog = join(import.meta.dirname, '../apps/blog/src');
const { schema, preview, variants } = world;
const { CachePurgeError, createCloudflareCachePurge, urlsPerCall } = await import(join(blog, 'shared/adapters/cache-purge-cloudflare.ts'));
const { createStandInCachePurge } = await import(join(blog, 'shared/adapters/cache-purge-stand-in.ts'));
const { selectCachePurge } = await import(join(blog, 'shared/adapters/cache-purge-select.ts'));
const { createStandInStorage } = await import(join(blog, 'shared/adapters/storage-stand-in.ts'));
const { bodyHasImage } = await import(join(blog, 'shared/db/media-refs.ts'));
const { parseEnv } = await import(join(blog, 'shared/env.ts'));
const { removeImages } = await import(join(blog, 'modules/editor/body-images.ts'));

const { db } = await openDatabase();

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
  const storage = memoryStorage();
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

test('the preview serves a variant to the owner, to editors, and to the post\'s own writers, and to nobody else', async () => {
  const storage = memoryStorage();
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
  const storage = memoryStorage();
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
  const storage = memoryStorage();
  const author = await makeUser(db);
  const another = await makeUser(db);
  const hers = await makePost(db, { createdBy: another });
  const mine = await makePost(db, { createdBy: author });
  const asset = await makeUpload(db, storage, { owner: another, postId: hers.id });
  const file = variants.previewFile(asset.id, { width: 1280, format: 'webp' });
  assert.equal(await preview.readPreview({ db, storage }, author, mine.id, file), null);
  assert.notEqual(await preview.readPreview({ db, storage }, another, hers.id, file), null);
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
    assert.equal(error instanceof CachePurgeError && error.status, 403, 'the status travels as a field, so a log or a column can keep it without the message');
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

test('the cleanup token is optional, long enough when set, and never echoed', () => {
  const env = { ...baseEnv, CACHE_PURGE_ADAPTER: 'stand-in' };
  assert.equal(parseEnv(env).MEDIA_CLEANUP_TOKEN, undefined, 'unset: the retry route does not exist');
  assert.equal(parseEnv({ ...env, MEDIA_CLEANUP_TOKEN: '' }).MEDIA_CLEANUP_TOKEN, undefined);
  assert.equal(parseEnv({ ...env, MEDIA_CLEANUP_TOKEN: 'a'.repeat(32) }).MEDIA_CLEANUP_TOKEN, 'a'.repeat(32));
  assert.throws(() => parseEnv({ ...env, MEDIA_CLEANUP_TOKEN: 'short-token' }), (error) => {
    assert.match(error.message, /MEDIA_CLEANUP_TOKEN/);
    assert.equal(error.message.includes('short-token'), false);
    return true;
  });
});
