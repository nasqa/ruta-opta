import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import './support/next-resolution.mjs';

// Nothing here may reach a real service: a stray call to the global fetch fails the test
globalThis.fetch = () => {
  throw new Error('the real network is off limits in tests');
};

const dir = join(import.meta.dirname, '../apps/blog/src/modules/illustrations');
const { activeStyle } = await import(join(dir, 'style-preset.ts'));
const { renderPrompt } = await import(join(dir, 'prompt.ts'));
const { createStandInProvider } = await import(join(dir, 'provider-stand-in.ts'));
const { createElevenLabsProvider } = await import(join(dir, 'provider-elevenlabs.ts'));
const { ProviderError, ProviderUnavailableError } = await import(join(dir, 'types.ts'));

const style = activeStyle.preset;
const concept = { subject: 'wax palms rising out of a layered misty ridge', metaphor: 'a path that keeps opening ahead', composition: style.compositions[0].text };
const prompt = renderPrompt(style, concept, 'cover');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('the stand-in draws the same bytes for the same prompt and other bytes for another', async () => {
  const standIn = createStandInProvider();
  const first = await standIn.render({ prompt, aspectRatio: '16:9', style });
  const again = await standIn.render({ prompt, aspectRatio: '16:9', style });
  const other = await standIn.render({ prompt: renderPrompt(style, { ...concept, subject: 'stilt houses along a wide river with a canoe tied below' }, 'cover'), aspectRatio: '16:9', style });
  assert.equal(hash(first.bytes), hash(again.bytes));
  assert.notEqual(hash(first.bytes), hash(other.bytes));
  assert.deepEqual({ mime: first.mime, model: first.model, costCredits: first.costCredits }, { mime: 'image/png', model: 'stand-in-paper-relief', costCredits: 0 });
});

test('the stand-in makes a PNG of the placement\'s shape, in the preset palette, with no network', async () => {
  const standIn = createStandInProvider();
  const cover = await sharp(Buffer.from((await standIn.render({ prompt, aspectRatio: '16:9', style })).bytes)).metadata();
  const section = await sharp(Buffer.from((await standIn.render({ prompt, aspectRatio: '3:2', style })).bytes)).metadata();
  assert.deepEqual([cover.format, cover.width, cover.height], ['png', 1280, 720]);
  assert.deepEqual([section.format, section.width, section.height], ['png', 1152, 768]);
  // The corner is the empty sky: the preset's warm off-white paper, under a little grain
  const { data } = await sharp(Buffer.from((await standIn.render({ prompt, aspectRatio: '16:9', style })).bytes)).extract({ left: 0, top: 0, width: 8, height: 8 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(Math.abs(data[0] - 0xfb) < 30 && Math.abs(data[1] - 0xf8) < 30);
});

// A fake API: records every request and answers from a script
const fakeApi = (script) => {
  const calls = [];
  const send = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : undefined });
    const answer = script.shift();
    if (!answer) throw new Error(`unscripted request to ${url}`);
    if (answer instanceof Error) throw answer;
    return answer.bytes ? new Response(answer.bytes, { status: 200 }) : new Response(JSON.stringify(answer.json ?? {}), { status: answer.status ?? 200 });
  };
  return { calls, send };
};
const clock = () => {
  let time = 0;
  return { now: () => time, sleep: async (ms) => void (time += ms) };
};
const provider = (api, extra = {}) => createElevenLabsProvider({ apiKey: 'test-key-never-real', fetch: api.send, ...clock(), ...extra });
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

test('the ElevenLabs adapter sends only the documented fields, with the key in xi-api-key, then polls and downloads without the key', async () => {
  const api = fakeApi([
    { json: { id: 'gen-1', status: 'pending' } },
    { json: { id: 'gen-1', status: 'generating' } },
    { json: { id: 'gen-1', status: 'completed', content_url: 'https://cdn.example/signed?x=1', content_mime_type: 'image/png' } },
    { bytes: png },
  ]);
  const image = await provider(api).render({ prompt, aspectRatio: '16:9', style });
  assert.deepEqual(api.calls[0], {
    url: 'https://api.elevenlabs.io/v1/flows/image',
    method: 'POST',
    headers: { 'xi-api-key': 'test-key-never-real', 'content-type': 'application/json' },
    body: { model_id: 'gpt-image-2.5-sunburst', prompt, aspect_ratio: '16:9', quality: 'high', resolution: '1K' },
  });
  assert.deepEqual(api.calls.slice(1, 3).map((call) => [call.method, call.url]), Array(2).fill(['GET', 'https://api.elevenlabs.io/v1/flows/image/gen-1']));
  assert.equal(api.calls[3].url, 'https://cdn.example/signed?x=1');
  assert.equal(api.calls[3].headers['xi-api-key'], undefined, 'the key never goes to the download host');
  assert.deepEqual([...image.bytes], [...png]);
  assert.deepEqual({ mime: image.mime, model: image.model, costCredits: image.costCredits }, { mime: 'image/png', model: 'gpt-image-2.5-sunburst', costCredits: 190 });
});

