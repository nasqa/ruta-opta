import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import sharp from 'sharp';
import es from '../messages/es.json';
import { autosaveDelayMs } from '../src/modules/editor/constants';
import { test } from './arrived';
import { addFromSheet, caretAfter, expectOutline, openPost, paragraph, postOf } from './desk-support';
import { bodyOf, photo, primaryOf, saved, standInDir, wcagViolations, withDb } from './support';

// The formats that came after the first ones: each is made with the toolbar a writer has at hand, read back from the database (so it passed the server's validator), and
// looked at as a reader gets it
const compact = (info: TestInfo) => info.project.name !== 'editor-desktop';

// A tool by its name: in the bar where there is room, in the phone's sheet of styles
const useTool = async (page: Page, info: TestInfo, name: string) => {
  if (!compact(info)) return page.getByRole('toolbar').getByRole('button', { name, exact: true }).click();
  await page.locator('[data-tool="style"]').click();
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
};
// A kind of text, from the picker of the bar or the phone's sheet of styles
const useStyle = async (page: Page, info: TestInfo, name: string) => {
  await page.locator('[data-tool="style"]').click();
  await (compact(info) ? page.getByRole('dialog').getByRole('button', { name, exact: true }) : page.getByRole('menuitemradio', { name })).first().click();
  await expect(page.getByRole('dialog').or(page.getByRole('menu'))).toHaveCount(0);
};
const selectWord = async (page: Page, word: string) => {
  const box = await bodyOf(page).evaluate((body, wanted) => {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent?.indexOf(wanted) ?? -1;
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + wanted.length);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      return true;
    }
    return false;
  }, word);
  expect(box).toBe(true);
};
// The reader's own renderer, on the private preview of the post, in light and in dark
const asReader = async (page: Page, id: string, check: (text: Locator) => Promise<void>) => {
  await page.goto(`/es/blog/escritorio/${id}/vista-previa`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await check(page.getByRole('main'));
  for (const colorScheme of ['light', 'dark'] as const) {
    // Loaded again: a button half way from one colour to the other is neither
    await page.emulateMedia({ colorScheme });
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect((await wcagViolations(page)).map(({ id: rule, nodes }) => [rule, nodes.map((node) => node.target.join(' '))]), colorScheme).toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
};

test('struck text', async ({ page, baseURL }, info) => {
  const { id, title } = await openPost(page, info, baseURL, 'tachado', [paragraph('Son tres cuatro veredas')]);
  await caretAfter(page, 'veredas');
  await selectWord(page, 'tres');
  await useTool(page, info, es.Editor.tools.strike);
  await expectOutline(title, ['Son <strike>tres</strike> cuatro veredas']);
  await caretAfter(page, 'veredas');
  await page.keyboard.type(' y ~~dos~~');
  await expectOutline(title, ['Son <strike>tres</strike> cuatro veredas y <strike>dos</strike>']);
  await asReader(page, id, async (text) => {
    await expect(text.locator('s')).toHaveText(['tres', 'dos']);
  });
});

test('highlighted text', async ({ page, baseURL }, info) => {
  const link = { type: 'text', text: 'un enlace', marks: [{ type: 'link', attrs: { href: 'https://example.org/' } }] };
  const { id, title } = await openPost(page, info, baseURL, 'resaltado', [paragraph('Son tres veredas'), { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Una cita con ' }, link] }] }]);
  await caretAfter(page, 'veredas');
  await selectWord(page, 'tres');
  await useTool(page, info, es.Editor.tools.highlight);
  await selectWord(page, 'enlace');
  await useTool(page, info, es.Editor.tools.highlight);
  await expect.poll(async () => bodyOf(page).locator('mark').allTextContents()).toEqual(['tres', 'enlace']);
  await caretAfter(page, 'veredas');
  await page.keyboard.type(' y ==dos==');
  await expect.poll(async () => bodyOf(page).locator('mark').allTextContents()).toEqual(['tres', 'dos', 'enlace']);
  await caretAfter(page, 'veredas');
  await selectWord(page, 'dos');
  await useTool(page, info, es.Editor.tools.highlight);
  await expectOutline(title, ['Son <highlight>tres</highlight> veredas y dos', 'quote(Una cita con <link>un </link><highlight><link>enlace</link></highlight>)']);
  await asReader(page, id, async (text) => {
    await expect(text.locator('mark')).toHaveText(['tres', 'enlace']);
  });
});

test('a callout holds paragraphs and lists, and is left with Enter on an empty line', async ({ page, baseURL }, info) => {
  const { id, title } = await openPost(page, info, baseURL, 'recuadro', [paragraph('Antes'), paragraph('Trae agua.'), paragraph('Después')]);
  await caretAfter(page, 'Trae agua.');
  await useStyle(page, info, es.Editor.blocks.callout);
  await expectOutline(title, ['Antes', 'callout(Trae agua.)', 'Después']);
  await caretAfter(page, 'Trae agua.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Y botas');
  await useStyle(page, info, es.Editor.blocks.bullets);
  await expectOutline(title, ['Antes', 'callout(Trae agua., ul(Y botas))', 'Después']);
  // Out of the list, and then out of the callout
  for (const times of [1, 2]) await page.keyboard.press('Enter', { delay: times });
  await page.keyboard.press('Enter');
  await page.keyboard.type('Fuera');
  await expectOutline(title, ['Antes', 'callout(Trae agua., ul(Y botas))', 'Fuera', 'Después']);
  // A heading does not fit in it: the line leaves
  await caretAfter(page, 'Y botas');
  await useStyle(page, info, es.Editor.blocks.h2);
  await expectOutline(title, ['Antes', 'callout(Trae agua.)', 'h2 Y botas', 'Fuera', 'Después']);
  await asReader(page, id, async (text) => {
    await expect(text.getByRole('note')).toHaveText('Trae agua.');
  });
});

test('a checklist: ticked while it is written, read as done or not done, and never ticked by a reader', async ({ page, baseURL }, info) => {
  const bullets = { type: 'bulletList', content: ['Botas', 'Agua', 'Pan'].map((words) => ({ type: 'listItem', content: [paragraph(words)] })) };
  const { id, title } = await openPost(page, info, baseURL, 'tareas', [bullets, paragraph('Después')]);
  // The whole list becomes the other kind, whichever item the caret is in
  await caretAfter(page, 'Agua');
  await useStyle(page, info, es.Editor.blocks.tasks);
  await expectOutline(title, ['tasks(☐ Botas, ☐ Agua, ☐ Pan)', 'Después']);
  await bodyOf(page).getByRole('checkbox', { name: 'Agua' }).click();
  await expect(bodyOf(page).getByRole('checkbox', { name: 'Agua' })).toBeChecked();
  await expectOutline(title, ['tasks(☐ Botas, ☑ Agua, ☐ Pan)', 'Después']);
  await caretAfter(page, 'Pan');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Panela');
  if (!compact(info)) await page.keyboard.press('Tab');
  else await useTool(page, info, es.Editor.tools.indent);
  await expectOutline(title, ['tasks(☐ Botas, ☑ Agua, ☐ Pan tasks(☐ Panela))', 'Después']);
  if (info.project.name === 'iphone') {
    const target = await bodyOf(page).locator('label').first().boundingBox();
    expect(Math.min(target?.width ?? 0, target?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }
  await asReader(page, id, async (text) => {
    await expect(text.getByRole('checkbox')).toHaveCount(0);
    await expect(text.getByRole('list').first().getByRole('listitem')).toHaveCount(4);
    await expect(text.getByRole('listitem').filter({ hasText: 'Agua' }).getByRole('img')).toHaveAccessibleName(es.Post.task.done);
    await expect(text.getByRole('listitem').filter({ hasText: 'Botas' }).getByRole('img')).toHaveAccessibleName(es.Post.task.pending);
  });
});

test('a table: written with Tab, changed from the toolbar, and read on a phone with no page to drag', async ({ page, baseURL }, info) => {
  const { id, title } = await openPost(page, info, baseURL, 'tabla', [paragraph('Antes'), paragraph('Después')]);
  await caretAfter(page, 'Antes');
  if (compact(info)) await addFromSheet(page, es.Editor.blocks.table);
  else {
    await page.locator('[data-tool="add"]').click();
    await page.getByRole('menuitem', { name: es.Editor.blocks.table }).click();
  }
  await expect(bodyOf(page).getByRole('table')).toBeVisible();
  // The caret is in the first cell; Tab goes from one to the next, and past the last there is a new row
  const words = ['Hora', 'Lugar', 'Quién', '6:00', 'La tienda de la vereda', 'Las familias', '7:00', 'La escuela', 'Docentes'];
  for (const [index, word] of words.entries()) {
    if (index > 0) await page.keyboard.press('Tab');
    await page.keyboard.type(word);
  }
  const rows = ['#Hora | #Lugar | #Quién', '6:00 | La tienda de la vereda | Las familias', '7:00 | La escuela | Docentes'];
  await expectOutline(title, ['Antes', `table(${rows.join(', ')})`, 'Después']);
  const option = async (name: string) => {
    await page.locator('[data-tool="style"]').click();
    await (compact(info) ? page.getByRole('dialog').getByRole('button', { name, exact: true }) : page.getByRole('menuitem', { name })).first().click();
    await expect(page.getByRole('dialog').or(page.getByRole('menu'))).toHaveCount(0);
  };
  await option(es.Editor.table.columnRight);
  await option(es.Editor.table.rowBelow);
  await expectOutline(title, ['Antes', `table(${rows.map((row, index) => `${row} | ${index === 0 ? '#' : ''}`).join(', ')},  |  |  | )`, 'Después']);
  // Each is one step back
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expectOutline(title, ['Antes', `table(${rows.join(', ')})`, 'Después']);
  await asReader(page, id, async (text) => {
    await expect(text.getByRole('columnheader')).toHaveText(['Hora', 'Lugar', 'Quién']);
    await expect(text.getByRole('cell')).toHaveCount(6);
    await expect(text.getByRole('group', { name: es.Post.table })).toHaveAttribute('tabindex', '0');
  });
  await page.goBack();
  await caretAfter(page, 'Docentes');
  // Every group has its name and every entry says what it acts on; what a cell cannot do is not there
  if (compact(info)) {
    await page.locator('[data-tool="style"]').click();
    const sheet = page.getByRole('dialog', { name: es.Editor.table.label });
    const { row, column, table } = es.Editor.table.groups;
    for (const [name, count] of [[row, 3], [column, 3], [table, 5], [es.Editor.tools.format, 3]] as const) await expect(sheet.getByRole('group', { name, exact: true }).getByRole('button')).toHaveCount(count);
    await expect(sheet.getByRole('button', { name: es.Editor.tools.indent })).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: es.Editor.table.deleteTable })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  }
  await option(es.Editor.table.deleteTable);
  await expectOutline(title, ['Antes', 'Después']);
});

// Every kind of block a text can end in, and a draft that an earlier version of the editor left with its own empty line at the end
const endings: Record<string, (mediaId: string) => object> = {
  paragraph: () => paragraph('Fin'),
  h2: () => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Fin' }] }),
  h3: () => ({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Fin' }] }),
  bullets: () => ({ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('Fin')] }] }),
  numbers: () => ({ type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [paragraph('Fin')] }] }),
  tasks: () => ({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [paragraph('Fin')] }] }),
  quote: () => ({ type: 'blockquote', content: [paragraph('Fin')] }),
  callout: () => ({ type: 'callout', content: [paragraph('Fin')] }),
  table: () => ({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph('Fin')] }] }] }),
  divider: () => ({ type: 'horizontalRule' }),
  photo: (mediaId) => ({ type: 'image', attrs: { mediaId, alt: 'Un camino', width: 640, height: 480 } }),
};

