import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, chromium, expect, type Page, type TestInfo, webkit } from '@playwright/test';
import sharp from 'sharp';
import es from '../messages/es.json';
import { cleanupToken } from '../scripts/e2e-data.mjs';
import { test } from './arrived';
import { addPost, closePublished, describe, enterAs, fromMore, fromRow, openPost, openProperties, paragraph, postOf, sendBack } from './desk-support';
import { address, bodyOf, dropFile, grantRole, makeWriter, newVisitor, photo, primaryOf, saved, serveMedia, signIn, signInOnThisPage, standInDir, titleOf, wcagViolations, withDb } from './support';

// What the writing screen, the desk and the team page do on their own, one person per test (the way of a post from one end to the other is editor.spec.ts)
const phone = (info: TestInfo) => info.project.name === 'editor-phone';
const blank = '/es/blog/escritorio/nuevo';
const deskRow = (page: Page, title: string) => page.getByRole('row').filter({ has: page.getByRole('link', { name: title }) });
const userIdOf = async (email: string) => (await withDb((db) => db.query('select id from users where email = $1', [email]))).rows[0].id as string;
const arrive = async (page: Page, info: TestInfo, person: Parameters<typeof address>[1], role: 'contributor' | 'editor' | 'admin', next = blank) => {
  const email = address(info, person);
  const byline = await makeWriter(email, role, `${person} ${info.project.name}`);
  await signIn(page, email, next);
  if (next === blank) await expect(titleOf(page)).toBeFocused();

  return { email, ...byline };
};

test.describe('the first visit', () => {
  test('an admin raised by the script has no byline: the desk asks for it, once, and nothing else', async ({ page }, info) => {
    const email = address(info, 'founder');
    grantRole(email, 'admin');
    await signIn(page, email, '/es/blog/escritorio');
    await expect(page.getByRole('heading', { level: 1, name: es.Byline.question })).toBeVisible();
    const name = `Fundadora ${info.project.name}`;
    await page.getByRole('textbox', { name: es.Byline.label }).fill(name);
    await expect(page.getByText(es.Byline.handle.replace('{handle}', `fundadora-${info.project.name}`))).toBeVisible();
    await page.getByRole('button', { name: es.Byline.submit }).click();
    await expect(page.getByRole('heading', { level: 1, name: es.Desk.posts })).toBeVisible();

    // And may publish from there
    await page.keyboard.press('n');
    await page.waitForURL(`**${blank}`);
    await expect(titleOf(page)).toBeFocused();
    await page.keyboard.type(`Primera de ${name}`);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Hola.');
    await saved(page);
    await primaryOf(page).click();
    await page.getByRole('dialog').getByRole('button', { name: es.Editor.publish.confirm.publish }).click();
    await closePublished(page);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);
  });

  test('a taken @ is never given: the next one is shown and confirmed', async ({ page }, info) => {
    const email = address(info, 'mate');
    grantRole(email, 'contributor');
    const name = `Nombre Repetido ${info.project.name}`;
    const handle = `nombre-repetido-${info.project.name}`.slice(0, 30);
    await withDb((db) => db.query("insert into authors (id, handle, display_name) values (gen_random_uuid(), $1, 'Otra persona')", [handle]));
    await signIn(page, email, '/es/blog/escritorio');
    await page.getByRole('textbox', { name: es.Byline.label }).fill(name);
    await page.getByRole('button', { name: es.Byline.submit }).click();
    const next = `${handle.slice(0, 28)}-2`;
    await expect(page.getByRole('alert').filter({ hasText: `@${next}` })).toBeVisible();
    await withDb(async (db) => expect((await db.query('select 1 from authors where handle = $1', [next])).rowCount).toBe(0));
    await page.getByRole('button', { name: es.Byline.submit }).click();
    await expect(page.getByRole('heading', { level: 1, name: es.Desk.posts })).toBeVisible();
    await withDb(async (db) => expect((await db.query('select 1 from authors where handle = $1', [next])).rowCount).toBe(1));
  });
});

test.describe('nothing a person writes is lost', () => {
  test('two tabs on one post: both texts are kept, shown side by side, and the person chooses', async ({ browser, baseURL, page }, info) => {
    const { email } = await arrive(page, info, 'drafter', 'contributor', '/es/blog/escritorio');
    const title = `Dos manos ${info.project.name}`;
    const id = await addPost(email, title, [paragraph('La base común.')]);
    await page.goto(`/es/blog/escritorio/${id}`);
    const other = await newVisitor(browser, info, baseURL ?? '');
    await arrive(other.page, info, 'rival', 'editor', `/es/blog/escritorio/${id}`);

    const add = async (where: Page, text: string) => {
      await bodyOf(where).getByText('La base común.').click();
      await where.keyboard.press('ControlOrMeta+End');
      await where.keyboard.type(text);
    };
    await add(other.page, ' Lo que añadió edición.');
    await saved(other.page);
    await add(page, ' Lo que añadí yo.');

    const dialog = page.getByRole('dialog', { name: es.Editor.conflict.title });
    await expect(dialog.getByRole('region', { name: es.Editor.conflict.mine }).getByText('La base común. Lo que añadí yo.')).toBeVisible({ timeout: 15_000 });
    await expect(dialog.getByRole('region', { name: es.Editor.conflict.other }).getByText('La base común. Lo que añadió edición.')).toBeVisible();
    // Refused, and already on the server
    const kept = () => withDb(async (db) => (await db.query("select body::text as body from post_revisions where post_id = $1 and kind = 'conflict' order by created_at", [id])).rows.map((row) => row.body as string));
    expect((await kept()).some((body) => body.includes('Lo que añadí yo.'))).toBe(true);
    await page.screenshot({ path: info.outputPath('conflict.png'), animations: 'disabled' });
    await dialog.getByRole('button', { name: es.Editor.conflict.keepMine }).click();
    await saved(page);
    await expect(dialog).toHaveCount(0);
    expect(JSON.stringify((await postOf(title)).body)).toContain('Lo que añadí yo.');
    // The one that was not chosen is in the history too
    expect((await kept()).some((body) => body.includes('Lo que añadió edición.'))).toBe(true);

    // Which can be read and brought back, and what was there is kept again
    await fromMore(page, es.Editor.history.title);
    await page.getByRole('button', { name: new RegExp(es.Editor.history.kinds.conflict) }).first().click();
    const compare = page.getByRole('dialog', { name: es.Editor.history.compare });
    await expect(compare.getByText('La base común. Lo que añadió edición.')).toBeVisible();
    await compare.getByRole('button', { name: es.Editor.history.restore }).click();
    await expect(bodyOf(page)).toContainText('Lo que añadió edición.');
    const snapshots = await withDb(async (db) => (await db.query("select body::text as body from post_revisions where post_id = $1 and kind = 'snapshot'", [id])).rows.map((row) => row.body as string));
    expect(snapshots.some((body) => body.includes('Lo que añadí yo.'))).toBe(true);
    await other.context.close();
  });

  test('a session that ends says so, keeps the text on the screen, and saves it after signing in again', async ({ page }, info) => {
    const { email } = await arrive(page, info, 'leaver', 'contributor');
    const title = `Sesión ${info.project.name}`;
    await page.keyboard.type(title);
    await saved(page);
    await withDb((db) => db.query('delete from sessions where user_id = (select id from users where email = $1)', [email]));
    await page.keyboard.press('Enter');
    await page.keyboard.type('Esto se escribió sin sesión.');
    const notice = page.getByRole('alert').filter({ hasText: es.Editor.signedOut.text });
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(bodyOf(page)).toContainText('Esto se escribió sin sesión.');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.type(' Y esto también.');

    const [again] = await Promise.all([page.context().waitForEvent('page'), notice.getByRole('link', { name: es.Editor.signedOut.signIn }).click()]);
    await again.waitForURL('**/es/blog/entrar**');
    await signInOnThisPage(again, email);
    await again.waitForURL('**/es/blog/escritorio');
    await again.close();
    await notice.getByRole('button', { name: es.Editor.signedOut.retry }).click();
    await saved(page);
    await expect(notice).toHaveCount(0);
    expect(JSON.stringify((await postOf(title)).body)).toContain('sin sesión. Y esto también.');
  });

  test('a post trashed by an editor while its writer goes on: the text stays, and one press brings the post back with it', async ({ page, baseURL }, info) => {
    const email = `${info.project.name}-trashed@example.test`;
    await makeWriter(email, 'contributor', 'Persona');
    const title = `Borrada a medias ${info.project.name}`;
    const id = await addPost(email, title);
    await enterAs(page, email, baseURL ?? '');
    await page.goto(`/es/blog/escritorio/${id}`);
    await expect(bodyOf(page)).toContainText('Un texto de prueba.');
    await withDb((db) => db.query('update posts set deleted_at = now() where id = $1', [id]));
    await bodyOf(page).getByText('Un texto de prueba.').click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Sigo escribiendo.');
    await page.getByRole('button', { name: es.Editor.trashed.recover }).click({ timeout: 15_000 });
    await saved(page);
    const post = await postOf(title);
    expect(post.deleted_at).toBeNull();
    expect(JSON.stringify(post.body)).toContain('Sigo escribiendo.');
  });

  test('a label retired and an author gone while someone writes do not cost them the text, and labels are made once by typing', async ({ page }, info) => {
    await arrive(page, info, 'tidier', 'contributor');
    const title = `Etiquetas ${info.project.name}`;
    const label = `Educación ${info.project.name}`;
    await page.keyboard.type(title);
    await saved(page);
    await page.getByRole('button', { name: es.Editor.addLabel }).click();
    const field = page.getByRole('combobox', { name: es.Editor.details.labels });
    await field.fill(label);
    await field.press('Enter');
    // Without its accent and its capital it is the same label
    await field.fill(label.replace('Educación', 'educacion'));
    await field.press('Enter');
    const terms = () => withDb(async (db) => (await db.query('select t.id, t.status from terms t join term_translations tt on tt.term_id = t.id where tt.slug = $1', [`educacion-${info.project.name}`])).rows);
    await expect.poll(async () => (await postOf(title)).draft_taxonomy.primaryTopicId).not.toBeNull();
    await saved(page);
    expect(await terms()).toEqual([{ id: (await postOf(title)).draft_taxonomy.primaryTopicId, status: 'active' }]);

    await withDb(async (db) => {
      await db.query("update terms set status = 'retired' where id = $1", [(await terms())[0].id]);
      await db.query("update posts set draft_taxonomy = jsonb_set(draft_taxonomy, '{authorIds}', draft_taxonomy->'authorIds' || to_jsonb($2::text)) where title = $1", [title, randomUUID()]);
    });
    if (phone(info)) await page.getByRole('dialog').getByRole('button', { name: es.Common.close }).click();
    await titleOf(page).press('Enter');
    await page.keyboard.type('El texto llega igual.');
    // Read from the database until it is there: the bar may still say "saved" of the letter before
    await expect.poll(async () => JSON.stringify((await postOf(title)).body), { timeout: 15_000 }).toContain('El texto llega igual.');
    await saved(page);
    const post = await postOf(title);
    expect(post.draft_taxonomy).toMatchObject({ termIds: [], primaryTopicId: null });
  });

  test('a title typed before the page has its scripts is saved', async ({ page }, info) => {
    await arrive(page, info, 'author', 'contributor', '/es/blog/escritorio');
    const held: (() => void)[] = [];
    let holding = true;
    await page.route('**/blog-static/_next/static/**/*.js', async (route) => {
      if (holding) await new Promise<void>((resolve) => held.push(resolve));
      await route.continue();
    });
    await page.goto(blank, { waitUntil: 'commit' });
    const title = `Con prisa ${info.project.name}`;
    await titleOf(page).last().fill(title);
    holding = false;
    held.forEach((release) => release());
    await saved(page);
    await expect.poll(async () => Boolean(await postOf(title))).toBe(true);
  });
});

