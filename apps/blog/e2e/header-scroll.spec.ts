import type { Locator, Page } from '@playwright/test';
import es from '../messages/es.json';
import { openPost, paragraph } from './desk-support';
import { expect, fixtures, test } from './support';

// How the bars at the top behave while the page scrolls (docs/references/blog-header.md). It says nothing about colour: it runs on the light pair and on
// WebKit with an iPhone's screen. Playwright has no finger there, so a gesture is a run of small steps, one per frame, as the browser reports one
const post = `/es/blog/${fixtures.posts.cover}`;
const height = 56;

const bar = (page: Page) => page.getByRole('banner');
const toggle = (page: Page) => bar(page).getByRole('button', { name: /^Tema:/ });
const place = (page: Page) => bar(page).evaluate((element) => Math.round(element.getBoundingClientRect().top));
const inSight = (page: Page, why?: string) => expect.poll(() => place(page), why).toBe(0);
const away = (page: Page, why?: string) => expect.poll(() => place(page), why).toBe(-height);
const depth = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

// The last link asks who is there once the scripts are on, and by then the bar listens too
const open = async (page: Page, path = post) => {
  const answer = page.waitForResponse('**/api/auth/viewer');
  await page.goto(path);
  await answer;
};
const scroll = (page: Page, by: number, step = 20) =>
  page.evaluate(
    async ([distance, each]) => {
      for (let done = 0; done < Math.abs(distance); done += each) {
        window.scrollBy({ top: Math.sign(distance) * each, behavior: 'instant' });
        // The whole frame: the page's own reading of the scroll comes after this callback in it
        await new Promise((next) => requestAnimationFrame(() => setTimeout(next)));
      }
    },
    [by, step] as const,
  );
// Every change of state from now on, so that a flicker that has ended by the time a test looks still counts
const watch = (page: Page) =>
  bar(page).evaluate((element) => {
    const changes: boolean[] = [];
    Object.assign(window, { changes });
    new MutationObserver(() => changes.push(element.hasAttribute('data-away'))).observe(element, { attributeFilter: ['data-away'] });
  });
const changes = (page: Page) => page.evaluate(() => (window as unknown as { changes: boolean[] }).changes);
// Safari reports a page pulled past its ends, which Playwright cannot do: these are its positions, one per frame
const bounce = (page: Page, from: 'top' | 'end') =>
  page.evaluate(async (edge) => {
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const own = Object.getOwnPropertyDescriptor(window, 'scrollY');
    const pulled = [0, 12, 40, 80, 60, 30, 10, 0].map((past) => (edge === 'top' ? -past : end + past));
    for (const position of pulled) {
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => position });
      window.dispatchEvent(new Event('scroll'));
      await new Promise((next) => requestAnimationFrame(() => setTimeout(next)));
    }
    if (own) Object.defineProperty(window, 'scrollY', own);
    else Reflect.deleteProperty(window, 'scrollY');
  }, from);
const tab = async (page: Page, keys: 'Tab' | 'Shift+Tab') => page.keyboard.press(page.context().browser()?.browserType().name() === 'webkit' ? `Alt+${keys}` : keys);

