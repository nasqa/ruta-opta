import { createHash } from 'node:crypto';
import sharp from 'sharp';
import type { IllustrationProvider, RenderRequest } from './types';

// A paper-relief look drawn from the prompt's hash: layered hand-cut hills with soft shadows between the sheets, paper grain and one small
// terracotta accent, in the preset's palette. Deterministic, no network, for dev, e2e and CI. It is a placeholder and does not follow the prompt
const sizes = { '16:9': { width: 1280, height: 720 }, '3:2': { width: 1152, height: 768 } } as const;

const seeded = (seed: Buffer) => {
  let state = seed.readUInt32LE(0) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
};

const fixed = (value: number) => value.toFixed(1);

export const createStandInProvider = (): IllustrationProvider => ({
  id: 'stand-in',
  render: async ({ prompt, aspectRatio, style }: RenderRequest) => {
    const { width, height } = sizes[aspectRatio];
    const digest = createHash('sha256').update(prompt).digest();
    const random = seeded(digest);
    const { paper, accent, layers } = style.palette;
    const horizon = height * (aspectRatio === '16:9' ? 0.47 : 0.38);
    const step = 20;

    // Back to front: lighter sheets behind, the darkest in front, each with its own wave and a slightly irregular hand-cut edge
    const sheets = layers.map((color, index) => {
      const base = horizon + ((height * 0.9 - horizon) * index) / layers.length;
      const amplitude = 14 + random() * 38;
      const wave = 0.004 + random() * 0.006;
      const phase = random() * Math.PI * 2;
      const points = Array.from({ length: Math.ceil(width / step) + 1 }, (_, i) => {
        const x = i * step;
        return `${fixed(x)} ${fixed(base + Math.sin(x * wave + phase) * amplitude + (random() - 0.5) * 3)}`;
      });
      const edge = `M ${points.join(' L ')} L ${width} ${height} L 0 ${height} Z`;
      return `<path d="${edge}" fill="#000" opacity=".42" transform="translate(0 -5)" filter="url(#blur)"/><path d="${edge}" fill="${color}"/>`;
    });

    // The one warm accent: a small farmhouse on a middle sheet
    const houseWidth = 46 + random() * 24;
    const houseX = width * (0.2 + random() * 0.6);
    const houseY = horizon + (height * 0.9 - horizon) * (0.5 + random() * 0.15);
    const house = `<path d="M ${fixed(houseX)} ${fixed(houseY)} h ${fixed(houseWidth)} v -26 l ${fixed(-houseWidth / 2)} -16 l ${fixed(-houseWidth / 2)} 16 Z" fill="${accent}"/>`;

    const grain = digest.readUInt16LE(4) % 1000;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><filter id="blur" x="-5%" y="-5%" width="110%" height="115%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${grain}"/><feColorMatrix type="saturate" values="0"/></filter></defs>
<rect width="${width}" height="${height}" fill="${paper}"/>${sheets.join('')}${house}
<rect width="${width}" height="${height}" filter="url(#grain)" opacity=".14"/></svg>`;

    const bytes = await sharp(Buffer.from(svg)).png().toBuffer();
    return { bytes, mime: 'image/png', model: 'stand-in-paper-relief', costCredits: 0 };
  },
});
