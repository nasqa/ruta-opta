import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, expect, type Page, test, type TestInfo } from '@playwright/test';
import sharp from 'sharp';
import es from '../messages/es.json';
import { cleanupToken } from '../scripts/e2e-data.mjs';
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
      expect(Object.keys(JSON.parse(text) as object).toSorted()).toEqual(['columns', 'descending', 'sort', 'v']);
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
    const more = page.getByRole('button', { name: new RegExp(`^${es.Desk.look.add.split(':')[0]}:`) });
    // An entry of a header's menu: open and still before it is pressed, and gone before anything else is opened, as a menu that is leaving still has its entries
    const choose = async (open: () => Promise<void>, name: string) => {
      await open();
      await expect(page.getByRole('menuitem', { name })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState !== 'finished').length)).toBe(0);
      await page.getByRole('menuitem', { name }).click();
      await expect(page.getByRole('menu')).toHaveCount(0);
    };
    // Nothing to learn: every header that sorts shows it, before the pointer is anywhere near
    for (const name of Object.values(columns).slice(0, 6)) await expect(header(name).getByRole('button', { name, exact: true }).locator('svg')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Vista', exact: true })).toHaveCount(0);
    // Moved without a drag, from the header's own menu: the focus stays on the column, and where it went is said
    await grip(columns.reading).focus();
    await choose(() => page.keyboard.press('Enter'), es.Desk.look.left);
    await expect(grip(columns.reading)).toBeFocused();
    await expect(page.getByRole('status').getByText(`${columns.reading}: columna 2 de 5.`)).toBeAttached();
    // Hidden from the same menu: the focus goes to where it comes back from, which says how many are hidden
    await choose(() => grip(columns.author).click(), es.Desk.look.hide);
    await expect(more).toBeFocused();
    await expect(more).toHaveAccessibleName(/4/);
    await header(columns.words).getByRole('button', { name: columns.words, exact: true }).click();
    await expect(header(columns.words)).toHaveAttribute('aria-sort', 'descending');
    await expect.poll(async () => (await titles())[0]).toBe(title);

    // The same after a reload, from the server's first answer
    await page.reload();
    await expect(row).toBeVisible();
    expect((await titles())[0]).toBe(title);
    expect(await cells()).toEqual(['title', 'status', 'reading', 'words', 'updated', 'end']);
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
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual(['title status reading wordsdescending updated end']);
    // The address wins: a link shows what it says, and what the browser kept stays as it was
    const before = await kept();
    await page.goto('/es/blog/escritorio?orden=titulo');
    await expect(header(columns.title)).toHaveAttribute('aria-sort', 'ascending');
    expect(await headers()).toEqual(['title', 'status', 'words', 'reading', 'updated', 'author', 'end']);
    expect(await kept()).toBe(before);

    await header(columns.words).getByRole('button', { name: columns.words, exact: true }).click();
    await header(columns.words).getByRole('button', { name: columns.words, exact: true }).click();
    await expect(header(columns.words)).toHaveAttribute('aria-sort', 'ascending');
    expect((await titles())[0]).toBe(`Corta de ${title}`);
    // And with a drag of the header, which lands where the mark says
    await header(columns.updated).dragTo(header(columns.status), { targetPosition: { x: 4, y: 8 } });
    await expect.poll(headers).toEqual(['title', 'updated', 'status', 'words', 'reading', 'author', 'end']);
    // A hidden column comes back from the end of the header row, and the same menu leaves the list as it comes and the browser with nothing
    await choose(() => grip(columns.status).click(), es.Desk.look.hide);
    await choose(() => more.click(), es.Desk.look.show.replace('{name}', columns.status));
    await expect.poll(headers).toEqual(['title', 'updated', 'words', 'reading', 'author', 'status', 'end']);
    await choose(() => more.click(), es.Desk.look.reset);
    await expect.poll(headers).toEqual(['title', 'status', 'words', 'reading', 'updated', 'author', 'end']);
    await expect(page).not.toHaveURL(/orden|columnas/);
    expect(await kept()).toBeNull();

    // What was kept is not trusted: a broken text, or a browser that refuses its storage, is the list as it comes
    await page.evaluate((name) => localStorage.setItem(name, '{"v":1,"columns":[["nada",true],'), key);
    await page.goto('/es/blog/escritorio');
    await expect(row).toBeVisible();
    expect(await headers()).toEqual(['title', 'status', 'words', 'reading', 'updated', 'author', 'end']);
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
    const waits = deskRow(page, title).getByText(es.Desk.changed);
    await page.goto('/es/blog/escritorio');
    await expect(deskRow(page, title).getByText(es.Desk.status.published)).toBeVisible();
    await expect(waits).toHaveCount(0);
    await withDb((db) => db.query('update posts set body = $2 where id = $1', [id, JSON.stringify({ type: 'doc', content: [paragraph('Otro texto.')] })]));
    await page.reload();
    await expect(waits).toBeVisible();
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
    // From the post's own screen: the desk offers the same
    await page.goto(`/es/blog/escritorio/${id}`);
    await fromMore(page, es.Editor.actions.trash);
    await page.waitForURL('**/es/blog/escritorio?deshacer=*');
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