test('it is one slim line, leaves while the page goes down and is back after a few pixels up, however slowly and from any depth', async ({ page }) => {
  await open(page);
  expect((await bar(page).boundingBox())?.height).toBe(height);
  expect(await page.locator('main').evaluate((main) => main.getBoundingClientRect().top)).toBe(height);
  await scroll(page, 400);
  await away(page);
  await scroll(page, -12, 1);
  await inSight(page, 'one pixel at a time');
  await scroll(page, 300);
  await away(page);
  // Over the footer too, which on a phone is taller than the screen
  await scroll(page, 10_000, 200);
  await away(page, 'at the end');
  await scroll(page, -40);
  await inSight(page, 'over the footer');
  await scroll(page, 40);
  await away(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await inSight(page, 'at the top');
});

test('a hand that trembles changes nothing, in sight or away', async ({ page }) => {
  await open(page);
  await scroll(page, 400);
  await away(page);
  await watch(page);
  for (const by of [-5, 5, -6, 3, -4, 7]) await scroll(page, by, 1);
  expect(await changes(page)).toEqual([]);
  await scroll(page, -20);
  await inSight(page);
  for (const by of [5, -5, 6, -3, 4, -7]) await scroll(page, by, 1);
  expect(await changes(page)).toEqual([false]);
});

test('the bounce at both ends and the browser\'s own bars that come and go change nothing', async ({ page }) => {
  const { width, height: tall } = page.viewportSize() ?? { width: 390, height: 660 };
  await open(page);
  await watch(page);
  await bounce(page, 'top');
  expect(await changes(page), 'pulled down at the top').toEqual([]);

  await scroll(page, 400);
  await away(page);
  await page.setViewportSize({ width, height: tall + 80 });
  await page.setViewportSize({ width, height: tall });
  await scroll(page, 10_000, 200);
  await bounce(page, 'end');
  // A taller window at the end of the page: the browser itself takes the page back
  const before = await depth(page);
  await page.setViewportSize({ width, height: tall + 80 });
  await expect.poll(() => depth(page)).toBeLessThan(before);
  await page.waitForTimeout(200);
  expect(await changes(page)).toEqual([true]);

  await page.setViewportSize({ width, height: tall });
  await scroll(page, -60);
  await inSight(page);
  await bounce(page, 'end');
  expect(await changes(page), 'in sight at the end').toEqual([true, false]);
});

test('an anchor is never under it, on the way down and on the way up', async ({ page }) => {
  await open(page);
  const target = (index: number) => page.locator('main article p').nth(index);
  const jump = (index: number) =>
    target(index).evaluate((element, id) => {
      element.id = id;
      window.location.hash = id;
    }, `anchor-${index}`);
  const clear = async (index: number) => expect.poll(() => target(index).evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(height);
  const last = (await page.locator('main article p').count()) - 1;
  await jump(last);
  await clear(last);
  await scroll(page, 200);
  await scroll(page, -30);
  await inSight(page);
  await jump(0);
  await clear(0);
});

test('the Back button finds the page where it was, and the bar does not move until the reader does', async ({ page }) => {
  await open(page);
  await scroll(page, 700);
  const before = await depth(page);
  await page.goto('/es/blog');
  await page.addInitScript(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const header = document.querySelector('header');
      if (header) seen.push(Math.round(header.getBoundingClientRect().top));
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goBack();
  await expect.poll(() => depth(page)).toBe(before);
  await page.waitForTimeout(600);
  expect(new Set(await page.evaluate(() => (window as unknown as { seen?: number[] }).seen ?? [])).size).toBe(1);
  await scroll(page, 60);
  await away(page);
  await scroll(page, -30);
  await inSight(page);
});

test('on a page that does not scroll, or hardly, it never leaves', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 3000 });
  await open(page, '/es/blog/field-note-07');
  await watch(page);
  await bounce(page, 'end');
  const end = await page.evaluate(() => document.documentElement.scrollHeight);
  // Less to scroll than the bar is tall
  await page.setViewportSize({ width: 1280, height: Math.min(end, 3000) - 40 });
  await scroll(page, 40, 5);
  await bounce(page, 'end');
  expect(await changes(page)).toEqual([]);
  await inSight(page);
});

test('the keyboard brings it into sight without moving the page, it stays while the focus is in it, and it leaves with the focus', async ({ page }) => {
  await open(page);
  await scroll(page, 700);
  await away(page);
  const before = await depth(page);
  // The first link of the page, without going to it: the one before it is the bar's last
  await page.locator('main a:visible').first().evaluate((link) => (link as HTMLElement).focus({ preventScroll: true }));
  await tab(page, 'Shift+Tab');
  await expect(bar(page).getByRole('link', { name: es.SiteShell.signIn, exact: true })).toBeFocused();
  await inSight(page);
  await tab(page, 'Shift+Tab');
  await expect(toggle(page)).toBeFocused();
  expect(await depth(page)).toBe(before);
  await scroll(page, 100);
  await page.waitForTimeout(300);
  await inSight(page, 'while the focus is in it');
  await page.locator('main a:visible').last().focus();
  await away(page);
});

test('it stays while its menu is open, and a choice made with a pointer does not hold it over the text afterwards', async ({ page }) => {
  await open(page);
  await scroll(page, 300);
  await scroll(page, -20);
  await inSight(page);
  await toggle(page).click();
  const option = page.getByRole('group', { name: es.SiteShell.theme.title }).getByRole('button', { name: es.SiteShell.theme.dark, exact: true });
  await expect(option).toBeVisible();
  await scroll(page, 200);
  await page.waitForTimeout(300);
  await inSight(page, 'with the menu open');
  await option.click();
  await expect(option).toBeHidden();
  await scroll(page, 100);
  await away(page);
});

for (const chosen of ['with a pointer', 'with the keyboard'] as const) {
  test(`its button has the focus ring after a choice made ${chosen}, and it ${chosen === 'with a pointer' ? 'leaves all the same' : 'stays'}`, async ({ page }) => {
    await open(page);
    await scroll(page, 300);
    await scroll(page, -20);
    await inSight(page);
    const option = page.getByRole('group', { name: es.SiteShell.theme.title }).getByRole('button', { name: es.SiteShell.theme.dark, exact: true });
    const choose = async (button: Locator) => {
      if (chosen === 'with a pointer') return button.click();
      await button.focus();
      await page.keyboard.press('Enter');
    };
    await choose(toggle(page));
    await expect(option).toBeVisible();
    await choose(option);
    await expect(option).toBeHidden();
    // Each engine has its own rule for the focus a closed menu gives back: none in Safari's, without the ring in Chromium, now and then with it in
    // WebKit on Linux. This is that last one, in all of them
    await toggle(page).evaluate((button) => {
      button.blur();
      button.focus({ preventScroll: true, focusVisible: true });
    });
    expect(await toggle(page).evaluate((button) => button.matches(':focus-visible'))).toBe(true);
    await scroll(page, 100);
    if (chosen === 'with a pointer') return away(page);
    await page.waitForTimeout(300);
    await inSight(page);
  });
}

