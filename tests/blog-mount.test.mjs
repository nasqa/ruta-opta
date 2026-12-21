import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const landing = join(import.meta.dirname, '../apps/landing');
const { config } = await import(join(landing, 'src/proxy.ts'));
const { blogHref } = await import(join(landing, 'src/modules/site-shell/blog.ts'));
const { routing } = await import(join(landing, 'src/i18n/routing.ts'));

// Read line by line, so a commented-out key never counts; each table ends where the next one starts
const toml = await readFile(join(landing, 'netlify.toml'), 'utf8');
const redirects = toml
  .split(/^\[\[redirects\]\]/m)
  .slice(1)
  .map((table) => table.split(/^\[/m)[0])
  .map((table) => {
    const value = (key) => new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`, 'm').exec(table)?.[1];
    const text = (key) => value(key)?.replace(/^"(.*)"$/, '$1');
    return { from: text('from'), to: text('to'), writtenTo: value('to'), status: value('status'), force: value('force'), headers: value('headers') };
  });
const froms = redirects.map(({ from }) => from);

// The blog's own site (docs/decisions/0007-blog-app.md): the pages, the assets under its assetPrefix and images.path, and Better Auth
const blogPaths = [
  { from: '/es/blog', target: '/es/blog' },
  { from: '/es/blog/*', target: '/es/blog/:splat' },
  { from: '/blog-static/*', target: '/blog-static/:splat' },
  { from: '/api/auth/*', target: '/api/auth/:splat' },
];
const blogRewrites = redirects.filter(({ from }) => blogPaths.some((path) => path.from === from));
const blogOrigin = URL.parse(blogRewrites.find(({ from }) => from === '/es/blog')?.to ?? '')?.origin;

// A half-replaced placeholder would send some of the blog to a dead host and the rest to the real one
test('the blog paths, and only they, are rewritten to one origin, each to its own path', () => {
  assert.ok(blogOrigin, 'the rewrite from /es/blog has no valid target');
  const toBlog = redirects.filter(({ to }) => URL.parse(to)?.origin === blogOrigin);
  assert.deepEqual(
    toBlog.map(({ from, to }) => [from, to]),
    blogPaths.map(({ from, target }) => [from, `${blogOrigin}${target}`]),
  );
});

// Until the blog's site exists the origin is a name that never resolves (.invalid), so nobody else can claim it. The landing's own address would
// make a loop. TOML has other spellings of a string, and one this file does not unquote would hide its host
test('the blog origin is the placeholder or a netlify.app site, never the landing', () => {
  assert.match(blogOrigin, /^https:\/\/(blog-site-placeholder\.invalid|[a-z0-9-]+\.netlify\.app)$/);
  assert.notEqual(new URL(blogOrigin).host, 'rutaopta.netlify.app');
  for (const { from, writtenTo } of blogRewrites) assert.match(writtenTo ?? '', /^"[^"]*"$/, from);
});

// The session cookie lives on www.rutaopta.org, so the headers map the analytics rewrites use to blank it must never be copied here
test('every blog rewrite is a forced 200 that passes the browser\'s headers on', () => {
  for (const { from, status, force, headers } of blogRewrites) assert.deepEqual({ status, force, headers }, { status: '200', force: 'true', headers: undefined }, from);
});

// Netlify takes the first matching rule from the top. The default-hostname redirect stays above so that host never serves the blog (it trusts
// only www), and every other rule above is scoped to a host, so none can shadow a blog path
test('the blog rewrites sit together above every path rule', () => {
  const first = froms.indexOf('/es/blog');
  assert.deepEqual(froms.slice(first, first + blogPaths.length), blogPaths.map(({ from }) => from));
  assert.ok(froms.slice(0, first).includes('https://rutaopta.netlify.app/*'), 'the default-hostname redirect is not above the blog rewrites');
  for (const from of froms.slice(0, first)) assert.match(from, /^https:\/\//, `${from} is above the blog rewrites and could shadow them`);
});

// Netlify runs the proxy before the rewrites: a path it matched would get a locale (and NEXT_LOCALE) and never reach the blog
test('the proxy leaves the blog zone to the rewrites', () => {
  const matcher = new RegExp(`^${config.matcher}$`);
  const blogZone = ['/es/blog', '/es/blog/', '/es/blog/a-post', '/es/blog/@handle', '/blog-static/_next/image', '/blog-static/_next/static/chunks/a.js'];
  for (const path of [...blogZone, '/blog-static/x', '/api/auth/get-session']) assert.doesNotMatch(path, matcher, path);
  // A page that only starts with the same letters is still the landing's
  for (const path of ['/es/blogger', '/en/blog', '/blog', '/blog-statics', '/es/privacidad']) assert.match(path, matcher, path);
});

// The landing links to the blog by the path the first rewrite serves, and does not route it: a next-intl Link or a pathname here would
// answer 404 inside the landing, where /es/blog is no page
test('the landing links the blog by the rewritten path and keeps it out of its own routes', () => {
  assert.equal(blogHref, blogPaths[0].from);
  assert.ok(froms.includes(blogHref));
  const routed = Object.values(routing.pathnames).flatMap((pathname) => (typeof pathname === 'string' ? [pathname] : Object.values(pathname)));
  assert.deepEqual(
    routed.filter((pathname) => pathname.includes('blog')),
    [],
  );
});
