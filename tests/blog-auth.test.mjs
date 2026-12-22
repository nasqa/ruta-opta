import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { runWithEndpointContext } from '@better-auth/core/context';
import { PGlite } from '@electric-sql/pglite';
import { handleOAuthUserInfo, linkOAuthAccount } from 'better-auth/oauth2';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import './support/next-resolution.mjs';
import './support/next-intl-server.mjs';
import './support/server-only.mjs';

// The real Better Auth instance of apps/blog (src/shared/auth/server.ts) on a real Postgres in this process (PGlite) with the app's own
// migrations. Its environment is read once, at import, so this file fixes it: Google on, a public address that is not the machine's
const blog = join(import.meta.dirname, '../apps/blog');
Object.assign(process.env, {
  SITE_URL: 'https://www.rutaopta.org',
  DATABASE_URL: 'postgres://postgres@127.0.0.1:1/postgres',
  BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  AUTH_ALLOWLIST: 'writer@example.test',
  AUTH_GOOGLE_CLIENT_ID: 'google-client-id',
  AUTH_GOOGLE_CLIENT_SECRET: 'google-client-secret',
  // The real ZeptoMail adapter over a stand-in network (below), so the timing of a send is the adapter's own
  MAIL_ADAPTER: 'zeptomail',
  ZEPTOMAIL_TOKEN: 'test-token',
  MAIL_FROM_ADDRESS: 'blog@example.test',
  CAPTCHA_ADAPTER: 'stand-in',
  STORAGE_ADAPTER: 'stand-in',
  CACHE_PURGE_ADAPTER: 'stand-in',
});
delete process.env.BETTER_AUTH_URL;
delete process.env.BETTER_AUTH_TRUSTED_ORIGINS;

// The network ZeptoMail would be reached over: each send is recorded, waits `mailer.delay` and answers `mailer.status`
const mailer = { delay: 0, status: 200, sent: [] };
const realFetch = globalThis.fetch;
// Google's token endpoint: hands back the identity a test puts here, as the ID token Better Auth reads
let googleIdentity = null;
const jwt = (claims) => ['{"alg":"none"}', JSON.stringify(claims), ''].map((part) => Buffer.from(part).toString('base64url')).join('.');
globalThis.fetch = async (input, init) => {
  if (String(input).startsWith('https://oauth2.googleapis.com/token')) return Response.json({ access_token: 'a', expires_in: 3600, id_token: jwt(googleIdentity), scope: 'openid email profile', token_type: 'Bearer' });
  if (!String(input).startsWith('https://cpaas.zoho.com/')) return realFetch(input, init);
  mailer.sent.push(JSON.parse(init.body).to[0].email_address.address);
  await new Promise((resolve) => setTimeout(resolve, mailer.delay));
  return new Response('{}', { status: mailer.status });
};

const schema = await import(join(blog, 'src/shared/db/schema.ts'));
const client = new PGlite();
const db = drizzle({ client, schema });
await migrate(db, { migrationsFolder: join(blog, 'drizzle') });
// db() keeps its pool on globalThis: this one is already there, so the app's code runs against PGlite and never opens a connection
globalThis.blogDb = db;
const { auth } = await import(join(blog, 'src/shared/auth/server.ts'));
const { hashInviteToken, newInviteToken } = await import(join(blog, 'src/modules/accounts/invite-token.ts'));
const context = await auth.$context;

after(() => client.close());

test('Better Auth\'s base URL and its one trusted origin are the public address, whatever host the request arrives on', () => {
  assert.equal(context.baseURL, 'https://www.rutaopta.org/api/auth');
  assert.deepEqual(context.trustedOrigins, ['https://www.rutaopta.org']);
  assert.equal(context.isTrustedOrigin('https://www.rutaopta.org'), true);
  for (const other of ['https://blog-site.netlify.app', 'http://localhost:3200', 'https://www.rutaopta.org.evil.test']) assert.equal(context.isTrustedOrigin(other), false, other);
});

