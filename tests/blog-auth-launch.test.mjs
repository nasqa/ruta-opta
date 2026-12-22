import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { runWithEndpointContext } from '@better-auth/core/context';
import { PGlite } from '@electric-sql/pglite';
import { handleOAuthUserInfo } from 'better-auth/oauth2';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import './support/next-resolution.mjs';
import './support/next-intl-server.mjs';
import './support/server-only.mjs';

// The launch configuration of the blog, on the real Better Auth instance and a real Postgres (PGlite) with the app's migrations: no mail provider
// (MAIL_ADAPTER=off, so Google is the only way in), anyone may make a reader account (AUTH_OPEN_SIGNUP=on, no allowlist), and publishers come
// only from an invitation. The environment is read once, at import; blog-auth.test.mjs covers the configuration with mail on
const blog = join(import.meta.dirname, '../apps/blog');
Object.assign(process.env, {
  SITE_URL: 'https://www.rutaopta.org',
  DATABASE_URL: 'postgres://postgres@127.0.0.1:1/postgres',
  BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  AUTH_OPEN_SIGNUP: 'on',
  AUTH_GOOGLE_CLIENT_ID: 'google-client-id',
  AUTH_GOOGLE_CLIENT_SECRET: 'google-client-secret',
  MAIL_ADAPTER: 'off',
  CAPTCHA_ADAPTER: 'stand-in',
  STORAGE_ADAPTER: 'stand-in',
  CACHE_PURGE_ADAPTER: 'stand-in',
  ILLUSTRATION_ADAPTER: 'off',
});
for (const name of ['AUTH_ALLOWLIST', 'ZEPTOMAIL_TOKEN', 'MAIL_FROM_ADDRESS', 'BETTER_AUTH_URL', 'BETTER_AUTH_TRUSTED_ORIGINS']) delete process.env[name];

// Nothing may try to send mail: with the adapter off there is no provider to reach
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input).startsWith('https://cpaas.zoho.com/')) throw new Error('a mail was sent with MAIL_ADAPTER=off');
  return realFetch(input, init);
};

const schema = await import(join(blog, 'src/shared/db/schema.ts'));
const client = new PGlite();
const db = drizzle({ client, schema });
await migrate(db, { migrationsFolder: join(blog, 'drizzle') });
globalThis.blogDb = db;
const { auth } = await import(join(blog, 'src/shared/auth/server.ts'));
const { env } = await import(join(blog, 'src/shared/env.ts'));
const { mailIsOff } = await import(join(blog, 'src/shared/adapters/mail.ts'));
const { signInOptionsFrom } = await import(join(blog, 'src/modules/accounts/sign-in-options.ts'));
const { acceptInviteRecord, createInviteRecord } = await import(join(blog, 'src/modules/accounts/invites.ts'));
const context = await auth.$context;

after(() => client.close());

const request = { context, headers: new Headers(), setCookie: () => {}, getSignedCookie: async () => null };
const signInWithGoogle = (sub, email) =>
  runWithEndpointContext(request, () =>
    handleOAuthUserInfo(request, {
      userInfo: { id: sub, email, emailVerified: true, name: 'Someone' },
      account: { providerId: 'google', accountId: sub, accessToken: 'a', refreshToken: 'r', idToken: 'i', scope: 'openid,email,profile' },
      callbackURL: '/',
    }),
  );
const userByEmail = async (email) => (await db.select().from(schema.users).where(eq(schema.users.email, email)))[0];
const callAuth = (path, body = {}) =>
  auth.handler(new Request(`https://www.rutaopta.org/api/auth${path}`, { method: 'POST', headers: { origin: 'https://www.rutaopta.org', 'content-type': 'application/json', 'x-captcha-response': 'stand-in-captcha-token' }, body: JSON.stringify(body) }));

test('with mail off the e-mailed code does not exist: its routes are not served, answer 404 and write no code row', async () => {
  const { getEndpoints } = await import('better-auth/api');
  const served = Object.values(getEndpoints(context, context.options).api).map((endpoint) => endpoint.path).filter(Boolean);
  const open = served.filter((path) => !context.options.disabledPaths.includes(path));
  assert.deepEqual(open.sort(), ['/callback/:id', '/error', '/get-session', '/ok', '/reset-password/:token', '/sign-in/social', '/sign-out'].sort());
  for (const path of ['/email-otp/send-verification-otp', '/sign-in/email-otp']) {
    assert.equal(served.includes(path), false, path);
    assert.equal((await callAuth(path, { email: 'reader@example.test', type: 'sign-in', otp: '123456' })).status, 404, path);
  }
  assert.deepEqual(await db.select().from(schema.verifications), []);
});

