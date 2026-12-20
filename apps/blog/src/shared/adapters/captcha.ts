import 'server-only';
import { env } from '../env';
import { createStandInCaptcha } from './captcha-stand-in';
import { createTurnstileCaptcha } from './captcha-turnstile';
import type { CaptchaPort } from './ports';

let cached: CaptchaPort | undefined;

const create = (): CaptchaPort => {
  const { CAPTCHA_ADAPTER, TURNSTILE_SECRET_KEY } = env();
  if (CAPTCHA_ADAPTER === 'stand-in') return createStandInCaptcha();
  // env() refuses a turnstile adapter without its secret; this keeps a broken invariant from falling back to the stand-in
  if (!TURNSTILE_SECRET_KEY) throw new Error('CAPTCHA_ADAPTER=turnstile needs TURNSTILE_SECRET_KEY');
  return createTurnstileCaptcha({ secret: TURNSTILE_SECRET_KEY });
};

// Chosen by CAPTCHA_ADAPTER; the production build refuses the stand-in
export const captcha = (): CaptchaPort => (cached ??= create());
