// The analytics proxy under /o/, a Netlify Edge Function declared in netlify.toml. It answers from a fresh request to the vendor, built from
// an allowlist, so a Cookie, an Authorization or any other header of the browser cannot reach the vendor, and no Set-Cookie comes back.
// Self-contained on purpose: Web globals only, so Deno runs it on Netlify and node:test runs it in tests/analytics-proxy.test.mjs. Its paths and
// targets are held in step with proxyPaths and vendorEventUrl (src/modules/analytics/plausible.ts) by tests/analytics-wiring.test.mjs

type Route = { target: string; methods: string[] };

// GET and HEAD on the event path reach the vendor's own 403 and send no event: the probe that shows the route works (docs/analytics.md)
export const routes: Record<string, Route> = {
  '/o/s.js': { target: 'https://plausible.io/js/pa-gVAEa_XsPsebKDIjckNPK.js', methods: ['GET', 'HEAD'] },
  '/o/e': { target: 'https://plausible.io/api/event', methods: ['GET', 'HEAD', 'POST'] },
};

// Everything the vendor gets from the browser, besides the method, the body of the event and the client address. The client address comes from
// Netlify's context, never from a header the browser sent. The vendor needs no cookie
export const requestHeaders = ['user-agent', 'content-type'];
export const fixedReferer = 'https://www.rutaopta.org/';
// Everything the browser gets back. Not content-encoding or content-length: fetch has already decoded the body. x-plausible-dropped is how the
// vendor says it discarded an event after answering 202
export const responseHeaders = ['content-type', 'cache-control', 'x-plausible-dropped'];

const plainText = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' };

// A Response is the final answer (the path or the method is not ours to proxy); a Request is the one to send to the vendor
export const toUpstream = async (request: Request, ip?: string) => {
  const route = routes[new URL(request.url).pathname];
  if (!route) return new Response('Not found', { status: 404, headers: plainText });
  if (!route.methods.includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { ...plainText, allow: route.methods.join(', ') } });
  }
  const headers = new Headers({ referer: fixedReferer });
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  if (ip) headers.set('x-forwarded-for', ip);
  // The event is small; reading it whole keeps its bytes as they came and needs no streaming options
  const body = request.method === 'POST' ? await request.arrayBuffer() : undefined;
  return new Request(route.target, { method: request.method, headers, body });
};

export const toBrowser = (upstream: Response) => {
  const headers = new Headers();
  for (const name of responseHeaders) {
    const value = upstream.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
};

export const handle = async (request: Request, ip: string | undefined, send: typeof fetch = fetch) => {
  const upstream = await toUpstream(request, ip);
  return upstream instanceof Response ? upstream : toBrowser(await send(upstream));
};

// Only production counts visits: an event sent to staging or to a deploy preview answers 404 and goes nowhere. GET and HEAD still pass there, since
// they send no event and are the runbook's probe (docs/analytics.md). A context Netlify does not name counts as production, so a change on its
// side never stops the measurement in silence
type NetlifyContext = { ip?: string; deploy?: { context?: string } };
const sendsEvents = ({ deploy }: NetlifyContext) => (deploy?.context ?? 'production') === 'production';

const proxy = (request: Request, context: NetlifyContext) =>
  request.method === 'POST' && !sendsEvents(context) ? new Response('Not found', { status: 404, headers: plainText }) : handle(request, context.ip);

export default proxy;
