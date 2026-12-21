import 'server-only';
import { env } from '../env';
import type { CachePurgePort } from './ports';
import { selectCachePurge } from './cache-purge-select';

let cached: CachePurgePort | undefined;
// Chosen by CACHE_PURGE_ADAPTER; the production build refuses the stand-in
export const cachePurge = (): CachePurgePort => (cached ??= selectCachePurge(env()));

// The public address of a stored object, the one readers were given: the media origin and the key. Nothing without that origin (a dev server
// with no CDN has nothing cached)
export const publicUrlsOf = (keys: readonly string[], base = env().MEDIA_PUBLIC_BASE_URL) =>
  base ? keys.map((key) => new URL(key, base.endsWith('/') ? base : `${base}/`).href) : [];

// Purges the URLs of public keys (media/ or og/) after their objects were deleted, never before: a request in between would cache the object again
export const purgePublicKeys = async (keys: readonly string[]) => {
  const urls = publicUrlsOf(keys);
  if (urls.length > 0) await cachePurge().purgeUrls(urls);
};
