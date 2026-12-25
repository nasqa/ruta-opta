import type { Page } from '@playwright/test';
import es from '../messages/es.json';
import { expect, fixtures, test, wcagViolations } from './support';

const { theme } = es.SiteShell;
const key = 'ruta-opta.theme';
const schemes = ['light', 'dark'] as const;
const post = `/es/blog/${fixtures.posts.cover}`;

const toggle = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Tema:/ });
const option = (page: Page, name: string) => page.getByRole('group', { name: theme.title }).getByRole('button', { name, exact: true });
const pick = async (page: Page, name: string) => {
  await toggle(page).click();
  await option(page, name).click();
};
const kept = (page: Page) => page.evaluate(() => Object.entries(localStorage));
const attributes = (page: Page) => page.evaluate(() => ({ trama: document.documentElement.dataset.theme, mantine: document.documentElement.dataset.mantineColorScheme }));
// As a pixel: the stylesheet speaks lab() and the meta hexadecimal
const pixel = (page: Page, colour?: string) =>
  page.evaluate((asked) => {
    const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = asked ?? getComputedStyle(document.body).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data].join();
  }, colour);
// What the browser takes for its own bar: the first of these metas whose media applies
const chrome = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find(({ media }) => !media || matchMedia(media).matches)?.content);

for (const system of schemes) {
  for (const choice of [undefined, ...schemes]) {
    test(`with the system in ${system} and ${choice ?? 'nothing'} chosen, the first paint is already ${choice ?? system}`, async ({ page }) => {
      const scheme = choice ?? system;
      await page.emulateMedia({ colorScheme: system });
      await page.addInitScript(
        ([name, value]) => {
          if (value) localStorage.setItem(name, value);
          // Every scheme the page has had, from the moment it has a body to paint
          const seen: (string | undefined)[] = [];
          Object.assign(window, { seen });
          const look = () => document.body && seen.push(document.documentElement.dataset.theme);
          new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-theme'] });
        },
        [key, choice] as const,
      );
      const errors: string[] = [];
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      await page.goto('/es/blog');
      await expect(toggle(page)).toHaveAccessibleName(theme.state.replace('{choice}', theme[choice ?? 'auto']));
      expect(new Set(await page.evaluate(() => (window as unknown as { seen: string[] }).seen))).toEqual(new Set([scheme]));
      await expect.poll(() => attributes(page)).toEqual({ trama: scheme, mantine: scheme });
      // The parts a stylesheet of ours does not draw: form controls and scrollbars, the browser's bar, and the logo's file
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(scheme);
      const bar = await chrome(page);
      expect(bar).toMatch(/^#/);
      expect(await pixel(page, bar)).toBe(await pixel(page));
      await expect(page.getByRole('link', { name: es.SiteShell.home, exact: true }).locator('span')).toHaveCSS('background-image', scheme === 'dark' ? /opta-horizontal-light/ : /opta-horizontal-mono/);
      expect(errors).toEqual([]);
    });
  }
}

test('a choice against the system holds on the next pages, and Automático follows the system again and leaves nothing behind', async ({ page }, info) => {
  const system = info.project.name.endsWith('dark') ? 'dark' : 'light';
  const other = system === 'dark' ? 'light' : 'dark';
  await page.goto('/es/blog');
  const before = await pixel(page);
  expect(await kept(page)).toEqual([]);

  await pick(page, theme[other]);
  await expect(page.getByRole('group', { name: theme.title })).toBeHidden();
  await expect.poll(() => attributes(page)).toEqual({ trama: other, mantine: other });
  expect(await pixel(page)).not.toBe(before);
  expect(await kept(page)).toEqual([[key, other]]);
  // The system has no say while there is a choice
  await page.emulateMedia({ colorScheme: other });
  await page.emulateMedia({ colorScheme: system });
  expect(await attributes(page)).toEqual({ trama: other, mantine: other });

  const sent: string[] = [];
  page.on('request', (request) => sent.push(JSON.stringify(request.headers()) + (request.postData() ?? '')));
  await page.locator(`main li a[href="${post}"]`).click();
  await page.waitForURL(`**${post}`);
  await expect.poll(() => attributes(page)).toEqual({ trama: other, mantine: other });
  expect(await page.context().cookies()).toEqual([]);
  expect(sent.filter((request) => request.includes(key))).toEqual([]);

  await toggle(page).click();
  await expect(option(page, theme[other])).toHaveAttribute('aria-pressed', 'true');
  await option(page, theme.auto).click();
  await expect.poll(() => attributes(page)).toEqual({ trama: system, mantine: system });
  expect(await kept(page)).toEqual([]);
  expect(await page.locator('meta[name="theme-color"]').count()).toBe(2);
  await page.emulateMedia({ colorScheme: other });
  await expect.poll(() => attributes(page)).toEqual({ trama: other, mantine: other });
});

test('the switch works with the keyboard alone and gives the focus back', async ({ page }) => {
  await page.goto('/es/blog');
  await toggle(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(option(page, theme.auto)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(option(page, theme.auto)).toBeHidden();
  await expect(toggle(page)).toBeFocused();
  await page.keyboard.press('Enter');
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('Tab');
  await expect(option(page, theme.dark)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(toggle(page)).toHaveAccessibleName('Tema: Oscuro');
  await expect(toggle(page)).toBeFocused();
});

test('the other open tabs follow', async ({ context }) => {
  const [one, two] = [await context.newPage(), await context.newPage()];
  await one.goto('/es/blog');
  await two.goto(post);
  for (const name of schemes) {
    await pick(one, theme[name]);
    await expect.poll(() => attributes(two)).toEqual({ trama: name, mantine: name });
    await expect(toggle(two)).toHaveAccessibleName(theme.state.replace('{choice}', theme[name]));
  }
  await pick(two, theme.auto);
  await expect(toggle(one)).toHaveAccessibleName('Tema: Automático');
});

test('a browser that refuses storage keeps the choice for the page and shows no error', async ({ page }, info) => {
  const other = info.project.name.endsWith('dark') ? 'light' : 'dark';
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('denied', 'SecurityError'); } }));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/es/blog');
  await pick(page, theme[other]);
  await expect.poll(() => attributes(page)).toEqual({ trama: other, mantine: other });
  await expect(toggle(page)).toHaveAccessibleName(theme.state.replace('{choice}', theme[other]));
  expect(errors).toEqual([]);
});

