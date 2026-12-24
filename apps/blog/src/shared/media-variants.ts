// How an uploaded image is named in storage and which of its variants a post body points at. Shared because three modules agree on it and
// none may import another: media writes the variants, the editor puts one in a body and checks it, the reader renders them
export type MediaVariant = { key: string; width: number; height: number; format: string; bytes: number };

export const uploadExtensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// The private original is named by what the browser declared, so the processing step can compare it with what the file really is
export const uploadKey = (assetId: string, contentType: string) => `uploads/${assetId}.${uploadExtensions[contentType] ?? 'bin'}`;
export const declaredTypeOf = (key: string) => Object.entries(uploadExtensions).find(([, extension]) => key.endsWith(`.${extension}`))?.[0];

const extensionOf = (format: string) => (format === 'webp' ? 'webp' : 'jpg');
// Where a processed variant of an upload is public
export const variantKey = (assetId: string, width: number, format: 'webp' | 'jpeg') => `media/${assetId}/${width}.${extensionOf(format)}`;

// An upload's variants are born private, under staged/, where only the desk's preview route reads them. They get a media/ copy when an editor
// publishes a post that uses them, and lose it when no published revision does. The row keeps the staged key (where the bytes always are);
// publicKeyOf says where the public copy lives. A key that is not staged is already public (an illustration, or an upload from before staging)
// and maps to itself
export const stagedPrefix = 'staged/';
export const publicPrefix = 'media/';
export const stagedVariantKey = (assetId: string, width: number, format: 'webp' | 'jpeg') => `${stagedPrefix}${assetId}/${width}.${extensionOf(format)}`;
export const isStagedKey = (key: string) => key.startsWith(stagedPrefix);
export const publicKeyOf = (key: string) => (isStagedKey(key) ? `${publicPrefix}${key.slice(stagedPrefix.length)}` : key);
const stagedKeyOf = (key: string) => (key.startsWith(publicPrefix) ? `${stagedPrefix}${key.slice(publicPrefix.length)}` : key);
// Every address one variant can have, so erasing it leaves none behind
export const keysOfVariant = (key: string) => [...new Set([key, publicKeyOf(key), stagedKeyOf(key)])];

// The desk shows an upload through a route that checks the session, named for the variant: <asset id>-<width>.<webp|jpg>. The route reads the row's
// own variant list for it, so no storage key is ever built from a URL
export const previewFile = (assetId: string, variant: { width: number; format: string }) => `${assetId}-${variant.width}.${extensionOf(variant.format)}`;
// The same name from a variant's storage key, whose last segment is <width>.<webp|jpg>
export const previewFileOfKey = (assetId: string, key: string) => `${assetId}-${key.slice(key.lastIndexOf('/') + 1)}`;
export const parsePreviewFile = (file: string) => {
  const found = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-(\d{2,5})\.(webp|jpg)$/.exec(file);

  return found ? { assetId: found[1] as string, width: Number(found[2]), extension: found[3] as 'webp' | 'jpg' } : null;
};
export const variantMatches = (variant: { width: number; format: string }, wanted: { width: number; extension: string }) => variant.width === wanted.width && extensionOf(variant.format) === wanted.extension;

// The picture a body's image node uses as its src: the widest WebP (the narrower ones and the JPEG fallbacks are for srcset and <picture>)
export const canonicalVariant = (variants: readonly MediaVariant[]) =>
  variants.filter((variant) => variant.format === 'webp').reduce<MediaVariant | undefined>((widest, variant) => (!widest || variant.width > widest.width ? variant : widest), undefined);
// What a small thumbnail loads
export const smallestVariant = (variants: readonly MediaVariant[]) =>
  variants.filter((variant) => variant.format === 'webp').reduce<MediaVariant | undefined>((smallest, variant) => (!smallest || variant.width < smallest.width ? variant : smallest), undefined);
