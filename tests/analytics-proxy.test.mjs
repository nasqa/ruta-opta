import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const { default: edgeFunction, handle, routes, toBrowser, toUpstream, requestHeaders, responseHeaders, fixedReferer } = await import(
  join(import.meta.dirname, '../apps/landing/netlify/edge-functions/analytics-proxy.ts')
);

const origin = 'https://www.rutaopta.org';
const clientIp = '203.0.113.7';

// What a visitor's browser sends to /o/e, with this domain's cookies and a signed-in session among its headers
const browserHeaders = {
  'User-Agent': 'Mozilla/5.0 (probe)',
  'Content-Type': 'text/plain',
  Cookie: 'NEXT_LOCALE=es; session=s3cr3t-session-id; probe=fake',
  Authorization: 'Bearer secret-token',
  'Proxy-Authorization': 'Basic c2VjcmV0',
  Referer: 'https://www.rutaopta.org/es/confirmar?t=signed-token',
  'X-Forwarded-For': '198.51.100.99',
  'X-Api-Key': 'key',
  'X-Nf-Client-Connection-Ip': '198.51.100.98',
  'Accept-Language': 'es-CO',
  Origin: origin,
  'Sec-Fetch-Site': 'same-origin',
};

// Bytes that are not valid UTF-8 and not ASCII: a body read as text and written again would change them
const eventBody = new Uint8Array([0x7b, 0x22, 0x6e, 0x22, 0x3a, 0x22, 0xc3, 0xb1, 0xff, 0xfe, 0x00, 0x80, 0x22, 0x7d]);

const post = (path = '/o/e', headers = browserHeaders) => new Request(`${origin}${path}`, { method: 'POST', headers, body: eventBody });
const get = (path, headers = browserHeaders, method = 'GET') => new Request(`${origin}${path}`, { method, headers });
const names = (request) => [...request.headers.keys()].toSorted();

// Node's fetch types keep Cookie on a constructed Request and Set-Cookie on a constructed Response, unlike a browser's: so the inputs below
// are checked first, and every "is absent" assertion that follows can fail
test('the probes carry what the proxy must remove', () => {
  const request = post();
  for (const name of ['cookie', 'authorization', 'proxy-authorization', 'referer', 'x-forwarded-for', 'x-api-key', 'accept-language', 'origin', 'sec-fetch-site']) {
    assert.ok(request.headers.has(name), name);
  }
  const response = new Response('x', { headers: [['set-cookie', 'session=s3cr3t; Path=/'], ['set-cookie', 'b=2']] });
  assert.equal(response.headers.getSetCookie().length, 2);
});

test('an event from a browser with a session reaches the vendor with no cookie, no credential and no other header', async () => {
  const outbound = await toUpstream(post(), clientIp);
  assert.ok(outbound instanceof Request);
  assert.equal(outbound.url, 'https://plausible.io/api/event');
  assert.equal(outbound.method, 'POST');
  assert.deepEqual(names(outbound), ['content-type', 'referer', 'user-agent', 'x-forwarded-for']);
  assert.equal(outbound.headers.get('cookie'), null);
  assert.equal(outbound.headers.get('authorization'), null);
  assert.ok(![...outbound.headers.values()].some((value) => /s3cr3t|secret|signed-token|probe=fake/.test(value)));
});

test('the allowlisted headers survive, and the Referer is the home whatever the page was', async () => {
  const outbound = await toUpstream(post(), clientIp);
  assert.equal(outbound.headers.get('user-agent'), 'Mozilla/5.0 (probe)');
  assert.equal(outbound.headers.get('content-type'), 'text/plain');
  assert.equal(outbound.headers.get('referer'), 'https://www.rutaopta.org/');
  assert.equal(fixedReferer, 'https://www.rutaopta.org/');
  assert.deepEqual(requestHeaders, ['user-agent', 'content-type']);
});

