import type { APIRequestContext, Page } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { enterAs } from './desk-support';
import { expectEnglish, leaksOf } from './english-support';
import { make, visitsIn } from './every-page';
import { address, bodyOf, codeOf, expect, fixtures, grantRole, makeWriter, mailsAfter, newVisitor, outboxMark, requestCode, signInOnThisPage, test, titleOf, waitForMail, withDb } from './support';

const { posts, topics, territories, authors, oldAtBuild } = fixtures;
const switchOf = (page: Page) => page.getByRole('navigation', { name: /^(Idioma|Language)$/ }).filter({ visible: true });
const to = (page: Page, language: 'es' | 'en') => switchOf(page).getByRole('link', { name: language === 'es' ? 'ES Español' : 'EN English' });
const more = (page: Page, locale: 'es' | 'en') => page.getByRole('button', { name: (locale === 'en' ? en : es).Editor.actions.more });

test('nothing on an English page is in Spanish without saying so, and no link leaves for a Spanish page other than a post', async ({ page, baseURL }, info) => {
  test.setTimeout(240_000);
  const made = await make(page, info);
  for (const [file, screens] of Object.entries(visitsIn('en'))) {
    for (const { at, as, shows, bar } of screens) {
      const path = at(made);
      await test.step(`${file}: ${path} ${as ?? 'nobody'}`, async () => {
        await page.context().clearCookies();
        if (as) await enterAs(page, made[as], baseURL ?? '');
        await page.goto(path);
        await expect(shows(page)).toBeVisible({ timeout: 15_000 });
        // A post has one page, in the language it is written in
        if (path === `/en/blog/${posts.cover}`) return expect(page).toHaveURL(`/es/blog/${posts.cover}`);
        await expectEnglish(page, path);
        // The bar over a text to review has all it does in sight on a desktop
        if (!bar || (as === 'editor' && !info.project.name.startsWith('phone'))) return;
        await more(page, 'en').click();
        await expect(page.getByRole('menu').or(page.getByRole('dialog', { name: en.Editor.actions.more }))).toBeVisible();
        await expectEnglish(page, `${path}, its "…"`);
      });
    }
  }
  // The check itself sees Spanish where there is some
  await page.goto('/es/blog');
  await page.locator('html').evaluate((html) => html.setAttribute('lang', 'en'));
  const { words, links } = await leaksOf(page);
  expect(words.length).toBeGreaterThan(5);
  expect(links).toContain('/es/privacidad');
});

test('the switch keeps the person on the same page, both ways, on every page', async ({ page, baseURL }, info) => {
  test.setTimeout(240_000);
  const made = await make(page, info);
  const [spanish, english] = [visitsIn('es'), visitsIn('en')];
  for (const [file, screens] of Object.entries(spanish)) {
    for (const [index, { at, as, shows, bar }] of screens.entries()) {
      const other = english[file]?.[index];
      const path = at(made);
      // An address made up on each call has no pair
      if (!other || /\/[0-9a-f-]{36}$/.test(path) && at(made) !== path) continue;
      const isPost = path === `/es/blog/${posts.cover}` || path.endsWith('a-post-nobody-wrote');
      await test.step(`${file}: ${path}`, async () => {
        await page.context().clearCookies();
        if (as) await enterAs(page, made[as], baseURL ?? '');
        await page.goto(path);
        await expect(shows(page)).toBeVisible({ timeout: 15_000 });
        if (bar && as === 'writer') {
          await more(page, 'es').click();
          await page.getByRole('menuitem', { name: 'English' }).or(page.getByRole('dialog').getByRole('button', { name: 'English' })).click();
        } else if (bar && (await switchOf(page).count()) === 0) {
          await more(page, 'es').click();
          await page.getByRole('dialog').getByRole('button', { name: 'English' }).click();
        } else {
          const link = to(page, 'en');
          const box = await link.boundingBox();
          expect(Math.min(box?.width ?? 0, box?.height ?? 0), path).toBeGreaterThanOrEqual(44);
          await link.click();
        }
        await expect(page).toHaveURL(isPost ? '/en/blog' : other.at(made));
        if (isPost) return;
        await expect(other.shows(page)).toBeVisible({ timeout: 15_000 });
        if (bar) return;
        await to(page, 'es').click();
        await expect(page).toHaveURL(path);
      });
    }
  }
});

