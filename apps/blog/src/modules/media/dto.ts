// What the browser gets back; no storage key of a private upload and no row ever leaves the server
export type UploadedImage = { mediaId: string; src: string; width: number; height: number; alt: string; people: boolean };

export type UploadError = 'signIn' | 'forbidden' | 'invalid' | 'limit' | 'unavailable' | 'missing' | 'tooLarge' | 'type' | 'mismatch' | 'animated' | 'pixels' | 'small' | 'corrupt';

export type RequestUploadResult =
  | { status: 'ok'; assetId: string; url: string; headers: Record<string, string> }
  | { status: 'error'; error: UploadError };

export type FinishUploadResult = { status: 'ok'; image: UploadedImage } | { status: 'error'; error: UploadError };
