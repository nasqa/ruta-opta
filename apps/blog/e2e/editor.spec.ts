import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, type TestInfo } from '@playwright/test';
import sharp from 'sharp';
import es from '../messages/es.json';
import { test } from './arrived';
import { closePublished, fromMore } from './desk-support';
import { address, bodyOf, countingClicks, mailsAfter, makeWriter, newVisitor, outboxMark, photo, primaryOf, saved, serveMedia, signIn, signInOnThisPage, standInDir, titleOf, waitForMail, withDb } from './support';
import { cleanupToken, mediaBase } from '../scripts/e2e-data.mjs';

// The whole way of a post, on the phone and on the desktop: someone invited, on no list, accepts and writes with a photo and a label, and sends it; an editor
// publishes what was sent, while the writer goes on; it is live with its share card. Then spike 2's local half, on the server the run started and never
// rebuilt: the new address, the index, the author page, the label's page and the feed show it at once; a republish changes the page; an unpublish takes it
// away, and the feed and the author page with it. What a single screen does is in writer.spec.ts

// Screenshots and the share card go to the test's own folder under test-results/ (gitignored), kept for a look after a run
const look = (page: Page, info: TestInfo, name: string, fullPage = true) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage, animations: 'disabled' });
const body = bodyOf;
// Where the stand-in store and the stand-in CDN purge keep their files (the server's STANDIN_DIR): what the run deleted and what it asked the CDN to forget
const stored = (key: string) => join(standInDir, 'storage', key);
const purgedUrls = () => {
  try {
    return readdirSync(join(standInDir, 'purge')).flatMap((file) => (JSON.parse(readFileSync(join(standInDir, 'purge', file), 'utf8')) as { urls: string[] }).urls);
  } catch {
    return [];
  }
};
const alt = 'Niñas y niños caminando por la ladera hacia la escuela';
const publicOf = (key: string) => key.replace('staged/', 'media/');
// A sample post each project borrows for "Sigue leyendo"
const neighbourOf = (info: TestInfo) => (info.project.name === 'editor-phone' ? 'field-note-03' : 'field-note-02');