// What Google hands the callback: three secrets and a scope. Each test signs in with fresh values, so a stale row cannot pass for a fresh write
let grants = 0;
const googleGrant = (sub) => {
  grants += 1;
  return {
    providerId: 'google',
    accountId: sub,
    accessToken: `access-token-${grants}`,
    refreshToken: `refresh-token-${grants}`,
    idToken: `id-token-${grants}`,
    accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
    refreshTokenExpiresAt: new Date(Date.now() + 86_400_000),
    scope: 'openid,email,profile',
  };
};
const profile = (sub, email) => ({ id: sub, email, emailVerified: true, name: 'Writer', image: 'https://lh3.googleusercontent.example.test/photo.png' });
const request = { context, headers: new Headers(), setCookie: () => {}, getSignedCookie: async () => null };
// The function Better Auth's Google callback runs, in the endpoint context it would have
const signInWithGoogle = (sub, email) => runWithEndpointContext(request, () => handleOAuthUserInfo(request, { userInfo: profile(sub, email), account: googleGrant(sub), callbackURL: '/' }));
const accountRows = (providerAccountId) => db.select().from(schema.accounts).where(eq(schema.accounts.accountId, providerAccountId));
const tokenColumns = ['accessToken', 'refreshToken', 'idToken', 'accessTokenExpiresAt', 'refreshTokenExpiresAt'];
const assertNoTokens = (rows, label) => {
  assert.equal(rows.length, 1, label);
  for (const column of tokenColumns) assert.equal(rows[0][column], null, `${label}: ${column}`);
  assert.equal(rows[0].password, null, `${label}: password`);
};

test('a first Google sign-in creates the user and an account row with no token in it', async () => {
  const result = await signInWithGoogle('google-new', 'writer@example.test');
  assert.equal(result.error, null);
  assert.equal(result.isRegister, true);
  const rows = await accountRows('google-new');
  assertNoTokens(rows, 'create');
  assert.deepEqual([rows[0].providerId, rows[0].scope], ['google', 'openid,email,profile']);
});

test('Google linked to a person who already signed in with an e-mailed code keeps no token either', async () => {
  const [existing] = await db.insert(schema.users).values({ name: 'Editor', email: 'editor@example.test', emailVerified: true, role: 'editor' }).returning();
  const result = await signInWithGoogle('google-linked', 'editor@example.test');
  assert.equal(result.error, null);
  assert.equal(result.isRegister, false);
  assert.equal(result.data.user.id, existing.id);
  assertNoTokens(await accountRows('google-linked'), 'link');
});

test('signing in again with fresh tokens, or being refreshed by the library, writes none', async () => {
  const before = (await accountRows('google-new'))[0];
  const again = await signInWithGoogle('google-new', 'writer@example.test');
  assert.equal(again.error, null);
  assert.equal(again.isRegister, false);
  assertNoTokens(await accountRows('google-new'), 'sign-in again');
  // A path that does update the row (linking from the account page, a refresh) still cannot put a token in it
  const updated = await context.internalAdapter.updateAccount(before.id, { accessToken: 'refreshed-access', refreshToken: 'refreshed-refresh', idToken: 'refreshed-id', accessTokenExpiresAt: new Date(), refreshTokenExpiresAt: new Date(), scope: 'openid,email' });
  assertNoTokens(await accountRows('google-new'), 'update');
  assert.equal(updated.scope, 'openid,email');
});

test('linking another Google account from a signed-in session, new or existing, keeps no token', async () => {
  const [signedIn] = await db.select().from(schema.users).where(eq(schema.users.email, 'writer@example.test'));
  const link = { userId: signedIn.id, email: signedIn.email };
  const linkGoogle = (sub) => runWithEndpointContext(request, () => linkOAuthAccount(request, { link, account: googleGrant(sub), userInfo: profile(sub, signedIn.email), profile: {}, scopes: ['openid'] }));
  assert.equal((await linkGoogle('google-second')).linked, true);
  assertNoTokens(await accountRows('google-second'), 'link-social, new');
  assert.equal((await linkGoogle('google-second')).linked, true);
  assertNoTokens(await accountRows('google-second'), 'link-social, existing');
});