test('the switch keeps the filter of the desk and where a sign-in was going, and a phone shows only the other language', async ({ page, baseURL }, info) => {
  const { writer } = await make(page, info);
  await page.goto('/es/blog/entrar?next=%2Fes%2Fblog%2Fescritorio%2Fnuevo');
  await to(page, 'en').click();
  await expect.poll(() => new URL(page.url()).searchParams.get('next')).toBe('/en/blog/desk/new');
  await enterAs(page, writer, baseURL ?? '');
  await page.goto('/es/blog/escritorio?mostrar=borradores');
  await to(page, 'en').click();
  await expect(page).toHaveURL('/en/blog/desk?mostrar=borradores');
  await expect(page.getByRole('button', { name: new RegExp(`^${en.Desk.tabs.drafts} \\d+$`) })).toHaveAttribute('aria-pressed', 'true');
  await expect(switchOf(page).getByRole('link')).toHaveCount(info.project.name.startsWith('phone') ? 1 : 2);
});

test('the bars stay whole in both languages for a person who is in, down to 320 px, with letters wider than here', async ({ page, baseURL }, info) => {
  test.setTimeout(120_000);
  // Who edits has one more link in the desk's bar
  const { editor } = await make(page, info);
  await enterAs(page, editor, baseURL ?? '');
  for (const locale of ['en', 'es'] as const) {
    for (const width of info.project.name.startsWith('phone') ? [320, 360, 390] : [780, 992, 1024, 1280]) {
      await page.setViewportSize({ width, height: 760 });
      for (const path of [`/${locale}/blog`, visitsIn(locale)['blog/account']?.[0]?.at({ own: '', sent: '' }) ?? '', visitsIn(locale)['(desk)/blog/desk/(list)']?.[0]?.at({ own: '', sent: '' }) ?? '']) {
        await page.goto(path);
        await expect(switchOf(page)).toBeVisible();
        if (path === `/${locale}/blog`) await expect(page.getByRole('banner').getByRole('link', { name: /^(Desk|Escritorio|My account|Mi cuenta)$/ })).toBeVisible();
        // Linux draws the same words a little wider: some 5 % more
        await page.addStyleTag({ content: 'header * { letter-spacing: 0.03em !important; }' });
        const { over, met } = await switchOf(page).evaluate((nav) => {
          const bar = nav.closest('header') ?? nav.parentElement?.parentElement ?? nav;
          const parts = [...bar.querySelectorAll('a, button')].filter((each) => each.checkVisibility()).map((each) => ({ name: each.textContent || each.getAttribute('aria-label'), box: each.getBoundingClientRect() }));

          return {
            // A fixed bar never makes the page wider: what is out of it is out of sight
            over: Math.max(document.documentElement.scrollWidth, ...parts.map(({ box }) => Math.ceil(box.right))) - window.innerWidth,
            met: parts.flatMap(({ name, box }, a) => parts.slice(a + 1).flatMap((other) => (box.left < other.box.right - 0.5 && other.box.left < box.right - 0.5 && box.top < other.box.bottom - 0.5 && other.box.top < box.bottom - 0.5 ? [`${name} / ${other.name}`] : []))),
          };
        });
        expect(met, `${path} at ${width}`).toEqual([]);
        expect(over, `${path} at ${width}`).toBeLessThanOrEqual(0);
      }
    }
  }
});

