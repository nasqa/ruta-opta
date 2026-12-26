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
  { from: '/en/blog', target: '/en/blog' },
  { from: '/en/blog/*', target: '/en/blog/:splat' },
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

// The landing's own address would make a loop. TOML has other spellings of a string, and one this file does not unquote would hide its host
test('the blog origin is the blog\'s own Netlify site', () => {
  assert.equal(blogOrigin, 'https://rutaopta-blog.netlify.app');
  for (const { from, writtenTo } of blogRewrites) assert.match(writtenTo ?? '', /^"[^"]*"$/, from);
});

// Staging answers through the same four paths, on another host, and only in a branch deploy: production keeps its own command
test('the staging redirects are the blog rewrites with the staging host, and only a branch deploy writes them', async () => {
  const { rules, stagingBlog } = await import(join(landing, 'scripts/staging-redirects.mjs'));
  assert.notEqual(stagingBlog, blogOrigin);
  assert.deepEqual(rules, blogPaths.map(({ from, target }) => `${from} ${stagingBlog}${target} 200!`));
  const commands = [...toml.matchAll(/^\[(build|context\.[\w-]+)\]\n(?:\s*#.*\n)*\s*command = "(.+)"$/gm)].map(([, table, command]) => [table, command.includes('staging-redirects')]);
  assert.deepEqual(commands, [
    ['build', false],
    ['context.branch-deploy', true],
  ]);
});

// The real photos show people and stay on www (docs/media.md): staging builds with the drawn stand-ins, production never does
test('only the staging build uses the stand-ins for the photos', () => {
  const [production, staging] = ['build', 'context\\.branch-deploy'].map((table) => toml.match(new RegExp(`^\\[${table}\\]\\n(?:\\s*#.*\\n)*\\s*command = "(.+)"$`, 'm'))?.[1]);
  assert.match(staging, /npm run media:placeholders && NEXT_PUBLIC_MEDIA_BASE_URL=\/media-dev npm run build -w apps\/landing$/);
  assert.doesNotMatch(production, /media/);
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

// One hop to the Spanish blog, and no rule above it that could answer first: the default-hostname redirect is scoped to its host and the
// rewrites match none of these paths
test('the addresses with no language go to /es/blog with a 301, and the proxy does not answer them first', () => {
  const guessed = [
    { from: '/blog', to: '/es/blog' },
    { from: '/blog/*', to: '/es/blog/:splat' },
  ];
  const first = froms.indexOf('/blog');
  assert.deepEqual(
    redirects.slice(first, first + guessed.length).map(({ from, to, status, force }) => ({ from, to, status, force })),
    guessed.map((rule) => ({ ...rule, status: '301', force: 'true' })),
  );
  const pathRules = froms.slice(0, first).filter((from) => from.startsWith('/'));
  assert.deepEqual(pathRules, blogPaths.map(({ from }) => from));
  const covers = (rule, path) => (rule.endsWith('/*') ? path === rule.slice(0, -2) || path.startsWith(rule.slice(0, -1)) : path === rule);
  const matcher = new RegExp(`^${config.matcher}$`);
  for (const path of ['/blog', '/blog/', '/blog/a-post', '/blog/@handle', '/blog/tema/a-topic']) {
    assert.deepEqual(pathRules.filter((rule) => covers(rule, path)), [], path);
    assert.doesNotMatch(path, matcher, path);
  }
});

// Netlify runs the proxy before the rewrites: a path it matched would get a locale (and NEXT_LOCALE) and never reach the blog
test('the proxy leaves the blog zone to the rewrites', () => {
  const matcher = new RegExp(`^${config.matcher}$`);
  const blogZone = ['/es/blog', '/es/blog/', '/es/blog/a-post', '/es/blog/@handle', '/en/blog', '/en/blog/', '/en/blog/topic/a-topic', '/en/blog/desk', '/blog-static/_next/image', '/blog-static/_next/static/chunks/a.js'];
  for (const path of [...blogZone, '/blog-static/x', '/api/auth/get-session']) assert.doesNotMatch(path, matcher, path);
  // A page that only starts with the same letters is still the landing's
  for (const path of ['/es/blogger', '/en/blogger', '/blogger', '/fr/blog', '/blog-statics', '/es/privacidad', '/en/privacy']) assert.match(path, matcher, path);
});

// The landing links to the blog in the page's language by a path the rewrites serve, and does not route it: a next-intl Link or a pathname here would
// answer 404 inside the landing, where neither address is a page
test('the landing links the blog of each language by its rewritten path and keeps it out of its own routes', () => {
  assert.deepEqual(routing.locales.map(blogHref), ['/es/blog', '/en/blog']);
  for (const href of routing.locales.map(blogHref)) assert.ok(blogPaths.some(({ from }) => from === href), href);
  const routed = Object.values(routing.pathnames).flatMap((pathname) => (typeof pathname === 'string' ? [pathname] : Object.values(pathname)));
  assert.deepEqual(
    routed.filter((pathname) => pathname.includes('blog')),
    [],
  );
});
