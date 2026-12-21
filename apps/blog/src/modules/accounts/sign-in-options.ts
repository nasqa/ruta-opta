import { standInCaptchaToken } from '@/shared/adapters/captcha-token';
import type { Env } from '@/shared/env';

// What the sign-in sheet needs from the server: whether Google and the e-mailed code are on (MAIL_ADAPTER=off turns the code off, and env.ts
// then requires Google, so at least one is always on) and which captcha to show. Read at request time, since NEXT_PUBLIC_* values
// are inlined at build and the stand-in's token must not ship to the reader's bundle. A stand-in is the dev and e2e adapter, never production
export type SignInOptions = {
  google: boolean;
  email: boolean;
  captcha: { kind: 'turnstile'; siteKey: string } | { kind: 'stand-in'; token: string };
};

type Source = Pick<Env, 'AUTH_GOOGLE_CLIENT_ID' | 'AUTH_GOOGLE_CLIENT_SECRET' | 'MAIL_ADAPTER' | 'CAPTCHA_ADAPTER' | 'NEXT_PUBLIC_TURNSTILE_SITE_KEY'>;

// Pure (the environment comes in as a value), so the launch configuration has a test; server.ts hands it env()
export const signInOptionsFrom = ({ AUTH_GOOGLE_CLIENT_ID, AUTH_GOOGLE_CLIENT_SECRET, MAIL_ADAPTER, CAPTCHA_ADAPTER, NEXT_PUBLIC_TURNSTILE_SITE_KEY }: Source): SignInOptions => ({
  google: Boolean(AUTH_GOOGLE_CLIENT_ID && AUTH_GOOGLE_CLIENT_SECRET),
  email: MAIL_ADAPTER !== 'off',
  captcha: CAPTCHA_ADAPTER === 'turnstile' && NEXT_PUBLIC_TURNSTILE_SITE_KEY ? { kind: 'turnstile', siteKey: NEXT_PUBLIC_TURNSTILE_SITE_KEY } : { kind: 'stand-in', token: standInCaptchaToken },
});
