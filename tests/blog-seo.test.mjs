import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');
const { collectionPage, listingMetadata, postMetadata, postStructuredData, profilePage } = await import(join(blog, 'src/modules/reader/seo.ts'));

const site = 'https://www.example.org';
const absolute = (path) => new URL(path, site).href;
const cover = {
  alt: 'A canoe on the river at dusk',
  width: 1600,
  height: 900,
  sources: [{ type: 'image/webp', srcSet: 'https://media.example.org/media/c/640.webp 640w, https://media.example.org/media/c/1600.webp 1600w' }],
  fallback: { src: 'https://media.example.org/media/c/1600.jpg', srcSet: 'https://media.example.org/media/c/640.jpg 640w, https://media.example.org/media/c/1600.jpg 1600w' },
};
const card = 'https://media.example.org/og/p/0123456789abcdef.jpg';
const post = (overrides = {}) => ({
  id: 'p',
  slug: 'stories-from-the-river',
  title: 'Stories from the river',
  summary: 'What the river carried.',
  format: 'report',
  publishedAt: new Date('2026-11-17T16:00:00Z'),
  updatedAt: new Date('2026-11-20T10:00:00Z'),
  authors: [
    { id: 'a', handle: 'lena-brook', displayName: 'Lena Brook' },
    { id: 'b', handle: 'tomas-vale', displayName: 'Tomás Vale' },
  ],
  terms: [
    { id: 't1', kind: 'topic', name: 'Community stories', slug: 'community-stories', primary: true, live: false },
    { id: 't2', kind: 'territory', name: 'Chocó', slug: 'choco', primary: false, live: false },
  ],
  body: null,
  images: {},
  cover,
  ogImageUrl: card,
  ...overrides,
});
const blogNode = { name: 'Blog de Ruta Opta', url: `${site}/es/blog` };
const markup = (detail) =>
  postStructuredData(detail, {
    locale: 'es',
    absolute,
    authorPath: (handle) => `/es/blog/@${handle}`,
    path: `/es/blog/${detail.slug}`,
    publisher: { name: 'Publisher', url: `${site}/` },
    blog: blogNode,
  });
const metadata = (detail) => postMetadata(detail, { locale: 'es', path: `/es/blog/${detail.slug}`, siteName: 'Blog de Ruta Opta' });

test('a post\'s image in its markup is the cover with its size, not the card with the title drawn on it', () => {
  assert.deepEqual(markup(post()).image, [{ '@type': 'ImageObject', url: cover.fallback.src, width: 1600, height: 900 }]);
});

test('the card stands in for a post without a cover, and a post with neither names no image', () => {
  assert.deepEqual(markup(post({ cover: null })).image, [card]);
  assert.equal(markup(post({ cover: null, ogImageUrl: null })).image, undefined);
  assert.equal(JSON.stringify(markup(post({ cover: null, ogImageUrl: null }))).includes('"image"'), false);
});

test('every author is a Person with the id of their profile page\'s Person, its address, and the blog the post is part of', () => {
  const data = markup(post());
  assert.deepEqual(data.author, [
    { '@type': 'Person', '@id': `${site}/es/blog/@lena-brook#person`, name: 'Lena Brook', url: `${site}/es/blog/@lena-brook` },
    { '@type': 'Person', '@id': `${site}/es/blog/@tomas-vale#person`, name: 'Tomás Vale', url: `${site}/es/blog/@tomas-vale` },
  ]);
  assert.equal(data.url, `${site}/es/blog/stories-from-the-river`);
  assert.deepEqual(data.mainEntityOfPage, { '@type': 'WebPage', '@id': `${site}/es/blog/stories-from-the-river` });
  assert.deepEqual(data.isPartOf, { '@type': 'Blog', '@id': `${site}/es/blog#blog`, name: 'Blog de Ruta Opta', url: `${site}/es/blog` });
  assert.equal(data.datePublished, '2026-11-17T16:00:00.000Z');
  assert.equal(data.dateModified, '2026-11-20T10:00:00.000Z');
  assert.equal(data.inLanguage, 'es');
});

