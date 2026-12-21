import { illustrationPreview } from '@/modules/illustrations/server';

// An illustration candidate's picture, for the desk's panel: private (a candidate has no public address until it is chosen), checked against the
// session on every request and never stored by a cache. The name ends in .webp so the proxy leaves the path alone
export const GET = async (_request: Request, { params }: RouteContext<'/[locale]/blog/desk/[id]/illustrations/preview/[file]'>) => {
  const { id, file } = await params;

  return illustrationPreview(id, file);
};
