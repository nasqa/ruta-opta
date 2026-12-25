import { randomUUID } from 'node:crypto';
import { expect, type Page, test, type TestInfo } from '@playwright/test';
import es from '../messages/es.json';
import { addPost, enterAs, fromRow, openPost, paragraph } from './desk-support';
import { wcagViolations, withDb } from './support';

// The headers of the desk's list, its filters and its columns, at the width of a laptop (writer.spec.ts has how the view is kept, dragged and sized)
const phone = (info: TestInfo) => info.project.name === 'editor-phone';
const desk = '/es/blog/escritorio';
const { look } = es.Desk;
const header = (page: Page, name: string) => page.getByRole('columnheader', { name, exact: true });
const menuOf = (page: Page, name: string) => page.getByRole('button', { name: look.column.replace('{name}', name), exact: true });
const columnsOf = (page: Page) => page.getByRole('columnheader').evaluateAll((all) => all.map((each) => each.getAttribute('data-column')));
const titlesOf = (page: Page) => page.locator('[role="cell"][data-column="title"]').allInnerTexts();
const tab = (page: Page, name: string) => page.getByRole('group', { name: es.Desk.filter }).getByRole('button', { name: new RegExp(`^${name} \\d+$`) });
const spareOf = (page: Page) => page.getByRole('table').evaluate((table) => (table.parentElement as HTMLElement).scrollWidth - (table.parentElement as HTMLElement).clientWidth);
const open = async (page: Page, query = '') => {
  await page.goto(`${desk}${query}`);
  await expect(page.getByRole('table')).toBeVisible();
  // The server's table is on screen before React has taken it: a press does nothing yet, and a name changed by a test makes React draw the table again
  await expect.poll(() => page.getByRole('table').evaluate((each) => Object.keys(each).some((key) => key.startsWith('__reactProps')))).toBe(true);
  // When the browser draws the list before the server's copy of it is put in place, that copy stays in the page for a moment, hidden (React's own <div hidden id="S:…">)
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
};
const still = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState !== 'finished').length)).toBe(0);
// What a post went through, `days` ago
const ago = (id: string, change: string, days: number) => withDb((db) => db.query(`update posts set ${change} = now() - $2 * interval '1 day' where id = $1`, [id, days]));
const submitted = (id: string, days: number, note: string | null = null) =>
  withDb(async (db) => {
    await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy, note, created_at) select $2, id, 'submitted', title, summary, body, format, draft_taxonomy, $3, now() - $4 * interval '1 day' from posts where id = $1", [id, randomUUID(), note, days]);
    if (note === null) await db.query("update posts set status = 'in_review' where id = $1", [id]);
  });
const published = (id: string, days: number) =>
  withDb(async (db) => {
    const revision = randomUUID();
    await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title, summary, body, format, draft_taxonomy from posts where id = $1", [id, revision]);
    // Years ago, so it takes no other test's place among the newest posts
    await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, first_published_at = now() - interval '9 years' - $4 * interval '1 day', last_published_at = now() - interval '9 years' where id = $1", [id, `tabla-${id}`, revision, days]);
  });
