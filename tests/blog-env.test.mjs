import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';
import './support/server-only.mjs';

const blog = join(import.meta.dirname, '../apps/blog');
const { parseEnv, publicExampleSecret } = await import(join(blog, 'src/shared/env.ts'));

// What a production site runs on: every adapter live, the limiter on, a secret of its own
const live = {
  SITE_URL: 'https://www.rutaopta.org',
  DATABASE_URL: 'postgres://app@db.example.test/blog',
  BETTER_AUTH_SECRET: 'a-secret-that-only-production-knows-0123456789',
  AUTH_ALLOWLIST: 'editor@example.test',
  MAIL_ADAPTER: 'zeptomail',
  ZEPTOMAIL_TOKEN: 'token',
  MAIL_FROM_ADDRESS: 'blog@example.test',
  CAPTCHA_ADAPTER: 'turnstile',
  TURNSTILE_SECRET_KEY: 'secret',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'site',
  STORAGE_ADAPTER: 'r2',
  R2_ACCOUNT_ID: 'a',
  R2_ACCESS_KEY_ID: 'k',
  R2_SECRET_ACCESS_KEY: 's',
  R2_BUCKET: 'b',
  R2_PRIVATE_BUCKET: 'p',
  MEDIA_PUBLIC_BASE_URL: 'https://media.example.test',
  CACHE_PURGE_ADAPTER: 'cloudflare',
  CLOUDFLARE_ZONE_ID: 'zone',
  CLOUDFLARE_PURGE_TOKEN: 'purge-token',
  ILLUSTRATION_ADAPTER: 'off',
  ART_DIRECTOR_ADAPTER: 'stand-in',
};
const problems = (source) => {
  try {
    parseEnv(source);
    return [];
  } catch (error) {
    return error.message.split('\n').slice(1).map((line) => line.trim());
  }
};
const named = (list) => list.map((line) => line.split(':')[0]).sort();

test('a production environment with every adapter live, the limiter on and a secret of its own boots, the art director\'s stand-in included', () => {
  for (const where of [{ CONTEXT: 'production' }, { BLOG_DEPLOY_CONTEXT: 'production' }, { NODE_ENV: 'production' }]) assert.deepEqual(problems({ ...live, ...where }), [], JSON.stringify(where));
});

test('production refuses a stand-in adapter at runtime, whether Netlify names the context at runtime or only the build did', () => {
  const standIns = { MAIL_ADAPTER: 'stand-in', CAPTCHA_ADAPTER: 'stand-in', STORAGE_ADAPTER: 'stand-in', CACHE_PURGE_ADAPTER: 'stand-in', ILLUSTRATION_ADAPTER: 'stand-in' };
  // CONTEXT exists only while building; next.config.ts inlines it as BLOG_DEPLOY_CONTEXT so the running function still knows
  for (const where of [{ CONTEXT: 'production' }, { BLOG_DEPLOY_CONTEXT: 'production' }]) {
    assert.deepEqual(named(problems({ ...live, ...standIns, ...where })), ['CACHE_PURGE_ADAPTER', 'CAPTCHA_ADAPTER', 'ILLUSTRATION_ADAPTER', 'MAIL_ADAPTER', 'STORAGE_ADAPTER'], JSON.stringify(where));
  }
  for (const one of Object.keys(standIns)) assert.deepEqual(named(problems({ ...live, [one]: 'stand-in', BLOG_DEPLOY_CONTEXT: 'production' })), [one], one);
});

test('production refuses AUTH_RATE_LIMIT=off and the secret that is public in .env.example', () => {
  assert.deepEqual(named(problems({ ...live, AUTH_RATE_LIMIT: 'off', CONTEXT: 'production' })), ['AUTH_RATE_LIMIT']);
  assert.deepEqual(named(problems({ ...live, BETTER_AUTH_SECRET: publicExampleSecret, BLOG_DEPLOY_CONTEXT: 'production' })), ['BETTER_AUTH_SECRET']);
  assert.deepEqual(problems({ ...live, AUTH_RATE_LIMIT: 'on', CONTEXT: 'production' }), []);
  // The message names the variable and never its value
  assert.doesNotMatch(problems({ ...live, BETTER_AUTH_SECRET: publicExampleSecret, CONTEXT: 'production' }).join(' '), new RegExp(publicExampleSecret));
});

