// Synthetic stand-ins for every file the manifest names, in apps/landing/public/media-dev (gitignored): flat neutral gradients, no photo
// data. Dev, e2e and Lighthouse build with NEXT_PUBLIC_MEDIA_BASE_URL=/media-dev and never reach the media host
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '../..');
const out = join(root, 'apps/landing/public/media-dev');
const manifest = JSON.parse(await readFile(join(root, 'apps/landing/src/modules/site-shell/media-manifest.json'), 'utf8'));

const gradient = (width, height) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0" stop-color="#d9d6cf"/><stop offset="1" stop-color="#8f948c"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );
const formats = { avif: { quality: 40 }, webp: { quality: 60 }, jpg: { quality: 60 } };

await rm(out, { recursive: true, force: true });
for (const [id, { hash, crops }] of Object.entries(manifest.photos)) {
  const dir = join(out, 'p', `${id}.${hash}`);
  await mkdir(dir, { recursive: true });
  for (const [name, { width, height, widths }] of Object.entries(crops)) {
    for (const step of widths) {
      const image = sharp(gradient(step, Math.round((step * height) / width)));
      for (const [ext, options] of Object.entries(formats)) await image.clone()[ext === 'jpg' ? 'jpeg' : ext](options).toFile(join(dir, `${name}-${step}.${ext}`));
    }
  }
}

console.log(`Placeholders written to ${out}`);
