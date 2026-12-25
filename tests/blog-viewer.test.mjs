import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import './support/next-resolution.mjs';
import './support/next-intl-server.mjs';
import './support/server-only.mjs';

// What GET /api/auth/viewer answers with, the one thing every reader's page view asks the server (site-shell/account-link.tsx), on the real Better Auth instance with
// the rate limiter on, as in production. Every query it makes is on record here
const request = { headers: new Headers() };
globalThis.viewerRequest = request;
registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier.replace(/\.js$/, '') === 'next/headers') return { url: 'data:text/javascript,export const headers = async () => globalThis.viewerRequest.headers; export const cookies = async () => { throw new Error("no cookie is written here"); };', format: 'module', shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const blog = join(import.meta.dirname, '../apps/blog');
const secret = 'test-secret-that-is-at-least-32-characters-long';
Object.assign(process.env, {
  SITE_URL: 'https://www.rutaopta.org',
  DATABASE_URL: 'postgres://postgres@127.0.0.1:1/postgres',
  BETTER_AUTH_SECRET: secret,
  AUTH_ALLOWLIST: 'writer@example.test',
  AUTH_RATE_LIMIT: 'on',
  MAIL_ADAPTER: 'stand-in',
  CAPTCHA_ADAPTER: 'stand-in',
  STORAGE_ADAPTER: 'stand-in',
  CACHE_PURGE_ADAPTER: 'stand-in',
});

const schema = await import(join(blog, 'src/shared/db/schema.ts'));
const client = new PGlite();
const queries = [];
const db = drizzle({ client, schema, logger: { logQuery: (query) => queries.push(query) } });
await migrate(db, { migrationsFolder: join(blog, 'drizzle') });
globalThis.blogDb = db;
const { auth } = await import(join(blog, 'src/shared/auth/server.ts'));
const { getViewer } = await import(join(blog, 'src/modules/accounts/viewer.ts'));
await auth.$context;
after(() => client.close());

const ask = async (cookie) => {
  request.headers = new Headers({ 'x-nf-client-connection-ip': '203.0.113.7', ...(cookie ? { cookie } : {}) });
  queries.length = 0;
  return { viewer: await getViewer(), queries: [...queries] };
};
const day = 86_400_000;
const signedInAs = async (role, expiresIn = 7 * day) => {
  const id = randomUUID();
  const token = randomUUID();
  await client.query('insert into users (id, name, email, email_verified, role) values ($1, $2, $3, true, $4)', [id, 'A person', `${id}@example.test`, role]);
  await client.query('insert into sessions (id, user_id, token, expires_at) values ($1, $2, $3, $4)', [randomUUID(), id, token, new Date(Date.now() + expiresIn)]);
  return { token, cookie: `__Secure-ruta-opta.session_token=${encodeURIComponent(`${token}.${createHmac('sha256', secret).update(token).digest('base64')}`)}` };
};
const stored = async () => {
  const { rows } = await client.query("select (select count(*)::int from auth_rate_limits) as limits, (select json_agg(s order by s.id) from sessions s) as sessions, (select json_agg(u order by u.id) from users u) as users");
  return rows[0];
};

test('a reader with no session: nobody, without one query, so no address is kept and nothing is written', async () => {
  const before = await stored();
  for (const cookie of [undefined, 'something=else', `__Secure-ruta-opta.session_token=${randomUUID()}.forged`]) {
    const answer = await ask(cookie);
    assert.equal(answer.viewer, 'none');
    assert.deepEqual(answer.queries, []);
  }
  assert.deepEqual(await stored(), before);
});

test('the limiter this route goes round does keep an address: /api/auth/get-session writes one', async () => {
  await auth.handler(new Request('https://www.rutaopta.org/api/auth/get-session', { headers: { 'x-nf-client-connection-ip': '203.0.113.7' } }));
  const { rows } = await client.query('select key from auth_rate_limits');
  assert.ok(rows.some(({ key }) => key.includes('203.0.113.7')));
  await client.query('delete from auth_rate_limits');
});

test('someone signed in is a reader or a writer, one word and nothing else, and their session is read, not renewed', async () => {
  for (const [role, viewer] of [['reader', 'reader'], ['contributor', 'writer'], ['editor', 'writer'], ['admin', 'writer']]) {
    // Three days left of seven: Better Auth would renew this one on any other read
    const { cookie } = await signedInAs(role, 3 * day);
    const before = await stored();
    const answer = await ask(cookie);
    assert.equal(answer.viewer, viewer);
    assert.ok(answer.queries.length > 0 && answer.queries.every((query) => /^select\b/i.test(query)), answer.queries.join('\n'));
    assert.deepEqual(await stored(), before);
  }
});

test('a session that is over is nobody', async () => {
  const { cookie } = await signedInAs('editor', -day);
  assert.equal((await ask(cookie)).viewer, 'none');
});
