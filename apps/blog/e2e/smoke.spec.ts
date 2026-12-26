import type { Page } from '@playwright/test';
import { expect, test } from './support';

const watchProblems = (page: Page) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || /hydrat/i.test(message.text())) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
};

// The landing rewrites /es/blog/*, /blog-static/* and /api/auth/* to this app and keeps its own /_next/ and /api: a script, style, font or
// image that asks for /_next/ would be answered by the landing (docs/runbooks/blog-infra.md, "Mounting under the landing")
const requestedPaths = (page: Page) => {
  const paths: string[] = [];
  page.on('request', (request) => paths.push(new URL(request.url()).pathname));
  return paths;
};

const pages = [
  { name: 'the index', path: '/es/blog' },
  { name: 'a post', path: '/es/blog/first-steps-on-a-learning-path' },
  { name: 'an author', path: '/es/blog/@lena-brook' },
  { name: 'the English index', path: '/en/blog' },
  { name: 'an English topic', path: '/en/blog/topic/learning-paths' },
];

for (const { name, path } of pages) {
  test(`${name} renders in its language and loads every asset from the blog's own prefix`, async ({ page }) => {
    const problems = watchProblems(page);
    const paths = requestedPaths(page);
    const response = await page.goto(path, { waitUntil: 'networkidle' });

    expect(response?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', path.split('/')[1] ?? '');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const assets = paths.filter((requested) => /\.(js|css|woff2?)$/.test(requested));
    expect(assets.length).toBeGreaterThan(0);
    expect(assets.filter((requested) => !requested.startsWith('/blog-static/')), `assets outside /blog-static: ${assets.join(' ')}`).toEqual([]);
    expect(paths.filter((requested) => requested.startsWith('/_next/')), 'a request for /_next/ would reach the landing').toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('an unknown slug is a real 404', async ({ page }) => {
  const response = await page.goto('/es/blog/made-up-slug');
  expect(response?.status()).toBe(404);
});

test('every page says noindex until launch', async ({ request }) => {
  const response = await request.get('/es/blog');
  expect(response.headers()['x-robots-tag']).toContain('noindex');
});

test('the blog sets no cookie on a reader, and neither does changing the language', async ({ page }) => {
  await page.goto('/es/blog');
  await page.getByRole('link', { name: 'EN English' }).click();
  await page.waitForURL('**/en/blog');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  expect(await page.context().cookies()).toEqual([]);
});