test('the share card is the post\'s preview image; without one the cover stands in, with its own size and alt', () => {
  const withCard = metadata(post());
  assert.deepEqual(withCard.openGraph.images, [{ url: card, width: 1200, height: 630, type: 'image/jpeg', alt: 'Stories from the river' }]);
  assert.equal(withCard.twitter.card, 'summary_large_image');

  const withCover = metadata(post({ ogImageUrl: null }));
  assert.deepEqual(withCover.openGraph.images, [{ url: cover.fallback.src, width: 1600, height: 900, alt: cover.alt }]);
  assert.deepEqual(withCover.twitter.images, withCover.openGraph.images);
  assert.equal(withCover.twitter.card, 'summary_large_image');

  // A cover drawn as decorative (no alt) gets the title as the preview's alt
  assert.equal(metadata(post({ ogImageUrl: null, cover: { ...cover, alt: '' } })).openGraph.images[0].alt, 'Stories from the river');

  const bare = metadata(post({ ogImageUrl: null, cover: null }));
  assert.equal(bare.openGraph.images, undefined);
  assert.equal(bare.twitter.card, 'summary');
});

test('a profile page is about one Person: the name, and the bio only when the author wrote one', () => {
  const url = `${site}/es/blog/@lena-brook`;
  assert.deepEqual(profilePage({ id: 'a', handle: 'lena-brook', displayName: 'Lena Brook', bio: 'Writes about learning paths.' }, { locale: 'es', url }), {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': url,
    url,
    inLanguage: 'es',
    mainEntity: { '@type': 'Person', '@id': `${url}#person`, name: 'Lena Brook', url, description: 'Writes about learning paths.' },
  });
  const quiet = profilePage({ id: 'q', handle: 'quiet-writer', displayName: 'Quiet Writer', bio: '' }, { locale: 'es', url });
  assert.equal('description' in quiet.mainEntity, false);
  // Nothing the page does not show: no image, no handle, no internal id
  assert.deepEqual(Object.keys(quiet.mainEntity).sort(), ['@id', '@type', 'name', 'url']);
});

test('a listing is a CollectionPage of the blog; a territory\'s is about that place', () => {
  const topic = collectionPage({ name: 'Learning paths', description: 'How people find a trade.', url: `${site}/es/blog/tema/learning-paths`, locale: 'es', blog: blogNode });
  assert.deepEqual(topic, {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${site}/es/blog/tema/learning-paths`,
    url: `${site}/es/blog/tema/learning-paths`,
    name: 'Learning paths',
    description: 'How people find a trade.',
    inLanguage: 'es',
    isPartOf: { '@type': 'Blog', '@id': `${site}/es/blog#blog`, name: 'Blog de Ruta Opta', url: `${site}/es/blog` },
  });
  const territory = collectionPage({ name: 'Chocó', description: '', url: `${site}/es/blog/territorio/choco`, locale: 'es', blog: blogNode, place: 'Chocó' });
  assert.deepEqual(territory.about, { '@type': 'AdministrativeArea', name: 'Chocó' });
  assert.equal(JSON.stringify(territory).includes('"description"'), false);
});

test('an English list, whose posts are the Spanish ones, is out of the index, is followed, and says it has no other version and no feed', () => {
  const list = (locale, path) => listingMetadata({ title: 'Blog', description: 'x', path, locale, siteName: 'Blog', indexable: true });
  assert.deepEqual(list('en', '/en/blog').robots, { index: false, follow: true });
  assert.deepEqual(list('en', '/en/blog').alternates, { canonical: '/en/blog' });
  assert.equal(list('es', '/es/blog').robots, undefined);
  assert.deepEqual(list('es', '/es/blog').alternates.languages, { es: '/es/blog' });
});
