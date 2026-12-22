import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';

// The real R2 adapter, called by a real Server Action of a real `next build` + `next start`, against a local HTTP server that stands where R2 is.
// The unit tests hand the adapter a fetch of their own, so they never see what Next does to the global one: its patched fetch rebuilds a Request
// and streams the body, and the PUT leaves without the Content-Length that S3 requires
const root = join(import.meta.dirname, '..');
const next = join(root, 'node_modules/next/dist/bin/next');
const size = 300_000;
const received = [];
let app;
let bucket;
let folder;
let origin;

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

const files = (endpoint) => ({
  'package.json': JSON.stringify({ name: 'storage-probe', private: true }),
  'next.config.mjs': `export default { cacheComponents: true, turbopack: { root: ${JSON.stringify(root)} }, typescript: { ignoreBuildErrors: true } };`,
  'src/app/layout.jsx': 'export default function Layout({ children }) { return <html lang="en"><body>{children}</body></html>; }',
  'src/app/page.jsx': "import { probe } from './actions';\nexport default function Page() { return <form action={probe}><button>go</button></form>; }",
  'src/app/actions.js': `'use server';
import { createR2Storage } from '../../../apps/blog/src/shared/adapters/storage-r2';
export async function probe() {
  const storage = createR2Storage({ accountId: 'acct', accessKeyId: 'id', secretAccessKey: 'secret', bucket: 'open', privateBucket: 'closed', publicBaseUrl: 'https://media.example.test', endpoint: '${endpoint}' });
  await storage.put('staged/018f/640.webp', new Uint8Array(${size}).fill(7), 'image/webp', 'private, no-store');
  await storage.get('staged/018f/640.webp');
  await storage.delete('staged/018f/640.webp');
}`,
});

before(async () => {
  bucket = createServer((request, response) => {
    let bytes = 0;
    request.on('data', (chunk) => (bytes += chunk.length));
    request.on('end', () => {
      received.push({ method: request.method, url: request.url, headers: request.headers, bytes });
      // What S3 does with a body of undeclared length
      const refused = request.method === 'PUT' && request.headers['content-length'] === undefined;
      response.writeHead(refused ? 411 : request.method === 'DELETE' ? 204 : 200).end();
    });
  });
  const endpoint = `http://127.0.0.1:${await listen(bucket)}`;
  folder = await mkdtemp(join(root, '.storage-probe-'));
  await mkdir(join(folder, 'src/app'), { recursive: true });
  await Promise.all(Object.entries(files(endpoint)).map(([name, text]) => writeFile(join(folder, name), text)));
  const env = { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' };
  await promisify(execFile)(process.execPath, [next, 'build'], { cwd: folder, env });
  app = spawn(process.execPath, [next, 'start', '--port', '0', '--hostname', '127.0.0.1'], { cwd: folder, env });
  origin = await new Promise((resolve, reject) => {
    let log = '';
    app.stdout.on('data', (chunk) => {
      log += chunk;
      const found = /http:\/\/127\.0\.0\.1:\d+/.exec(log);
      if (found) resolve(found[0]);
    });
    app.stderr.on('data', (chunk) => (log += chunk));
    app.once('exit', () => reject(new Error(`next start stopped: ${log}`)));
  });
});

after(async () => {
  app?.kill();
  bucket?.close();
  if (folder) await rm(folder, { recursive: true, force: true });
});

test('inside a Server Action, a write to R2 leaves whole, with its length and its signature', async () => {
  const page = await (await fetch(origin)).text();
  const action = /name="(\$ACTION_ID_[0-9a-f]+)"/.exec(page)?.[1];
  assert.ok(action, 'the form posts to the action without JavaScript');
  const form = new FormData();
  form.set(action, '');
  const answer = await fetch(origin, { method: 'POST', body: form, headers: { Origin: origin } });

  assert.deepEqual(received.map(({ method, url }) => [method, url]), [['PUT', '/closed/staged/018f/640.webp'], ['GET', '/closed/staged/018f/640.webp'], ['DELETE', '/closed/staged/018f/640.webp']]);
  const [put] = received;
  assert.equal(put.headers['content-length'], String(size), 'S3 answers 411 to a body with no declared length');
  assert.equal(put.headers['transfer-encoding'], undefined);
  assert.equal(put.bytes, size);
  assert.equal(put.headers['content-type'], 'image/webp');
  assert.equal(put.headers['cache-control'], 'private, no-store');
  received.forEach(({ headers }) => assert.match(headers.authorization, /^AWS4-HMAC-SHA256 Credential=id\/\d{8}\/auto\/s3\/aws4_request/));
  assert.equal(answer.status, 200);
});
