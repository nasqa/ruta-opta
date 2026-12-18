import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import manifest from '../apps/landing/src/modules/site-shell/media-manifest.json' with { type: 'json' };
import en from '../apps/landing/messages/en.json' with { type: 'json' };
import es from '../apps/landing/messages/es.json' with { type: 'json' };

const at = (messages, path) => path.split('.').reduce((node, key) => node?.[key], messages);

// The repository is public: the media live on the media host, and git holds only their manifest (docs/media.md)
test('no photo or video file is tracked, and the synthetic stand-ins are ignored', () => {
  const root = new URL('..', import.meta.url);
  const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n');
  // The site's own art is WebP, SVG, PNG or JPEG; these formats are only ever the media's
  assert.deepEqual(tracked.filter((file) => /\.(avif|heic|mp4|m4v|mov|webm)$/i.test(file)), []);
  assert.deepEqual(tracked.filter((file) => file.includes('public/media-dev/')), []);
  assert.equal(execFileSync('git', ['check-ignore', 'apps/landing/public/media-dev/p/x.avif'], { cwd: root, encoding: 'utf8' }).trim(), 'apps/landing/public/media-dev/p/x.avif');
});

test('the manifest holds only hashes, sizes, widths and alt keys', () => {
  for (const [id, { hash, alt, crops, ...rest }] of Object.entries(manifest.photos)) {
    assert.deepEqual(rest, {}, `${id}: unexpected fields`);
    assert.match(hash, /^[0-9a-f]{10}$/);
    for (const [name, { width, height, widths, ...more }] of Object.entries(crops)) {
      assert.deepEqual(more, {}, `${id} ${name}: unexpected fields`);
      assert.ok(Number.isInteger(width) && Number.isInteger(height));
      assert.equal(widths.at(-1), width, `${id} ${name}: the largest file is the crop itself, never an upscale`);
    }
    for (const [locale, messages] of Object.entries({ es, en })) {
      const value = at(messages, alt);
      assert.ok(typeof value === 'string' && value.trim() !== '' && value.length <= 140, `${locale}: ${alt} is missing, empty or over 140 characters`);
    }
  }
});
