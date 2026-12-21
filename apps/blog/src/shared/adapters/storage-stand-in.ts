import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { ObjectTooLargeError, type StoragePort, type StoredObject } from './ports';
import { assertStorageKey, assertUploadKey, isPublicKey, isUploadKey, readCapped } from './storage-keys';

// The storage for dev and e2e: objects are files under <dir>/storage/<key> (their content type and cache header in <dir>/storage/.meta/<key>.json,
// a folder no key can name), and the two HTTP faces R2 would have are two route handlers that call receiveUpload and serve below. Nothing
// leaves the machine. It behaves like R2 where it matters: the upload URL expires and is good only for the signed content type and exact
// length, and an uploads/ object has no public address
export const uploadRoute = '/api/standin-storage/';
export const publicRoute = '/blog-static/standin-media/';

type Config = { dir: string; secret: string; now?: () => number; presignSeconds?: number };
type Meta = { contentType: string; cacheControl: string };

export type StandInStorage = StoragePort & {
  // The PUT route: checks the signed query against the request and writes the object. Answers with the status R2 would
  receiveUpload: (request: Request, key: string) => Promise<Response>;
  // The public GET route: only media/ and og/ objects, never an upload
  serve: (key: string) => Promise<Response>;
};

const status = (code: number) => new Response(null, { status: code });

export const createStandInStorage = ({ dir, secret, now = Date.now, presignSeconds = 300 }: Config): StandInStorage => {
  const root = join(resolve(dir), 'storage');
  const objectPath = (key: string) => join(root, assertStorageKey(key));
  const metaPath = (key: string) => join(root, '.meta', `${assertStorageKey(key)}.json`);
  const sign = (key: string, contentType: string, bytes: number, expires: number) =>
    createHmac('sha256', secret).update(['PUT', key, contentType, bytes, expires].join('\n')).digest('hex');

  const read = async (key: string, maxBytes = Number.POSITIVE_INFINITY) => {
    const path = objectPath(key);
    const size = await stat(path).then((file) => file.size, () => null);
    if (size === null) return null;
    if (size > maxBytes) throw new ObjectTooLargeError(maxBytes);

    return new Uint8Array(await readFile(path));
  };

  const write = async (key: string, body: Uint8Array, meta: Meta) => {
    // Written next to its place and renamed into it, so a reader never sees half an object
    const path = objectPath(key);
    const temporary = `${path}.${process.pid}.tmp`;
    await mkdir(dirname(path), { recursive: true });
    await mkdir(dirname(metaPath(key)), { recursive: true });
    await writeFile(temporary, body);
    await rename(temporary, path);
    await writeFile(metaPath(key), JSON.stringify(meta));
  };

  return {
    presignUpload: async (key, contentType, bytes) => {
      assertUploadKey(key);
      const expires = Math.floor(now() / 1000) + presignSeconds;
      const query = new URLSearchParams({ bytes: String(bytes), expires: String(expires), signature: sign(key, contentType, bytes, expires) });

      return { url: `${uploadRoute}${key}?${query}`, headers: { 'Content-Type': contentType } };
    },

    get: (key, maxBytes) => read(key, maxBytes),

    put: async (key, body, contentType, cacheControl): Promise<StoredObject> => {
      await write(key, body, { contentType, cacheControl });
      return { key, contentType, bytes: body.byteLength };
    },

    delete: async (key) => {
      await Promise.all([rm(objectPath(key), { force: true }), rm(metaPath(key), { force: true })]);
    },

    publicUrl: (key) => {
      if (!isPublicKey(key)) throw new Error('storage: only media/ and og/ objects are public');
      return `${publicRoute}${key}`;
    },

    receiveUpload: async (request, key) => {
      if (request.method !== 'PUT' || !isUploadKey(key)) return status(404);
      const query = new URL(request.url).searchParams;
      const bytes = Number(query.get('bytes'));
      const expires = Number(query.get('expires'));
      const contentType = request.headers.get('content-type') ?? '';
      const given = Buffer.from(query.get('signature') ?? '', 'hex');
      const expected = Buffer.from(sign(key, contentType, bytes, expires), 'hex');
      // The signature covers the content type the browser sent, so a different one fails here as it would on R2
      if (!Number.isInteger(bytes) || !Number.isInteger(expires) || given.length !== expected.length || !timingSafeEqual(given, expected)) return status(403);
      if (expires * 1000 < now()) return status(403);

      const body = await readCapped(request, bytes).catch(() => null);
      // Exactly the signed length: a shorter body is as wrong as a longer one
      if (!body || body.byteLength !== bytes) return status(403);
      await write(key, body, { contentType, cacheControl: 'private, no-store' });

      return status(200);
    },

    serve: async (key) => {
      if (!isPublicKey(key)) return status(404);
      const [body, meta] = await Promise.all([
        read(key),
        readFile(metaPath(key), 'utf8').then((text): Meta => JSON.parse(text), () => null),
      ]);
      if (!body || !meta) return status(404);

      return new Response(Buffer.from(body), {
        headers: { 'Content-Type': meta.contentType, 'Cache-Control': meta.cacheControl, 'X-Content-Type-Options': 'nosniff' },
      });
    },
  };
};
