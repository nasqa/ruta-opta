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
  MAIL_ADAPTER: 'stand-in',
  CAPTCHA_ADAPTER: 'stand-in',
  STORAGE_ADAPTER: 'stand-in',
});
delete process.env.BETTER_AUTH_URL;
delete process.env.BETTER_AUTH_TRUSTED_ORIGINS;

const schema = await import(join(blog, 'src/shared/db/schema.ts'));
const client = new PGlite();
const db = drizzle({ client, schema });
await migrate(db, { migrationsFolder: join(blog, 'drizzle') });
// db() keeps its pool on globalThis: this one is already there, so the app's code runs against PGlite and never opens a connection
globalThis.blogDb = db;
const { auth } = await import(join(blog, 'src/shared/auth/server.ts'));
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
