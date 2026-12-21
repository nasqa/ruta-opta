// The one token the stand-in captcha accepts. It is public by design: the stand-in exists only in dev and e2e (the production build refuses
// CAPTCHA_ADAPTER=stand-in), and the sign-in sheet's stand-in widget imports it too
export const standInCaptchaToken = 'stand-in-captcha-token';
