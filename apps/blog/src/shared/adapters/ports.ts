// The seams to outside services. Each has a live adapter and a stand-in (dev, e2e, CI); e2e never reaches a real service.
// Live adapters and stand-ins are built by the workstream that owns them; selection reads env() in the owning server.ts.

// senderName is the display name beside the configured sender address (visible text, so the caller takes it from messages)
export type MailMessage = { to: string; subject: string; text: string; html?: string; senderName?: string };
export interface MailPort {
  send(message: MailMessage): Promise<void>;
}

export interface CaptchaPort {
  // A token from the sign-in sheet's widget; the stand-in accepts only its own fixed token
  verify(token: string | null | undefined): Promise<boolean>;
}

export type StoredObject = { key: string; contentType: string; bytes: number };

// Thrown by get() when an object is larger than the cap the caller gave, before its body is read in full
export class ObjectTooLargeError extends Error {
  maxBytes: number;

  // No parameter property: the unit tests run this file with Node's type stripping, which has no TypeScript-only syntax
  constructor(maxBytes: number) {
    super(`storage: the object is larger than ${maxBytes} bytes`);
    this.maxBytes = maxBytes;
  }
}

// The store answered, and not with a yes: the status is for the log, which never says the key or the address
export class StorageError extends Error {
  status: number;

  constructor(operation: 'read' | 'write' | 'delete', status: number) {
    super(`storage: R2 answered ${status} to a ${operation}`);
    this.name = 'StorageError';
    this.status = status;
  }
}

export interface StoragePort {
  // A short-lived URL the browser PUTs one file to, under the private uploads/ prefix. The URL signs the Content-Type and the exact
  // Content-Length: it is good for one body of exactly `bytes` bytes (the size the client declared, which the caller has already checked
  // against its limit), and the browser sends nothing else the storage's CORS rule would have to allow. R2 has no POST policy, so the
  // limit is also enforced when the object is read (get's maxBytes)
  presignUpload(key: string, contentType: string, bytes: number): Promise<{ url: string; headers: Record<string, string> }>;
  // null when the object does not exist; ObjectTooLargeError when it is larger than maxBytes
  get(key: string, maxBytes?: number): Promise<Uint8Array | null>;
  put(key: string, body: Uint8Array, contentType: string, cacheControl: string): Promise<StoredObject>;
  delete(key: string): Promise<void>;
  // Only processed objects under public prefixes (media/, og/) have a public URL
  publicUrl(key: string): string;
}

// Asks the CDN in front of the public prefixes to forget objects. Removing an object from the bucket is not enough: the CDN keeps serving its copy
// (a year, for the immutable ones) until it is purged. Absolute URLs, the ones readers were given; resolves once the CDN accepted the request and
// rejects when it did not, so the caller decides whether that fails its step
export interface CachePurgePort {
  purgeUrls(urls: readonly string[]): Promise<void>;
}
