import { standInStorage } from '@/shared/adapters/storage';

// The browser's upload for the stand-in storage (dev and e2e): the URL storage().presignUpload gave it, signed and short-lived. With any other
// adapter this does not exist
export const PUT = async (request: Request, { params }: RouteContext<'/api/standin-storage/[...key]'>) => {
  const store = standInStorage();
  if (!store) return new Response(null, { status: 404 });
  const { key } = await params;

  return store.receiveUpload(request, key.join('/'));
};
