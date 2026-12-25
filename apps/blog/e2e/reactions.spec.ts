import type { Page } from '@playwright/test';
import es from '../messages/es.json';
import { burst } from '../src/modules/reactions/burst';
import { address, expect, signIn, signInOnThisPage, test, wcagViolations, withDb } from './support';

// "Apoyo" on the post page. Desktop and phone run at once against one database, so each viewport reacts on posts of its own, and every test has
// its own person; within a project the tests run in order, because they share the post's count. The colour schemes are the spec's own (the last
// describe), so the project's dark pair does not run it
test.describe.configure({ mode: 'serial' });

const posts = {
  desktop: { main: 'first-steps-on-a-learning-path', deletion: 'a-week-of-local-tourism' },
  phone: { main: 'stories-from-the-river', deletion: 'building-a-route-together' },
} as const;
const postsOf = (project: string) => posts[project.startsWith('phone') ? 'phone' : 'desktop'];
const pathOf = (slug: string) => `/es/blog/${slug}`;

// Its name is the word and, from the first one on, the number
const button = (page: Page) => page.getByRole('button', { name: new RegExp(`^${es.Reactions.label}( ?[\\d.]+)?$`) });
// A tap, until the page has shown the wanted state and the write has come back (the button answers `aria-disabled` while one is out, and a
// second tap in that time is ignored on purpose)
const tap = async (page: Page, pressedAfter: boolean) => {
  await button(page).click();
  await expect(button(page)).toHaveAttribute('aria-pressed', String(pressedAfter));
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
};
// The number in the button; none is shown while there is none
const shownCount = async (page: Page) => Number((await button(page).locator('[data-count]').allInnerTexts())[0] ?? 0);
// What a visitor sees after the next view: the page is rebuilt behind a stale one, so tests read it again until it settles
const reloadedCount = async (page: Page) => {
  await page.reload();

  return shownCount(page);
};
const countInDb = (slug: string) =>
  withDb(async (db) => Number((await db.query('select count(*) from reactions r join posts p on p.id = r.post_id where p.slug = $1', [slug])).rows[0].count));
// The limit counts by the database's clock, in windows that start on the minute: a burst that crosses into the next one is two short ones, and none is refused
const secondsLeftInWindow = () =>
  withDb(async (db) => Number((await db.query('select $1::int - extract(epoch from now()) % $1::int as left', [burst.windowSeconds])).rows[0].left));
const userIdOf = (email: string) => withDb(async (db) => (await db.query<{ id: string }>('select id from users where email = $1', [email])).rows[0]?.id);

// The page's own read of the reader's state: the POST the island makes to the page's address once it is near the screen
const readOfState = (page: Page) => page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/es/blog/'));

test('a signed-out tap opens the sheet, and signing in comes back to the same post with the reaction applied', async ({ page }, info) => {
  const slug = postsOf(info.project.name).main;
  const email = address(info, 'supporter');
  await page.goto(pathOf(slug));
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  const before = await countInDb(slug);

  await button(page).click();
  const sheet = page.getByRole('dialog', { name: es.SignIn.sheetTitle });
  await expect(sheet).toBeVisible();
  // A bottom sheet as tall as its form, with the post still showing above it
  await expect.poll(async () => ((await sheet.boundingBox())?.height ?? 0) < (page.viewportSize()?.height ?? 0) * 0.6).toBe(true);
  await signInOnThisPage(page, email);

  // The marker only carried the intent: it is out of the address once applied, the anchor stays
  await expect(page).toHaveURL(new RegExp(`${pathOf(slug)}#apoyo$`));
  await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
  await expect.poll(() => shownCount(page)).toBe(before + 1);
  expect(await countInDb(slug)).toBe(before + 1);
  // In sight, under the header that stays at the top
  expect((await button(page).boundingBox())?.y ?? 0).toBeGreaterThanOrEqual((await page.getByRole('banner').boundingBox())?.height ?? 0);
  await withDb(async (db) => {
    const rows = await db.query('select r.kind from reactions r join users u on u.id = r.user_id join posts p on p.id = r.post_id where u.email = $1 and p.slug = $2', [email, slug]);
    expect(rows.rows).toEqual([{ kind: 'apoyo' }]);
  });
});

