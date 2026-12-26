import { randomUUID } from 'node:crypto';
import { expect, type Page, type TestInfo } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { test } from './arrived';
import { addPost, describe, fromMore, fromRow, openPost, paragraph, sendBack } from './desk-support';
import { bodyOf, dropFile, fixtures, grantRole, makeWriter, photo, primaryOf, requestCode, saved, serveMedia, signIn, signInOnThisPage, titleOf, withDb } from './support';

// What a phone needs that no other project sees: every field at 16 px or more (iOS zooms the page into a smaller one and leaves it off the edge, which
// neither Playwright's WebKit nor Chromium imitates, so the size is what can be held) and every control 44 px high. axe's target-size asks for 24
const blank = '/es/blog/escritorio/nuevo';
const emailOf = (info: TestInfo, person: string) => `${info.project.name}-${person}@example.test`;

const fits = async (page: Page, info: TestInfo, screen: string) => {
  // Settled first: a dialog and the drawer grow into place, and a box measured on the way is smaller than it is.
  // Only what runs on time: the bar's edge follows the scroll and never finishes
  await expect
    .poll(async () => {
      await page.waitForTimeout(100);
      return page.evaluate(() => document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState !== 'finished').length);
    })
    .toBe(0);
  await page.screenshot({ path: info.outputPath(`${screen}.png`) });
  const { fields, targets, width } = await page.evaluate(() => {
    const root = document.querySelector('main') ?? document.body;
    const dialogs = [...document.querySelectorAll('[role="dialog"]')];
    // The site's header and footer are the reader's pages', not a screen's; the desk's bars are the desk's
    const mine = (element: Element) => root.contains(element) || dialogs.some((dialog) => dialog.contains(element)) || (location.pathname.includes('/escritorio') && document.body.contains(element));
    const seen = (element: Element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && element.getBoundingClientRect().width > 1 && !element.closest('[aria-hidden="true"]');
    const nameOf = (element: Element) => (element.getAttribute('aria-label') ?? (element.textContent?.trim() || element.id)).slice(0, 40);
    const all = (selector: string) => [...document.querySelectorAll(selector)].filter((element) => mine(element) && seen(element));
    const fields = all('input:not([type="radio"], [type="checkbox"], [type="file"]), textarea, select, [contenteditable="true"]').map((element) => ({ name: nameOf(element), size: Number.parseFloat(getComputedStyle(element).fontSize) }));
    const targets = all('button, a[href], [role="option"], input:not([type="file"]), textarea, select')
      // A link in the middle of a sentence is as tall as the sentence's line
      .filter((element) => !element.matches('p a, [contenteditable="true"] a, article a'))
      .map((element) => {
        // A radio is pressed on its words too
        const box = (element.matches('[type="radio"], [type="checkbox"]') ? ((element as HTMLInputElement).labels?.[0] ?? element) : element).getBoundingClientRect();
        return { name: nameOf(element), height: Math.round(box.height), width: Math.round(box.width) };
      });

    return { fields, targets, width: document.documentElement.scrollWidth - window.innerWidth };
  });
  expect(fields.filter(({ size }) => size < 16), `${screen}: fields under 16 px`).toEqual([]);
  // A digit of the code is one of six in a row: as tall as the rest, and as wide as the row lets it be
  expect(targets.filter(({ name, height, width: across }) => height < 44 || (across < 44 && !/^Dígito/.test(name))), `${screen}: controls under 44 px`).toEqual([]);
  expect(targets.length, `${screen} has controls`).toBeGreaterThan(0);
  expect(width, `${screen} fits the width`).toBeLessThanOrEqual(0);

  return { fields: fields.length, targets: targets.length };
};

