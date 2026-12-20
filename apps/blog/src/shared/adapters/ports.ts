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
export interface StoragePort {
  // A short-lived URL the browser PUTs one file to, under the private uploads/ prefix
  presignUpload(key: string, contentType: string, maxBytes: number): Promise<{ url: string; headers: Record<string, string> }>;
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, body: Uint8Array, contentType: string, cacheControl: string): Promise<StoredObject>;
  delete(key: string): Promise<void>;
  // Only processed objects under public prefixes (media/, og/) have a public URL
  publicUrl(key: string): string;
}
