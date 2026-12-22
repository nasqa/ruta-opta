import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import './support/next-resolution.mjs';

const config = pathToFileURL(join(import.meta.dirname, '../apps/blog/next.config.ts')).href;
let run = 0;
// A new query string is a new module, so Node evaluates the file again under the env of each case
const load = () => import(`${config}?case=${++run}`);

// Everything next.config.ts reads, cleared first so a shell that sourced .env.example or runs on Netlify cannot skew a case
const controlled = ['CONTEXT', 'AUTH_RATE_LIMIT', 'SITE_URL', 'URL', 'DEPLOY_PRIME_URL', 'BLOG_INDEXING', 'MAIL_ADAPTER', 'CAPTCHA_ADAPTER', 'STORAGE_ADAPTER', 'CACHE_PURGE_ADAPTER', 'ILLUSTRATION_ADAPTER', 'ART_DIRECTOR_ADAPTER'];

const withEnv = async (env, check) => {
  const wanted = { ...Object.fromEntries(controlled.map((name) => [name, undefined])), ...env };
  const saved = Object.fromEntries(Object.keys(wanted).map((name) => [name, process.env[name]]));
  const apply = (values) => Object.entries(values).forEach(([name, value]) => (value === undefined ? delete process.env[name] : (process.env[name] = value)));
  try {
    apply(wanted);
    return await check();
  } finally {
    apply(saved);
  }
};

const siteUrlOf = (env) => withEnv(env, async () => (await load()).default.env.SITE_URL);
const originsOf = (env) => withEnv(env, async () => (await load()).default.experimental.serverActions.allowedOrigins);

const urls = { URL: 'https://blog-site.netlify.app', DEPLOY_PRIME_URL: 'https://deploy-preview-12--blog-site.netlify.app' };
const publicUrl = 'https://www.rutaopta.org';

test('an explicit SITE_URL wins over Netlify\'s URL and DEPLOY_PRIME_URL in every context', async () => {
  for (const context of ['production', 'deploy-preview', 'branch-deploy', 'dev', undefined]) {
    assert.equal(await siteUrlOf({ ...urls, CONTEXT: context, SITE_URL: publicUrl }), publicUrl, String(context));
  }
});

test('without SITE_URL a deploy preview or branch deploy uses its own address, and a local build uses URL when the shell has one', async () => {
  assert.equal(await siteUrlOf({ ...urls, CONTEXT: 'deploy-preview' }), urls.DEPLOY_PRIME_URL);
  assert.equal(await siteUrlOf({ ...urls, CONTEXT: 'branch-deploy' }), urls.DEPLOY_PRIME_URL);
  assert.equal(await siteUrlOf({ ...urls, CONTEXT: 'deploy-preview', DEPLOY_PRIME_URL: undefined }), urls.URL);
  assert.equal(await siteUrlOf({ ...urls, CONTEXT: 'dev' }), urls.URL);
  assert.equal(await siteUrlOf({ ...urls, CONTEXT: undefined }), urls.URL);
  // A plain local build has none: Next skips an undefined value and env.ts then reads the runtime variable, then localhost
  assert.equal(await siteUrlOf({ CONTEXT: undefined }), undefined);
  assert.equal(await siteUrlOf({ CONTEXT: 'deploy-preview' }), undefined);
});

test('a blank SITE_URL counts as unset', async () => {
  assert.equal(await siteUrlOf({ ...urls, CONTEXT: 'deploy-preview', SITE_URL: '' }), urls.DEPLOY_PRIME_URL);
});

test('a production build never takes Netlify\'s address as the public one: without SITE_URL it stops', async () => {
  const message = /Production builds need SITE_URL=https:\/\/www\.rutaopta\.org/;
  await assert.rejects(siteUrlOf({ ...urls, CONTEXT: 'production' }), message);
  await assert.rejects(siteUrlOf({ ...urls, CONTEXT: 'production', SITE_URL: '' }), message);
  assert.equal(await siteUrlOf({ ...urls, CONTEXT: 'production', SITE_URL: publicUrl }), publicUrl);
});

test('Server Actions accept the public host: allowedOrigins is the host of SITE_URL, port included', async () => {
  assert.deepEqual(await originsOf({ CONTEXT: 'production', SITE_URL: publicUrl }), ['www.rutaopta.org']);
  // The address Netlify gives the site is never the one the browser's Origin carries, so an explicit one replaces it
  assert.deepEqual(await originsOf({ ...urls, CONTEXT: 'production', SITE_URL: publicUrl }), ['www.rutaopta.org']);
  assert.deepEqual(await originsOf({ ...urls, CONTEXT: 'deploy-preview' }), ['deploy-preview-12--blog-site.netlify.app']);
  // e2e and a local build with SITE_URL: the host the server already sees, harmless; the port is part of what Next matches
  assert.deepEqual(await originsOf({ SITE_URL: 'http://localhost:3480' }), ['localhost:3480']);
  assert.deepEqual(await originsOf({}), []);
});

test('a SITE_URL that is not an absolute URL stops the build and names the variable', async () => {
  await assert.rejects(originsOf({ SITE_URL: 'www.rutaopta.org' }), /SITE_URL is not an absolute URL/);
});

test('the app reads its public address from SITE_URL alone, never from Netlify\'s variables or a request header', async () => {
  const source = join(import.meta.dirname, '../apps/blog/src');
  const files = (await readdir(source, { recursive: true })).filter((file) => /\.(ts|tsx)$/.test(file));
  assert.ok(files.length > 100);
  for (const file of files) {
    const code = await readFile(join(source, file), 'utf8');
    assert.doesNotMatch(code, /DEPLOY_PRIME_URL|process\.env\.URL\b|x-forwarded-host/i, `${file} takes the address from somewhere else than SITE_URL`);
  }
});

