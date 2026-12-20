import type { CaptchaPort } from './ports';
import { standInCaptchaToken } from './captcha-token';

export const createStandInCaptcha = (): CaptchaPort => ({ verify: async (token) => token === standInCaptchaToken });
