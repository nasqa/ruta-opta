import type { CaptchaPort } from './ports';

const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
// Turnstile tokens are at most 2048 characters (Cloudflare's server-side validation guide)
const maxTokenLength = 2048;

type Config = { secret: string; fetch?: typeof fetch; timeoutMs?: number };

// Fails closed: a missing token, an unreachable siteverify or any answer but success: true is a refusal, and the log never holds the token
export const createTurnstileCaptcha = ({ secret, fetch: doFetch = fetch, timeoutMs = 4000 }: Config): CaptchaPort => ({
  verify: async (token) => {
    if (!token || token.length > maxTokenLength) return false;
    try {
      const response = await doFetch(siteverify, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret, response: token }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return false;
      const body: unknown = await response.json();
      return typeof body === 'object' && body !== null && 'success' in body && body.success === true;
    } catch (error) {
      console.error(`turnstile: siteverify failed (${error instanceof Error ? error.name : 'unknown'})`);
      return false;
    }
  },
});
