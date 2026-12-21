import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { createElement as h } from 'react';
import sharp from 'sharp';
import tokens from '@nasqa/trama-theme-opta/tokens.resolved.json' with { type: 'json' };

// The share card of a post (1200x630 JPEG), drawn here and not by a route: a card is made once, at publish, stored under a key that holds the
// hash of its bytes and served from the media origin with a year of cache. Satori (next/og, drawn by sharp) lays out the title, byline and brand
// on a transparent layer; sharp crops the art to the frame, lays that layer over it and encodes a baseline JPEG that stays under the budget.
// Measured in spike 4: 60 KB with the landing's art, 284 KB on worst-case noise.
const width = 1200;
const height = 630;
const maxBytes = 560_000;
const light = tokens.light;
const ink = light['color.text.primary'].hex;
const paper = light['color.surface.canvas'].hex;
const accent = light['color.action.line'].hex;

const rgba = (hex: string, alpha: number) => `rgba(${[1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(',')},${alpha})`;
// Paper-colored text on an ink veil: from 0.84 at the text block the veil keeps 7:1 over white art in the worst case, and it fades out above it
const veil = (alpha: number) => rgba(ink, alpha);
const scrim = `linear-gradient(to bottom, ${veil(0)} 0px, ${veil(0.08)} 110px, ${veil(0.4)} 200px, ${veil(0.84)} 270px, ${veil(0.94)} 630px)`;

// The two fonts are static instances (Satori reads neither WOFF2 nor variable fonts) with a Latin-only coverage. A character outside it would make
// Satori fetch a font from a CDN at render time, so text is cut down to what both fonts have before it is drawn (a test reads both cmaps to prove it)
const covered = /[\u0020-\u007e\u00a1-\u00ac\u00ae-\u00ff\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u2022\u20ac\u2122]/u;
export const ogSafeText = (text: string) =>
  [...text.normalize('NFC')]
    .map((character) => (/\s/u.test(character) ? ' ' : character))
    .filter((character) => character === ' ' || covered.test(character))
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();

// Satori keys its parsed-font cache on the array's identity: one array per process
let fonts: Promise<{ name: string; data: Buffer; weight: 700 | 600; style: 'normal' }[]> | undefined;
const loadFonts = () =>
  (fonts ??= Promise.all([readFile(join(process.cwd(), 'assets/og/opta-display-bold.woff')), readFile(join(process.cwd(), 'assets/og/inter-semibold-opsz28.woff'))]).then(
    ([display, text]) => [
      { name: 'Comfortaa', data: display, weight: 700, style: 'normal' },
      { name: 'Inter', data: text, weight: 600, style: 'normal' },
    ],
  ));

// The largest title size that fits three lines by a greedy wrap, with Comfortaa Bold's measured average advance (0.56 em per character)
const lines = (title: string, size: number) => {
  const per = (width - 128) / (0.56 * size);
  let count = 1;
  let current = 0;
  for (const word of title.split(' ')) {
    const next = word.length + (current ? 1 : 0);
    if (current + next > per) {
      count++;
      current = word.length;
    } else current += next;
  }

  return count;
};
const titleSize = (title: string) => [68, 64, 60, 56, 52, 48, 44].find((size) => lines(title, size) <= 3) ?? 40;

const layer = (title: string, byline: string, brand: string) => {
  const size = titleSize(title);
  const titleStyle = {
    fontFamily: 'Comfortaa',
    fontWeight: 700,
    fontSize: size,
    lineHeight: 1.125,
    letterSpacing: size * -0.0147,
    color: paper,
    display: 'block',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    lineClamp: 3,
    ...(lines(title, size) <= 2 ? { textWrap: 'balance' } : {}),
  };

  return h(
    'div',
    { style: { display: 'flex', position: 'relative', width, height } },
    h('div', { style: { position: 'absolute', top: 0, left: 0, width, height, backgroundImage: scrim } }),
    h(
      'div',
      { style: { position: 'absolute', left: 64, bottom: 52, width: width - 128, display: 'flex', flexDirection: 'column' } },
      h('div', { style: titleStyle }, title),
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 30 } },
        h('div', { style: { fontFamily: 'Inter', fontWeight: 600, fontSize: 28, color: paper } }, byline),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center' } },
          h('div', { style: { width: 16, height: 16, borderRadius: 8, backgroundColor: accent, marginRight: 12 } }),
          h('div', { style: { fontFamily: 'Comfortaa', fontWeight: 700, fontSize: 30, color: paper, letterSpacing: -0.4 } }, brand),
        ),
      ),
    ),
  );
};

const jpegOptions = { trellisQuantisation: true, overshootDeringing: true, quantisationTable: 3, progressive: false };

export type OgInput = { postId: string; title: string; byline: string; brand: string; art: Uint8Array | null };
export type OgCard = { jpeg: Buffer; key: string; cacheControl: string };

const draw = async ({ postId, title, byline, brand, art }: OgInput): Promise<OgCard> => {
  const overlay = Buffer.from(await new ImageResponse(layer(title, byline, brand), { width, height, fonts: await loadFonts(), renderer: 'sharp' }).arrayBuffer());
  // Art that cannot be decoded is a plain card, not a failed publish
  const base = await (art ? sharp(art).rotate().flatten({ background: ink }).resize(width, height, { fit: 'cover', position: 'attention' }).toBuffer() : Promise.resolve(null)).catch(() => null);
  const canvas = base ? sharp(base) : sharp({ create: { width, height, channels: 3, background: ink } });
  const { data, info } = await canvas.composite([{ input: overlay }]).raw().toBuffer({ resolveWithObject: true });

  for (let quality = 86; quality >= 50; quality -= 6) {
    const jpeg = await sharp(data, { raw: info }).jpeg({ quality, ...jpegOptions }).toBuffer();
    if (jpeg.length > maxBytes) continue;
    const hash = createHash('sha256').update(jpeg).digest('hex').slice(0, 16);

    return { jpeg, key: `og/${postId}/${hash}.jpg`, cacheControl: 'public, max-age=31536000, immutable' };
  }
  throw new Error('the share card is over its size budget at the lowest quality');
};

// Never throws for what a title can contain: text is cut to the fonts' coverage first, and a card that still fails is retried as the plain brand card
export const renderOgCard = async (input: OgInput): Promise<OgCard> => {
  const title = ogSafeText(input.title) || input.brand;
  const byline = ogSafeText(input.byline);
  try {
    return await draw({ ...input, title, byline });
  } catch (error) {
    console.error(`og: the card of post ${input.postId} fell back to the plain one (${error instanceof Error ? error.name : 'unknown'})`);

    return draw({ ...input, title: input.brand, byline: '', art: null });
  }
};

// A small copy for the publish dialog's preview, as a data URL: nothing is stored
export const previewDataUrl = async (card: OgCard) => `data:image/jpeg;base64,${(await sharp(card.jpeg).resize(600, 315).jpeg({ quality: 78 }).toBuffer()).toString('base64')}`;
