import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, type BrowserContext, expect, type Page, test, type TestInfo } from '@playwright/test';
import sharp from 'sharp';
import es from '../messages/es.json';
import { address, grantRole, mailsAfter, outboxMark, signIn, signInOnThisPage, standInDir, waitForMail, withDb } from './support';
import { cleanupToken, mediaBase } from '../scripts/e2e-data.mjs';

// M2, on the phone and on the desktop: an invited contributor writes a post, with a photo and its alt text, a topic and a territory, and sends it; an editor publishes
// it; it is live with its share card. Then spike 2's local half, on the server the run started and never rebuilt: the new address, the index, the author page,
// the topic page and the feed show it at once; a republish changes the page; an unpublish takes it away, and the feed and the author page with it.
const shots = '/private/tmp/claude-501/s/406078045024/editor';
mkdirSync(shots, { recursive: true });

// The browser's side of the media origin: the stand-in store's own files (media/ and og/), so what a page shows is what the server wrote
const serveMedia = async (context: BrowserContext, origin: string) =>
  context.route(`${mediaBase}**`, async (route) => {
    const key = new URL(route.request().url()).pathname.slice(1);
    const answer = /^(media|og)\//.test(key) ? await context.request.get(`${origin}/blog-static/standin-media/${key}`) : null;
    if (!answer) return route.fulfill({ status: 404 });
    return route.fulfill({ status: answer.status(), headers: answer.headers(), body: await answer.body() });
  });

const newVisitor = async (browser: Browser, info: TestInfo, origin: string) => {
  const context = await browser.newContext({ ...info.project.use, baseURL: origin });
  await serveMedia(context, origin);

  return { context, page: await context.newPage() };
};

