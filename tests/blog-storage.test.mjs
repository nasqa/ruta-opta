import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const adapters = join(import.meta.dirname, '../apps/blog/src/shared/adapters');

const { ObjectTooLargeError } = await import(join(adapters, 'ports.ts'));
const { isPublicKey, isStorageKey, isUploadKey, readCapped } = await import(join(adapters, 'storage-keys.ts'));
const { createR2Storage } = await import(join(adapters, 'storage-r2.ts'));
const { createStandInStorage, publicRoute, uploadRoute } = await import(join(adapters, 'storage-stand-in.ts'));
const { selectStorage } = await import(join(adapters, 'storage-select.ts'));

const bytesOf = (text) => new TextEncoder().encode(text);
const stream = (...chunks) => new ReadableStream({ start: (controller) => (chunks.forEach((chunk) => controller.enqueue(bytesOf(chunk))), controller.close()) });

test('keys stay under uploads/, media/ or og/ and cannot climb out', () => {
  for (const key of ['uploads/a1', 'media/018f/640.webp', 'og/post/abc123.jpg']) assert.equal(isStorageKey(key), true, key);
  for (const key of ['', 'uploads', 'uploads/', '/uploads/a', 'private/a', 'media/../uploads/a', 'media//a', 'media/.hidden', 'media/a b', 'media/a\\b', `media/${'a'.repeat(200)}`, 'media/%2e%2e/a']) {
    assert.equal(isStorageKey(key), false, key);
  }
  assert.equal(isPublicKey('media/a/1.webp') && isPublicKey('og/p/h.jpg'), true);
  assert.equal(isPublicKey('uploads/a'), false);
  assert.equal(isUploadKey('uploads/a') && !isUploadKey('media/a'), true);
});

test('readCapped refuses a declared length over the cap without reading, and stops a body that grows past it', async () => {
  const declared = { headers: new Headers({ 'content-length': '50' }), body: stream('x') };
  await assert.rejects(readCapped(declared, 10), ObjectTooLargeError);
  assert.equal(declared.body.locked, false, 'the unread body was cancelled, not read');
  await assert.rejects(readCapped({ headers: new Headers(), body: stream('aaaa', 'bbbb', 'cccc') }, 10), ObjectTooLargeError);
  assert.deepEqual([...(await readCapped({ headers: new Headers(), body: stream('ab', 'cd') }, 10))], [...bytesOf('abcd')]);
  assert.equal((await readCapped({ headers: new Headers(), body: null }, 10)).byteLength, 0);
});

const r2 = { accountId: 'acct', accessKeyId: 'key-id', secretAccessKey: 'secret', bucket: 'blog', privateBucket: 'blog-private', publicBaseUrl: 'https://media.example.org/' };

// Two presigns in the same second differ only in what they sign; retry across a second boundary
const sameSecond = async (make) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [a, b] = await Promise.all([make(0), make(1)]);
    if (new URL(a.url).searchParams.get('X-Amz-Date') === new URL(b.url).searchParams.get('X-Amz-Date')) return [a, b];
  }
  throw new Error('the clock never held still');
};

