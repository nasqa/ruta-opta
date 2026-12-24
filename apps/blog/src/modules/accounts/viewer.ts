import 'server-only';
import { headers } from 'next/headers';
import { can, roles } from '@/shared/auth/policy';
import { auth } from '@/shared/auth/server';
import type { Viewer } from './dto';

// Who is reading, as little of it as the header needs. It runs on every reader's page view, so it writes nothing: auth.api does not go through Better
// Auth's rate limiter (which keeps the address of whoever calls /api/auth/get-session), a request without a session cookie never reaches the database,
// and disableRefresh leaves the session of someone signed in as it is: the desk and the account go on renewing it (tests/blog-viewer.test.mjs)
export const getViewer = async (): Promise<Viewer> => {
  const session = await auth.api.getSession({ headers: await headers(), query: { disableRefresh: true } });
  if (!session) return 'none';

  return can({ userId: session.user.id, role: roles.find((role) => role === session.user.role) ?? 'reader', authorId: null }, 'post:create') ? 'writer' : 'reader';
};