test('no account row of the database holds a token after all of that, and the token endpoints do not exist', async () => {
  const rows = await db.select().from(schema.accounts);
  assert.ok(rows.length >= 3);
  for (const row of rows) for (const column of tokenColumns) assert.equal(row[column], null, `${row.accountId}: ${column}`);
  for (const path of ['/get-access-token', '/refresh-token', '/account-info']) {
    const answer = await auth.handler(new Request(`https://www.rutaopta.org/api/auth${path}`, { method: 'POST', headers: { origin: 'https://www.rutaopta.org', 'content-type': 'application/json' }, body: '{}' }));
    assert.equal(answer.status, 404, path);
  }
});

// Better Auth counts a request against the rate limit before our captcha hook runs, and with no client address it counts every client in one
// bucket per path. These go through the real router, so the order and the keys are the library's own
const clientAddress = 'x-nf-client-connection-ip';
const callAuth = (path, headers = {}) =>
  auth.handler(new Request(`https://www.rutaopta.org/api/auth${path}`, { method: 'POST', headers: { origin: 'https://www.rutaopta.org', 'content-type': 'application/json', ...headers }, body: JSON.stringify({ email: 'writer@example.test', type: 'sign-in', provider: 'google' }) }));
const statuses = async (path, times, headers) => {
  const seen = [];
  for (let i = 0; i < times; i += 1) seen.push((await callAuth(path, headers)).status);
  return seen;
};
const rateLimitRows = (prefix) => db.select().from(schema.authRateLimits).then((rows) => rows.filter((row) => row.key.startsWith(prefix)));

test('the sign-in paths are not rate limited for a request whose client address is unknown, so strangers cannot share one bucket and lock everyone out', async () => {
  // 25 sends, 25 code checks and 25 Google starts, none with a captcha: well past 10 a minute and 3 per 10 seconds
  for (const path of ['/email-otp/send-verification-otp', '/sign-in/email-otp', '/sign-in/social']) {
    const seen = await statuses(path, 25);
    assert.equal(seen.includes(429), false, `${path}: ${seen.join(',')}`);
  }
  assert.deepEqual(await rateLimitRows('no-trusted-ip'), [], 'an unattributed request leaves no counter behind');
  // An address that is not one single IP is no address either (the library would share a bucket for it)
  for (const forged of ['not-an-ip', '203.0.113.7, 198.51.100.9']) assert.equal((await statuses('/sign-in/social', 6, { [clientAddress]: forged })).includes(429), false, forged);
});

test('with a client address the same paths keep their limits, one bucket per client', async () => {
  const alice = { [clientAddress]: '203.0.113.20' };
  const bob = { [clientAddress]: '203.0.113.21' };
  // /sign-in/social is 3 per 10 seconds, and the fourth is turned away before the captcha is even asked
  assert.deepEqual((await statuses('/sign-in/social', 4, alice)).map((status) => status === 429), [false, false, false, true]);
  assert.equal((await callAuth('/sign-in/social', bob)).status === 429, false);
  // Sending a code is 10 a minute
  const sends = await statuses('/email-otp/send-verification-otp', 11, alice);
  assert.deepEqual([sends.slice(0, 10).includes(429), sends[10]], [false, 429]);
  assert.equal((await rateLimitRows('203.0.113.20|')).length, 2);
});

test('a path with no custom rule still shares its bucket when the address is unknown, so only the three sign-in paths are exempt', async () => {
  const seen = await statuses('/sign-out', 101);
  assert.equal(seen[100], 429);
  assert.equal(seen.slice(0, 100).includes(429), false);
});