test.describe('what is asked once', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop-light', 'the same on every project: it runs once'));

  const hop = async (request: APIRequestContext, path: string) => {
    const response = await request.get(path, { maxRedirects: 0 });
    return { status: response.status(), location: response.headers().location };
  };

  test('a Spanish post asked for under /en, by its slug or an old one, is one 308 to its page', async ({ request }) => {
    for (const slug of [posts.cover, oldAtBuild.post]) expect(await hop(request, `/en/blog/${slug}`)).toEqual({ status: 308, location: `/es/blog/${posts.cover}` });
    expect(await hop(request, `/en/blog/topic/${oldAtBuild.topic}`)).toEqual({ status: 308, location: `/en/blog/topic/${topics.learning}` });
    expect(await hop(request, '/en/blog/page/1')).toEqual({ status: 308, location: '/en/blog' });
    for (const path of ['/en/blog/never-used', '/en/blog/topic/never-used', '/en/blog/page/3', '/en/blog/page/99', '/en/blog/feed.xml', '/en/blog/sitemap.xml']) expect((await hop(request, path)).status, path).toBe(404);
  });

  test('an English list shows the Spanish posts, says so, and stays out of the index', async ({ page }) => {
    for (const path of ['/en/blog', '/en/blog/page/2', `/en/blog/topic/${topics.learning}`, `/en/blog/territory/${territories.valle}`, `/en/blog/@${authors.lena}`]) {
      await page.goto(path);
      const article = page.locator('main article').first();
      await expect(article.getByText('In Spanish', { exact: true }), path).toBeVisible();
      const title = article.locator('a[data-post]');
      await expect(title).toHaveAttribute('hreflang', 'es');
      await expect(title).toHaveAttribute('lang', 'es');
      await expect(title).toHaveAttribute('href', /^\/es\/blog\/[a-z0-9-]+$/);
      await expect(page.locator('head meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
      await expect(page.locator('head link[rel="alternate"]')).toHaveCount(0);
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${path}$`));
    }
    // A Spanish list says nothing about a language
    await page.goto('/es/blog');
    await expect(page.getByText(es.Post.writtenIn.includes('En español') ? 'En español' : '', { exact: true })).toHaveCount(0);
  });

  test('the code comes in the language of the page that asked for it, and the person stays in it', async ({ page }, info) => {
    const email = address(info, 'signin').replace('signin', 'english-signin');
    await makeWriter(email, 'contributor', 'Persona de Prueba');
    await page.goto('/en/blog/sign-in');
    const mark = outboxMark();
    await signInOnThisPage(page, email, 'en');
    await page.waitForURL('**/en/blog/desk');
    const mail = await waitForMail(email, mark);
    expect(mail.subject).toBe(en.SignIn.mail.subject);
    expect(mail.text).toContain(en.SignIn.mail.ignore);
    expect(mail.html).toContain('lang="en"');
    expect(mail.text + mail.html).not.toContain(es.SignIn.mail.ignore);
    expect(codeOf(mail)).toMatch(/^\d{6}$/);
    // The same address, from a Spanish page
    await page.context().clearCookies();
    await page.goto('/es/blog/entrar');
    const second = outboxMark();
    await requestCode(page, email);
    expect((await waitForMail(email, second)).subject).toBe(es.SignIn.mail.subject);
  });

  test('a language that is not one of ours gets the default one', async ({ request, baseURL }, info) => {
    const email = address(info, 'signin').replace('signin', 'english-odd');
    await makeWriter(email, 'contributor', 'Persona de Prueba');
    const mark = outboxMark();
    const asked = await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' }, headers: { origin: baseURL ?? '', 'x-captcha-response': 'stand-in-captcha-token', 'x-page-language': '../fr' } });
    expect(asked.status()).toBe(200);
    expect((await waitForMail(email, mark)).subject).toBe(es.SignIn.mail.subject);
    expect(mailsAfter(email, mark)).toHaveLength(1);
  });

  // Google is off in the e2e (no keys): the page is told it is on, and what it would ask of the server is read before it leaves
  test('Google brings the person back to the page in their language, also when it fails', async ({ page }) => {
    await page.route('**/en/blog/sign-in*', async (route) => {
      const answer = await route.fetch();
      return route.fulfill({ response: answer, body: (await answer.text()).replaceAll('\\"google\\":false', '\\"google\\":true') });
    });
    let asked: Record<string, unknown> = {};
    await page.route('**/api/auth/sign-in/social', (route) => {
      asked = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ status: 500, json: {} });
    });
    await page.goto('/en/blog/sign-in?next=%2Fen%2Fblog%2Fdesk');
    await page.getByRole('button', { name: en.SignIn.google }).click();
    await expect.poll(() => asked.callbackURL).toBe('/en/blog/desk');
    expect(asked.errorCallbackURL).toBe('/en/blog/sign-in');
    await expect(page.getByRole('alert').filter({ hasText: /./ })).toBeVisible();
    await expectEnglish(page, 'the sign-in page, with an error');
  });

  test('an invitation sent from the English team page is in English and opens in English, and accepting it stays there', async ({ browser, page, baseURL }, info) => {
    const { editor } = await make(page, info);
    const guest = `english-guest-${info.repeatEachIndex}-${info.retry}@example.test`;
    await enterAs(page, editor, baseURL ?? '');
    await page.goto('/en/blog/desk/team');
    const mark = outboxMark();
    await page.getByRole('textbox', { name: en.Team.form.email }).fill(guest);
    await page.getByRole('button', { name: en.Team.form.submit }).click();
    const mail = await waitForMail(guest, mark);
    expect(mail.subject).toBe(en.Invite.mail.subject);
    expect(mail.text).toContain(en.Invite.mail.ignore);
    const link = mail.text.match(/https?:\/\/\S+\/en\/blog\/invite\/[\w-]+/)?.[0] ?? '';
    expect(link).not.toBe('');
    // A new link from the list is in the language of the page too
    await page.reload();
    await page.getByRole('button', { name: en.Team.list.linkLabel.replace('{email}', guest) }).click();
    const renewed = page.getByRole('textbox', { name: en.Team.link.renewed });
    await expect(renewed).toHaveValue(/\/en\/blog\/invite\//);
    await expectEnglish(page, 'the team page with an invitation');

    const visitor = await newVisitor(browser, info, baseURL ?? '');
    const arrival = await visitor.page.goto(await renewed.inputValue());
    expect(arrival?.headers()['x-robots-tag']).toContain('noindex');
    expect(arrival?.headers()['referrer-policy']).toBe('strict-origin');
    await expectEnglish(visitor.page, 'an open invitation');
    await signInOnThisPage(visitor.page, guest, 'en');
    const accept = visitor.page.getByRole('button', { name: en.Invite.accept });
    await expect(accept).toBeVisible();
    await expectEnglish(visitor.page, 'an invitation, signed in');
    await visitor.page.getByRole('textbox', { name: en.Byline.label }).fill(`Invented Guest ${info.repeatEachIndex}${info.retry}`);
    await accept.click();
    await visitor.page.waitForURL(/\/en\/blog\/desk/);
    await visitor.context.close();
  });

  test('a first name, signing out and deleting the account stay in English', async ({ page, baseURL }, info) => {
    // Its own: the account goes, and the other tests share theirs
    const nameless = `english-leaves-${info.repeatEachIndex}-${info.retry}@example.test`;
    grantRole(nameless, 'contributor');
    await enterAs(page, nameless, baseURL ?? '');
    await page.goto('/en/blog/desk');
    await page.getByRole('textbox', { name: en.Byline.label }).fill(`Invented Name ${info.repeatEachIndex}${info.retry}`);
    await page.getByRole('button', { name: en.Byline.submit }).click();
    await expect(page.getByRole('searchbox', { name: en.Desk.search }).or(page.getByRole('textbox', { name: en.Desk.search })).first()).toBeVisible();
    await expect(page).toHaveURL(/\/en\/blog\/desk$/);
    await expectEnglish(page, 'the desk after the first name');

    await page.goto('/en/blog/account');
    await page.getByRole('button', { name: en.Account.signOut }).click();
    await page.waitForURL(/\/en\/blog$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await enterAs(page, nameless, baseURL ?? '');
    await page.goto('/en/blog/account');
    await page.getByRole('button', { name: en.Account.delete.open }).click();
    await expect(page.getByRole('dialog').getByText(en.Account.delete.confirmText)).toBeVisible();
    await page.getByRole('button', { name: en.Account.delete.confirm }).click();
    await page.waitForURL('**/en/blog/account?deleted=1');
    await expect(page.getByText(en.Account.delete.done)).toBeVisible();
    await expectEnglish(page, 'the account, deleted');
  });
});

test('changing the language of a text saves it first: a new sheet and one with changes', async ({ page, baseURL }, info) => {
  const { writer } = await make(page, info);
  await enterAs(page, writer, baseURL ?? '');
  const change = async (from: 'es' | 'en', name: string) => {
    await more(page, from).click();
    await page.getByRole('menuitem', { name }).or(page.getByRole('dialog').getByRole('button', { name })).click();
  };
  // Nothing written yet: there is no post to go to, and none is made
  await page.goto('/es/blog/escritorio/nuevo');
  await expect(bodyOf(page)).toBeVisible();
  await change('es', 'English');
  await expect(page).toHaveURL('/en/blog/desk/new');
  await expect(bodyOf(page, 'en')).toBeVisible();

  const title = `Two languages ${info.project.name} ${info.repeatEachIndex}-${info.retry}`;
  await titleOf(page, 'en').fill(title);
  await bodyOf(page, 'en').click();
  await page.keyboard.type('Written before the change.');
  await change('en', 'Español');
  await expect(page).toHaveURL(/\/es\/blog\/escritorio\/[0-9a-f-]{36}$/);
  await expect(titleOf(page)).toHaveValue(title);
  await expect(bodyOf(page)).toContainText('Written before the change.');

  await bodyOf(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' And one more line.');
  await change('es', 'English');
  await expect(page).toHaveURL(/\/en\/blog\/desk\/[0-9a-f-]{36}$/);
  await expect(bodyOf(page, 'en')).toContainText('And one more line.');
  expect((await withDb((db) => db.query('select locale from posts where title = $1', [title]))).rows).toEqual([{ locale: 'es' }]);

  // A save that fails: the text stays on the screen
  await page.route('**/desk/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await bodyOf(page, 'en').click();
  await page.keyboard.type('Not saved yet. ');
  await change('en', 'Español');
  await expect(page.getByTestId('save-state').filter({ visible: true })).toHaveAttribute('data-state', 'failed', { timeout: 15_000 });
  await expect(page).toHaveURL(/\/en\/blog\/desk\//);
  await expect(bodyOf(page, 'en')).toContainText('Not saved yet.');
});