test.describe('photos', () => {
  test('dropped, pasted or set as the cover, a photo goes up at once; one that cannot come says so', async ({ page }, info) => {
    await arrive(page, info, 'paster', 'contributor');
    const title = `Fotos ${info.project.name}`;
    const file = { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await photo() };
    // Before a single word: the post is made by the photo
    await dropFile(page.getByRole('button', { name: /^Añadir portada/ }), file);
    await expect(page.getByTestId('cover')).toBeVisible();
    await describe(page, 'cover', 'Una ladera');
    await titleOf(page).fill(title);
    await saved(page);

    await titleOf(page).press('Enter');
    await page.keyboard.type('Texto. ');
    await dropFile(bodyOf(page), file);
    const pictures = bodyOf(page).locator('img[data-media-id]');
    await expect(pictures).toHaveCount(1, { timeout: 30_000 });
    // At rest a photo is the photo: its fields come with the choice
    await expect(bodyOf(page).locator('input')).toHaveCount(0);
    await describe(page, 'photo', 'Un camino');
    await bodyOf(page).getByRole('textbox', { name: es.Editor.photo.caption }).fill('El camino, en marzo');
    await saved(page);
    await titleOf(page).click();
    await expect(bodyOf(page).locator('input')).toHaveCount(0);
    await expect(bodyOf(page).getByText(es.Editor.photo.described)).toBeVisible();
    await expect(bodyOf(page).getByText('El camino, en marzo')).toBeVisible();

    // A photo on the clipboard is a file; a text copied from a page brings its words, and says its pictures stayed behind
    const paste = (data: { html?: string; text?: string; image?: string }) =>
      bodyOf(page).evaluate((element, { html, text, image }) => {
        const clipboard = new DataTransfer();
        if (html) clipboard.setData('text/html', html);
        if (text) clipboard.setData('text/plain', text);
        if (image) clipboard.items.add(new File([Uint8Array.from(atob(image), (char) => char.charCodeAt(0))], 'pegada.jpg', { type: 'image/jpeg' }));
        element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
      }, data);
    await bodyOf(page).getByText('Texto.').click();
    await paste({ image: file.buffer.toString('base64') });
    await expect(pictures).toHaveCount(2, { timeout: 30_000 });
    await bodyOf(page).getByText('Texto.').click();
    await paste({ html: '<p>Palabras copiadas</p><img src="https://example.org/x.png">', text: 'Palabras copiadas' });
    await expect(bodyOf(page)).toContainText('Palabras copiadas');
    await expect(page.getByRole('status').filter({ hasText: 'no se pudo traer' })).toBeVisible();
    await expect(bodyOf(page).locator('img')).toHaveCount(2);
    await saved(page);

    const post = await postOf(title);
    const images = (post.body.content as { type: string; attrs?: Record<string, unknown> }[]).filter((node) => node.type === 'image');
    expect(images).toHaveLength(2);
    expect(images.some((image) => image.attrs?.alt === 'Un camino' && image.attrs.caption === 'El camino, en marzo')).toBe(true);
    await withDb(async (db) => expect((await db.query('select p.cover_alt, m.status from posts p join media_assets m on m.id = p.cover_media_id where p.id = $1', [post.id])).rows).toEqual([{ cover_alt: 'Una ladera', status: 'ready' }]));

    // "As it will be published" has the cover, the byline and the caption, and is the draft's own
    await page.goto(`/es/blog/escritorio/${post.id}/vista-previa`);
    const article = page.getByRole('article');
    await expect(article.getByRole('img', { name: 'Una ladera' })).toBeVisible();
    await expect(article.getByText('El camino, en marzo')).toBeVisible();
    await expect(article.getByText(`paster ${info.project.name}`)).toBeVisible();
  });
});

test.describe('a cover taken away while it goes up', () => {
  test('it does not come back when the upload ends, and one dropped in its place stays', async ({ page }, info) => {
    const { email } = await arrive(page, info, 'switcher', 'contributor');
    const title = `Portada quitada ${info.project.name}`;
    await page.keyboard.type(title);
    await saved(page);
    const file = { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await photo() };
    // The first two uploads wait at the store until they are let go
    const held: (() => void)[] = [];
    let sent = 0;
    await page.route('**/api/standin-storage/**', async (route) => {
      sent += 1;
      if (sent <= 2) await new Promise<void>((release) => held.push(release));
      await route.continue();
    });
    const settled = (mediaCount: number) =>
      expect.poll(async () => (await withDb((db) => db.query("select count(*)::int as n from media_assets m join users u on u.id = m.owner_user_id where u.email = $1 and m.status = 'ready'", [email]))).rows[0].n, { timeout: 30_000 }).toBe(mediaCount);
    const coverOf = async () => (await withDb((db) => db.query('select cover_media_id from posts where title = $1', [title]))).rows[0].cover_media_id as string | null;
    const add = page.getByRole('button', { name: /^Añadir portada/ });

    await dropFile(add, file);
    await expect.poll(() => held.length).toBe(1);
    await page.getByRole('button', { name: es.Editor.cover.remove }).click();
    await expect(add).toBeVisible();
    held[0]();
    await settled(1);
    await saved(page);
    await expect(add).toBeVisible();
    expect(await coverOf()).toBeNull();

    // Removed again, and another photo in its place: the one that ends last is not the one that stays
    await dropFile(add, file);
    await expect.poll(() => held.length).toBe(2);
    await page.getByRole('button', { name: es.Editor.cover.remove }).click();
    await dropFile(add, file);
    await describe(page, 'cover', 'La que se queda');
    await saved(page);
    const kept = await coverOf();
    expect(kept).not.toBeNull();
    held[1]();
    await settled(3);
    await saved(page);
    await expect(page.getByRole('img', { name: 'La que se queda' })).toBeVisible();
    expect(await coverOf()).toBe(kept);
  });
});