// Every address Better Auth could answer is either one left open on purpose or closed. A new plugin or a library upgrade that adds a route makes
// this fail until someone decides which it is. Open: the sheet's four calls, Google's return, and the read-only /get-session, /ok and /error. The one param route that cannot be closed (disabledPaths matches whole paths) is a redirect that
// needs a "reset-password:<token>" row nothing here ever writes, and whose callbackURL is checked against the trusted origins
test('every route Better Auth serves is one the app uses or one that is closed', async () => {
  const { getEndpoints } = await import('better-auth/api');
  const open = ['/callback/:id', '/email-otp/send-verification-otp', '/error', '/get-session', '/ok', '/sign-in/email-otp', '/sign-in/social', '/sign-out'];
  const inert = ['/reset-password/:token'];
  const served = Object.values(getEndpoints(context, context.options).api).map((endpoint) => endpoint.path).filter(Boolean);
  const unclosed = served.filter((path) => !context.options.disabledPaths.includes(path));
  assert.deepEqual(unclosed.sort(), [...open, ...inert].sort());
  for (const path of ['/get-access-token', '/refresh-token', '/account-info', '/link-social', '/unlink-account', '/list-accounts']) assert.ok(served.includes(path), `${path} is still a Better Auth route, so closing it matters`);
});

test('linking, unlinking and listing accounts answer 404 over HTTP, with or without a session', async () => {
  for (const [method, path] of [['POST', '/link-social'], ['POST', '/unlink-account'], ['GET', '/list-accounts'], ['GET', '/list-sessions'], ['POST', '/revoke-sessions']]) {
    const answer = await auth.handler(new Request(`https://www.rutaopta.org/api/auth${path}`, { method, headers: { origin: 'https://www.rutaopta.org', 'content-type': 'application/json' }, ...(method === 'POST' ? { body: '{}' } : {}) }));
    assert.equal(answer.status, 404, path);
  }
});