// One of each state, and a name long enough to be cut
const oneOfEach = async (email: string, title: string) => {
  const ids = await Promise.all(['b', 'c', 'd', 'e'].map((letter) => addPost(email, `${title} ${letter}`, [paragraph('palabra '.repeat(2200))])));
  // An author of nobody else's: a writer sees the posts that name them
  await withDb(async (db) => {
    const { rows } = await db.query("insert into authors (id, handle, display_name) values (gen_random_uuid(), 't' || substr(md5(random()::text), 1, 12), 'Un nombre inventado que no cabe entero en su columna') returning id");
    await db.query("update posts set draft_taxonomy = jsonb_set(draft_taxonomy, '{authorIds}', jsonb_build_array($2::text)) where id = $1", [ids[1], rows[0].id]);
  });
  await submitted(ids[0], 2);
  await published(ids[1], 1);
  await published(ids[2], 2);
  await withDb((db) => db.query("update posts set summary = 'Otro resumen.' where id = $1", [ids[2]]));
  await submitted(ids[3], 1, 'Falta el cierre.');

  return ids;
};
// Each header's drawn icons, and the header whose name is nearest to each
const iconsOf = (page: Page) =>
  page.getByRole('table').evaluate((table) => {
    const headers = [...table.querySelectorAll<HTMLElement>('[role="columnheader"]')];
    const names = headers.flatMap((each) => { const name = each.querySelector('[data-name]'); return name ? [{ id: each.dataset.column, box: name.getBoundingClientRect() }] : []; });

    return headers.flatMap((each) =>
      [...each.querySelectorAll('svg')].filter((icon) => icon.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((icon) => {
        const box = icon.getBoundingClientRect();
        const far = (name: DOMRect) => Math.max(name.left - box.right, box.left - name.right, 0);

        return { of: each.dataset.column, nearest: names.toSorted((one, other) => far(one.box) - far(other.box))[0].id };
      }),
    );
  });

test.describe('on a laptop', () => {
  test.beforeEach(({}, info) => test.skip(phone(info), 'a phone has no headers'));

  test('at rest the headers are their names and one arrow; the others show their button under the pointer, beside their own name, and nothing moves; every column fits', async ({ page, baseURL }, info) => {
    const { title, email } = await openPost(page, info, baseURL, 'reposo');
    await oneOfEach(email, title);
    await open(page);
    await page.mouse.move(1, 1);
    expect(await columnsOf(page)).toHaveLength(10);
    expect(await iconsOf(page)).toEqual([{ of: 'updated', nearest: 'updated' }]);
    expect(await spareOf(page)).toBe(0);
    // Only what waits for somebody else has a colour
    const under = (state: string) => page.locator(`[role="cell"] [data-status="${state}"]`).first().evaluate((pill) => getComputedStyle(pill).backgroundColor);
    const [amber, ...others] = await Promise.all(['in_review', 'draft', 'returned', 'published', 'changed'].map(under));
    expect(new Set(others).size).toBe(1);
    expect(others).not.toContain(amber);

    const boxes = () => page.locator('[role="columnheader"] [data-name]').evaluateAll((all) => all.map((each) => { const { left, top, width } = each.getBoundingClientRect(); return [left, top, width]; }));
    const before = await boxes();
    for (const id of (await columnsOf(page)).slice(0, -1)) {
      await page.locator(`[role="columnheader"][data-column="${id}"]`).hover();
      await still(page);
      const icons = await iconsOf(page);
      expect(icons.map(({ of }) => of).toSorted(), `over ${id}`).toEqual([...new Set(['updated', id])].toSorted());
      expect(icons.filter(({ of, nearest }) => of !== nearest)).toEqual([]);
      expect(await boxes()).toEqual(before);
    }
    // With more room, or with none, too
    await page.mouse.move(1, 1);
    for (const [width, query] of [[1440, ''], [1920, ''], [1440, '?columnas=estado,palabras,lectura,editada,creada,enviada,autoria,etiqueta,publicada,republicada,despublicada,apoyos&orden=-creada']] as const) {
      await page.setViewportSize({ width, height: 800 });
      await open(page, query);
      const icons = await iconsOf(page);
      expect(icons, `${width} ${query}`).toHaveLength(1);
      expect(icons.filter(({ of, nearest }) => of !== nearest), `${width} ${query}`).toEqual([]);
    }
  });

  test('names forty per cent longer, as another language may have them, are whole, in their own column and beside their own button', async ({ page, baseURL }, info) => {
    const { title, email } = await openPost(page, info, baseURL, 'largos');
    await oneOfEach(email, title);
    for (const width of [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      const names = page.locator('[role="columnheader"] [data-name]');
      const short = await names.allTextContents();
      await page.locator('[role="columnheader"] [data-name]').evaluateAll((all) => all.forEach((name) => { const text = name.textContent ?? ''; name.textContent = text + text.replaceAll(/\s/g, '').slice(0, Math.ceil(text.length * 0.4)); }));
      const long = await names.allTextContents();
      expect(long.every((name, at) => name.length > short[at].length)).toBe(true);
      for (const id of (await columnsOf(page)).slice(1, -1)) {
        const one = page.locator(`[role="columnheader"][data-column="${id}"]`);
        await one.scrollIntoViewIfNeeded();
        const wrong = await one.evaluate((each) => {
          const box = each.getBoundingClientRect();
          const name = each.querySelector('[data-name]') as HTMLElement;

          return [...each.querySelectorAll('button')].some((button) => button.getBoundingClientRect().left < box.left || button.getBoundingClientRect().right > box.right) || name.scrollWidth > name.clientWidth + 1;
        });
        expect(wrong, `${id} at ${width}`).toBe(false);
      }
      // They were the long ones all along
      expect(await names.allTextContents()).toEqual(long);
    }
  });

  test('the row of headers is one stop of the Tab key, four from the search to the first post, with the arrows inside', async ({ page, baseURL }, info) => {
    const { title } = await openPost(page, info, baseURL, 'teclado');
    await open(page);
    await page.getByRole('searchbox').focus();
    const first = page.getByRole('cell').getByRole('link', { name: title });
    let stops = 0;
    while (stops < 30 && !(await first.evaluate((link) => link === document.activeElement))) {
      await page.keyboard.press('Tab');
      stops += 1;
    }
    expect(stops).toBe(4);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Home');
    await expect(header(page, look.columns.title).getByRole('button', { name: look.columns.title, exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: look.titleColumn })).toBeFocused();
    // Every control of the row, in the order they are seen in
    const lefts: number[] = [];
    for (let index = 2; index < 18; index += 1) {
      await page.keyboard.press('ArrowRight');
      lefts.push(await page.evaluate(() => (document.activeElement as HTMLElement).getBoundingClientRect().left));
    }
    expect(lefts).toEqual(lefts.toSorted((one, other) => one - other));
    await page.keyboard.press('End');
    await expect(header(page, look.columns.support).getByRole('button', { name: look.columns.support, exact: true })).toBeFocused();
    // The button that has the focus is seen
    await page.keyboard.press('ArrowLeft');
    await expect(menuOf(page, look.columns.support)).toBeFocused();
    await expect(menuOf(page, look.columns.support)).toHaveCSS('opacity', '1');
  });

  test('every order is said, once, whether a name or a menu asked for it', async ({ page, baseURL }, info) => {
    await openPost(page, info, baseURL, 'anuncios');
    await open(page);
    const names = [look.columns.title, look.columns.status, look.columns.words, look.columns.author, look.columns.label];
    let announced = 0;
    for (const name of names)
      for (const time of [1, 2]) {
        await header(page, name).getByRole('button', { name, exact: true }).click();
        const said = page.getByRole('status').filter({ hasText: look.sorted.split('{name}')[0] });
        await expect(said, `${name}, ${time}`).toHaveCount(1);
        await expect(said).toContainText(look.sorted.split('{way}')[0].replace('{name}', name));
        await expect(header(page, name)).toHaveAttribute('aria-sort', /ascending|descending/);
        announced += 1;
      }
    expect(announced).toBe(10);
    await menuOf(page, look.columns.updated).click();
    await still(page);
    await page.getByRole('menuitemradio', { name: look.dates.ascending }).or(page.getByRole('menuitem', { name: look.dates.ascending })).click();
    await expect(page.getByRole('status').getByText(look.sorted.replace('{name}', look.columns.updated).replace('{way}', look.dates.ascending))).toBeAttached();
  });

  test('the menu of a column opens under it, and stays open and under it while the column moves', async ({ page, baseURL }, info) => {
    await openPost(page, info, baseURL, 'menu');
    await open(page);
    for (const name of [look.columns.status, look.columns.words, look.columns.author]) {
      await menuOf(page, name).click();
      await still(page);
      const under = async () => {
        const [menu, column] = [await page.getByRole('menu').boundingBox(), await header(page, name).boundingBox()];
        if (!menu || !column) throw new Error(`no menu for ${name}`);
        const end = await header(page, name).evaluate((each) => 'end' in each.dataset);

        return Math.abs(end ? menu.x + menu.width - column.x - column.width : menu.x - column.x);
      };
      expect(await under(), name).toBeLessThanOrEqual(2);
      const right = page.getByRole('menuitem', { name: look.right });
      const at = (await columnsOf(page)).indexOf(await header(page, name).getAttribute('data-column'));
      await right.click();
      await expect.poll(async () => (await columnsOf(page)).indexOf(await header(page, name).getAttribute('data-column'))).toBe(at + 1);
      await expect(right).toBeVisible();
      await expect.poll(under, `${name}, moved`).toBeLessThanOrEqual(2);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(menuOf(page, name)).toBeFocused();
    }
  });

  test('"Columnas" has every column, says how many are hidden, moves them, and leaves the list as it came', async ({ page, baseURL }, info) => {
    await openPost(page, info, baseURL, 'columnas');
    await open(page);
    const came = await columnsOf(page);
    const button = page.getByRole('button', { name: new RegExp(`^${look.button.split(':')[0]}:`) });
    await expect(button).toHaveAccessibleName(/: 4 /);
    await button.click();
    await expect(page.getByRole('checkbox')).toHaveCount(12);
    await page.getByRole('checkbox', { name: look.columns.created, exact: true }).check();
    await expect(button).toHaveAccessibleName(/: 3 /);
    expect(await columnsOf(page)).toEqual([...came.slice(0, 5), 'created', ...came.slice(5)]);
    const before = page.getByRole('button', { name: look.before.replace('{name}', look.columns.words), exact: true });
    await before.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await columnsOf(page))[1]).toBe('words');
    await expect(before).toBeFocused();
    await page.keyboard.press('Enter');
    expect((await columnsOf(page))[1]).toBe('words');
    await page.getByRole('button', { name: look.reset }).click();
    await expect.poll(() => columnsOf(page)).toEqual(came);
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem('ruta-opta.desk-view'))).toBeNull();
  });

  test('under a finger, which rests on nothing, every header has its button, as large as a thumb', async ({ page, baseURL, browser }, info) => {
    const { email } = await openPost(page, info, baseURL, 'dedo');
    const tablet = await (await browser.newContext({ baseURL, viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true })).newPage();
    await enterAs(tablet, email, baseURL ?? '');
    await open(tablet);
    const buttons = await tablet.locator('[role="columnheader"]:not([data-behind]) [aria-haspopup]:visible').evaluateAll((all) => all.map((each) => ({ seen: getComputedStyle(each).opacity === '1', thumb: Math.min(each.getBoundingClientRect().width, each.getBoundingClientRect().height) >= 48 })));
    expect(buttons.length).toBeGreaterThanOrEqual(6);
    expect(buttons.filter(({ seen, thumb }) => !seen || !thumb)).toEqual([]);
    const icons = await iconsOf(tablet);
    expect(icons.length).toBeGreaterThanOrEqual(6);
    expect(icons.filter(({ of, nearest }) => of !== nearest)).toEqual([]);
    await tablet.context().close();
  });

  test('on the smallest laptop no button of a header lies under the title or the actions, wherever the list is, and a shadow says there is more', async ({ page, baseURL }, info) => {
    const { title, email } = await openPost(page, info, baseURL, 'estrecha');
    await oneOfEach(email, title);
    await page.setViewportSize({ width: 1024, height: 768 });
    await open(page);
    const table = page.getByRole('table');
    const total = await spareOf(page);
    expect(total).toBeGreaterThan(0);
    const shadow = (id: string) => header(page, id).evaluate((each) => getComputedStyle(each, '::after').opacity);
    for (let left = 0; left < total + 40; left += 40) {
      const at = Math.min(left, total);
      await table.evaluate((element, to) => (element.parentElement as HTMLElement).scrollTo({ left: to, behavior: 'instant' }), at);
      await expect.poll(() => table.evaluate((element) => ['before' in element.dataset, 'after' in element.dataset])).toEqual([at > 1, total - at > 1]);
      const covered = () => table.evaluate((element) => {
        const all = [...element.querySelectorAll<HTMLElement>('[role="columnheader"]')];
        const [start, end] = [all[0].getBoundingClientRect().right, (all.at(-1) as HTMLElement).getBoundingClientRect().left];

        return all.slice(1, -1).flatMap((each) =>
          [...each.querySelectorAll('button')].filter((button) => {
            const box = button.getBoundingClientRect();
            const partly = (box.left < start - 1 && box.right > start) || (box.right > end + 1 && box.left < end);

            return partly && getComputedStyle(button).pointerEvents !== 'none';
          }).map(() => each.dataset.column),
        );
      });
      await expect.poll(covered, `${at} of ${total}`).toEqual([]);
    }
    await still(page);
    expect([await shadow(look.columns.title), await shadow(es.Desk.actions)]).toEqual(['1', '0']);
    expect(await wcagViolations(page)).toEqual([]);
    await table.evaluate((element) => (element.parentElement as HTMLElement).scrollTo({ left: 0, behavior: 'instant' }));
    await expect.poll(async () => [await shadow(look.columns.title), await shadow(es.Desk.actions)]).toEqual(['0', '1']);
    expect(await wcagViolations(page)).toEqual([]);
    // Pressed where it can be seen, a header that is half out of sight comes whole into sight, and sorts nothing
    const behind = page.locator('[role="columnheader"][data-behind]').first();
    const box = await behind.boundingBox();
    const edge = await header(page, es.Desk.actions).boundingBox();
    if (box && edge && box.x + 12 < edge.x) {
      const id = await behind.getAttribute('data-column');
      await page.mouse.click(box.x + 12, box.y + box.height / 2);
      await expect(page.locator(`[role="columnheader"][data-column="${id}"]`)).not.toHaveAttribute('data-behind');
      await expect(page).not.toHaveURL(/orden/);
    }
  });
});