test.describe('the desk', () => {
  test('a row shows its cover and its menu: a published post can be read, shared and unpublished from the list', async ({ page, baseURL }, info) => {
    await page.context().addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => Promise.resolve(void (document.documentElement.dataset.copied = text)) } }));
    const { id, title, email } = await openPost(page, info, baseURL, 'fila', undefined, 'editor');
    const draft = await addPost(email, `Borrador de ${title}`);
    const slug = `fila-${id}`;
    const mediaId = randomUUID();
    const key = `staged/${mediaId}/640.webp`;
    mkdirSync(join(standInDir, 'storage', 'staged', mediaId), { recursive: true });
    writeFileSync(join(standInDir, 'storage', key), await sharp(await photo()).webp().toBuffer());
    await withDb(async (db) => {
      await db.query("insert into media_assets (id, owner_user_id, post_id, kind, status, variants, width, height) values ($1, $2, $3, 'upload', 'ready', $4, 640, 480)", [mediaId, await userIdOf(email), id, JSON.stringify([{ key, width: 640, height: 480, format: 'webp', bytes: 1 }])]);
      const revision = randomUUID();
      await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title, 'Un resumen.', body, format, draft_taxonomy from posts where id = $1", [id, revision]);
      // Old, so it takes no other test's place among the newest posts that lists and related posts show
      await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, last_published_at = now() - interval '10 years', first_published_at = now() - interval '10 years', cover_media_id = $4, cover_alt = 'Un camino' where id = $1", [id, slug, revision, mediaId]);
    });
    await page.goto('/es/blog/escritorio');
    const row = deskRow(page, title).filter({ has: page.locator('img') });
    await expect(row).toHaveCount(1);
    await expect.poll(() => row.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    await fromRow(page, title, es.Desk.copy);
    await expect(page.getByRole('status').getByText(es.Desk.copied)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.copied)).toBe(`${new URL(page.url()).origin}/es/blog/${slug}`);
    // A draft has no address yet, and nothing to take off the blog
    await page.getByRole('button', { name: es.Desk.more.replace('{title}', `Borrador de ${title}`) }).click();
    const entry = (name: string) => page.getByRole('menuitem', { name }).or(page.getByRole('dialog').getByRole('button', { name }));
    await expect(entry(es.Desk.trash)).toBeVisible();
    for (const name of [es.Desk.view, es.Desk.copy, es.Desk.unpublish]) await expect(entry(name)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(entry(es.Desk.trash)).toHaveCount(0);

    await fromRow(page, title, es.Desk.unpublish);
    const question = page.getByRole('dialog', { name: es.Desk.unpublishDialog.title });
    await question.getByRole('button', { name: es.Desk.unpublishDialog.yes }).click();
    await expect(question).toHaveCount(0);
    await expect(row.getByText(es.Desk.status.unpublished)).toBeVisible();
    expect((await postOf(title)).status).toBe('unpublished');
    await fromRow(page, `Borrador de ${title}`, es.Desk.edit);
    await page.waitForURL(`**/escritorio/${draft}`);
  });

  test('the list is a table: it says how long each text is, as the editor does; its headers sort, move and hide its columns, and the browser remembers how it was left', async ({ page, baseURL }, info) => {
    const text = (value: string, ...marks: string[]) => ({ type: 'text', text: value, ...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }) });
    const item = (type: string, ...words: string[]) => ({ type, content: words.map(paragraph) });
    // Seventeen words, each where a count can go wrong: a word half in bold, a line break, a list in a list, a box, a table, a space that does not break, and a rule
    const body = [
      { type: 'paragraph', content: [text('Un rit'), text('mo', 'bold'), text(' propio'), { type: 'hardBreak' }, text('y otro')] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('uno'), { type: 'bulletList', content: [item('listItem', 'dos', 'tres')] }] }] },
      { type: 'horizontalRule' },
      { type: 'callout', content: [paragraph('10\u00a0km   más')] },
      { type: 'table', content: [{ type: 'tableRow', content: [item('tableHeader', 'Hora'), item('tableHeader', 'Lugar')] }, { type: 'tableRow', content: [item('tableCell', 'seis'), item('tableCell', 'la tienda')] }] },
      paragraph('Fin.'),
    ];
    const { title, email } = await openPost(page, info, baseURL, 'cifras', body);
    if (!phone(info)) await expect(page.getByTestId('count')).toContainText('17 palabras');
    await openProperties(page);
    await expect(page.getByLabel(es.Editor.facts.title)).toContainText('17');
    await addPost(email, `Corta de ${title}`, [paragraph('Dos palabras')]);

    await page.goto('/es/blog/escritorio');
    const row = deskRow(page, title).filter({ hasNotText: 'Corta de' });
    await expect(row.locator('[data-column="words"]')).toContainText('17');
    const titles = () => page.locator('[role="cell"][data-column="title"]').allInnerTexts();
    const cells = () => row.locator('[role="cell"]').evaluateAll((all) => all.map((cell) => cell.getAttribute('data-column')));
    const { columns } = es.Desk.look;
    const key = 'ruta-opta.desk-view';
    const kept = () => page.evaluate((name) => localStorage.getItem(name), key);
    // What the browser keeps: one key, with the columns and the sort and not a word of any post
    const keptAsLeft = async () => {
      expect(await page.evaluate(() => Object.keys(localStorage).filter((name) => !name.includes('theme')))).toEqual([key]);
      const text = (await kept()) ?? '';
      expect(Object.keys(JSON.parse(text) as object).toSorted()).toEqual(['columns', 'descending', 'size', 'sort', 'v']);
      expect(text).not.toContain(title);
      expect(text).toMatch(/^[\x20-\x7e]+$/);
    };

    if (phone(info)) {
      // No headers on a phone: one button says what the list is sorted by and opens the order and the fields
      const open = page.getByRole('button', { name: new RegExp(`^${es.Desk.look.title}`) });
      await expect(page.getByRole('columnheader').first()).toBeHidden();
      await open.click();
      await page.getByRole('checkbox', { name: columns.author }).uncheck();
      await page.getByRole('combobox', { name: es.Desk.look.sort }).click();
      await page.getByRole('option', { name: columns.words }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('checkbox')).toHaveCount(0);
      await expect(open).toBeFocused();
      await expect(open).toContainText(columns.words);
      await expect.poll(async () => (await titles())[0]).toBe(title);
      // The address says it, so a reload has it from the server's first answer; and an address that says nothing shows what the browser kept
      for (const address of [page.url(), '/es/blog/escritorio']) {
        await page.goto(address);
        await expect(row).toBeVisible();
        await expect(page).toHaveURL(/orden=-palabras/);
        expect(await cells()).toEqual(['title', 'status', 'words', 'reading', 'updated', 'end']);
        expect((await titles())[0]).toBe(title);
      }
      await keptAsLeft();
      await open.click();
      await page.getByRole('button', { name: es.Desk.look.reset }).click();
      await expect(page).not.toHaveURL(/orden|columnas/);
      expect(await kept()).toBeNull();
      return;
    }

    const header = (name: string) => page.getByRole('columnheader', { name, exact: true });
    const headers = () => page.getByRole('columnheader').evaluateAll((all) => all.map((each) => each.getAttribute('data-column')));
    const grip = (name: string) => page.getByRole('button', { name: es.Desk.look.column.replace('{name}', name), exact: true });
    const more = page.getByRole('button', { name: new RegExp(`^${es.Desk.look.button.split(':')[0]}:`) });
    // An entry of a header's menu: open and still before it is pressed, and gone before anything else is opened, as a menu that is leaving still has its entries
    const choose = async (open: () => Promise<void>, name: string) => {
      await open();
      await expect(page.getByRole('menuitem', { name })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState !== 'finished').length)).toBe(0);
      await page.getByRole('menuitem', { name }).click();
      await expect(page.getByRole('menu')).toHaveCount(0);
    };
    await expect(page.getByRole('button', { name: 'Vista', exact: true })).toHaveCount(0);
    // Moved without a drag, from the header's own menu, which stays open for the next step: the focus is still on the column when it closes, and where it went is said
    await grip(columns.reading).focus();
    await page.keyboard.press('Enter');
    // Mantine puts the focus in the menu a moment after it is drawn, and until then has nowhere to give it back to: no person is that quick, a test is
    await expect(page.locator('[role="menu"]:focus-within')).toBeVisible();
    const left = page.getByRole('menuitem', { name: es.Desk.look.left });
    await left.press('Enter');
    await expect(left).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(grip(columns.reading)).toBeFocused();
    await expect(page.getByRole('status').getByText(`${columns.reading}: columna 2 de 8.`)).toBeAttached();
    // Hidden from the same menu: the focus goes to where it comes back from, which says how many are hidden
    await choose(() => grip(columns.author).click(), es.Desk.look.hide);
    await expect(more).toBeFocused();
    await expect(more).toHaveAccessibleName(/: 5 /);
    await header(columns.words).getByRole('button', { name: columns.words, exact: true }).click();
    await expect(header(columns.words)).toHaveAttribute('aria-sort', 'descending');
    await expect.poll(async () => (await titles())[0]).toBe(title);

    // The same after a reload, from the server's first answer
    await page.reload();
    await expect(row).toBeVisible();
    expect((await titles())[0]).toBe(title);
    expect(await cells()).toEqual(['title', 'status', 'reading', 'words', 'updated', 'label', 'published', 'support', 'end']);
    await keptAsLeft();

    // An address that says nothing about the view shows the one the browser kept, and never the list as it comes first: every table that was in sight is
    // written down, frame by frame, from before the page's own scripts run
    await page.addInitScript(() => {
      const seen = new Set<string>();
      const look = () => {
        const table = document.querySelector('[role="table"]');
        if (table && getComputedStyle(table).visibility !== 'hidden') seen.add([...table.querySelectorAll('[role="columnheader"]')].map((each) => `${each.getAttribute('data-column')}${each.getAttribute('aria-sort') ?? ''}`).join(' '));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      Object.assign(window, { seen });
    });
    await page.goto('/es/blog/escritorio');
    await expect(row).toBeVisible();
    await expect(page).toHaveURL(/orden=-palabras/);
    expect((await titles())[0]).toBe(title);
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual(['title status reading wordsdescending updated label published support end']);
    // The address wins: a link shows what it says, and what the browser kept stays as it was
    const before = await kept();
    await page.goto('/es/blog/escritorio?orden=titulo');
    await expect(header(columns.title)).toHaveAttribute('aria-sort', 'ascending');
    expect(await headers()).toEqual(['title', 'status', 'words', 'reading', 'updated', 'author', 'label', 'published', 'support', 'end']);
    expect(await kept()).toBe(before);

    await header(columns.words).getByRole('button', { name: columns.words, exact: true }).click();
    await header(columns.words).getByRole('button', { name: columns.words, exact: true }).click();
    await expect(header(columns.words)).toHaveAttribute('aria-sort', 'ascending');
    expect((await titles())[0]).toBe(`Corta de ${title}`);
    // And with a drag of the header, which lands where its column has made itself room
    await header(columns.updated).dragTo(header(columns.status), { targetPosition: { x: 8, y: 8 } });
    await expect.poll(headers).toEqual(['title', 'updated', 'status', 'words', 'reading', 'author', 'label', 'published', 'support', 'end']);
    // A hidden column comes back to its place from "Columnas", which also leaves the list as it comes and the browser with nothing
    await choose(() => grip(columns.status).click(), es.Desk.look.hide);
    await more.click();
    await page.getByRole('checkbox', { name: columns.status, exact: true }).check();
    await expect.poll(headers).toEqual(['title', 'updated', 'status', 'words', 'reading', 'author', 'label', 'published', 'support', 'end']);
    await page.getByRole('button', { name: es.Desk.look.reset }).click();
    await expect.poll(headers).toEqual(['title', 'status', 'words', 'reading', 'updated', 'author', 'label', 'published', 'support', 'end']);
    await expect(page).not.toHaveURL(/orden|columnas/);
    expect(await kept()).toBeNull();

    // What was kept is not trusted: a broken text, or a browser that refuses its storage, is the list as it comes
    await page.evaluate((name) => localStorage.setItem(name, '{"v":1,"columns":[["nada",true],'), key);
    await page.goto('/es/blog/escritorio');
    await expect(row).toBeVisible();
    expect(await headers()).toEqual(['title', 'status', 'words', 'reading', 'updated', 'author', 'label', 'published', 'support', 'end']);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const refuse = () => {
        throw new DOMException('refused', 'SecurityError');
      };
      Object.assign(Storage.prototype, { getItem: refuse, setItem: refuse, removeItem: refuse });
    });
    await page.goto('/es/blog/escritorio');
    await expect(row).toBeVisible();
    await header(columns.title).getByRole('button', { name: columns.title, exact: true }).click();
    await expect(header(columns.title)).toHaveAttribute('aria-sort', 'ascending');
    await expect(page).toHaveURL(/orden=titulo/);
    expect(errors).toEqual([]);
  });

  // Many posts at once, for whoever reads them alone. `n` is 1 for the last one edited, an hour before now, and each of the others is an hour older
  const fill = (email: string, name: string, many: number) =>
    withDb((db) =>
      db.query(
        "insert into posts (id, title, body, created_by_id, updated_at, status, draft_taxonomy) select gen_random_uuid(), $2 || ' ' || n, '{\"type\":\"doc\",\"content\":[]}', u.id, now() - n * interval '1 hour', (case when n % 5 = 0 then 'in_review' else 'draft' end)::post_status, jsonb_build_object('authorIds', jsonb_build_array(a.id::text), 'termIds', '[]'::jsonb, 'primaryTopicId', null) from generate_series(1, $3::int) n, users u join authors a on a.user_id = u.id where u.email = $1",
        [email, name, many],
      ),
    );
  const publishAt = (id: string, at: string) =>
    withDb(async (db) => {
      const revision = randomUUID();
      await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title, summary, body, format, draft_taxonomy from posts where id = $1", [id, revision]);
      await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, last_published_at = $4, first_published_at = $4, updated_at = $4 where id = $1", [id, `mesa-${id}`, revision, at]);
    });
  // What is wrong with the headers: one that is not whole in its own cell, that touches the next, or whose name does not share an edge with what is under it
  const wrongHeaders = (page: Page) =>
    page.getByRole('table').evaluate((table) => {
      const headers = [...table.querySelectorAll<HTMLElement>('[role="columnheader"][data-movable]')].map((header) => {
        const controls = [...header.querySelectorAll('button')].map((button) => button.getBoundingClientRect());
        const name = header.querySelector('[data-name]') as HTMLElement;

        return { id: header.dataset.column, end: 'end' in header.dataset, cell: header.getBoundingClientRect(), left: Math.min(...controls.map((box) => box.left)), right: Math.max(...controls.map((box) => box.right)), name: name.getBoundingClientRect(), cut: name.scrollWidth > name.clientWidth + 1 && getComputedStyle(name).display !== 'inline' };
      });
      const under = (id?: string) => [...table.querySelectorAll(`[role="cell"][data-column="${id}"]`)].filter((cell) => cell.textContent);
      const wordsOf = (cell: Element) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const boxes = [...range.getClientRects()].filter((box) => box.width > 0);

        return { left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)) };
      };

      return headers.flatMap(({ id, end, cell, left, right, name, cut }, index) => [
        ...(left < cell.left - 0.5 || right > cell.right + 0.5 ? [`${id}: ${left}-${right} is out of ${cell.left}-${cell.right}`] : []),
        ...(cut ? [`${id} is cut`] : []),
        ...(headers[index + 1] && right >= headers[index + 1].left ? [`${id} touches ${headers[index + 1].id}`] : []),
        ...under(id).flatMap((each) => (Math.abs(each.getBoundingClientRect().left - cell.left) > 0.5 || Math.abs(each.getBoundingClientRect().width - cell.width) > 0.5 ? [`${id}: a cell is not under its header`] : [])),
        ...under(id).flatMap((each) => (Math.abs(end ? wordsOf(each).right - name.right : wordsOf(each).left - name.left) > 1.5 ? [`${id}: ${end ? 'right' : 'left'} edges, ${JSON.stringify(wordsOf(each))} and ${name.left}-${name.right}`] : [])),
      ]);
    });

  test('every header is whole in its own column and shares an edge with what is under it: in two engines, three widths, larger text and after any move', async ({ page, baseURL }, info) => {
    test.skip(phone(info), 'a phone has no headers');
    test.slow();
    const { title, email, id } = await openPost(page, info, baseURL, 'cabeceras', [paragraph('Unas palabras que contar')], 'contributor');
    await fill(email, `Con un nombre largo de ${title}`, 6);
    // Something waits to be published too: the widest state there is
    await publishAt(id, '2016-11-30T10:00:00-05:00');
    await withDb((db) => db.query("update posts set summary = 'Otro resumen.' where id = $1", [id]));
    for (const engine of [chromium, webkit]) {
      const browser = await engine.launch();
      const other = await (await browser.newContext({ baseURL, colorScheme: 'light' })).newPage();
      await enterAs(other, email, baseURL ?? '');
      for (const width of [1024, 1440, 1920]) {
        await other.setViewportSize({ width, height: 900 });
        for (const view of ['', '?columnas=publicada,apoyos,lectura,palabras,editada,estado,etiqueta,autoria', '?columnas=apoyos,-estado,palabras,editada']) {
          await other.goto(`/es/blog/escritorio${view}`);
          await expect(deskRow(other, title).first()).toBeVisible();
          const where = `${engine.name()} at ${width} ${view}`;
          expect(await wrongHeaders(other), where).toEqual([]);
          // The page itself is never wider than the window: what does not fit is reached in the list
          expect(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), where).toBe(true);
        }
        // Text twice as large, with nothing else changed
        await other.goto('/es/blog/escritorio');
        await expect(deskRow(other, title).first()).toBeVisible();
        await other.addStyleTag({ content: '[role="table"] * { font-size: 28px !important; line-height: 1.5 !important; }' });
        expect(await wrongHeaders(other), `${engine.name()} at ${width}, larger text`).toEqual([]);
      }
      const place = (name: string) => other.getByRole('columnheader', { name, exact: true });
      const { columns } = es.Desk.look;
      await other.setViewportSize({ width: 1440, height: 900 });
      await other.goto('/es/blog/escritorio');
      for (const [from, to] of [[columns.words, columns.published], [columns.support, columns.status], [columns.author, columns.words], [columns.status, columns.label]]) {
        await place(from).dragTo(place(to));
        expect(await wrongHeaders(other), `${engine.name()}, ${from} to ${to}`).toEqual([]);
      }
      // All of them on a laptop's screen, with no scroll sideways
      await expect(other.getByRole('columnheader')).toHaveCount(10);
      expect(await other.getByRole('table').evaluate((table) => (table.parentElement as HTMLElement).scrollWidth - (table.parentElement as HTMLElement).clientWidth)).toBe(0);
      await browser.close();
    }
  });

  test('a dragged column moves as one block while the others make it room, lands there, and stays where it was if it had not passed another or with Escape', async ({ page, baseURL }, info) => {
    test.skip(phone(info), 'a phone has no headers');
    const { title, email } = await openPost(page, info, baseURL, 'arrastre');
    await fill(email, title, 40);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/es/blog/escritorio?filas=50');
    await expect(page.getByRole('row')).toHaveCount(42);
    const { columns } = es.Desk.look;
    const header = (name: string) => page.getByRole('columnheader', { name, exact: true });
    const headers = () => page.getByRole('columnheader').evaluateAll((all) => all.map((each) => each.getAttribute('data-column')));
    const came = await headers();
    // Only what is drawn: while the page arrives, React keeps a copy of it that is not
    const lefts = (column: string) => page.locator(`[role="row"]:visible > [data-column="${column}"]`).evaluateAll((all) => all.map((each) => Math.round(each.getBoundingClientRect().left)));
    const boxOf = async (name: string) => {
      const box = await header(name).boundingBox();
      if (!box) throw new Error(`no header ${name}`);

      return box;
    };
    const lift = async (name: string, by: number) => {
      const { x, y, width } = await boxOf(name);
      await page.mouse.move(x + width / 2, y + 12);
      await page.mouse.down();
      await page.mouse.move(x + width / 2 + by, y + 30, { steps: 12 });
    };
    const from = await boxOf(columns.words);
    const [status, reading] = [await lefts('status'), await lefts('reading')];
    // Over the near half of its neighbour, it is still where it is: nothing makes room, and nothing changes
    const near = Math.round((await boxOf(columns.status)).width / 2) - 6;
    await lift(columns.words, -near);
    await expect.poll(async () => (await lefts('words')).every((left) => Math.abs(left - (from.x - near)) <= 1)).toBe(true);
    expect(await lefts('status')).toEqual(status);
    await expect(page.locator('[data-dragged]')).toHaveCount(42);
    await page.mouse.up();
    expect(await headers()).toEqual(came);
    await expect(page).not.toHaveURL(/columnas/);

    // Past the middle of the next one, that one slides into its place, header and cells alike. React draws nothing meanwhile: only attributes change
    const past = Math.round((await boxOf(columns.reading)).width / 2) + 6;
    await page.getByRole('table').evaluate((table) => {
      const kinds = new Set<string>();
      new MutationObserver((all) => all.forEach(({ type, attributeName }) => kinds.add(attributeName ?? type))).observe(table, { subtree: true, childList: true, characterData: true, attributes: true });
      Object.assign(window, { kinds });
    });
    await lift(columns.words, past);
    await expect.poll(async () => (await lefts('reading')).every((left) => Math.abs(left - from.x) <= 1)).toBe(true);
    expect(await page.evaluate(() => [...(window as unknown as { kinds: Set<string> }).kinds].toSorted())).toEqual(['data-dragged', 'data-moving', 'style']);
    await page.keyboard.press('Escape');
    await expect.poll(() => lefts('reading')).toEqual(reading);
    await page.mouse.up();
    expect(await headers()).toEqual(came);
    await expect(page.locator('[data-dragged], [data-moving]')).toHaveCount(0);
    await lift(columns.words, past);
    await page.mouse.up();
    await expect.poll(headers).toEqual(['title', 'status', 'reading', 'words', ...came.slice(4)]);
    await expect(page.locator('[role="cell"][style*="translate"]')).toHaveCount(0);

    // The other button of a Mac's one-button mouse opens a menu: it lifts nothing. A pointer that comes back with no button pressed was let go somewhere else
    const after = await headers();
    await page.keyboard.down('Control');
    await lift(columns.words, past);
    await expect(page.locator('[data-moving]')).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Control');
    await page.keyboard.press('Escape');
    await lift(columns.words, -past);
    await expect(page.locator('[data-moving]')).toHaveCount(1);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, buttons: 0 })));
    await expect(page.locator('[data-moving]')).toHaveCount(0);
    await page.mouse.up();
    expect(await headers()).toEqual(after);
    // The header's menu is not the header: a press that slips on an entry is still a press on it
    await page.getByRole('button', { name: es.Desk.look.column.replace('{name}', columns.words) }).click();
    const entry = page.getByRole('menuitem', { name: es.Desk.look.numbers.ascending });
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState !== 'finished').length)).toBe(0);
    const place = await entry.boundingBox();
    if (!place) throw new Error('no entry');
    await page.mouse.move(place.x + 40, place.y + place.height / 2);
    await page.mouse.down();
    await page.mouse.move(place.x + 52, place.y + place.height / 2, { steps: 4 });
    await expect(page.locator('[data-moving]')).toHaveCount(0);
    await page.mouse.up();
    await expect(header(columns.words)).toHaveAttribute('aria-sort', 'ascending');
    expect(await headers()).toEqual(after);

    // Reduced motion: the others are in their new place at once
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await page.getByRole('table').evaluate((table) => {
      table.setAttribute('data-moving', '');
      const time = getComputedStyle(table.querySelector('[role="cell"]') as Element).transitionDuration;
      table.removeAttribute('data-moving');

      return time;
    })).toBe('0s');

    // In a window with less room, the columns beyond the edge come to the pointer that waits there
    await page.setViewportSize({ width: 1024, height: 768 });
    const { x, y, width } = await boxOf(columns.reading);
    await page.mouse.move(x + width / 2, y + 12);
    await page.mouse.down();
    await page.mouse.move(960, y + 12, { steps: 6 });
    await expect.poll(() => page.getByRole('table').evaluate((table) => { const box = table.parentElement as HTMLElement; return Math.round(box.scrollWidth - box.clientWidth - box.scrollLeft); })).toBe(0);
    await page.mouse.up();
    await expect.poll(async () => (await headers()).at(-2)).toBe('reading');
  });

  test('the list says which posts it shows and of how many; its page and its filter are in the address, and the back button goes through them', async ({ page, baseURL }, info) => {
    const { title, email } = await openPost(page, info, baseURL, 'paginas');
    await fill(email, title, 59);
    await page.goto('/es/blog/escritorio');
    const foot = page.getByText(/^\d+–\d+ de \d+$/).filter({ visible: true });
    const [previous, next] = [es.Desk.pages.previous, es.Desk.pages.next].map((name) => page.getByRole('button', { name, exact: true }));
    const rows = page.getByRole('row').filter({ has: page.getByRole('link') });
    await expect(foot).toHaveText('1–25 de 60');
    await expect(rows).toHaveCount(25);
    await expect(previous).toHaveAttribute('aria-disabled', 'true');
    await next.click();
    await expect(foot).toHaveText('26–50 de 60');
    await next.click();
    await expect(foot).toHaveText('51–60 de 60');
    await expect(rows).toHaveCount(10);
    // At the end the button keeps the focus and does nothing
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).toBeFocused();
    await expect(page).toHaveURL(/[?&]pagina=3/);
    await page.reload();
    await expect(foot).toHaveText('51–60 de 60');
    await page.goBack();
    await expect(foot).toHaveText('26–50 de 60');
    await expect(rows).toHaveCount(25);
    // Another filter, search or order starts from the first page
    await page.getByRole('button', { name: /^En revisión 11$/ }).click();
    await expect(foot).toHaveText('1–11 de 11');
    await expect(page).toHaveURL(/mostrar=en-revision/);
    await expect(page).not.toHaveURL(/pagina/);
    await expect(next).toHaveCount(0);
    await page.reload();
    await expect(foot).toHaveText('1–11 de 11');
    await expect(page.getByRole('button', { name: /^En revisión 11$/ })).toHaveAttribute('aria-pressed', 'true');
    await page.goBack();
    await expect(foot).toHaveText('26–50 de 60');
    const search = page.getByRole('searchbox', { name: es.Desk.search });
    await search.fill(`${title} 1`);
    await expect(foot).toHaveText('1–11 de 11');
    // What is searched may be a name: the address does not say it, nor a page of it
    expect(new URL(page.url()).search).toBe('');
    await search.fill('');
    await next.click();
    await expect(foot).toHaveText('26–50 de 60');

    if (phone(info)) {
      // The figures and the two arrows, thumb-sized, and the next page is read from its first post
      await expect(page.getByRole('combobox', { name: es.Desk.pages.size })).toBeHidden();
      for (const button of [previous, next]) expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await expect(rows.first()).toBeInViewport();
      return;
    }
    await page.getByRole('columnheader', { name: es.Desk.look.columns.title, exact: true }).getByRole('button', { name: es.Desk.look.columns.title, exact: true }).click();
    await expect(foot).toHaveText('1–25 de 60');
    await expect(page).not.toHaveURL(/pagina/);
    await next.click();
    await page.getByRole('combobox', { name: es.Desk.pages.size }).click();
    await page.getByRole('option', { name: '50' }).click();
    await expect(foot).toHaveText('1–50 de 60');
    // The size is a way of looking at the list: it is remembered, and the columns nobody chose are not said
    await page.goto('/es/blog/escritorio');
    await expect(foot).toHaveText('1–50 de 60');
    await expect(page).toHaveURL(/filas=50/);
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ruta-opta.desk-view') ?? ''))).toEqual({ v: 2, sort: 'title', descending: false, size: 50 });
  });

  test('the edge between two headers sets the width of the first one, live and never under what it needs; a double click, the menu and the reset give it back', async ({ page, baseURL }, info) => {
    test.skip(phone(info), 'a phone has no headers');
    const { title, email } = await openPost(page, info, baseURL, 'anchos');
    await fill(email, title, 40);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/es/blog/escritorio');
    await expect(deskRow(page, title).first()).toBeVisible();
    const look = es.Desk.look;
    const header = (name: string) => page.getByRole('columnheader', { name, exact: true });
    const edge = (name: string) => header(name).locator('[data-edge]');
    const boxes = () => page.getByRole('columnheader').evaluateAll((all) => Object.fromEntries(all.map((each) => [each.getAttribute('data-column'), Math.round(each.getBoundingClientRect().width)])));
    const kept = () => page.evaluate(() => (JSON.parse(localStorage.getItem('ruta-opta.desk-view') ?? '{}') as { widths?: unknown }).widths);
    const hold = async (name: string, by: number) => {
      // The columns slide to their place when an edge is let go: where this one is now is not where it will be
      await expect.poll(() => page.getByRole('table').evaluate((table) => table.getAnimations({ subtree: true }).length)).toBe(0);
      const box = await edge(name).boundingBox();
      if (!box) throw new Error(`no edge ${name}`);
      const x = box.x + box.width / 2;
      await page.mouse.move(x, box.y + 12);
      await page.mouse.down();
      await page.mouse.move(x + by, box.y + 30, { steps: 10 });

      return x + by;
    };
    const usual = await boxes();

    // Under the pointer, header and cells alike. Nothing is drawn again but a name that is no longer cut, which stops being a stop of the Tab key
    await page.getByRole('table').evaluate((table) => {
      const kinds = new Set<string>();
      new MutationObserver((all) => all.forEach(({ type, attributeName }) => kinds.add(attributeName ?? type))).observe(table, { subtree: true, childList: true, characterData: true, attributes: true });
      Object.assign(window, { kinds });
    });
    const x = await hold(look.columns.author, 80);
    expect(await page.evaluate(() => [...(window as unknown as { kinds: Set<string> }).kinds].filter((kind) => !['data-sizing', 'data-sized', 'style', 'tabindex'].includes(kind)))).toEqual([]);
    const rights = await page.locator('[role="row"]:visible > [data-column="author"]').evaluateAll((all) => [...new Set(all.map((each) => Math.round(each.getBoundingClientRect().right)))]);
    expect(rights).toHaveLength(1);
    expect(Math.abs(rights[0] - x)).toBeLessThanOrEqual(1);
    // Escape gives up, and nothing is remembered
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await boxes()).toEqual(usual);
    expect(await kept()).toBeUndefined();
    // It neither sorts nor moves
    await expect(page).not.toHaveURL(/columnas|orden/);

    await hold(look.columns.author, 80);
    await page.mouse.up();
    expect((await boxes()).author).toBe(usual.author + 80);
    expect(await kept()).toEqual({ author: usual.author + 80 });
    await expect(page.locator('[data-sizing]')).toHaveCount(0);
    expect(new URL(page.url()).search).toBe('');
    // As narrow as somebody wants, the header stays whole and the states too
    for (const name of [look.columns.words, look.columns.status]) {
      await hold(name, -400);
      await page.mouse.up();
    }
    await expect.poll(() => wrongHeaders(page)).toEqual([]);
    // They were as narrow as that already: what changes nothing is not kept
    expect(await kept()).toEqual({ author: usual.author + 80 });
    await hold(look.columns.label, 40);
    await page.mouse.up();
    const own = await boxes();

    // A reload finds the widths, and so does a link with its own columns, which does not carry them: seen once, already so
    await page.addInitScript(() => {
      const seen = new Set<number>();
      const look = () => {
        const cell = document.querySelector('[role="columnheader"][data-column="author"]');
        if (cell?.checkVisibility({ visibilityProperty: true })) seen.add(Math.round(cell.getBoundingClientRect().width));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      Object.assign(window, { seen });
    });
    for (const query of ['', '?columnas=autoria,estado,palabras']) {
      await page.goto(`/es/blog/escritorio${query}`);
      await expect(deskRow(page, title).first()).toBeVisible();
      await expect.poll(async () => (await boxes()).author).toBe(own.author);
      expect(await page.evaluate(() => [...(window as unknown as { seen: Set<number> }).seen]), query).toEqual([own.author]);
    }
    await page.goto('/es/blog/escritorio');
    await edge(look.columns.author).dblclick();
    await expect.poll(async () => Object.keys((await kept()) ?? {}).toSorted()).toEqual(['label']);

    // Without a pointer: the menu stays open while it is pressed, and says the width
    const menuOf = (name: string) => page.getByRole('button', { name: look.column.replace('{name}', name) });
    const before = (await boxes()).label;
    await menuOf(look.columns.label).focus();
    await page.keyboard.press('Enter');
    const wider = page.getByRole('menuitem', { name: look.wider });
    await wider.press('Enter');
    await wider.press('Enter');
    expect((await boxes()).label).toBe(before + 48);
    await expect(page.getByText(look.sized.replace('{name}', look.columns.label).replace('{width}', String(before + 48)))).toBeAttached();
    await page.getByRole('menuitem', { name: look.free }).press('Enter');
    await expect(menuOf(look.columns.label)).toBeFocused();
    expect(await kept()).toBeUndefined();
    // The title has it too
    await page.getByRole('button', { name: look.titleColumn }).click();
    const titleMenu = page.getByRole('menu', { name: look.titleColumn });
    await expect(titleMenu.getByRole('menuitem', { name: look.narrower })).toBeDisabled();
    await titleMenu.getByRole('menuitem', { name: look.wider }).click();
    expect((await boxes()).title).toBeGreaterThanOrEqual(usual.title + 24);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: new RegExp(`^${es.Desk.look.button.split(':')[0]}:`) }).click();
    await page.getByRole('button', { name: look.reset }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    expect(await boxes()).toEqual(usual);
    expect(await page.evaluate(() => localStorage.getItem('ruta-opta.desk-view'))).toBeNull();

    // A column grows up to half the list. There the menu says so, and the focus stays where it was
    const half = await page.getByRole('table').evaluate((table) => Math.floor((table.parentElement as HTMLElement).clientWidth / 2));
    await hold(look.columns.author, half - usual.author - 10);
    await page.mouse.up();
    await menuOf(look.columns.author).focus();
    await page.keyboard.press('Enter');
    await expect(wider).toBeEnabled();
    await wider.press('Enter');
    expect(Math.abs((await boxes()).author - half)).toBeLessThanOrEqual(1);
    await expect(wider).toBeDisabled();
    await expect(wider).toBeFocused();
    await page.keyboard.press('Escape');
    // A title that has more than that already, with few columns beside it, does not jump, and what changes nothing is not kept
    await page.evaluate(() => localStorage.clear());
    await page.goto('/es/blog/escritorio?columnas=estado');
    await expect(deskRow(page, title).first()).toBeVisible();
    const alone = await boxes();
    expect(alone.title).toBeGreaterThan(half);
    await hold(look.columns.title, 6);
    expect((await boxes()).title).toBe(alone.title);
    await page.mouse.up();
    expect(await boxes()).toEqual(alone);
    expect(await kept()).toBeUndefined();
    await page.getByRole('button', { name: look.titleColumn }).click();
    for (const name of [look.wider, look.narrower]) await expect(titleMenu.getByRole('menuitem', { name })).toBeDisabled();
  });

  test('on a desktop the desk is the window: only the rows scroll, and what is over and under them stays; the widths do not depend on the page, the filter, the search or the order', async ({ page, baseURL }, info) => {
    test.skip(phone(info), 'a phone scrolls its page');
    const { title, email } = await openPost(page, info, baseURL, 'ventana');
    await fill(email, title, 59);
    await withDb(async (db) => {
      const { rows } = await db.query("insert into authors (id, handle, display_name) values (gen_random_uuid(), 'v' || substr(md5(random()::text), 1, 12), 'María Fernanda Castiblanco Rodríguez de la Hoz') returning id");
      // The widest of everything is on the last page alone
      await db.query("update posts set draft_taxonomy = jsonb_set(draft_taxonomy, '{authorIds}', draft_taxonomy -> 'authorIds' || jsonb_build_array($2::text)) where title = $1", [`${title} 59`, rows[0].id]);
    });
    for (const [width, height] of [[1024, 768], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      // Columns somebody chose: until then, each filter has its own
      await page.goto('/es/blog/escritorio?columnas=estado,palabras,lectura,editada,autoria,etiqueta,publicada,apoyos');
      const foot = page.getByText(/^\d+–\d+ de \d+$/).filter({ visible: true });
      await expect(foot).toHaveText('1–25 de 60');
      const list = page.getByRole('table').locator('..');
      const box = await list.boundingBox();
      expect(box?.width, 'the width of the window').toBeGreaterThan(width - 2 * 24 - 1);
      expect(box?.height, 'most of its height').toBeGreaterThan(height * 0.72);
      const over = () => Promise.all([page.getByRole('navigation', { name: es.Desk.title }), page.getByRole('searchbox'), page.getByRole('columnheader').first(), foot].map(async (each) => Math.round((await each.boundingBox())?.y ?? -1)));
      const before = await over();
      await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
      expect(await over()).toEqual(before);
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
      // The focus that goes back up stops under the headers, never behind them (WCAG 2.4.11)
      const links = page.getByRole('cell').getByRole('link');
      await links.last().focus();
      // Two stops in each row, its title and its menu: fifteen rows up, which is past the first in sight
      for (let index = 0; index < 30; index += 1) await page.keyboard.press('Shift+Tab');
      const hidden = await page.evaluate(() => {
        const box = (document.activeElement as Element).getBoundingClientRect();
        const head = (document.querySelector('[role="columnheader"]') as Element).getBoundingClientRect();

        return { inRow: document.activeElement?.closest('[role="cell"]') !== null, under: box.top < head.bottom - 1 };
      });
      expect(hidden).toEqual({ inRow: true, under: false });

      const widths = () => page.getByRole('columnheader').evaluateAll((all) => all.map((each) => Math.round(each.getBoundingClientRect().width)));
      const steady = await widths();
      const next = page.getByRole('button', { name: es.Desk.pages.next, exact: true });
      await next.click();
      expect(await widths()).toEqual(steady);
      await next.click();
      await expect(foot).toHaveText('51–60 de 60');
      expect(await widths()).toEqual(steady);
      await page.getByRole('button', { name: /^En revisión/ }).click();
      expect(await widths()).toEqual(steady);
      await page.getByRole('searchbox').fill(`${title} 5`);
      expect(await widths()).toEqual(steady);
    }
    // Forced colours have no surfaces: the filter that is on is told by a line
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(page.getByRole('button', { name: /^En revisión/ })).toHaveCSS('text-decoration-line', 'underline');
    await expect(page.getByRole('button', { name: /^Todas/ })).toHaveCSS('text-decoration-line', 'none');
    await page.emulateMedia({ forcedColors: 'none' });
    // A window too short for that, as a phone on its side: the page scrolls
    await page.setViewportSize({ width: 852, height: 393 });
    await page.goto('/es/blog/escritorio');
    await expect(page.getByRole('table')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);
    // There, and at 200% of a laptop's screen, the focus that goes back up never stops behind the bar either
    for (const [width, height] of [[1100, 450], [720, 450]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/es/blog/escritorio');
      await page.getByRole('cell').getByRole('link').last().focus();
      const behind: string[] = [];
      for (let index = 0; index < 60; index += 1) {
        await page.keyboard.press('Shift+Tab');
        const hidden = await page.evaluate(() => {
          const [focused, bar] = [document.activeElement as HTMLElement, document.querySelector('header') as HTMLElement];

          return focused !== document.body && !bar.contains(focused) && focused.getBoundingClientRect().top < bar.getBoundingClientRect().bottom - 1 ? focused.outerHTML.slice(0, 80) : null;
        });
        if (hidden) behind.push(hidden);
      }
      expect(behind, `${width} by ${height}`).toEqual([]);
    }
  });

  test('a date is said the way it is read, in the zone of the blog and the same in the server and the browser; what is cut or short says the whole by pointer and by keyboard, and no date is a stop of the Tab key', async ({ page, baseURL, browser }, info) => {
    const { title, email } = await openPost(page, info, baseURL, 'fechas');
    const long = `${title}: ${'una historia que no cabe en dos líneas de ninguna columna '.repeat(4)}`.trim();
    const near = await addPost(email, long);
    const old = await addPost(email, `Antigua de ${title}`);
    const last = await addPost(email, `Ayer de ${title}`);
    await withDb((db) => db.query("update posts set updated_at = (date_trunc('day', now() at time zone 'America/Bogota') - interval '2 hours') at time zone 'America/Bogota' where id = $1", [last]));
    await withDb((db) => db.query("update posts set updated_at = now() - interval '5 minutes 10 seconds' where id = $1", [near]));
    await publishAt(old, '2016-12-31T21:00:00-05:00');
    // A machine that is on another day: its own zone changes nothing, and React finds what the server drew
    const other = await (await browser.newContext({ ...info.project.use, baseURL, timezoneId: 'Asia/Tokyo' })).newPage();
    const errors: string[] = [];
    other.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    other.on('pageerror', (error) => errors.push(error.message));
    await enterAs(other, email, baseURL ?? '');
    await other.goto('/es/blog/escritorio');
    const row = (name: string) => deskRow(other, name);
    await expect(row(long).locator('[data-column="updated"]')).toHaveText('hace 5 min');
    await expect(row(`Ayer de ${title}`).locator('[data-column="updated"]')).toHaveText('ayer');
    await expect(row(`Antigua de ${title}`).locator('[data-column="updated"]')).toHaveText('31 dic 2016');
    await expect(row(`Antigua de ${title}`).locator('[data-column="published"] time')).toHaveText('31 dic 2016');
    expect(errors).toEqual([]);

    const tip = other.getByRole('tooltip');
    const date = row(`Antigua de ${title}`).locator('[data-column="updated"] time');
    await row(`Antigua de ${title}`).getByRole('link').focus();
    await expect(tip).toHaveCount(0);
    // From the title to the row's menu, which says the dates whole
    await other.keyboard.press('Tab');
    const more = row(`Antigua de ${title}`).getByRole('button', { name: es.Desk.more.replace('{title}', `Antigua de ${title}`) });
    await expect(more).toBeFocused();
    await other.keyboard.press('Enter');
    const menu = other.getByRole(phone(info) ? 'dialog' : 'menu', { name: es.Desk.more.replace('{title}', `Antigua de ${title}`) });
    for (const name of [es.Desk.look.columns.updated, es.Desk.look.columns.published]) await expect(menu.getByText(new RegExp(`${name}: .*31 de diciembre de 2016.*21:00`))).toBeVisible();
    if (!phone(info)) await expect(menu).toHaveAccessibleDescription(/31 de diciembre de 2016/);
    await other.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    if (!phone(info)) {
      await date.hover();
      await expect(tip).toContainText('31 de diciembre de 2016');
      await expect(tip).toContainText('21:00');
      await other.mouse.move(0, 0);
      await expect(tip).toHaveCount(0);
      await row(long).getByRole('link').hover();
      await expect(tip).toHaveText(long);
      await other.mouse.move(0, 0);
      await expect(tip).toHaveCount(0);
      // Whole, it is no stop of the Tab key and has nothing more to say
      const author = row(long).locator('[data-column="author"] span').first();
      await expect(author).toHaveText('Persona de Prueba');
      expect(await author.evaluate((element) => ({ cut: element.scrollWidth > element.clientWidth + 1, stop: (element as HTMLElement).tabIndex >= 0 }))).toEqual({ cut: false, stop: false });
    }
    await other.context().close();
  });

  test('a kept view never leaves the list hidden: without the page\'s scripts it is shown as the server drew it', async ({ page, baseURL }, info) => {
    const { title } = await openPost(page, info, baseURL, 'sin-scripts');
    await page.evaluate(() => localStorage.setItem('ruta-opta.desk-view', '{}'));
    await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
    await page.goto('/es/blog/escritorio');
    await expect(deskRow(page, title).getByRole('link', { name: title })).toBeVisible({ timeout: 10_000 });
  });

  test('a published post says that it has something its readers do not see yet, and stops saying it when it has not', async ({ page, baseURL }, info) => {
    const { id, title } = await openPost(page, info, baseURL, 'pendiente', undefined, 'editor');
    await withDb(async (db) => {
      const revision = randomUUID();
      await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title, summary, body, format, draft_taxonomy from posts where id = $1", [id, revision]);
      // Old, so it takes no other test's place among the newest posts that lists and related posts show
      await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, last_published_at = now() - interval '10 years', first_published_at = now() - interval '10 years' where id = $1", [id, `pendiente-${id}`, revision]);
    });
    const waits = deskRow(page, title).getByText(es.Desk.status.changed, { exact: true });
    await page.goto('/es/blog/escritorio');
    await expect(deskRow(page, title).getByText(es.Desk.status.published, { exact: true })).toBeVisible();
    await expect(waits).toHaveCount(0);
    await withDb((db) => db.query('update posts set body = $2 where id = $1', [id, JSON.stringify({ type: 'doc', content: [paragraph('Otro texto.')] })]));
    await page.reload();
    await expect(waits).toBeVisible();
    // It takes the place of the other, and the whole of it is heard, in the row's menu and, with a pointer, over the pill
    await expect(deskRow(page, title).locator('[data-status]')).toHaveCount(1);
    await expect(deskRow(page, title).getByRole('cell', { name: es.Desk.changedWhole })).toBeVisible();
    if (!phone(info)) {
      await waits.hover();
      await expect(page.getByRole('tooltip')).toHaveText(es.Desk.changedWhole);
      await page.mouse.move(0, 0);
    }
    const more = es.Desk.more.replace('{title}', title);
    await page.getByRole('button', { name: more, exact: true }).click();
    await expect(page.getByRole(phone(info) ? 'dialog' : 'menu', { name: more })).toContainText(es.Desk.changedWhole);
  });

  test('one pill in each row, whatever the state: no row is taller for it, and the pills are all as far from the next', async ({ page, baseURL }, info) => {
    const { id, title, email } = await openPost(page, info, baseURL, 'ritmo');
    await withDb((db) => db.query('delete from posts where id = $1', [id]));
    const text = (word: string) => [paragraph(`${'palabra '.repeat(1095)}${word}`)];
    const states = ['published', 'changed', 'changed', 'draft', 'in_review', 'unpublished', 'published'] as const;
    for (const [index, state] of states.entries()) {
      const post = await addPost(email, `${title} ${index}`, text('una'));
      const at = `2020-05-${20 - index}T10:00:00-05:00`;
      if (state === 'published' || state === 'changed') await publishAt(post, at);
      else await withDb((db) => db.query('update posts set status = $2, updated_at = $3 where id = $1', [post, state, at]));
      if (state === 'changed') await withDb((db) => db.query('update posts set body = $2 where id = $1', [post, JSON.stringify({ type: 'doc', content: text('otra') })]));
    }
    await page.goto('/es/blog/escritorio');
    const rows = page.getByRole('row').filter({ has: page.getByRole('link') });
    for (const width of phone(info) ? [320, 360, 375, 390, 430] : [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(rows).toHaveCount(states.length);
      const seen = await rows.evaluateAll((all) =>
        all.map((row) => {
          const pills = [...row.querySelectorAll('[data-status]')].map((pill) => pill.getBoundingClientRect());

          return { pills: pills.length, top: pills[0].top, bottom: pills[0].bottom, wide: pills[0].width, height: Math.round(row.getBoundingClientRect().height), words: Math.round(row.querySelector('[data-column="words"]')?.getBoundingClientRect().left ?? 0), cell: row.querySelector('[data-column="status"]')?.getBoundingClientRect().width ?? 0 };
        }),
      );
      expect(seen.map(({ pills }) => pills), `one pill at ${width}`).toEqual(states.map(() => 1));
      expect(new Set(seen.map(({ height }) => height)).size, `one height at ${width}: ${seen.map(({ height }) => height).join()}`).toBe(1);
      const gaps = seen.slice(1).map(({ top }, index) => Math.round(top - seen[index].bottom));
      expect(Math.max(...gaps) - Math.min(...gaps), `the same gap at ${width}: ${gaps.join()}`).toBeLessThanOrEqual(1);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(24);
      expect(new Set(seen.map(({ words }) => words)).size, `what follows the state starts at one edge at ${width}`).toBe(1);
      // The column is as wide as its longest pill, or as its header, and no more
      if (!phone(info)) {
        const header = await page.getByRole('columnheader', { name: es.Desk.look.columns.status, exact: true }).evaluate((each) => [...each.children].filter((child) => !child.hasAttribute('data-edge')).reduce((sum, child) => sum + child.getBoundingClientRect().width, 0));
        expect(seen[0].cell, `the column at ${width}`).toBeLessThanOrEqual(Math.max(header, ...seen.map(({ wide }) => wide)) + 24);
      }
    }
  });

  test('one list with tabs, counts and a search; an editor sees every post, a contributor their own; the trash can be undone and empties itself after 30 days', async ({ page, request }, info) => {
    const boss = address(info, 'boss');
    await makeWriter(boss, 'contributor', 'Someone Else');
    const theirs = `Ajena ${info.project.name}`;
    await addPost(boss, theirs);
    const { email } = await arrive(page, info, 'looker', 'contributor', '/es/blog/escritorio');
    await expect(page.getByRole('main').getByText(es.Desk.empty).filter({ visible: true })).toBeVisible();
    const mine = `Mía de Ñame ${info.project.name}`;
    const id = await addPost(email, mine);
    await page.reload();
    await expect(deskRow(page, mine)).toBeVisible();
    await expect(page.getByText(theirs)).toHaveCount(0);

    await page.getByRole('button', { name: /^En revisión 0$/ }).click();
    await expect(page.getByRole('main').getByText(es.Desk.nothing).filter({ visible: true })).toBeVisible();
    await page.getByRole('button', { name: /^Borradores 1$/ }).click();
    await page.getByRole('searchbox', { name: es.Desk.search }).fill('name');
    await expect(deskRow(page, mine)).toBeVisible();
    await page.getByRole('searchbox', { name: es.Desk.search }).fill('otra cosa');
    await expect(page.getByRole('main').getByText(es.Desk.nothing).filter({ visible: true })).toBeVisible();
    await page.getByRole('searchbox', { name: es.Desk.search }).fill('');

    // To the trash from the list, and back
    await fromRow(page, mine, es.Desk.trash);
    await expect(deskRow(page, mine)).toHaveCount(0);
    expect((await postOf(mine)).deleted_at).not.toBeNull();
    await expect(page.getByRole('status').getByRole('button', { name: es.Desk.undo })).toBeFocused();
    await page.getByRole('status').getByRole('button', { name: es.Desk.undo }).click();
    await expect(deskRow(page, mine)).toBeVisible();
    // Back in the same list, not in the first page of everything
    await expect(page).toHaveURL(/[?&]mostrar=borradores/);
    await expect(page.getByRole('button', { name: /^Borradores 1$/ })).toHaveAttribute('aria-pressed', 'true');
    // From the post's own screen: the desk offers the same
    await page.goto(`/es/blog/escritorio/${id}`);
    await fromMore(page, es.Editor.actions.trash);
    await page.waitForURL('**/es/blog/escritorio?deshacer=*');
    await page.getByRole('status').getByRole('button', { name: es.Desk.undo }).click();
    await expect(deskRow(page, mine)).toBeVisible();
    await expect(page).not.toHaveURL(/deshacer/);
    await fromRow(page, mine, es.Desk.trash);
    await expect(page.getByRole('status').getByRole('button', { name: es.Desk.undo })).toBeVisible();
    await page.getByRole('button', { name: /^Papelera 1$/ }).click();
    await expect(page.getByRole('button', { name: es.Desk.restoreLabel.replace('{title}', mine) })).toBeVisible();

    // The scheduled run leaves it alone until its time is over, and then deletes it with its picture
    const mediaId = randomUUID();
    const key = `staged/${mediaId}/640.webp`;
    await withDb(async (db) => {
      await db.query("insert into media_assets (id, owner_user_id, post_id, kind, status, variants, width, height) values ($1, $2, $3, 'upload', 'ready', $4, 640, 480)", [mediaId, await userIdOf(email), id, JSON.stringify([{ key, width: 640, height: 480, format: 'webp', bytes: 1 }])]);
    });
    mkdirSync(join(standInDir, 'storage', 'staged', mediaId), { recursive: true });
    writeFileSync(join(standInDir, 'storage', key), 'x');
    const run = () => request.post('/api/media-cleanup', { headers: { authorization: `Bearer ${cleanupToken}` } });
    expect((await run()).ok()).toBe(true);
    expect(await postOf(mine)).toBeTruthy();
    await withDb((db) => db.query("update posts set deleted_at = now() - interval '31 days' where id = $1", [id]));
    expect((await run()).ok()).toBe(true);
    expect(await postOf(mine)).toBeUndefined();
    expect(existsSync(join(standInDir, 'storage', key))).toBe(false);
  });

  test('a post is returned with a note, which the writer finds on the sheet', async ({ browser, baseURL, page }, info) => {
    const writer = address(info, 'author');
    await makeWriter(writer, 'contributor', 'author');
    const title = `Devuelta ${info.project.name}`;
    const id = await addPost(writer, title);
    await withDb(async (db) => {
      await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'submitted', title, 'x', body, format, draft_taxonomy from posts where id = $1", [id, randomUUID()]);
      await db.query("update posts set status = 'in_review' where id = $1", [id]);
    });
    await arrive(page, info, 'reviewer', 'editor', '/es/blog/escritorio');
    await page.getByRole('button', { name: /^En revisión/ }).click();
    await deskRow(page, title).getByRole('link').click();
    await sendBack(page);
    const dialog = page.getByRole('dialog', { name: es.Editor.review.returnTitle });
    await dialog.getByRole('textbox', { name: es.Editor.review.note }).fill('Falta contar quién habla.');
    await dialog.getByRole('button', { name: es.Editor.review.send }).click();
    await page.waitForURL('**/es/blog/escritorio');
    expect(await postOf(title)).toMatchObject({ status: 'draft' });

    const back = await newVisitor(browser, info, baseURL ?? '');
    await enterAs(back.page, writer, baseURL ?? '');
    await back.page.goto(`/es/blog/escritorio/${id}`);
    await expect(back.page.getByRole('complementary', { name: es.Editor.returned }).getByText('Falta contar quién habla.')).toBeVisible();
    await back.context.close();
  });
});

test.describe('the team', () => {
  test('an admin changes a role and takes someone off the team; the last admin stays; an invitation can be cancelled', async ({ page, baseURL }, info) => {
    const boss = `${info.project.name}-team-boss@example.test`;
    const mate = `${info.project.name}-team-mate@example.test`;
    await makeWriter(boss, 'admin', `Jefa ${info.project.name}`);
    await makeWriter(mate, 'contributor', `Colega ${info.project.name}`);
    await enterAs(page, boss, baseURL ?? '');
    await page.goto('/es/blog/escritorio/equipo');
    // Forced colours paint what is transparent: only the section one is in has a line
    await page.emulateMedia({ forcedColors: 'active' });
    const sections = page.getByRole('navigation', { name: es.Desk.title }).getByRole('link');
    await expect(sections).toHaveCount(3);
    const lines = await sections.evaluateAll((links) => links.map((link) => ({ current: link.hasAttribute('aria-current'), line: Number.parseFloat(getComputedStyle(link).borderBlockEndWidth) > 0 })));
    expect(lines).toEqual([{ current: false, line: false }, { current: false, line: false }, { current: true, line: true }]);
    await page.emulateMedia({ forcedColors: 'none' });
    const roleOf = (email: string) => withDb(async (db) => (await db.query('select role from users where email = $1', [email])).rows[0].role as string);

    await page.getByRole('combobox', { name: es.Team.roleOf.replace('{name}', `Colega ${info.project.name}`) }).click();
    await page.getByRole('option', { name: es.Team.roles.editor }).click();
    await expect.poll(() => roleOf(mate)).toBe('editor');
    await page.getByRole('button', { name: es.Team.removeLabel.replace('{name}', `Colega ${info.project.name}`) }).click();
    await page.getByRole('dialog').getByRole('button', { name: es.Team.removeConfirm }).click();
    await expect(page.getByText(`Colega ${info.project.name}`)).toHaveCount(0);
    expect(await roleOf(mate)).toBe('reader');

    const invited = `${info.project.name}-cancelled@example.test`;
    await page.getByRole('textbox', { name: es.Team.form.email }).fill(invited);
    await page.getByRole('button', { name: es.Team.form.submit }).click();
    await page.getByRole('button', { name: es.Team.list.cancelLabel.replace('{email}', invited) }).click();
    await expect(page.getByRole('button', { name: es.Team.list.cancelLabel.replace('{email}', invited) })).toHaveCount(0);
    await withDb(async (db) => expect((await db.query('select revoked_at is not null as closed from invites where email = $1', [invited])).rows).toEqual([{ closed: true }]));
  });
});

test.describe('without a mouse, and for everyone', () => {
  test('write, format, link and publish with the keyboard alone', async ({ page }, info) => {
    test.skip(phone(info), 'a keyboard is a desktop matter');
    const { email } = await arrive(page, info, 'keyboard', 'editor');
    const title = 'Solo con el teclado';
    await expect(titleOf(page)).toBeFocused();
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
    await page.keyboard.type('/lis');
    await expect(page.getByRole('option', { name: es.Editor.blocks.bullets, exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Primer punto');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Visita ');
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('textbox', { name: es.Editor.link.label })).toBeFocused();
    await page.keyboard.type('rutaopta.org/es');
    await page.keyboard.press('Enter');
    await expect(bodyOf(page).getByRole('link', { name: 'rutaopta.org/es' })).toHaveAttribute('href', 'https://rutaopta.org/es');
    await expect(bodyOf(page)).toBeFocused();
    await page.keyboard.type(' y ');
    await page.keyboard.press('ControlOrMeta+i');
    await page.keyboard.type('cuéntalo');
    // The toolbar is always there, one key away, and Escape goes back to the text
    await page.keyboard.press('Alt+F10');
    await expect(page.getByRole('toolbar', { name: es.Editor.tools.label }).locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(bodyOf(page)).toBeFocused();
    await saved(page);

    const reach = async (name: string, key = 'Shift+Tab') => {
      for (let step = 0; step < 40; step++) {
        await page.keyboard.press(key);
        if ((await page.evaluate(() => document.activeElement?.textContent)) === name) return;
      }
      throw new Error(`the keyboard never reached ${name}`);
    };
    await reach(es.Editor.actions.publish);
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: es.Editor.publish.titles.publish });
    await expect(dialog.getByRole('button', { name: es.Editor.publish.confirm.publish })).toBeFocused();
    await expect(dialog.getByRole('img', { name: es.Editor.publish.card })).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Enter');
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive, { timeout: 30_000 });
    await withDb(async (db) => {
      const row = (await db.query("select r.summary, r.body::text as body, p.slug from posts p join post_revisions r on r.id = p.published_revision_id join users u on u.id = p.created_by_id where u.email = $1", [email])).rows[0];
      expect(row).toMatchObject({ slug: 'solo-con-el-teclado', summary: 'Visita rutaopta.org/es y cuéntalo' });
      expect(row.body).toContain('bulletList');
    });
  });

  // axe on every screen of the desk, in light and dark, with a picture of each at 1440 (or 390 on the phone project) for a look after the run
  const screens = async (browser: Browser, info: TestInfo, base: string, colorScheme: 'light' | 'dark') => {
    const context = await browser.newContext({ ...info.project.use, ...(phone(info) ? {} : { viewport: { width: 1440, height: 900 } }), deviceScaleFactor: 2, colorScheme, baseURL: base });
    await serveMedia(context, base);

    return context.newPage();
  };
  for (const scheme of ['light', 'dark'] as const) {
    test(`every screen of the desk passes axe and fits the width, ${scheme}`, async ({ browser, baseURL }, info) => {
      test.slow();
      const base = baseURL ?? '';
      const email = `${info.project.name}-axe-${scheme}@example.test`;
      await makeWriter(email, 'admin', 'Ana Muñoz');
      const page = await screens(browser, info, base, scheme);
      await enterAs(page, email, base);
      const check = async (name: string) => {
        await page.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' });
        expect((await wcagViolations(page)).map(({ id, nodes }) => [id, nodes.map((node) => node.target.join(' '))]), name).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} fits`).toBe(true);
      };
      const heading = { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'El camino' }] };
      const draft = await addPost(email, 'Rutas de regreso a la escuela', [paragraph('Cada mañana, un grupo de estudiantes recorre dos kilómetros por la ladera.'), heading as never, paragraph('Lo hacen juntos.')]);
      const sent = await addPost(email, 'Lo que cuenta el río');
      await withDb(async (db) => {
        await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'submitted', title, 'Un resumen.', body, format, draft_taxonomy from posts where id = $1", [sent, randomUUID()]);
        await db.query("update posts set status = 'in_review' where id = $1", [sent]);
      });

      await page.goto('/es/blog/escritorio');
      await expect(page.getByRole('link', { name: 'Lo que cuenta el río' }).first()).toBeVisible();
      await check('desk');
      await page.goto('/es/blog/escritorio/etiquetas');
      await expect(page.getByRole('heading', { level: 1, name: es.Labels.title })).toBeVisible();
      await check('labels');
      await page.goto('/es/blog/escritorio/equipo');
      await expect(page.getByRole('heading', { level: 1, name: es.Team.title })).toBeVisible();
      await check('team');
      await page.goto(blank);
      await expect(titleOf(page)).toBeFocused();
      await check('blank-sheet');
      await page.goto(`/es/blog/escritorio/${draft}`);
      await expect(bodyOf(page)).toBeVisible();
      await dropFile(page.getByRole('button', { name: /^Añadir portada/ }), { name: 'portada.jpg', mimeType: 'image/jpeg', buffer: await photo() });
      await expect(page.locator('[data-missing="cover"]')).toBeVisible({ timeout: 30_000 });
      await saved(page);
      await check('sheet');
      await openProperties(page);
      await expect(page.getByRole('combobox', { name: es.Editor.details.labels })).toBeVisible();
      await check('properties');
      if (phone(info)) await page.getByRole('dialog').getByRole('button', { name: es.Common.close }).click();
      await primaryOf(page).click();
      await expect(page.getByRole('dialog').getByText(es.Editor.publish.missing.coverAlt)).toBeVisible();
      await check('missing');
      await page.goto(`/es/blog/escritorio/${draft}/vista-previa`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await check('preview');
      await page.goto(`/es/blog/escritorio/${sent}`);
      await expect(page.getByRole('button', { name: es.Editor.actions.publish, exact: true })).toBeVisible();
      await check('review');
      await page.context().close();
    });
  }
});
