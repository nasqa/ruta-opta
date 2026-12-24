import { connection } from 'next/server';
import { getViewer } from '@/modules/accounts/server';

// What the header of a cached page asks after it loads: nobody, a reader or someone who writes, and nothing else about them. Never cached: the
// landing rewrites /api/auth/* here with the browser's cookie, and a shared copy would show one person's header to another
export const GET = async () => {
  await connection();

  return Response.json({ viewer: await getViewer() }, { headers: { 'Cache-Control': 'private, no-store' } });
};