test('each filter shows and is ordered by the date it is about; what was sent first stays first though its writer goes on; a returned post says so', async ({ page, baseURL }, info) => {
  const { id, title, email } = await openPost(page, info, baseURL, 'filtros');
  const [second, newer, older, back] = await Promise.all(['B', 'C', 'D', 'E'].map((letter) => addPost(email, `${letter} de ${title}`)));
  await submitted(id, 3);
  await submitted(second, 2);
  await published(newer, 1);
  await published(older, 2);
  await submitted(back, 1, 'Falta el cierre.');
  // The first one sent is the last one changed
  await ago(second, 'updated_at', 2);
  await withDb((db) => db.query('update posts set updated_at = now() where id = $1', [id]));
  await open(page);
  const said = page.locator('[role="row"]').filter({ hasText: `E de ${title}` });
  await expect(said.getByText(es.Desk.status.returned, { exact: true }).filter({ visible: true })).toHaveCount(1);

  await tab(page, es.Desk.tabs.review).click();
  await expect.poll(() => titlesOf(page)).toEqual([title, `B de ${title}`]);
  if (!phone(info)) {
    await expect(header(page, look.columns.submitted)).toHaveAttribute('aria-sort', 'ascending');
    expect(await spareOf(page)).toBe(0);
  }
  await expect(page.locator('[role="cell"][data-column="submitted"]').first().locator('time')).toBeVisible();
  await tab(page, es.Desk.tabs.published).click();
  await expect.poll(() => titlesOf(page)).toEqual([`C de ${title}`, `D de ${title}`]);
  await tab(page, es.Desk.tabs.drafts).click();
  await expect.poll(() => titlesOf(page)).toEqual([`E de ${title}`]);
  // None of it was chosen: the browser keeps nothing, and the address says the filter alone
  expect(await page.evaluate(() => localStorage.getItem('ruta-opta.desk-view'))).toBeNull();
  expect(new URL(page.url()).search).toBe('?mostrar=borradores');
  // What a person chose is so in every filter
  await open(page, '?orden=titulo&mostrar=en-revision');
  await expect.poll(() => titlesOf(page)).toEqual([`B de ${title}`, title]);
  await tab(page, es.Desk.tabs.published).click();
  await expect.poll(() => titlesOf(page)).toEqual([`C de ${title}`, `D de ${title}`]);
  await expect(page).toHaveURL(/orden=titulo/);
});