const live = { MAIL_ADAPTER: 'zeptomail', CAPTCHA_ADAPTER: 'turnstile', STORAGE_ADAPTER: 'r2', CACHE_PURGE_ADAPTER: 'cloudflare', ILLUSTRATION_ADAPTER: 'elevenlabs' };

test('a production build refuses every stand-in adapter except the art director\'s, which calls nothing', async () => {
  const production = { CONTEXT: 'production', SITE_URL: publicUrl, ...live };
  assert.equal(await siteUrlOf(production), publicUrl);
  assert.equal(await siteUrlOf({ ...production, ART_DIRECTOR_ADAPTER: 'stand-in' }), publicUrl);
  assert.equal(await siteUrlOf({ ...production, ILLUSTRATION_ADAPTER: 'off', ART_DIRECTOR_ADAPTER: 'stand-in' }), publicUrl);
  // The refusal names each stand-in it found and never the art director
  await assert.rejects(siteUrlOf({ ...production, MAIL_ADAPTER: 'stand-in', ART_DIRECTOR_ADAPTER: 'stand-in' }), { message: /set MAIL_ADAPTER to a live adapter/ });
  await assert.rejects(siteUrlOf({ ...production, ILLUSTRATION_ADAPTER: 'stand-in', ART_DIRECTOR_ADAPTER: 'stand-in' }), { message: /set ILLUSTRATION_ADAPTER to a live adapter/ });
  // The purge adapter is covered by its name like every other *_ADAPTER: a purge that calls nothing would leave a deleted photo in the CDN
  await assert.rejects(siteUrlOf({ ...production, CACHE_PURGE_ADAPTER: 'stand-in' }), { message: /set CACHE_PURGE_ADAPTER to a live adapter/ });
  await assert.rejects(
    siteUrlOf({ ...production, CAPTCHA_ADAPTER: 'stand-in', STORAGE_ADAPTER: 'stand-in', ART_DIRECTOR_ADAPTER: 'stand-in' }),
    ({ message }) => /CAPTCHA_ADAPTER/.test(message) && /STORAGE_ADAPTER/.test(message) && !/ART_DIRECTOR/.test(message),
  );
  // Outside production a stand-in is what dev, e2e and previews run
  assert.equal(await siteUrlOf({ CONTEXT: 'deploy-preview', SITE_URL: publicUrl, MAIL_ADAPTER: 'stand-in', ART_DIRECTOR_ADAPTER: 'stand-in' }), publicUrl);
});

test('a production build refuses AUTH_RATE_LIMIT=off, and every other context keeps it for e2e', async () => {
  const production = { CONTEXT: 'production', SITE_URL: publicUrl, ...live };
  await assert.rejects(siteUrlOf({ ...production, AUTH_RATE_LIMIT: 'off' }), { message: /AUTH_RATE_LIMIT=off/ });
  assert.equal(await siteUrlOf({ ...production, AUTH_RATE_LIMIT: 'on' }), publicUrl);
  for (const context of ['deploy-preview', 'branch-deploy', 'dev', undefined]) assert.equal(await siteUrlOf({ CONTEXT: context, SITE_URL: publicUrl, AUTH_RATE_LIMIT: 'off' }), publicUrl, String(context));
});

test('the build context is inlined for the running function, which does not see CONTEXT', async () => {
  const inlined = (env) => withEnv({ SITE_URL: publicUrl, ...env }, async () => (await load()).default.env.BLOG_DEPLOY_CONTEXT);
  assert.equal(await inlined({ CONTEXT: 'production', ...live }), 'production');
  assert.equal(await inlined({ CONTEXT: 'deploy-preview' }), 'deploy-preview');
  assert.equal(await inlined({}), undefined);
});

test('every response says noindex until BLOG_INDEXING is exactly on; after that the API alone still does', async () => {
  const robotsRules = (env) => withEnv({ SITE_URL: publicUrl, ...env }, async () => (await (await load()).default.headers()).filter(({ headers }) => headers.some(({ key }) => key === 'X-Robots-Tag')));
  for (const value of [undefined, 'off', 'ON', 'true']) {
    assert.deepEqual(await robotsRules({ BLOG_INDEXING: value }), [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }], String(value));
  }
  assert.deepEqual(await robotsRules({ BLOG_INDEXING: 'on' }), [{ source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }]);
});

// The landing owns every path the rewrite does not send here (docs/runbooks/blog-infra.md, "Mounting"): a file in public/ is served at the site
// root, where the landing answers, so it must sit under public/blog-static/ (spike 6, 2026-12-20). The same goes for the root-level metadata
// file conventions, which Next serves at /favicon.ico, /icon.png, /manifest.webmanifest and so on
test('nothing the blog serves sits at the site root: public/ holds only blog-static/, and src/app has no root metadata file', async () => {
  const app = join(import.meta.dirname, '../apps/blog');
  const names = async (folder) => readdir(join(app, folder)).catch((error) => (error.code === 'ENOENT' ? [] : Promise.reject(error)));
  assert.deepEqual((await names('public')).filter((name) => name !== 'blog-static'), [], 'a file in apps/blog/public must live in apps/blog/public/blog-static/');
  const rootMetadata = /^(favicon|icon\d*|apple-icon\d*|manifest|robots|sitemap|opengraph-image|twitter-image)(\.|$)/;
  assert.deepEqual((await names('src/app')).filter((name) => rootMetadata.test(name)), [], 'a metadata file at the root of src/app is served at the site root, where the landing answers');
});
