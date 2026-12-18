import manifest from './media-manifest.json';

// The photos live on a media host outside this public repository (docs/media.md). Unset, the home renders exactly as it did
// before them: the dark-launch switch, set in Netlify only once the privacy actions that block it are closed
const base = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? '').replace(/\/+$/, '');

if (base && !/^(https:\/\/|\/)/.test(base)) throw new Error(`NEXT_PUBLIC_MEDIA_BASE_URL must be https:// or a local path, not ${base}`);

export const mediaOn = base !== '';

export type PhotoId = keyof typeof manifest.photos;
export type Crop = { width: number; height: number; widths: number[] };

export const photoCrop = (id: PhotoId, crop: string): Crop => {
  const found = (manifest.photos[id].crops as Record<string, Crop>)[crop];
  if (!found) throw new Error(`The media manifest has no ${crop} crop of ${id}`);
  return found;
};

export const photoUrl = (id: PhotoId, crop: string, width: number, ext: string) =>
  `${base}/p/${id}.${manifest.photos[id].hash}/${crop}-${width}.${ext}`;
