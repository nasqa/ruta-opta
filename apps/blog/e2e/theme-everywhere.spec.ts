import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import es from '../messages/es.json';
import { enterAs, openPost, paragraph } from './desk-support';
import { catalogs, make, pageFiles, visitsIn, words as addresses } from './every-page';
import { bodyOf, expect, test, titleOf, withDb } from './support';
import { choiceOf, schemeOf, themeButton, themeLabel, words } from './theme-support';

// Every page of the blog lets the person choose light or dark, the desk as much as the reader's pages: the table is every-page.ts
const visits = visitsIn('es');

// On a phone the writing bars keep it in their "…", as a row with its words in sight; anywhere else it is a button of the bar that says them for a moment
const inSheet = (page: Page, bar: boolean) => bar && (page.viewportSize()?.width ?? 0) <= 768;
const reach = async (page: Page, bar: boolean) => {
  if (inSheet(page, bar)) {
    await expect(themeButton(page)).toHaveCount(0);
    await page.getByRole('button', { name: es.Editor.actions.more }).click();
  }
  await expect(themeButton(page)).toHaveCount(1);
};
const whole = async (page: Page, what: Locator) => {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await expect
    .poll(async () => {
      const box = await what.boundingBox();
      // A bar's hairline may leave half a pixel over the edge
      return box !== null && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1;
    })
    .toBe(true);
};
// One press, and what is seen, said and named goes with it
const pressOnce = async (page: Page, bar: boolean) => {
  const before = await choiceOf(page);
  // A sheet with more than fits a short phone scrolls
  await themeButton(page).scrollIntoViewIfNeeded();
  await whole(page, themeButton(page));
  const box = await themeButton(page).boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await themeButton(page).click();
  await expect.poll(() => choiceOf(page)).not.toBe(before);
  const current = await choiceOf(page);
  if (inSheet(page, bar)) return expect(themeButton(page)).toHaveText(words('row', { current }));
  await expect(themeLabel(page)).toHaveText(words('now', { current }));
  await whole(page, themeLabel(page));
};

test('every page.tsx is in the table of this spec', () => {
  expect(pageFiles.length).toBeGreaterThan(0);
  expect(Object.keys(visits).toSorted(), 'a page.tsx was added or taken away: add its address to every-page.ts, so its light and dark are checked').toEqual(pageFiles.toSorted());
});

test('every page has one switch, whole in the window, that changes the page', async ({ page, baseURL }, info) => {
  test.setTimeout(240_000);
  const made = await make(page, info);
  for (const [file, screens] of Object.entries(visits)) {
    for (const { at, as, shows, bar } of screens) {
      const path = at(made);
      await test.step(`${file || 'root'}: ${path} ${as ?? 'nobody'}`, async () => {
        await page.context().clearCookies();
        if (as) await enterAs(page, made[as], baseURL ?? '');
        await page.goto(path);
        await expect(shows(page)).toBeVisible({ timeout: 15_000 });
        await reach(page, Boolean(bar));
        // Three presses are the whole round, and the look is what the state says
        const seen = [];
        for (let presses = 0; presses < 3; presses += 1) {
          await pressOnce(page, Boolean(bar));
          const [choice, scheme] = [await choiceOf(page), await schemeOf(page)];
          seen.push(choice);
          expect(scheme).toBe(choice === 'auto' ? (info.project.use.colorScheme ?? 'light') : choice);
        }
        expect(seen.toSorted()).toEqual(['auto', 'dark', 'light']);
      });
    }
  }
});

test('choosing it while a text is not saved yet neither reloads the page nor loses a letter', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'theme-unsaved');
  await page.evaluate(() => Object.assign(window, { sameWindow: true }));
  let free = () => {};
  const freed = new Promise<void>((done) => (free = done));
  let held = 0;
  await page.route('**/escritorio/**', async (route) => {
    if (route.request().method() === 'POST') {
      held += 1;
      await freed;
    }
    await route.continue();
  });
  await bodyOf(page).click();
  await page.keyboard.type('Palabras sin guardar.');
  await titleOf(page).fill(`${title} cambiado`);
  await expect.poll(() => held).toBeGreaterThan(0);
  await reach(page, true);
  // These projects have a light system: the first press is dark
  await pressOnce(page, true);
  expect(await schemeOf(page)).toBe('dark');
  expect(await page.evaluate(() => 'sameWindow' in window)).toBe(true);
  await expect(bodyOf(page)).toContainText('Palabras sin guardar.');
  await expect(titleOf(page)).toHaveValue(`${title} cambiado`);
  free();
  await expect.poll(async () => JSON.stringify((await withDb((db) => db.query('select body from posts where title = $1', [`${title} cambiado`]))).rows)).toContain('Palabras sin guardar.');
});

