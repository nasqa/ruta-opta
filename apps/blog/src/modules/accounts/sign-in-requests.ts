// The browser's three calls to Better Auth (the sheet uses plain fetch: its React client would add to every reader route's bundle). Each answers
// one of a few outcomes the sheet has a message for. Fetch is a parameter so the mapping has a test
type Fetch = typeof fetch;

export type SendCodeResult = 'sent' | 'captcha' | 'tooMany' | 'mail' | 'generic';
export type VerifyCodeResult = 'ok' | 'wrong' | 'tooMany' | 'notAllowed' | 'generic';
export type GoogleResult = { url: string } | 'captcha' | 'tooMany' | 'generic';

// A connection that stalls without failing would leave the form waiting: it ends here, and reads as any other failure
const giveUpAfterMs = 30_000;

// The token of an invitation goes in a header of our own requests, so it reaches no address, no log line and no other site
const post = async (doFetch: Fetch, path: string, body: unknown, { captchaToken, invite, language }: { captchaToken?: string; invite?: string; language?: string } = {}) => {
  try {
    const response = await doFetch(`/api/auth${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(captchaToken && { 'x-captcha-response': captchaToken }), ...(invite && { 'x-invite-token': invite }), ...(language && { 'x-page-language': language }) },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(giveUpAfterMs),
    });
    const data: unknown = await response.json().catch(() => null);

    return { status: response.status, data };
  } catch {
    return { status: 0, data: null };
  }
};

const field = (data: unknown, name: string) => (typeof data === 'object' && data !== null && name in data ? (data as Record<string, unknown>)[name] : undefined);
const codeOf = (data: unknown) => String(field(data, 'code') ?? '');

// `language` is the page's: the e-mail comes in it
export const sendCode = async (email: string, captchaToken: string, doFetch: Fetch = fetch, invite?: string, language?: string): Promise<SendCodeResult> => {
  const { status, data } = await post(doFetch, '/email-otp/send-verification-otp', { email, type: 'sign-in' }, { captchaToken, invite, language });
  if (status === 200) return 'sent';
  if (codeOf(data) === 'CAPTCHA_FAILED') return 'captcha';
  if (status === 429) return 'tooMany';

  return status >= 500 ? 'mail' : 'generic';
};

export const verifyCode = async (email: string, otp: string, doFetch: Fetch = fetch, invite?: string): Promise<VerifyCodeResult> => {
  const { status, data } = await post(doFetch, '/sign-in/email-otp', { email, otp }, { invite });
  if (status === 200 && field(data, 'token')) return 'ok';
  if (status === 429) return 'tooMany';
  if (status === 403 && /not_allowed/i.test(codeOf(data) + String(field(data, 'message') ?? ''))) return 'notAllowed';

  // An invalid, expired or used-up code reads the same to the person: ask for a new one
  return status === 400 || status === 403 ? 'wrong' : 'generic';
};

export const startGoogle = async (next: string, errorPath: string, captchaToken: string, doFetch: Fetch = fetch, invite?: string): Promise<GoogleResult> => {
  const { status, data } = await post(doFetch, '/sign-in/social', { provider: 'google', callbackURL: next, errorCallbackURL: errorPath }, { captchaToken, invite });
  const url = field(data, 'url');
  if (status === 200 && typeof url === 'string') return { url };
  if (codeOf(data) === 'CAPTCHA_FAILED') return 'captcha';

  return status === 429 ? 'tooMany' : 'generic';
};

export const signOut = async (doFetch: Fetch = fetch) => (await post(doFetch, '/sign-out', {})).status === 200;
