import { createHash } from 'node:crypto';
import sharp from 'sharp';

// The one place an upload becomes something public. The original is never served: it is decoded here, turned upright by its EXIF orientation,
// and encoded again at three widths in two formats. sharp writes no EXIF, GPS, XMP, IPTC or ICC profile unless asked (keepMetadata), and
// converts to sRGB first, so what the camera embedded does not survive; the unit tests read every output back to prove it
const accepted: Record<string, 'jpeg' | 'png' | 'webp'> = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
const limits = { pixels: 40_000_000, shortestSide: 200 };
export const variantWidths = [640, 1024, 1600];

export type RejectReason = 'type' | 'mismatch' | 'animated' | 'pixels' | 'small' | 'corrupt';
export class ImageRejected extends Error {
  reason: RejectReason;

  // No parameter property: the unit tests run this file with Node's type stripping, which has no TypeScript-only syntax
  constructor(reason: RejectReason) {
    super(`image rejected: ${reason}`);
    this.reason = reason;
  }
}

export type ProcessedVariant = { width: number; height: number; format: 'webp' | 'jpeg'; contentType: string; bytes: Uint8Array };
export type ProcessedImage = { variants: ProcessedVariant[]; width: number; height: number; contentHash: string };

const white = { r: 255, g: 255, b: 255 };
const swapsSides = (orientation: number | undefined) => orientation !== undefined && orientation >= 5 && orientation <= 8;

// `declaredType` is what the browser said the file was; the real format decides, and a file that is not what it said is refused
export const processImage = async (input: Uint8Array, declaredType?: string): Promise<ProcessedImage> => {
  const open = () => sharp(input, { limitInputPixels: limits.pixels, failOn: 'error' });
  // The header is read with no pixel limit (it decodes nothing), so a huge picture is told apart from a broken one. sharp() itself throws on an
  // empty input, so the constructor is inside the try
  const meta = await (async () => sharp(input, { limitInputPixels: false }).metadata())().catch((error: unknown) => {
    throw new ImageRejected(error instanceof Error && /unsupported image format/i.test(error.message) ? 'type' : 'corrupt');
  });
  const format = meta.format && ['jpeg', 'png', 'webp'].includes(meta.format) ? meta.format : undefined;
  if (!format) throw new ImageRejected('type');
  if (declaredType !== undefined && accepted[declaredType] !== format) throw new ImageRejected('mismatch');
  if ((meta.pages ?? 1) > 1) throw new ImageRejected('animated');
  const { width: rawWidth = 0, height: rawHeight = 0 } = meta;
  if (rawWidth * rawHeight > limits.pixels) throw new ImageRejected('pixels');
  // The upright picture's sides: a phone held sideways stores the sensor's width and height with an orientation of 6 or 8
  const [width, height] = swapsSides(meta.orientation) ? [rawHeight, rawWidth] : [rawWidth, rawHeight];
  if (Math.min(width, height) < limits.shortestSide) throw new ImageRejected('small');

  const widths = [...new Set(variantWidths.map((target) => Math.min(target, width)))].sort((a, b) => a - b);
  const encode = async (target: number, as: ProcessedVariant['format']): Promise<ProcessedVariant> => {
    const upright = open().autoOrient().resize({ width: target, withoutEnlargement: true });
    const pipeline = as === 'webp' ? upright.webp({ quality: 80 }) : upright.flatten({ background: white }).jpeg({ quality: 82, mozjpeg: true });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

    return { width: info.width, height: info.height, format: as, contentType: as === 'webp' ? 'image/webp' : 'image/jpeg', bytes: new Uint8Array(data) };
  };

  try {
    const variants = (await Promise.all(widths.flatMap((target) => [encode(target, 'webp'), encode(target, 'jpeg')]))).sort((a, b) => a.width - b.width);
    const widest = variants.filter((variant) => variant.format === 'webp').at(-1);
    if (!widest) throw new ImageRejected('corrupt');

    return { variants, width: widest.width, height: widest.height, contentHash: createHash('sha256').update(widest.bytes).digest('hex') };
  } catch (error) {
    // A file whose header reads fine and whose pixels do not (a truncated upload) fails here
    throw error instanceof ImageRejected ? error : new ImageRejected('corrupt');
  }
};