// A phone photo as a phone writes it: sideways, with the place it was taken in its metadata
const photo = () =>
  sharp({ create: { width: 800, height: 1200, channels: 3, background: { r: 120, g: 140, b: 110 }, noise: { type: 'gaussian', mean: 128, sigma: 40 } } })
    .jpeg({ quality: 88 })
    .withMetadata({ orientation: 6, exif: { IFD0: { Make: 'PixelTest', ImageDescription: 'caption with a name' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '4/1 36/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '74/1 5/1 0/1' } } })
    .toBuffer();

// Inside <main>: while React reveals a Suspense boundary the same markup also sits in a hidden container at the end of <body>
const saved = (page: Page) => expect(page.getByRole('main').getByTestId('save-state')).toHaveAttribute('data-state', 'saved', { timeout: 15_000 });
const look = (page: Page, info: TestInfo, name: string, fullPage = true) => page.screenshot({ path: join(shots, `${info.project.name}-${name}.png`), fullPage });
const body = (page: Page) => page.getByRole('textbox', { name: es.Editor.body.label });
// Where the stand-in store and the stand-in CDN purge keep their files (the server's STANDIN_DIR): what the run deleted and what it asked the CDN to forget
const stored = (key: string) => join(standInDir, 'storage', key);
const purgedUrls = () => {
  try {
    return readdirSync(join(standInDir, 'purge')).flatMap((file) => (JSON.parse(readFileSync(join(standInDir, 'purge', file), 'utf8')) as { urls: string[] }).urls);
  } catch {
    return [];
  }
};
const publicOf = (key: string) => key.replace('staged/', 'media/');

test.describe('writing, publishing and unpublishing a post', () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 });
  test.slow();

  const state: { postId?: string; slug?: string; title?: string; handle?: string; mediaId?: string; ogUrl?: string; keys?: string[] } = {};

  test('an invited contributor writes a post on this screen and an editor publishes it with its share card', async ({ browser, baseURL, page }, info) => {
    const origin = baseURL ?? '';
    const chief = address(info, 'chief');
    const writer = address(info, 'writer');
    const handle = `e2e-${info.project.name}-pen`;
    const title = `Rutas de paz en el territorio ${info.project.name}`;
    Object.assign(state, { title, handle });

    // The editor-in-chief (an admin made by the script) invites the writer
    grantRole(chief, 'admin');
    await serveMedia(page.context(), origin);
    await signIn(page, chief, '/es/blog/escritorio/equipo');
    const mark = outboxMark();
    await page.getByRole('textbox', { name: es.Team.form.email }).fill(writer);
    await page.getByRole('textbox', { name: es.Team.form.handle }).fill(`@${handle}`);
    await page.getByRole('textbox', { name: es.Team.form.displayName }).fill(`Pen ${info.project.name}`);
    await page.getByRole('button', { name: es.Team.form.submit }).click();
    await expect(page.getByRole('status').filter({ hasText: writer })).toBeVisible();
    const link = (await waitForMail(writer, mark)).text.match(/https?:\/\/\S+\/es\/blog\/invitacion\/[\w-]+/)?.[0] ?? '';

    // The writer, on this project's screen, accepts and opens the desk
    const author = await newVisitor(browser, info, origin);
    await author.page.goto(link);
    await signInOnThisPage(author.page, writer);
    await author.page.getByRole('button', { name: es.Invite.accept }).click();
    await expect(author.page.getByRole('status').filter({ hasText: handle })).toBeVisible();
    await author.page.goto('/es/blog/escritorio');
    await expect(author.page.getByRole('heading', { level: 1, name: es.Desk.title })).toBeVisible();
    await expect(author.page.getByRole('main').getByText(es.Desk.mine.empty)).toBeVisible();
    // A contributor sees their own posts, not a review queue
    await expect(author.page.getByRole('heading', { name: es.Desk.queue.title })).toHaveCount(0);
    await look(author.page, info, '1-desk-empty');

    // A new post starts from a title
    await author.page.getByRole('link', { name: es.Desk.new }).click();
    await author.page.getByRole('textbox', { name: es.Editor.new.label }).fill(title);
    await author.page.getByRole('button', { name: es.Editor.new.submit }).click();
    await author.page.waitForURL(/\/es\/blog\/escritorio\/[0-9a-f-]{36}$/);
    state.postId = author.page.url().split('/').pop();
    await expect(author.page.getByRole('textbox', { name: es.Editor.title.label })).toHaveValue(title);

    const text = author.page;
    await text.getByRole('textbox', { name: es.Editor.summary.label }).fill('Cómo una vereda del Quindío tejió su ruta de regreso a la escuela, paso a paso.');
    await body(text).click();
    await text.getByRole('button', { name: es.Editor.toolbar.h2, exact: true }).click();
    await text.keyboard.type('El camino a la escuela');
    await text.keyboard.press('Enter');
    await text.keyboard.type('Cada mañana, un grupo de niñas y niños recorre dos kilómetros por la ladera. Lo hacen juntos, y el trayecto se volvió parte de su aprendizaje en el territorio.');
    await text.keyboard.press('Enter');
    await text.getByRole('button', { name: es.Editor.toolbar.bold, exact: true }).click();
    await text.keyboard.type('Una ruta que se cuida entre todos.');
    await expect(body(text).getByRole('heading', { level: 2, name: 'El camino a la escuela' })).toBeVisible();
    // What the person sees on the screen while writing: the toolbar docked at the bottom edge (the keyboard itself cannot be raised in headless Chrome)
    await look(text, info, '2a-writing-viewport', false);

    // The photo: its alt text is required before the button enables
    await text.getByRole('button', { name: es.Editor.toolbar.image, exact: true }).click();
    const dialog = text.getByRole('dialog', { name: es.Media.title });
    await dialog.getByTestId('image-file').setInputFiles({ name: 'ladera.jpg', mimeType: 'image/jpeg', buffer: await photo() });
    await expect(dialog.getByRole('button', { name: es.Media.submit })).toBeDisabled();
    await dialog.getByRole('textbox', { name: new RegExp(es.Media.alt.label) }).fill('Niñas y niños caminando por la ladera hacia la escuela');
    await look(text, info, '2-image-dialog');
    await dialog.getByRole('button', { name: es.Media.submit }).click();
    const picture = body(text).locator('img[data-media-id]');
    await expect(picture).toHaveCount(1, { timeout: 30_000 });
    state.mediaId = (await picture.getAttribute('data-media-id')) ?? '';
    await expect(picture).toHaveAttribute('alt', 'Niñas y niños caminando por la ladera hacia la escuela');
    await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);

    // Topic and territory
    await text.getByRole('combobox', { name: es.Editor.details.primary }).click();
    await text.getByRole('option').first().click();
    await text.getByRole('combobox', { name: es.Editor.details.territories }).click();
    await text.getByRole('option').first().click();
    await text.keyboard.press('Escape');
    await saved(text);
    await look(text, info, '3-editor-filled');

    // Not ready until it has everything: the checklist is gone and the button is on
    await expect(text.getByText(es.Editor.missing.title)).toHaveCount(0);
    await text.getByRole('button', { name: es.Editor.actions.submit, exact: true }).click();
    await expect(text.getByRole('status').filter({ hasText: es.Editor.submitted })).toBeVisible();
    await expect(text.getByText(es.Editor.status.in_review, { exact: true })).toBeVisible();
    // A contributor does not publish
    await expect(text.getByRole('button', { name: es.Editor.actions.publish, exact: true })).toHaveCount(0);

    // What the server holds: a finished upload, no original, no metadata in any variant, the body as a reference
    await withDb(async (db) => {
      const asset = (await db.query('select status, original_key, variants, alt, people_presence, post_id from media_assets where id = $1', [state.mediaId])).rows[0];
      expect(asset).toMatchObject({ status: 'ready', original_key: null, people_presence: 'none', post_id: state.postId });
      expect(asset.variants.length).toBeGreaterThanOrEqual(4);
      for (const variant of asset.variants as { key: string }[]) {
        const meta = await sharp(readFileSync(join(standInDir, 'storage', variant.key))).metadata();
        expect([meta.exif, meta.xmp, meta.iptc, meta.icc]).toEqual([undefined, undefined, undefined, undefined]);
      }
      const post = (await db.query('select status, body, slug from posts where id = $1', [state.postId])).rows[0];
      expect(post).toMatchObject({ status: 'in_review', slug: null });
      const image = JSON.stringify(post.body).match(/"type":"image","attrs":(\{[^}]*\})/)?.[1] ?? '';
      expect(JSON.parse(image)).toMatchObject({ mediaId: state.mediaId, width: 1200, height: 800 });
      expect(image).not.toContain('src');
    });
    expect(readdirSync(join(standInDir, 'storage', 'uploads')).filter((file) => file.startsWith(state.mediaId ?? '-'))).toEqual([]);

    // Private until a post that shows it is published: its variants are staged, nothing is public yet, and the desk's own route answers the writer
    // (never cached) and nobody else
    state.keys = await withDb(async (db) => ((await db.query('select variants from media_assets where id = $1', [state.mediaId])).rows[0].variants as { key: string }[]).map(({ key }) => key));
    expect(state.keys.every((key) => key.startsWith(`staged/${state.mediaId}/`))).toBe(true);
    expect(state.keys.every((key) => existsSync(stored(key)) && !existsSync(stored(publicOf(key))))).toBe(true);
    for (const key of state.keys) for (const where of [key, publicOf(key)]) expect((await author.context.request.get(`${origin}/blog-static/standin-media/${where}`)).status()).toBe(404);
    const source = (await picture.getAttribute('src')) ?? '';
    expect(source).toMatch(new RegExp(`^/es/blog/desk/${state.postId}/media/${state.mediaId}-\\d+\\.(webp|jpg)$`));
    const own = await author.context.request.get(`${origin}${source}`);
    expect([own.status(), own.headers()['cache-control']]).toEqual([200, 'private, no-store']);
    const anonymous = await browser.newContext();
    expect((await anonymous.request.get(`${origin}${source}`)).status()).toBe(401);
    await anonymous.close();
    const passerby = await newVisitor(browser, info, origin);
    // Someone who may write but has no part in this post: the 404 is about the post, not about the role. Their own address, because the reader of
    // "who may reach the desk" runs side by side with this test and a new sign-in code replaces the one before it for the same address
    const stranger = address(info, 'passerby');
    grantRole(stranger, 'contributor');
    await signIn(passerby.page, stranger);
    expect((await passerby.context.request.get(`${origin}${source}`)).status()).toBe(404);
    await passerby.context.close();
    await author.context.close();

    // The editor-in-chief finds it in the review queue, previews it, and publishes
    await page.goto('/es/blog/escritorio');
    await expect(page.getByRole('heading', { name: es.Desk.queue.title })).toBeVisible();
    await page.getByRole('link', { name: title }).first().click();
    await page.waitForURL(/\/es\/blog\/escritorio\/[0-9a-f-]{36}$/);
    await page.getByRole('link', { name: es.Editor.actions.preview }).click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Niñas y niños caminando por la ladera hacia la escuela' })).toBeVisible();
    await look(page, info, '4-preview');
    await page.getByRole('link', { name: es.Editor.preview.back }).click();

    // The cover is chosen by the illustrations flow (another workstream): a finished upload stands in for it, set the way that flow does, to prove
    // the revision keeps the cover and its alt text
    await withDb((db) => db.query('update posts set cover_media_id = $1 where id = $2', [state.mediaId, state.postId]));
    await page.getByRole('button', { name: es.Editor.actions.publish, exact: true }).click();
    const publishing = page.getByRole('dialog', { name: es.Editor.publish.title });
    await expect(publishing.locator('img')).toBeVisible({ timeout: 30_000 });
    await expect(publishing.getByText(es.Editor.publish.addressFirst)).toBeVisible();
    await look(page, info, '5-publish-dialog');
    await publishing.getByRole('button', { name: es.Editor.publish.confirm }).click();
    const live = page.getByRole('link', { name: es.Editor.actions.viewLive });
    await expect(live).toBeVisible({ timeout: 30_000 });
    state.slug = (await live.getAttribute('href'))?.split('/').pop() ?? '';
    expect(state.slug).toBe(`rutas-de-paz-en-el-territorio-${info.project.name}`);
    expect(mailsAfter(writer, mark).every((mail) => !mail.text.includes(state.slug ?? ''))).toBe(true);
    // Published: the public copies exist now, next to the private variants
    expect((state.keys ?? []).every((key) => existsSync(stored(key)) && existsSync(stored(publicOf(key))))).toBe(true);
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
    const alt = 'Niñas y niños caminando por la ladera hacia la escuela';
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
    writeFileSync(join(shots, `${info.project.name}-og-card.jpg`), bytes);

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
    await expect(page.getByText(es.Editor.pending)).toBeVisible();
    const visitor = await newVisitor(browser, info, origin);
    await visitor.page.goto(`/es/blog/${slug}`);
    await expect(visitor.page.getByText(added)).toHaveCount(0);

    await page.getByRole('button', { name: es.Editor.actions.republish }).click();
    const dialog = page.getByRole('dialog', { name: es.Editor.publish.republishTitle });
    await expect(dialog.getByText(es.Editor.publish.addressFirst)).toHaveCount(0);
    await dialog.getByRole('button', { name: es.Editor.publish.confirm }).click();
    await expect(page.getByText(es.Editor.pending)).toHaveCount(0, { timeout: 30_000 });
    await visitor.page.reload();
    await expect(visitor.page.getByRole('main').getByText(edited)).toBeVisible();
    expect(visitor.page.url()).toContain(`/es/blog/${slug}`);
    // The picture survived the edit: the cover and the one in the body, with the alt text the revision holds
    await expect(visitor.page.getByRole('main').getByRole('img', { name: 'Niñas y niños caminando por la ladera hacia la escuela' })).toHaveCount(2);
    await withDb(async (db) => {
      const revisions = (await db.query("select body from post_revisions where post_id = $1 and kind = 'published' order by created_at", [postId])).rows;
      expect(revisions).toHaveLength(2);
      expect(JSON.stringify(revisions[1].body)).toContain(state.mediaId);
      expect(JSON.stringify(revisions[1].body)).toContain(edited);
    });

    // Unpublish: a 404 on the address, and gone from the lists, the author page and the feed
    await page.getByRole('button', { name: es.Editor.actions.unpublish, exact: true }).click();
    await page.getByRole('dialog', { name: es.Editor.unpublishDialog.title }).getByRole('button', { name: es.Editor.unpublishDialog.confirm }).click();
    await expect(page.getByText(es.Editor.status.unpublished, { exact: true })).toBeVisible({ timeout: 30_000 });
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
    await page.getByRole('button', { name: es.Editor.actions.publish, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('img')).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole('button', { name: es.Editor.publish.confirm }).click();
    await expect(dialog.getByRole('alert').filter({ hasText: es.Editor.errors.illustrations })).toBeVisible();
    await withDb(async (db) => expect((await db.query('select status from posts where id = $1', [postId])).rows[0].status).toBe('unpublished'));
    await look(page, info, '8-publish-blocked-by-review');

    // An editor reviews it (what the illustrations flow does on its own screen): the same click now publishes, at the same address
    await withDb((db) => db.query('update generations set reviewed_at = now(), reviewed_by_id = (select id from users where email = $1) where id = $2', [chief, generationId]));
    await dialog.getByRole('button', { name: es.Editor.publish.confirm }).click();
    await expect(page.getByRole('link', { name: es.Editor.actions.viewLive })).toBeVisible({ timeout: 30_000 });
    await withDb(async (db) => expect((await db.query('select status, slug from posts where id = $1', [postId])).rows[0]).toEqual({ status: 'published', slug }));
  });

  test('an editor withdraws the picture of a published post: every copy goes, the post asks to be published again, and the audit trail keeps no one in it', async ({ browser, baseURL, page }, info) => {
    const origin = baseURL ?? '';
    const { postId, slug, mediaId } = state;
    const alt = 'Niñas y niños caminando por la ladera hacia la escuela';
    const chief = address(info, 'chief');
    const card = await withDb(async (db) => (await db.query('select og_image_key from posts where id = $1', [postId])).rows[0].og_image_key as string | null);
    expect(card).not.toBeNull();
    await serveMedia(page.context(), origin);
    await signIn(page, chief, `/es/blog/escritorio/${postId}`);
    await page.getByRole('button', { name: es.Editor.withdraw.openLabel.replace('{alt}', alt) }).click();
    const drawer = page.getByRole('dialog', { name: es.Editor.withdraw.dialogTitle });
    await drawer.getByRole('radio', { name: es.Editor.withdraw.reason.people_presence }).check();
    await look(page, info, '10-withdraw-dialog');
    await drawer.getByRole('button', { name: es.Editor.withdraw.confirm }).click();
    await expect(page.getByText(es.Editor.pending)).toBeVisible({ timeout: 30_000 });
    await expect(body(page).locator('img[data-media-id]')).toHaveCount(0);

    // Every copy of the bytes is gone, public and private, with the share card drawn over the cover, and the CDN was told about the public ones
    expect((state.keys ?? []).every((key) => !existsSync(stored(key)) && !existsSync(stored(publicOf(key))))).toBe(true);
    expect(existsSync(stored(card ?? '-'))).toBe(false);
    expect(purgedUrls()).toEqual(expect.arrayContaining([...(state.keys ?? []).map((key) => `${mediaBase}${publicOf(key)}`), `${mediaBase}${card}`]));
    const visitor = await newVisitor(browser, info, origin);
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
      expect(event).toEqual([{ actor: true, entity_type: 'media', data: { reason: 'people_presence', postIds: [postId] } }]);
      expect((await db.query('select count(*)::int as n from media_cleanup where $1 = any(media_ids)', [mediaId])).rows[0].n).toBe(0);
    });

    // Publishing it again writes a revision without the picture
    await page.getByRole('button', { name: es.Editor.actions.republish }).click();
    await page.getByRole('dialog', { name: es.Editor.publish.republishTitle }).getByRole('button', { name: es.Editor.publish.confirm }).click();
    await expect(page.getByText(es.Editor.pending)).toHaveCount(0, { timeout: 30_000 });
    await visitor.page.reload();
    await expect(visitor.page.getByRole('main').getByRole('img', { name: alt })).toHaveCount(0);
    await visitor.context.close();
  });
});

