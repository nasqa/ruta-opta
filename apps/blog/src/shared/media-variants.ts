// How an uploaded image is named in storage and which of its variants a post body points at. Shared because three modules agree on it and
// none may import another: media writes the variants, the editor puts one in a body and checks it, the reader renders them
export type MediaVariant = { key: string; width: number; height: number; format: string; bytes: number };

export const uploadExtensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// The private original is named by what the browser declared, so the processing step can compare it with what the file really is
export const uploadKey = (assetId: string, contentType: string) => `uploads/${assetId}.${uploadExtensions[contentType] ?? 'bin'}`;
export const declaredTypeOf = (key: string) => Object.entries(uploadExtensions).find(([, extension]) => key.endsWith(`.${extension}`))?.[0];

export const variantKey = (assetId: string, width: number, format: 'webp' | 'jpeg') => `media/${assetId}/${width}.${format === 'webp' ? 'webp' : 'jpg'}`;

// The picture a body's image node uses as its src: the widest WebP (the narrower ones and the JPEG fallbacks are for srcset and <picture>)
export const canonicalVariant = (variants: readonly MediaVariant[]) =>
  variants.filter((variant) => variant.format === 'webp').reduce<MediaVariant | undefined>((widest, variant) => (!widest || variant.width > widest.width ? variant : widest), undefined);
