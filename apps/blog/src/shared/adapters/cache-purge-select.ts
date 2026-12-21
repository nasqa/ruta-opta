import { createCloudflareCachePurge } from './cache-purge-cloudflare';
import { createStandInCachePurge } from './cache-purge-stand-in';
import type { CachePurgePort } from './ports';

// The two adapters, chosen by CACHE_PURGE_ADAPTER. Pure (the environment comes in as a value), so the choice is tested without a server. Anything
// but a known adapter, or a Cloudflare one without its zone and token, throws: a purge that quietly does nothing would leave a deleted photo in
// the CDN's cache for a year
type Selection = {
  CACHE_PURGE_ADAPTER: string;
  CLOUDFLARE_ZONE_ID?: string;
  CLOUDFLARE_PURGE_TOKEN?: string;
  STANDIN_DIR: string;
};

export const selectCachePurge = (env: Selection): CachePurgePort => {
  if (env.CACHE_PURGE_ADAPTER === 'stand-in') return createStandInCachePurge(env.STANDIN_DIR);
  if (env.CACHE_PURGE_ADAPTER !== 'cloudflare') throw new Error('CACHE_PURGE_ADAPTER is cloudflare or stand-in');
  const { CLOUDFLARE_ZONE_ID: zoneId, CLOUDFLARE_PURGE_TOKEN: token } = env;
  // env() refuses a cloudflare adapter without these; this keeps a broken invariant from falling back to something else
  if (!zoneId || !token) throw new Error('CACHE_PURGE_ADAPTER=cloudflare needs CLOUDFLARE_ZONE_ID and CLOUDFLARE_PURGE_TOKEN');

  return createCloudflareCachePurge({ zoneId, token });
};
