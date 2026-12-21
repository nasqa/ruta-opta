import type { Cover } from './dto';

type Variant = { key: string; width: number; height: number; format: string; bytes: number };
type Asset = { alt: string; variants: Variant[] };

// Best format first; the last one present is the <img> every browser can read, the ones before it are <source>s
const preference = ['avif', 'webp', 'jpeg', 'jpg', 'png'];
const mime = (format: string) => `image/${format === 'jpg' ? 'jpeg' : format}`;
const rank = (format: string) => (preference.includes(format) ? preference.indexOf(format) : preference.length);

// Builds <picture>'s parts from a media asset's processed variants. A variant of a format the list does not know is left out, so a new format
// a later workstream writes cannot reach a page before the page knows it. Null when there is nothing a browser can show, or no address to show it at
export const toCover = (asset: Asset, urlOf: (key: string) => string | null): Cover | null => {
  const known = asset.variants.filter((variant) => preference.includes(variant.format));
  const formats = [...new Set(known.map((variant) => variant.format))].sort((a, b) => rank(a) - rank(b));
  const lists = formats.flatMap((format) => {
    const variants = known.filter((variant) => variant.format === format).sort((a, b) => a.width - b.width);
    const urls = variants.map((variant) => urlOf(variant.key));
    return urls.every((url) => url !== null)
      ? [{ format, srcSet: variants.map((variant, index) => `${urls[index]} ${variant.width}w`).join(', '), src: String(urls.at(-1)), variants }]
      : [];
  });
  const fallback = lists.at(-1);
  const widest = known.reduce<Variant | null>((best, variant) => (best && best.width >= variant.width ? best : variant), null);
  if (!fallback || !widest) return null;

  return {
    alt: asset.alt,
    width: widest.width,
    height: widest.height,
    sources: lists.slice(0, -1).map(({ format, srcSet }) => ({ type: mime(format), srcSet })),
    fallback: { src: fallback.src, srcSet: fallback.srcSet },
  };
};

// What a page draws is what the published revision says, never the media record: the cover's alt was kept in the revision when an editor
// published it, and a body picture's alt is in the body. A record changed later by anyone changes nothing public until an editor publishes again.
// The record supplies only the variants, which are made once and never change. A revision without a kept alt draws the picture as decorative
export const coverPicture = (revisionAlt: string | null, asset: { variants: Variant[] }, urlOf: (key: string) => string | null) =>
  toCover({ alt: revisionAlt ?? '', variants: asset.variants }, urlOf);

export const bodyPicture = (picture: Cover, bodyAlt: unknown): Cover => ({ ...picture, alt: typeof bodyAlt === 'string' ? bodyAlt : '' });
