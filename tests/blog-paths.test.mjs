import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');

const { paths } = await import(join(blog, 'src/shared/paths.ts'));
const { handleFromSegment, isHandle, isPostSlug } = await import(join(blog, 'src/shared/slug.ts'));
const proxy = (await import(join(blog, 'src/proxy.ts'))).default;
const { NextRequest } = await import('next/server');
const { parseSegment } = await import(join(blog, 'src/app/[locale]/blog/[slug]/_components/segment.ts'));
const { routing } = await import(join(blog, 'src/i18n/routing.ts'));
const { localesFor } = await import(join(blog, 'src/i18n/coverage.ts'));
const { inLanguage } = await import(join(blog, 'src/i18n/in-language.ts'));
const { localizedRewrites } = await import(join(blog, 'src/i18n/rewrites.ts'));
// The matcher Next applies to rewrites, so the rules are checked as Next reads them
const { match, compile } = createRequire(import.meta.url)('next/dist/compiled/path-to-regexp');

test('every blog URL is built by paths, with the Spanish external names', () => {
  assert.equal(paths.index('es'), '/es/blog');
  assert.equal(paths.post('es', 'first-steps'), '/es/blog/first-steps');
  assert.equal(paths.topic('es', 'learning-paths'), '/es/blog/tema/learning-paths');
  assert.equal(paths.territory('es', 'choco'), '/es/blog/territorio/choco');
  assert.equal(paths.feed('es'), '/es/blog/feed.xml');
  assert.equal(paths.sitemap('es'), '/es/blog/sitemap.xml');
});

test('and with the English ones, which are the folders\' names', () => {
  assert.equal(paths.index('en'), '/en/blog');
  assert.equal(paths.indexPage('en', 2), '/en/blog/page/2');
  assert.equal(paths.topic('en', 'learning-paths', 2), '/en/blog/topic/learning-paths/page/2');
  assert.equal(paths.territory('en', 'choco'), '/en/blog/territory/choco');
  assert.equal(paths.author('en', 'lena-brook'), '/en/blog/@lena-brook');
  assert.equal(paths.signIn('en', '/en/blog/desk'), '/en/blog/sign-in?next=%2Fen%2Fblog%2Fdesk');
  assert.equal(paths.deskPreview('en', samples.id), `/en/blog/desk/${samples.id}/preview`);
});

// Pages of the landing, the other app: literal paths, built here once because this app's routing knows none of them
test('the landing pages the blog links to are literal paths', () => {
  assert.equal(paths.landingHome('es'), '/es');
  assert.equal(paths.privacy('es'), '/es/privacidad');
  assert.equal(paths.landingHome('en'), '/en');
  assert.equal(paths.privacy('en'), '/en/privacy');
});

test('an author is /es/blog/@handle, with the @ unescaped', () => {
  assert.equal(paths.author('es', 'lena-brook'), '/es/blog/@lena-brook');
  assert.equal(paths.authorPage('es', 'lena-brook', 3), '/es/blog/@lena-brook/pagina/3');
});

test('page 1 is the list itself and later pages say /pagina/{n}', () => {
  assert.equal(paths.indexPage('es', 1), '/es/blog');
  assert.equal(paths.indexPage('es', 2), '/es/blog/pagina/2');
  assert.equal(paths.authorPage('es', 'lena-brook', 1), '/es/blog/@lena-brook');
  assert.equal(paths.topic('es', 'learning-paths', 2), '/es/blog/tema/learning-paths/pagina/2');
  assert.equal(paths.territory('es', 'choco', 4), '/es/blog/territorio/choco/pagina/4');
});

test('the segment reaches the page as @handle or %40handle, and both are the author', () => {
  assert.equal(handleFromSegment('@lena-brook'), 'lena-brook');
  assert.equal(handleFromSegment('%40lena-brook'), 'lena-brook');
  assert.equal(handleFromSegment('first-steps'), undefined);
  // An escaped escape is not an @: %2540 decodes once to %40
  assert.equal(handleFromSegment('%2540lena-brook'), undefined);
  // A malformed escape is no handle, and never a URIError for the caller to remember to catch
  for (const malformed of ['%zz', '%', '%4', '%40%zz', '@%e0%a4%a', '%c3%28', '%ZZ']) assert.equal(handleFromSegment(malformed), undefined, malformed);
});