test('signing in, the byline and the account', async ({ page }, info) => {
  const email = emailOf(info, 'account');
  grantRole(email, 'contributor');
  await page.goto('/es/blog/entrar?next=%2Fes%2Fblog%2Fescritorio');
  await requestCode(page, email);
  await expect(page.getByRole('textbox', { name: 'Dígito 6 de 6' })).toBeVisible();
  await fits(page, info, 'code');
  await page.goto('/es/blog/entrar?next=%2Fes%2Fblog%2Fescritorio');
  await expect(page.getByRole('button', { name: es.SignIn.sendCode })).toBeEnabled({ timeout: 15_000 });
  await fits(page, info, 'sign-in');
  await signInOnThisPage(page, email);
  await expect(page.getByRole('textbox', { name: es.Byline.label })).toBeVisible();
  await fits(page, info, 'byline');
  await page.goto('/es/blog/cuenta');
  await expect(page.getByRole('main').getByText(email)).toBeVisible();
  await fits(page, info, 'account');
  await page.getByRole('main').getByRole('button', { name: es.Account.delete.open }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await fits(page, info, 'delete-account');
});

test('the desk and the team', async ({ page }, info) => {
  const email = emailOf(info, 'desk');
  await makeWriter(email, 'admin', 'Dana Ríos');
  await makeWriter(emailOf(info, 'mate'), 'contributor', 'Mateo Sol');
  const { rows } = await withDb((db) => db.query("insert into posts (id, title, created_by_id) select gen_random_uuid(), 'Un borrador para la papelera', id from users where email = $1 returning id", [email]));
  expect(rows).toHaveLength(1);
  await signIn(page, email, '/es/blog/escritorio');
  await expect(page.getByRole('link', { name: 'Un borrador para la papelera' })).toBeVisible();
  await fits(page, info, 'desk');
  // At least five posts on an iPhone's screen, each with a title of two lines, whatever is over the list. The filters are one row
  for (const index of [1, 2, 3, 4, 5]) await addPost(email, `Una entrada con un título largo que ocupa dos líneas del teléfono ${index}`);
  const size = page.viewportSize();
  await page.setViewportSize({ width: 393, height: 852 });
  await page.reload();
  await expect(page.getByRole('link', { name: /largo que ocupa dos líneas del teléfono 5/ }).first()).toBeVisible();
  const whole = await page.getByRole('row').evaluateAll((rows) => rows.filter((row) => row.getBoundingClientRect().bottom <= window.innerHeight).length);
  expect(whole).toBeGreaterThanOrEqual(5);
  expect((await page.getByRole('group', { name: es.Desk.filter }).boundingBox())?.height).toBeLessThan(60);
  await fits(page, info, 'desk-full');
  // Every filter whole and in sight, and every name whole, on the narrowest phone too: long names, a cover beside the title, and each state
  const names = ['María Fernanda Castiblanco Rodríguez', 'Juan Sebastián de la Hoz Villamizar'];
  await withDb(async (db) => {
    const authors = await Promise.all(names.map(async (name) => String((await db.query("insert into authors (id, handle, display_name) values (gen_random_uuid(), 'n' || substr(md5(random()::text), 1, 12), $1) returning id", [name])).rows[0].id)));
    const { rows: posts } = await db.query("select p.id, p.created_by_id from posts p join users u on u.id = p.created_by_id where u.email = $1 and p.title like 'Una entrada con%' order by p.title", [email]);
    const states = ['draft', 'in_review', 'unpublished', 'draft'];
    for (const [index, state] of states.entries()) {
      const media = await db.query("insert into media_assets (id, owner_user_id, post_id, kind, status, variants, width, height) values (gen_random_uuid(), $1, $2, 'upload', 'ready', $3, 640, 480) returning id", [posts[index].created_by_id, posts[index].id, JSON.stringify([{ key: 'staged/none/640.webp', width: 640, height: 480, format: 'webp', bytes: 1 }])]);
      await db.query("update posts set status = $2, cover_media_id = $3, cover_alt = 'Un camino', draft_taxonomy = jsonb_set(draft_taxonomy, '{authorIds}', jsonb_build_array($4::text)) where id = $1", [posts[index].id, state, media.rows[0].id, authors[index % 2]]);
    }
  });
  const inside = (boxes: Element[]) =>
    boxes.map((element) => {
      const box = element.getBoundingClientRect();

      return { text: element.textContent, whole: box.left >= 0 && box.right <= window.innerWidth && element.scrollWidth <= element.clientWidth + 1 && getComputedStyle(element).textOverflow !== 'ellipsis', wide: box.width > 40 };
    });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.reload();
    for (const name of names) await expect(page.getByRole('row').getByText(name, { exact: true }).first()).toBeVisible();
    const filters = await page.getByRole('group', { name: es.Desk.filter }).getByRole('button').evaluateAll(inside);
    expect(filters).toHaveLength(5);
    expect(filters.filter(({ whole }) => !whole), `filters at ${width}`).toEqual([]);
    for (const name of names) expect((await page.getByRole('row').getByText(name, { exact: true }).evaluateAll(inside)).filter(({ whole, wide }) => !whole || !wide), `names at ${width}`).toEqual([]);
    await fits(page, info, `desk-${width}`);
  }
  if (size) await page.setViewportSize(size);
  // From the list to a post and back, the bar is as tall
  const barHeight = () => page.locator('header').filter({ visible: true }).first().evaluate((bar) => bar.getBoundingClientRect().height);
  const onTheDesk = await barHeight();
  await page.getByRole('link', { name: 'Un borrador para la papelera' }).click();
  await expect(titleOf(page)).toBeVisible();
  expect(await barHeight()).toBe(onTheDesk);
  await page.goto('/es/blog/escritorio');
  await page.getByRole('button', { name: es.Desk.more.replace('{title}', 'Un borrador para la papelera') }).click();
  await fits(page, info, 'desk-row');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await fromRow(page, 'Un borrador para la papelera', es.Desk.trash);
  await expect(page.getByRole('button', { name: es.Desk.undo })).toBeVisible();
  // The notice never covers the end of the list, however narrow the phone and however large its text
  await page.setViewportSize({ width: 320, height: 568 });
  for (const times of [1, 2]) {
    // The text styles are in px, so the text itself is what grows
    await page.getByRole('main').evaluate((main, factor) => {
      const sizes = [...main.querySelectorAll<HTMLElement>('*')].map((element) => [element, Number.parseFloat(getComputedStyle(element).fontSize)] as const);
      for (const [element, value] of sizes) element.style.fontSize = `${value * factor}px`;
      window.scrollTo(0, document.documentElement.scrollHeight);
    }, times);
    await expect
      .poll(async () => {
        const bin = await page.getByRole('button', { name: /Papelera/ }).boundingBox();
        const notice = await page.getByRole('status').filter({ hasText: es.Desk.undo }).boundingBox();

        return bin && notice && notice.y - (bin.y + bin.height);
      }, `the notice under the list, text ${times} times as large`)
      .toBeGreaterThanOrEqual(8);
    expect(await page.getByRole('button', { name: es.Desk.undo }).evaluate((button) => [button, ...button.querySelectorAll('*')].every((each) => each.scrollWidth <= each.clientWidth + 1)), 'its button is whole').toBe(true);
  }
  await page.getByRole('main').evaluate((main) => main.querySelectorAll<HTMLElement>('*').forEach((element) => element.style.removeProperty('font-size')));
  if (size) await page.setViewportSize(size);
  await page.getByRole('button', { name: /Papelera/ }).click();
  await fits(page, info, 'desk-bin');
  await page.goto('/es/blog/escritorio/equipo');
  await expect(page.getByText('Mateo Sol')).toBeVisible();
  await fits(page, info, 'team');
  // The three sections, the person, the language and the theme are whole on the narrowest phone too, in both languages
  for (const [path, title] of [['/es/blog/escritorio/etiquetas', es.Labels.title], ['/en/blog/desk/labels', en.Labels.title]] as const)
    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await fits(page, info, `labels-${width}`);
      const bar = await page.getByRole('banner').locator('a, button').filter({ visible: true }).evaluateAll((all) => all.map((each) => each.getBoundingClientRect().toJSON() as DOMRect));
      const apart = (one: DOMRect, other: DOMRect) => one.right <= other.left + 1 || other.right <= one.left + 1 || one.bottom <= other.top + 1 || other.bottom <= one.top + 1;
      expect(bar.length).toBeGreaterThanOrEqual(6);
      expect(bar.every((one, index) => one.left >= 0 && one.right <= width && bar.slice(index + 1).every((other) => apart(one, other))), `the bar at ${width}: ${JSON.stringify(bar)}`).toBe(true);
    }
  if (size) await page.setViewportSize(size);
});

