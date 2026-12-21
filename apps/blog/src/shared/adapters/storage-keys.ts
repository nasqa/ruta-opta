import { ObjectTooLargeError } from './ports';

// Object keys are made by this app (an id and a fixed word), never a client's string; every adapter checks the shape anyway, so no key can
// leave its prefix or climb out of the stand-in's folder. uploads/ holds what a browser sent (deleted once processed), staged/ the processed
// variants of an upload that no editor has published yet; neither has a public address. media/ and og/ do
export const privatePrefix = 'uploads/';
const publicPrefixes = ['media/', 'og/'];

const keyPattern = /^(uploads|staged|media|og)(\/[A-Za-z0-9][A-Za-z0-9._-]*)+$/;
export const isStorageKey = (key: string) => key.length <= 200 && keyPattern.test(key) && !key.includes('..');
export const isPublicKey = (key: string) => isStorageKey(key) && publicPrefixes.some((prefix) => key.startsWith(prefix));
export const isUploadKey = (key: string) => isStorageKey(key) && key.startsWith(privatePrefix);

export const assertStorageKey = (key: string) => {
  if (!isStorageKey(key)) throw new Error('storage: not a valid object key');
  return key;
};
export const assertUploadKey = (key: string) => {
  if (!isUploadKey(key)) throw new Error('storage: an upload goes under uploads/');
  return key;
};

type Streamed = { headers: Headers; body: ReadableStream<Uint8Array> | null };

// Reads a body into memory with a cap. A declared length over the cap is refused before a byte is read; a body that grows past it (chunked,
// or a declared length that lied) stops at the cap. Used for a stored object (get) and for an upload the stand-in receives
export const readCapped = async ({ headers, body }: Streamed, maxBytes: number): Promise<Uint8Array> => {
  const declared = Number(headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    void body?.cancel().catch(() => {});
    throw new ObjectTooLargeError(maxBytes);
  }
  if (!body) return new Uint8Array();

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      // Not awaited: the rest of the body is nobody's business now, and a cancel waits on whoever else holds the stream
      void reader.cancel().catch(() => {});
      throw new ObjectTooLargeError(maxBytes);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  chunks.reduce((offset, chunk) => (bytes.set(chunk, offset), offset + chunk.byteLength), 0);

  return bytes;
};
