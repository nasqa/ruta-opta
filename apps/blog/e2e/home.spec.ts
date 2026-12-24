import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import es from '../messages/es.json';
import { expect, fixtures, origin, test } from './support';

const { posts, authors } = fixtures;
const size = (element: Element) => Number.parseFloat(getComputedStyle(element).fontSize);

test('the newest post leads with the largest text of the page, and the name of the page is a label', async ({ page }, info) => {
  await page.goto('/es/blog');
  const [first, ...rest] = await page.locator('main li > article').all();
  if (!first) throw new Error('no posts');
  const lead = await first.getByRole('heading').evaluate(size);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(es.BlogIndex.title);
  const others = await page.locator('main *').evaluateAll((elements) => elements.filter((element) => element.closest('li') !== document.querySelector('main li')).map((element) => Number.parseFloat(getComputedStyle(element).fontSize)));
  expect(lead).toBeGreaterThan(Math.max(...others));
  expect(await page.getByRole('heading', { level: 1 }).evaluate(size)).toBeLessThan(16);
  // The one screen-dependent size: a phone's title is calmer
  expect(lead).toBe(info.project.name.startsWith('phone') ? 32 : 48);
  await expect(first.getByText(es.Post.read)).toHaveAttribute('aria-hidden', 'true');
  for (const other of rest) await expect(other.getByText(es.Post.read)).toHaveCount(0);
});

test('the grid has no hole, whatever is left over', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('phone'), 'a phone has one column');
  for (const width of [1280, 800]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/es/blog', '/es/blog/pagina/2']) {
      await page.goto(path);
      const boxes = await page.locator('main ul > li').evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map(({ left, right, top }) => ({ left, right, top: Math.round(top) })));
      const list = await page.locator('main ul').first().evaluate((element) => element.getBoundingClientRect().toJSON() as { left: number; right: number });
      for (const top of new Set(boxes.map((box) => box.top))) {
        const line = boxes.filter((box) => box.top === top);
        expect(Math.min(...line.map((box) => box.left)), `${path} at ${width}`).toBeCloseTo(list.left, 0);
        expect(Math.max(...line.map((box) => box.right)), `${path} at ${width}`).toBeCloseTo(list.right, 0);
      }
    }
  }
});

test('the minutes of reading are the same on a card and on the post, short to see and whole to hear', async ({ page }) => {
  await page.goto('/es/blog');
  const card = page.locator('main li > article').filter({ has: page.locator(`a[href="/es/blog/${posts.cover}"]`) });
  await expect(card.getByText('1 min de lectura', { exact: true })).toHaveAttribute('aria-hidden', 'true');
  await expect(card.getByText('1 minuto de lectura', { exact: true })).toHaveCount(1);
  await page.goto(`/es/blog/${posts.cover}`);
  await expect(page.locator('article header').getByText('1 min de lectura', { exact: true })).toBeVisible();
});

test('Back returns to the same place of the list', async ({ page }) => {
  for (const path of ['/es/blog', `/es/blog/@${authors.lena}`]) {
    await page.goto(path);
    const link = page.locator(`main li a[href="/es/blog/${posts.first}"]`);
    await link.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(200);
    await link.click();
    await page.waitForURL(`**/es/blog/${posts.first}`);
    await page.goBack();
    await page.waitForURL(`**${path}`);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
    await expect(link).toBeInViewport();
  }
});

test('a post is fetched when the pointer rests on its card, with nothing of it run and no script added to the page', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-light', 'one browser says it for all');
  const session = await page.context().newCDPSession(page);
  const states: string[] = [];
  session.on('Preload.prefetchStatusUpdated', ({ prefetchUrl, status }) => states.push(`${new URL(prefetchUrl).pathname} ${status}`));
  const prerendered: string[] = [];
  session.on('Preload.prerenderStatusUpdated', ({ key }) => prerendered.push(key.url));
  await session.send('Preload.enable');
  // The header of this page asks who is signed in, once: from there on, a call would be the other page running
  const viewer = page.waitForResponse('**/api/auth/viewer');
  await page.goto('/es/blog');
  await viewer;
  expect(states).toEqual([]);
  const asked: string[] = [];
  page.on('request', (request) => request.url().includes('/api/') && asked.push(request.url()));
  await page.locator(`main li a[href="/es/blog/${posts.cover}"]`).hover();
  await expect.poll(() => states).toContain(`/es/blog/${posts.cover} Ready`);
  // Only that post: not its author, not its neighbours; and no part of it runs before the visit
  expect(new Set(states.map((state) => state.split(' ')[0]))).toEqual(new Set([`/es/blog/${posts.cover}`]));
  expect(prerendered).toEqual([]);
  expect(asked).toEqual([]);
  await page.locator(`main li a[href="/es/blog/${posts.cover}"]`).click();
  await page.waitForURL(`**/es/blog/${posts.cover}`);
  expect(await page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming & { deliveryType: string }).deliveryType)).toBe('navigational-prefetch');
});