test('closing the sheet gives the focus back to the button, and a sheet that does not arrive is said and leaves the post whole', async ({ page }, info) => {
  const slug = postsOf(info.project.name).main;
  await page.goto(pathOf(slug));
  await button(page).click();
  await expect(page.getByRole('dialog', { name: es.SignIn.sheetTitle })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page)).toBeFocused();

  // Nothing else of the page is asked for once it is still: what fails is the sheet
  await page.goto(pathOf(slug));
  await button(page).scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  await button(page).click();
  await expect(page.getByRole('alert').filter({ hasText: es.Reactions.errors.failed })).toBeVisible();
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('it toggles off and on, the count follows, and the state survives a reload', async ({ page }, info) => {
  const slug = postsOf(info.project.name).main;
  await signIn(page, address(info, 'toggler'), pathOf(slug));
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  const base = await countInDb(slug);

  // Nothing is said on arrival, and what a tap did is
  const said = page.getByRole('group', { name: es.Share.group }).getByRole('status').first();
  await expect(said).toBeEmpty();
  await tap(page, true);
  await expect.poll(() => shownCount(page)).toBe(base + 1);
  await expect(said).toContainText(String(base + 1));
  await page.reload();
  await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => shownCount(page)).toBe(base + 1);

  await tap(page, false);
  await expect.poll(() => shownCount(page)).toBe(base);
  expect(await countInDb(slug)).toBe(base);
  await page.reload();
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => shownCount(page)).toBe(base);
});

test('a visitor sees the public count follow the writes: the cached count is invalidated by each one', async ({ page, browser }, info) => {
  const slug = postsOf(info.project.name).main;
  await signIn(page, address(info, 'cacher'), pathOf(slug));
  const visitor = await (await browser.newContext({ baseURL: info.project.use.baseURL })).newPage();
  await visitor.goto(pathOf(slug));
  const base = await countInDb(slug);
  await expect.poll(() => shownCount(visitor)).toBe(base);

  await tap(page, true);
  // The first view after a write may still be the stale one while the page rebuilds; it must catch up in seconds, not in a day
  await expect.poll(() => reloadedCount(visitor), { timeout: 15_000 }).toBe(base + 1);
  await expect(button(visitor)).toHaveAttribute('aria-pressed', 'false');

  await tap(page, false);
  await expect.poll(() => reloadedCount(visitor), { timeout: 15_000 }).toBe(base);
  await visitor.context().close();
});

test('the page carries nothing personal: a signed-in reader is served the very document a visitor gets', async ({ page, request }, info) => {
  const slug = postsOf(info.project.name).main;
  const email = address(info, 'supporter');
  const visitorResponse = await request.get(pathOf(slug));
  const visitorHtml = await visitorResponse.text();

  await signIn(page, email, pathOf(slug));
  const readerResponse = await page.request.get(pathOf(slug));
  const readerHtml = await readerResponse.text();
  const userId = await userIdOf(email);

  expect(readerHtml).toBe(visitorHtml);
  expect(readerHtml).not.toContain(email);
  expect(readerHtml).not.toContain(email.split('@')[0]);
  expect(readerHtml).not.toContain(userId);
  expect(readerResponse.headers()['set-cookie']).toBeUndefined();
  expect(readerResponse.headers()['cache-control']).toBe(visitorResponse.headers()['cache-control']);
  expect(visitorHtml).toContain(es.Reactions.label);
});

test('a link that carries the marker does not react for a reader who was already signed in', async ({ page }, info) => {
  const slug = postsOf(info.project.name).main;
  const email = address(info, 'staler');
  await signIn(page, email, pathOf(slug));
  // The session is older than the minutes a return from sign-in takes
  await withDb((db) => db.query("update sessions set created_at = now() - interval '1 hour' where user_id = (select id from users where email = $1)", [email]));
  const before = await countInDb(slug);

  const read = readOfState(page);
  await page.goto(`${pathOf(slug)}?apoyo=1#apoyo`);
  await read;
  await expect(page).toHaveURL(new RegExp(`${pathOf(slug)}#apoyo$`));
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await countInDb(slug)).toBe(before);
});

