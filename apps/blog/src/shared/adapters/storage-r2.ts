import { AwsClient, AwsV4Signer } from 'aws4fetch';
import { type StoragePort, type StoredObject } from './ports';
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
  fetch?: typeof fetch;
};

export const createR2Storage = ({ accountId, accessKeyId, secretAccessKey, bucket, privateBucket, publicBaseUrl, presignSeconds = 300, fetch: doFetch }: Config): StoragePort => {
  const credentials = { accessKeyId, secretAccessKey, service: 's3', region: 'auto' };
  const client = new AwsClient(credentials);
  // The key's prefix picks the bucket: a custom domain serves a whole bucket, so a private object must never sit in the public one
  const objectUrl = (key: string) => `https://${accountId}.r2.cloudflarestorage.com/${isPublicKey(assertStorageKey(key)) ? bucket : privateBucket}/${key}`;
  // Tests give their own fetch; otherwise aws4fetch's, which retries a 5xx or 429 with backoff
  const send = (key: string, init: RequestInit) =>
    doFetch ? client.sign(objectUrl(key), init).then(doFetch) : client.fetch(objectUrl(key), init);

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
      if (!response.ok) throw new Error(`storage: R2 answered ${response.status} to a read`);

      return readCapped(response, maxBytes);
    },

    put: async (key, body, contentType, cacheControl): Promise<StoredObject> => {
      const response = await send(key, { method: 'PUT', headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl }, body: body as BodyInit });
      if (!response.ok) throw new Error(`storage: R2 answered ${response.status} to a write`);

      return { key, contentType, bytes: body.byteLength };
    },

    delete: async (key) => {
      const response = await send(key, { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw new Error(`storage: R2 answered ${response.status} to a delete`);
    },

    publicUrl: (key) => {
      // A private upload has no public address, whatever the bucket's domain would serve
      if (!isPublicKey(key)) throw new Error('storage: only media/ and og/ objects are public');
      return `${publicBaseUrl.replace(/\/+$/, '')}/${key}`;
    },
  };
};
