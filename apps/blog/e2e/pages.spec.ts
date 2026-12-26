import { catalogs } from './every-page';
import { expect, fixtures, test, wcagViolations } from './support';

const { posts, authors, topics, territories } = fixtures;

// Every reader route, with a post or a listing that exercises it. Each runs on four projects (phone and desktop, light and dark)
const routes = [
  { name: 'the index', path: '/es/blog' },
  { name: 'the index, page 2', path: '/es/blog/pagina/2' },
  { name: 'a post with a cover', path: `/es/blog/${posts.cover}` },
  { name: 'a post with every node and mark', path: `/es/blog/${posts.rich}` },
  { name: 'a post with two authors', path: `/es/blog/${posts.two}` },
  { name: 'a post whose body is refused', path: `/es/blog/${posts.broken}` },
  { name: 'an author', path: `/es/blog/@${authors.lena}` },
  { name: 'an author, page 2', path: `/es/blog/@${authors.lena}/pagina/2` },
  { name: 'a topic', path: `/es/blog/tema/${topics.learning}` },
  { name: 'a topic, page 2', path: `/es/blog/tema/${topics.learning}/pagina/2` },
  { name: 'a topic with fewer than 3 posts', path: `/es/blog/tema/${topics.stories}` },
  { name: 'a topic with no posts', path: `/es/blog/tema/${topics.quiet}` },
  { name: 'a territory', path: `/es/blog/territorio/${territories.quindio}` },
  { name: 'a territory, page 2', path: `/es/blog/territorio/${territories.quindio}/pagina/2` },
  { name: 'a territory with fewer than 3 posts', path: `/es/blog/territorio/${territories.choco}` },
  { name: 'the English index', path: '/en/blog' },
  { name: 'the English index, page 2', path: '/en/blog/page/2' },
  { name: 'an author, in English', path: `/en/blog/@${authors.lena}` },
  { name: 'a topic, in English', path: `/en/blog/topic/${topics.learning}` },
  { name: 'a topic with no posts, in English', path: `/en/blog/topic/${topics.quiet}` },
  { name: 'a territory, in English', path: `/en/blog/territory/${territories.quindio}` },
];

for (const { name, path } of routes) {
  test(`${name} (${path}) answers 200, follows the colour scheme and has no WCAG 2.2 AA violations`, async ({ page }, testInfo) => {
    const response = await page.goto(path);
    // Without this, axe would happily audit a 404 page
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    // The inline script set the attribute Trama's tokens switch on, from the project's prefers-color-scheme
    await expect(page.locator('html')).toHaveAttribute('data-theme', testInfo.project.name.endsWith('dark') ? 'dark' : 'light');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(await wcagViolations(page)).toEqual([]);
  });
}

for (const locale of ['es', 'en'] as const) test(`a made-up address answers 404 (${locale}), and its page is light or dark as the others and has no WCAG 2.2 AA violations`, async ({ page }, info) => {
  const response = await page.goto(`/${locale}/blog/a-post-nobody-wrote`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(catalogs[locale].NotFound.title);
  await expect(page.locator('html')).toHaveAttribute('data-theme', info.project.name.endsWith('dark') ? 'dark' : 'light');
  expect(await wcagViolations(page)).toEqual([]);
});