test('it never polls faster than the docs allow and gives up before a function would be killed', async () => {
  const waits = [];
  const time = clock();
  const api = fakeApi([{ json: { id: 'g', status: 'pending' } }, ...Array(30).fill({ json: { id: 'g', status: 'generating' } })]);
  const slow = createElevenLabsProvider({ apiKey: 'k', fetch: api.send, now: time.now, sleep: async (ms) => (waits.push(ms), time.sleep(ms)) });
  await assert.rejects(slow.render({ prompt, aspectRatio: '16:9', style }), (error) => error instanceof ProviderError && error.reason === 'timeout');
  assert.ok(waits.every((ms) => ms >= 2000));
  assert.ok(time.now() <= 45_000, `${time.now()} ms`);
});

test('a 402 is a deferral, not a failure, and it says nothing but the code', async () => {
  const api = fakeApi([{ status: 402, json: { detail: { status: 'paid_plan_required', message: 'secret details about the account' } } }]);
  await assert.rejects(provider(api).render({ prompt, aspectRatio: '16:9', style }), (error) => {
    assert.ok(error instanceof ProviderUnavailableError);
    assert.equal(error.reason, 'paid_plan_required');
    assert.ok(!error.message.includes('secret'));
    return true;
  });
  const bare = fakeApi([{ status: 402 }]);
  await assert.rejects(provider(bare).render({ prompt, aspectRatio: '16:9', style }), (error) => error instanceof ProviderUnavailableError && error.reason === 'paid_plan_required');
});

test('the other answers become typed failures that carry no body', async () => {
  const reasons = async (answers) => {
    const api = fakeApi(answers);
    return provider(api).render({ prompt, aspectRatio: '16:9', style }).then(() => 'resolved', (error) => `${error.name}:${error.reason}`);
  };
  assert.equal(await reasons([{ status: 401 }]), 'ProviderError:unauthorized');
  assert.equal(await reasons([{ status: 403 }]), 'ProviderError:unauthorized');
  assert.equal(await reasons([{ status: 422, json: { detail: [{ msg: 'echoed prompt' }] } }]), 'ProviderError:rejected');
  assert.equal(await reasons([{ status: 429 }]), 'ProviderError:transient');
  assert.equal(await reasons([{ status: 503 }]), 'ProviderError:transient');
  assert.equal(await reasons([{ json: { nothing: true } }]), 'ProviderError:unknown');
  assert.equal(await reasons([new TypeError('fetch failed')]), 'ProviderError:transient');
  assert.equal(await reasons([Object.assign(new Error('aborted'), { name: 'TimeoutError' })]), 'ProviderError:timeout');
  const failed = (failure_reason) => reasons([{ json: { id: 'g', status: 'pending' } }, { json: { id: 'g', status: 'failed', failure_reason, error_message: 'text' } }]);
  assert.equal(await failed('moderated'), 'ProviderError:moderated');
  assert.equal(await failed('invalid_parameters'), 'ProviderError:rejected');
  assert.equal(await failed('model_error'), 'ProviderError:transient');
  assert.equal(await failed('timeout'), 'ProviderError:timeout');
  assert.equal(await failed('charging_failed'), 'ProviderUnavailableError:charging_failed');
});

test('a download that is not an image from https is refused', async () => {
  const completed = (content_url, content_mime_type) => [{ json: { id: 'g', status: 'pending' } }, { json: { id: 'g', status: 'completed', content_url, content_mime_type } }];
  await assert.rejects(provider(fakeApi(completed('http://cdn.example/x', 'image/png'))).render({ prompt, aspectRatio: '16:9', style }), ProviderError);
  await assert.rejects(provider(fakeApi(completed('https://cdn.example/x', 'text/html'))).render({ prompt, aspectRatio: '16:9', style }), ProviderError);
});
