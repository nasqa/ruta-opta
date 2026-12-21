import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/shared/auth/server';

// Better Auth answers every /api/auth/* request. Outside [locale] and blog-neutral, so Google's redirect URI and the session cookie survive
// the platform's arrival
export const { GET, POST } = toNextJsHandler(auth);
