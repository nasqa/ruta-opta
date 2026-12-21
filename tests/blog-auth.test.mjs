import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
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
