import type { Page } from '@playwright/test';
import es from '../messages/es.json';
import { addPost, enterAs, openPost } from './desk-support';
import { bodyOf, expect, makeWriter, saved, test, titleOf, withDb } from './support';

// The tab says which post it is, to whoever may edit it and to nobody else
const tab = (words: string) => es.Site.titleTemplate.replace('{page}', words);
const desk = '/es/blog/escritorio';
const html = async (page: Page, path: string) => (await page.request.get(path)).text();

test('the tab has the name of the post, follows it while it is typed, and has a name for a post without one', async ({ page, baseURL }, info) => {
  const { id, title } = await openPost(page, info, baseURL, 'tab');
  await expect(page).toHaveTitle(tab(title));
  await titleOf(page).fill(`${title} al 50 % otro`);
  await expect(page).toHaveTitle(tab(`${title} al 50 % otro`));
  await saved(page);
  await page.reload();
  await expect(page).toHaveTitle(tab(`${title} al 50 % otro`));
  await titleOf(page).fill('');
  await expect(page).toHaveTitle(tab(es.Editor.preview.untitled));
  await withDb((db) => db.query("update posts set title = '' where id = $1", [id]));
  await page.reload();
  await expect(page).toHaveTitle(tab(es.Editor.preview.untitled));
  await page.goto(`${desk}/nuevo`);
  await expect(bodyOf(page)).toBeVisible();
  await expect(page).toHaveTitle(tab(es.Editor.new));
});

test('a post that is not yours keeps its name: the answer is the one of a post that does not exist', async ({ page, baseURL }, info) => {
  const owner = `${info.project.name}-tab-owner-${info.retry}@example.test`;
  const other = `${info.project.name}-tab-other-${info.retry}@example.test`;
  const secret = `Secret ${info.project.name}`;
  await makeWriter(owner, 'contributor', 'Persona de Prueba');
  await makeWriter(other, 'contributor', 'Otra Persona');
  const id = await addPost(owner, secret);
  for (const path of [`${desk}/${id}`, `${desk}/${id}/vista-previa`]) expect(await html(page, path)).not.toContain(secret);
  await enterAs(page, other, baseURL ?? '');
  for (const path of [`${desk}/${id}`, `${desk}/00000000-0000-4000-8000-000000000000`, `${desk}/not-an-id`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: es.NotFound.title })).toBeVisible();
    await expect(page).toHaveTitle(tab(es.NotFound.title));
    expect(await html(page, path)).not.toContain(secret);
  }
});
