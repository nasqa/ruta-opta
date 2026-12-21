import type { CachePurgePort } from './ports';

// Cloudflare's purge by URL: POST /zones/{zone_id}/purge_cache with { files: [absolute URLs] }, a bearer token with the Cache Purge permission and
// nothing else. The API takes at most 100 URLs a call on every plan but Enterprise. A 200 can still carry success: false (error 1016 when it
// could not accept some of the items), so the body decides, not the status. The token is never put in a message
type Config = { zoneId: string; token: string; fetch?: typeof fetch };

const endpoint = 'https://api.cloudflare.com/client/v4/zones';
export const urlsPerCall = 100;

// What a failure says: the HTTP status and Cloudflare's error codes, never the token or the body. A caller may keep status in a log or a column
export class CachePurgeError extends Error {
  status: number;
  constructor(status: number, codes: string[]) {
    super(`cache purge: Cloudflare answered ${status}${codes.length > 0 ? ` (error ${codes.join(', ')})` : ''}`);
    this.name = 'CachePurgeError';
    this.status = status;
  }
}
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
    throw new CachePurgeError(response.status, codes);
  };

  return {
    purgeUrls: async (urls) => {
      const unique = [...new Set(urls)];
      for (let start = 0; start < unique.length; start += urlsPerCall) await purgeChunk(unique.slice(start, start + urlsPerCall));
    },
  };
};
