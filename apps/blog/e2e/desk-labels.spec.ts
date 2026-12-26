import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { enterAs } from './desk-support';
import { expect, makeWriter, test, withDb } from './support';

// In no other run either: a build that is used again still has the pages of the last one
const ownName = () => randomUUID().slice(0, 8);
// A label of this test alone, as typing it in a post makes it
const addLabel = async (name: string, slug: string) => {
  const id = randomUUID();
  await withDb(async (db) => {
    await db.query("insert into terms (id, kind) values ($1, 'topic')", [id]);
    await db.query("insert into term_translations (term_id, locale, name, slug) values ($1, 'es', $2, $3)", [id, name, slug]);
    await db.query("insert into slug_history (entity_type, entity_id, locale, slug) values ('topic', $1, 'es', $2)", [id, slug]);
  });
};
const hop = async (page: Page, slug: string, locale = 'en') => {
  const response = await page.request.get(`/${locale}/blog/${locale === 'en' ? 'topic' : 'tema'}/${slug}`, { maxRedirects: 0 });

  return [response.status(), response.headers().location?.split('/').at(-1)];
};

test('an editor gives a label its English name: the English pages have it at once, every address it had leads there, and empty goes back to Spanish', async ({ page, baseURL }) => {
  const own = ownName();
  const [spanish, other, first, second] = [`senderos-${own}`, `oficios-${own}`, `trails-${own}`, `paths-${own}`];
  await addLabel(`Senderos ${own}`, spanish);
  await addLabel(`Oficios ${own}`, other);
  const email = `${own}-labels@example.test`;
  await makeWriter(email, 'editor', 'Persona de Prueba');
  await enterAs(page, email, baseURL ?? '');
  // Seen before it has a name, so what is kept of it is what has to change
  expect(await hop(page, spanish)).toEqual([200, undefined]);
  expect(await hop(page, first)).toEqual([404, undefined]);

  await page.goto('/es/blog/escritorio');
  await page.getByRole('navigation', { name: es.Desk.title }).getByRole('link', { name: es.Desk.labels }).click();
  const field = page.getByRole('textbox', { name: es.Labels.field.replace('{name}', `Senderos ${own}`) });
  const row = page.getByRole('listitem').filter({ has: field });
  await field.fill(`  Trails   ${own} `);
  await field.press('Enter');
  await expect(row.getByRole('status')).toHaveText(es.Labels.said.saved);
  expect(await hop(page, first)).toEqual([200, undefined]);
  expect(await hop(page, spanish)).toEqual([308, first]);
  expect(await hop(page, spanish, 'es')).toEqual([200, undefined]);

  // Leaving the field saves too, and the name before it still leads here
  await field.fill(`Paths ${own}`);
  await field.blur();
  await expect(row.getByRole('status')).toHaveText(es.Labels.said.saved);
  for (const old of [spanish, first]) expect(await hop(page, old)).toEqual([308, second]);

  // The name of another label is refused, and what was written stays to be corrected
  await field.fill(`Oficios ${own}`);
  await field.press('Enter');
  await expect(row.getByText(es.Labels.said.taken)).toBeVisible();
  await expect(field).toHaveValue(`Oficios ${own}`);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(await hop(page, second)).toEqual([200, undefined]);
  await page.reload();
  await expect(field).toHaveValue(`Paths ${own}`);

  await page.goto(`/en/blog/topic/${second}`);
  const heading = page.getByRole('heading', { level: 1, name: `Paths ${own}` });
  await expect(heading).toBeVisible();
  await expect(heading).not.toHaveAttribute('lang');

  await page.goto('/en/blog/desk/labels');
  const inEnglish = page.getByRole('textbox', { name: en.Labels.field.replace('{name}', `Senderos ${own}`) });
  await inEnglish.fill('');
  await inEnglish.press('Enter');
  await expect(page.getByRole('listitem').filter({ has: inEnglish }).getByRole('status')).toHaveText(en.Labels.said.cleared);
  expect(await hop(page, spanish)).toEqual([200, undefined]);
  expect(await hop(page, second)).toEqual([308, spanish]);
});

test('nothing can be typed in a field until the page can save it', async ({ page, baseURL }) => {
  const own = ownName();
  await addLabel(`Veredas ${own}`, `veredas-${own}`);
  const email = `${own}-early@example.test`;
  await makeWriter(email, 'editor', 'Persona de Prueba');
  await enterAs(page, email, baseURL ?? '');
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/es/blog/escritorio/etiquetas', { waitUntil: 'commit' });
  const field = page.getByRole('textbox', { name: es.Labels.field.replace('{name}', `Veredas ${own}`) });
  await expect(field).toBeVisible();
  await expect(field).not.toBeEditable();
  release();
  await field.fill(`Lanes ${own}`);
  await field.press('Enter');
  await expect(page.getByRole('listitem').filter({ has: field }).getByRole('status')).toHaveText(es.Labels.said.saved);
});
