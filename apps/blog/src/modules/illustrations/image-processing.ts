import { createHash } from 'node:crypto';
import sharp from 'sharp';

// Every image that is stored is decoded and encoded again here: sharp writes no EXIF, ICC or XMP unless asked, so what a provider embedded
// does not survive. Only a plain still image is accepted, within a pixel budget
const accepted = new Set(['png', 'jpeg', 'webp']);
const masterWidth = 1600;
const publicWidths = [1280, 640];

export type Processed = { bytes: Uint8Array; width: number; height: number; hash: string };

const encode = async (input: Uint8Array, width: number): Promise<Processed> => {
  const { data, info } = await sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' })
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(data), width: info.width, height: info.height, hash: createHash('sha256').update(data).digest('hex') };
};

export const reencode = async (input: Uint8Array) => {
  const { format } = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
  if (!format || !accepted.has(format)) throw new Error('not a still png, jpeg or webp image');
  return encode(input, masterWidth);
};

// The public sizes of a chosen image: at most 1280 and 640 wide, never larger than the master
export const publicVariants = async (master: Uint8Array) => {
  const { width = 0 } = await sharp(master).metadata();
  const widths = [...new Set(publicWidths.map((target) => Math.min(target, width)))];
  return Promise.all(widths.map((target) => encode(master, target)));
};
