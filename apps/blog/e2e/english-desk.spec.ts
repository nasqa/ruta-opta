import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import en from '../messages/en.json';
import { addPost, enterAs, openPost, paragraph } from './desk-support';
import { expectEnglish } from './english-support';
import { bodyOf, expect, saved, test, withDb } from './support';

// The desk in English, opened as a person opens it: english.spec.ts sees each page as it arrives
const desk = '/en/blog/desk';
const { actions } = en.Editor;
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) <= 768;
const layer = (page: Page) => page.getByRole('menu').or(page.getByRole('dialog')).filter({ visible: true });
const more = async (page: Page, entry: string) => {
  await page.getByRole('button', { name: actions.more }).click();
  await page.getByRole('menuitem', { name: entry }).or(page.getByRole('dialog').getByRole('button', { name: entry })).first().click();
};

test('what a writer opens is in English: the tools, the properties, the panels, the publishing and the versions', async ({ page, baseURL }, info) => {
  test.slow();
  const { id } = await openPost(page, info, baseURL, 'english-writer', [paragraph('Words to work with.')], 'editor');
  await page.goto(`${desk}/${id}`);
  await expect(bodyOf(page, 'en')).toBeVisible();
  await bodyOf(page, 'en').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expectEnglish(page, 'the block menu');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Backspace');
  await saved(page);
  for (const entry of [en.Editor.find.title, en.Editor.shortcuts.title, en.Editor.facts.title, en.Editor.history.title]) {
    await page.getByRole('button', { name: actions.more }).click();
    const item = page.getByRole('menuitem', { name: entry }).or(page.getByRole('dialog').getByRole('button', { name: entry })).first();
    await expect(layer(page).first()).toBeVisible();
    // A phone has no shortcuts
    if (!(await item.isVisible())) {
      await page.keyboard.press('Escape');
      await expect(layer(page)).toHaveCount(0);
      continue;
    }
    await item.click();
    await expect(page.getByText(entry).first()).toBeVisible();
    await expectEnglish(page, entry);
    await page.goto(`${desk}/${id}`);
    await expect(bodyOf(page, 'en')).toBeVisible();
  }
  await expect(page.getByRole('button', { name: actions.more })).toBeVisible();
  const properties = page.getByRole('button', { name: actions.properties });
  if (await properties.isVisible()) await properties.click();
  else await more(page, actions.properties);
  await expect(page.getByText(en.Editor.details.authors).first()).toBeVisible();
  await expectEnglish(page, 'the properties');
  await page.goto(`${desk}/${id}`);
  await page.getByTestId('primary').filter({ visible: true }).click();
  await expect(page.getByRole('dialog', { name: en.Editor.publish.titles.publish })).toBeVisible();
  await expectEnglish(page, 'the publishing');
  // The post and its address are the Spanish ones
  await expect(page.getByRole('dialog')).toContainText('/es/blog/');
  await page.goto(`${desk}/${id}/preview`);
  await expect(page.getByRole('link', { name: en.Editor.preview.back })).toHaveAttribute('href', new RegExp(`^${desk}/${id}`));
  await expect(page.locator('h1')).toHaveAttribute('lang', 'es');
});

test('the list in English: its table is whole at every width, and so are its panel, its menus and its dialogs', async ({ page, baseURL }, info) => {
  test.slow();
  const { title, email } = await openPost(page, info, baseURL, 'english-list', [paragraph('palabra '.repeat(2200))]);
  const sent = await addPost(email, `${title} sent`);
  const live = await addPost(email, `${title} live`);
  await withDb(async (db) => {
    const revision = randomUUID();
    await db.query("update posts set status = 'in_review' where id = $1", [sent]);
    await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title, 'Before', body, format, draft_taxonomy from posts where id = $1", [live, revision]);
    // Years ago, so it takes no other test's place among the newest posts
    await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, first_published_at = now() - interval '9 years', last_published_at = now() - interval '9 years' where id = $1", [live, `english-${live}`, revision]);
  });
  await enterAs(page, email, baseURL ?? '');
  const all = 'estado,palabras,lectura,editada,creada,enviada,autoria,etiqueta,publicada,republicada,despublicada,apoyos';
  for (const width of isPhone(page) ? [320, 390] : [992, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const query of ['', `?columnas=${all}`]) {
      await page.goto(`${desk}${query}`);
      await expect(page.getByRole('link', { name: `${title} live` }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}${query}`).toBe(0);
      const cut = await page.locator('[role="columnheader"] [data-name]').evaluateAll((names) => names.filter((name) => name.checkVisibility() && name.scrollWidth > name.clientWidth + 1).map((name) => name.textContent));
      expect(cut, `${width}${query}`).toEqual([]);
      await expectEnglish(page, `the list at ${width}${query}`);
    }
  }
  await page.goto(desk);
  await page.getByRole('button', { name: isPhone(page) ? /^Order and fields/ : /^Columns/ }).click();
  await expect(layer(page).first()).toBeVisible();
  await expectEnglish(page, 'the columns');
  await page.keyboard.press('Escape');
  await expect(layer(page)).toHaveCount(0);
  await page.getByRole('button', { name: en.Desk.more.replace('{title}', `${title} live`), exact: true }).click();
  await expect(layer(page).first()).toBeVisible();
  await expectEnglish(page, 'a post\'s menu');
  await page.keyboard.press('Escape');
  await expect(layer(page)).toHaveCount(0);
  await page.getByRole('searchbox').or(page.getByRole('textbox', { name: en.Desk.search })).first().fill('nothing has this name');
  await expect(page.getByText(en.Desk.nothing).first()).toBeVisible();
  await expectEnglish(page, 'a search that finds nothing');
});