test('header names match whatever their case', async () => {
  const shouting = Object.fromEntries(Object.entries(browserHeaders).map(([name, value]) => [name.toUpperCase(), value]));
  const outbound = await toUpstream(post('/o/e', shouting), clientIp);
  assert.deepEqual(names(outbound), ['content-type', 'referer', 'user-agent', 'x-forwarded-for']);
  assert.equal(outbound.headers.get('user-agent'), 'Mozilla/5.0 (probe)');
});

test('X-Forwarded-For is the address Netlify gives the function, never one the browser sent', async () => {
  const outbound = await toUpstream(post(), clientIp);
  assert.equal(outbound.headers.get('x-forwarded-for'), clientIp);
  const without = await toUpstream(post(), undefined);
  assert.equal(without.headers.has('x-forwarded-for'), false, 'a missing address is left out, not filled from the browser');
});

test('the event body passes through byte for byte', async () => {
  const outbound = await toUpstream(post(), clientIp);
  assert.deepEqual(new Uint8Array(await outbound.arrayBuffer()), eventBody);
});

test('the script is fetched from the per-site vendor script, with no body and no cookie', async () => {
  for (const method of ['GET', 'HEAD']) {
    const outbound = await toUpstream(get('/o/s.js', browserHeaders, method), clientIp);
    assert.equal(outbound.method, method);
    assert.match(outbound.url, /^https:\/\/plausible\.io\/js\/pa-[\w-]+\.js$/);
    assert.equal(outbound.body, null);
    assert.deepEqual(names(outbound), ['content-type', 'referer', 'user-agent', 'x-forwarded-for']);
  }
});

test('the target comes from the table, not from the request: a query string or a path trick adds nothing', async () => {
  const outbound = await toUpstream(post('/o/e?url=https://example.com/&x=1#frag'), clientIp);
  assert.equal(outbound.url, 'https://plausible.io/api/event');
  for (const path of ['/o/e/', '/o/E', '/o/s.js/', '/o/%65', '/o/e/..%2fs.js', '/o/../o/e/x', '//example.com/o/e']) {
    const answer = await toUpstream(post(path), clientIp);
    assert.ok(answer instanceof Response && answer.status === 404, path);
  }
  // The URL parser resolves dot segments before the function sees the path, so this one is the script's own path
  const resolved = await toUpstream(get('/o/e/../s.js'), clientIp);
  assert.equal(resolved.url, routes['/o/s.js'].target);
});

test('the response to the browser carries no Set-Cookie, whichever cookies the vendor sets', () => {
  const upstream = new Response('{}', {
    status: 202,
    headers: [
      ['set-cookie', 'session=vendor; Path=/'],
      ['set-cookie', 'b=2; Domain=.rutaopta.org'],
      ['content-type', 'text/plain'],
      ['x-plausible-dropped', '1'],
    ],
  });
  assert.equal(upstream.headers.getSetCookie().length, 2);
  const back = toBrowser(upstream);
  assert.equal(back.headers.has('set-cookie'), false);
  assert.deepEqual(back.headers.getSetCookie(), []);
  assert.equal(back.status, 202);
  assert.equal(back.headers.get('x-plausible-dropped'), '1');
});

test('only the allowlisted response headers go back, and the status and the body with them', async () => {
  const upstream = new Response('console.log(1)', {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript',
      'Cache-Control': 'public, max-age=60, no-transform',
      'Content-Encoding': 'gzip',
      'Content-Length': '5972',
      Server: 'BunnyCDN',
      'CDN-Tag': 'tracker_script',
      'Access-Control-Allow-Origin': '*',
      Via: '1.1 Caddy',
    },
  });
  const back = toBrowser(upstream);
  assert.deepEqual([...back.headers.keys()].toSorted(), ['cache-control', 'content-type']);
  assert.equal(back.headers.get('content-type'), 'application/javascript');
  assert.equal(await back.text(), 'console.log(1)');
  assert.deepEqual(responseHeaders, ['content-type', 'cache-control', 'x-plausible-dropped']);
});

