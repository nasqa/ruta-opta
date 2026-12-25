// Synthetic stand-ins for every file the manifest names, in apps/landing/public/media-dev (gitignored): drawn scenes, no photo
// data. Dev, e2e, Lighthouse and staging build with NEXT_PUBLIC_MEDIA_BASE_URL=/media-dev and never reach the media host
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '../..');
const out = join(root, 'apps/landing/public/media-dev');
const manifest = JSON.parse(await readFile(join(root, 'apps/landing/src/modules/site-shell/media-manifest.json'), 'utf8'));

// A drawn valley, 800 units high and as wide as the crop: ridges that fade with distance, and one motif per photo so the slots tell apart
const ridge = (width, base, swing, phase, fill) => {
  const points = Array.from({ length: 41 }, (_, i) => {
    const x = (i / 40) * width;
    return `${x.toFixed(1)},${(base + swing * (Math.sin(x / 170 + phase) + 0.45 * Math.sin(x / 67 + phase * 2))).toFixed(1)}`;
  });
  return `<polygon points="0,800 ${points.join(' ')} ${width},800" fill="${fill}"/>`;
};
const palm = (x, y, tall) =>
  `<g transform="translate(${x} ${y})" fill="none" stroke-linecap="round"><path d="M0 0V${-tall}" stroke="#d8d2c2" stroke-width="7"/>` +
  [-1, 1].map((side) => [[46, 26], [52, 2], [34, -24]].map(([dx, dy]) => `<path d="M0 ${-tall}q${side * dx * 0.6} ${dy - 26} ${side * dx} ${dy}" stroke="#2f4a38" stroke-width="9"/>`).join('')).join('') +
  '</g>';
const kite = (x, y, size, fill) =>
  `<g transform="translate(${x} ${y}) rotate(18) scale(${size})"><path d="M0-60 42 0 0 78-42 0Z" fill="${fill}"/><path d="M0-60V78M-42 0H42" stroke="#f4f0e6" stroke-width="4"/><path d="M0 78q-34 40 0 78t0 78" fill="none" stroke="${fill}" stroke-width="5"/></g>`;
const motifs = {
  method: (w) =>
    `<path d="M${w * 0.3} 800C${w * 0.42} 700 ${w * 0.7} 690 ${w * 0.6} 610S${w * 0.4} 560 ${w * 0.52} 505L${w * 0.535} 505C${w * 0.45} 560 ${w * 0.68} 570 ${w * 0.7} 625S${w * 0.6} 730 ${w * 0.52} 800Z" fill="#e9e0cd"/>` +
    palm(w * 0.2, 640, 210) + palm(w * 0.28, 660, 150) + palm(w * 0.84, 620, 190),
  tourism: (w) =>
    `<g transform="translate(${w * 0.5} 640)"><path d="M-150-120H150V0H-150Z" fill="#f4f0e6"/><path d="M-185-110-120-200H120L185-110Z" fill="#b3532f"/><path d="M-110-85h50v55h-50zM60-85h50v55h-50zM-28-90h56V0h-56z" fill="#8a3d22"/></g>` +
    palm(w * 0.16, 650, 230) + palm(w * 0.88, 640, 180),
  infancia: (w) => kite(w * 0.27, 210, 1, '#b3532f') + kite(w * 0.55, 130, 0.72, '#a97a1f') + kite(w * 0.77, 260, 0.86, '#17555a') + palm(w * 0.9, 650, 150),
};
const scene = (id, width, height) => {
  const w = (800 * width) / height;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${w} 800" preserveAspectRatio="none"><rect width="100%" height="100%" fill="#f3efe5"/>` +
      ridge(w, 400, 34, 0.6, '#c3cec3') + ridge(w, 470, 38, 2.4, '#8fa593') + ridge(w, 560, 30, 4.1, '#5d7d64') + ridge(w, 650, 22, 5.6, '#3b5a45') +
      `${motifs[id](w)}</svg>`,
  );
};
const formats = { avif: { quality: 40 }, webp: { quality: 60 }, jpg: { quality: 60 } };

await rm(out, { recursive: true, force: true });
for (const [id, { hash, crops }] of Object.entries(manifest.photos)) {
  if (!motifs[id]) throw new Error(`Draw a motif for the new photo ${id}`);
  const dir = join(out, 'p', `${id}.${hash}`);
  await mkdir(dir, { recursive: true });
  for (const [name, { width, height, widths }] of Object.entries(crops)) {
    for (const step of widths) {
      const image = sharp(scene(id, step, Math.round((step * height) / width)));
      for (const [ext, options] of Object.entries(formats)) await image.clone()[ext === 'jpg' ? 'jpeg' : ext](options).toFile(join(dir, `${name}-${step}.${ext}`));
    }
  }
}

console.log(`Placeholders written to ${out}`);
