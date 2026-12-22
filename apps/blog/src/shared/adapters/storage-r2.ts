import { AwsV4Signer } from 'aws4fetch';
import { StorageError, type StoragePort, type StoredObject } from './ports';
import { assertStorageKey, assertUploadKey, isPublicKey, readCapped } from './storage-keys';

// Cloudflare R2 through its S3 API: path-style on the account's endpoint, region "auto" (R2 ignores it, SigV4 needs one). aws4fetch signs;
// every request is signed in the header, only the browser's upload URL is signed in the query
type Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  // media/ and og/ only: the bucket behind the public custom domain, which therefore holds nothing that is not meant to be seen
  bucket: string;
  // uploads/ and staged/: a bucket with no custom domain and no public development URL, so a private object has no public address at all
  privateBucket: string;
  // Where the public prefixes (media/, og/) are served: a custom domain on the public bucket
  publicBaseUrl: string;
  // A presigned upload URL stops working after this many seconds (aws4fetch would default to 24 hours)
  presignSeconds?: number;
  // Where the S3 API answers: the account's own endpoint, unless a test stands a local server in its place
  endpoint?: string;
  // The first wait before a request is sent again; it doubles each time
  retryMs?: number;
  fetch?: typeof fetch;
};

const retries = 4;

export const createR2Storage = ({ accountId, accessKeyId, secretAccessKey, bucket, privateBucket, publicBaseUrl, presignSeconds = 300, retryMs = 100, endpoint = `https://${accountId}.r2.cloudflarestorage.com`, fetch: doFetch }: Config): StoragePort => {
  const credentials = { accessKeyId, secretAccessKey, service: 's3', region: 'auto' };
  // The key's prefix picks the bucket: a custom domain serves a whole bucket, so a private object must never sit in the public one
  const objectUrl = (key: string) => `${endpoint}/${isPublicKey(assertStorageKey(key)) ? bucket : privateBucket}/${key}`;
  // Signed first, then sent as an address and its bytes, never as a Request: Next's patched fetch rebuilds a Request with a stream for a body, so
  // the PUT would leave chunked, with no Content-Length, and S3 refuses that (tests/blog-storage-next.test.mjs). A 5xx or a 429 is signed and sent again
  const send = async (key: string, { method, headers, body }: { method: string; headers?: Record<string, string>; body?: Uint8Array }, attempt = 0): Promise<Response> => {
    const signed = await new AwsV4Signer({ ...credentials, url: objectUrl(key), method, headers }).sign();
    const response = await (doFetch ?? fetch)(signed.url.href, { method, headers: signed.headers, body: body as BodyInit | undefined });
    if ((response.status < 500 && response.status !== 429) || attempt === retries) return response;
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, retryMs * 2 ** attempt * (0.5 + Math.random() / 2)));

    return send(key, { method, headers, body }, attempt + 1);
  };

  return {
    presignUpload: async (key, contentType, bytes) => {
      const url = new URL(objectUrl(assertUploadKey(key)));
      url.searchParams.set('X-Amz-Expires', String(presignSeconds));
      // allHeaders: aws4fetch leaves content-type and content-length out of the signature unless told, and they are the two that matter. The
      // browser adds Content-Length itself, so the page sends only Content-Type, the one header the bucket's CORS rule allows
      const signed = await new AwsV4Signer({
        ...credentials,
        url: url.href,
        method: 'PUT',
        headers: { 'Content-Type': contentType, 'Content-Length': String(bytes) },
        signQuery: true,
        allHeaders: true,
      }).sign();

      return { url: signed.url.href, headers: { 'Content-Type': contentType } };
    },

    get: async (key, maxBytes = Number.POSITIVE_INFINITY) => {
      const response = await send(key, { method: 'GET' });
      if (response.status === 404) return null;
      if (!response.ok) throw new StorageError('read', response.status);

      return readCapped(response, maxBytes);
    },

    put: async (key, body, contentType, cacheControl): Promise<StoredObject> => {
      const response = await send(key, { method: 'PUT', headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl }, body });
      if (!response.ok) throw new StorageError('write', response.status);

      return { key, contentType, bytes: body.byteLength };
    },

    delete: async (key) => {
      const response = await send(key, { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw new StorageError('delete', response.status);
    },

    publicUrl: (key) => {
      // A private upload has no public address, whatever the bucket's domain would serve
      if (!isPublicKey(key)) throw new Error('storage: only media/ and og/ objects are public');
      return `${publicBaseUrl.replace(/\/+$/, '')}/${key}`;
    },
  };
};
