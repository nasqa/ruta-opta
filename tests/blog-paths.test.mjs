import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');

const { paths } = await import(join(blog, 'src/shared/paths.ts'));
const { handleFromSegment, isHandle, isPostSlug } = await import(join(blog, 'src/shared/slug.ts'));
const { routing } = await import(join(blog, 'src/i18n/routing.ts'));
const { localesFor } = await import(join(blog, 'src/i18n/coverage.ts'));

test('every blog URL is built by paths, with the Spanish external names', () => {
  assert.equal(paths.index('es'), '/es/blog');
  assert.equal(paths.post('es', 'first-steps'), '/es/blog/first-steps');
  assert.equal(paths.topic('es', 'learning-paths'), '/es/blog/tema/learning-paths');
  assert.equal(paths.territory('es', 'choco'), '/es/blog/territorio/choco');
  assert.equal(paths.feed('es'), '/es/blog/feed.xml');
  assert.equal(paths.sitemap('es'), '/es/blog/sitemap.xml');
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
  // A malformed escape throws: the page turns it into a 404
  assert.throws(() => handleFromSegment('%zz'), URIError);
});

test('what is not a slug or a handle never reaches the database', () => {
  assert.ok(isPostSlug('first-steps') && !isPostSlug('tema') && !isPostSlug('__placeholder__') && !isPostSlug('%40ana'));
  assert.ok(isHandle('lena-brook') && !isHandle('ab') && !isHandle('Lena-Brook') && !isHandle('admin'));
});

test('every route registered in routing has a namespace in the Spanish messages', () => {
  for (const href of Object.keys(routing.pathnames)) assert.deepEqual(localesFor(href), ['es'], href);
});

test('the blog sets no locale cookie and negotiates nothing', () => {
  assert.equal(routing.localeCookie, false);
  assert.equal(routing.localeDetection, false);
});