test.describe('writing, publishing and unpublishing a post', () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 });
  test.slow();

  const state: { postId?: string; slug?: string; title?: string; label?: string; handle?: string; mediaId?: string; ogUrl?: string; keys?: string[] } = {};

  test('from the invitation to a sent post, and from the queue to a published one, in as few presses as were agreed', async ({ browser, baseURL, page }, info) => {
    const origin = baseURL ?? '';
    const chief = address(info, 'chief');
    const writer = address(info, 'newcomer');
    const name = `Pen ${info.project.name}`;
    const handle = `pen-${info.project.name}`;
    const title = `Rutas de paz en el territorio ${info.project.name}`;
    const label = `Memoria ${info.project.name}`;
    Object.assign(state, { title, handle, label });

    await makeWriter(chief, 'admin', 'Chief');
    await serveMedia(page.context(), origin);
    await signIn(page, chief, '/es/blog/escritorio/equipo');
    const mark = outboxMark();
    await page.getByRole('textbox', { name: es.Team.form.email }).fill(writer);
    await page.getByRole('button', { name: es.Team.form.submit }).click();
    const link = (await waitForMail(writer, mark)).text.match(/https?:\/\/\S+\/es\/blog\/invitacion\/[\w-]+/)?.[0] ?? '';

    // Signing in with Google is one press (here, the e-mailed code); accepting is the other, and it ends on a blank sheet
    const author = await newVisitor(browser, info, origin);
    const text = author.page;
    await text.goto(link);
    await signInOnThisPage(text, writer);
    await text.getByRole('textbox', { name: es.Byline.label }).fill(name);
    await look(text, info, '1-invitation');
    const start = countingClicks();
    await start.click(text.getByRole('button', { name: es.Invite.accept }));
    await text.waitForURL('**/es/blog/escritorio/nuevo');
    await expect(titleOf(text)).toBeFocused();
    expect(1 + start.count()).toBeLessThanOrEqual(2);
    // Nothing is stored for a sheet nobody has written on
    await withDb(async (db) => expect((await db.query('select 1 from posts p join users u on u.id = p.created_by_id where u.email = $1', [writer])).rowCount).toBe(0));

    const writing = countingClicks();
    await text.keyboard.type(title);
    // The first keystrokes make the post, and the address becomes its own without leaving the page
    await text.waitForURL(/\/es\/blog\/escritorio\/[0-9a-f-]{36}$/);
    state.postId = text.url().split('/').pop();
    await text.keyboard.press('Enter');
    await expect(body(text)).toBeFocused();
    await text.keyboard.type('/sub');
    await text.keyboard.press('Enter');
    await text.keyboard.type('El camino a la escuela');
    await text.keyboard.press('Enter');
    await text.keyboard.type('Cada mañana, un grupo de niñas y niños recorre dos kilómetros por la ladera. Lo hacen juntos. ');
    await text.keyboard.press('Enter');
    await text.keyboard.press('ControlOrMeta+b');
    await text.keyboard.type('Una ruta que se cuida entre todos.');
    await expect(body(text).getByRole('heading', { level: 2, name: 'El camino a la escuela' })).toBeVisible();
    await look(text, info, '2-writing', false);

    // The photo goes up at once; its description waits beside it
    await text.keyboard.press('Enter');
    await text.keyboard.press('ControlOrMeta+b');
    const chooser = text.waitForEvent('filechooser');
    if (info.project.name === 'editor-phone') {
      await writing.click(text.locator('[data-tool="add"]'));
      await writing.click(text.getByRole('dialog', { name: es.Editor.tools.add }).getByRole('button', { name: es.Editor.blocks.photo }));
    } else {
      await writing.click(text.getByRole('button', { name: es.Editor.insert.open }));
      await writing.click(text.getByRole('option', { name: es.Editor.blocks.photo }));
    }
    await (await chooser).setFiles({ name: 'ladera.jpg', mimeType: 'image/jpeg', buffer: await photo() });
    const picture = body(text).locator('img[data-media-id]');
    await expect(picture).toHaveCount(1, { timeout: 30_000 });
    state.mediaId = (await picture.getAttribute('data-media-id')) ?? '';
    await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);

    // Sending always answers: it says what is missing and leads there
    await writing.click(primaryOf(text));
    const missing = text.getByRole('dialog', { name: es.Editor.publish.missingTitle });
    await expect(missing.getByText(es.Editor.publish.missing.alt)).toBeVisible();
    await look(text, info, '3-missing');
    await writing.click(missing.getByRole('button', { name: es.Editor.publish.fix.alt }));
    const description = body(text).getByRole('textbox', { name: es.Editor.photo.alt });
    await expect(description).toBeFocused();
    await text.keyboard.type(alt);
    await saved(text);
    await writing.click(primaryOf(text));
    await expect(text.getByRole('status').filter({ hasText: es.Editor.submitted })).toBeVisible();
    expect(writing.count()).toBeLessThanOrEqual(6);
    info.annotations.push({ type: 'clicks', description: `draft to submitted with a photo: ${writing.count()}` });
    await expect(text.locator('header').getByText(es.Editor.status.in_review, { exact: true })).toBeVisible();
    // A contributor does not publish, and is never asked who appears in the photo
    await expect(text.getByRole('button', { name: es.Editor.actions.publish, exact: true })).toHaveCount(0);

    // A label by typing it, and "use as cover" from the photo: the draft moves on, and is sent again
    await text.getByRole('button', { name: es.Editor.addLabel }).click();
    await text.getByRole('combobox', { name: es.Editor.details.labels }).fill(label);
    await text.keyboard.press('Enter');
    await expect(text.getByRole('button', { name: label }).first()).toBeAttached();
    // The list of labels is still open over the next field
    await text.keyboard.press('Escape');
    await text.getByRole('combobox', { name: es.Editor.details.territories }).click();
    await text.getByRole('option').first().click();
    await text.keyboard.press('Escape');
    if (info.project.name === 'editor-phone') await text.getByRole('dialog', { name: es.Editor.actions.properties }).getByRole('button', { name: es.Common.close }).click();
    await body(text).locator('img[data-media-id]').click();
    await body(text).getByRole('button', { name: es.Editor.photo.useAsCover }).click();
    await expect(text.getByTestId('cover')).toBeVisible();
    await saved(text);
    await look(text, info, '4-sheet');
    await expect(primaryOf(text)).toHaveText(es.Editor.actions.submitAgain);
    await primaryOf(text).click();
    await expect(primaryOf(text)).toBeDisabled();

    // What the server holds: a finished upload, no original, no metadata in any variant, no claim about people, the body as a reference
    await withDb(async (db) => {
      const asset = (await db.query('select status, original_key, variants, people_presence, authorization_ref, post_id from media_assets where id = $1', [state.mediaId])).rows[0];
      expect(asset).toMatchObject({ status: 'ready', original_key: null, people_presence: null, authorization_ref: null, post_id: state.postId });
      expect(asset.variants.length).toBeGreaterThanOrEqual(4);
      for (const variant of asset.variants as { key: string }[]) {
        const meta = await sharp(readFileSync(join(standInDir, 'storage', variant.key))).metadata();
        expect([meta.exif, meta.xmp, meta.iptc, meta.icc]).toEqual([undefined, undefined, undefined, undefined]);
      }
      const post = (await db.query('select status, body, slug, summary, cover_media_id, cover_alt from posts where id = $1', [state.postId])).rows[0];
      expect(post).toMatchObject({ status: 'in_review', slug: null, summary: '', cover_media_id: state.mediaId, cover_alt: alt });
      const image = JSON.stringify(post.body).match(/"type":"image","attrs":(\{[^}]*\})/)?.[1] ?? '';
      expect(JSON.parse(image)).toMatchObject({ mediaId: state.mediaId, width: 1200, height: 800, alt });
      expect(image).not.toContain('src');
      const term = (await db.query("select t.kind, t.status, tt.slug from terms t join term_translations tt on tt.term_id = t.id join slug_history h on h.entity_id = t.id and h.slug = tt.slug where tt.name = $1", [label])).rows;
      expect(term).toEqual([{ kind: 'topic', status: 'active', slug: label.toLowerCase().replaceAll(' ', '-') }]);
    });
    expect(readdirSync(join(standInDir, 'storage', 'uploads')).filter((file) => file.startsWith(state.mediaId ?? '-'))).toEqual([]);

    // Private until a post that shows it is published: its variants are staged, nothing is public yet, and the desk's own route answers the writer
    // (never cached) and nobody else
    state.keys = await withDb(async (db) => ((await db.query('select variants from media_assets where id = $1', [state.mediaId])).rows[0].variants as { key: string }[]).map(({ key }) => key));
    expect(state.keys.every((key) => key.startsWith(`staged/${state.mediaId}/`))).toBe(true);
    expect(state.keys.every((key) => existsSync(stored(key)) && !existsSync(stored(publicOf(key))))).toBe(true);
    for (const key of state.keys) for (const where of [key, publicOf(key)]) expect((await author.context.request.get(`${origin}/blog-static/standin-media/${where}`)).status()).toBe(404);
    const widest = Math.max(...state.keys.map((key) => Number(key.split('/').pop()?.split('.')[0])));
    const source = `/es/blog/desk/${state.postId}/media/${state.mediaId}-${widest}.webp`;
    const own = await author.context.request.get(`${origin}${source}`);
    expect([own.status(), own.headers()['cache-control']]).toEqual([200, 'private, no-store']);
    const anonymous = await browser.newContext();
    expect((await anonymous.request.get(`${origin}${source}`)).status()).toBe(401);
    await anonymous.close();
    const passerby = await newVisitor(browser, info, origin);
    // Someone who may write but has no part in this post: the 404 is about the post, not about the role. Their own address, because the reader of
    // "who may reach the desk" runs side by side with this test and a new sign-in code replaces the one before it for the same address
    const stranger = address(info, 'passerby');
    await makeWriter(stranger, 'contributor', 'Passer By');
    await signIn(passerby.page, stranger);
    expect((await passerby.context.request.get(`${origin}${source}`)).status()).toBe(404);
    for (const path of ['', '/vista-previa']) {
      await passerby.page.goto(`/es/blog/escritorio/${state.postId}${path}`);
      await expect(passerby.page.getByRole('heading', { name: es.NotFound.title })).toBeVisible();
    }
    await passerby.context.close();

    // The writer goes on writing after sending. That is not what the editor has, and it does not get in their way
    const later = 'Esto lo escribí después de enviarla.';
    await body(text).getByText('Una ruta que se cuida entre todos.').click();
    await text.keyboard.press('ControlOrMeta+End');
    await text.keyboard.type(later);
    await saved(text);

    await page.goto('/es/blog/escritorio');
    const reviewing = countingClicks();
    await reviewing.click(page.getByRole('link', { name: title }));
    await page.waitForURL(/\/es\/blog\/escritorio\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('img', { name: alt })).toHaveCount(2);
    await expect(page.getByRole('article').getByText(name)).toBeVisible();
    await expect(page.getByText(later)).toHaveCount(0);
    await look(page, info, '5-review');
    await reviewing.click(page.getByRole('button', { name: es.Editor.actions.publish, exact: true }));
    const publishing = page.getByRole('dialog', { name: es.Editor.publish.titles.publish });
    await expect(publishing.getByRole('img', { name: es.Editor.publish.card })).toBeVisible({ timeout: 30_000 });
    state.slug = `rutas-de-paz-en-el-territorio-${info.project.name}`;
    await expect(publishing.getByText(`/es/blog/${state.slug}`)).toBeVisible();
    await look(page, info, '6-publish-dialog');
    await reviewing.click(publishing.getByRole('button', { name: es.Editor.publish.confirm.publish }));
    // The same dialog says it is done and offers what comes next; the address it copies is the public one
    const done = page.getByRole('dialog', { name: es.Editor.publish.done.title });
    await expect(done).toBeVisible({ timeout: 30_000 });
    expect(reviewing.count()).toBeLessThanOrEqual(3);
    await expect(done.getByText(es.Editor.publish.done.text)).toBeFocused();
    await look(page, info, '6-published');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await done.getByRole('button', { name: es.Editor.publish.done.copy }).click();
    await expect(done.getByText(es.Editor.publish.done.copied)).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(page.url()).origin}/es/blog/${state.slug}`);
    await done.getByRole('link', { name: es.Editor.publish.done.view }).click();
    await page.waitForURL(`**/es/blog/${state.slug}`);
    await expect(page.getByText(later)).toHaveCount(0);
    expect(mailsAfter(writer, mark).every((mail) => !mail.text.includes(state.slug ?? ''))).toBe(true);
    // Published: the public copies exist now, next to the private variants
    expect((state.keys ?? []).every((key) => existsSync(stored(key)) && existsSync(stored(publicOf(key))))).toBe(true);

    // And the writer's open sheet is still theirs: the next words are saved, not refused as a conflict
    await body(text).click();
    await text.keyboard.press('ControlOrMeta+End');
    await text.keyboard.type(' Y esto, cuando ya estaba publicada.');
    await saved(text);
    await expect(text.getByTestId('save-state')).not.toHaveAttribute('data-error', /.+/);
    // Back to what was published, for the tests that follow
    await withDb((db) => db.query('update posts p set body = r.body from post_revisions r where p.id = $1 and r.id = p.published_revision_id', [state.postId]));
    await author.context.close();
  });

  test('the new post is live at once on every page that lists it, with its share card, and nothing was rebuilt', async ({ browser, baseURL }, info) => {
    const origin = baseURL ?? '';
    const { slug, title, handle, postId } = state;
    const visitor = await newVisitor(browser, info, origin);
    const reader = visitor.page;

    const response = await reader.goto(`/es/blog/${slug}`);
    expect(response?.status()).toBe(200);
    await expect(reader.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(reader.getByRole('heading', { level: 2, name: 'El camino a la escuela' })).toBeVisible();
    // The cover on top and the same picture in the body, both with the alt text the revision holds
    await expect(reader.getByRole('main').getByRole('img', { name: alt })).toHaveCount(2);
    const inBody = reader.getByRole('main').getByRole('img', { name: alt }).last();
    await expect(inBody).toBeVisible();
    await expect.poll(() => inBody.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);
    await expect(reader.locator('picture source[type="image/webp"]').first()).toBeAttached();
    await look(reader, info, '6-published');

    // The share card: named in the page, a 1200x630 baseline JPEG under the budget, served with a year of cache
    const card = await reader.locator('meta[property="og:image"]').getAttribute('content');
    expect(card).toMatch(new RegExp(`^${mediaBase}og/${postId}/[0-9a-f]{16}\\.jpg$`));
    state.ogUrl = card ?? '';
    const answer = await visitor.context.request.get(`${origin}/blog-static/standin-media/${new URL(card ?? '').pathname.slice(1)}`);
    expect(answer.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    const bytes = await answer.body();
    const meta = await sharp(bytes).metadata();
    expect([meta.format, meta.width, meta.height, meta.isProgressive]).toEqual(['jpeg', 1200, 630, false]);
    expect(bytes.length).toBeLessThanOrEqual(560_000);
    writeFileSync(info.outputPath('og-card.jpg'), bytes);

    // Every page that lists it, on the same server that was already running
    await reader.goto('/es/blog');
    await expect(reader.getByRole('link', { name: title }).first()).toBeVisible();
    await reader.goto(`/es/blog/@${handle}`);
    await expect(reader.getByRole('link', { name: title }).first()).toBeVisible();
    const feed = await visitor.context.request.get(`${origin}/es/blog/feed.xml`);
    expect(await feed.text()).toContain(title);
    await withDb(async (db) => {
      // Its topic and its territory list it too (their pages exist whether or not they are indexable yet)
      const terms = (await db.query("select t.kind, tt.slug from post_terms pt join terms t on t.id = pt.term_id join term_translations tt on tt.term_id = t.id and tt.locale = 'es' where pt.post_id = $1", [postId])).rows;
      expect(terms.map((term) => term.kind).sort()).toEqual(['territory', 'topic']);
      for (const term of terms) {
        await reader.goto(`/es/blog/${term.kind === 'topic' ? 'tema' : 'territorio'}/${term.slug}`);
        await expect(reader.getByRole('link', { name: title }).first()).toBeVisible();
      }
      const row = (await db.query("select status, slug, published_revision_id, first_published_at, og_image_key from posts where id = $1", [postId])).rows[0];
      expect(row).toMatchObject({ status: 'published', slug });
      expect(row.published_revision_id).not.toBeNull();
      // The cover and its alt text are kept in the revision: a page reads them from there, so a change to the media record is not public until an editor publishes
      const published = (await db.query('select cover_media_id, cover_alt from post_revisions where id = $1', [row.published_revision_id])).rows[0];
      expect(published).toEqual({ cover_media_id: state.mediaId, cover_alt: alt });
      expect(row.og_image_key).toBe(new URL(card ?? '').pathname.slice(1));
      expect((await db.query('select 1 from slug_history where entity_id = $1 and slug = $2', [postId, slug])).rowCount).toBe(1);
      expect((await db.query('select kind from post_revisions where post_id = $1 order by created_at', [postId])).rows.map((r) => r.kind)).toEqual(expect.arrayContaining(['submitted', 'published']));
      expect((await db.query("select action from audit_events where entity_id = $1 order by created_at", [postId])).rows.map((r) => r.action)).toEqual(expect.arrayContaining(['post.submit', 'post.publish']));
      expect((await db.query('select count(*)::int as n from post_authors where post_id = $1', [postId])).rows[0].n).toBe(1);
    });
    await visitor.context.close();
  });

  test('a republish changes the page, the address stays, and an unpublish takes the post away everywhere', async ({ browser, baseURL, page }, info) => {
    const origin = baseURL ?? '';
    const { slug, title, handle, postId } = state;
    const chief = address(info, 'chief');
    const sentence = 'Una ruta que se cuida entre todos.';
    const added = 'Y esta frase se añadió después de publicar.';
    const edited = `${sentence} ${added}`;
    await serveMedia(page.context(), origin);
    await signIn(page, chief, `/es/blog/escritorio/${postId}`);

    // Edit: a published post keeps showing the old text until the change is published
    await expect(body(page).locator('img[data-media-id]')).toHaveCount(1);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);
    // The caret goes to the end of the last sentence, set in the DOM so it lands in the same place on every platform: a click in the middle of the
    // box would select the picture (typing would replace it), and the End key does not move a caret on macOS
    const last = body(page).getByText(sentence);
    await last.click();
    await last.evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let end: Text | null = null;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) end = node as Text;
      if (!end) throw new Error('the sentence has no text');
      const range = document.createRange();
      range.setStart(end, end.length);
      range.collapse(true);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    });
    await page.keyboard.type(` ${added}`);
    await expect(body(page)).toContainText(edited);
    await expect(body(page).locator('img[data-media-id]')).toHaveCount(1);
    await saved(page);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.republish);
    const visitor = await newVisitor(browser, info, origin);
    await visitor.page.goto(`/es/blog/${slug}`);
    // What this post says, and not the summaries of the others under "Sigue leyendo": the other project's copy of it may be there, published with the sentence
    const own = (text: string) => visitor.page.getByRole('main').getByText(text).and(visitor.page.locator(':not([aria-labelledby="related-heading"] *)'));
    await expect(own(sentence).last()).toBeVisible();
    await expect(own(added)).toHaveCount(0);

    await primaryOf(page).click();
    await page.getByRole('dialog', { name: es.Editor.publish.titles.republish }).getByRole('button', { name: es.Editor.publish.confirm.republish }).click();
    await closePublished(page);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);
    await visitor.page.reload();
    // The summary is the text's first sentences here, so it says it too
    await expect(own(edited).last()).toBeVisible();
    expect(visitor.page.url()).toContain(`/es/blog/${slug}`);
    // The picture survived the edit: the cover and the one in the body, with the alt text the revision holds
    await expect(visitor.page.getByRole('main').getByRole('img', { name: alt })).toHaveCount(2);
    await withDb(async (db) => {
      const revisions = (await db.query("select body from post_revisions where post_id = $1 and kind = 'published' order by created_at", [postId])).rows;
      expect(revisions).toHaveLength(2);
      expect(JSON.stringify(revisions[1].body)).toContain(state.mediaId);
      expect(JSON.stringify(revisions[1].body)).toContain(edited);
    });

    // Unpublish: a 404 on the address, and gone from the lists, the author page and the feed
    await fromMore(page, es.Editor.actions.unpublish);
    await page.getByRole('dialog', { name: es.Editor.unpublishDialog.title }).getByRole('button', { name: es.Editor.unpublishDialog.confirm }).click();
    await expect(page.locator('header').getByText(es.Editor.status.unpublished, { exact: true })).toBeVisible({ timeout: 30_000 });
    await look(page, info, '7-unpublished');
    expect((await visitor.page.goto(`/es/blog/${slug}`))?.status()).toBe(404);
    await visitor.page.goto('/es/blog');
    await expect(visitor.page.getByRole('link', { name: title })).toHaveCount(0);
    expect((await visitor.page.goto(`/es/blog/@${handle}`))?.status()).toBe(404);
    expect(await (await visitor.context.request.get(`${origin}/es/blog/feed.xml`)).text()).not.toContain(title);
    const gone = await visitor.context.request.get(`${origin}/blog-static/standin-media/${new URL(state.ogUrl ?? '').pathname.slice(1)}`);
    expect(gone.status()).toBe(404);
    // The public copies went with the post and the CDN was told; the private variants stay, so the same post can come back with the same pictures
    expect((state.keys ?? []).every((key) => !existsSync(stored(publicOf(key))) && existsSync(stored(key)))).toBe(true);
    expect(purgedUrls()).toEqual(expect.arrayContaining([...(state.keys ?? []).map((key) => `${mediaBase}${publicOf(key)}`), state.ogUrl]));
    await withDb(async (db) => {
      expect((await db.query('select count(*)::int as n from media_cleanup where $1 = any(media_ids)', [state.mediaId])).rows[0].n).toBe(0);
      const row = (await db.query('select status, slug, published_revision_id, og_image_key from posts where id = $1', [postId])).rows[0];
      expect(row).toMatchObject({ status: 'unpublished', slug, published_revision_id: null, og_image_key: null });
      expect((await db.query('select count(*)::int as n from post_authors where post_id = $1', [postId])).rows[0].n).toBe(0);
      expect((await db.query('select count(*)::int as n from slug_history where entity_id = $1', [postId])).rows[0].n).toBe(1);
    });
    await visitor.context.close();
  });

  test('an illustration that no editor has reviewed stops the publish, and the review lets it through', async ({ baseURL, page }, info) => {
    const origin = baseURL ?? '';
    const { postId, slug } = state;
    const chief = address(info, 'chief');
    // What the illustrations flow leaves behind when a writer chooses a proposal: a chosen generation, not reviewed. (The flow itself is illustrations.spec.ts)
    const generationId = randomUUID();
    await withDb((db) =>
      db.query(
        `insert into generations (id, post_id, style_version_id, provider, model, concept, prompt, status, chosen)
         select $1, $2, id, 'stand-in', 'stand-in', $3::jsonb, 'a canoe', 'succeeded', true from style_versions limit 1`,
        [generationId, postId, JSON.stringify({ metaphor: 'a canoe on a river', subject: 'a canoe', composition: 'wide and calm', batch: 'e2e', position: 0 })],
      ),
    );
    await serveMedia(page.context(), origin);
    await signIn(page, chief, `/es/blog/escritorio/${postId}`);
    await primaryOf(page).click();
    const dialog = page.getByRole('dialog', { name: es.Editor.publish.titles.publish });
    await expect(dialog.locator('img')).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole('button', { name: es.Editor.publish.confirm.publish }).click();
    await expect(dialog.getByRole('alert').filter({ hasText: es.Editor.errors.illustrations })).toBeVisible();
    await withDb(async (db) => expect((await db.query('select status from posts where id = $1', [postId])).rows[0].status).toBe('unpublished'));
    await look(page, info, '8-publish-blocked-by-review');

    // A neighbour on the same topic, so its "Sigue leyendo" lists this post first: the withdrawal below is checked there too. The publish drops the cached pages
    await withDb((db) => db.query("update posts set primary_topic_id = (select (draft_taxonomy->>'primaryTopicId')::uuid from posts where id = $1) where slug = $2", [postId, neighbourOf(info)]));

    // An editor reviews it (what the illustrations flow does on its own screen): the same click now publishes, at the same address
    await withDb((db) => db.query('update generations set reviewed_at = now(), reviewed_by_id = (select id from users where email = $1) where id = $2', [chief, generationId]));
    await dialog.getByRole('button', { name: es.Editor.publish.confirm.publish }).click();
    await closePublished(page);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);
    await withDb(async (db) => expect((await db.query('select status, slug from posts where id = $1', [postId])).rows[0]).toEqual({ status: 'published', slug }));
  });

  test('an editor withdraws the picture of a published post: every copy goes, the post asks to be published again, and the audit trail keeps no one in it', async ({ browser, baseURL, page }, info) => {
    const origin = baseURL ?? '';
    const { postId, slug, mediaId } = state;
    const chief = address(info, 'chief');
    const card = await withDb(async (db) => (await db.query('select og_image_key from posts where id = $1', [postId])).rows[0].og_image_key as string | null);
    expect(card).not.toBeNull();
    // Every kind of page that lists the post shows its cover, and is in the cache by now
    const terms = await withDb(async (db) => (await db.query("select t.kind, tt.slug from post_terms pt join terms t on t.id = pt.term_id join term_translations tt on tt.term_id = t.id and tt.locale = 'es' where pt.post_id = $1", [postId])).rows);
    expect(terms.map((term) => term.kind).sort()).toEqual(['territory', 'topic']);
    const lists = ['/es/blog', `/es/blog/@${state.handle}`, `/es/blog/${neighbourOf(info)}`, ...terms.map((term) => `/es/blog/${term.kind === 'topic' ? 'tema' : 'territorio'}/${term.slug}`)];
    const visitor = await newVisitor(browser, info, origin);
    const listed = visitor.page.locator('li > article').filter({ has: visitor.page.locator(`a[href="/es/blog/${slug}"]`) });
    for (const path of lists) {
      await visitor.page.goto(path);
      await expect(listed.locator('picture'), `${path} shows the cover`).toHaveCount(1);
    }
    await serveMedia(page.context(), origin);
    await signIn(page, chief, `/es/blog/escritorio/${postId}`);
    await fromMore(page, es.Editor.withdraw.title);
    await page.getByRole('button', { name: es.Editor.withdraw.openLabel.replace('{alt}', alt) }).click();
    const drawer = page.getByRole('dialog', { name: es.Editor.withdraw.dialogTitle });
    await drawer.getByRole('radio', { name: es.Editor.withdraw.reason.other }).check();
    // The viewport only: a full-page picture resizes the window for a moment, and the properties, which change place with the width, start over
    await look(page, info, '10-withdraw-dialog', false);
    await drawer.getByRole('button', { name: es.Editor.withdraw.confirm }).click();
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.republish, { timeout: 30_000 });
    await expect(body(page).locator('img[data-media-id]')).toHaveCount(0);

    // Every copy of the bytes is gone, public and private, with the share card drawn over the cover, and the CDN was told about the public ones
    expect((state.keys ?? []).every((key) => !existsSync(stored(key)) && !existsSync(stored(publicOf(key))))).toBe(true);
    expect(existsSync(stored(card ?? '-'))).toBe(false);
    expect(purgedUrls()).toEqual(expect.arrayContaining([...(state.keys ?? []).map((key) => `${mediaBase}${publicOf(key)}`), `${mediaBase}${card}`]));
    // The first visit after the withdrawal, on each of them: the post is still listed, without the picture
    for (const path of lists) {
      await visitor.page.goto(path);
      await expect(listed, `${path} lists the post`).toHaveCount(1);
      await expect(listed.locator('picture'), `${path} let the cover go`).toHaveCount(0);
      expect(await visitor.page.content(), path).not.toContain(mediaId);
    }
    for (const key of state.keys ?? []) expect((await visitor.context.request.get(`${origin}/blog-static/standin-media/${publicOf(key)}`)).status()).toBe(404);
    // The page that is still published draws no picture, neither its cover nor the one in its body
    expect((await visitor.page.goto(`/es/blog/${slug}`))?.status()).toBe(200);
    await expect(visitor.page.getByRole('main').getByRole('img', { name: alt })).toHaveCount(0);
    await withDb(async (db) => {
      const asset = (await db.query('select deleted_at is not null as deleted from media_assets where id = $1', [mediaId])).rows[0];
      expect(asset).toEqual({ deleted: true });
      const post = (await db.query('select body, cover_media_id, og_image_key, status from posts where id = $1', [postId])).rows[0];
      expect(JSON.stringify(post.body)).not.toContain(mediaId);
      expect(post).toMatchObject({ cover_media_id: null, og_image_key: null, status: 'published' });
      const event = (await db.query("select actor_user_id is not null as actor, entity_type, data from audit_events where action = 'media.withdraw' and entity_id = $1", [mediaId])).rows;
      expect(event).toEqual([{ actor: true, entity_type: 'media', data: { reason: 'other', postIds: [postId] } }]);
      expect((await db.query('select count(*)::int as n from media_cleanup where $1 = any(media_ids)', [mediaId])).rows[0].n).toBe(0);
    });

    // Publishing it again writes a revision without the picture
    await primaryOf(page).click();
    await page.getByRole('dialog', { name: es.Editor.publish.titles.republish }).getByRole('button', { name: es.Editor.publish.confirm.republish }).click();
    await closePublished(page);
    await expect(primaryOf(page)).toHaveText(es.Editor.actions.viewLive);
    await visitor.page.reload();
    await expect(visitor.page.getByRole('main').getByRole('img', { name: alt })).toHaveCount(0);
    await visitor.context.close();
  });
});

test.describe('the illustrations panel on the editor screen', () => {
  test('choosing a cover there does not make the next autosave a conflict', async ({ page }, info) => {
    const writer = address(info, 'illustrator');
    await makeWriter(writer, 'contributor', 'Illustrator');
    const userId = await withDb(async (db) => (await db.query<{ id: string }>('select id from users where email = $1', [writer])).rows[0]?.id);
    const postId = randomUUID();
    await withDb((db) =>
      db.query(`insert into posts (id, title, summary, created_by_id) values ($1, 'A path through the coffee hills', 'How a family learns the route by walking it together.', $2)`, [postId, userId]),
    );
    await signIn(page, writer, `/es/blog/escritorio/${postId}`);
    await fromMore(page, es.Editor.actions.illustrations);
    const cover = page.getByRole('region', { name: es.Illustrations.purposes.cover.title });
    await cover.getByRole('button', { name: es.Illustrations.purposes.cover.request }).click();
    await expect(page.getByRole('img', { name: /^Propuesta \d$/ })).toHaveCount(3, { timeout: 30_000 });
    const card = page.getByRole('listitem').filter({ has: page.getByRole('img', { name: 'Propuesta 1' }) }).first();
    await card.getByRole('textbox', { name: es.Illustrations.alt.label }).fill('Colinas de papel en capas, con una finca al fondo');
    await card.getByRole('button', { name: es.Illustrations.actions.choose }).click();
    await expect(page.getByRole('status').filter({ hasText: es.Illustrations.notices.chosen })).toBeVisible();
    // Choosing moves the post's own timestamp, which the editor's autosave uses as its version: the writer goes on typing and the save must be accepted
    if (info.project.name === 'editor-phone') await page.getByRole('dialog', { name: es.Editor.actions.illustrations }).getByRole('button', { name: es.Common.close }).click();
    await body(page).click();
    await page.keyboard.type('Un párrafo escrito después de elegir la portada.');
    await saved(page);
    await expect(page.getByTestId('save-state')).not.toHaveAttribute('data-error', /.+/);
    await withDb(async (db) => {
      const row = (await db.query('select body, cover_media_id from posts where id = $1', [postId])).rows[0];
      expect(JSON.stringify(row.body)).toContain('Un párrafo escrito después de elegir la portada.');
      expect(row.cover_media_id).not.toBeNull();
    });
    await look(page, info, '9-cover-chosen-then-typing');
  });
});

test.describe('who may reach the desk', () => {
  test('a reader finds nothing at the desk, the editor or the preview', async ({ page }, info) => {
    await signIn(page, address(info, 'bystander'), '/es/blog');
    for (const path of ['/es/blog/escritorio', '/es/blog/escritorio/nuevo', '/es/blog/escritorio/018f3c2a-7b1e-7000-8abc-0123456789ab', '/es/blog/escritorio/not-an-id', '/es/blog/escritorio/018f3c2a-7b1e-7000-8abc-0123456789ab/vista-previa']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: es.NotFound.title })).toBeVisible();
      await expect(page.locator('head meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
    }
  });

  test('a visitor who is not signed in is sent to sign in and comes back', async ({ page }) => {
    await page.goto('/es/blog/escritorio/nuevo');
    await page.waitForURL(/\/es\/blog\/entrar\?next=%2Fes%2Fblog%2Fescritorio%2Fnuevo/);
  });
});

// The retry of the deletions that failed: a route the Netlify scheduled function calls with a bearer token, which nobody else may use
test.describe('the media cleanup retry', () => {
  test('answers only to its token, and says how many rows it ran and whether they finished', async ({ request }) => {
    expect((await request.post('/api/media-cleanup')).status()).toBe(401);
    expect((await request.post('/api/media-cleanup', { headers: { authorization: 'Bearer not-the-token' } })).status()).toBe(401);
    // Same number of characters as the token, more bytes: a refusal like any other, never a server error
    expect((await request.post('/api/media-cleanup', { headers: { authorization: `Bearer ${'é'.repeat(cleanupToken.length)}` } })).status()).toBe(401);
    const answer = await request.post('/api/media-cleanup', { headers: { authorization: `Bearer ${cleanupToken}` } });
    expect(answer.status()).toBe(200);
    expect(answer.headers()['cache-control']).toBe('no-store');
    expect(await answer.json()).toEqual({ rows: expect.any(Number), settled: true });
  });
});
