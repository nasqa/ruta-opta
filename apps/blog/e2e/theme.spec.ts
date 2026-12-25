import type { Page } from '@playwright/test';
import es from '../messages/es.json';
import { expect, fixtures, test, wcagViolations } from './support';
import { type Theme, choiceOf, chooseTheme, themeButton as toggle, themeLabel as label, themes, words } from './theme-support';

const key = 'ruta-opta.theme';
const schemes = ['light', 'dark'] as const;
const post = `/es/blog/${fixtures.posts.cover}`;

// From automatic, first the one the system is not in
const roundOf = (system: 'light' | 'dark'): Theme[] => (system === 'dark' ? ['auto', 'light', 'dark'] : ['auto', 'dark', 'light']);
const nameOf = (current: Theme, system: 'light' | 'dark') => {
  const round = roundOf(system);
  return words('press', { current, next: round[(round.indexOf(current) + 1) % 3] ?? 'auto' });
};
const systemOf = (project: string) => (project.endsWith('dark') ? 'dark' : 'light');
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
      await expect(toggle(page)).toHaveAccessibleName(nameOf(choice ?? 'auto', system));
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

  await chooseTheme(page, other);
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

  await expect(toggle(page)).toHaveAccessibleName(nameOf(other, system));
  await chooseTheme(page, 'auto');
  await expect.poll(() => attributes(page)).toEqual({ trama: system, mantine: system });
  expect(await kept(page)).toEqual([]);
  expect(await page.locator('meta[name="theme-color"]').count()).toBe(2);
  await page.emulateMedia({ colorScheme: other });
  await expect.poll(() => attributes(page)).toEqual({ trama: other, mantine: other });
});

for (const system of schemes) {
  test(`with the system in ${system}, the first press changes what is seen, and the third is back at automatic`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    await page.goto('/es/blog');
    const other = system === 'dark' ? 'light' : 'dark';
    const before = await pixel(page);
    for (const [step, scheme] of ([[1, other], [2, system], [0, system]] as const)) {
      await toggle(page).click();
      await expect.poll(() => choiceOf(page)).toBe(roundOf(system)[step]);
      await expect.poll(() => attributes(page)).toEqual({ trama: scheme, mantine: scheme });
      if (step === 1) expect(await pixel(page)).not.toBe(before);
    }
    expect(await kept(page)).toEqual([]);
    // The system is read at the press: it may have changed with the page open
    await page.emulateMedia({ colorScheme: other });
    await expect(toggle(page)).toHaveAccessibleName(nameOf('auto', other));
    await toggle(page).click();
    await expect.poll(() => choiceOf(page)).toBe(system);
  });
}

test('a press says the new state under the button for a moment, and quick presses say only the last', async ({ page }, info) => {
  const round = roundOf(systemOf(info.project.name));
  await page.goto('/es/blog');
  // The browser's own layout-shift ignores what follows a press, so this looks at where things are
  const places = () => page.evaluate(() => [...document.querySelectorAll('header *, main, main *')].filter((each) => !each.closest('[popover], [data-icon]')).map((each) => Object.values(each.getBoundingClientRect().toJSON() as Record<string, number>).map(Math.round).join()));
  const before = await places();
  for (const step of [1, 2, 0]) {
    await toggle(page).click();
    await expect(label(page)).toHaveText(words('now', { current: round[step] ?? 'auto' }));
    await expect(label(page)).toHaveCount(1);
    await expect(label(page)).toHaveCSS('pointer-events', 'none');
    expect(await places()).toEqual(before);
  }
  await page.waitForTimeout(1_200);
  await toggle(page).click();
  // Its time starts again: the first one would be over by now
  await page.waitForTimeout(1_200);
  await expect(label(page)).toHaveText(words('now', { current: round[1] ?? 'auto' }));
  // The pointer is still there, and does not bring the other words back
  await expect(label(page)).toHaveCount(0, { timeout: 1_500 });
  await page.waitForTimeout(500);
  await expect(label(page)).toHaveCount(0);
  expect(await places()).toEqual(before);
});

