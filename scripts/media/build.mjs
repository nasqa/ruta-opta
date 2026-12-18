// Bakes the home's photos from the private masters into content-hashed web files OUTSIDE this public repository, and writes the
// committed manifest: hashes, sizes, widths and alt keys, never pixels. Upload the output with scripts/media/upload.sh (docs/media.md)
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '../..');
const home = join(homedir(), 'Downloads/ruta-opta-media');
const sourceDir = resolve(process.env.MEDIA_SOURCE_DIR ?? join(home, 'masters'));
const distDir = resolve(process.env.MEDIA_DIST_DIR ?? join(home, 'dist'));
const manifestPath = join(root, 'apps/landing/src/modules/site-shell/media-manifest.json');

for (const dir of [sourceDir, distDir]) {
  if (!relative(root, dir).startsWith('..')) throw new Error(`${dir} is inside the repository, which is public: masters and their variants live outside it`);
}

// Crop boxes in master pixels; every crop keeps its own ratio at every width. Widths never exceed the crop
const ladder = [480, 768, 1080, 1600];
const widthsFor = (width) => [...ladder.filter((step) => step < width), width];
const photos = {
  method: { prefix: 'metodologia-', crops: { '3x2': { left: 0, top: 48, width: 2336, height: 1557 } } },
  tourism: {
    prefix: 'turismo-',
    crops: { '3x2': { left: 0, top: 384, width: 1152, height: 768 }, '3x4': { left: 0, top: 0, width: 1152, height: 1536 } },
  },
  infancia: { prefix: 'infancia-', crops: { '3x2': { left: 0, top: 384, width: 1152, height: 768 } } },
};
const encoders = { avif: { quality: 55, effort: 6 }, webp: { quality: 75, effort: 6 }, jpeg: { quality: 78, mozjpeg: true } };
const extensions = { avif: 'avif', webp: 'webp', jpeg: 'jpg' };

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const tools = { sharp: sharp.versions };

const master = async (prefix) => {
  const matches = (await readdir(sourceDir)).filter((name) => name.startsWith(prefix));
  if (matches.length !== 1) throw new Error(`Expected one master starting with ${prefix} in ${sourceDir}, found ${matches.length}`);
  return join(sourceDir, matches[0]);
};
// The URL changes whenever the bytes could: the master, the recipe and the encoder's version
const hashOf = async (path, recipe) => sha256(JSON.stringify({ master: sha256(await readFile(path)), recipe, tools })).slice(0, 10);

// The output holds exactly what the manifest names: upload.sh sends everything under p, so nothing from an earlier bake may stay in it
const photosDir = join(distDir, 'p');
await rm(photosDir, { recursive: true, force: true });
await rm(join(distDir, 'v'), { recursive: true, force: true });

const sizes = [];
const writeImage = async (pipeline, dir, name) => {
  for (const [format, options] of Object.entries(encoders)) {
    const file = join(dir, `${name}.${extensions[format]}`);
    await pipeline.clone()[format](options).toFile(file);
    const meta = await sharp(file).metadata();
    if (meta.exif || meta.icc || meta.xmp || meta.iptc) throw new Error(`${file} kept metadata`);
    sizes.push([relative(distDir, file), (await stat(file)).size]);
  }
};

const bakePhoto = async (id, { prefix, crops }) => {
  const path = await master(prefix);
  const hash = await hashOf(path, { crops, ladder, encoders });
  const dir = join(photosDir, `${id}.${hash}`);
  await mkdir(dir, { recursive: true });
  const { width, height } = await sharp(path).rotate().metadata();
  const entry = {};
  for (const [name, box] of Object.entries(crops)) {
    if (box.left + box.width > width || box.top + box.height > height) throw new Error(`${id} ${name}: the crop leaves the ${width}x${height} master`);
    const cropped = sharp(path).rotate().toColourspace('srgb').extract(box);
    const widths = widthsFor(box.width);
    for (const step of widths) await writeImage(cropped.clone().resize(step), dir, `${name}-${step}`);
    entry[name] = { width: box.width, height: box.height, widths };
  }
  return { hash, alt: `Prelaunch.media.${id}`, crops: entry };
};

const manifest = { photos: {} };
for (const [id, recipe] of Object.entries(photos)) manifest.photos[id] = await bakePhoto(id, recipe);
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
console.log(sizes.map(([file, bytes]) => `${kb(bytes).padStart(10)}  ${file}`).join('\n'));
console.log(`\n${sizes.length} files in ${distDir}; manifest written to ${relative(root, manifestPath)}`);
