import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import resolved from '@nasqa/trama-theme-opta/tokens.resolved.json' with { type: 'json' };

const landing = join(import.meta.dirname, '../apps/landing');
const app = join(landing, 'src/app');
const assets = join(landing, 'src/modules/site-shell/assets');

// A PNG's IHDR follows its 8-byte signature: width and height at 16 and 20, colour type at 25 (2 is RGB, 6 is RGB with alpha)
const pngHeader = (bytes, name) => {
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', `${name} is not a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), alpha: [4, 6].includes(bytes[25]) };
};

const pngFile = async (path) => pngHeader(await readFile(path), path);

test('the icon is a square PNG over 48 px, as Google asks for a favicon', async () => {
  const { width, height } = await pngFile(join(app, 'icon.png'));
  assert.equal(width, height);
  assert.ok(width > 48, `icon.png is ${width} px`);
});

test('the apple-touch-icon is a 180 px PNG with no alpha, since iOS paints transparency black', async () => {
  assert.deepEqual(await pngFile(join(app, 'apple-icon.png')), { width: 180, height: 180, alpha: false });
});

// The Next.js template's favicon.ico holds bitmap frames; ours holds PNGs, and Turbopack decodes those only with RGBA (colour type 6)
test('favicon.ico holds our 16, 32 and 48 px frames, each a PNG with alpha', async () => {
  const ico = await readFile(join(app, 'favicon.ico'));
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2)], [0, 1], 'not an ICO file');

  const frames = Array.from({ length: ico.readUInt16LE(4) }, (_, index) => {
    const entry = 6 + 16 * index;
    const offset = ico.readUInt32LE(entry + 12);
    const frame = ico.subarray(offset, offset + ico.readUInt32LE(entry + 8));
    const { width, height } = pngHeader(frame, `favicon.ico frame ${index}`);
    assert.equal(frame[25], 6, `favicon.ico frame ${index} is not RGBA`);
    return { size: ico[entry], width, height };
  });

  assert.deepEqual(frames, [16, 32, 48].map((size) => ({ size, width: size, height: size })));
});

test('the JSON-LD logo is a byte copy of icon.png', async () => {
  assert.deepEqual(await readFile(join(landing, 'public/brand/opta-icon-512.png')), await readFile(join(app, 'icon.png')));
});

test("the header lockup is one ink and keeps the colour lockup's viewBox", async () => {
  const [mono, colour] = await Promise.all(['opta-horizontal-mono.svg', 'opta-horizontal.svg'].map((name) => readFile(join(assets, name), 'utf8')));
  const fills = new Set([...mono.matchAll(/fill="([^"]*)"/g)].map(([, fill]) => fill.toLowerCase()));
  assert.deepEqual(fills, new Set([resolved.light['color.text.primary'].hex.toLowerCase()]));

  const viewBox = (svg) => svg.match(/viewBox="([^"]*)"/)?.[1];
  assert.equal(viewBox(mono), viewBox(colour));
});