test('the local-run flag unlocks nothing in a known production context', () => {
  const unsafe = { ...live, MAIL_ADAPTER: 'stand-in', CACHE_PURGE_ADAPTER: 'stand-in', AUTH_RATE_LIMIT: 'off', BETTER_AUTH_SECRET: publicExampleSecret, BLOG_LOCAL_RUN: 'on' };
  for (const where of [{ CONTEXT: 'production' }, { BLOG_DEPLOY_CONTEXT: 'production' }]) assert.deepEqual(named(problems({ ...unsafe, ...where })), ['AUTH_RATE_LIMIT', 'BETTER_AUTH_SECRET', 'CACHE_PURGE_ADAPTER', 'MAIL_ADAPTER'], JSON.stringify(where));
});

test('a production build served from an unknown place (NODE_ENV=production, no context) refuses them too, unless the run says it is local', () => {
  const unsafe = { ...live, MAIL_ADAPTER: 'stand-in', CACHE_PURGE_ADAPTER: 'stand-in', AUTH_RATE_LIMIT: 'off', BETTER_AUTH_SECRET: publicExampleSecret, NODE_ENV: 'production' };
  assert.deepEqual(named(problems(unsafe)), ['AUTH_RATE_LIMIT', 'BETTER_AUTH_SECRET', 'CACHE_PURGE_ADAPTER', 'MAIL_ADAPTER']);
  assert.deepEqual(problems({ ...unsafe, BLOG_LOCAL_RUN: 'on' }), []);
  assert.deepEqual(named(problems({ ...unsafe, BLOG_LOCAL_RUN: 'off' })), ['AUTH_RATE_LIMIT', 'BETTER_AUTH_SECRET', 'CACHE_PURGE_ADAPTER', 'MAIL_ADAPTER']);
});

test('a deploy preview, a branch deploy and development keep their stand-ins: only the production context is guarded', () => {
  const unsafe = { ...live, MAIL_ADAPTER: 'stand-in', CAPTCHA_ADAPTER: 'stand-in', CACHE_PURGE_ADAPTER: 'stand-in', AUTH_RATE_LIMIT: 'off', BETTER_AUTH_SECRET: publicExampleSecret };
  for (const where of [{ CONTEXT: 'deploy-preview', NODE_ENV: 'production' }, { BLOG_DEPLOY_CONTEXT: 'branch-deploy', NODE_ENV: 'production' }, { NODE_ENV: 'development' }, {}]) assert.deepEqual(problems({ ...unsafe, ...where }), [], JSON.stringify(where));
});

// The launch: Google only (no mail provider yet), anyone may make a reader account, no illustrations
const without = (source, names) => Object.fromEntries(Object.entries(source).filter(([name]) => !names.includes(name)));
const launch = { ...without(live, ['AUTH_ALLOWLIST', 'ZEPTOMAIL_TOKEN', 'MAIL_FROM_ADDRESS']), MAIL_ADAPTER: 'off', AUTH_OPEN_SIGNUP: 'on', AUTH_GOOGLE_CLIENT_ID: 'google-id', AUTH_GOOGLE_CLIENT_SECRET: 'google-secret', ILLUSTRATION_ADAPTER: 'off' };

test('production boots with mail off and Google on, open sign-up without an allowlist, and illustrations off', () => {
  for (const where of [{ CONTEXT: 'production' }, { BLOG_DEPLOY_CONTEXT: 'production' }]) assert.deepEqual(problems({ ...launch, ...where }), [], JSON.stringify(where));
});

