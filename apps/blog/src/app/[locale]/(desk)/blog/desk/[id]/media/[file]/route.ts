import { z } from 'zod';
import { mediaPreview } from '@/modules/media/server';

// An upload's picture for the desk, while its post is not published: private, checked against the session on every request and never stored by a
// cache. The name ends in .webp or .jpg so the proxy leaves the path alone. Anything that is not a post id is the same 404 as a picture that is not there
export const GET = async (_request: Request, { params }: RouteContext<'/[locale]/blog/desk/[id]/media/[file]'>) => {
  const { id, file } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });

  return mediaPreview(id, file);
};