// notFound() throws an error whose digest the router turns into the 404 page
const isNotFound = (error) => error?.digest === 'NEXT_HTTP_ERROR_FALLBACK;404';

test('a segment is a post, an author, or a 404 before the database is read', () => {
  assert.deepEqual(parseSegment('first-steps'), { kind: 'post', slug: 'first-steps' });
  assert.deepEqual(parseSegment('@lena-brook'), { kind: 'author', handle: 'lena-brook' });
  assert.deepEqual(parseSegment('%40lena-brook'), { kind: 'author', handle: 'lena-brook' });
  // Malformed escapes, reserved words, a handle that is not one and an escaped @ are all 404s, none of them a URIError
  for (const bad of ['%zz', '%', '%4', '%40%zz', '%c3%28', '%2540lena-brook', 'tema', '__placeholder__', '@ab', '@', '%40', '@Lena-Brook', 'a%20b']) {
    assert.throws(() => parseSegment(bad), isNotFound, bad);
  }
});

test('the proxy answers a malformed escape in the path with a 404 itself, which Next would answer with a 500', () => {
  const answer = (path) => proxy(new NextRequest(`http://localhost:3200${path}`));
  for (const path of ['/es/blog/%zz', '/es/blog/%40%zz', '/es/blog/%c3%28', '/es/blog/tema/%zz', '/es/%zz', '/%zz']) {
    const response = answer(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('x-middleware-rewrite'), null, path);
  }
  // Well-formed escapes, including an escaped percent, are next-intl's as before
  for (const path of ['/es/blog', '/es/blog/%40lena-brook', '/es/blog/%25zz', '/es/blog/@lena-brook']) assert.notEqual(answer(path).status, 404, path);
});

// A sample of each template, with the parameter values a reader's link would carry: an author's segment is @handle
const samples = { page: '2', slug: 'first-steps', token: 'abc123', id: '0b7e7a52-1d0b-4c39-9a5f-6a2c4ef1d0a1' };
const fill = (template, values = samples) => template.replace(/\[(\w+)\]/g, (_, name) => values[name]);
const externalOf = (internal, locale = 'es') => (typeof routing.pathnames[internal] === 'string' ? routing.pathnames[internal] : routing.pathnames[internal][locale]);
// beforeFiles as Next runs it: every rule in order, each one on the path the previous one left
const rewritten = (pathname) =>
  localizedRewrites.reduce((path, { source, destination }) => {
    const found = match(source)(path);
    return found ? compile(destination)(found.params) : path;
  }, pathname);

// Netlify runs no edge function for a request the landing proxies to this site, so on www the proxy's rewrites never happen and only these do
test('next.config rewrites every Spanish path to its English folder exactly as the proxy does, for every route in routing', async () => {
  const config = (await import(join(blog, 'next.config.ts'))).default;
  assert.deepEqual(await config.rewrites(), { beforeFiles: localizedRewrites, afterFiles: [], fallback: [] });
  const localized = Object.keys(routing.pathnames).filter((internal) => externalOf(internal) !== internal);
  assert.equal(localizedRewrites.length, localized.length);
  for (const locale of routing.locales) {
    for (const internal of Object.keys(routing.pathnames)) {
      for (const values of [samples, { ...samples, slug: '@lena-brook' }]) {
        const external = `/${locale}${fill(externalOf(internal, locale), values)}`;
        const byProxy = new URL(proxy(new NextRequest(`http://localhost:3200${external}`)).headers.get('x-middleware-rewrite') ?? `http://localhost:3200${external}`).pathname;
        assert.equal(byProxy, `/${locale}${fill(internal, values)}`, `${external}: the proxy`);
        assert.equal(rewritten(external), byProxy, `${external}: next.config`);
      }
    }
  }
});

test('an English address is the folder itself: it reaches its page with no rewrite at all, behind the landing too', () => {
  for (const internal of Object.keys(routing.pathnames)) {
    assert.equal(externalOf(internal, 'en'), internal);
    assert.equal(rewritten(`/en${fill(internal)}`), `/en${fill(internal)}`, internal);
  }
});

