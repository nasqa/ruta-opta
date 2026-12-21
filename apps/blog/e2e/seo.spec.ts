import type { Page } from '@playwright/test';
import { expect, fixtures, mediaBase, onceOnly, origin, test } from './support';

const { posts, topics, territories, authors } = fixtures;

onceOnly();

const meta = (page: Page, selector: string) => page.locator(`head ${selector}`);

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