for (const [ending, last] of [...Object.entries(endings), ['quote-and-old-line', endings.quote]] as [string, (mediaId: string) => object][])
  test(`opening a published post is not a change: one that ends in ${ending}`, async ({ page, baseURL }, info) => {
    const mediaId = randomUUID();
    const key = `staged/${mediaId}/640.webp`;
    mkdirSync(join(standInDir, 'storage', 'staged', mediaId), { recursive: true });
    writeFileSync(join(standInDir, 'storage', key), await sharp(await photo()).webp().toBuffer());
    // A link as an older editor or a seed left it: with none of the attributes that have a default
    const link = { type: 'paragraph', content: [{ type: 'text', text: 'Un camino', marks: [{ type: 'link', attrs: { href: 'https://example.org' } }] }] };
    const blocks = [link, last(mediaId)];
    const { id, title, email } = await openPost(page, info, baseURL, `abrir-${ending}`, blocks, 'editor');
    await withDb(async (db) => {
      const revision = randomUUID();
      await db.query("insert into media_assets (id, owner_user_id, post_id, kind, status, variants, width, height) select $1, id, $2, 'upload', 'ready', $4, 640, 480 from users where email = $3", [mediaId, id, email, JSON.stringify([{ key, width: 640, height: 480, format: 'webp', bytes: 1 }])]);
      await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title, summary, $3, format, draft_taxonomy from posts where id = $1", [id, revision, JSON.stringify({ type: 'doc', content: blocks })]);
      // Old, so it takes no other test's place among the newest posts that lists and related posts show
      await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, last_published_at = now() - interval '10 years', first_published_at = now() - interval '10 years', body = $4 where id = $1", [id, `abrir-${id}`, revision, JSON.stringify({ type: 'doc', content: ending.includes('old-line') ? [...blocks, { type: 'paragraph' }] : blocks })]);
    });
    const versionNow = () => withDb(async (db) => String((await db.query('select updated_at::text as at from posts where id = $1', [id])).rows[0].at));
    const before = await versionNow();
    const sent: string[] = [];
    page.on('request', (request) => request.method() === 'POST' && request.headers()['next-action'] && sent.push(request.url()));
    await page.reload();
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);
    if (ending === 'photo') await expect.poll(() => bodyOf(page).locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    // Looking around the text is not writing in it
    await bodyOf(page).getByText('Un camino').first().click();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(autosaveDelayMs + 1000);
    expect(sent).toEqual([]);
    expect(await versionNow()).toBe(before);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);

    // There is a line to go on writing after the last block, and what is written is saved
    const end = bodyOf(page).locator('> p').last();
    await end.click();
    if (ending === 'paragraph') await caretAfter(page, 'Fin');
    await page.keyboard.type('a');
    const stored = async () => ((await postOf(title))?.body as { content: { type: string }[] }).content;
    await expect.poll(async () => JSON.stringify((await stored()).at(-1))).toMatch(/"text":\s*"(Fin)?a"/);
    await saved(page);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.republish);
    expect(await versionNow()).not.toBe(before);
    // Taken back, the text is the published one again, with no empty line at its end, and the next visit finds nothing to publish
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await stored()).map(({ type }) => type)).toEqual(blocks.map((block) => (block as { type: string }).type));
    await expect.poll(async () => JSON.stringify(await stored())).not.toMatch(/"(Fin)?a"/);
    await saved(page);
    await page.reload();
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);
  });

