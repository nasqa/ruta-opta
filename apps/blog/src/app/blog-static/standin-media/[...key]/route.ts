import { connection } from 'next/server';
import { standInStorage } from '@/shared/adapters/storage';

// The public face of the stand-in storage: what R2's public domain serves in production, for media/ and og/ only. With any other adapter this
// does not exist. It sits under /blog-static, which the landing's rewrite already sends to this app
export const GET = async (_request: Request, { params }: RouteContext<'/blog-static/standin-media/[...key]'>) => {
  await connection();
  const store = standInStorage();
  if (!store) return new Response(null, { status: 404 });
  const { key } = await params;

  return store.serve(key.join('/'));
};