for (const locale of ['es', 'en'] as const) test(`the writing bar stays whole with its longest words (${locale}): a published post with changes, saved, saving and not saved`, async ({ page, baseURL }, info) => {
  test.slow();
  const { id } = await openPost(page, info, baseURL, `theme-bar-${locale}`, [paragraph('palabra '.repeat(1240))], 'editor');
  const revision = randomUUID();
  await withDb(async (db) => {
    await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title || ' before', summary, body, format, draft_taxonomy from posts where id = $1", [id, revision]);
    await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, last_published_at = now() - interval '10 years', first_published_at = now() - interval '10 years' where id = $1", [id, `theme-bar-${id}`, revision]);
  });
  await page.goto(`/${locale}/blog/${addresses[locale].desk}/${id}`);
  await expect(bodyOf(page, locale)).toBeVisible();
  const save = page.getByTestId('save-state').filter({ visible: true });
  const whole = async (state: string) => {
    for (const width of info.project.name.includes('desktop') ? [780, 992, 1024, 1279, 1280] : [320, 375, 390, 414]) {
      await page.setViewportSize({ width, height: 760 });
      await expect(page.locator('header [data-status]').filter({ visible: true })).toContainText(catalogs[locale].Editor.status.changed);
      await expect(save).toHaveAttribute('data-state', state);
      const { cut, over, met, room } = await page.locator('header').filter({ has: page.locator('[data-status]'), visible: true }).evaluate((bar) => {
        const parts = [...bar.querySelectorAll<HTMLElement>('a, button, [data-status], [data-testid="save-state"], [data-testid="count"]')].filter((each) => each.checkVisibility() && each.getBoundingClientRect().width > 1);
        const boxes = parts.map((each) => each.getBoundingClientRect());

        // On one line, what is left after the save's words, which change on every edit: they never reach the next control
        const saved = boxes[parts.findIndex((each) => each.dataset.testid === 'save-state')];
        const after = boxes.filter((box) => saved && box.left >= saved.left + 1 && box.top < saved.bottom && box.bottom > saved.top).map((box) => box.left - (saved?.right ?? 0));

        return {
          room: Math.min(...after),
          cut: parts.filter((each) => each.scrollWidth > each.clientWidth + 1 && getComputedStyle(each).display !== 'inline').map((each) => each.textContent),
          over: document.documentElement.scrollWidth - window.innerWidth + Math.max(0, ...boxes.map((box) => box.right - window.innerWidth)),
          met: parts.flatMap((one, a) => parts.slice(a + 1).flatMap((other, b) => {
            const [first, second] = [boxes[a], boxes[a + 1 + b]];
            return first && second && first.left < second.right - 0.5 && second.left < first.right - 0.5 && first.top < second.bottom - 0.5 && second.top < first.bottom - 0.5 && !one.contains(other) && !other.contains(one) ? [`${one.textContent} / ${other.textContent}`] : [];
          })),
        };
      });
      expect({ cut, over, met }, `${state} at ${width}`).toEqual({ cut: [], over: 0, met: [] });
      // Room for words 40% longer, those of another language, while there is only one row (the length of the text, from 80em, stands 12 px after them)
      if (width >= 780 && width < 1280) expect(room, `room at ${width}, ${state}`).toBeGreaterThan(100);
    }
  };
  await whole('saved');
  let answer: 'hold' | 'fail' = 'hold';
  await page.route(`**/${addresses[locale].desk}/**`, (route) => (route.request().method() !== 'POST' ? route.continue() : answer === 'fail' ? route.abort() : undefined));
  await titleOf(page, locale).press('End');
  await page.keyboard.type(' más');
  await expect(save).toHaveAttribute('data-state', /saving|unsaved/);
  await expect(save).toHaveAttribute('data-state', 'saving');
  await whole('saving');
  answer = 'fail';
  await page.reload();
  await expect(bodyOf(page, locale)).toBeVisible();
  await titleOf(page, locale).press('End');
  await page.keyboard.type(' otra');
  await expect(save).toHaveAttribute('data-state', 'failed', { timeout: 15_000 });
  await whole('failed');
});