test('writing: the photo, the link, the drawer and the publish dialog', async ({ page, baseURL }, info) => {
  test.slow();
  const email = emailOf(info, 'writer');
  await serveMedia(page.context(), baseURL ?? '');
  await makeWriter(email, 'admin', 'Vera Luna');
  await signIn(page, email, blank);
  await titleOf(page).fill('La foto que no cabía');
  await fits(page, info, 'sheet');
  // One row at the top, and a toolbar with nothing off the edge down to the narrowest phone
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await page.locator('header').evaluate((bar) => bar.getBoundingClientRect().height), `the bar at ${width} is one row`).toBeLessThanOrEqual(65);
    const tools = await page.getByRole('toolbar').locator('[data-tool]').evaluateAll((all) => all.map((tool) => tool.getBoundingClientRect()).map(({ left, right, width: across }) => ({ inside: left >= 0 && right <= window.innerWidth, across })));
    expect(tools, `the toolbar at ${width}`).toHaveLength(7);
    expect(tools.every(({ inside, across }) => inside && across >= 44), `the toolbar at ${width}`).toBe(true);
  }
  await page.setViewportSize(info.project.use.viewport ?? { width: 390, height: 844 });
  await bodyOf(page).click();
  await page.keyboard.type('Un párrafo antes de la foto.');
  await page.keyboard.press('Enter');
  const file = { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await photo() };
  await dropFile(bodyOf(page), file);
  await expect(page.locator('[data-missing="photo"]')).toBeVisible({ timeout: 30_000 });
  await fits(page, info, 'photo');
  await dropFile(page.getByRole('button', { name: es.Editor.cover.addPhone }), file);
  await expect(page.locator('[data-missing="cover"]')).toBeVisible({ timeout: 30_000 });
  await fits(page, info, 'cover');
  await saved(page);

  // What is missing comes with a way to it, in the same dialog
  await primaryOf(page).click();
  await expect(page.getByRole('dialog').getByText(es.Editor.publish.missing.coverAlt)).toBeVisible();
  await fits(page, info, 'missing');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await describe(page, 'photo', 'Un camino de montaña');
  await fits(page, info, 'photo-chosen');
  await bodyOf(page).getByRole('button', { name: es.Editor.photo.more }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await fits(page, info, 'photo-more');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await describe(page, 'cover', 'Un camino de montaña');
  await fits(page, info, 'cover-chosen');
  await bodyOf(page).getByText('Un párrafo').click();
  await page.getByRole('toolbar').getByRole('button', { name: es.Editor.tools.link }).click();
  await expect(page.getByRole('textbox', { name: es.Editor.link.label })).toBeVisible();
  await fits(page, info, 'link');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await fromMore(page, es.Editor.find.title);
  await page.keyboard.type('camino');
  await fits(page, info, 'find');
  await page.keyboard.press('Escape');
  await expect(bodyOf(page)).toBeFocused();

  // The two sheets of the toolbar and the bar's "…": all of it inside the screen and tall enough for a thumb
  for (const [tool, screen] of [['add', 'sheet-add'], ['style', 'sheet-style']] as const) {
    await page.locator(`[data-tool="${tool}"]`).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await fits(page, info, screen);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(bodyOf(page)).toBeFocused();
  }
  await page.getByRole('button', { name: es.Editor.actions.more }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await fits(page, info, 'sheet-more');
  await page.getByRole('dialog').getByRole('button', { name: es.Editor.actions.properties }).click();
  const labels = page.getByRole('combobox', { name: es.Editor.details.labels });
  await labels.fill('memoria');
  await labels.press('Enter');
  await labels.blur();
  await fits(page, info, 'drawer');
  await page.getByRole('combobox', { name: es.Editor.details.territories }).click();
  await expect(page.getByRole('option').first()).toBeVisible();
  await fits(page, info, 'drawer-options');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: es.Editor.actions.properties }).getByRole('button', { name: es.Common.close }).click();
  await saved(page);

  await primaryOf(page).click();
  const dialog = page.getByRole('dialog', { name: es.Editor.publish.titles.publish });
  await expect(dialog.locator('img')).toBeVisible({ timeout: 30_000 });
  await fits(page, info, 'publish');
  await dialog.getByRole('button', { name: es.Editor.publish.confirm.publish }).click();
  await expect(page.getByRole('link', { name: es.Editor.publish.done.view })).toBeVisible({ timeout: 30_000 });
  await fits(page, info, 'published');
});

