import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');
const sharp = createRequire(join(blog, 'package.json'))('sharp');

const { ImageRejected, processImage, variantWidths } = await import(join(blog, 'src/modules/media/process-image.ts'));
const { canonicalVariant, declaredTypeOf, uploadKey, variantKey } = await import(join(blog, 'src/shared/media-variants.ts'));

// The same noise on every run (a seeded generator): the metadata checks look for short ASCII markers in the output's bytes, and fresh random
// bytes contain "GPS" by chance in about one run in twenty
const noise = (width, height, start = 0x2545f491) => {
  let seed = start;
  const pixels = Buffer.alloc(width * height * 3, 0);
  for (let index = 0; index < pixels.length; index += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[index] = 88 + (seed >>> 24) % 80;
  }

  return [pixels, { raw: { width, height, channels: 3 } }];
};
const noisy = (width, height, start) => sharp(...noise(width, height, start));

// A phone photo as a phone writes it: sideways (orientation 6), with the camera model, a caption and the place it was taken
const phonePhoto = async () =>
  sharp(await noisy(1200, 800).jpeg({ quality: 90 }).toBuffer())
    .withMetadata({
      orientation: 6,
      exif: {
        IFD0: { Make: 'PixelTest', ImageDescription: 'secret caption' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '4/1 36/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '74/1 5/1 0/1' },
      },
    })
    .jpeg({ quality: 90 })
    .toBuffer();

const rejection = async (input, declared) => {
  try {
    await processImage(new Uint8Array(input), declared);
  } catch (error) {
    assert.ok(error instanceof ImageRejected, `an ImageRejected, not ${String(error)}`);
    return error.reason;
  }
  assert.fail('the image was accepted');
};

test('the fixture really carries what the test must prove is gone', async () => {
  const meta = await sharp(await phonePhoto()).metadata();
  assert.equal(meta.orientation, 6);
  assert.equal(meta.width, 1200);
  assert.ok(meta.exif, 'EXIF is present');
  const exif = meta.exif.toString('latin1');
  assert.ok(exif.includes('secret caption') && exif.includes('PixelTest'));
  // The GPS IFD pointer (tag 0x8825, either byte order) and the latitude's minutes as a rational (36/1)
  assert.ok(meta.exif.includes(Buffer.from([0x88, 0x25])) || meta.exif.includes(Buffer.from([0x25, 0x88])), 'a GPS IFD');
  assert.ok(meta.exif.includes(Buffer.from([0, 0, 0, 0x24, 0, 0, 0, 1])), 'a latitude');
});

test('no output carries EXIF, GPS, XMP, IPTC, an ICC profile or an orientation, and the picture is turned upright', async () => {
  const processed = await processImage(new Uint8Array(await phonePhoto()), 'image/jpeg');
  // 1200x800 stored sideways is an 800x1200 picture; the widths never go past it
  assert.deepEqual([processed.width, processed.height], [800, 1200]);
  assert.deepEqual([...new Set(processed.variants.map((variant) => variant.width))], [640, 800]);
  assert.deepEqual(processed.variants.map((variant) => variant.format).sort(), ['jpeg', 'jpeg', 'webp', 'webp']);

  for (const variant of processed.variants) {
    const label = `${variant.format} ${variant.width}`;
    const meta = await sharp(Buffer.from(variant.bytes)).metadata();
    assert.equal(meta.format, variant.format, label);
    assert.deepEqual([meta.width, meta.height], [variant.width, variant.height], label);
    assert.equal(variant.height / variant.width, 1.5, `${label}: upright (the sensor's 3:2 turned a quarter)`);
    for (const field of ['exif', 'xmp', 'iptc', 'icc', 'orientation', 'comments']) assert.equal(meta[field], undefined, `${label}: ${field}`);
    const raw = Buffer.from(variant.bytes).toString('latin1');
    // 'GPSLatitude' is the name XMP gives it. A bare 'GPS' is only three bytes, and the fixture is random noise: it turned up by chance once
    for (const marker of ['secret caption', 'PixelTest', 'Exif\0\0', 'ns.adobe.com', 'GPSLatitude', 'ICC_PROFILE']) assert.equal(raw.includes(marker), false, `${label}: ${marker}`);
  }
  assert.match(processed.contentHash, /^[0-9a-f]{64}$/);
});

test('a small picture is never enlarged, and a large one gets the three widths', async () => {
  const small = await processImage(new Uint8Array(await noisy(500, 400).png().toBuffer()), 'image/png');
  assert.deepEqual([...new Set(small.variants.map((variant) => variant.width))], [500]);

  const large = await processImage(new Uint8Array(await noisy(2400, 1600).jpeg().toBuffer()), 'image/jpeg');
  assert.deepEqual([...new Set(large.variants.map((variant) => variant.width))], variantWidths);
  assert.equal(large.width, 1600);
});

test('a transparent PNG keeps its alpha in the WebP and lands on white in the JPEG', async () => {
  const clear = await sharp({ create: { width: 400, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
  const { variants } = await processImage(new Uint8Array(clear), 'image/png');
  const pixel = async (variant) => (await sharp(Buffer.from(variant.bytes)).ensureAlpha().raw().toBuffer()).subarray(0, 4);
  assert.equal((await pixel(variants.find((variant) => variant.format === 'webp')))[3], 0);
  assert.deepEqual([...(await pixel(variants.find((variant) => variant.format === 'jpeg')))].slice(0, 3).every((channel) => channel >= 250), true);
});

test('what is not a plain still png, jpeg or webp is refused with a reason', async () => {
  const gif = await noisy(300, 300).gif().toBuffer();
  assert.equal(await rejection(gif, 'image/gif'), 'type');
  assert.equal(await rejection(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><script>alert(1)</script></svg>'), 'image/png'), 'type');
  assert.equal(await rejection(Buffer.from('%PDF-1.7 not an image at all'), 'image/jpeg'), 'type');
  assert.equal(await rejection(Buffer.from('plain text, not even a header'), 'image/jpeg'), 'type');
  assert.equal(await rejection(Buffer.alloc(0), 'image/jpeg'), 'corrupt');
  assert.equal(await rejection(await noisy(300, 300).png().toBuffer(), 'image/jpeg'), 'mismatch', 'a PNG that says it is a JPEG');
  assert.equal(await rejection(await noisy(100, 400).jpeg().toBuffer(), 'image/jpeg'), 'small');
});

test('an animated image is refused', async () => {
  const frames = Buffer.concat([await noisy(300, 300, 1).raw().toBuffer(), await noisy(300, 300, 2).raw().toBuffer()]);
  const animated = await sharp(frames, { raw: { width: 300, height: 600, channels: 3 } }).webp({ loop: 0 }).toBuffer();
  assert.equal((await sharp(animated).metadata()).pages ?? 1, 1, 'a still webp, as built');
  const real = await sharp(frames, { raw: { width: 300, height: 600, channels: 3, pageHeight: 300 } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();
  assert.ok(((await sharp(real, { animated: true }).metadata()).pages ?? 1) > 1, 'the fixture is animated');
  assert.equal(await rejection(real, 'image/webp'), 'animated');
});

test('a picture over the pixel budget is refused before it is decoded, and a truncated file is corrupt', async () => {
  const huge = await sharp({ create: { width: 7000, height: 6000, channels: 3, background: { r: 10, g: 20, b: 30 } } }).png({ compressionLevel: 1 }).toBuffer();
  assert.equal(await rejection(huge, 'image/png'), 'pixels');
  const whole = await noisy(1200, 800).jpeg({ quality: 90 }).toBuffer();
  assert.equal(await rejection(whole.subarray(0, Math.floor(whole.length / 2)), 'image/jpeg'), 'corrupt');
});

test('storage names: the original is named by its declared type, the variants by width and format, and a body points at the widest WebP', () => {
  assert.equal(uploadKey('018f', 'image/jpeg'), 'uploads/018f.jpg');
  assert.equal(declaredTypeOf(uploadKey('018f', 'image/png')), 'image/png');
  assert.equal(declaredTypeOf('uploads/018f.bin'), undefined);
  assert.equal(variantKey('018f', 640, 'webp'), 'media/018f/640.webp');
  assert.equal(variantKey('018f', 640, 'jpeg'), 'media/018f/640.jpg');
  const variants = [
    { key: 'media/a/640.webp', width: 640, height: 480, format: 'webp', bytes: 1 },
    { key: 'media/a/1024.jpg', width: 1024, height: 768, format: 'jpeg', bytes: 1 },
    { key: 'media/a/1024.webp', width: 1024, height: 768, format: 'webp', bytes: 1 },
  ];
  assert.equal(canonicalVariant(variants).key, 'media/a/1024.webp');
  assert.equal(canonicalVariant([]), undefined);
});

const { uploadImage } = await import(join(blog, 'src/modules/media/upload-image.ts'));

const blob = (type, size) => ({ type, size });
const steps = (overrides = {}) => {
  const calls = [];
  return {
    calls,
    requestUpload: async (input) => (calls.push(['request', input]), { status: 'ok', assetId: 'asset-1', url: 'https://storage.example/put', headers: { 'Content-Type': input.contentType } }),
    put: async (url, init) => (calls.push(['put', url, init.headers, init.body]), { ok: true }),
    finishUpload: async (input) => (calls.push(['finish', input]), { status: 'ok', image: { mediaId: input.assetId, src: 'https://media.example/1600.webp', width: 1600, height: 900, alt: input.alt, people: false } }),
    ...overrides,
  };
};
const meta = { alt: 'A runner at dawn', peoplePresence: 'none' };

test('an upload asks for a URL, sends the bytes there with the headers it was given, then asks the server to process them', async () => {
  const run = steps();
  const file = blob('image/jpeg', 2048);
  const outcome = await uploadImage(run, file, meta);
  assert.equal(outcome.status, 'ok');
  assert.equal(outcome.image.mediaId, 'asset-1');
  assert.deepEqual(run.calls.map((call) => call[0]), ['request', 'put', 'finish']);
  assert.deepEqual(run.calls[0][1], { contentType: 'image/jpeg', bytes: 2048 });
  assert.deepEqual(run.calls[1].slice(1, 3), ['https://storage.example/put', { 'Content-Type': 'image/jpeg' }]);
  assert.equal(run.calls[1][3], file);
  assert.deepEqual(run.calls[2][1], { assetId: 'asset-1', ...meta });
});

test('a file the server would refuse never leaves the browser', async () => {
  for (const file of [blob('image/gif', 100), blob('application/pdf', 100), blob('image/png', 0), blob('image/png', 12 * 1024 * 1024 + 1)]) {
    const run = steps();
    assert.deepEqual(await uploadImage(run, file, meta), { status: 'error', error: 'file' });
    assert.equal(run.calls.length, 0);
  }
});

test('every way out of an upload ends in a named error and stops there', async () => {
  const refused = steps({ requestUpload: async () => ({ status: 'error', error: 'limit' }) });
  assert.deepEqual(await uploadImage(refused, blob('image/png', 10), meta), { status: 'error', error: 'limit' });
  assert.equal(refused.calls.length, 0);

  const offline = steps({ requestUpload: async () => Promise.reject(new Error('offline')) });
  assert.deepEqual(await uploadImage(offline, blob('image/png', 10), meta), { status: 'error', error: 'network' });

  for (const put of [async () => ({ ok: false }), async () => Promise.reject(new Error('cors'))]) {
    const run = steps({ put });
    assert.deepEqual(await uploadImage(run, blob('image/png', 10), meta), { status: 'error', error: 'network' });
    assert.equal(run.calls.some((call) => call[0] === 'finish'), false, 'the server is not asked to process bytes that never arrived');
  }

  const rejected = steps({ finishUpload: async () => ({ status: 'error', error: 'mismatch' }) });
  assert.deepEqual(await uploadImage(rejected, blob('image/png', 10), meta), { status: 'error', error: 'mismatch' });
  const lost = steps({ finishUpload: async () => Promise.reject(new Error('reset')) });
  assert.deepEqual(await uploadImage(lost, blob('image/png', 10), meta), { status: 'error', error: 'network' });
});

test('a failure is logged by its name and its code, never by its message', async () => {
  const { failureCode } = await import('../apps/blog/src/modules/media/failure-code.ts');
  const { StorageError } = await import('../apps/blog/src/shared/adapters/ports.ts');
  assert.equal(failureCode(new StorageError('write', 411)), 'StorageError:411');
  assert.equal(failureCode(Object.assign(new Error('Failed query: insert into media_cleanup … params: a@b.test'), { cause: Object.assign(new Error('permission denied'), { code: '42501' }) })), 'Error:42501');
  assert.equal(failureCode(new TypeError('fetch failed', { cause: Object.assign(new Error('https://secret'), { code: 'UND_ERR_SOCKET' }) })), 'TypeError:UND_ERR_SOCKET');
  assert.equal(failureCode('https://secret'), 'unknown');
  assert.equal(failureCode(Object.assign(new Error('x'), { code: 'uploads/a.jpg' })), 'Error');
});
