import type { Page } from '@playwright/test';
import es from '../messages/es.json';
import { expect, fixtures, mediaBase, onceOnly, origin, test } from './support';

const { posts, topics, territories, authors } = fixtures;

onceOnly();

const meta = (page: Page, selector: string) => page.locator(`head ${selector}`);
// Every JSON-LD block of the page, parsed, and the one of a type
const structuredData = async (page: Page) => (await page.locator('script[type="application/ld+json"]').allTextContents()).map((json) => JSON.parse(json) as Record<string, unknown>);
const ofType = async (page: Page, type: string) => (await structuredData(page)).filter((entry) => entry['@type'] === type);
const blogNode = { '@type': 'Blog', '@id': `${origin}/es/blog#blog`, name: 'Blog de Ruta Opta', url: `${origin}/es/blog` };

test('a post has a canonical, its single hreflang, the feed link and an article card pointing at the OG image', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const canonical = `${origin}/es/blog/${posts.cover}`;
  await expect(meta(page, 'link[rel="canonical"]')).toHaveAttribute('href', canonical);
  await expect(meta(page, 'link[rel="alternate"][hreflang="es"]')).toHaveAttribute('href', canonical);
  await expect(meta(page, 'link[rel="alternate"][type="application/rss+xml"]')).toHaveAttribute('href', `${origin}/es/blog/feed.xml`);
  await expect(meta(page, 'meta[property="og:type"]')).toHaveAttribute('content', 'article');
  await expect(meta(page, 'meta[property="og:url"]')).toHaveAttribute('content', canonical);
  await expect(meta(page, 'meta[property="og:image"]')).toHaveAttribute('content', `${mediaBase}og/stories-from-the-river.jpg`);
  await expect(meta(page, 'meta[property="article:published_time"]')).toHaveAttribute('content', '2026-11-17T16:00:00.000Z');
  await expect(meta(page, 'meta[property="article:author"]')).toHaveAttribute('content', 'Lena Brook');
  await expect(meta(page, 'meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  await expect(page).toHaveTitle('Stories from the river · Blog de Ruta Opta');
});

test('a post without an OG image says nothing about one and asks for the small card', async ({ page }) => {
  await page.goto(`/es/blog/${posts.two}`);
  await expect(meta(page, 'meta[property="og:image"]')).toHaveCount(0);
  await expect(meta(page, 'meta[name="twitter:card"]')).toHaveAttribute('content', 'summary');
});

test('a post carries BlogPosting JSON-LD with every author, and nothing in it can close the script', async ({ page }) => {
  await page.goto(`/es/blog/${posts.two}`);
  const raw = await page.locator('script[type="application/ld+json"]').allTextContents();
  const posting = raw.map((json) => JSON.parse(json) as Record<string, unknown>).find((entry) => entry['@type'] === 'BlogPosting');
  expect(posting).toMatchObject({
    headline: 'Building a route together',
    datePublished: '2026-11-24T13:15:00.000Z',
    inLanguage: 'es',
    author: [
      { '@type': 'Person', name: 'Tomás Vale', url: `${origin}/es/blog/@tomas-vale` },
      { '@type': 'Person', name: 'Lena Brook', url: `${origin}/es/blog/@lena-brook` },
    ],
    mainEntityOfPage: { '@id': `${origin}/es/blog/${posts.two}` },
    articleSection: 'Learning paths',
    keywords: ['Learning paths', 'Local tourism'],
  });
  expect(raw.every((json) => !json.includes('<'))).toBe(true);
});

test('a post\'s markup shows the cover as its image, with its size, while the share card stays the preview image', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const [posting] = await ofType(page, 'BlogPosting');
  expect(posting).toMatchObject({
    url: `${origin}/es/blog/${posts.cover}`,
    image: [{ '@type': 'ImageObject', url: `${mediaBase}covers/river-960.jpg`, width: 960, height: 540 }],
    author: [{ '@type': 'Person', '@id': `${origin}/es/blog/@${authors.lena}#person`, name: 'Lena Brook', url: `${origin}/es/blog/@${authors.lena}` }],
    isPartOf: blogNode,
  });
  await expect(meta(page, 'meta[property="og:image"]')).toHaveAttribute('content', `${mediaBase}og/stories-from-the-river.jpg`);
  // A post with neither a cover nor a card names no image
  await page.goto(`/es/blog/${posts.two}`);
  expect((await ofType(page, 'BlogPosting'))[0]).not.toHaveProperty('image');
});

test('an author\'s page is a ProfilePage of the Person the posts name as their author, with only what the page shows', async ({ page }) => {
  const url = `${origin}/es/blog/@${authors.lena}`;
  await page.goto(`/es/blog/@${authors.lena}`);
  const profiles = await ofType(page, 'ProfilePage');
  expect(profiles).toEqual([
    {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      '@id': url,
      url,
      inLanguage: 'es',
      mainEntity: { '@type': 'Person', '@id': `${url}#person`, name: 'Lena Brook', url, description: 'Writes about learning paths and the people who walk them. A fictional author for the sample data.' },
    },
  ]);
  // The same Person a post names as its author
  await page.goto(`/es/blog/${posts.cover}`);
  expect((await ofType(page, 'BlogPosting'))[0].author).toEqual([expect.objectContaining({ '@id': `${url}#person` })]);
  // A later page lists the posts; the profile is the author's own address
  await page.goto(`/es/blog/@${authors.lena}/pagina/2`);
  expect(await ofType(page, 'ProfilePage')).toEqual([]);
  expect(await ofType(page, 'BreadcrumbList')).toHaveLength(1);
});