test('mail off without Google leaves no way in, so it is refused in every context, not only production', () => {
  const { AUTH_GOOGLE_CLIENT_ID, AUTH_GOOGLE_CLIENT_SECRET, ...noGoogle } = launch;
  assert.ok(AUTH_GOOGLE_CLIENT_ID && AUTH_GOOGLE_CLIENT_SECRET);
  for (const where of [{ CONTEXT: 'production' }, { CONTEXT: 'deploy-preview' }, { NODE_ENV: 'development' }, {}]) {
    assert.deepEqual(named(problems({ ...noGoogle, ...where })), ['AUTH_GOOGLE_CLIENT_ID', 'AUTH_GOOGLE_CLIENT_SECRET'], JSON.stringify(where));
  }
  assert.match(problems(noGoogle).join(' '), /required when MAIL_ADAPTER=off/);
  // One of the pair is no better than none
  assert.ok(named(problems({ ...noGoogle, AUTH_GOOGLE_CLIENT_ID: 'google-id' })).includes('AUTH_GOOGLE_CLIENT_SECRET'));
});

test('the allowlist is required only while sign-up is closed; with it open the list may be left out', () => {
  assert.deepEqual(named(problems({ ...launch, AUTH_OPEN_SIGNUP: 'off' })), ['AUTH_ALLOWLIST']);
  assert.deepEqual(problems({ ...launch, AUTH_OPEN_SIGNUP: 'off', AUTH_ALLOWLIST: 'editor@example.test' }), []);
  assert.deepEqual(problems({ ...launch, AUTH_ALLOWLIST: '' }), []);
});

test('production needs a live captcha and a live cache purge: neither has a default, and neither stand-in passes', () => {
  for (const name of ['CAPTCHA_ADAPTER', 'CACHE_PURGE_ADAPTER']) {
    for (const where of [{ CONTEXT: 'production' }, {}]) assert.ok(named(problems({ ...without(launch, [name]), ...where })).includes(name), `${name} unset, ${JSON.stringify(where)}`);
    assert.deepEqual(named(problems({ ...launch, [name]: 'stand-in', CONTEXT: 'production' })), [name]);
  }
  assert.deepEqual(named(problems({ ...launch, TURNSTILE_SECRET_KEY: '', CLOUDFLARE_PURGE_TOKEN: '' })), ['CLOUDFLARE_PURGE_TOKEN', 'TURNSTILE_SECRET_KEY']);
});

test('r2 needs a private bucket of its own: the public bucket\'s custom domain would serve anything put in it', () => {
  const { R2_PRIVATE_BUCKET, ...onePublicBucket } = launch;
  assert.ok(R2_PRIVATE_BUCKET);
  assert.deepEqual(named(problems(onePublicBucket)), ['R2_PRIVATE_BUCKET']);
  assert.deepEqual(named(problems({ ...launch, R2_PRIVATE_BUCKET: launch.R2_BUCKET })), ['R2_PRIVATE_BUCKET']);
});

test('.env.example is the local run: its public secret is the one the guard knows, it says it is local, and it boots as the e2e and CI run it', async () => {
  const example = Object.fromEntries((await readFile(join(blog, '.env.example'), 'utf8')).split('\n').filter((line) => /^[A-Z_]+=/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  assert.equal(example.BETTER_AUTH_SECRET, publicExampleSecret);
  assert.equal(example.BLOG_LOCAL_RUN, 'on');
  // `next start` of a build, as e2e and the budget run it (NODE_ENV is production there, AUTH_RATE_LIMIT is off, every adapter a stand-in)
  const asE2e = { ...example, NODE_ENV: 'production', AUTH_RATE_LIMIT: 'off' };
  assert.deepEqual(problems(asE2e), []);
  const { BLOG_LOCAL_RUN, ...withoutFlag } = asE2e;
  assert.ok(BLOG_LOCAL_RUN);
  assert.ok(named(problems(withoutFlag)).includes('MAIL_ADAPTER'));
});