test.describe('the illustrations panel on the editor screen', () => {
  test('choosing a cover there does not make the next autosave a conflict', async ({ page }, info) => {
    const writer = address(info, 'illustrator');
    grantRole(writer, 'contributor');
    const userId = await withDb(async (db) => (await db.query<{ id: string }>('select id from users where email = $1', [writer])).rows[0]?.id);
    const postId = randomUUID();
    await withDb((db) =>
      db.query(`insert into posts (id, title, summary, created_by_id) values ($1, 'A path through the coffee hills', 'How a family learns the route by walking it together.', $2)`, [postId, userId]),
    );
    await signIn(page, writer, `/es/blog/escritorio/${postId}`);
    const cover = page.getByRole('region', { name: es.Illustrations.purposes.cover.title });
    await cover.getByRole('button', { name: es.Illustrations.purposes.cover.request }).click();
    await expect(page.getByRole('img', { name: /^Propuesta \d$/ })).toHaveCount(3, { timeout: 30_000 });
    const card = page.getByRole('listitem').filter({ has: page.getByRole('img', { name: 'Propuesta 1' }) }).first();
    await card.getByRole('textbox', { name: es.Illustrations.alt.label }).fill('Colinas de papel en capas, con una finca al fondo');
    await card.getByRole('button', { name: es.Illustrations.actions.choose }).click();
    await expect(page.getByRole('status').filter({ hasText: es.Illustrations.notices.chosen })).toBeVisible();
    // Choosing moves the post's own timestamp, which the editor's autosave uses as its version: the writer goes on typing and the save must be accepted
    await body(page).click();
    await page.keyboard.type('Un párrafo escrito después de elegir la portada.');
    await saved(page);
    await expect(page.getByRole('main').getByTestId('save-state')).not.toHaveAttribute('data-error', /.+/);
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