// What the browser moves from one page to the next, written down as each page is revealed
const watchTravel = async (page: Page) => {
  await page.addInitScript(() => {
    window.addEventListener('pagereveal', (event) => {
      const transition = (event as Event & { viewTransition: { ready: Promise<void> } | null }).viewTransition;
      const seen = { transition: transition !== null, moved: [] as string[], fits: [] as string[] };
      Object.assign(window, { seen });
      void transition?.ready.then(() => {
        seen.moved = document.getAnimations().map((animation) => (animation.effect as KeyframeEffect).pseudoElement ?? '');
        const name = document.querySelector('[data-cover]')?.getAttribute('data-cover');
        seen.fits = ['old', 'new'].map((side) => getComputedStyle(document.documentElement, `::view-transition-${side}(${name})`).objectFit);
      });
    });
  });

  return () => page.evaluate(() => (window as unknown as { seen: { transition: boolean; moved: string[]; fits: string[] } }).seen);
};
const listedCover = (page: Page) => page.locator('main li').filter({ has: page.locator(`a[href="/es/blog/${posts.cover}"]`) }).locator('[data-cover]').getAttribute('data-cover');

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`with motion "${motion}", the cover ${motion === 'reduce' ? 'does not travel' : 'travels to the post and back, never stretched'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const seen = await watchTravel(page);
    await page.goto('/es/blog');
    const link = page.locator(`main li a[href="/es/blog/${posts.cover}"]`);
    await link.scrollIntoViewIfNeeded();
    const name = await listedCover(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await link.click();
    await page.waitForURL(`**/es/blog/${posts.cover}`);
    if (motion === 'reduce') return expect((await seen()).transition).toBe(false);
    await expect.poll(async () => (await seen()).moved).toContain(`::view-transition-group(${name})`);
    expect((await seen()).fits).toEqual(['cover', 'cover']);
    await page.goBack();
    await page.waitForURL('**/es/blog');
    await expect.poll(async () => (await seen()).transition).toBe(true);
    await expect(link).toBeInViewport();
    expect(errors).toEqual([]);
  });
}

// The app behind a line that stops for a second in the middle of the post: right before `cut` arrives
const slowLine = async (cut: string) => {
  const line = createServer((request, response) => {
    void fetch(`${origin}${request.url}`, { headers: { accept: request.headers.accept ?? '*/*' } }).then(async (answer) => {
      const body = Buffer.from(await answer.arrayBuffer());
      const at = request.url === `/es/blog/${posts.cover}` ? body.indexOf(cut) : -1;
      response.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? '' });
      if (at < 0) return response.end(body);
      response.write(body.subarray(0, at));

      return setTimeout(() => response.end(body.subarray(at)), 1000);
    });
  });
  await new Promise<void>((ready) => line.listen(0, ready));

  return { line, base: `http://localhost:${(line.address() as AddressInfo).port}` };
};

for (const [where, cut] of [['before anything to see', '<header'], ['just before the cover', '<picture']] as const) {
  test(`the cover travels too when the post stops arriving ${where}`, async ({ page }) => {
    const { line, base } = await slowLine(cut);
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const seen = await watchTravel(page);
      await page.goto(`${base}/es/blog`);
      const link = page.locator(`main li a[href="/es/blog/${posts.cover}"]`);
      await link.scrollIntoViewIfNeeded();
      const name = await listedCover(page);
      await link.click();
      await page.waitForURL(`**/es/blog/${posts.cover}`);
      await expect.poll(async () => (await seen()).moved).toContain(`::view-transition-group(${name})`);
      expect((await seen()).moved).toContain(`::view-transition-new(${name})`);
    } finally {
      line.closeAllConnections();
      line.close();
    }
  });
}