test('a value nobody chose counts as none', async ({ page }, info) => {
  await page.addInitScript((name) => localStorage.setItem(name, '<b>x</b>'), key);
  await page.goto('/es/blog');
  await expect(toggle(page)).toHaveAccessibleName('Tema: Automático');
  expect((await attributes(page)).trama).toBe(info.project.name.endsWith('dark') ? 'dark' : 'light');
});

test('without JavaScript there is no switch, and the page is the light one', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ ...info.project.use, baseURL, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/es/blog');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('header button').first()).toBeHidden();
  await context.close();
});

test('the switch is 44 px or more, stays on the line at 320 px, opens inside the page and has no WCAG 2.2 AA violations in either scheme', async ({ page }, info) => {
  await page.goto('/es/blog');
  for (const width of [page.viewportSize()?.width ?? 0, 320]) {
    await page.setViewportSize({ width, height: 700 });
    for (const name of schemes) {
      await pick(page, theme[name]);
      const closed = await toggle(page).boundingBox();
      expect(Math.min(closed?.width ?? 0, closed?.height ?? 0)).toBeGreaterThanOrEqual(44);
      await toggle(page).click();
      const menu = await page.getByRole('group', { name: theme.title }).boundingBox();
      expect(menu?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((menu?.x ?? 0) + (menu?.width ?? 0)).toBeLessThanOrEqual(width);
      // Right under its button
      expect(Math.abs((menu?.y ?? 0) - (closed?.y ?? 0) - (closed?.height ?? 0))).toBeLessThanOrEqual(8);
      for (const label of [theme.auto, theme.light, theme.dark]) expect((await option(page, label).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(await wcagViolations(page), `${name} at ${width}`).toEqual([]);
      await page.screenshot({ path: info.outputPath(`switch-${name}-${width}.png`) });
      await page.keyboard.press('Escape');
    }
    const [home, wayIn] = [await page.getByRole('link', { name: es.SiteShell.home, exact: true }).boundingBox(), await page.getByRole('banner').getByRole('link', { name: es.SiteShell.signIn, exact: true }).boundingBox()];
    expect(Math.abs((home?.y ?? 0) + (home?.height ?? 0) / 2 - (wayIn?.y ?? 0) - (wayIn?.height ?? 0) / 2)).toBeLessThan(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