// Asking for a code answers {"success":true} for every address, but the answer's timing must not say which addresses may sign in: only those get
// a mail, and a mail is a round trip to the provider. Both are asked at once so the test lasts one floor, not two
const askForCode = async (email) => {
  const started = performance.now();
  const answer = await callAuthWith('/email-otp/send-verification-otp', { email, type: 'sign-in' }, { 'x-captcha-response': 'stand-in-captcha-token' });
  return { ms: performance.now() - started, status: answer.status, body: await answer.json() };
};
const callAuthWith = (path, body, headers) =>
  auth.handler(new Request(`https://www.rutaopta.org/api/auth${path}`, { method: 'POST', headers: { origin: 'https://www.rutaopta.org', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
const bothAsk = async (settings) => {
  Object.assign(mailer, { delay: 0, status: 200, sent: [] }, settings);
  const [allowed, stranger] = await Promise.all([askForCode('writer@example.test'), askForCode('stranger@example.test')]);
  return { allowed, stranger, sent: [...mailer.sent] };
};
const sameAnswer = ({ allowed, stranger }) => {
  assert.deepEqual([allowed.status, allowed.body], [200, { success: true }]);
  assert.deepEqual([stranger.status, stranger.body], [200, { success: true }]);
};

test('asking for a code takes as long for an address that gets a mail as for one that gets none', async () => {
  const quick = await bothAsk({ delay: 400 });
  sameAnswer(quick);
  assert.deepEqual(quick.sent, ['writer@example.test'], 'only the allowlisted address got a mail');
  for (const { ms } of [quick.allowed, quick.stranger]) assert.ok(ms >= 1400, `a request takes its floor, not ${Math.round(ms)} ms`);
  assert.ok(Math.abs(quick.allowed.ms - quick.stranger.ms) < 250, `${Math.round(quick.allowed.ms)} ms against ${Math.round(quick.stranger.ms)} ms`);
});

test('a mailer that fails, or is slower than the floor, changes neither the answer nor the time', async () => {
  const failing = await bothAsk({ delay: 100, status: 500 });
  sameAnswer(failing);
  assert.ok(Math.abs(failing.allowed.ms - failing.stranger.ms) < 250, `failing: ${Math.round(failing.allowed.ms)} against ${Math.round(failing.stranger.ms)}`);
  const slow = await bothAsk({ delay: 3000 });
  sameAnswer(slow);
  assert.ok(slow.allowed.ms < 2400 && Math.abs(slow.allowed.ms - slow.stranger.ms) < 250, `slow: ${Math.round(slow.allowed.ms)} against ${Math.round(slow.stranger.ms)}`);
  // The slow send was handed over, not dropped: it still finishes (and a late failure is not an unhandled rejection)
  await new Promise((resolve) => setTimeout(resolve, 1800));
});

// The way in with Google from an invitation, through the routes the browser calls: the sheet's request, and Google's return with the state it was given
const inviteOf = async (change = {}) => {
  const token = newInviteToken();
  const [row] = await db.insert(schema.invites).values({ email: 'invited@example.test', role: 'contributor', tokenHash: hashInviteToken(token), expiresAt: new Date(Date.now() + 60_000), ...change }).returning();

  return { token, row };
};
const returnFromGoogle = async (email, headers = {}, body = {}) => {
  googleIdentity = { iss: 'https://accounts.google.com', aud: 'google-client-id', sub: `google-${email}`, email, email_verified: true, name: 'Someone', exp: 4_000_000_000, iat: 1 };
  const base = 'https://www.rutaopta.org/api/auth';
  const started = await auth.handler(new Request(`${base}/sign-in/social`, { method: 'POST', headers: { origin: 'https://www.rutaopta.org', 'content-type': 'application/json', 'x-captcha-response': 'stand-in-captcha-token', ...headers }, body: JSON.stringify({ provider: 'google', callbackURL: '/es/blog', errorCallbackURL: '/es/blog/entrar', ...body }) }));
  const state = new URL((await started.json()).url).searchParams.get('state');
  const cookie = started.headers.getSetCookie().map((each) => each.split(';')[0]).join('; ');

  return (await auth.handler(new Request(`${base}/callback/google?code=c&state=${state}`, { headers: { cookie } }))).headers.get('location');
};
const accountsOf = async (email) => (await db.select().from(schema.users).where(eq(schema.users.email, email))).length;

test('with the link of an open invitation any Google account may sign up; without it, or with anything less, none outside the list', async () => {
  const { token, row } = await inviteOf();
  assert.equal(await returnFromGoogle('any.account@example.test', { 'x-invite-token': token }), '/es/blog');
  assert.equal(await accountsOf('any.account@example.test'), 1);

  const refused = {
    'no token': [{}, {}],
    'a made-up token': [{ 'x-invite-token': newInviteToken() }, {}],
    'the invitation id, which is no secret': [{ 'x-invite-token': row.id }, {}],
    'the hash the database holds': [{ 'x-invite-token': row.tokenHash }, {}],
    'an id slipped into the state by the browser': [{}, { additionalData: { inviteId: row.id, serverContext: { inviteId: row.id } } }],
  };
  for (const [name, [headers, body]] of Object.entries(refused)) {
    const email = `${name.replace(/[^a-z]+/g, '-')}@example.test`;
    assert.match(await returnFromGoogle(email, headers, body), /error=/, name);
    assert.equal(await accountsOf(email), 0, name);
  }
});

test('a revoked, expired or used invitation opens nothing, and one cancelled while the person is at Google does not either', async () => {
  for (const [index, change] of [{ revokedAt: new Date() }, { expiresAt: new Date(Date.now() - 1000) }, { acceptedAt: new Date() }].entries()) {
    const { token } = await inviteOf({ email: `closed-${index}@example.test`, ...change });
    assert.match(await returnFromGoogle(`late-${index}@example.test`, { 'x-invite-token': token }), /error=/);
    assert.equal(await accountsOf(`late-${index}@example.test`), 0);
  }
  const { row } = await inviteOf({ email: 'cancelled@example.test' });
  const { inviteIsOpen } = await import(join(blog, 'src/shared/auth/invite-gate.ts'));
  assert.equal(await inviteIsOpen(row.id), true);
  await db.update(schema.invites).set({ revokedAt: new Date() }).where(eq(schema.invites.id, row.id));
  assert.equal(await inviteIsOpen(row.id), false);
});