test('a post that is taken down goes to its own filter, with the day it was; one whose day was not written down says so, and no other date stands for it', async ({ page, baseURL }, info) => {
  const { id, title, email } = await openPost(page, info, baseURL, 'despublicar', undefined, 'editor');
  await published(id, 1);
  const lost = await addPost(email, `Z de ${title}`);
  await published(lost, 1);
  await withDb((db) => db.query("update posts set status = 'unpublished' where id = $1", [lost]));
  await open(page);
  // An editor sees everybody's posts
  await page.getByRole('searchbox').fill(title);
  await fromRow(page, title, es.Desk.unpublish);
  await page.getByRole('dialog').getByRole('button', { name: es.Desk.unpublishDialog.yes }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const day = (name: string) => page.locator('[role="row"]').filter({ has: page.getByRole('link', { name, exact: true }) }).locator('[data-column="unpublished"]');
  for (const from of ['here', 'the server']) {
    if (from === 'the server') {
      await page.reload();
      await page.getByRole('searchbox').fill(title);
    }
    await tab(page, es.Desk.tabs.unpublished).click();
    await expect.poll(() => titlesOf(page), from).toEqual([title, `Z de ${title}`]);
    await expect(day(title).locator('time')).toBeVisible();
    await expect(day(`Z de ${title}`)).toContainText(es.Desk.unknownDate);
    await tab(page, es.Desk.tabs.drafts).click();
    await expect(page.getByText(es.Desk.nothing).filter({ visible: true })).toBeVisible();
  }
});

test('a search that finds nothing is cleared from there', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'nada');
  await open(page);
  const search = page.getByRole('searchbox');
  await search.fill('no hay ninguna así');
  await page.getByRole('button', { name: es.Desk.clearSearch }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  // Nothing in a filter, with no search, has nothing to clear
  await tab(page, es.Desk.tabs.review).click();
  await expect(page.getByText(es.Desk.nothing).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('button', { name: es.Desk.clearSearch })).toHaveCount(0);
});
