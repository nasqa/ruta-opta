import { z } from 'zod';
import { type IllustrationProvider, ProviderError, type ProviderFailure, ProviderUnavailableError, type RenderRequest } from './types';

// ElevenLabs Image & Video API (POST /v1/flows/image, then GET /v1/flows/image/{id}); read 2026-12-20 from
// elevenlabs.io/docs/api-reference/flows/image/{create,get}. Pro plan or above: a lower plan answers 402 paid_plan_required, which is
// not a failure but a deferral. Asynchronous: the create call answers { id, status: 'pending' } and the image is fetched from a signed URL
// that lives about an hour. The API reports no cost, so costCredits is the preset's estimate
const created = z.object({ id: z.string().min(1) });
const generation = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('generating') }),
  z.object({ status: z.literal('completed'), content_url: z.url(), content_mime_type: z.string() }),
  z.object({ status: z.literal('failed'), failure_reason: z.string() }),
]);

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const maxBytes = 25 * 1024 * 1024;
const requestTimeoutMs = 15_000;

const failureOf: Record<string, ProviderFailure> = {
  timeout: 'timeout',
  moderated: 'moderated',
  invalid_parameters: 'rejected',
  model_error: 'transient',
  dependency_failed: 'transient',
  internal_error: 'transient',
};

export type ElevenLabsOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  // The docs ask for no more than one poll every 2 s; the deadline stays well under a function's 60 s
  pollMs?: number;
  deadlineMs?: number;
};

export const createElevenLabsProvider = ({
  apiKey,
  fetch: send = fetch,
  baseUrl = 'https://api.elevenlabs.io',
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
  pollMs = 2500,
  deadlineMs = 40_000,
}: ElevenLabsOptions): IllustrationProvider => {
  // Only a status code and a short code from the body ever reach an error: never the body, the prompt or the key
  const fail = async (response: Response): Promise<never> => {
    const body: unknown = await response.json().catch(() => null);
    const code = z.object({ detail: z.object({ status: z.string() }) }).safeParse(body);
    if (response.status === 402) throw new ProviderUnavailableError(code.success ? code.data.detail.status : 'paid_plan_required');
    if (response.status === 401 || response.status === 403) throw new ProviderError('unauthorized', String(response.status));
    if (response.status === 422) throw new ProviderError('rejected', '422');
    if (response.status === 429 || response.status >= 500) throw new ProviderError('transient', String(response.status));
    throw new ProviderError('unknown', String(response.status));
  };

  // A network error or an aborted request says nothing the caller may log: it becomes a timeout or a transient failure
  const reach = (url: string, init: RequestInit) =>
    send(url, { ...init, signal: AbortSignal.timeout(requestTimeoutMs) }).catch((error: unknown) => {
      throw new ProviderError(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'transient', 'network');
    });

  const call = async <Shape extends z.ZodType>(schema: Shape, path: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<z.infer<Shape>> => {
    const response = await reach(`${baseUrl}${path}`, {
      method: init.method,
      headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!response.ok) return fail(response);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ProviderError('unknown', 'unexpected response');
    return parsed.data;
  };

  // The signed URL is a different host and carries its own authorization: the API key is never sent to it
  const download = async (url: string, mime: string) => {
    if (new URL(url).protocol !== 'https:' || !imageTypes.has(mime)) throw new ProviderError('unknown', 'unexpected download');
    const response = await reach(url, {});
    if (!response.ok) throw new ProviderError('transient', `download ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > maxBytes) throw new ProviderError('unknown', 'unexpected image size');
    return bytes;
  };

  return {
    id: 'elevenlabs',
    render: async ({ prompt, aspectRatio, style }: RenderRequest) => {
      const { modelId, params, estimatedCredits } = style.model;
      const { id } = await call(created, '/v1/flows/image', { method: 'POST', body: { model_id: modelId, prompt, aspect_ratio: aspectRatio, ...params } });
      const startedAt = now();
      while (now() - startedAt < deadlineMs) {
        await sleep(pollMs);
        const state = await call(generation, `/v1/flows/image/${encodeURIComponent(id)}`, { method: 'GET' });
        if (state.status === 'completed') {
          return { bytes: await download(state.content_url, state.content_mime_type), mime: state.content_mime_type, model: modelId, costCredits: estimatedCredits };
        }
        if (state.status === 'failed') {
          if (state.failure_reason === 'charging_failed') throw new ProviderUnavailableError('charging_failed');
          throw new ProviderError(failureOf[state.failure_reason] ?? 'unknown', state.failure_reason);
        }
      }
      throw new ProviderError('timeout', 'no image before the deadline');
    },
  };
};