// The language switch: this same page in the other language, whichever name of the path it is given (the browser has the public one, and a page drawn at
// build time knows only its folder)
test('the address of a page in the other language is that page, from its public address and from its folder', () => {
  for (const internal of Object.keys(routing.pathnames)) {
    const values = internal.startsWith('/blog/[slug]') ? { ...samples, slug: '@lena-brook' } : samples;
    const [es, en] = ['es', 'en'].map((locale) => `/${locale}${fill(externalOf(internal, locale), values)}`);
    assert.equal(inLanguage(es, 'en'), en);
    assert.equal(inLanguage(en, 'es'), es);
    assert.equal(inLanguage(es, 'es'), es);
    assert.equal(inLanguage(`/es${fill(internal, values)}`, 'es'), es, `${internal}: drawn at build time`);
    assert.equal(inLanguage(`/es${fill(internal, values)}`, 'en'), en, `${internal}: drawn at build time`);
  }
  assert.equal(inLanguage('/es/blog/%40lena-brook', 'en'), '/en/blog/@lena-brook');
});

test('a post is only in its own language, so its switch goes to the other blog and not to an address that comes straight back', () => {
  assert.equal(inLanguage('/es/blog/first-steps', 'en'), '/en/blog');
  assert.equal(inLanguage('/es/blog/first-steps', 'es'), '/es/blog/first-steps');
});

test('an address with no page keeps its path and only changes language, with its query, and only a path of the site is touched', () => {
  assert.equal(inLanguage('/es/blog/tema/a/b/c', 'en'), '/en/blog/tema/a/b/c');
  assert.equal(inLanguage('/es/blog/escritorio?pagina=2&mostrar=borradores', 'en'), '/en/blog/desk?pagina=2&mostrar=borradores');
  // Where to go after signing in is an address too
  assert.equal(inLanguage(`/es/blog/entrar?next=${encodeURIComponent('/es/blog/cuenta')}`, 'en'), `/en/blog/sign-in?next=${encodeURIComponent('/en/blog/account')}`);
  // Someone who was about to support a post still comes back to it
  assert.equal(inLanguage(`/es/blog/entrar?next=${encodeURIComponent('/es/blog/first-steps?a=1')}`, 'en'), `/en/blog/sign-in?next=${encodeURIComponent('/es/blog/first-steps?a=1')}`);
  // What the site did not write is not touched
  assert.equal(inLanguage('/es/blog/entrar?next=%zz', 'en'), '/en/blog/sign-in?next=%zz');
});

test('no rewrite source matches an English path, so after the proxy has rewritten on the blog\'s host the rules change nothing', () => {
  for (const internal of Object.keys(routing.pathnames)) assert.equal(rewritten(`/es${fill(internal)}`), `/es${fill(internal)}`, internal);
});

test('the invitation page keeps Referrer-Policy strict-origin on its Spanish path and on the English folder the proxy rewrites it to', async () => {
  const headers = await (await import(join(blog, 'next.config.ts'))).default.headers();
  for (const path of ['/es/blog/invitacion/abc123', '/es/blog/invite/abc123', '/en/blog/invite/abc123']) {
    const policies = headers.filter(({ source }) => match(source)(path)).flatMap(({ headers }) => headers.filter(({ key }) => key === 'Referrer-Policy'));
    assert.deepEqual(policies, [{ key: 'Referrer-Policy', value: 'strict-origin' }], path);
  }
});

test('what is not a slug or a handle never reaches the database', () => {
  assert.ok(isPostSlug('first-steps') && !isPostSlug('tema') && !isPostSlug('__placeholder__') && !isPostSlug('%40ana'));
  // No post may take the name of a page, in either language
  const words = Object.keys(routing.pathnames).flatMap((internal) => routing.locales.flatMap((locale) => externalOf(internal, locale).split('/').slice(2))).filter((segment) => segment && !segment.startsWith('['));
  for (const word of new Set(words)) assert.ok(!isPostSlug(word), word);
  assert.ok(isHandle('lena-brook') && !isHandle('ab') && !isHandle('Lena-Brook') && !isHandle('admin'));
});

test('every route registered in routing has its namespace in both languages', () => {
  for (const href of Object.keys(routing.pathnames)) assert.deepEqual(localesFor(href), ['es', 'en'], href);
});

test('the blog sets no locale cookie and negotiates nothing', () => {
  assert.equal(routing.localeCookie, false);
  assert.equal(routing.localeDetection, false);
});