test('R2 presigns a short-lived PUT that signs the content type and the exact length, and asks the browser for nothing else', async () => {
  const storage = createR2Storage(r2);
  const { url, headers } = await storage.presignUpload('uploads/018f-x', 'image/jpeg', 123_456);
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://acct.r2.cloudflarestorage.com');
  assert.equal(parsed.pathname, '/blog-private/uploads/018f-x', 'an upload goes to the private bucket');
  assert.equal(parsed.searchParams.get('X-Amz-Expires'), '300');
  assert.equal(parsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.match(parsed.searchParams.get('X-Amz-Credential'), /^key-id\/\d{8}\/auto\/s3\/aws4_request$/);
  assert.equal(parsed.searchParams.get('X-Amz-SignedHeaders'), 'content-length;content-type;host');
  assert.match(parsed.searchParams.get('X-Amz-Signature'), /^[0-9a-f]{64}$/);
  // The bucket's CORS rule allows Content-Type only; Content-Length is the browser's own
  assert.deepEqual(headers, { 'Content-Type': 'image/jpeg' });
  assert.equal(url.includes('secret'), false);

  const [one, other] = await sameSecond((variant) => storage.presignUpload('uploads/018f-x', variant ? 'image/png' : 'image/jpeg', 100));
  assert.notEqual(new URL(one.url).searchParams.get('X-Amz-Signature'), new URL(other.url).searchParams.get('X-Amz-Signature'), 'a different content type is a different signature');
  const [short, long] = await sameSecond((variant) => storage.presignUpload('uploads/018f-x', 'image/png', variant ? 200 : 100));
  assert.notEqual(new URL(short.url).searchParams.get('X-Amz-Signature'), new URL(long.url).searchParams.get('X-Amz-Signature'), 'a different length is a different signature');
});

test('R2 presigns only for the private prefix', async () => {
  const storage = createR2Storage(r2);
  for (const key of ['media/a/1.webp', 'og/a/h.jpg', 'uploads/../media/a', '']) await assert.rejects(storage.presignUpload(key, 'image/png', 10), key);
});

test('R2 reads, writes and deletes with signed header requests, and treats 404 as missing', async () => {
  const calls = [];
  let answer = () => new Response(bytesOf('hello'), { status: 200 });
  const storage = createR2Storage({ ...r2, retryMs: 1, fetch: async (url, init) => (calls.push({ url, ...init }), answer()) });

  assert.deepEqual([...(await storage.get('uploads/a'))], [...bytesOf('hello')]);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url, 'https://acct.r2.cloudflarestorage.com/blog-private/uploads/a');
  assert.match(calls[0].headers.get('authorization'), /^AWS4-HMAC-SHA256 Credential=key-id\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=.*host.*, Signature=[0-9a-f]{64}$/);

  answer = () => new Response(null, { status: 404 });
  assert.equal(await storage.get('uploads/missing'), null);
  answer = () => new Response(null, { status: 500 });
  await assert.rejects(storage.get('uploads/a'), /R2 answered 500 to a read/);
  answer = () => new Response(bytesOf('x'.repeat(50)), { status: 200 });
  await assert.rejects(storage.get('uploads/a', 10), ObjectTooLargeError);

  answer = () => new Response(null, { status: 200 });
  assert.deepEqual(await storage.put('media/a/640.webp', bytesOf('abc'), 'image/webp', 'public, max-age=31536000, immutable'), { key: 'media/a/640.webp', contentType: 'image/webp', bytes: 3 });
  const put = calls.at(-1);
  assert.equal(put.method, 'PUT');
  assert.equal(put.headers.get('content-type'), 'image/webp');
  assert.equal(put.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.deepEqual(put.body, bytesOf('abc'), 'the bytes themselves, not a stream');
  assert.match(put.headers.get('authorization'), /SignedHeaders=cache-control;host;/);
  answer = () => new Response(null, { status: 403 });
  await assert.rejects(storage.put('media/a/640.webp', bytesOf('abc'), 'image/webp', 'x'), /answered 403 to a write/);

  answer = () => new Response(null, { status: 204 });
  await storage.delete('uploads/a');
  assert.equal(calls.at(-1).method, 'DELETE');
  answer = () => new Response(null, { status: 404 });
  await storage.delete('uploads/gone');
  answer = () => new Response(null, { status: 500 });
  await assert.rejects(storage.delete('uploads/a'));
  await assert.rejects(storage.get('../etc/passwd'), /not a valid object key/);
});

test('R2 is asked again after a 5xx or a 429, a few times, and a refusal says its status', async () => {
  const answers = [503, 429, 200];
  const stamps = [];
  const storage = createR2Storage({ ...r2, retryMs: 1, fetch: async (_url, init) => (stamps.push(init.headers.get('authorization')), new Response(null, { status: answers.shift() ?? 500 })) });
  await storage.put('media/a/640.webp', bytesOf('abc'), 'image/webp', 'x');
  assert.equal(stamps.length, 3);
  await assert.rejects(storage.put('media/a/640.webp', bytesOf('abc'), 'image/webp', 'x'), { name: 'StorageError', status: 500 });
  assert.equal(stamps.length, 8, 'one request and four more');
});

test('R2 keeps uploads/ and staged/ in the private bucket and only media/ and og/ in the one the public domain serves', async () => {
  const urls = [];
  const storage = createR2Storage({ ...r2, fetch: async (url) => (urls.push(url), new Response(null, { status: 200 })) });
  const body = bytesOf('x');
  await storage.put('uploads/a', body, 'image/png', 'x');
  await storage.put('staged/a/640.webp', body, 'image/webp', 'x');
  await storage.put('uploads/illustrations/p/g-h.webp', body, 'image/webp', 'x');
  await storage.put('media/a/640.webp', body, 'image/webp', 'x');
  await storage.put('og/p/h.jpg', body, 'image/jpeg', 'x');
  await storage.get('staged/a/640.webp');
  await storage.delete('staged/a/640.webp');
  await storage.delete('media/a/640.webp');
  const bucketOf = (url) => new URL(url).pathname.split('/')[1];
  assert.deepEqual(urls.map(bucketOf), ['blog-private', 'blog-private', 'blog-private', 'blog', 'blog', 'blog-private', 'blog-private', 'blog']);
});

test('R2 gives a public address only to processed objects', () => {
  const storage = createR2Storage(r2);
  assert.equal(storage.publicUrl('media/a/640.webp'), 'https://media.example.org/media/a/640.webp');
  assert.equal(storage.publicUrl('og/p/h.jpg'), 'https://media.example.org/og/p/h.jpg');
  assert.throws(() => storage.publicUrl('uploads/a'));
});

const withStandIn = async (run, options = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'blog-storage-'));
  try {
    await run(createStandInStorage({ dir, secret: 'stand-in-secret', ...options }), dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

const upload = (storage, url, body, contentType = 'image/png') =>
  storage.receiveUpload(new Request(`http://localhost${url}`, { method: 'PUT', headers: { 'content-type': contentType }, body }), new URL(`http://localhost${url}`).pathname.slice(uploadRoute.length));

test('the stand-in stores objects as files under storage/ and gives them back', async () => {
  await withStandIn(async (storage, dir) => {
    assert.equal(await storage.get('uploads/none'), null);
    assert.deepEqual(await storage.put('media/a/640.webp', bytesOf('pixels'), 'image/webp', 'public, max-age=60'), { key: 'media/a/640.webp', contentType: 'image/webp', bytes: 6 });
    assert.equal(await readFile(join(dir, 'storage', 'media/a/640.webp'), 'utf8'), 'pixels');
    assert.deepEqual([...(await storage.get('media/a/640.webp'))], [...bytesOf('pixels')]);
    await assert.rejects(storage.get('media/a/640.webp', 3), ObjectTooLargeError);
    await storage.delete('media/a/640.webp');
    assert.equal(await storage.get('media/a/640.webp'), null);
    await storage.delete('media/a/640.webp');
    assert.deepEqual(await readdir(join(dir, 'storage', 'media', 'a')), []);
    for (const key of ['../x', 'media/../../x', '/etc/passwd']) await assert.rejects(storage.put(key, bytesOf('x'), 'text/plain', 'x'), key);
  });
});

test('the stand-in upload URL works once for the signed content type and exact length', async () => {
  await withStandIn(async (storage) => {
    const { url, headers } = await storage.presignUpload('uploads/a1', 'image/png', 5);
    assert.deepEqual(headers, { 'Content-Type': 'image/png' });
    assert.ok(url.startsWith(`${uploadRoute}uploads/a1?`));
    assert.equal((await upload(storage, url, bytesOf('12345'))).status, 200);
    assert.deepEqual([...(await storage.get('uploads/a1'))], [...bytesOf('12345')]);

    await storage.delete('uploads/a1');
    for (const [label, body, contentType] of [
      ['a longer body', bytesOf('123456'), 'image/png'],
      ['a shorter body', bytesOf('1234'), 'image/png'],
      ['another content type', bytesOf('12345'), 'text/html'],
    ]) {
      assert.equal((await upload(storage, url, body, contentType)).status, 403, label);
      assert.equal(await storage.get('uploads/a1'), null, `${label} wrote nothing`);
    }
    assert.equal((await upload(storage, url.replace(/signature=\w{4}/, 'signature=0000'), bytesOf('12345'))).status, 403, 'a tampered signature');
    assert.equal((await upload(storage, url.replace('bytes=5', 'bytes=6'), bytesOf('123456'))).status, 403, 'a length the URL did not sign');
    assert.equal((await upload(storage, url.replace('uploads/a1', 'uploads/a2'), bytesOf('12345'))).status, 403, 'another key');
  });
});

test('the stand-in upload URL expires, and the PUT route answers only for uploads/ keys', async () => {
  let clock = Date.UTC(2026, 11, 20, 12);
  await withStandIn(
    async (storage) => {
      const { url } = await storage.presignUpload('uploads/a1', 'image/png', 2);
      clock += 299_000;
      assert.equal((await upload(storage, url, bytesOf('ok'))).status, 200);
      clock += 2_000;
      assert.equal((await upload(storage, url, bytesOf('ok'))).status, 403, 'after the five minutes');
      assert.equal((await storage.receiveUpload(new Request('http://localhost/x', { method: 'PUT', body: 'ok' }), 'media/a/640.webp')).status, 404);
      assert.equal((await storage.receiveUpload(new Request('http://localhost/x', { method: 'GET' }), 'uploads/a1')).status, 404);
      await assert.rejects(storage.presignUpload('media/a/640.webp', 'image/png', 2));
    },
    { now: () => clock },
  );
});

test('the stand-in serves media/ and og/ with their type and cache header, and never an upload', async () => {
  await withStandIn(async (storage) => {
    await storage.put('media/a/640.webp', bytesOf('pixels'), 'image/webp', 'public, max-age=31536000, immutable');
    const served = await storage.serve('media/a/640.webp');
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/webp');
    assert.equal(served.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await served.text(), 'pixels');
    assert.equal(storage.publicUrl('media/a/640.webp'), `${publicRoute}media/a/640.webp`);

    await storage.put('uploads/a1', bytesOf('private'), 'image/png', 'x');
    for (const key of ['uploads/a1', 'media/none/1.webp', 'media/../uploads/a1', '../x', '']) assert.equal((await storage.serve(key)).status, 404, key);
    assert.throws(() => storage.publicUrl('uploads/a1'));
  });
});

test('only the stand-in adapter has the stand-in routes, and an r2 selection needs its variables', () => {
  const base = { STANDIN_DIR: '.standin', BETTER_AUTH_SECRET: 'x'.repeat(32) };
  const standIn = selectStorage({ ...base, STORAGE_ADAPTER: 'stand-in' });
  assert.ok(standIn.standIn && standIn.port === standIn.standIn);

  const live = { ...base, STORAGE_ADAPTER: 'r2', R2_ACCOUNT_ID: 'a', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET: 'b', R2_PRIVATE_BUCKET: 'p', MEDIA_PUBLIC_BASE_URL: 'https://media.example.org' };
  assert.equal(selectStorage(live).standIn, null, 'the routes answer 404 with r2');
  for (const missing of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PRIVATE_BUCKET', 'MEDIA_PUBLIC_BASE_URL']) {
    assert.throws(() => selectStorage({ ...live, [missing]: undefined }), /needs the R2_/, missing);
  }
  assert.throws(() => selectStorage({ ...live, R2_PRIVATE_BUCKET: 'b' }), /another bucket than R2_BUCKET/);
});