test('the index, a topic and a territory are CollectionPages of the blog; a territory\'s is about the place', async ({ page }) => {
  await page.goto('/es/blog');
  expect(await ofType(page, 'CollectionPage')).toEqual([
    expect.objectContaining({ '@id': `${origin}/es/blog`, url: `${origin}/es/blog`, name: 'Blog de Ruta Opta', inLanguage: 'es', isPartOf: blogNode }),
  ]);
  await page.goto(`/es/blog/tema/${topics.learning}`);
  const [topic] = await ofType(page, 'CollectionPage');
  expect(topic).toMatchObject({ url: `${origin}/es/blog/tema/${topics.learning}`, name: 'Learning paths', description: 'How people find their way from curiosity to a trade.', isPartOf: blogNode });
  expect(topic).not.toHaveProperty('about');
  await page.goto(`/es/blog/territorio/${territories.valle}`);
  const [territory] = await ofType(page, 'CollectionPage');
  // The territory has no description of its own: the markup says what the meta description says
  await expect(meta(page, 'meta[name="description"]')).toHaveAttribute('content', String(territory.description));
  expect(territory).toMatchObject({ url: `${origin}/es/blog/territorio/${territories.valle}`, name: 'Valle del Cauca', about: { '@type': 'AdministrativeArea', name: 'Valle del Cauca' } });
  await page.goto('/es/blog/pagina/2');
  expect((await ofType(page, 'CollectionPage'))[0]).toMatchObject({ url: `${origin}/es/blog/pagina/2`, name: 'Blog, página 2' });
});

// accounts.spec.ts publishes posts with no topic while this runs, so the newest of the blog moves; a topic's own posts do not
test('a post links on to three others: its primary topic\'s newest first, then the blog\'s newest, never itself', async ({ page }) => {
  const related = (slug: string) =>
    page
      .goto(`/es/blog/${slug}`)
      .then(() => page.getByRole('region', { name: es.Post.related }).getByRole('heading', { level: 3 }).getByRole('link'));
  // Its topic holds one other post, which leads; the newest of the blog fill the rest
  const fromCover = await related(posts.cover);
  await expect(fromCover).toHaveCount(3);
  await expect(fromCover.first()).toHaveText('A body the reader refuses');
  await expect(fromCover.first()).toHaveAttribute('href', `/es/blog/${posts.broken}`);
  await expect(page.getByRole('region', { name: es.Post.related }).locator(`a[href="/es/blog/${posts.cover}"]`)).toHaveCount(0);
  // A full topic: three of its own, newest first
  await expect(await related(posts.first)).toHaveText(['Building a route together', 'Field note 10', 'Field note 9']);
});

test('a listing with fewer than 3 posts is noindex and follow; one with 3 or more is indexable', async ({ page }) => {
  const robots = (path: string) => page.goto(path).then(() => meta(page, 'meta[name="robots"]'));
  for (const path of [`/es/blog/tema/${topics.stories}`, `/es/blog/tema/${topics.quiet}`, `/es/blog/territorio/${territories.choco}`]) {
    await expect(await robots(path)).toHaveAttribute('content', 'noindex, follow');
  }
  for (const path of ['/es/blog', `/es/blog/tema/${topics.learning}`, `/es/blog/tema/${topics.tourism}`, `/es/blog/territorio/${territories.valle}`, `/es/blog/@${authors.lena}`]) {
    await expect(await robots(path)).toHaveCount(0);
  }
});

test('every response says noindex until BLOG_INDEXING is on', async ({ request }) => {
  for (const path of ['/es/blog', `/es/blog/${posts.cover}`, '/es/blog/feed.xml', '/es/blog/sitemap.xml', '/es/blog/missing-page']) {
    expect((await request.get(path)).headers()['x-robots-tag'], path).toBe('noindex');
  }
});

test('a later page has its own canonical, and page links are plain links', async ({ page }) => {
  await page.goto('/es/blog/pagina/2');
  await expect(meta(page, 'link[rel="canonical"]')).toHaveAttribute('href', `${origin}/es/blog/pagina/2`);
  await expect(page).toHaveTitle('Blog, página 2 · Blog de Ruta Opta');
  await expect(page.getByRole('link', { name: 'Entradas más recientes' })).toHaveAttribute('href', '/es/blog');
  await page.goto('/es/blog');
  await expect(page.getByRole('link', { name: 'Entradas anteriores' })).toHaveAttribute('href', '/es/blog/pagina/2');
  await expect(meta(page, 'link[rel="canonical"]')).toHaveAttribute('href', `${origin}/es/blog`);
});

test('the index lists 12 posts a page, newest first', async ({ page }) => {
  await page.goto('/es/blog');
  await expect(page.locator('main article')).toHaveCount(12);
  await expect(page.locator('main article').first().getByRole('heading')).toHaveText('A body the reader refuses');
  await page.goto('/es/blog/pagina/2');
  await expect(page.locator('main article')).toHaveCount(fixtures.filler + 6 - 12);
});