test('a link that takes the focus is never under it, on the way up either', async ({ page }) => {
  await open(page, '/es/blog');
  const links = page.locator('main a');
  const count = await links.count();
  await scroll(page, 10_000, 200);
  for (let index = count - 1; index >= 0; index -= 1) {
    await links.nth(index).focus();
    await expect.poll(() => links.nth(index).evaluate((link) => link.getBoundingClientRect().bottom), `link ${index}`).toBeGreaterThan(height);
  }
});

test('nothing on the page moves with it (layout shift is 0)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium measures it');
  await open(page);
  // A font that comes late may move the text by a hair, which is not the bar's doing (post.spec.ts measures it): the count starts once the page is drawn with
  // its fonts, and from there on every shift counts
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
    const shifts: number[] = [];
    Object.assign(window, { shifts });
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => shifts.push((entry as PerformanceEntry & { value: number }).value))).observe({ type: 'layout-shift' });
  });
  for (const by of [500, -60, 400, -60]) {
    await scroll(page, by);
    await page.waitForTimeout(600);
  }
  expect(await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts.reduce((sum, value) => sum + value, 0))).toBe(0);
});

test('with less motion asked for, it leaves and comes back at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  expect(await bar(page).evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');
  await scroll(page, 300);
  expect(await place(page)).toBe(-height);
  await scroll(page, -20);
  expect(await place(page)).toBe(0);
});

test('without JavaScript it is a header that stays, and an anchor stops under it', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ ...info.project.use, baseURL, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${post}#related-heading`);
  await expect.poll(async () => (await page.getByRole('heading', { level: 1 }).boundingBox())?.y ?? 0).toBeLessThan(0);
  expect((await bar(page).boundingBox())?.y).toBe(0);
  expect((await page.locator('#related-heading').boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(height);
  await context.close();
});

test('the change of page still works from a page whose bar is away', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebKit reports no transition to Playwright');
  await page.addInitScript(() =>
    window.addEventListener('pagereveal', (event) => {
      const { viewTransition } = event as Event & { viewTransition: { finished: Promise<void> } | null };
      Object.assign(window, { transition: viewTransition ? viewTransition.finished.then(() => 'finished') : 'none' });
    }),
  );
  await open(page);
  await scroll(page, 10_000, 200);
  await scroll(page, -100);
  await scroll(page, 60);
  await away(page);
  await page.locator('[data-band] a').first().click();
  await page.waitForURL((url) => url.pathname !== post);
  expect(await page.evaluate(() => (window as unknown as { transition: Promise<string> }).transition)).toBe('finished');
  await inSight(page);
});

test('the bars of the writing screen and of the preview are as slim, and stay', async ({ page, baseURL }, info) => {
  const touch = info.project.name !== 'desktop-light';
  const { id } = await openPost(page, info, baseURL, 'barra', [
    ...Array.from({ length: 30 }, (_, index) => paragraph(`Un párrafo de prueba, el número ${index}.`)),
    { type: 'paragraph', content: [{ type: 'text', text: 'Un enlace', marks: [{ type: 'link', attrs: { href: 'https://example.test/' } }] }] },
    ...Array.from({ length: 30 }, (_, index) => paragraph(`Otro párrafo de prueba, el número ${index}.`)),
  ]);
  const slim = async (where: string) => {
    const header = page.locator('header').first();
    await expect.poll(async () => (await header.boundingBox())?.height, where).toBe(touch ? 56 : 48);
    await scroll(page, 900, 60);
    expect(Math.round((await header.boundingBox())?.y ?? -1), where).toBe(0);
  };
  await slim('writing');
  await expect(page.getByTestId('save-state')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('primary')).toBeInViewport({ ratio: 1 });

  await page.goto(`/es/blog/escritorio/${id}/vista-previa`);
  await expect(page.getByRole('link', { name: es.Editor.preview.back })).toBeVisible();
  await slim('preview');
  // The way back takes the focus and the page stays where it is; a link of the text takes it under the bar, never behind it
  await scroll(page, 10_000, 200);
  const before = await depth(page);
  await page.locator('header a').first().focus();
  expect(await depth(page)).toBe(before);
  const link = page.getByRole('link', { name: 'Un enlace' });
  await link.focus();
  expect((await link.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(touch ? 56 : 48);
});