// getSignInOptions() is signInOptionsFrom(env()), and the team page's inviteDelivery() is 'link' exactly when mailIsOff()
test('the sign-in sheet is told to show Google only, and invitations become a link for the inviter', async () => {
  assert.deepEqual(signInOptionsFrom(env()), { google: true, email: false, captcha: { kind: 'stand-in', token: 'stand-in-captcha-token' } });
  assert.equal(signInOptionsFrom({ ...env(), MAIL_ADAPTER: 'zeptomail' }).email, true);
  assert.equal(mailIsOff(), true);
  const { mail } = await import(join(blog, 'src/shared/adapters/mail.ts'));
  await assert.rejects(mail().send({ to: 'x@example.test', subject: 's', text: 't' }), /MAIL_ADAPTER is off/);
});

test('with sign-up open, anyone\'s first Google sign-in makes a reader account, whatever the address', async () => {
  for (const [sub, email] of [['google-reader-1', 'reader.one@example.test'], ['google-reader-2', 'Reader.Two@Example.Test']]) {
    const result = await signInWithGoogle(sub, email);
    assert.equal(result.error, null, email);
    assert.equal(result.isRegister, true, email);
    const user = await userByEmail(email.toLowerCase());
    assert.deepEqual([user.role, user.emailVerified, user.image], ['reader', true, null], email);
  }
});

test('a publisher comes from an invitation: whichever account opens the link accepts it, once, and signs as it chooses', async () => {
  const [admin] = await db.insert(schema.users).values({ name: 'Admin', email: 'admin@example.test', emailVerified: true, role: 'admin' }).returning();
  const created = await createInviteRecord({ userId: admin.id, role: 'admin', authorId: null }, { email: 'writer@example.test', role: 'contributor' });
  assert.equal(created.ok, true);

  // Another Google account than the address it was sent to
  assert.equal((await signInWithGoogle('google-other', 'other@example.test')).error, null);
  const other = await userByEmail('other@example.test');
  assert.equal(other.role, 'reader', 'signing in alone gives no publishing role');
  const byline = { displayName: 'New Writer', handle: 'new-writer' };
  assert.deepEqual(await acceptInviteRecord(other.id, byline, created.token), { ok: true, handle: 'new-writer' });
  assert.equal((await userByEmail('other@example.test')).role, 'contributor');
  const [profile] = await db.select().from(schema.authors).where(eq(schema.authors.userId, other.id));
  assert.deepEqual([profile.handle, profile.displayName], ['new-writer', 'New Writer']);

  assert.equal((await signInWithGoogle('google-writer', 'writer@example.test')).error, null);
  assert.deepEqual(await acceptInviteRecord((await userByEmail('writer@example.test')).id, { displayName: 'Late', handle: 'late' }, created.token), { ok: false, error: 'unavailable' });
});

// grant-role.mjs without --precreate only updates a person who already signed in. A row it makes in advance has an unconfirmed address, and
// Better Auth will not attach Google to that (requireLocalEmailVerified): with mail off nothing could ever confirm it, so the address is locked out
test('an account made in advance with an unconfirmed address cannot be entered with Google, which is why the first admin signs in first', async () => {
  await db.insert(schema.users).values({ name: '', email: 'precreated@example.test', emailVerified: false, role: 'admin' });
  const result = await signInWithGoogle('google-precreated', 'precreated@example.test');
  assert.notEqual(result.error, null);
  assert.equal((await db.select().from(schema.accounts).where(eq(schema.accounts.accountId, 'google-precreated'))).length, 0);

  // The order the runbook gives: sign in with Google (a reader), then grant the role to the existing row
  assert.equal((await signInWithGoogle('google-first-admin', 'first.admin@example.test')).error, null);
  await db.update(schema.users).set({ role: 'admin' }).where(eq(schema.users.email, 'first.admin@example.test'));
  const again = await signInWithGoogle('google-first-admin', 'first.admin@example.test');
  assert.equal(again.error, null);
  assert.equal(again.data.user.role, 'admin');
});
