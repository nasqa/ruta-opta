import type { CachePurgePort } from './ports';

// Cloudflare's purge by URL: POST /zones/{zone_id}/purge_cache with { files: [absolute URLs] }, a bearer token with the Cache Purge permission and
// nothing else. The API takes at most 100 URLs a call on every plan but Enterprise. A 200 can still carry success: false (error 1016 when it
// could not accept some of the items), so the body decides, not the status. The token is never put in a message
type Config = { zoneId: string; token: string; fetch?: typeof fetch };

const endpoint = 'https://api.cloudflare.com/client/v4/zones';
export const urlsPerCall = 100;
const timeoutMs = 10_000;

export const createCloudflareCachePurge = ({ zoneId, token, fetch: doFetch = fetch }: Config): CachePurgePort => {
  const purgeChunk = async (files: string[]) => {
    const response = await doFetch(`${endpoint}/${encodeURIComponent(zoneId)}/purge_cache`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ files }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body: unknown = await response.json().catch(() => null);
    const accepted = typeof body === 'object' && body !== null && 'success' in body && body.success === true;
    if (response.ok && accepted) return;
    const codes = typeof body === 'object' && body !== null && 'errors' in body && Array.isArray(body.errors) ? body.errors.flatMap((error: unknown) => (typeof error === 'object' && error !== null && 'code' in error ? [String(error.code)] : [])) : [];
    throw new Error(`cache purge: Cloudflare answered ${response.status}${codes.length > 0 ? ` (error ${codes.join(', ')})` : ''}`);
  };

  return {
    purgeUrls: async (urls) => {
      const unique = [...new Set(urls)];
      for (let start = 0; start < unique.length; start += urlsPerCall) await purgeChunk(unique.slice(start, start + urlsPerCall));
    },
  };
};