test('what an editor opens: a post sent to review, its illustrations, and the withdrawal of a photo from a published one', async ({ page, baseURL }, info) => {
  const email = emailOf(info, 'editor');
  await serveMedia(page.context(), baseURL ?? '');
  await makeWriter(email, 'admin', 'Edda Mar');
  const sent = randomUUID();
  await withDb(async (db) => {
    const media = (await db.query("select cover_media_id as id from post_revisions where cover_media_id is not null limit 1")).rows[0].id;
    await db.query(
      `insert into posts (id, title, summary, body, cover_media_id, created_by_id, status, draft_taxonomy)
       select $1, 'Una entrada en revisión', 'Un resumen.', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Un texto."}]}]}', $2, u.id, 'in_review',
         jsonb_build_object('authorIds', jsonb_build_array(a.id::text), 'termIds', '[]'::jsonb, 'primaryTopicId', null) from users u join authors a on a.user_id = u.id where u.email = $3`,
      [sent, media, email],
    );
    for (const kind of ['snapshot', 'submitted']) {
      await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select gen_random_uuid(), id, $2, title, summary, body, format, draft_taxonomy from posts where id = $1", [sent, kind]);
    }
  });
  await signIn(page, email, `/es/blog/escritorio/${sent}`);
  await expect(page.getByRole('button', { name: es.Editor.actions.publish, exact: true })).toBeVisible();
  await fits(page, info, 'review');
  await sendBack(page);
  await expect(page.getByRole('dialog', { name: es.Editor.review.returnTitle })).toBeVisible();
  await fits(page, info, 'send-back');
  await page.goto(`/es/blog/escritorio/${sent}/vista-previa`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await fits(page, info, 'preview');
  await page.goto(`/es/blog/escritorio/${sent}/ilustraciones`);
  await page.getByRole('button', { name: es.Illustrations.purposes.cover.request }).click();
  await expect(page.getByRole('img', { name: /^Propuesta \d$/ })).toHaveCount(3, { timeout: 30_000 });
  await fits(page, info, 'illustrations');
  const cover = (await withDb((db) => db.query("select p.id from posts p join post_revisions r on r.id = p.published_revision_id where p.slug = $1", [fixtures.posts.cover]))).rows[0].id;
  await page.goto(`/es/blog/escritorio/${cover}`);
  await fromMore(page, es.Editor.withdraw.title);
  await page.getByRole('button', { name: new RegExp(`^${es.Editor.withdraw.openLabel.replace('{alt}', '')}`) }).first().click();
  await expect(page.getByRole('radio', { name: es.Editor.withdraw.reason.other })).toBeVisible();
  await fits(page, info, 'withdraw');
});

test('the bar over the text says its state, its save and what is next, whole, on the narrowest phone', async ({ page, baseURL }, info) => {
  test.slow();
  for (const role of ['contributor', 'editor'] as const) {
    const { id } = await openPost(page, info, baseURL, `barra-${role}`, undefined, role);
    if (role === 'editor') {
      const revision = randomUUID();
      await withDb(async (db) => {
        await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select $2, id, 'published', title || ' de antes', summary, body, format, draft_taxonomy from posts where id = $1", [id, revision]);
        await db.query("update posts set slug = $2, published_revision_id = $3, last_published_at = now() - interval '10 years', first_published_at = now() - interval '10 years' where id = $1", [id, `barra-${id}`, revision]);
      });
    }
    for (const width of [320, 375, 390, 420, 430]) {
      await page.setViewportSize({ width, height: 700 });
      for (const status of role === 'editor' ? ['published', 'draft', 'unpublished'] : ['draft', 'in_review', 'unpublished']) {
        await withDb((db) => db.query('update posts set status = $2 where id = $1', [id, status]));
        await page.reload();
        await expect(page.getByTestId('save-state')).toContainText(es.Editor.save.saved);
        const cut = await page.locator('header [data-status], [data-testid="save-state"]').evaluateAll((all) => all.filter((each) => {
          // Cut by itself, or by whatever is around it
          for (let around = each.parentElement; around; around = around.parentElement) if (getComputedStyle(around).overflowX !== 'visible' && around.getBoundingClientRect().right < each.getBoundingClientRect().right - 0.5) return true;

          return each.scrollWidth > each.clientWidth;
        }).map((each) => each.textContent));
        expect(cut, `${role}, ${status} at ${width}`).toEqual([]);
        // What is out and has something its readers do not see is one state, here too
        if (status === 'published') await expect(page.locator('header [data-status]')).toContainText(es.Editor.status.changed);
        await fits(page, info, `bar-${role}-${status}-${width}`);
      }
    }
    await expect(primaryOf(page)).toHaveAccessibleName(role === 'editor' ? es.Editor.actions.publish : /^Enviar/);
    await page.context().clearCookies();
  }
});

test('a phone never sees the desktop\'s screen: not in the page the server sends, nor in any frame while the scripts arrive', async ({ page, baseURL }, info) => {
  const { id } = await openPost(page, info, baseURL, 'primera', undefined, 'contributor');
  await withDb((db) => db.query("update posts set status = 'in_review' where id = $1", [id]));
  await page.setViewportSize({ width: 320, height: 700 });
  // The scripts take their time, so the server's page is on the screen for a while, and every frame is looked at from before they run
  await page.route(/\/_next\/static\/.*\.js/, (route) => new Promise((done) => setTimeout(done, 400)).then(() => route.continue()));
  await page.addInitScript(() => {
    const seen = new Set<string>();
    const look = () => {
      const primary = document.querySelector<HTMLElement>('[data-testid="primary"]');
      const save = document.querySelector('[data-testid="save-state"]');
      // The long words are the desktop's, and so is a toolbar that is not at the foot of the screen
      // React keeps what is still arriving in a box that is not drawn
      if (primary?.checkVisibility()) seen.add(primary.innerText.trim() === '' ? 'the short word' : `the button says ${primary.innerText}`);
      if (save?.checkVisibility() && save.scrollWidth > save.clientWidth) seen.add('the save state is cut');
      for (const bar of document.querySelectorAll('[role="toolbar"]')) if (bar.getBoundingClientRect().top < window.innerHeight / 2) seen.add('the toolbar of a desktop');
      if (document.querySelector('[contenteditable="true"]')) seen.add('the text');
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    Object.assign(window, { seen });
  });
  await page.goto(`/es/blog/escritorio/${id}`);
  const seen = () => page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen].toSorted());
  await expect.poll(seen).toContain('the text');
  await expect(page.getByTestId('save-state')).toContainText(es.Editor.save.saved);
  expect(await seen()).toEqual(['the short word', 'the text']);
});