test('a line breaks in the editor where it breaks for a reader', async ({ page, baseURL }, info) => {
  test.skip(compact(info), 'a column with room at its sides');
  const words = 'Cada mañana, antes de que suba la niebla, un grupo de estudiantes baja por la ladera con las botas en la mano. Son dos kilómetros hasta la escuela, y los recorren juntos. ';
  const { id } = await openPost(page, info, baseURL, 'renglones', [paragraph(words.repeat(4))]);
  // Where each line starts, by the letter
  const linesIn = (text: Locator) =>
    text.locator('p').first().evaluate((element) => {
      const node = element.firstChild as Text;
      const range = document.createRange();
      const tops = Array.from({ length: node.length }, (_, at) => {
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        return Math.round(range.getBoundingClientRect().top);
      });

      return tops.flatMap((top, at) => (at === 0 || top > (tops[at - 1] ?? 0) + 4 ? [at] : []));
    });
  expect(Math.round((await bodyOf(page).boundingBox())?.width ?? 0)).toBe(648);
  const written = await linesIn(bodyOf(page));
  expect(written.length).toBeGreaterThan(6);
  await page.goto(`/es/blog/escritorio/${id}/vista-previa`);
  const read = page.getByRole('article').filter({ hasText: 'Cada mañana' }).locator('div', { has: page.locator('> p', { hasText: 'Cada mañana' }) }).last();
  // The page evens out the last lines of a paragraph (text-wrap: pretty). In the editor they would jump with every letter
  const settled = (lines: number[]) => lines.slice(0, -4);
  expect(settled(await linesIn(read))).toEqual(settled(written));
});
