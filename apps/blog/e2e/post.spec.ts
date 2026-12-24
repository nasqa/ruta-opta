import type { Locator } from '@playwright/test';
import es from '../messages/es.json';
import { expect, fixtures, mediaBase, onceOnly, test } from './support';

const { posts } = fixtures;

onceOnly();

test('the cover is a plain picture from the processed variants, sized and described', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const picture = page.locator('article picture').first();
  await expect(picture.locator('source[type="image/avif"]')).toHaveAttribute('srcset', new RegExp(`${mediaBase}covers/river-480.avif 480w, ${mediaBase}covers/river-960.avif 960w`));
  await expect(picture.locator('source[type="image/webp"]')).toHaveCount(1);
  const image = picture.locator('img');
  await expect(image).toHaveAttribute('alt', 'A sample canoe on a river at dusk');
  await expect(image).toHaveAttribute('width', '960');
  await expect(image).toHaveAttribute('height', '540');
  await expect(image).toHaveAttribute('fetchpriority', 'high');
  await expect(image).toHaveAttribute('src', `${mediaBase}covers/river-960.jpg`);
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
});

test('the byline lists the authors in order, each linking to their page', async ({ page }) => {
  await page.goto(`/es/blog/${posts.two}`);
  const byline = page.locator('article header').getByRole('link', { name: /Vale|Brook/ });
  await expect(byline).toHaveText(['Tomás Vale', 'Lena Brook']);
  await expect(byline.nth(0)).toHaveAttribute('href', '/es/blog/@tomas-vale');
  await expect(byline.nth(1)).toHaveAttribute('href', '/es/blog/@lena-brook');
  await expect(page.locator('article header').getByText(es.Post.by)).toBeVisible();
});

test('dates are formatted in Spanish, and the format is the overline', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const header = page.locator('article header');
  await expect(header.getByText(`${es.Post.publishedOn} 17 de noviembre de 2026`)).toBeVisible();
  await expect(header.locator('time')).toHaveAttribute('datetime', '2026-11-17T16:00:00.000Z');
  await expect(header.getByText(es.Post.formats.report, { exact: true })).toBeVisible();
});

test('the primary topic chip comes first, then the other topics, then the territories; only a page with 3 posts is a link', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const chips = page.locator('article header ul li');
  // The primary topic (community stories) is first although learning paths sorts before it
  await expect(chips).toHaveText(['Community stories', 'Learning paths', 'Chocó']);
  // Community stories and Chocó each have fewer than 3 posts: no link to a page of one or two
  await expect(chips.nth(0).locator('a')).toHaveCount(0);
  await expect(chips.nth(1).locator('a')).toHaveAttribute('href', '/es/blog/tema/learning-paths');
  await expect(chips.nth(2).locator('a')).toHaveCount(0);
  await expect(page.getByRole('list', { name: es.Term.topicPlural })).toBeVisible();
  await expect(page.getByRole('list', { name: es.Term.territoryPlural })).toBeVisible();
});

test('the visible breadcrumb matches the BreadcrumbList and names a topic only when its page exists', async ({ page }) => {
  await page.goto(`/es/blog/${posts.two}`);
  const trail = page.getByRole('navigation', { name: es.Breadcrumb.label });
  await expect(trail.locator('li')).toHaveText([es.BlogIndex.title, 'Learning paths', 'Building a route together']);
  await expect(trail.locator('[aria-current="page"]')).toHaveText('Building a route together');
  const markup = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((json) => JSON.parse(json) as { '@type': string; itemListElement?: { name: string; position: number; item?: string }[] });
  const list = markup.find((entry) => entry['@type'] === 'BreadcrumbList');
  expect(list?.itemListElement?.map(({ name }) => name)).toEqual([es.BlogIndex.title, 'Learning paths', 'Building a route together']);
  expect(list?.itemListElement?.map(({ item }) => item)).toEqual([expect.stringMatching(/\/es\/blog$/), expect.stringMatching(/\/es\/blog\/tema\/learning-paths$/), undefined]);

  await page.goto(`/es/blog/${posts.cover}`);
  await expect(trail.locator('li')).toHaveText([es.BlogIndex.title, 'Stories from the river']);
});