test('the sheets of the text and of a table have names, and room for a thumb', async ({ page, baseURL }, info) => {
  await openPost(page, info, baseURL, 'hojas', [paragraph('Antes'), { type: 'table', content: [{ type: 'tableRow', content: ['Hora', 'Lugar'].map((words) => ({ type: 'tableCell', content: [paragraph(words)] })) }] }]);
  const failures: string[] = [];
  page.on('console', (message) => message.type() === 'error' && /FORMATTING_ERROR|MISSING_MESSAGE/.test(message.text()) && failures.push(message.text()));
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [words, name] of [['Antes', es.Editor.tools.styleTitle], ['Lugar', es.Editor.table.label]] as const) {
      await bodyOf(page).getByText(words).click();
      await page.locator('[data-tool="style"]').click();
      await expect(page.getByRole('dialog', { name })).toBeVisible();
      await fits(page, info, `sheet-${words}-${width}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  }
  // A save that does not arrive says so, in words
  await page.route('**/*', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await bodyOf(page).getByText('Antes').click();
  await page.keyboard.type('x');
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'failed', { timeout: 15_000 });
  await expect(page.getByTestId('save-state')).toContainText('Sin guardar');
  await expect(page.getByTestId('save-state')).not.toContainText(/Editor\.|</);
  await page.screenshot({ path: info.outputPath('failed.png') });
  expect(failures).toEqual([]);
  await page.unrouteAll();
  await saved(page);
});
