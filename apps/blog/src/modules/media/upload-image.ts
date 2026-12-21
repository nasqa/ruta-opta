import { acceptedTypes, maxUploadBytes } from './constants';
import type { FinishUploadResult, RequestUploadResult, UploadedImage, UploadError } from './dto';

export type UploadFailure = UploadError | 'network' | 'file';
export type UploadOutcome = { status: 'ok'; image: UploadedImage } | { status: 'error'; error: UploadFailure };

export type UploadSteps = {
  requestUpload: (input: { contentType: (typeof acceptedTypes)[number]; bytes: number }) => Promise<RequestUploadResult>;
  finishUpload: (input: { assetId: string; postId: string; alt: string; peoplePresence: 'none' | 'authorized'; authorizationRef?: string }) => Promise<FinishUploadResult>;
  put: (url: string, init: { method: 'PUT'; headers: Record<string, string>; body: Blob }) => Promise<{ ok: boolean }>;
};

export type UploadMeta = { postId: string; alt: string; peoplePresence: 'none' | 'authorized'; authorizationRef?: string };

const isAccepted = (type: string): type is (typeof acceptedTypes)[number] => acceptedTypes.some((accepted) => accepted === type);

// The three steps of an upload, with the network and the server actions passed in so the order and every way out of it are tested without a browser:
// ask for a URL, send the bytes straight to storage, ask the server to process them. The server checks everything again; this only saves a round trip
export const uploadImage = async (steps: UploadSteps, file: Blob, meta: UploadMeta): Promise<UploadOutcome> => {
  if (!isAccepted(file.type) || file.size < 1 || file.size > maxUploadBytes) return { status: 'error', error: 'file' };
  const ticket = await steps.requestUpload({ contentType: file.type, bytes: file.size }).catch(() => null);
  if (!ticket) return { status: 'error', error: 'network' };
  if (ticket.status === 'error') return ticket;

  const sent = await steps.put(ticket.url, { method: 'PUT', headers: ticket.headers, body: file }).catch(() => null);
  if (!sent?.ok) return { status: 'error', error: 'network' };

  const done = await steps.finishUpload({ assetId: ticket.assetId, ...meta }).catch(() => null);
  if (!done) return { status: 'error', error: 'network' };

  return done;
};