test('a body with every node and mark renders as semantic HTML with safe links and a sized image', async ({ page }) => {
  await page.goto(`/es/blog/${posts.rich}`);
  // The body is the heading's parent
  const body = page.getByRole('heading', { level: 2, name: 'The stalls' }).locator('..');
  await expect(body.getByRole('heading', { level: 2, name: 'The stalls' })).toBeVisible();
  await expect(body.getByRole('heading', { level: 3, name: 'What to bring' })).toBeVisible();
  await expect(body.getByRole('link', { name: 'the sample guide' })).toHaveAttribute('href', 'https://example.org/guide');
  await expect(body.getByRole('link', { name: 'hello@example.org' })).toHaveAttribute('href', 'mailto:hello@example.org');
  await expect(body.getByRole('link', { name: '+57 300 000 0000' })).toHaveAttribute('href', 'tel:+573000000000');
  // Every link leaves with rel noopener and none opens a new window by itself
  for (const link of await body.getByRole('link').all()) {
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).not.toHaveAttribute('target', /.+/);
  }
  await expect(body.locator('ol > li')).toHaveCount(2);
  await expect(body.locator('ul > li strong em, ul > li em strong')).toHaveText('Patience');
  await expect(body.locator('hr')).toHaveCount(1);
  await expect(body.locator('br')).toHaveCount(1);
  const image = body.getByRole('img', { name: 'A sample market stall with fruit' });
  await expect(image).toHaveAttribute('src', `${mediaBase}body/market-800x450.jpg`);
  await expect(image).toHaveAttribute('width', '800');
  await expect(image).toHaveAttribute('height', '450');
  await expect(image).toHaveAttribute('loading', 'lazy');
});

test('the title, the cover, the text and its photos share one axis, in the middle of the page, and the text keeps a readable measure', async ({ page }) => {
  const middleOf = async (target: Locator) => {
    const box = await target.boundingBox();
    if (!box) throw new Error('not drawn');
    return { middle: box.x + box.width / 2, width: box.width };
  };
  const screen = page.viewportSize()?.width ?? 0;
  await page.goto(`/es/blog/${posts.cover}`);
  const title = await middleOf(page.getByRole('heading', { level: 1 }));
  const cover = await middleOf(page.locator('main article > [data-measure="wide"] picture img').first());
  const text = await middleOf(page.locator('main article p').filter({ hasText: 'Evenings on the riverbank' }));
  for (const { middle } of [title, cover, text]) expect(Math.abs(middle - screen / 2)).toBeLessThanOrEqual(8);
  expect(text.width).toBeLessThanOrEqual(648);
  expect(cover.width).toBeGreaterThanOrEqual(text.width);

  await page.goto(`/es/blog/${posts.rich}`);
  const photo = await middleOf(page.getByRole('img', { name: 'A sample market stall with fruit' }));
  expect(Math.abs(photo.middle - screen / 2)).toBeLessThanOrEqual(8);
});

test('a stored body that fails the closed schema is not shown: no repaired content, no javascript: link, no iframe', async ({ page }) => {
  await page.goto(`/es/blog/${posts.broken}`);
  await expect(page.getByText(es.Post.bodyRefused)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'A body the reader refuses' })).toBeVisible();
  await expect(page.locator('a[href^="javascript:"], iframe')).toHaveCount(0);
  await expect(page.getByText('click me')).toHaveCount(0);
});

test('the share links: WhatsApp is a plain link with the post address, and the system sheet is offered only where the browser has one', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }));
  await page.goto(`/es/blog/${posts.cover}`);
  const share = page.getByRole('region', { name: es.Share.heading });
  const whatsapp = share.getByRole('link', { name: es.Share.whatsapp });
  const href = (await whatsapp.getAttribute('href')) ?? '';
  expect(href.startsWith('https://wa.me/?text=')).toBe(true);
  expect(decodeURIComponent(href)).toContain(`Stories from the river http://localhost:${new URL(page.url()).port}/es/blog/${posts.cover}`);
  await expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(share.getByRole('button', { name: es.Share.more })).toBeHidden();
});

test('the system share sheet opens with the title and the address when the browser has one', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => void ((window as unknown as { shared: ShareData }).shared = data), configurable: true });
  });
  await page.goto(`/es/blog/${posts.cover}`);
  const button = page.getByRole('button', { name: es.Share.more });
  await expect(button).toBeVisible();
  await button.click();
  expect(await page.evaluate(() => (window as unknown as { shared: ShareData }).shared)).toEqual({ title: 'Stories from the river', url: `${new URL(page.url()).origin}/es/blog/${posts.cover}` });
});

type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };

// The cover and a body image carry their width and height, and the column does not take its width from an image, so the text around them does not
// move when they arrive (CLS under 0.1 is the budget's bar), nor when one is missing (a deleted media object): the box stays
for (const slug of [posts.cover, posts.rich]) {
  for (const media of ['loads', 'is missing'] as const) {
    test(`the pictures of ${slug} shift nothing when the media ${media}`, async ({ page }) => {
      if (media === 'is missing') await page.route(`${mediaBase}**`, (route) => route.abort());
      await page.addInitScript(() => {
        const shifts: number[] = [];
        Object.assign(window, { shifts });
        new PerformanceObserver((list) => list.getEntries().forEach((entry) => !(entry as LayoutShift).hadRecentInput && shifts.push((entry as LayoutShift).value))).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(`/es/blog/${slug}`);
      for (const image of await page.locator('article img').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete)).toBe(true);
      }
      await page.waitForLoadState('networkidle');
      const total = await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts.reduce((sum, value) => sum + value, 0));
      expect(total).toBeLessThan(0.1);
    });
  }
}
