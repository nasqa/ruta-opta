// Renders every browser icon from the brand's ring, with the Chromium the e2e already installs: the tab's src/app/favicon.ico and
// src/app/icon.png, the touch screen's src/app/apple-icon.png, and public/brand/opta-icon-512.png, the JSON-LD logo (a copy of icon.png).
//
//   node apps/landing/scripts/brand-icons.mjs
//
// The ring is opta-icon.svg's own path, repainted in the ink on the paper canvas: the paper keeps the ink visible on a dark tab strip
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import resolved from '@nasqa/trama-theme-opta/tokens.resolved.json' with { type: 'json' };
import { chromium } from '@playwright/test';

const app = join(import.meta.dirname, '..');
const { light } = resolved;
const ink = light['color.text.primary'].hex;
const paper = light['color.surface.canvas'].hex;

const firstPath = (await readFile(join(app, 'src/modules/site-shell/assets/opta-icon.svg'), 'utf8')).match(/<path\s[^>]*>/)?.[0];
const [transform, d] = ['transform', 'd'].map((name) => firstPath?.match(new RegExp(`\\s${name}="([^"]+)"`))?.[1]);
if (!transform || !d) throw new Error('opta-icon.svg: its first <path>, the ring, is missing or has no transform or d');
const ring = `<path transform="${transform}" fill="${ink}" d="${d}"/>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ deviceScaleFactor: 1 });

// One viewport per size, filled by the SVG
const render = async (size, viewBox, content, options) => {
  await tab.setViewportSize({ width: size, height: size });
  await tab.setContent(`<!doctype html><html><body style="margin: 0"><svg viewBox="${viewBox}" width="${size}" height="${size}" style="display: block">${content}</svg></body></html>`);
  return tab.screenshot(options);
};

// The tab tile is a rounded square centred on the ring, whose longer side takes 80 % of the tile's. The group's box, unlike the path's,
// counts the path's own transform
await tab.setContent(`<svg viewBox="0 0 420 420"><g>${ring}</g></svg>`);
const box = await tab.locator('g').evaluate((group) => {
  const { x, y, width, height } = group.getBBox();
  return { x, y, width, height };
});
const side = Math.max(box.width, box.height) / 0.8;
const left = box.x + box.width / 2 - side / 2;
const top = box.y + box.height / 2 - side / 2;
const tile = `<rect x="${left}" y="${top}" width="${side}" height="${side}" rx="${side * 0.22}" fill="${paper}"/>${ring}`;
const tabIcon = (size) => render(size, `${left} ${top} ${side} ${side}`, tile, { omitBackground: true });

const frames = [];
for (const size of [16, 32, 48]) frames.push({ size, png: await tabIcon(size) });
const largeIcon = await tabIcon(512);
// iOS rounds the corners itself and paints transparency black: paper to every edge, opaque, with the margin of the ring's own 420 unit box
const touchIcon = await render(180, '0 0 420 420', `<rect width="420" height="420" fill="${paper}"/>${ring}`);
await browser.close();

// An ICO is a directory (6 bytes, then 16 per frame) followed by the frames, and a frame may be a whole PNG file
const ico = (images) => {
  const directory = Buffer.alloc(6 + 16 * images.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);
  images.reduce((offset, { size, png }, index) => {
    const entry = 6 + 16 * index;
    directory.writeUInt8(size, entry);
    directory.writeUInt8(size, entry + 1);
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    return offset + png.length;
  }, directory.length);
  return Buffer.concat([directory, ...images.map(({ png }) => png)]);
};

for (const [file, bytes] of [
  ['src/app/favicon.ico', ico(frames)],
  ['src/app/icon.png', largeIcon],
  ['src/app/apple-icon.png', touchIcon],
  ['public/brand/opta-icon-512.png', largeIcon],
]) {
  await writeFile(join(app, file), bytes);
  console.log(join(app, file));
}