test('a bodiless answer stays bodiless', async () => {
  const back = toBrowser(new Response(null, { status: 204, headers: { 'set-cookie': 'a=b' } }));
  assert.equal(back.status, 204);
  assert.equal(await back.text(), '');
});

// The vendor is never called: the double fails the test if it is
const neverSend = () => assert.fail('the vendor must not be called');

test('any other path under /o/ answers 404 without calling the vendor', async () => {
  for (const path of ['/o/', '/o/x', '/o/s.js.map', '/o/api/event', '/o/plausible.js', '/o/e/extra']) {
    for (const request of [get(path), post(path)]) {
      const answer = await handle(request, clientIp, neverSend);
      assert.equal(answer.status, 404, path);
      assert.equal(answer.headers.get('cache-control'), 'no-store');
      assert.equal(await answer.text(), 'Not found');
    }
  }
});

test('a method the path does not serve answers 405 without calling the vendor', async () => {
  for (const [path, method, allow] of [
    ['/o/s.js', 'POST', 'GET, HEAD'],
    ['/o/s.js', 'PUT', 'GET, HEAD'],
    ['/o/e', 'DELETE', 'GET, HEAD, POST'],
    ['/o/e', 'PATCH', 'GET, HEAD, POST'],
    ['/o/e', 'OPTIONS', 'GET, HEAD, POST'],
  ]) {
    const answer = await handle(new Request(`${origin}${path}`, { method, headers: browserHeaders }), clientIp, neverSend);
    assert.equal(answer.status, 405, `${method} ${path}`);
    assert.equal(answer.headers.get('allow'), allow);
  }
});

test('handle sends exactly one request to the vendor and relays its answer without cookies', async () => {
  const sent = [];
  const send = async (request) => {
    sent.push(request);
    return new Response(null, { status: 202, headers: { 'set-cookie': 'session=vendor', 'x-plausible-dropped': '1' } });
  };
  const answer = await handle(post(), clientIp, send);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://plausible.io/api/event');
  assert.equal(sent[0].headers.has('cookie'), false);
  assert.equal(answer.status, 202);
  assert.equal(answer.headers.has('set-cookie'), false);
  assert.equal(answer.headers.get('x-plausible-dropped'), '1');
});

test('the Netlify entry point takes the client address from the context and sends through the global fetch', async (t) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (request) => {
    sent.push(request);
    return new Response('ok', { headers: { 'content-type': 'text/plain', 'set-cookie': 'session=vendor' } });
  });
  const answer = await edgeFunction(post(), { ip: clientIp });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].headers.get('x-forwarded-for'), clientIp);
  assert.equal(sent[0].headers.has('cookie'), false);
  assert.deepEqual(new Uint8Array(await sent[0].arrayBuffer()), eventBody);
  assert.equal(answer.headers.has('set-cookie'), false);
  assert.equal(await answer.text(), 'ok');
});

test('an event leaves only from production; the probe works in every context', async (t) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (request) => {
    sent.push(request);
    return new Response(null, { status: 202 });
  });
  for (const context of ['branch-deploy', 'deploy-preview', 'dev']) {
    assert.equal((await edgeFunction(post(), { ip: clientIp, deploy: { context } })).status, 404, context);
  }
  assert.equal(sent.length, 0);
  assert.equal((await edgeFunction(get('/o/e'), { ip: clientIp, deploy: { context: 'branch-deploy' } })).status, 202);
  assert.equal(sent.length, 1);
  for (const deploy of [{ context: 'production' }, {}, undefined]) assert.equal((await edgeFunction(post(), { ip: clientIp, deploy })).status, 202);
  assert.equal(sent.length, 4);
});

test('the table has the two paths and nothing else', () => {
  assert.deepEqual(Object.keys(routes).toSorted(), ['/o/e', '/o/s.js']);
});