test('a session that ended while the page was open turns the tap into the sign-in sheet', async ({ page, context }, info) => {
  const slug = postsOf(info.project.name).main;
  await signIn(page, address(info, 'dropper'), pathOf(slug));
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  const before = await countInDb(slug);

  await context.clearCookies();
  await button(page).click();
  await expect(page.getByRole('dialog', { name: es.SignIn.sheetTitle })).toBeVisible();
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await countInDb(slug)).toBe(before);
});

test('a burst of taps hits the limit, says so, and counts nothing past it; the limiter keeps a user id and no address', async ({ page }, info) => {
  test.slow();
  const slug = postsOf(info.project.name).main;
  const email = address(info, 'speeder');
  await signIn(page, email, pathOf(slug));
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');

  await expect.poll(secondsLeftInWindow, { message: 'room in this minute for the whole burst', timeout: 25_000 }).toBeGreaterThan(20);
  // Every tap up to the limit lands; the state flips each time
  for (let count = 1; count <= burst.max; count += 1) await tap(page, count % 2 === 1);
  await button(page).click();
  await expect(page.getByRole('alert').filter({ hasText: es.Reactions.errors.tooFast })).toBeVisible();
  // The refused tap leaves the state as it was (an even number of flips: off)
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');

  const userId = await userIdOf(email);
  await withDb(async (db) => {
    const limits = await db.query<{ key: string; count: number }>('select key, count from action_limits where key like $1', [`%${userId}%`]);
    expect(limits.rows).toEqual([{ key: `reactions:${userId}`, count: burst.max + 1 }]);
    const keys = await db.query<{ key: string }>("select key from action_limits where key like 'reactions:%'");
    expect(keys.rows.every(({ key }) => /^reactions:[0-9a-f-]{36}$/.test(key))).toBe(true);
    expect((await db.query('select 1 from reactions where user_id = $1', [userId])).rowCount).toBe(0);
  });
});

test('deleting the account removes the reaction and drops the public count at once', async ({ page, browser }, info) => {
  const slug = postsOf(info.project.name).deletion;
  const email = address(info, 'leaver');
  await signIn(page, email, pathOf(slug));
  const base = await countInDb(slug);
  await tap(page, true);
  const userId = await userIdOf(email);
  expect(await countInDb(slug)).toBe(base + 1);

  const visitor = await (await browser.newContext({ baseURL: info.project.use.baseURL })).newPage();
  await visitor.goto(pathOf(slug));
  await expect.poll(() => reloadedCount(visitor), { timeout: 15_000 }).toBe(base + 1);

  await page.goto('/es/blog/cuenta');
  await page.getByRole('button', { name: es.Account.delete.open }).click();
  await page.getByRole('button', { name: es.Account.delete.confirm }).click();
  await page.waitForURL('**/es/blog/cuenta?deleted=1');

  await withDb(async (db) => {
    expect((await db.query('select 1 from users where id = $1', [userId])).rowCount).toBe(0);
    expect((await db.query('select 1 from reactions where user_id = $1', [userId])).rowCount).toBe(0);
    expect((await db.query('select 1 from action_limits where key like $1', [`%${userId}%`])).rowCount).toBe(0);
  });
  expect(await countInDb(slug)).toBe(base);
  // The tag was expired, not just marked stale: the very next view is the new count
  await visitor.reload();
  expect(await shownCount(visitor)).toBe(base);
  await visitor.context().close();
});

test.describe('the button on the screen', () => {
  test('a thumb-sized target, inside the viewport', async ({ page }, info) => {
    await page.goto(pathOf(postsOf(info.project.name).main));
    const box = await button(page).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`axe finds nothing in ${scheme}: visitor, supporter and the sign-in sheet`, async ({ page }, info) => {
      const slug = postsOf(info.project.name).main;
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(pathOf(slug));
      await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
      expect(await wcagViolations(page)).toEqual([]);

      await button(page).click();
      await expect(page.getByRole('textbox', { name: es.SignIn.fields.email.label })).toBeVisible();
      expect(await wcagViolations(page)).toEqual([]);

      await signInOnThisPage(page, address(info, 'looker'));
      await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
      await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
      expect(await wcagViolations(page)).toEqual([]);
      // Put it back for the other scheme's run; the pointer stays off the button, so the check above is of the resting state
      await tap(page, false);
    });
  }
});