test('a pointer that rests on it, or the keyboard, is told the state and what a press does; a finger is not', async ({ page, browser, baseURL }, info) => {
  const system = systemOf(info.project.name);
  await page.goto('/es/blog');
  await expect(toggle(page)).toHaveAccessibleName(nameOf('auto', system));
  await toggle(page).hover();
  await expect(label(page)).toHaveText(nameOf('auto', system));
  // WCAG 1.4.13: the pointer may go to the words, and Escape takes them away
  await label(page).hover();
  await page.waitForTimeout(500);
  await expect(label(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(label(page)).toHaveCount(0);
  await page.mouse.move(0, 400);
  // It may lie over something to press: a press on it takes it away
  await toggle(page).hover();
  await label(page).click();
  await expect(label(page)).toHaveCount(0);
  await page.mouse.move(0, 400);
  // Going on with the page takes them away too: a pointer at rest does not hold the bar over the text
  await toggle(page).hover();
  await expect(label(page)).toHaveCount(1);
  await page.evaluate(() => window.scrollBy(0, 40));
  await expect(label(page)).toHaveCount(0);
  await page.mouse.move(0, 400);
  await page.keyboard.press('Tab');
  while (!(await toggle(page).evaluate((button) => button === document.activeElement))) await page.keyboard.press('Tab');
  await expect(label(page)).toHaveText(nameOf('auto', system));
  await page.keyboard.press('Tab');
  await expect(label(page)).toHaveCount(0);

  const context = await browser.newContext({ ...info.project.use, baseURL, hasTouch: true });
  const touched = await context.newPage();
  await touched.goto('/es/blog');
  await expect(toggle(touched)).toHaveAccessibleName(nameOf('auto', system));
  await toggle(touched).tap();
  await expect(label(touched)).toHaveText(words('now', { current: roundOf(system)[1] ?? 'auto' }));
  await expect(label(touched)).toHaveCount(0, { timeout: 3_500 });
  await context.close();
});

test('the keyboard alone goes round, the focus stays, and a screen reader is told once', async ({ page }, info) => {
  const system = systemOf(info.project.name);
  await page.goto('/es/blog');
  await expect(toggle(page)).toHaveAccessibleName(nameOf('auto', system));
  // What a screen reader may speak by itself: the name of the button that has the focus, and any live region
  await toggle(page).evaluate((button) => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    new MutationObserver((records) => {
      for (const { target, type } of records) {
        const element = target instanceof Element ? target : target.parentElement;
        if (type === 'attributes' && target === button) spoken.push(button.getAttribute('aria-label') ?? '');
        const live = element?.closest('[aria-live], [role="status"], [role="alert"], output');
        if (type !== 'attributes' && live && !element?.closest('[aria-hidden="true"]')) spoken.push(`live: ${live.textContent}`);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributeFilter: ['aria-label'] });
  });
  await toggle(page).focus();
  const round = roundOf(system);
  for (const [index, press] of ['Enter', 'Space', 'Enter'].entries()) {
    await page.keyboard.press(press);
    await expect(toggle(page)).toHaveAccessibleName(nameOf(round[(index + 1) % 3] ?? 'auto', system));
    await expect(toggle(page)).toBeFocused();
  }
  await expect(label(page)).toHaveCount(0, { timeout: 3_500 });
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual([1, 2, 0].map((step) => nameOf(round[step] ?? 'auto', system)));
  await expect(page.locator('[popover]')).toHaveAttribute('aria-hidden', 'true');
});

test('the other open tabs follow', async ({ context }, info) => {
  const system = systemOf(info.project.name);
  const [one, two] = [await context.newPage(), await context.newPage()];
  await one.goto('/es/blog');
  await two.goto(post);
  for (const name of schemes) {
    await chooseTheme(one, name);
    await expect.poll(() => attributes(two)).toEqual({ trama: name, mantine: name });
    await expect(toggle(two)).toHaveAccessibleName(nameOf(name, system));
    // What is said is for who pressed
    await expect(label(two)).toHaveCount(0);
  }
  await chooseTheme(two, 'auto');
  await expect(toggle(one)).toHaveAccessibleName(nameOf('auto', system));
});

test('a browser that refuses storage keeps the choice for the page and shows no error', async ({ page }, info) => {
  const other = info.project.name.endsWith('dark') ? 'light' : 'dark';
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('denied', 'SecurityError'); } }));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/es/blog');
  await chooseTheme(page, other);
  await expect.poll(() => attributes(page)).toEqual({ trama: other, mantine: other });
  await expect(toggle(page)).toHaveAccessibleName(nameOf(other, systemOf(info.project.name)));
  expect(errors).toEqual([]);
});

test('a value nobody chose counts as none', async ({ page }, info) => {
  await page.addInitScript((name) => localStorage.setItem(name, '<b>x</b>'), key);
  await page.goto('/es/blog');
  await expect(toggle(page)).toHaveAccessibleName(nameOf('auto', systemOf(info.project.name)));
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

test('the switch is 44 px or more, stays on the line at 320 px, says its words inside the window and has no WCAG 2.2 AA violations in either scheme', async ({ page }, info) => {
  test.slow();
  const system = systemOf(info.project.name);
  await page.goto('/es/blog');
  for (const width of [page.viewportSize()?.width ?? 0, 320]) {
    await page.setViewportSize({ width, height: 700 });
    for (const current of themes) {
      await chooseTheme(page, current);
      const button = await toggle(page).boundingBox();
      expect(Math.min(button?.width ?? 0, button?.height ?? 0)).toBeGreaterThanOrEqual(44);
      const inside = async (what: string) => {
        // As they are, and 40% longer, as another language may have them
        for (const longer of [false, true]) {
          if (longer) await label(page).evaluate((element) => (element.textContent = `${element.textContent} ${'palabra '.repeat(Math.ceil((element.textContent?.length ?? 0) * 0.05))}`));
          const box = await label(page).boundingBox();
          expect(box?.x ?? -1, what).toBeGreaterThanOrEqual(0);
          expect((box?.x ?? 0) + (box?.width ?? 0), what).toBeLessThanOrEqual(width);
          // Right under its button
          expect(Math.abs((box?.y ?? 0) - (button?.y ?? 0) - (button?.height ?? 0)), what).toBeLessThanOrEqual(12);
        }
      };
      await expect(label(page)).toHaveCount(0, { timeout: 3_500 });
      await page.mouse.move(0, 600);
      await toggle(page).hover();
      await expect(label(page)).toHaveText(nameOf(current, system));
      expect(await wcagViolations(page), `${current} at ${width}`).toEqual([]);
      await page.screenshot({ path: info.outputPath(`switch-${current}-${width}.png`) });
      await inside(`the words of ${current} at ${width}`);
      await page.mouse.move(0, 600);
      await page.reload();
    }
    const [home, wayIn] = [await page.getByRole('link', { name: es.SiteShell.home, exact: true }).boundingBox(), await page.getByRole('banner').getByRole('link', { name: es.SiteShell.signIn, exact: true }).boundingBox()];
    expect(Math.abs((home?.y ?? 0) + (home?.height ?? 0) / 2 - (wayIn?.y ?? 0) - (wayIn?.height ?? 0) / 2)).toBeLessThan(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
